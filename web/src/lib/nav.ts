// Screens live in the address: #recipes, #recipes/ID, #recipes/ID/edit. Each level is one
// step in the browser's history, so Back goes up a level and Home knows how far to go.
const depth = () => (window.location.hash ? window.location.hash.split("/").length : 0);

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
