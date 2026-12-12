import type { Recipe, Store } from "./types";

/** Recipe filters, worked out from each recipe's ingredients. */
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

// Chicken broth or stuffing mix doesn't make a chicken dish.
const NOT_THE_MEAT = /broth|stock|bouillon|stuffing|seasoning|soup|gravy/;
const WORDS: [Protein, RegExp][] = [
  ["chicken", /\bchicken\b/],
  ["turkey", /\bturkey\b/],
  ["beef", /\b(beef|steaks?|sirloin|brisket|ribeye|chuck|veal)\b/],
  ["pork", /\b(pork|bacon|ham|prosciutto|pepperoni|chorizo|andouille|italian sausage|salami|pancetta)\b/],
  ["fish", /\b(fish|salmon|tilapia|cod|tuna|shrimp|halibut|trout|scallops?|crab|mahi)\b/],
  ["powder", /\bprotein (powder|shake)\b|\bwhey\b/],
];

export function proteins(recipe: Recipe): Protein[] {
  // With no ingredients written down yet, the name is all there is to go on.
  const lines = recipe.ingredients.length ? recipe.ingredients.map((l) => l.name ?? "") : [recipe.name];
  const names = lines.map((n) => n.toLowerCase()).filter((n) => !NOT_THE_MEAT.test(n));
  const found = WORDS.filter(([, word]) => names.some((n) => word.test(n))).map(([key]) => key);
  return found.length ? found : ["meatless"];
}

/** The catch-all store. It was called Other before. */
export const isUnassigned = (store: Store) => /^(unassigned|other)$/i.test(store.name.trim());
export const storeName = (store: Store) => (isUnassigned(store) ? "Unassigned" : store.name);
