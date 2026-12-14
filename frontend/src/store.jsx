import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { byId, COLOURS, fixQty, REDUCE, tiersOf, unitOf } from "./data.js";

/* Shared state: cart, saved list, toast, cart drawer, menu, the home grid's filter
   and the contact form's message (the cart can prefill it). Cart and saved list
   live in localStorage under the same keys as the original page. */
const Store = createContext(null);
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
  const [buybar, setBuybar] = useState(null);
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
    const k = c => [c.id, c.size, c.colour, !!c.custom].join("|");
    setCart(cs => {
      const i = cs.findIndex(c => k(c) === k(it));
      if (i < 0) return [...cs, it];
      /* piece-quantity items take the newly chosen step; pack items add up */
      const n = [...cs]; n[i] = { ...n[i], packs: tiersOf(byId(it.id)) ? it.packs : n[i].packs + it.packs }; return n;
    });
    toast(`${it.packs.toLocaleString("en-IN")} ${unitOf(byId(it.id), it.packs)} · ${byId(it.id).name} · ${it.size} · ${COLOURS[it.colour].n}${it.custom ? " · with logo" : ""}`, "Added to cart");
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
    quoteMsg, setQuoteMsg, buybar, setBuybar, bumpRef,
  }), [cart, addToCart, wish, toggleWish, toast, toastMsg, cartOpen, menuOpen, shopF, quoteMsg, buybar]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

/* hash router: "#/product/round-cake-base" → { v:"product", a:"product", b:"round-cake-base" } */
export function parseHash(hash) {
  const h = decodeURIComponent(hash.replace(/^#\/?/, "")), [a = "", b] = h.split("/");
  const v = { "": "home", s: "home", products: "products", product: "product", design: "design", about: "about", contact: "contact" }[a] || "home";
  return { v, a, b, hash };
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
