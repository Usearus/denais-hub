// Screens live in the address: #recipes, #recipes/ID, #recipes/ID/edit. Each level is one
// step in the browser's history, so Back goes up a level and Home knows how far to go.
// A recipe opened elsewhere is #plan/ID, or #home:ID from Today, which is the home screen
// and so only one step away.
const depth = () => (window.location.hash ? window.location.hash.split("/").length : 0);

/** The tab an address belongs to, and whether it is a screen further in, which hides the tabs. */
export function readTab(hash: string) {
  const [, section = "", rest] = hash.match(/^#(plan|shopping|recipes)(\/.+)?$/) ?? [];
  return { section, inside: !!rest || /^#(home:|settings|apps)/.test(hash) };
}

/** Stores and ingredients live under Shop: #shopping/stores. Older addresses had them in settings. */
export function readManage(hash: string) {
  return hash.match(/^#(?:shopping|settings)\/(stores|ingredients)$/)?.[1];
}

/** Creating a shopping list: #shopping/create or #plan/create. */
export function readCreate(hash: string) {
  const match = hash.match(/^#(?:shopping|plan)\/create(\/review)?$/);
  return match && { review: !!match[1] };
}

/** The recipe an address is for, and the section it was opened from. */
export function readRecipe(hash: string) {
  const [, from, id, edit] = hash.match(/^#(recipes|plan|home)(?:[/:]([^/]+)(\/edit)?)?$/) ?? [];
  return from && (id || from === "recipes") ? { from, id, edit: !!edit } : null;
}

/** Switches section; "" is the home screen. */
export function goTo(section: string) {
  const levels = depth();
  if (!section) {
    if (levels) window.history.go(-levels);
    return;
  }
  if (!levels) {
    window.location.hash = section;
    return;
  }
  const swap = () => window.location.replace(`#${section}`);
  if (levels === 1) return swap();
  window.addEventListener("popstate", swap, { once: true });
  window.history.go(1 - levels);
}
