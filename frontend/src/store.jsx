import { fixOldAddress, go, quiet } from "./nav.js";
import { sizeDot, spSize } from "./size.js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { catName, byId, COLOURS, fixQty, isOffline, newId, tiersOf, unitOf } from "./data.js";
import { LEGAL } from "./legal.js";
/* the new shop animations (fly to cart, checkmarks) respect the device's reduced-motion setting */
export const REDUCE_UI = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
import { api } from "./api.js";
import { count, itemOf } from "./analytics.js";
import { flyToCart } from "./components/fly.js";

/* Shared state: cart, saved list, signed-in customer, toast, confirm dialog, cart drawer, menu,
   the home grid's filter and the contact form's message (the cart can prefill it).
   Cart and saved list work for guests in localStorage (same keys as the original page);
   once the customer signs in they are merged with the copy kept on the server and synced. */
const Store = createContext(null);
export const useStore = () => useContext(Store);

const load = (key, ok) => {
  try { return JSON.parse(localStorage.getItem(key) || "[]").map(x => (typeof x === "string" ? newId(x) : x?.id ? { ...x, id: newId(x.id) } : x)).filter(ok); } catch { return []; }
};
const persist = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
const valid = c => byId(c.id) && (COLOURS[c.colour] || c.colour === "mixed") && byId(c.id).sizes.some(z => z[0] === c.size);
const toServer = cart => cart.map(c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom, ...(c.customId ? { customId: c.customId } : {}) }));
/* a cart line: product, size, colour and, for printed boards, the saved design (each design is its own line) */
export const lineKey = c => [c.id, c.size, c.colour, !!c.custom, c.custom ? c.customId || "" : ""].join("|");
const fromServer = items => items.map(i => ({ id: i.id, size: i.size, colour: i.colour, packs: i.qty, ...(i.custom ? { custom: true, ...(i.customId ? { customId: i.customId } : {}) } : {}) })).filter(valid);

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(() => load("sb-cart", valid).map(c => ({ ...c, packs: fixQty(byId(c.id), c.packs, c.size, c.custom) })));
  const [wish, setWish] = useState(() => load("sb-wish", byId));
  const [user, setUser] = useState(null);
  const userRef = useRef(null); userRef.current = user;
  const [authReady, setAuthReady] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shopF, setShopF] = useState("All");
  const [quoteMsg, setQuoteMsg] = useState("");
  const [buybar, setBuybar] = useState(null);
  const bumpRef = useRef(null);           /* the header cart button, for its bump animation */
  const ttRef = useRef(0);
  const synced = useRef(false);           /* server copy loaded: later changes are pushed */

  useEffect(() => persist("sb-cart", cart), [cart]);
  useEffect(() => persist("sb-wish", wish), [wish]);

  const toast = useCallback((m, title, kind) => {
    setToastMsg({ m, title, kind, n: Date.now() });
    clearTimeout(ttRef.current);
    ttRef.current = setTimeout(() => setToastMsg(t => (t ? { ...t, off: true } : t)), kind ? 5000 : 2600);
  }, []);

  /* confirm({ title, body, ok, danger }) → Promise<boolean>, shown as a PAPYRON-styled modal */
  const confirm = useCallback(opts => new Promise(res => setDialog({ ...opts, done: v => { setDialog(null); res(v); } })), []);

  /* sign-in: merge the guest cart and saved list into the account's copies.
     restore = the page was just loaded with a session that already existed (not a login): the server's copy is the truth,
     so take it as it is. Merging the browser's old copy here would put items that were already paid for back in the cart. */
  const signedIn = useCallback(async (u, { restore = false } = {}) => {
    setUser(u);
    if (!u) { synced.current = false; return; }
    try {
      const [c, w] = await Promise.all(restore ? [api("cart"), api("wishlist")] : [
        api("cart/merge", { method: "POST", body: { items: toServer(load("sb-cart", valid)) } }),
        api("wishlist/merge", { method: "POST", body: { ids: load("sb-wish", byId) } }),
      ]);
      setCart(fromServer(c.items).map(x => ({ ...x, packs: fixQty(byId(x.id), x.packs, x.size, x.custom) })));
      setWish(w.ids.filter(byId));
    } catch { /* keep the local copies */ }
    synced.current = true;
  }, []);

  useEffect(() => {
    api("auth/me").then(r => signedIn(r.user, { restore: true })).catch(() => {}).finally(() => setAuthReady(true));
  }, [signedIn]);

  /* push changes to the server copy (debounced) while signed in */
  useEffect(() => {
    if (!user || !synced.current) return;
    const t = setTimeout(() => api("cart", { method: "PUT", body: { items: toServer(cart) } }).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [cart, user]);
  useEffect(() => {
    if (!user || !synced.current) return;
    const t = setTimeout(() => api("wishlist", { method: "PUT", body: { ids: wish } }).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [wish, user]);

  /* the server says the session is gone: sign out here too and say so (the cart stays in this browser) */
  useEffect(() => {
    const lost = () => {
      if (!userRef.current) return;
      userRef.current = null; synced.current = false; setUser(null);
      toast("Please log in again to continue.", "Session expired", "err");
    };
    addEventListener("sb-auth-lost", lost);
    return () => removeEventListener("sb-auth-lost", lost);
  }, [toast]);

  /* logout ends the session on the server; the cart stays in this browser (owner's brief) */
  const logout = useCallback(async () => {
    try { await api("auth/logout", { method: "POST" }); } catch { /* signed out locally anyway */ }
    synced.current = false; setUser(null); setAddrs(null); setWish([]);
    toast("Your cart is kept on this device.", "Logged out");
  }, [toast]);

  /* add to cart: the server prices the line first (min / max / increment / stock / availability).
     Only when it accepts does the cart change, the product photo fly to the cart and the toast show.
     from: the button (or any element) the customer pressed, to find the product photo near it. */
  const cartRef = useRef(cart); cartRef.current = cart;
  const addToCart = useCallback(async (it, from) => {
    const k = lineKey;
    const p = byId(it.id);
    /* switched off in the admin panel (Inventory › On website) */
    if (isOffline(p, it.size, it.colour)) { toast(`${p?.name || "This product"}${p && p.available !== false ? spSize(it.size) : ""} is unavailable right now.`, "Not added", "err"); return false; }
    const cs = cartRef.current, i = cs.findIndex(c => k(c) === k(it));
    /* piece-quantity items take the newly chosen step; others add up */
    const packs = i < 0 ? it.packs : tiersOf(p, it.size) ? it.packs : fixQty(p, cs[i].packs + it.packs, it.size);
    const line = { ...it, packs };
    try {
      const q = await api("cart/quote", { method: "POST", body: { items: [{ id: line.id, size: line.size, colour: line.colour, qty: line.packs, custom: !!line.custom, ...(line.customId ? { customId: line.customId } : {}) }] } });
      const l = q.lines?.[0];
      if (!l || l.error) { toast(l?.error || "This product can't be added right now.", "Not added", "err"); return false; }
    } catch (e) { toast(e.message, e.status === 0 ? "Network error" : "Not added", "err"); return false; }
    setCart(c0 => { const j = c0.findIndex(c => k(c) === k(line)); if (j < 0) return [...c0, line]; const n = [...c0]; n[j] = line; return n; });
    toast(`${it.packs.toLocaleString("en-IN")} ${unitOf(p, it.packs)} · ${p.name} · ${sizeDot(it.size)}${COLOURS[it.colour]?.n || it.colour}${it.custom ? " · custom printed" : ""}`, "Added to cart");
    count("add_to_cart", { items: [itemOf(p, { size: it.size, colour: COLOURS[it.colour]?.n || it.colour, qty: it.packs })] });
    flyToCart(from, document.querySelector(".cart-btn") || bumpRef.current, REDUCE_UI());
    return true;
  }, [toast]);

  /* saved addresses (signed-in customers) and the chosen delivery address shown in the header */
  const [addrs, setAddrs] = useState(null);
  const [deliverId, setDeliverIdS] = useState(() => { try { return +localStorage.getItem("sb-deliver") || null; } catch { return null; } });
  const setDeliverId = useCallback(id => { setDeliverIdS(id); try { id ? localStorage.setItem("sb-deliver", String(id)) : localStorage.removeItem("sb-deliver"); } catch { /* private mode */ } }, []);
  const loadAddrs = useCallback(async () => {
    try { const r = await api("account/addresses"); setAddrs(r.addresses); return r.addresses; } catch { setAddrs(a => a || []); return null; }
  }, []);
  useEffect(() => { if (user) loadAddrs(); else setAddrs(null); }, [user, loadAddrs]);
  const deliverTo = addrs ? (addrs.find(a => a.id === deliverId) || addrs.find(a => a.isDefault) || addrs[0] || null) : null;
  const [addrOpen, setAddrOpen] = useState(false);
  /* a chosen saved address sets the delivery location (its pincode decides the delivery zone) */
  const pinOf = deliverTo?.pincode;
  useEffect(() => {
    if (!pinOf || LOC?.pin === pinOf) return;
    api(`pincode/${pinOf}`).then(v => setLoc(v)).catch(() => {});
  }, [pinOf]);

  /* after an order: the server removed the bought lines, so take its copy (never push the old one back) */
  const reloadCart = useCallback(async () => {
    try { const r = await api("cart"); setCart(fromServer(r.items).map(x => ({ ...x, packs: fixQty(byId(x.id), x.packs, x.size, x.custom) }))); } catch { /* keep */ }
  }, []);

  /* Buy now: one product straight to checkout, the cart untouched. Kept for this tab through login. */
  const buyNow = useCallback(it => {
    const p = byId(it.id);
    if (isOffline(p, it.size, it.colour)) { toast(`${p?.name || "This product"} is unavailable right now.`, "Not available", "err"); return false; }
    try { sessionStorage.setItem("sb-buynow", JSON.stringify({ id: it.id, size: it.size, colour: it.colour, qty: it.packs, custom: !!it.custom, ...(it.customId ? { customId: it.customId } : {}) })); sessionStorage.removeItem("sb-checkout"); } catch { /* private mode */ }
    go(userRef.current ? "/checkout/address" : "/login/checkout");
  }, [toast]);

  const toggleWish = useCallback(id => {
    const on = wish.includes(id);
    const next = on ? wish.filter(x => x !== id) : [...wish, id];
    setWish(next);
    if (shopF === "saved" && !next.length) setShopF("All");
    toast(`${byId(id).name} ${on ? "removed from" : "saved to"} your list`);
  }, [wish, shopF, toast]);

  const value = useMemo(() => ({
    cart, setCart, addToCart, wish, setWish, toggleWish, toast, toastMsg, confirm, dialog,
    user, setUser, authReady, signedIn, logout, addrs, setAddrs, loadAddrs, deliverTo, setDeliverId, addrOpen, setAddrOpen, buyNow, reloadCart,
    cartOpen, setCartOpen, menuOpen, setMenuOpen, shopF, setShopF,
    quoteMsg, setQuoteMsg, buybar, setBuybar, bumpRef,
  }), [cart, addToCart, wish, toggleWish, toast, toastMsg, confirm, dialog, user, authReady, signedIn, logout, addrs, loadAddrs, deliverTo, setDeliverId, addrOpen, buyNow, reloadCart, cartOpen, menuOpen, shopF, quoteMsg, buybar]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

/* page address → what to show: "/products/round-cake-base" → { v:"product", b:"round-cake-base" };
   "/account/orders/PAP-000001" → { v:"account", b:"orders", c:"PAP-000001" }; "/#range" → { v:"home", a:"s", b:"range" } */
const VIEWS = { "": "home", products: "products", design: "design", about: "about", contact: "contact", login: "login", signup: "signup",
  legal: "legal", checkout: "checkout", account: "account", cart: "cart" };
const dec = x => { try { return decodeURIComponent(x); } catch { return x; } };
export function parsePath(path, hash = "") {
  const [a = "", b, c, d] = path.replace(/^\/+|\/+$/g, "").split("/").map(dec);
  if (!a) { const s = hash.slice(1); return s && !s.startsWith("/") ? { v: "home", a: "s", b: s } : { v: "home", a }; }
  if (a === "categories") { const name = catName(b); return name && !c ? { v: "products", a, b: name } : { v: "missing", a }; }
  if (a === "products" && b) return c ? { v: "missing", a } : { v: "product", a: "product", b };
  if (a === "legal" && b && !Object.hasOwn(LEGAL, b)) return { v: "missing", a };
  return { v: VIEWS[a] || "missing", a, b, c, d };
}
/* an old web address of a renamed product opens the product and shows the new address */
const current = () => {
  fixOldAddress();
  const p = location.pathname, to = p.replace(/^(\/(?:products|design)\/)([^/]+)$/, (_, a, id) => a + newId(id));
  if (to !== p) quiet(to + location.search);
  return parsePath(to, location.hash);
};
export function useRoute() {
  const [route, setRoute] = useState(() => ({ ...current(), n: 0 }));
  useEffect(() => {
    let last = location.pathname + location.search;
    const on = e => {
      /* "Skip to content" adds #main to the address: that is not another page */
      const now = location.pathname + location.search; if (e.type === "hashchange" && now === last && !/^#\//.test(location.hash)) return;
      last = now; const h = current(); setRoute(r => ({ ...h, n: r.n + 1 }));
    };
    addEventListener("sb-nav", on); addEventListener("hashchange", on);
    return () => { removeEventListener("sb-nav", on); removeEventListener("hashchange", on); };
  }, []);
  return route;
}

/* re-render when a price arrives from the API */
import { fetchPrice, LOC, onLoc, onPrice, setLoc, unitPrice } from "./data.js";
/* the customer's delivery location (pincode → zone), re-rendering when it changes */
export function useLoc() {
  const [, bump] = useState(0);
  useEffect(() => onLoc(() => bump(x => x + 1)), []);
  return LOC;
}
/* the delivery dates for the customer's area if ordered today, {plain, logo}, or null (no pincode yet, or still loading) */
export function useDelivery() {
  const zone = useLoc()?.zone, [d, setD] = useState(null);
  useEffect(() => {
    let live = true; setD(null);
    if (zone) fetch(`/api/delivery?zone=${zone}`, { credentials: "same-origin" }).then(r => (r.ok ? r.json() : null)).then(j => live && setD(j)).catch(() => {});
    return () => { live = false; };
  }, [zone]);
  return d;
}
export function usePrice(p, size, n, colour) {
  const [, bump] = useState(0);
  useEffect(() => onPrice(() => bump(x => x + 1)), []);
  const zone = useLoc()?.zone;     /* a new delivery zone means new prices (they include delivery) */
  useEffect(() => { if (p && size && n) fetchPrice(p, size, n, colour); }, [p, size, n, colour, zone]);
  return p ? unitPrice(p, size, n, colour) : undefined;
}
