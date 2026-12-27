/* Real page addresses: /products, /categories/cake-bases, /products/round-cake-base, /account/orders/PAP-000001/track.
   Links are ordinary links; a click on one opens the page here without loading the site again.
   A section of the home page is /#range. The server knows the same addresses (backend/src/pages.js). */
const tell = () => dispatchEvent(new Event("sb-nav"));
/* where we are, as a link: "/products/round-cake-base" or "/#range" */
export const here = () => location.pathname + (location.pathname === "/" ? location.hash : "");
/* open a page of the shop; replace = the current page does not stay in the history */
export function go(to, replace) {
  if (to === here()) { tell(); return; }                /* the link you are already on: scroll there again */
  history[replace ? "replaceState" : "pushState"](null, "", to); tell();
}
export const swap = to => go(to, true);
/* the address follows a choice on the page (a category tab) without opening anything */
export const quiet = to => history.replaceState(history.state, "", to);

/* addresses from before December 2026: "#/product/x" → "/products/x" */
export function oldAddress(hash) {
  if (!/^#\//.test(hash) || hash === "#/login/ADMIN") return null;
  const [p, q = ""] = hash.slice(1).split("?"), [a, b, ...rest] = p.split("/").slice(1), tail = q ? "?" + q : "";
  if (!a) return "/" + tail;
  if (a === "s") return "/" + tail + (b ? "#" + b : "");
  if (a === "product") return b ? "/products/" + b + tail : "/products" + tail;
  if (a === "products" && b) return "/categories/" + decodeURIComponent(b).toLowerCase().replace(/[^a-z0-9]+/g, "-") + tail;
  if (["verify", "forgot", "reset"].includes(a)) return "/login" + tail;
  return "/" + [a, b, ...rest].filter(Boolean).join("/") + tail;
}
export function fixOldAddress() {
  const to = oldAddress(location.hash); if (!to) return false;
  history.replaceState(history.state, "", to.includes("?") || !location.search ? to : to.replace(/(#.*)?$/, h => location.search + h)); return true;
}
export function watchLinks() {
  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]"); if (!a || a.target || a.hasAttribute("download")) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /^\/(admin|api|uploads|assets|static|img)(\/|$)/.test(u.pathname) || (a.getAttribute("href")[0] === "#" && !oldAddress(u.hash))) return;
    e.preventDefault(); go(oldAddress(u.hash) || u.pathname + u.search + u.hash);
  });
  addEventListener("popstate", tell);
}

/* Links that lead UP a level ("All Orders", "Back to Shopping") must not add a page to the history:
   the new page's Back would return here and the visitor would bounce between the two for ever.
   If the page is already behind us, step back to it; otherwise it takes this page's place. */
const at = e => { if (!e.url) return ""; const u = new URL(e.url); return u.pathname + (u.pathname === "/" ? u.hash : ""); };
export function goUp(href) {
  const nav = window.navigation, i = nav?.currentEntry?.index ?? -1;
  if (i > 0) {
    const hit = nav.entries().slice(0, i).reverse().find(e => at(e) === href);
    if (hit) { nav.traverseTo(hit.key); return; }
  }
  swap(href);
}
/* Back from My Orders: when the pages just behind are checkout pages, go to the page before them (true = done) */
export function skipCheckout() {
  const nav = window.navigation, i = nav?.currentEntry?.index ?? -1;
  if (i < 1) return false;
  const before = nav.entries().slice(0, i).reverse(), done = e => /^\/checkout(\/|$)/.test(at(e));
  if (!done(before[0])) return false;
  const hit = before.find(e => !done(e));
  if (hit) nav.traverseTo(hit.key); else swap("/");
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
