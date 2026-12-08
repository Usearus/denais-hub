-- Shopping list from the meal plan, and changing an item's quantity.

-- Adds `skipped`: last time, this was left out because it was already at home.
create or replace function home_hub.list_ingredients(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', i.id, 'name', i.name, 'storeId', i.default_store_id, 'unit', i.default_unit,
                   'skipped', i.skipped_last_time,
                   'recipes', (select count(distinct r.recipe_id) from home_hub.recipe_ingredients r where r.ingredient_id = i.id))
                 order by lower(i.name)), '[]'::jsonb)
            from home_hub.ingredients i);
end;
$$;

-- Adds `added`: its ingredients have been put on the shopping list.
create or replace function home_hub.meals_between(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'date', m.meal_date, 'slot', m.slot,
           'recipeId', case when r.archived_at is null then r.id end,
           'name', coalesce(m.title, case when r.archived_at is null then r.name
                                          else regexp_replace(r.name, ' \(deleted [0-9a-f]{8}\)$', '') end),
           'custom', m.recipe_id is null,
           'added', m.added_to_list_at is not null,
           'photoPath', r.photo_path, 'photoUrl', r.photo_url)
         order by m.meal_date, m.sort_order, m.created_at, m.id), '[]'::jsonb)
    from home_hub.planned_meals m
    left join home_hub.recipes r on r.id = m.recipe_id
   where m.meal_date between p_from and p_to;
$$;

-- Replaced by add_from_plan, which checks the device.
drop function home_hub.add_to_shopping_list(jsonb, uuid[], uuid[], uuid);

-- p_items: [{"ingredientId", "name", "storeId", "quantity"}]. p_meal_ids are meals the screen showed as
-- not added yet. If one has been added since, by the other person or by a first try whose answer got
-- lost, nothing is saved, so the list never gets the same meal twice by accident.
create function home_hub.add_from_plan(p_token text, p_items jsonb, p_skipped_ids uuid[], p_meal_ids uuid[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
  item record;
  match_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  if exists (select 1 from home_hub.planned_meals where id = any(p_meal_ids) and added_to_list_at is not null) then
    raise exception 'Already added' using errcode = '23505';
  end if;

  for item in
    select * from jsonb_to_recordset(p_items) as x("ingredientId" uuid, name text, "storeId" uuid, quantity integer)
  loop
    select s.id into match_id
      from home_hub.shopping_items s
     where (s.ingredient_id = item."ingredientId" or lower(s.name) = lower(item.name))
       and s.store_id = item."storeId" and s.checked_at is null and s.cleared_at is null
     order by s.created_at limit 1;
    if match_id is not null then
      update home_hub.shopping_items set quantity = quantity + item.quantity where id = match_id;
    else
      insert into home_hub.shopping_items (name, ingredient_id, store_id, quantity, source, added_by)
      values (item.name, item."ingredientId", item."storeId", item.quantity, 'plan', d.profile_id);
    end if;
  end loop;

  update home_hub.ingredients i set skipped_last_time = i.id = any(p_skipped_ids)
   where i.id = any(p_skipped_ids)
      or i.id in (select (e->>'ingredientId')::uuid from jsonb_array_elements(p_items) e);
  update home_hub.planned_meals set added_to_list_at = now() where id = any(p_meal_ids);
  return home_hub.get_state(p_token);
end;
$$;

create function home_hub.set_item_quantity(p_token text, p_item_id uuid, p_quantity integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.shopping_items set quantity = p_quantity where id = p_item_id and cleared_at is null;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
