import type { Protein, Store } from "./types";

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

/** A first guess from the ingredients, for a recipe nobody has picked one for. */
export function guessProtein(name: string, ingredients: string[]): Protein {
  // With no ingredients written down yet, the name is all there is to go on.
  const lines = ingredients.length ? ingredients : [name];
  const names = lines.map((n) => n.toLowerCase()).filter((n) => !NOT_THE_MEAT.test(n));
  return WORDS.find(([, word]) => names.some((n) => word.test(n)))?.[0] ?? "meatless";
}

/** The catch-all store. It was called Other before. */
export const isUnassigned = (store: Store) => /^(unassigned|other)$/i.test(store.name.trim());
export const storeName = (store: Store) => (isUnassigned(store) ? "Unassigned" : store.name);
