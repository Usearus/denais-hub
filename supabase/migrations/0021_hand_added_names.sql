-- An item added by hand is only a line on the list: renaming it changes that line and nothing else,
-- and renaming an ingredient leaves it alone. Items from the plan still rename their ingredient everywhere.
-- Nothing uses home_hub.carry_name() from 0020 any more; it can be dropped.

create or replace function home_hub.ingredient_renamed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update home_hub.shopping_items set name = new.name where ingredient_id = new.id;
  update home_hub.planned_meals
     set title = left(title, length(title) - length(old.name)) || new.name
   where ingredient_id = new.id and lower(right(title, length(old.name))) = lower(old.name);
  return null;
end;
$$;

create or replace function home_hub.rename_item(p_token text, p_item_id uuid, p_name text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item home_hub.shopping_items;
begin
  perform home_hub.require_device(p_token);
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  select * into v_item from home_hub.shopping_items where id = p_item_id and cleared_at is null for update;
  if not found then raise exception 'item is gone'; end if;

  if v_item.ingredient_id is not null then
    update home_hub.ingredients set name = trim(p_name) where id = v_item.ingredient_id; -- its trigger does the rest
  end if;
  update home_hub.shopping_items set name = trim(p_name) where id = p_item_id;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
