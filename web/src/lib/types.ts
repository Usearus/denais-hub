export type Profile = { id: string; name: string; color: string };
export type Store = { id: string; name: string; color: string };
export type Item = { id: string; name: string; storeId: string; quantity: number; checked: boolean };

export type HubState =
  | { access: "none" }
  | { access: "sign_in"; profiles: Profile[] }
  | { access: "full"; kind: "tablet" | "phone"; profile: Profile | null; stores: Store[]; items: Item[] };

export type FullState = Extract<HubState, { access: "full" }>;
