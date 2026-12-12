-- Items added by hand are one-time: they never become ingredients, and they are deleted once cleared.
-- Only recipes add ingredients. Cleared one-time items wait a minute first, so Undo can still bring them back.

create or replace function home_hub.add_item(p_token text, p_name text, p_store_id uuid, p_quantity integer, p_request_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
  match_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  if p_request_id is not null then
    delete from home_hub.done_requests where created_at < now() - interval '30 days';
    insert into home_hub.done_requests (id) values (p_request_id) on conflict do nothing;
    if not found then
      return home_hub.get_state(p_token); -- already added
    end if;
  end if;
  perform home_hub.forget_cleared_items();
  select id into match_id from home_hub.shopping_items
   where lower(name) = lower(trim(p_name)) and store_id = p_store_id
     and checked_at is null and cleared_at is null
   order by created_at limit 1;
  if match_id is not null then
    update home_hub.shopping_items set quantity = quantity + p_quantity where id = match_id;
  else
    insert into home_hub.shopping_items (name, store_id, quantity, source, added_by)
    values (trim(p_name), p_store_id, p_quantity, 'manual', d.profile_id);
  end if;
  return home_hub.get_state(p_token);
end;
$$;

create function home_hub.forget_cleared_items()
returns void
language sql
set search_path = ''
as $$
  delete from home_hub.shopping_items
   where ingredient_id is null and cleared_at < now() - interval '1 minute';
$$;

create or replace function home_hub.clear_items(p_token text, p_item_ids uuid[], p_cleared boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  perform home_hub.forget_cleared_items();
  update home_hub.shopping_items
     set cleared_at = case when p_cleared then now() end
   where id = any(p_item_ids) and checked_at is not null and (cleared_at is null) = p_cleared;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
