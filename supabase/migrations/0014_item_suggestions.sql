-- Items added by hand are remembered (name and store) so the Add item sheet can offer them again.
-- Removing one only takes it off the suggestions.

create table home_hub.item_suggestions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) > 0),
  store_id      uuid not null references home_hub.stores(id) on delete cascade,
  last_added_at timestamptz not null default now()
);
create unique index item_suggestions_name_key on home_hub.item_suggestions (lower(name));
alter table home_hub.item_suggestions enable row level security;
revoke all on home_hub.item_suggestions from public, anon, authenticated;
grant all on home_hub.item_suggestions to service_role;

-- Starts with what has been added by hand before, newest store for each name.
insert into home_hub.item_suggestions (name, store_id, last_added_at)
select distinct on (lower(trim(name))) trim(name), store_id, created_at
  from home_hub.shopping_items
 where source = 'manual'
 order by lower(trim(name)), created_at desc;

create function home_hub.list_item_suggestions(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'storeId', s.store_id)
                                    order by s.last_added_at desc), '[]'::jsonb)
            from home_hub.item_suggestions s);
end;
$$;

create function home_hub.forget_item_suggestion(p_token text, p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  delete from home_hub.item_suggestions where id = p_id;
  return home_hub.list_item_suggestions(p_token);
end;
$$;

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
  -- Remembered for the Add item sheet, with the store it went to last.
  insert into home_hub.item_suggestions (name, store_id) values (trim(p_name), p_store_id)
  on conflict ((lower(name))) do update set name = excluded.name, store_id = excluded.store_id, last_added_at = now();
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
