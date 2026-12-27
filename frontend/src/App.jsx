import { useEffect, useRef } from "react";
import { byId } from "./data.js";
import { BackBar, BuyBar, Dialog, Footer, Header, Menu, Toast } from "./components/Chrome.jsx";
import { AddressManager } from "./components/Address.jsx";
import { PinGate } from "./components/PinGate.jsx";
import { CartView } from "./pages/Cart.jsx";
import "./customer.css";
import { AuthView } from "./pages/Auth.jsx";
import { CheckoutView } from "./pages/Checkout.jsx";
import { AccountView } from "./pages/Account.jsx";
import "./shop.css";
import { Home } from "./home/Home.jsx";
import { CINE } from "./home/cinematic/cineTrack.js";
import { Products, About, Contact } from "./pages/Simple.jsx";
import { ProductView } from "./pages/Product.jsx";
import { DesignView } from "./pages/Design.jsx";
import { LEGAL, LegalView, legalId } from "./pages/Legal.jsx";
import { byBrowserBack } from "./nav.js";
import { useHash, useStore } from "./store.jsx";

const HOME_TITLE = "Papyron — Cake bases, drum boards & paper containers";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

export default function App() {
  const route = useHash();
  const { v, a, b, c, d, n } = route;
  const { setCartOpen, setMenuOpen, setAddrOpen } = useStore();
  const navKey = { product: "products", design: "products", signup: "login" }[v] || v;

  const lastV = useRef(v);

  const track = v === "account" && b === "orders" && d === "track";
  /* no footer on these pages (owner, Dec 2026): sign-in, cart, order confirmed, my orders (list, details, track) */
  const noFooter = v === "login" || v === "signup" || v === "cart" || (v === "checkout" && b === "confirmation") || (v === "account" && b === "orders");

  /* every route change: title, buy bar, close overlays, then scroll (to a home section or the top) */
  useEffect(() => {
    document.title = v === "home" ? HOME_TITLE
      : `${({ products: "Products", product: (byId(b) || {}).name, design: "Logo base designer", about: "About", contact: "Contact", login: "Log in", signup: "Create account", legal: LEGAL[legalId(b)], checkout: { payment: "Payment", confirmation: "Order confirmed" }[b] || "Checkout", account: { orders: c ? (d === "track" ? "Track order" : "Order details") : "My orders", addresses: "Saved addresses", wishlist: "Wishlist" }[b] || "My profile", cart: "Shopping cart" })[v]} — Papyron`;
    document.body.classList.toggle("has-buybar", v === "product");
    setCartOpen(false); setMenuOpen(false); setAddrOpen(false);
    const fromProduct = lastV.current === "product"; lastV.current = v;
    /* the phone's or browser's own Back from a product to the home page also lands on the products section */
    const sec = !a && fromProduct && byBrowserBack() ? "shop" : a !== "s" ? "" : b === "kraft" ? "containers" : b;   /* old #/s/kraft links land on the combined showcase */
    const target = sec ? document.getElementById("s-" + sec) : null;
    if (target) {
      target.querySelectorAll("[data-rv]").forEach(el => el.classList.add("in"));
      if (fromProduct && sec === "shop") target.scrollIntoView({ block: "start", behavior: "instant" });   /* Back from a product: straight there, no run through the hero */
      else requestAnimationFrame(() => { if (sec === "containers" && CINE.on) CINE.toEnd(); else target.scrollIntoView({ block: "start", behavior: "smooth" }); });
    } else scrollTo({ top: 0, behavior: "smooth" });
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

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
        <Home on={v === "home"} />
        <Products on={v === "products"} cat={b} n={n} />
        <ProductView on={v === "product"} id={b} n={n} />
        <DesignView on={v === "design"} id={b} n={n} />
        <About on={v === "about"} />
        <Contact on={v === "contact"} />
        <LegalView on={v === "legal"} kind={b} />
        <AuthView v={v} b={b} n={n} />
        <CartView on={v === "cart"} />
        <CheckoutView on={v === "checkout"} stage={b} id={c} n={n} />
        <AccountView on={v === "account"} tab={b} sub={c} sub2={d} n={n} />
      </main>
      {!noFooter && <Footer />}
      <AddressManager />
      <PinGate route={route} />
      <BuyBar on={v === "product"} />
      <Toast />
      <Dialog />
    </>
  );
}
