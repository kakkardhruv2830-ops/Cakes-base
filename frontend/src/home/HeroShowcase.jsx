import { useEffect, useRef, useState } from "react";
import { byId, deliveryOf, gstText, inclText, inr, isReal, startQty } from "../data.js";
import { CartIco } from "../icons.jsx";
import { usePrice, useStore } from "../store.jsx";
import { startCineTrack } from "./cinematic/cineTrack.js";
import "./heroShowcase.css";

/* ---------------------------------------------------------------------
   HERO + SECTION 1 (combined white & kraft container showcase)
   One track. Static layout = hero still + Section 1 landing still; when the
   animation assets load (cinematic/) the same markup becomes one pinned,
   scroll-scrubbed scene drawn on a single canvas, starting exactly on the
   hero still and ending exactly on the landing still.
   Assets: public/assets/container-animation/<desktop|mobile>/, built by
   tools/container-frames/ from the owner's Google Flow clips and the D01 / M01 hero stills.
   --------------------------------------------------------------------- */
const CA = "/assets/container-animation/";

/* hero artwork: approved D01 (desktop, same framing as clip 1's first frame) and M01 (mobile portrait) */
export const HERO_ART = {
  desktop: { src: CA + "desktop/hero.webp", w: 1600, h: 900 },
  mobile: { src: CA + "mobile/hero.webp", w: 846, h: 1192 },
  alt: "White paper container of vegetable soup and natural kraft container of fresh salad, floating with their transparent lids",
};
/* Section 1 stage: the real last frame of clip 3, cropped so each container sits over its own product column/card */
export const LANDING_ART = {
  desktop: { src: CA + "desktop/landing.webp", w: 1083, h: 636 },
  mobile: { src: CA + "mobile/landing.webp", w: 609, h: 358 },
  alt: "White paper container of soup and natural kraft container of salad, both with their transparent lids closed",
};

const SHOW = [
  { key: "white", id: "white-paper-container", title: "White Paper Containers", sub: "For Hot Servings", colour: "white" },
  { key: "kraft", id: "kraft-paper-container", title: "Natural Kraft Containers", sub: "For Fresh Servings", colour: "kraft" },
];

const Chevrons = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 6 6 6 6-6" /><path d="m6 12 6 6 6-6" />
  </svg>
);

function Art({ art, cls, eager }) {
  const { desktop: d, mobile: m, alt } = art;
  return (
    <div className={cls} style={{ "--ar-d": `${d.w}/${d.h}`, "--ar-m": `${m.w}/${m.h}` }}>
      <picture>
        <source media="(max-width: 1023px)" srcSet={m.src} width={m.w} height={m.h} />
        <img src={d.src} alt={alt} width={d.w} height={d.h} decoding="async" {...(eager ? { fetchPriority: "high" } : { loading: "lazy" })} />
      </picture>
    </div>
  );
}

function ShowCard({ item }) {
  const p = byId(item.id);
  const { addToCart, setQuoteMsg } = useStore();
  const start = Math.max(0, p.sizes.findIndex(([s]) => s === "750 ml"));
  const [ci, setCi] = useState(start);
  const size = p.sizes[ci][0];
  /* real price for the size's first pack (owner's price list, 21 Dec 2026), with delivery to the customer's zone where known */
  const n = startQty(p, size), u = usePrice(p, size, n, item.colour), d = deliveryOf(p, size, n, item.colour), badge = inclText(p, d);
  return (
    <article className={`sx-card sx-${item.key}`} aria-labelledby={`sx-t-${item.key}`}>
      <div className="sx-info">
        <h3 id={`sx-t-${item.key}`}><a href={`/products/${p.id}`}>{item.title}</a></h3>
        <p className="sx-sub">{item.sub}</p>
        <p className="sx-desc">{p.short}</p>
      </div>
      <div className="sx-info sx-buy">
        <div className="sx-caps" role="group" aria-label={`${item.title}: capacity`}>
          {p.sizes.map(([z], i) => (
            <button key={z} type="button" aria-pressed={i === ci} onClick={() => setCi(i)}>{z.replace(" ", "")}</button>
          ))}
        </div>
        <p className="sx-price"><b className={u == null ? "wait" : undefined}>{inr(Math.round((u ?? 1000 / n) * n * 100) / 100)}{gstText(p) && <small className="inc"> {gstText(p)}</small>}</b> for {n.toLocaleString("en-IN")} pieces{!isReal(p) && <> <span className="sample">SAMPLE</span></>}
          {u == null && <span className="sx-incl wait" aria-hidden="true">Free delivery</span>}
          {(badge || d === "quote") && <span className="sx-incl">{badge}{d === "quote" && <>{badge && " · "}Delivery quoted separately</>}</span>}</p>
        <div className="sx-btns">
          <button className="btn btn-p sx-add" type="button" onClick={e => addToCart({ id: p.id, size, colour: item.colour, packs: n }, e.currentTarget)}>
            <CartIco size={18} w={2} /> Add to Cart
          </button>
          <a className="btn btn-o sx-quote" href="/#bulk" onClick={() => setQuoteMsg(`Quote request: ${p.name} — ${size}`)}>Bulk Orders</a>
        </div>
      </div>
    </article>
  );
}

export function HeroShowcase() {
  const root = useRef(null);
  const { setQuoteMsg } = useStore();
  /* the server already showed the hero (main.jsx): keep it where it stands until the scene starts (cineTrack.js) */
  const [cls] = useState(() => (document.documentElement.classList.contains("hz-on") && document.documentElement.style.getPropertyValue("--hz-t") ? "cine cine-first" : "cine"));
  useEffect(() => startCineTrack(root.current), []);
  return (
    <div className={cls} id="cine" ref={root}>
      <div className="cine-scene">
        <canvas className="cine-canvas" aria-hidden="true" />

        <section className="hz" id="hero" aria-labelledby="hzH">
          <div className="wrap hz-in">
            <div className="hz-copy">
              <h1 id="hzH"><span className="hz-k">Bakery &amp; Food Packaging Solutions</span> <span className="hz-l1">Crafted for cakes,</span> <span className="it hz-l2">packed for perfection.</span></h1>
              <p className="hz-lead">Food-grade paper and board products for bakeries and food businesses — cake &amp; pastry bases, drum boards and paper containers.</p>
              <div className="hz-cta">
                <a className="btn btn-p" href="/#range">Explore Range</a>
                <a className="btn btn-o" href="/#bulk" onClick={() => setQuoteMsg("Quote request: white and kraft paper containers")}>Bulk Orders</a>
              </div>
            </div>
            <Art art={HERO_ART} cls="hz-art" eager />
          </div>
          <a className="hz-cue" href="/#containers" aria-label="Scroll to the containers"><Chevrons /></a>
        </section>

        <section className="sx" id="s-containers" aria-labelledby="sxH">
          <div className="wrap sx-in">
            <h2 className="sx-head" id="sxH"><span>Freshly served.</span> <span className="it">Perfectly packed.</span></h2>
            <Art art={LANDING_ART} cls="sx-stage" />
            <div className="sx-grid">
              {SHOW.map(it => <ShowCard key={it.key} item={it} />)}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
