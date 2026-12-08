-- Plan, move and remove meals. One row per dish, so dinner can be a main and a side.

-- A deleted recipe keeps its name in the plan, but there is nothing to open.
create function home_hub.meals_between(p_from date, p_to date)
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
           'photoPath', r.photo_path, 'photoUrl', r.photo_url)
         order by m.meal_date, m.sort_order, m.created_at, m.id), '[]'::jsonb)
    from home_hub.planned_meals m
    left join home_hub.recipes r on r.id = m.recipe_id
   where m.meal_date between p_from and p_to;
$$;

create function home_hub.list_meals(p_token text, p_from date, p_to date)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return home_hub.meals_between(p_from, p_to);
end;
$$;

-- Adds "meals" and "plan". The database runs on UTC, so "meals" covers the days around today and
-- the screen picks its own. "plan" changes whenever any meal or recipe does.
create or replace function home_hub.get_state(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices;
begin
  select * into d from home_hub.devices where token_hash = p_token and revoked_at is null;
  if d.id is null then
    return jsonb_build_object('access', 'none');
  end if;

  if d.last_seen_at is null or d.last_seen_at < now() - interval '1 hour' then
    update home_hub.devices set last_seen_at = now() where id = d.id;
  end if;

  if d.kind = 'phone' and d.profile_id is null then
    return jsonb_build_object(
      'access', 'sign_in',
      'profiles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)
                                             order by p.sort_order), '[]'::jsonb)
                     from home_hub.profiles p));
  end if;

  return jsonb_build_object(
    'access', 'full',
    'kind', d.kind,
    'profile', (select jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)
                  from home_hub.profiles p where p.id = d.profile_id),
    'stores', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color)
                                         order by s.sort_order, s.name), '[]'::jsonb)
                 from home_hub.stores s),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'storeId', i.store_id,
                                                           'quantity', i.quantity, 'checked', i.checked_at is not null)
                                        order by i.created_at, i.id), '[]'::jsonb)
                from home_hub.shopping_items i where i.cleared_at is null),
    'meals', home_hub.meals_between(current_date - 1, current_date + 1),
    'plan', (select concat(count(*), ' ', max(m.updated_at), ' ', (select max(r.updated_at) from home_hub.recipes r))
               from home_hub.planned_meals m));
end;
$$;

-- The screen picks the id, so sending the same meal twice adds it once.
create function home_hub.add_meal(p_token text, p_id uuid, p_date date, p_slot text, p_recipe_id uuid, p_title text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  insert into home_hub.planned_meals (id, meal_date, slot, recipe_id, title, sort_order)
  values (p_id, p_date, p_slot, p_recipe_id, p_title,
          (select coalesce(max(m.sort_order), 0) + 1 from home_hub.planned_meals m where m.meal_date = p_date and m.slot = p_slot))
  on conflict (id) do nothing;
  return home_hub.get_state(p_token);
end;
$$;

-- Moves everything planned for one meal. If the other meal is planned too, they trade places.
create function home_hub.move_meal(p_token text, p_date date, p_slot text, p_to_date date, p_to_slot text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.planned_meals
     set (meal_date, slot) = (select case when meal_date = p_date and slot = p_slot then p_to_date else p_date end,
                                     case when meal_date = p_date and slot = p_slot then p_to_slot else p_slot end)
   where (meal_date, slot) in ((p_date, p_slot), (p_to_date, p_to_slot))
     and (p_date, p_slot) <> (p_to_date, p_to_slot);
  return home_hub.get_state(p_token);
end;
$$;

create function home_hub.remove_meal(p_token text, p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  delete from home_hub.planned_meals where id = p_id;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
