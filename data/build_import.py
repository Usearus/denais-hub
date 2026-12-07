"""Usage: python build_import.py <old-planner.csv> <output folder>
Writes import-0.sql (ingredients) and import-1..n.sql (recipes), in a compact text form the SQL unpacks."""
import sys, pathlib
from clean_recipes import parse

recipes, ingredients = parse(sys.argv[1])
out = pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True)

def row(*v):
    v = ['' if x is None else str(x).replace('\n', '⏎') for x in v]
    assert not any('~' in x or '$d$' in x for x in v), v
    return '~'.join(v)
def n(x): return None if x is None else f'{x:.3f}'.rstrip('0').rstrip('.')

groups = {}
for k, v in sorted(ingredients.items()): groups.setdefault((v['store'], v['unit']), []).append(k)
(out / 'import-0.sql').write_text("""insert into home_hub.ingredients (name, default_store_id, default_unit)
select n, s.id, nullif(split_part(l,'~',2),'')
from unnest(string_to_array($d$""" + '\n'.join(row(s, u, '|'.join(k)) for (s, u), k in groups.items()) + """$d$, E'\\n')) l
join home_hub.stores s on s.name = split_part(l,'~',1), unnest(string_to_array(split_part(l,'~',3),'|')) n;
""", encoding='utf-8', newline='\n')

blocks = []
for r in recipes:
    b = [row('R', r['name'], r['category'], 'x' if r['archived'] else None, r['protein'], ','.join(r['methods']), r['calories'], r['source_url'], r['notes'])]
    sec = None
    for l in r['lines']:
        if l['section'] != sec: sec = l['section']; b.append(row('#', sec))
        b.append(row('I', n(l['quantity']), n(l['quantity_max']), l['unit'], l['ingredient'], l['note'], 'x' if l['optional'] else None, l['original']))
    if sec: b.append('#~')
    sec = None
    for s in r['steps']:
        if s['section'] != sec: sec = s['section']; b.append(row('#', sec))
        b.append(row('S', s['text']))
    blocks.append('\n'.join(b))

HEAD = """do $do$
declare l text; f text[]; r uuid; sec text; k int; ing uuid;
begin
foreach l in array string_to_array($d$"""
TAIL = """$d$, E'\\n') loop
 f := string_to_array(replace(l,'⏎',E'\\n'),'~','');
 if f[1]='R' then
  sec := null; k := 0;
  insert into home_hub.recipes(name,category,archived_at,protein,methods,calories,source_url,notes)
  values(f[2],f[3],case when f[4]='x' then now() end,f[5],coalesce(string_to_array(f[6],','),'{}'),f[7]::int,f[8],f[9]) returning id into r;
 elsif f[1]='#' then sec := f[2];
 elsif f[1]='I' then
  k := k+1; ing := null;
  if f[5] is not null then select id into strict ing from home_hub.ingredients where name=f[5]; end if;
  insert into home_hub.recipe_ingredients(recipe_id,ingredient_id,section,quantity,quantity_max,unit,note,optional,original_text,sort_order)
  values(r,ing,sec,f[2]::numeric,f[3]::numeric,f[4],f[6],f[7] is not null,f[8],k);
 elsif f[1]='S' then
  update home_hub.recipes set steps=steps||jsonb_build_array(jsonb_build_object('section',sec,'text',f[2])) where id=r;
 else raise exception 'bad line %', l;
 end if;
end loop;
end $do$;
"""
size = 20
for i in range(0, len(blocks), size):
    (out / f'import-{i // size + 1}.sql').write_text(HEAD + '\n'.join(blocks[i:i + size]) + TAIL, encoding='utf-8', newline='\n')
