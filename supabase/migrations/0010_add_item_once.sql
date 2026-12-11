-- A phone that lost its connection resends list changes it saved while offline.
-- Adding an item carries an id, so a resend after a lost reply doesn't add it twice.

create table home_hub.done_requests (
  id         uuid primary key,
  created_at timestamptz not null default now()
);
alter table home_hub.done_requests enable row level security;
revoke all on home_hub.done_requests from public, anon, authenticated;
grant all on home_hub.done_requests to service_role;

drop function home_hub.add_item(text, text, uuid, integer);

create function home_hub.add_item(p_token text, p_name text, p_store_id uuid, p_quantity integer, p_request_id uuid default null)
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
  if p_request_id is not null then
    delete from home_hub.done_requests where created_at < now() - interval '30 days';
    insert into home_hub.done_requests (id) values (p_request_id) on conflict do nothing;
    if not found then
      return home_hub.get_state(p_token); -- already added
    end if;
  end if;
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

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
