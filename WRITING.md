# Home Hub writing guide

How the app talks. Short, plain, and the same everywhere. Check new screens against this.

## Voice

- **Say less.** No helper text, hints or instructions on screens. If a screen needs explaining, change the screen.
- **Plain words.** Talk like a person in a kitchen, not a system: "Can’t reach Home Hub", not "Network error".
- **Calm.** No exclamation marks, no blame, no jokes in errors.
- **North American English** and **US units**: color, favorite, gray; cups, tbsp, oz, lb, °F.

## What stays even though it's text

Only these explain anything:

- **Errors**: what went wrong and the next step.
- **Delete warnings**: what goes and that it can't be undone.
- **The banner**: offline, changes waiting, or a failed save.
- **Empty states**: one line and one action.

## Names

- **Tabs and their page titles match**: Today, Plan, Shop, Cook. The Today card that opens Shop is "Shopping".
- **Sentence case** everywhere: "Add item", "Create shopping list", not "Add Item".
- **Call things what people call them**: item (on the list), ingredient (in a recipe or Settings), meal (on the plan), recipe, store.
- **Meal slots**: Breakfast, Lunch, Dinner. "Eat out" for a meal that's not cooked at home.

## Buttons

- **Start with a verb** for actions: Add item, Save, Delete, Clear checked, Try again, New recipe.
- **One or two words** when the context is clear: Add, Save, Done, Edit.
- **Done** closes something already saved; **Save** saves; **Cancel** leaves without saving.
- **Destructive buttons say exactly what happens**: Delete, Discard. The safe choice says what you keep: Keep editing.
- **Icon-only buttons** need a label for screen readers: Back, Edit, Settings, Close.

## Messages

| Kind | Pattern | Examples |
|---|---|---|
| Error | What happened. Next step. | That didn’t save. Try again. · That code didn’t match. Try again. |
| Offline | State only | Can’t reach Home Hub · Offline · 3 changes waiting |
| Delete warning | Question title, short consequence | Delete Pasta?  You can’t undo this. |
| Discard | Question title | Discard changes? |
| Empty | What's missing, then one action | Nothing on the list (Add item) · No recipes match (Clear search) |
| Done toast | What happened, with a count | 3 items added to your list · 1 checked item cleared (Undo) |
| Validation | Ask for what's missing | Add a name. |

- **Errors end with a period**; labels, titles and buttons don't.
- **Questions only for decisions** the person makes now.

## Numbers, dates and times

- **Digits always**: 3 items, 2 left, Serves 4.
- **Quantities on the list** in parentheses after the name: Onions (2).
- **Counts with singular and plural**: 1 item, 2 items.
- **Times** without AM/PM on the clock (8:40), with them anywhere else (8:40 PM).
- **Dates** written out: Friday, December 11. Ranges: Dec 7 to Dec 13.

## Punctuation

- **Curly apostrophes and quotes**: can’t, didn’t, “Chipotle”.
- **Separator**: a middle dot with spaces ( · ) between two facts on one line.
- **Ellipsis** (…) only to stand for a name in a pattern, as in "Delete …?".
