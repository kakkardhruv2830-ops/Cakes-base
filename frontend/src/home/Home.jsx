import { useEffect, useRef } from "react";
import { HOME_FAQ, REDUCE } from "../data.js";
import "../info.css";
import { HeroShowcase } from "./HeroShowcase.jsx";
import { Range } from "./Range.jsx";
import { Shop } from "./Shop.jsx";
import { Compare, LogoPrint } from "./CompareLogo.jsx";

/* 7 · QUESTIONS */
const Questions = () => (HOME_FAQ.length ? <section className="sec" id="s-faq" aria-labelledby="fqH"><div className="wrap home-q">
  <h2 className="h2" id="fqH">FAQ</h2>
  <div className="cat-q">{HOME_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
</div></section> : null);

export function Home({ on }) {
  const root = useRef(null);
  /* scroll reveal: fade-up when entering viewport, fade-out when leaving (bidirectional) */
  useEffect(() => {
    if (REDUCE() || !("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("rv-on");
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) en.target.classList.add("in");
      else en.target.classList.remove("in");
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.1 });
    root.current.querySelectorAll("[data-rv]").forEach(el => {
      const sib = [...el.parentElement.children].filter(c => c.hasAttribute("data-rv"));
      el.style.setProperty("--d", Math.min(sib.indexOf(el), 6) * 0.07 + "s");
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return (
    <section className={on ? "on" : undefined} id="v-home" aria-label="Home" ref={root}>
      <HeroShowcase />
      <Range />
      <Shop />
      <Compare />
      <LogoPrint />
      <Questions />
    </section>
  );
}
