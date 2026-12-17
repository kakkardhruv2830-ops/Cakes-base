import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { byId, COLOURS, fixQty, REDUCE, tiersOf, unitOf } from "./data.js";
import { api } from "./api.js";

/* Shared state: cart, saved list, signed-in customer, toast, confirm dialog, cart drawer, menu,
   the home grid's filter and the contact form's message (the cart can prefill it).
   Cart and saved list work for guests in localStorage (same keys as the original page);
   once the customer signs in they are merged with the copy kept on the server and synced. */
const Store = createContext(null);
export const useStore = () => useContext(Store);

const load = (key, ok) => {
  try { return JSON.parse(localStorage.getItem(key) || "[]").filter(ok); } catch { return []; }
};
const persist = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
const valid = c => byId(c.id) && (COLOURS[c.colour] || c.colour === "mixed") && byId(c.id).sizes.some(z => z[0] === c.size);
const toServer = cart => cart.map(c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom }));
const fromServer = items => items.map(i => ({ id: i.id, size: i.size, colour: i.colour, packs: i.qty, ...(i.custom ? { custom: true } : {}) })).filter(valid);

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(() => load("sb-cart", valid).map(c => ({ ...c, packs: fixQty(byId(c.id), c.packs, c.size) })));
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
    ttRef.current = setTimeout(() => setToastMsg(t => (t ? { ...t, off: true } : t)), kind === "err" ? 5000 : 2600);
  }, []);

  /* confirm({ title, body, ok, danger }) → Promise<boolean>, shown as a HAWK-styled modal */
  const confirm = useCallback(opts => new Promise(res => setDialog({ ...opts, done: v => { setDialog(null); res(v); } })), []);

  /* sign-in: merge the guest cart and saved list into the account's copies */
  const signedIn = useCallback(async u => {
    setUser(u);
    if (!u) { synced.current = false; return; }
    try {
      const [c, w] = await Promise.all([
        api("cart/merge", { method: "POST", body: { items: toServer(load("sb-cart", valid)) } }),
        api("wishlist/merge", { method: "POST", body: { ids: load("sb-wish", byId) } }),
      ]);
      setCart(fromServer(c.items).map(x => ({ ...x, packs: fixQty(byId(x.id), x.packs, x.size) })));
      setWish(w.ids.filter(byId));
    } catch { /* keep the local copies */ }
    synced.current = true;
  }, []);

  useEffect(() => {
    api("auth/me").then(r => signedIn(r.user)).catch(() => {}).finally(() => setAuthReady(true));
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

  const logout = useCallback(async () => {
    try { await api("auth/logout", { method: "POST" }); } catch { /* signed out locally anyway */ }
    synced.current = false; setUser(null); setCart([]); setWish([]);
    toast("You're signed out.");
  }, [toast]);

  const addToCart = useCallback(it => {
    const k = c => [c.id, c.size, c.colour, !!c.custom].join("|");
    setCart(cs => {
      const i = cs.findIndex(c => k(c) === k(it));
      if (i < 0) return [...cs, it];
      /* piece-quantity items take the newly chosen step; others add up */
      const n = [...cs]; n[i] = { ...n[i], packs: tiersOf(byId(it.id), it.size) ? it.packs : fixQty(byId(it.id), n[i].packs + it.packs, it.size) }; return n;
    });
    const p = byId(it.id);
    toast(`${it.packs.toLocaleString("en-IN")} ${unitOf(p, it.packs)} · ${p.name} · ${it.size} · ${COLOURS[it.colour]?.n || it.colour}${it.custom ? " · with logo" : ""}`, "Added to cart");
    const cb = bumpRef.current;
    if (cb) { cb.classList.remove("bump"); void cb.offsetWidth; if (!REDUCE()) cb.classList.add("bump"); }
  }, [toast]);

  const toggleWish = useCallback(id => {
    const on = wish.includes(id);
    const next = on ? wish.filter(x => x !== id) : [...wish, id];
    setWish(next);
    if (shopF === "saved" && !next.length) setShopF("All");
    toast(`${byId(id).name} ${on ? "removed from" : "saved to"} your list`);
  }, [wish, shopF, toast]);

  const value = useMemo(() => ({
    cart, setCart, addToCart, wish, toggleWish, toast, toastMsg, confirm, dialog,
    user, setUser, authReady, signedIn, logout,
    cartOpen, setCartOpen, menuOpen, setMenuOpen, shopF, setShopF,
    quoteMsg, setQuoteMsg, buybar, setBuybar, bumpRef,
  }), [cart, addToCart, wish, toggleWish, toast, toastMsg, confirm, dialog, user, authReady, signedIn, logout, cartOpen, menuOpen, shopF, quoteMsg, buybar]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

/* hash router: "#/product/round-cake-base" → { v:"product", a:"product", b:"round-cake-base" };
   "#/account/orders/HAWK-2026-00001" → { v:"account", b:"orders", c:"HAWK-2026-00001" } */
const VIEWS = { "": "home", s: "home", products: "products", product: "product", design: "design", about: "about", contact: "contact",
  login: "login", signup: "signup", legal: "legal", checkout: "checkout", account: "account",
  /* old password-era links land on the code login */ verify: "login", forgot: "login", reset: "login" };
export function parseHash(hash) {
  const h = hash.replace(/^#\/?/, ""), [a = "", b, c] = h.split("/").map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const v = VIEWS[a] || "home";
  return { v, a, b, c, hash };
}
export function useHash() {
  const [route, setRoute] = useState(() => ({ ...parseHash(location.hash), n: 0 }));
  useEffect(() => {
    const on = () => setRoute(r => ({ ...parseHash(location.hash), n: r.n + 1 }));
    addEventListener("hashchange", on);
    /* clicking the section link you are already on scrolls there again */
    const same = e => {
      const a = e.target.closest && e.target.closest('a[href^="#/s/"]');
      if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); on(); }
    };
    document.addEventListener("click", same);
    return () => { removeEventListener("hashchange", on); document.removeEventListener("click", same); };
  }, []);
  return route;
}

/* re-render when a price arrives from the API */
import { fetchPrice, onPrice, unitPrice } from "./data.js";
export function usePrice(p, size, n) {
  const [, bump] = useState(0);
  useEffect(() => onPrice(() => bump(x => x + 1)), []);
  useEffect(() => { if (p && size && n) fetchPrice(p, size, n); }, [p, size, n]);
  return p ? unitPrice(p, size, n) : undefined;
}
