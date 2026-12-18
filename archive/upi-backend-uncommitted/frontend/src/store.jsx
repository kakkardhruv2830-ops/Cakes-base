import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { byId, COLOURS, DEFAULT_PRICING, fixQty, priceLines, REDUCE, tiersOf, unitOf, unitPaise } from "./data.js";
import { auth, getPricing } from "./api.js";

/* Shared state: cart, saved list, toast, cart drawer, menu, the home grid's filter
   and the contact form's message (the cart can prefill it). Cart and saved list
   live in localStorage under the same keys as the original page. */
const Store = createContext(null);
/* one cart line per product, size, colour and print (same logo file and text) */
export const cartKey = c => [c.id, c.size, c.colour, !!c.custom, c.logoId || "", c.text || ""].join("|");
export const useStore = () => useContext(Store);

const load = (key, ok) => {
  try { return JSON.parse(localStorage.getItem(key) || "[]").filter(ok); } catch { return []; }
};
const persist = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(() => load("sb-cart", c => byId(c.id) && COLOURS[c.colour]).map(c => ({ ...c, packs: fixQty(byId(c.id), c.packs) })));
  const [wish, setWish] = useState(() => load("sb-wish", byId));
  const [toastMsg, setToastMsg] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shopF, setShopF] = useState("All");
  const [quoteMsg, setQuoteMsg] = useState("");
  const [quoteItems, setQuoteItems] = useState([]);  /* cart lines sent with the quote request */
  const [buybar, setBuybar] = useState(null);
  /* the owner's price list from the server; the catalogue's SAMPLE prices until it loads (or with no server) */
  const [pricing, setPricing] = useState({ ...DEFAULT_PRICING, orders: false, upi: false, offline: true });
  useEffect(() => { getPricing().then(p => setPricing({ ...p, offline: false }), () => {}); }, []);
  /* the signed-in customer: undefined while checking, null when logged out */
  const [user, setUser] = useState(undefined);
  useEffect(() => { auth.me().then(u => setUser(u || null), () => setUser(null)); }, []);
  /* a login popup asked for by a button: null, or { next: hash to open after login } */
  const [loginAsk, setLoginAsk] = useState(null);
  const logout = useCallback(() => auth.logout().catch(() => {}).then(() => setUser(null)), []);
  const unit = useCallback((id, size, custom) => unitPaise(pricing, id, size, custom), [pricing]);
  /* the cart, priced: every line's unit price and total, subtotal, GST and total, recalculated live */
  const cartTotals = useMemo(() => priceLines(pricing, cart.map(c => ({ ...c, qty: c.packs }))), [pricing, cart]);
  const bumpRef = useRef(null);           /* the header cart button, for its bump animation */
  const ttRef = useRef(0);

  useEffect(() => persist("sb-cart", cart), [cart]);
  useEffect(() => persist("sb-wish", wish), [wish]);

  const toast = useCallback((m, title) => {
    setToastMsg({ m, title, n: Date.now() });
    clearTimeout(ttRef.current);
    ttRef.current = setTimeout(() => setToastMsg(t => (t ? { ...t, off: true } : t)), 2600);
  }, []);

  const addToCart = useCallback(it => {
    setCart(cs => {
      const i = cs.findIndex(c => cartKey(c) === cartKey(it));
      if (i < 0) return [...cs, it];
      /* piece-quantity items take the newly chosen step; others add up */
      const n = [...cs]; n[i] = { ...n[i], packs: tiersOf(byId(it.id)) ? it.packs : n[i].packs + it.packs }; return n;
    });
    toast(`${it.packs.toLocaleString("en-IN")} ${unitOf(byId(it.id), it.packs)} · ${byId(it.id).name} · ${it.size} · ${COLOURS[it.colour].n}${it.custom ? (it.logoId || !it.text ? " · with logo" : " · with text") : ""}`, "Added to cart");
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
    cart, setCart, addToCart, wish, toggleWish, toast, toastMsg,
    cartOpen, setCartOpen, menuOpen, setMenuOpen, shopF, setShopF,
    quoteMsg, setQuoteMsg, quoteItems, setQuoteItems, pricing, setPricing, unit, cartTotals, buybar, setBuybar, bumpRef,
    user, setUser, logout, loginAsk, setLoginAsk,
  }), [cart, addToCart, wish, toggleWish, toast, toastMsg, cartOpen, menuOpen, shopF, quoteMsg, quoteItems, pricing, unit, cartTotals, buybar, user, logout, loginAsk]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

/* hash router: "#/product/round-cake-base" → { v:"product", a:"product", b:"round-cake-base" } */
export function parseHash(hash) {
  const h = decodeURIComponent(hash.replace(/^#\/?/, "").split("?")[0]), [a = "", b] = h.split("/");
  const v = { "": "home", s: "home", products: "products", product: "product", design: "design", about: "about", contact: "contact", admin: "admin", checkout: "checkout", order: "order", account: "account" }[a] || "home";
  return { v, a, b, c: h.split("/")[2], hash };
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
