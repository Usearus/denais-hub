// Screens live in the address: #recipes, #recipes/ID, #recipes/ID/edit. Each level is one
// step in the browser's history, so Back goes up a level and Home knows how far to go.
// A recipe opened elsewhere is #plan/ID or #today/ID, or #home:ID from the home screen,
// which is only one step away.
const depth = () => (window.location.hash ? window.location.hash.split("/").length : 0);

/** Creating a shopping list: #create from the list at home, or #shopping/create and #plan/create. */
export function readCreate(hash: string) {
  const match = hash.match(/^#(?:(?:shopping|plan)\/)?create(\/review)?$/);
  return match && { review: !!match[1] };
}

/** The recipe an address is for, and the section it was opened from. */
export function readRecipe(hash: string) {
  const [, from, id, edit] = hash.match(/^#(recipes|plan|today|home)(?:[/:]([^/]+)(\/edit)?)?$/) ?? [];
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
