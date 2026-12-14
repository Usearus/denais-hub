-- Recipe ingredients no longer carry notes like "minced" or "to taste". "Optional" stays.

update home_hub.recipe_ingredients set note = null where note is not null;
