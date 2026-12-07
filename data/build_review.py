"""Usage: python build_review.py <old-planner.csv> <output.xlsx>   (needs openpyxl)"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from clean_recipes import parse

recipes, ingredients = parse(sys.argv[1])
wb = Workbook()
edit, head, flag = (PatternFill('solid', fgColor=c) for c in ('FFF9D6', '3D4658', 'FBE3D6'))
LABEL = {'main': 'Main', 'side': 'Side', 'breakfast': 'Breakfast', 'snack_dessert': 'Snack/Dessert', 'drink': 'Drink'}

def sheet(title, cols, rows, editable=()):
    ws = wb.create_sheet(title)
    ws.append([c for c, _ in cols])
    for r in rows: ws.append(r)
    for i, (c, w) in enumerate(cols, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = w
        h = ws.cell(1, i); h.font = Font(name='Arial', bold=True, color='FFFFFF'); h.fill = head
        for row in ws.iter_rows(min_row=2, min_col=i, max_col=i):
            row[0].font = Font(name='Arial', size=10)
            row[0].alignment = Alignment(wrap_text=True, vertical='top')
            if c in editable: row[0].fill = edit
    ws.freeze_panes = 'B2'; ws.auto_filter.ref = ws.dimensions
    return ws

ws = wb.active; ws.title = 'Start here'; ws.column_dimensions['A'].width = 100
for t in ['Home Hub recipe import: please review', '',
  'Change the yellow cells. Leave the sheet names and column headers as they are.', '',
  '1. Ingredients: check the store for each one. Pick from the list: Costco, Kroger or Farmers market. The stores are suggestions.',
  '2. Ingredients: the "Please check" column shows old wording that was unclear. Look at these first, and tell Claude if the ingredient is wrong.',
  '3. Recipes: add servings if you know them, as a whole number like 4. Blank is fine.',
  '4. Recipe lines: for reference, showing how each old line was read. Tell Claude if one is wrong.', '',
  'For ranges like 2-3 tbsp, the shopping list uses the larger amount. Water is never added to the list.']:
    ws.append([t])
for row in ws.iter_rows():
    row[0].font = Font(name='Arial', size=14 if row[0].row == 1 else 11, bold=row[0].row == 1); row[0].alignment = Alignment(wrap_text=True)

ws = sheet('Ingredients', [('Ingredient', 28), ('Store', 18), ('Please check', 36), ('Usual unit', 12), ('Recipes using it', 17), ('Old wording', 80)],
  [[n, v['store'], ' | '.join(v['check']) or None, v['unit'] or 'each', len(v['recipes']), ' | '.join(v['examples'])] for n, v in sorted(ingredients.items(), key=lambda x: x[0].lower())],
  ('Store',))
dv = DataValidation(type='list', formula1='"Costco,Kroger,Farmers market"', allow_blank=False, showErrorMessage=True); ws.add_data_validation(dv); dv.add(f'B2:B{ws.max_row}')
for row in ws.iter_rows(min_row=2, min_col=3, max_col=3):
    if row[0].value: row[0].fill = flag

def missing(r):
    return ', '.join(m for m, b in (('ingredients', not r['lines']), ('instructions', not r['steps']), ('photo name', not r['photo_file'])) if b) or None
ws = sheet('Recipes', [('Recipe', 46), ('Category', 15), ('Servings', 11), ('Archived', 11), ('Protein', 11), ('Method', 20), ('Calories', 11), ('Steps', 9), ('Ingredient lines', 17), ('Missing', 26), ('Source link', 60)],
  [[r['name'], LABEL[r['category']], None, 'Yes' if r['archived'] else 'No', r['protein'], ', '.join(r['methods']) or None, r['calories'], len(r['steps']), len(r['lines']), missing(r), r['source_url']] for r in recipes],
  ('Servings',))
dv = DataValidation(type='whole', operator='greaterThan', formula1='0', allow_blank=True, showErrorMessage=True); ws.add_data_validation(dv); dv.add(f'C2:C{ws.max_row}')

ws = sheet('Recipe lines', [('Recipe', 42), ('Section', 22), ('Amount', 10), ('Up to', 9), ('Unit', 11), ('Ingredient', 28), ('Note', 44), ('Optional', 11), ('Old wording', 60)],
  [[r['name'], l['section'], round(l['quantity'], 3) if l['quantity'] else None, l['quantity_max'], l['unit'], l['ingredient'] or '(water, not bought)', l['note'], 'Yes' if l['optional'] else None, l['original']] for r in recipes for l in r['lines']])
wb.save(sys.argv[2])
