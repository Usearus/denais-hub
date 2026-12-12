-- Each recipe has one protein (chicken, beef, ...), used to filter recipes. The old meal-type category is gone.

-- The protein column came with the first schema, and the recipe import filled most of it ("Chicken").
update home_hub.recipes set protein = lower(trim(protein)) where protein is not null;
update home_hub.recipes set protein = null
 where protein not in ('chicken','beef','pork','turkey','fish','powder','meatless');

-- The rest get a guess from their ingredients; chicken broth or stuffing mix doesn't make a chicken dish.
-- A recipe with no ingredients written down goes by its name.
with words(rank, protein, pattern) as (values
  (1, 'chicken', '\mchicken\M'),
  (2, 'turkey',  '\mturkey\M'),
  (3, 'beef',    '\m(beef|steaks?|sirloin|brisket|ribeye|chuck|veal)\M'),
  (4, 'pork',    '\m(pork|bacon|ham|prosciutto|pepperoni|chorizo|andouille|italian sausage|salami|pancetta)\M'),
  (5, 'fish',    '\m(fish|salmon|tilapia|cod|tuna|shrimp|halibut|trout|scallops?|crab|mahi)\M'),
  (6, 'powder',  '\mprotein (powder|shake)\M|\mwhey\M')
), lines as (
  select r.id, lower(coalesce(i.name, l.original_text)) as line
    from home_hub.recipes r
    join home_hub.recipe_ingredients l on l.recipe_id = r.id
    left join home_hub.ingredients i on i.id = l.ingredient_id
  union all
  select r.id, lower(r.name)
    from home_hub.recipes r
   where not exists (select 1 from home_hub.recipe_ingredients l where l.recipe_id = r.id)
), guesses as (
  select distinct on (lines.id) lines.id, words.protein
    from lines join words on lines.line ~ words.pattern
   where lines.line !~ '(broth|stock|bouillon|stuffing|seasoning|soup|gravy)'
   order by lines.id, words.rank
)
update home_hub.recipes r set protein = g.protein from guesses g where g.id = r.id and r.protein is null;

update home_hub.recipes set protein = 'meatless' where protein is null;
alter table home_hub.recipes
  alter column protein set default 'meatless',
  alter column protein set not null,
  add constraint recipes_protein_check check (protein in ('chicken','beef','pork','turkey','fish','powder','meatless'));

alter table home_hub.recipes drop column category;

create or replace function home_hub.list_recipes(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', r.name, 'protein', r.protein, 'servings', r.servings, 'notes', r.notes,
             'photoPath', r.photo_path, 'photoUrl', r.photo_url, 'steps', r.steps,
             'ingredients', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'ingredientId', l.ingredient_id, 'name', coalesce(i.name, l.original_text), 'storeId', i.default_store_id,
                        'section', l.section, 'quantity', l.quantity, 'quantityMax', l.quantity_max, 'unit', l.unit,
                        'note', l.note, 'optional', l.optional, 'text', l.original_text)
                      order by l.sort_order, l.created_at, l.id), '[]'::jsonb)
                 from home_hub.recipe_ingredients l
                 left join home_hub.ingredients i on i.id = l.ingredient_id
                where l.recipe_id = r.id))
           order by lower(r.name)), '[]'::jsonb)
      from home_hub.recipes r
     where r.archived_at is null);
end;
$$;

-- Adds a recipe when p_id is null. The photo only changes when p_recipe has "photo": {"path", "url"}.
-- Returns {"id", "recipes"}.
create or replace function home_hub.save_recipe(p_token text, p_id uuid, p_recipe jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform home_hub.require_device(p_token);

  -- A deleted recipe doesn't hold on to its name.
  update home_hub.recipes
     set name = name || ' (deleted ' || left(id::text, 8) || ')'
   where archived_at is not null and lower(name) = lower(trim(p_recipe->>'name'));

  if v_id is null then
    insert into home_hub.recipes (name, protein)
    values (trim(p_recipe->>'name'), coalesce(p_recipe->>'protein', 'meatless'))
    returning id into v_id;
  end if;

  update home_hub.recipes
     set name = trim(p_recipe->>'name'),
         protein = coalesce(p_recipe->>'protein', protein), -- an older screen sends none
         servings = (p_recipe->>'servings')::integer,
         notes = p_recipe->>'notes',
         steps = p_recipe->'steps',
         photo_path = case when p_recipe ? 'photo' then p_recipe->'photo'->>'path' else photo_path end,
         photo_url = case when p_recipe ? 'photo' then p_recipe->'photo'->>'url' else photo_url end
   where id = v_id and archived_at is null;
  if not found then raise exception 'recipe is gone'; end if;

  delete from home_hub.recipe_ingredients where recipe_id = v_id;
  insert into home_hub.recipe_ingredients
    (recipe_id, ingredient_id, section, quantity, quantity_max, unit, note, optional, original_text, sort_order)
  select v_id, (l->>'ingredientId')::uuid, l->>'section', (l->>'quantity')::numeric, (l->>'quantityMax')::numeric,
         l->>'unit', l->>'note', (l->>'optional')::boolean, l->>'text', n
    from jsonb_array_elements(p_recipe->'ingredients') with ordinality as t(l, n);

  return jsonb_build_object('id', v_id, 'recipes', home_hub.list_recipes(p_token));
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
