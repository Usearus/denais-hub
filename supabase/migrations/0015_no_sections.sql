-- Recipes no longer show section headers. A step that started a section now starts with
-- its name, like "Pasta: Boil the water", and ingredients simply lose theirs.

with numbered as (
  select r.id, s.n, s.step,
         s.step->>'section' as section,
         lag(s.step->>'section') over (partition by r.id order by s.n) as before
    from home_hub.recipes r,
         jsonb_array_elements(r.steps) with ordinality as s(step, n)
   where exists (select 1 from jsonb_array_elements(r.steps) e where e->>'section' is not null)
), rebuilt as (
  select id,
         jsonb_agg(
           jsonb_build_object('text',
             case when section is not null and section is distinct from before
                  then section || ': ' || (step->>'text')
                  else step->>'text' end)
           order by n) as steps
    from numbered
   group by id
)
update home_hub.recipes r
   set steps = rebuilt.steps
  from rebuilt
 where r.id = rebuilt.id;

update home_hub.recipe_ingredients set section = null where section is not null;
