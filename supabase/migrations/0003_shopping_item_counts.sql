-- Shopping items show a count, like "Onions (4)", instead of an amount and unit.
-- The count starts as the number of planned meals that use the ingredient and
-- can be changed by hand. Recipe ingredient lines keep their amounts and units.

alter table home_hub.shopping_items drop column unit;
alter table home_hub.shopping_items
  alter column quantity type integer using greatest(1, ceil(coalesce(quantity, 1)))::integer,
  alter column quantity set default 1,
  alter column quantity set not null;

-- Saves the review step in one transaction.
-- p_items: [{"ingredient_id", "name", "store_id", "quantity"}], quantity defaults to 1.
-- Adds to an unchecked line when ingredient and store match.
create or replace function home_hub.add_to_shopping_list(
  p_items                   jsonb,
  p_skipped_ingredient_ids  uuid[] default '{}',
  p_meal_ids                uuid[] default '{}',
  p_profile_id              uuid default null
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  item      record;
  match_id  uuid;
  n         integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));

  for item in
    select x.ingredient_id, x.name, x.store_id, coalesce(x.quantity, 1) as quantity
      from jsonb_to_recordset(p_items)
        as x(ingredient_id uuid, name text, store_id uuid, quantity integer)
  loop
    match_id := null;
    if item.ingredient_id is not null then
      select s.id into match_id
        from home_hub.shopping_items s
       where s.ingredient_id = item.ingredient_id
         and s.store_id = item.store_id
         and s.checked_at is null
         and s.cleared_at is null
       order by s.created_at
       limit 1;
    end if;

    if match_id is not null then
      update home_hub.shopping_items
         set quantity = quantity + item.quantity
       where id = match_id;
    else
      insert into home_hub.shopping_items
        (name, ingredient_id, store_id, quantity, source, added_by)
      values
        (item.name, item.ingredient_id, item.store_id, item.quantity, 'plan', p_profile_id);
    end if;
    n := n + 1;
  end loop;

  update home_hub.ingredients i
     set skipped_last_time = false
   where i.skipped_last_time
     and i.id in (select (e->>'ingredient_id')::uuid from jsonb_array_elements(p_items) e);

  update home_hub.ingredients
     set skipped_last_time = true
   where id = any(p_skipped_ingredient_ids);

  update home_hub.planned_meals
     set added_to_list_at = now()
   where id = any(p_meal_ids);

  return n;
end;
$$;

notify pgrst, 'reload schema';
