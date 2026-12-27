/* Links that lead UP a level ("All Orders", "Back to Shopping") must not add a page to the history:
   the new page's Back would return here and the visitor would bounce between the two for ever.
   If the page is already behind us, step back to it; otherwise it takes this page's place. */
export function goUp(href) {
  const nav = window.navigation, at = nav?.currentEntry?.index ?? -1;
  if (at > 0) {
    const hit = nav.entries().slice(0, at).reverse().find(e => { if (!e.url) return false; const u = new URL(e.url); return u.pathname === location.pathname && u.hash === href; });
    if (hit) { nav.traverseTo(hit.key); return; }
  }
  location.replace(href);
}
/* Back from My Orders: when the pages just behind are checkout pages, go to the page before them (true = done) */
export function skipCheckout() {
  const nav = window.navigation, at = nav?.currentEntry?.index ?? -1;
  if (at < 1) return false;
  const before = nav.entries().slice(0, at).reverse(), done = e => !!e.url && /^#\/checkout(\/|$)/.test(new URL(e.url).hash);
  if (!done(before[0])) return false;
  const hit = before.find(e => !done(e));
  if (hit) nav.traverseTo(hit.key); else location.replace("#/");
  return true;
}
/* true when the last page change was the browser's or phone's own Back/Forward, not a link */
let stepped = false;
window.navigation?.addEventListener("navigate", e => { stepped = e.navigationType === "traverse"; });
export const byBrowserBack = () => stepped;
/* onClick for such a link; opening it in a new tab still works as usual */
export const upLink = e => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); goUp(e.currentTarget.getAttribute("href"));
};
