-- Sign-in and the shopping list. Every function takes the hash of the device's
-- token and checks it, so the app's server can't skip the check by mistake.
--   Tablet: approved once with a setup code, then no sign-in.
--   Phone:  approved once by the tablet's QR code, then profile + 4-digit code.

alter table home_hub.devices
  add column profile_id uuid references home_hub.profiles(id) on delete set null;  -- who is signed in on a phone
create index devices_profile_idx on home_hub.devices (profile_id);

comment on column home_hub.profiles.pin_hash is
  'bcrypt hash (pgcrypto). Codes can only be tried from approved devices, and lock after 5 misses.';

-- What this device may see. Also the result of every list change below.
create function home_hub.get_state(p_token text)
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
                from home_hub.shopping_items i where i.cleared_at is null));
end;
$$;

-- The device if it may use the list; otherwise an error.
create function home_hub.require_device(p_token text)
returns home_hub.devices
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices;
begin
  select * into d from home_hub.devices
   where token_hash = p_token and revoked_at is null
     and (kind = 'tablet' or profile_id is not null);
  if d.id is null then
    raise exception 'not signed in' using errcode = 'HH401';
  end if;
  return d;
end;
$$;

-- Uses up a setup code or QR code. False when it is wrong, used or expired.
create function home_hub.pair_device(p_code text, p_token text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update home_hub.devices
     set token_hash = p_token, paired_at = now(), pairing_hash = null, pairing_expires_at = null
   where pairing_hash = p_code and pairing_expires_at > now() and revoked_at is null;
  return found;
end;
$$;

-- Tablet only: a 10-minute code that approves one phone.
create function home_hub.create_phone_code(p_token text, p_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if (home_hub.require_device(p_token)).kind <> 'tablet' then
    raise exception 'tablet only' using errcode = 'HH401';
  end if;
  delete from home_hub.devices where paired_at is null and pairing_expires_at < now();
  insert into home_hub.devices (name, kind, pairing_hash, pairing_expires_at)
  values ('Phone', 'phone', p_code, now() + interval '10 minutes');
end;
$$;

-- Returns 'ok', 'wrong', 'locked' or 'none'. Five misses lock the profile for 15 minutes.
create function home_hub.sign_in(p_token text, p_profile_id uuid, p_pin text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_device_id uuid;
  p home_hub.profiles;
begin
  select id into v_device_id from home_hub.devices
   where token_hash = p_token and revoked_at is null and kind = 'phone';
  if v_device_id is null then return 'none'; end if;

  -- The row lock makes simultaneous guesses wait their turn.
  select * into p from home_hub.profiles where id = p_profile_id for update;
  if p.id is null then return 'wrong'; end if;
  if p.locked_until > now() then return 'locked'; end if;

  if extensions.crypt(p_pin, p.pin_hash) = p.pin_hash then
    update home_hub.profiles set failed_attempts = 0, locked_until = null where id = p.id;
    update home_hub.devices set profile_id = p.id, name = p.name || '''s phone' where id = v_device_id;
    return 'ok';
  end if;

  if p.failed_attempts >= 4 then
    update home_hub.profiles set failed_attempts = 0, locked_until = now() + interval '15 minutes' where id = p.id;
    return 'locked';
  end if;
  update home_hub.profiles set failed_attempts = failed_attempts + 1 where id = p.id;
  return 'wrong';
end;
$$;

create function home_hub.sign_out(p_token text)
returns void
language sql
set search_path = ''
as $$
  update home_hub.devices set profile_id = null where token_hash = p_token;
$$;

create function home_hub.list_ingredients(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'storeId', i.default_store_id) order by i.name), '[]'::jsonb)
            from home_hub.ingredients i);
end;
$$;

-- Adds to the matching unchecked line when there is one.
create function home_hub.add_item(p_token text, p_name text, p_store_id uuid, p_quantity integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
  match_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('home_hub.shopping_list'));
  select id into match_id from home_hub.shopping_items
   where lower(name) = lower(trim(p_name)) and store_id = p_store_id
     and checked_at is null and cleared_at is null
   order by created_at limit 1;
  if match_id is not null then
    update home_hub.shopping_items set quantity = quantity + p_quantity where id = match_id;
  else
    insert into home_hub.shopping_items (name, ingredient_id, store_id, quantity, added_by)
    values (trim(p_name), (select id from home_hub.ingredients where lower(name) = lower(trim(p_name))),
            p_store_id, p_quantity, d.profile_id);
  end if;
  return home_hub.get_state(p_token);
end;
$$;

create function home_hub.check_item(p_token text, p_item_id uuid, p_checked boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  d home_hub.devices := home_hub.require_device(p_token);
begin
  update home_hub.shopping_items
     set checked_at = case when p_checked then coalesce(checked_at, now()) end,
         checked_by = case when p_checked then d.profile_id end
   where id = p_item_id and cleared_at is null;
  return home_hub.get_state(p_token);
end;
$$;

-- Clears or brings back exactly the items the screen showed.
create function home_hub.clear_items(p_token text, p_item_ids uuid[], p_cleared boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.shopping_items
     set cleared_at = case when p_cleared then now() end
   where id = any(p_item_ids) and checked_at is not null and (cleared_at is null) = p_cleared;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
