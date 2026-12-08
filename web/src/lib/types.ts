export type Profile = { id: string; name: string; color: string };
export type Store = { id: string; name: string; color: string };
/** No unit means it is counted, like "2 onions". */
export type Ingredient = { id: string; name: string; storeId: string; unit: string | null; recipes: number };
export type Item = { id: string; name: string; storeId: string; quantity: number; checked: boolean };

export const STORE_COLORS = ["sky", "peach", "mint", "lilac", "butter", "blush"];

export type HubState =
  | { access: "none" }
  | { access: "sign_in"; profiles: Profile[] }
  | { access: "full"; kind: "tablet" | "phone"; profile: Profile | null; stores: Store[]; items: Item[] };

export type FullState = Extract<HubState, { access: "full" }>;
