-- Stores and ingredients in Settings. A name that is already taken fails with
-- unique_violation (23505), which the app's server turns into a 409.

create or replace function home_hub.list_ingredients(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', i.id, 'name', i.name, 'storeId', i.default_store_id, 'unit', i.default_unit,
                   'recipes', (select count(distinct r.recipe_id) from home_hub.recipe_ingredients r where r.ingredient_id = i.id))
                 order by lower(i.name)), '[]'::jsonb)
            from home_hub.ingredients i);
end;
$$;

-- Adds a store at the end when p_id is null.
create function home_hub.save_store(p_token text, p_id uuid, p_name text, p_color text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  if p_id is null then
    insert into home_hub.stores (name, color, sort_order)
    values (trim(p_name), p_color, (select coalesce(max(sort_order), 0) + 1 from home_hub.stores));
  else
    update home_hub.stores set name = trim(p_name), color = p_color where id = p_id;
    if not found then raise exception 'store is gone'; end if;
  end if;
  return home_hub.get_state(p_token);
end;
$$;

create function home_hub.order_stores(p_token text, p_store_ids uuid[])
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.stores set sort_order = array_position(p_store_ids, id) where id = any(p_store_ids);
  return home_hub.get_state(p_token);
end;
$$;

-- Adds an ingredient when p_id is null. No unit means it is counted, like "2 onions".
create function home_hub.save_ingredient(p_token text, p_id uuid, p_name text, p_store_id uuid, p_unit text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  if p_id is null then
    insert into home_hub.ingredients (name, default_store_id, default_unit) values (trim(p_name), p_store_id, p_unit);
  else
    update home_hub.ingredients
       set name = trim(p_name), default_store_id = p_store_id, default_unit = p_unit
     where id = p_id;
    if not found then raise exception 'ingredient is gone'; end if;
  end if;
  return home_hub.list_ingredients(p_token);
end;
$$;

-- Also takes it out of the recipes that use it. Shopping list items stay.
create function home_hub.delete_ingredient(p_token text, p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  delete from home_hub.recipe_ingredients where ingredient_id = p_id;
  delete from home_hub.ingredients where id = p_id;
  return home_hub.list_ingredients(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
