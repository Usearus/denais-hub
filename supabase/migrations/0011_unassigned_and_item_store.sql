-- The catch-all store reads "Unassigned". A list item can move to another store, which becomes its ingredient's usual store.

update home_hub.stores set name = 'Unassigned' where lower(name) = 'other';

create function home_hub.set_item_store(p_token text, p_item_id uuid, p_store_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item home_hub.shopping_items;
  v_same uuid;
begin
  perform home_hub.require_device(p_token);
  select * into v_item from home_hub.shopping_items where id = p_item_id and cleared_at is null for update;
  if not found or v_item.store_id = p_store_id then return home_hub.get_state(p_token); end if;
  if not exists (select 1 from home_hub.stores where id = p_store_id) then raise exception 'store is gone'; end if;

  if v_item.ingredient_id is not null then
    update home_hub.ingredients set default_store_id = p_store_id where id = v_item.ingredient_id;
  end if;

  -- The same thing already waiting at the new store takes this one's quantity.
  if v_item.checked_at is null then
    select id into v_same from home_hub.shopping_items
     where id <> p_item_id and store_id = p_store_id and checked_at is null and cleared_at is null
       and (ingredient_id = v_item.ingredient_id or lower(name) = lower(v_item.name))
     limit 1;
  end if;

  if v_same is not null then
    update home_hub.shopping_items set quantity = quantity + v_item.quantity where id = v_same;
    update home_hub.shopping_items set cleared_at = now() where id = p_item_id;
  else
    update home_hub.shopping_items set store_id = p_store_id where id = p_item_id;
  end if;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
