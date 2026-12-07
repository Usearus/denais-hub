export type Item = { id: number; store: string; name: string; count: number; checked: boolean };

// Install test only: the list lives in server memory and resets when the server restarts.
const seed: Item[] = [
  { id: 1, store: "Costco", name: "Chicken thighs", count: 2, checked: false },
  { id: 2, store: "Costco", name: "Salmon fillets", count: 1, checked: false },
  { id: 3, store: "Costco", name: "Coffee", count: 1, checked: false },
  { id: 4, store: "Kroger", name: "Plain yogurt", count: 2, checked: false },
  { id: 5, store: "Kroger", name: "Crushed tomatoes", count: 2, checked: false },
  { id: 6, store: "Farmers market", name: "Onions", count: 4, checked: false },
];

const store = globalThis as typeof globalThis & { homeHubItems?: Item[] };

export function getItems(): Item[] {
  return (store.homeHubItems ??= seed);
}

export function setChecked(id: number, checked: boolean): boolean {
  const item = getItems().find((i) => i.id === id);
  if (!item) return false;
  item.checked = checked;
  return true;
}
