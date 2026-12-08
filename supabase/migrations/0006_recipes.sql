-- Browse, add, edit and delete recipes.

create function home_hub.list_recipes(p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', r.name, 'category', r.category, 'servings', r.servings, 'notes', r.notes,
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
create function home_hub.save_recipe(p_token text, p_id uuid, p_recipe jsonb)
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
    insert into home_hub.recipes (name, category)
    values (trim(p_recipe->>'name'), p_recipe->>'category')
    returning id into v_id;
  end if;

  update home_hub.recipes
     set name = trim(p_recipe->>'name'),
         category = p_recipe->>'category',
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

-- Hides it rather than erasing it.
create function home_hub.delete_recipe(p_token text, p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.recipes set archived_at = now() where id = p_id and archived_at is null;
  return home_hub.list_recipes(p_token);
end;
$$;

revoke all on all functions in schema home_hub from public, anon, authenticated;
grant execute on all functions in schema home_hub to service_role;

notify pgrst, 'reload schema';
