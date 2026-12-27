-- Renaming an item from the shopping list renames it everywhere: the ingredient (so every recipe),
-- the list, planned meals like "2 Eggs", and the Add item suggestions. Renaming an ingredient
-- in Ingredients does the same. The name of another ingredient is refused.

create function home_hub.carry_name(p_ingredient_id uuid, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update home_hub.shopping_items set name = p_new
   where ingredient_id = p_ingredient_id or lower(name) = lower(p_old);

  -- Two lines that now have one name and store become one.
  with same as (
    select id, first_value(id) over w as keep, sum(quantity) over (partition by store_id) as total
      from home_hub.shopping_items
     where lower(name) = lower(p_new) and checked_at is null and cleared_at is null
    window w as (partition by store_id order by (ingredient_id is null), created_at, id)
  )
  update home_hub.shopping_items s
     set quantity = case when s.id = same.keep then same.total else s.quantity end,
         cleared_at = case when s.id = same.keep then null else now() end
    from same
   where s.id = same.id
     and exists (select 1 from same other where other.keep = same.keep and other.id <> other.keep);

  if lower(p_old) <> lower(p_new) and exists (select 1 from home_hub.item_suggestions where lower(name) = lower(p_old)) then
    delete from home_hub.item_suggestions where lower(name) = lower(p_new);
  end if;
  update home_hub.item_suggestions set name = p_new where lower(name) = lower(p_old);

  update home_hub.planned_meals
     set title = left(title, length(title) - length(p_old)) || p_new
   where ingredient_id = p_ingredient_id and lower(right(title, length(p_old))) = lower(p_old);
end;
$$;

create function home_hub.ingredient_renamed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.carry_name(new.id, old.name, new.name);
  return null;
end;
$$;

create trigger carry_name after update of name on home_hub.ingredients
  for each row when (old.name is distinct from new.name) execute function home_hub.ingredient_renamed();

create function home_hub.rename_item(p_token text, p_item_id uuid, p_name text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item home_hub.shopping_items;
  v_ingredient uuid;
begin
  perform home_hub.require_device(p_token);
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  select * into v_item from home_hub.shopping_items where id = p_item_id and cleared_at is null for update;
  if not found then raise exception 'item is gone'; end if;

  -- Items added by hand aren't linked, but may still be an ingredient by name.
  select id into v_ingredient from home_hub.ingredients
   where id = v_item.ingredient_id or (v_item.ingredient_id is null and lower(name) = lower(v_item.name));
  if v_ingredient is null then
    perform home_hub.carry_name(null, v_item.name, trim(p_name));
  else
    update home_hub.ingredients set name = trim(p_name) where id = v_ingredient; -- its trigger does the rest
    update home_hub.shopping_items set name = trim(p_name) where id = p_item_id;
  end if;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
