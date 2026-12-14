-- A planned meal is a recipe, eating out, a frozen meal, or one ingredient like "2 Eggs".
-- Meals without a recipe keep their name in title; an ingredient meal also keeps what to buy.

alter table home_hub.planned_meals
  add column kind text not null default 'recipe' check (kind in ('recipe', 'eat_out', 'frozen', 'ingredient')),
  add column ingredient_id uuid references home_hub.ingredients(id) on delete set null,
  add column quantity numeric(10,3) check (quantity > 0),
  add column unit text;

update home_hub.planned_meals set kind = 'eat_out' where recipe_id is null;

alter table home_hub.planned_meals
  add constraint planned_meals_kind_recipe check ((kind = 'recipe') = (recipe_id is not null));

create index planned_meals_ingredient_idx on home_hub.planned_meals (ingredient_id);

create or replace function home_hub.meals_between(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'date', m.meal_date, 'slot', m.slot,
           'recipeId', case when r.archived_at is null then r.id end,
           'name', coalesce(m.title, case when r.archived_at is null then r.name
                                          else regexp_replace(r.name, ' \(deleted [0-9a-f]{8}\)$', '') end),
           'custom', m.recipe_id is null,
           'kind', m.kind,
           'ingredientId', m.ingredient_id,
           'quantity', m.quantity,
           'unit', m.unit,
           'added', m.added_to_list_at is not null,
           'photoPath', r.photo_path, 'photoUrl', r.photo_url)
         order by m.meal_date, m.sort_order, m.created_at, m.id), '[]'::jsonb)
    from home_hub.planned_meals m
    left join home_hub.recipes r on r.id = m.recipe_id
   where m.meal_date between p_from and p_to;
$$;

-- The new arguments are optional, so an app that hasn't reloaded still adds recipes and eating out.
drop function home_hub.add_meal(text, uuid, date, text, uuid, text);

create function home_hub.add_meal(p_token text, p_id uuid, p_date date, p_slot text, p_recipe_id uuid, p_title text,
                                  p_kind text default null, p_ingredient_id uuid default null,
                                  p_quantity numeric default null, p_unit text default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  insert into home_hub.planned_meals (id, meal_date, slot, recipe_id, title, kind, ingredient_id, quantity, unit, sort_order)
  values (p_id, p_date, p_slot, p_recipe_id, p_title,
          coalesce(p_kind, case when p_recipe_id is null then 'eat_out' else 'recipe' end),
          p_ingredient_id, p_quantity, p_unit,
          (select coalesce(max(m.sort_order), 0) + 1 from home_hub.planned_meals m where m.meal_date = p_date and m.slot = p_slot))
  on conflict (id) do nothing;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on function home_hub.add_meal(text, uuid, date, text, uuid, text, text, uuid, numeric, text) from public, anon, authenticated;
grant execute on function home_hub.add_meal(text, uuid, date, text, uuid, text, text, uuid, numeric, text) to service_role;

notify pgrst, 'reload schema';
