"""Turns the old meal planner CSV into clean recipes and ingredients.

parse(csv_path) -> (recipes, ingredients). Nothing is written to a database here.
"""
import csv, re
from fractions import Fraction

C, K, F = 'Costco', 'Kroger', 'Farmers market'
# First match wins: pattern, ingredient name, suggested store, default unit (None = counted)
RULES = [
 (r'soda water', 'Soda water', K, 'bottle'), (r'\bwater\b', None, None, None),
 # seasonings
 (r'lemon[- ]pepper', 'Lemon pepper seasoning', K, 'tsp'),
 (r'(red pepper|chili) flakes|red chili flakes|crushed red pepper|^red pepper$', 'Red pepper flakes', K, 'tsp'),
 (r'bell pepper|green pepper', 'Bell pepper', F, None), (r'cayenne', 'Cayenne pepper', K, 'tsp'),
 (r'chile ancho', 'Ancho chiles', K, None), (r'pickle juice', 'Pickles', K, 'jar'),
 (r'taco seasoning', 'Taco seasoning', K, 'tbsp'), (r'chili seasoning', 'Chili seasoning packet', K, 'packet'),
 (r'cajun', 'Cajun seasoning', K, 'tsp'), (r'italian seasoning', 'Italian seasoning', K, 'tsp'),
 (r'seasoning salt', 'Seasoning salt', K, 'tsp'), (r'onion salt', 'Onion salt', K, 'tsp'), (r'garlic salt', 'Garlic salt', K, 'tsp'),
 (r'brisket rub', 'Brisket rub', K, 'tbsp'), (r'smoked paprika', 'Smoked paprika', K, 'tsp'), (r'paprika', 'Paprika', K, 'tsp'),
 (r'garlic powder', 'Garlic powder', K, 'tsp'), (r'onion powder', 'Onion powder', K, 'tsp'), (r'chili powder', 'Chili powder', K, 'tsp'),
 (r'cocoa powder', 'Cocoa powder', K, 'tbsp'), (r'baking powder', 'Baking powder', K, 'tsp'), (r'baking soda', 'Baking soda', K, 'tsp'),
 (r'chocolate protein powder', 'Chocolate protein powder', C, 'scoop'), (r'protein powder', 'Protein powder', C, 'scoop'),
 (r'cumin', 'Cumin', K, 'tsp'), (r'cinnamon stick', 'Cinnamon sticks', K, None), (r'cinnamon', 'Cinnamon', K, 'tsp'),
 (r'dried mustard', 'Dry mustard', K, 'tbsp'), (r'mustard', 'Mustard', K, None), (r'xanthan', 'Xanthan gum', K, 'tsp'),
 (r'vanilla core power', 'Vanilla protein shake', C, 'bottle'), (r'chocolate protein shake', 'Chocolate protein shake', C, 'bottle'), (r'pudding mix', 'Vanilla pudding mix', K, 'tbsp'),
 (r'vanilla', 'Vanilla extract', K, 'tsp'), (r'nutritional yeast', 'Nutritional yeast', K, 'tbsp'),
 # sauces and jars
 (r'vodka sauce', 'Vodka sauce', K, 'jar'), (r'marinara', 'Marinara sauce', C, 'jar'), (r'pizza sauce', 'Pizza sauce', K, 'jar'),
 (r'bbq', 'BBQ sauce (no sugar)', K, None), (r'hot sauce', 'Hot sauce', K, 'tbsp'), (r'worcestershire', 'Worcestershire sauce', K, 'tbsp'),
 (r'soy sauce', 'Soy sauce', K, 'cup'), (r'coconut aminos', 'Coconut aminos', K, 'tbsp'), (r'salad dressing', 'Italian salad dressing', K, 'cup'),
 (r'tomato pesto', 'Sun-dried tomato pesto', K, 'tbsp'), (r'sun-dried tomato', 'Sun-dried tomatoes', K, 'cup'), (r'tomato paste', 'Tomato paste', K, 'tbsp'),
 (r'tomato sauce', 'Tomato sauce', K, 'cup'), (r'grape tomato', 'Grape tomatoes', F, 'cup'), (r'tomato', 'Tomatoes', F, None),
 (r'pesto pasta', 'Pesto pasta', K, 'bag'), (r'basil pesto', 'Basil pesto', C, 'oz'), (r'mayonnaise', 'Mayonnaise', K, None), (r'\bjam\b', 'Jam', K, 'tsp'),
 (r'maple syrup', 'Maple syrup', C, 'tsp'),
 # broth and canned
 (r'beef broth', 'Beef broth', K, 'cup'), (r'broth|stock', 'Chicken broth', C, 'cup'), (r'cream of mushroom', 'Cream of mushroom soup', K, 'can'),
 (r'black beans', 'Black beans', K, 'can'), (r'red beans', 'Red beans', K, 'can'), (r'\bcorn$', 'Canned corn', K, 'can'),
 (r'fried onions', 'French fried onions', K, 'box'), (r'stuffing', 'Chicken stuffing mix', K, 'box'),
 # bread and dough
 (r'corn tortilla', 'Corn tortillas', K, None), (r'tortilla', 'Flour tortillas', K, None), (r'sandwich buns|buns', 'Buns', K, None),
 (r'english muffin', 'English muffins', K, None), (r'flaky biscuits', 'Flaky biscuits', K, 'can'), (r'crescent rolls', 'Crescent rolls', K, 'can'),
 (r'panko', 'Panko breadcrumbs', K, 'cup'), (r'breadcrumbs', 'Seasoned breadcrumbs', K, 'cup'), (r'\bbread\b', 'Bread', K, 'slice'),
 (r'dippers', 'Dippers', K, 'bag'), (r'cookies', 'HighKey cookies', K, None),
 # meat and fish
 (r'turkey meatballs', "Frozen turkey meatballs", K, 'bag'), (r'ground turkey', 'Ground turkey', C, 'lb'), (r'turkey', 'Whole turkey', K, None),
 (r'ground beef', 'Ground beef', C, 'lb'), (r'ground meat', 'Ground beef', C, 'lb'), (r'meat of choice', 'Meat of choice', K, None),
 (r'chicken sausage', 'Chicken sausage', C, 'oz'), (r'andouille', 'Andouille sausage', K, 'package'), (r'italian sausage', 'Italian sausage', K, None),
 (r'smoked sausage', 'Smoked sausage', K, None), (r'chorizo', 'Chorizo', K, None), (r'brisket', 'Brisket', C, None), (r'\bham\b', 'Deli ham', K, 'lb'),
 (r'drumstick', 'Chicken drumsticks', C, None), (r'chicken thigh', 'Chicken thighs', C, 'lb'), (r'tenders|tenderloin', 'Chicken tenders', C, 'lb'),
 (r'cutlet', 'Chicken cutlets', C, None), (r'chicken', 'Chicken breast', C, 'lb'),
 (r'flank steak', 'Flank steak', C, 'lb'), (r'striploin', 'Strip steak', C, None), (r'sirloin|steak', 'Sirloin steak', C, 'lb'),
 (r'bone-in pork', 'Bone-in pork chops', C, None), (r'pork chop', 'Boneless pork chops', C, None),
 (r'salmon', 'Salmon', C, 'lb'), (r'tilapia', 'Tilapia', C, 'lb'),
 # dairy and eggs
 (r'\beggs?\b', 'Eggs', C, None), (r'almond butter', 'Almond butter', C, 'tbsp'), (r'ghee', 'Ghee', C, 'tbsp'), (r'buttermilk', 'Buttermilk', K, 'cup'),
 (r'butter', 'Butter', C, 'tbsp'), (r'almond milk', 'Almond milk', C, 'cup'), (r'coconut milk', 'Coconut milk', K, 'can'), (r'coconut cream', 'Coconut cream', K, 'cup'),
 (r'heavy cream', 'Heavy cream', K, 'cup'), (r'half-and-half', 'Half-and-half', K, 'cup'), (r'milk', 'Milk', K, 'cup'), (r'yogurt', 'Greek yogurt', C, 'cup'),
 (r'cottage cheese', 'Cottage cheese', K, 'cup'), (r'parmesan', 'Parmesan cheese', C, 'cup'), (r'fresh mozzarella', 'Fresh mozzarella', K, 'ball'),
 (r'mozzarella', 'Shredded mozzarella', C, 'cup'), (r'cheddar', 'Cheddar cheese', K, 'oz'), (r'queso blanco', 'Queso blanco', K, None),
 (r'low-fat cheese', 'Shredded cheese (low-fat)', K, None), (r'cheese', 'Sliced cheese', K, 'slice'),
 # baking, grains, pasta
 (r'almond flour', 'Almond flour', C, 'cup'), (r'coconut flour', 'Coconut flour', K, 'cup'), (r'flour', 'All-purpose flour', K, 'cup'),
 (r'brown sugar', 'Brown sugar', K, 'tbsp'), (r'sugar', 'Granulated sugar', K, 'cup'), (r'cornstarch', 'Cornstarch', K, 'cup'),
 (r'\boats\b', 'Rolled oats', C, 'cup'), (r'raisins', 'Raisins', K, 'cup'), (r'dried cranberries', 'Dried cranberries', C, None), (r'flax', 'Flax seed', C, 'tbsp'),
 (r'linguine', 'Linguine', K, 'oz'), (r'fettuccine', 'Fettuccine', K, 'oz'), (r'penne', 'Penne pasta', K, 'oz'), (r'spaghetti', 'Spaghetti', K, None),
 (r'ravioli', 'Ravioli', K, 'bag'), (r'gluten-free pasta', 'Gluten-free pasta', K, 'oz'), (r'pasta', 'Pasta', K, 'box'),
 (r'jasmine rice', 'Jasmine rice', C, 'cup'), (r'basmati', 'Basmati rice', C, 'cup'), (r'chickpea rice', 'Chickpea rice', K, None),
 (r'mexican rice', 'Mexican rice', K, None), (r'quinoa', 'Quinoa', C, 'cup'),
 # oil
 (r'spray', 'Cooking spray', K, None), (r'olive.*oil', 'Olive oil', C, 'tbsp'), (r'\boil\b|cooking fat', 'Cooking oil', C, 'tbsp'),
 # produce
 (r'asparagus', 'Asparagus', F, 'bunch'), (r'broccoli', 'Broccoli', F, 'cup'), (r'zucchini', 'Zucchini', F, None), (r'squash', 'Yellow squash', F, 'cup'),
 (r'canned green beans', 'Canned green beans', K, 'can'), (r'green beans', 'Green beans', F, 'lb'), (r'green peas', 'Frozen peas', K, 'cup'), (r'spinach', 'Spinach', F, 'oz'), (r'carrot', 'Carrots', F, None), (r'celery', 'Celery', F, None),
 (r'sweet potato', 'Sweet potatoes', F, None), (r'russet', 'Russet potatoes', F, None), (r'potato', 'Baby potatoes', F, None),
 (r'shallot', 'Shallots', F, None), (r'onion', 'Onion', F, None), (r'garlic', 'Garlic', F, 'clove'),
 (r'lemon', 'Lemon', F, None), (r'lime', 'Limes', F, None), (r'banana', 'Bananas', F, None), (r'orange juice', 'Orange juice', K, 'cup'),
 (r'apple cider', 'Apple cider', K, 'cup'), (r'\borange\b', 'Orange', F, None), (r'\bapple\b', 'Apple', F, None), (r'\bpear\b', 'Pear', F, None), (r'\bdill\b', 'Fresh dill', F, 'cup'),
 # drinks
 (r'red wine', 'Red wine', K, 'bottle'), (r'amaretto', 'Amaretto', K, 'cup'), (r'espresso', 'Espresso pods', K, None),
 # herbs: FRESH / DRIED is added by name()
 (r'parsley', 'Parsley', 'herb', 'tbsp'), (r'basil', 'Basil', 'herb', 'tsp'), (r'thyme', 'Thyme', 'herb', 'tsp'),
 (r'rosemary', 'Rosemary', 'herb', 'tbsp'), (r'sage', 'Sage', 'herb', 'sprig'), (r'oregano', 'Oregano', 'herb', 'tsp'),
 (r'\bsalt\b', 'Salt', K, 'tsp'), (r'pepper', 'Black pepper', K, 'tsp'),
]
UNITS = {u: c for c, us in {
 'tsp': 'tsp', 'tbsp': 'tbsp', 'cup': 'cup cups', 'oz': 'oz', 'lb': 'lb', 'can': 'can cans', 'jar': 'jar', 'bag': 'bag', 'box': 'box', 'bottle': 'bottle',
 'package': 'package packages', 'slice': 'slice slices', 'clove': 'clove cloves', 'bunch': 'bunch bunches', 'sprig': 'sprig sprigs', 'scoop': 'scoop',
 'dash': 'dash dashes', 'spoonful': 'spoonful spoonfuls', 'ball': 'ball'}.items() for u in us.split()}

# Lines that hold several ingredients or an unusual amount, rewritten as plain lines.
SPLIT = {
 'Toppings (optional): jam, mustard, mayonnaise, etc.': ['Jam (optional)', 'Mustard (optional)', 'Mayonnaise (optional)'],
 'Thyme, parsley and black pepper': ['Thyme', 'Parsley', 'Black pepper'],
 'Oil, salt and pepper': ['Oil', 'Salt', 'Pepper'],
 '1 orange, 1 apple, 1 pear': ['1 orange', '1 apple', '1 pear'],
 'Juice of 1/2 lemon': ['1/2 lemon, juiced'],
 '2 tbsp + 2 tsp unsalted butter, room temperature': ['8 tsp unsalted butter, room temperature'],
 '1/4 cup dill and/or parsley, finely chopped': ['1/4 cup dill, finely chopped (and/or parsley)'],
 '4 lemon slices': ['1 lemon, 4 slices'],
 '2 cans green beans': ['2 cans canned green beans'],
}
CHECK = {  # lines where the wording leaves room for doubt
 'Cooking fat', 'Meat of choice', '1 lb ground meat', '1/2 tbsp red pepper', '1/4 tbsp red pepper', '1 steak',
 '3/4 cup any broth', 'Boneless, skinless chicken', '2 cups chicken, cooked and shredded', '4 small golden potatoes', '4 cups small diced potatoes',
 '2 tbsp olive or avocado oil', 'Dippers', 'Low-fat cheese', 'Mexican rice', '1/4 cup dill and/or parsley, finely chopped',
}
NUM = r'(?:\d+ \d+/\d+|\d+/\d+|\d+(?:\.\d+)?)'

def num(s):
    return float(sum(Fraction(p) for p in s.split()))

def one(text):
    """One plain line -> quantity, max, unit, ingredient, store, default unit, note, optional."""
    t, notes = text, []
    optional = 'optional' in t.lower()
    t = re.sub(r'^(Pinch|Splash) of ', lambda m: '1 ' + m[1].lower() + ' ', t)
    q = qm = unit = None
    m = re.match(rf'({NUM})(?:-({NUM}))? ', t)
    if m:
        q, qm = num(m[1]), num(m[2]) if m[2] else None
        t = t[m.end():]
        p = re.match(r'\(([^)]*)\) ', t)          # "1 (6 oz) can"
        if p: notes.append(p[1]); t = t[p.end():]
        t = re.sub(r'^heaping ', '', t)
        w = t.split(' ')[0].lower()
        if w in ('pinch', 'splash'): unit = w; t = t.split(' ', 1)[1]
        elif w in UNITS: unit = UNITS[w]; t = t.split(' ', 1)[1]
    t = re.sub(r'(boneless|skinless), (skinless|boneless)', r'\1 \2', t, flags=re.I)
    for p in re.findall(r'\(([^)]*)\)', t):
        if p.lower() != 'optional': notes.append(p)
    t = re.sub(r'\s*\([^)]*\)', '', t)
    head, _, tail = t.partition(', ')
    if tail: notes.insert(0, tail)
    low = re.sub(r'^of ', '', head.lower())
    # "5 basil leaves", "3 garlic cloves", "8 oz asparagus spears"
    if q and not unit:
        if re.search(r'garlic cloves?$', low): unit = 'clove'
        elif low.endswith('basil leaves'): unit = 'leaf'
    for pat, name, store, du in RULES:
        if re.search(pat, low):
            if store == 'herb':
                fresh = ('fresh' in text.lower() or unit in ('cup', 'sprig', 'leaf') or 'leaves' in low or low.startswith('minced')
                         or (tail and 'optional' not in tail)) and 'dried' not in low
                name, store = (f'Fresh {name.lower()}', F) if fresh else (f'Dried {name.lower()}', K)
            return dict(quantity=q, quantity_max=qm, unit=unit, ingredient=name, store=store, default_unit=du,
                        note='; '.join(notes) or None, optional=optional)
    raise ValueError('No ingredient rule for: ' + text)

def expand(line):
    if line in SPLIT: return SPLIT[line]
    m = re.match(r'(1 pinch |Pinch of )?((?:kosher )?salt) and (.*pepper)(,.*)?$', line, re.I)
    if m: return [(m[1] or '') + x + (m[4] or '') for x in (m[2], m[3])]
    return [line]

def steps(text):
    out, section = [], None
    for l in (x.strip() for x in text.split('\n')):
        if not l: continue
        if re.match(r'\d+\.\s', l): out.append(dict(section=section, text=re.sub(r'^\d+\.\s*', '', l)))
        elif l.endswith(':') and len(l) < 60: section = l[:-1]
        elif out and out[-1]['section'] == section: out[-1]['text'] += '\n' + l
        else: out.append(dict(section=section, text=l))
    # Doneness choices are one step, not three; a trailing "Note" section becomes recipe notes.
    bake = [s for s in out if s['section'] == 'Bake For']
    if bake:
        i = out.index(bake[0])
        out[i:i + len(bake)] = [dict(section=out[i - 1]['section'], text='Bake for:\n' + '\n'.join(s['text'] for s in bake))]
    notes = '\n'.join(s['text'] for s in out if s['section'] == 'Note') or None
    return [s for s in out if s['section'] != 'Note'], notes

CAT = {'Main': 'main', 'Side': 'side', 'Breakfast': 'breakfast', 'Snack/Dessert': 'snack_dessert', 'Drink/Shake': 'drink'}

def parse(path):
    recipes, ingredients = [], {}
    for x in csv.DictReader(open(path, encoding='utf-8-sig', newline='')):
        lines, section, n_src = [], None, 0
        for raw in (l.strip() for l in x['Ingredients'].split('\n')):
            if not raw: continue
            if raw.endswith(':'):
                section = raw[:-1].strip(); continue
            n_src += 1
            if section == 'Thickener (Option 1)': continue   # Creami: Chocolate uses the pudding mix
            for part in expand(raw):
                d = one(part)
                if section and 'optional' in section.lower(): d['optional'] = True
                if section == 'Thickener (Option 2)': d['note'] = None
                d.update(section='Thickener' if section == 'Thickener (Option 2)' else section, original=raw, check=raw in CHECK)
                lines.append(d)
                if d['ingredient']:
                    i = ingredients.setdefault(d['ingredient'], dict(store=d['store'], unit=d['default_unit'], recipes=set(), examples=[], check=[]))
                    i['recipes'].add(x['Name']); i['check'] += [raw] if d['check'] and raw not in i['check'] else []
                    if raw not in i['examples']: i['examples'].append(raw)
        src = x['Source'].strip()
        method, notes = steps(x['Instructions'])
        recipes.append(dict(name=x['Name'].strip(), category=CAT[x['Category']], protein=None if x['Protein'] == 'None' else x['Protein'],
            methods=[m.strip() for m in x['Method'].split(',') if m.strip()], calories=int(x['Calories (1 Serving)'] or 0) or None,
            source_url=src or None, archived=x['Archived'] == 'Yes', photo_file=x['Photo (file name)'].strip() or None,
            steps=method, notes=notes, lines=lines, source_lines=n_src))
    return recipes, ingredients
