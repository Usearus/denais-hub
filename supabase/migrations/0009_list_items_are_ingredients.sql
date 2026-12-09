-- Anything new put on the shopping list is saved as an ingredient too, with that store as its usual one.

create function home_hub.ingredient_named(p_name text, p_store_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  found_id uuid;
begin
  insert into home_hub.ingredients (name, default_store_id) values (trim(p_name), p_store_id)
  on conflict (lower(name)) do nothing;
  select id into found_id from home_hub.ingredients where lower(name) = lower(trim(p_name));
  return found_id;
end;
$$;

create or replace function home_hub.add_item(p_token text, p_name text, p_store_id uuid, p_quantity integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
  match_id uuid;
  known_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  known_id := home_hub.ingredient_named(p_name, p_store_id);
  select id into match_id from home_hub.shopping_items
   where (ingredient_id = known_id or lower(name) = lower(trim(p_name))) and store_id = p_store_id
     and checked_at is null and cleared_at is null
   order by created_at limit 1;
  if match_id is not null then
    update home_hub.shopping_items set quantity = quantity + p_quantity where id = match_id;
  else
    insert into home_hub.shopping_items (name, ingredient_id, store_id, quantity, added_by)
    values (trim(p_name), known_id, p_store_id, p_quantity, d.profile_id);
  end if;
  return home_hub.get_state(p_token);
end;
$$;

create or replace function home_hub.add_from_plan(p_token text, p_items jsonb, p_skipped_ids uuid[], p_meal_ids uuid[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
  item record;
  match_id uuid;
  known_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  if exists (select 1 from home_hub.planned_meals where id = any(p_meal_ids) and added_to_list_at is not null) then
    raise exception 'Already added' using errcode = '23505';
  end if;

  for item in
    select * from jsonb_to_recordset(p_items) as x("ingredientId" uuid, name text, "storeId" uuid, quantity integer)
  loop
    known_id := coalesce(item."ingredientId", home_hub.ingredient_named(item.name, item."storeId"));
    select s.id into match_id
      from home_hub.shopping_items s
     where (s.ingredient_id = known_id or lower(s.name) = lower(item.name))
       and s.store_id = item."storeId" and s.checked_at is null and s.cleared_at is null
     order by s.created_at limit 1;
    if match_id is not null then
      update home_hub.shopping_items set quantity = quantity + item.quantity where id = match_id;
    else
      insert into home_hub.shopping_items (name, ingredient_id, store_id, quantity, source, added_by)
      values (item.name, known_id, item."storeId", item.quantity, 'plan', d.profile_id);
    end if;
  end loop;

  update home_hub.ingredients i set skipped_last_time = i.id = any(p_skipped_ids)
   where i.id = any(p_skipped_ids)
      or i.id in (select (e->>'ingredientId')::uuid from jsonb_array_elements(p_items) e);
  update home_hub.planned_meals set added_to_list_at = now() where id = any(p_meal_ids);
  return home_hub.get_state(p_token);
end;
$$;

-- What is on the list now.
update home_hub.shopping_items set ingredient_id = home_hub.ingredient_named(name, store_id)
 where ingredient_id is null and cleared_at is null;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
