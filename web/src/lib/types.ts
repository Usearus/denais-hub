export type Profile = { id: string; name: string; color: string };
export type Store = { id: string; name: string; color: string };
/** No unit means it is counted, like "2 onions". */
export type Ingredient = { id: string; name: string; storeId: string; unit: string | null; recipes: number };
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
  category: string;
  servings: number | null;
  notes: string | null;
  photoPath: string | null;
  photoUrl: string | null;
  steps: Step[];
  ingredients: RecipeLine[];
};
export const CATEGORIES: Record<string, string> = {
  breakfast: "Breakfast",
  main: "Main",
  side: "Side",
  snack_dessert: "Snack/Dessert",
  drink: "Drink",
};
export type Item = { id: string; name: string; storeId: string; quantity: number; checked: boolean };

export const STORE_COLORS = ["sky", "peach", "mint", "lilac", "butter", "blush"];

export type HubState =
  | { access: "none" }
  | { access: "sign_in"; profiles: Profile[] }
  | { access: "full"; kind: "tablet" | "phone"; profile: Profile | null; stores: Store[]; items: Item[] };

export type FullState = Extract<HubState, { access: "full" }>;
