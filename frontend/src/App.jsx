import { useEffect, useRef } from "react";
import { byId, SITE } from "./data.js";
import { count, itemOf, trackPage } from "./analytics.js";
import { BackBar, BuyBar, Dialog, Footer, Header, Menu, Toast } from "./components/Chrome.jsx";
import { AddressManager } from "./components/Address.jsx";
import { PinGate } from "./components/PinGate.jsx";
import "./customer.css";
import "./shop.css";
import { Home } from "./home/Home.jsx";
import { CINE } from "./home/cinematic/cineTrack.js";
import { page, View, warm } from "./components/View.jsx";
import { setHead } from "./head.js";
import { LEGAL, legalId } from "./legal.js";
import { byBrowserBack } from "./nav.js";
import { useRoute, useStore } from "./store.jsx";

const Simple = () => import("./pages/Simple.jsx");
const Products = page(Simple, "Products"), About = page(Simple, "About"), Contact = page(Simple, "Contact"), Missing = page(Simple, "Missing"), Product = page(() => import("./pages/Product.jsx"), "ProductView"), Cart = page(() => import("./pages/Cart.jsx"), "CartView"),
  Design = page(() => import("./pages/Design.jsx"), "DesignView"), Legal = page(() => import("./pages/Legal.jsx"), "LegalView"), Auth = page(() => import("./pages/Auth.jsx"), "AuthView"),
  Checkout = page(() => import("./pages/Checkout.jsx"), "CheckoutView"), Account = page(() => import("./pages/Account.jsx"), "AccountView");

/* the file of the page being opened first, so the first screen sent by the server is followed by the real page at once */
export const firstPage = path => { const [, a, b] = path.split("/"), C = a === "products" && b ? Product : { products: Products, categories: Products, about: About, contact: Contact, legal: Legal }[a]; return C?.load().catch(() => {}); };

if ("scrollRestoration" in history) history.scrollRestoration = "manual";

export default function App() {
  const route = useRoute();
  const { a, b, c, d, n } = route, v = route.v === "product" && !byId(route.b) ? "missing" : route.v;
  const { setCartOpen, setMenuOpen, setAddrOpen } = useStore();
  const navKey = { product: "products", design: "products", signup: "login" }[v] || v;

  const lastV = useRef(v);

  const track = v === "account" && b === "orders" && d === "track";
  /* no footer on these pages (owner, Dec 2026): sign-in, cart, order confirmed, my orders (list, details, track) */
  const noFooter = v === "login" || v === "signup" || v === "cart" || (v === "checkout" && b === "confirmation") || (v === "account" && b === "orders");

  /* every route change: title, buy bar, close overlays, then scroll (to a home section or the top) */
  useEffect(() => {
    /* public pages have their own search title; these are for the personal ones */
    setHead({ v, b }, `${({ products: "Products", product: (byId(b) || {}).name, design: "Logo base designer", about: "About", contact: "Contact", login: "Log in", signup: "Create account", legal: LEGAL[legalId(b)], checkout: { payment: "Payment", confirmation: "Order confirmed" }[b] || "Checkout", account: { orders: c ? (d === "track" ? "Track order" : "Order details") : "My orders", addresses: "Saved addresses", wishlist: "Wishlist" }[b] || "My profile", cart: "Shopping cart" , missing: "Page not found" })[v]} — Papyron`);
    trackPage(SITE.ga); if (v === "product") count("view_item", { items: [itemOf(byId(b))] });
    document.body.classList.toggle("has-buybar", v === "product");
    setCartOpen(false); setMenuOpen(false); setAddrOpen(false);
    const fromProduct = lastV.current === "product"; lastV.current = v;
    /* the phone's or browser's own Back from a product to the home page also lands on the products section */
    const sec = !a && fromProduct && byBrowserBack() ? "shop" : a !== "s" ? "" : b === "kraft" ? "containers" : b;   /* old /s/kraft links land on the combined showcase */
    const target = sec ? document.getElementById("s-" + sec) : null;
    if (target) {
      target.querySelectorAll("[data-rv]").forEach(el => el.classList.add("in"));
      if (fromProduct && sec === "shop") target.scrollIntoView({ block: "start", behavior: "instant" });   /* Back from a product: straight there, no run through the hero */
      else requestAnimationFrame(() => { if (sec === "containers" && CINE.on) CINE.toEnd(); else target.scrollIntoView({ block: "start", behavior: "smooth" }); });
    } else scrollTo({ top: 0, behavior: "smooth" });
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => warm([Products, Product, Cart]), []);
  useEffect(() => {
    const esc = e => { if (e.key === "Escape") { setMenuOpen(false); setCartOpen(false); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [setCartOpen, setMenuOpen]);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header navKey={navKey} />
      <Menu navKey={navKey} />
      {v !== "home" && <BackBar cart={v === "cart"} track={track} />}
      <main id="main" className={noFooter ? "views nf" : "views"}>
        <View of={Home} on={v === "home"} />
        <View of={Products} on={v === "products"} cat={b} n={n} />
        <View of={Product} on={v === "product"} id={b} n={n} />
        <View of={Design} on={v === "design"} id={b} n={n} />
        <View of={About} on={v === "about"} />
        <View of={Contact} on={v === "contact"} />
        <View of={Missing} on={v === "missing"} product={route.v === "product"} />
        <View of={Legal} on={v === "legal"} kind={b} />
        <View of={Auth} on={v === "login" || v === "signup"} v={v} b={b} n={n} />
        <View of={Cart} on={v === "cart"} />
        <View of={Checkout} on={v === "checkout"} stage={b} id={c} n={n} />
        <View of={Account} on={v === "account"} tab={b} sub={c} sub2={d} n={n} />
      </main>
      {!noFooter && <Footer />}
      <AddressManager />
      <PinGate route={route} />
      <BuyBar on={v === "product" && !!byId(b)} />
      <Toast />
      <Dialog />
    </>
  );
}
