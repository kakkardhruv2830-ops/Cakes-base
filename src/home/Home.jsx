import { useEffect, useRef } from "react";
import { REDUCE } from "../data.js";
import { HeroKraft } from "./HeroKraft.jsx";
import { Range } from "./Range.jsx";
import { Shop } from "./Shop.jsx";
import { Compare, LogoPrint } from "./CompareLogo.jsx";

export function Home({ on }) {
  const root = useRef(null);
  /* scroll reveal: fade-up once; reduced motion shows everything still */
  useEffect(() => {
    if (REDUCE() || !("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("rv-on");
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { rootMargin: "0px 0px -8% 0px" });
    root.current.querySelectorAll("[data-rv]").forEach(el => {
      const sib = [...el.parentElement.children].filter(c => c.hasAttribute("data-rv"));
      el.style.setProperty("--d", Math.min(sib.indexOf(el), 6) * 0.07 + "s");
      if (el.getBoundingClientRect().top < innerHeight) el.classList.add("in");
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return (
    <section className={on ? "on" : undefined} id="v-home" aria-label="Home" ref={root}>
      <HeroKraft />
      <Range />
      <Shop />
      <Compare />
      <LogoPrint />
    </section>
  );
}
