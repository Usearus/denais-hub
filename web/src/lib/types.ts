export type Profile = { id: string; name: string; color: string };
export type Store = { id: string; name: string; color: string };
/** No unit means it is counted, like "2 onions". Skipped means it was already at home last time. */
export type Ingredient = { id: string; name: string; storeId: string; unit: string | null; skipped: boolean; recipes: number };
/** With no ingredientId it is never bought, like water, and `name` is the recipe's own wording (`text`). */
export type RecipeLine = {
  ingredientId: string | null;
  name: string;
  storeId: string | null;
  section: string | null;
  quantity: number | null;
  quantityMax: number | null;
  unit: string | null;
  note: string | null;
  optional: boolean;
  text: string | null;
};
export type Step = { section?: string | null; text: string };
export type Recipe = {
  id: string;
  name: string;
  protein: Protein;
  servings: number | null;
  notes: string | null;
  photoPath: string | null;
  photoUrl: string | null;
  steps: Step[];
  ingredients: RecipeLine[];
};
/** Each recipe has one, used to filter recipes. */
export const PROTEINS = {
  chicken: "Chicken",
  beef: "Beef",
  pork: "Pork",
  turkey: "Turkey",
  fish: "Fish",
  powder: "Protein powder",
  meatless: "Meatless",
};
export type Protein = keyof typeof PROTEINS;
export const SLOTS = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
export type Slot = keyof typeof SLOTS;
/** One dish. With no recipeId there is nothing to open: "Eating out" (custom), or a deleted recipe. */
export const MEAL_KINDS = ["recipe", "eat_out", "frozen", "ingredient"] as const;
export type MealKind = (typeof MEAL_KINDS)[number];
export type Meal = {
  id: string;
  date: string;
  slot: Slot;
  recipeId: string | null;
  name: string;
  /** Without a recipe: eating out, a frozen meal, or one ingredient like "2 Eggs". */
  custom: boolean;
  kind: MealKind;
  ingredientId: string | null;
  quantity: number | null;
  unit: string | null;
  /** Its ingredients have been put on the shopping list. */
  added: boolean;
  photoPath: string | null;
  photoUrl: string | null;
};
/** Something added by hand before, offered again in the Add item sheet. */
export type ItemSuggestion = { id: string; name: string; storeId: string };
export type Item = { id: string; name: string; storeId: string; quantity: number; checked: boolean };

export const STORE_COLORS = ["sky", "peach", "mint", "lilac", "butter", "blush"];

export type HubState =
  | { access: "none" }
  | { access: "sign_in"; profiles: Profile[] }
  | {
      access: "full";
      kind: "tablet" | "phone";
      profile: Profile | null;
      stores: Store[];
      items: Item[];
      /** Around today; the meal plan loads the rest, again whenever `plan` changes. */
      meals: Meal[];
      plan: string;
    };

export type FullState = Extract<HubState, { access: "full" }>;
