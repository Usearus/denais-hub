-- 0001_home_hub_schema.sql
-- Home Hub MVP (food only). Everything lives in the `home_hub` schema;
-- nothing in `public` (Foli) or `journey` is touched.

create schema home_hub;

create function home_hub.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- People and approved devices
-- ---------------------------------------------------------------------------

create table home_hub.profiles (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 0),
  color            text not null,
  photo_path       text,
  pin_hash         text not null,            -- hashed by the server with a secret key, never the code itself
  failed_attempts  integer not null default 0 check (failed_attempts >= 0),
  locked_until     timestamptz,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- A row starts as a QR pairing request and becomes an approved device.
create table home_hub.devices (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (length(trim(name)) > 0),
  kind                text not null check (kind in ('tablet','phone')),
  pairing_hash        text unique,
  pairing_expires_at  timestamptz,
  token_hash          text unique,
  paired_at           timestamptz,
  last_seen_at        timestamptz,
  revoked_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((token_hash is null) = (paired_at is null)),
  check ((pairing_hash is null) = (pairing_expires_at is null))
);

-- ---------------------------------------------------------------------------
-- Stores and ingredients
-- ---------------------------------------------------------------------------

create table home_hub.stores (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  color       text not null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index stores_name_key on home_hub.stores (lower(name));

create table home_hub.ingredients (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (length(trim(name)) > 0),
  default_store_id   uuid not null references home_hub.stores(id) on delete restrict,
  default_unit       text,                   -- null = counted, like "2 onions"
  skipped_last_time  boolean not null default false,  -- review screen starts with it unchecked
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index ingredients_name_key on home_hub.ingredients (lower(name));
create index ingredients_store_idx on home_hub.ingredients (default_store_id);

-- ---------------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------------

create table home_hub.recipes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) > 0),
  category     text not null
                 check (category in ('breakfast','main','side','snack_dessert','drink')),
  servings     integer check (servings > 0),
  steps        jsonb not null default '[]'::jsonb   -- [{"section": null, "text": "..."}]
                 check (jsonb_typeof(steps) = 'array'),
  notes        text,
  photo_path   text,                         -- file in the home-hub-photos bucket
  photo_url    text check (photo_url ~* '^https?://'),   -- link the photo came from
  source_url   text check (source_url ~* '^https?://'),
  -- Kept from the old meal planner; not shown in the MVP.
  protein      text,
  methods      text[] not null default '{}',
  calories     integer check (calories >= 0),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index recipes_name_key on home_hub.recipes (lower(name));

create table home_hub.recipe_ingredients (
  id             uuid primary key default gen_random_uuid(),
  recipe_id      uuid not null references home_hub.recipes(id) on delete cascade,
  ingredient_id  uuid references home_hub.ingredients(id) on delete restrict,
                                             -- null = never bought, like water
  section        text,                       -- "Garlic Butter"
  quantity       numeric(10,3) check (quantity > 0),
  quantity_max   numeric(10,3),              -- for ranges, like 2-3 tbsp
  unit           text,
  note           text,                       -- "minced"
  optional       boolean not null default false,
  original_text  text,                       -- wording from the old meal planner
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ingredient_id is not null or original_text is not null),
  check (quantity_max is null or (quantity is not null and quantity_max >= quantity))
);
create index recipe_ingredients_recipe_idx on home_hub.recipe_ingredients (recipe_id, sort_order);
create index recipe_ingredients_ingredient_idx on home_hub.recipe_ingredients (ingredient_id);

-- ---------------------------------------------------------------------------
-- Meal plan: one row per dish, so a slot can hold a main and its sides
-- ---------------------------------------------------------------------------

create table home_hub.planned_meals (
  id                uuid primary key default gen_random_uuid(),
  meal_date         date not null,
  slot              text not null check (slot in ('breakfast','lunch','dinner')),
  recipe_id         uuid references home_hub.recipes(id) on delete restrict,
  title             text check (length(trim(title)) > 0),  -- "Eating out"
  sort_order        integer not null default 0,
  added_to_list_at  timestamptz,             -- already on a shopping list
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (num_nonnulls(recipe_id, title) = 1)
);
create index planned_meals_date_idx on home_hub.planned_meals (meal_date, slot, sort_order);
create index planned_meals_recipe_idx on home_hub.planned_meals (recipe_id);

-- ---------------------------------------------------------------------------
-- Shopping list: one running list. "Clear checked" sets cleared_at; Undo unsets it.
-- ---------------------------------------------------------------------------

create table home_hub.shopping_items (
  id             uuid primary key default gen_random_uuid(),  -- phones may supply their own id offline
  name           text not null check (length(trim(name)) > 0),
  ingredient_id  uuid references home_hub.ingredients(id) on delete set null,
  store_id       uuid not null references home_hub.stores(id) on delete restrict,
  quantity       numeric(10,3) check (quantity > 0),
  unit           text,
  source         text not null default 'manual' check (source in ('plan','manual')),
  added_by       uuid references home_hub.profiles(id) on delete set null,
  checked_by     uuid references home_hub.profiles(id) on delete set null,
  checked_at     timestamptz,
  cleared_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index shopping_items_open_idx on home_hub.shopping_items (store_id) where cleared_at is null;
create index shopping_items_ingredient_idx on home_hub.shopping_items (ingredient_id);
create index shopping_items_name_idx on home_hub.shopping_items (lower(name), created_at desc);
create index shopping_items_added_by_idx on home_hub.shopping_items (added_by);
create index shopping_items_checked_by_idx on home_hub.shopping_items (checked_by);

-- Saves the review step in one transaction.
-- p_items: [{"ingredient_id", "name", "store_id", "quantity", "unit"}]
-- Adds to an unchecked line only when ingredient, unit and store all match,
-- and both have an amount (or neither does).
create function home_hub.add_to_shopping_list(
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
    select * from jsonb_to_recordset(p_items)
      as x(ingredient_id uuid, name text, store_id uuid, quantity numeric, unit text)
  loop
    match_id := null;
    if item.ingredient_id is not null then
      select s.id into match_id
        from home_hub.shopping_items s
       where s.ingredient_id = item.ingredient_id
         and s.store_id = item.store_id
         and s.unit is not distinct from item.unit
         and (s.quantity is null) = (item.quantity is null)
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
        (name, ingredient_id, store_id, quantity, unit, source, added_by)
      values
        (item.name, item.ingredient_id, item.store_id, item.quantity, item.unit, 'plan', p_profile_id);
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

-- ---------------------------------------------------------------------------
-- updated_at triggers, and access for the app's server only (same as `journey`)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'home_hub' loop
    execute format('create trigger set_updated_at before update on home_hub.%I
                    for each row execute function home_hub.set_updated_at()', t);
    execute format('alter table home_hub.%I enable row level security', t);
  end loop;
end;
$$;

revoke all on schema home_hub from public, anon, authenticated;
revoke all on all tables    in schema home_hub from public, anon, authenticated;
revoke all on all functions in schema home_hub from public, anon, authenticated;
grant usage on schema home_hub to service_role;
grant all on all tables in schema home_hub to service_role;
grant execute on all functions in schema home_hub to service_role;
alter default privileges in schema home_hub grant all on tables to service_role;
alter default privileges in schema home_hub grant execute on functions to service_role;

insert into home_hub.stores (name, color, sort_order) values
  ('Costco', 'sky', 1),
  ('Kroger', 'lilac', 2),
  ('Farmers market', 'mint', 3);

notify pgrst, 'reload schema';
