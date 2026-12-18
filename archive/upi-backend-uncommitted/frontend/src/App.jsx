import { useEffect, useState } from "react";
import { byId } from "./data.js";
import { BuyBar, CartSheet, Footer, Header, Menu, Toast } from "./components/Chrome.jsx";
import { Home } from "./home/Home.jsx";
import { SCR } from "./home/scrollTrack.js";
import { Products, About, Contact } from "./pages/Simple.jsx";
import { ProductView } from "./pages/Product.jsx";
import { DesignView } from "./pages/Design.jsx";
import { Admin } from "./pages/Admin.jsx";
import { Checkout } from "./pages/Checkout.jsx";
import { OrderView } from "./pages/Order.jsx";
import { LoginModal } from "./components/Account.jsx";
import { AccountPage } from "./pages/AccountPage.jsx";
import { useHash, useStore } from "./store.jsx";

const HOME_TITLE = "Shree Balaji Agro Industries — Cake bases, drum boards & paper containers";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

export default function App() {
  const route = useHash();
  const { v, a, b, c, n } = route;
  const { setCartOpen, setMenuOpen, cart, user, loginAsk, setLoginAsk } = useStore();
  /* checkout and account need a login: the popup opens by itself, and again on every visit */
  const gate = user === null && ((v === "checkout" && cart.length > 0) || v === "account");
  const [closedAt, setClosedAt] = useState(-1);
  const loginOpen = user === null && (!!loginAsk || (gate && closedAt !== n));
  const closeLogin = () => { setLoginAsk(null); setClosedAt(n); };
  const loggedIn = () => { const next = loginAsk?.next; setLoginAsk(null); if (next) location.hash = next; };
  const navKey = { product: "products", design: "products" }[v] || v;

  /* every route change: title, buy bar, close overlays, then scroll (to a home section or the top) */
  useEffect(() => {
    document.title = v === "home" ? HOME_TITLE
      : `${({ products: "Products", product: (byId(b) || {}).name, design: "Logo base designer", about: "About", contact: "Contact", admin: "Owner’s inbox", checkout: "Checkout", account: "My account", order: b ? `Order ${b}` : "Your order" })[v]} — Shree Balaji Agro Industries`;
    document.body.classList.toggle("has-buybar", v === "product");
    setCartOpen(false); setMenuOpen(false); setLoginAsk(null);
    const target = a === "s" && b ? document.getElementById("s-" + b) : null;
    if (target) {
      target.querySelectorAll("[data-rv]").forEach(el => el.classList.add("in"));
      requestAnimationFrame(() => { if (b === "kraft" && SCR.on) SCR.toEnd(); else target.scrollIntoView({ block: "start" }); });
    } else scrollTo(0, 0);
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
      <main id="main" className="views">
        <Home on={v === "home"} />
        <Products on={v === "products"} cat={b} n={n} />
        <ProductView on={v === "product"} id={b} n={n} />
        <DesignView on={v === "design"} id={b} n={n} />
        <About on={v === "about"} />
        <Contact on={v === "contact"} />
        <Admin on={v === "admin"} b={v === "admin" ? b : undefined} c={v === "admin" ? c : undefined} />
        <Checkout on={v === "checkout"} />
        <AccountPage on={v === "account"} />
        <OrderView on={v === "order"} refId={v === "order" ? b : undefined} token={v === "order" ? c : undefined} />
      </main>
      <Footer />
      <CartSheet />
      <BuyBar on={v === "product"} />
      <Toast />
      <LoginModal open={loginOpen} onClose={closeLogin} onDone={loggedIn} />
    </>
  );
}
