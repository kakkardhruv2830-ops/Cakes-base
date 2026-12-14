import { useEffect } from "react";
import { byId } from "./data.js";
import { BuyBar, CartSheet, Footer, Header, Menu, Toast } from "./components/Chrome.jsx";
import { Home } from "./home/Home.jsx";
import { SCR } from "./home/scrollTrack.js";
import { Products, About, Contact } from "./pages/Simple.jsx";
import { ProductView } from "./pages/Product.jsx";
import { DesignView } from "./pages/Design.jsx";
import { useHash, useStore } from "./store.jsx";

const HOME_TITLE = "Shree Balaji Agro Industries — Cake bases, drum boards & paper containers";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

export default function App() {
  const route = useHash();
  const { v, a, b, n } = route;
  const { setCartOpen, setMenuOpen } = useStore();
  const navKey = { product: "products", design: "products" }[v] || v;

  /* every route change: title, buy bar, close overlays, then scroll (to a home section or the top) */
  useEffect(() => {
    document.title = v === "home" ? HOME_TITLE
      : `${({ products: "Products", product: (byId(b) || {}).name, design: "Logo base designer", about: "About", contact: "Contact" })[v]} — Shree Balaji Agro Industries`;
    document.body.classList.toggle("has-buybar", v === "product");
    setCartOpen(false); setMenuOpen(false);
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
      <div className="demo" role="note"><b>Prototype</b><span className="short">Sample prices · no real orders</span><span className="full">— prices, some sizes and orders are sample/demo data. No real orders or payments.</span></div>
      <Header navKey={navKey} />
      <Menu navKey={navKey} />
      <main id="main" className="views">
        <Home on={v === "home"} />
        <Products on={v === "products"} cat={b} n={n} />
        <ProductView on={v === "product"} id={b} n={n} />
        <DesignView on={v === "design"} id={b} n={n} />
        <About on={v === "about"} />
        <Contact on={v === "contact"} />
      </main>
      <Footer />
      <CartSheet />
      <BuyBar on={v === "product"} />
      <Toast />
    </>
  );
}
