import { dotSize, hasSize, sizeKey } from "../size.js";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { byId, catSlug, COLOURS, defOf, FACTS, fixQty, altOf, pic, picOf, inr, isOffline, isReal, P, priceErr, PHONE, REDUCE, SIZE_SCALE, startQty, TEL, unitOf, deliveryOf, gstText, inclText } from "../data.js";
import "../info.css";
import { BulkCall, PriceTag, qtyLabel, QtyPick } from "../components/ProductCard.jsx";
import { Arrows, Bag, Box, Leaf, Pen, Phone, Star, Tick, Truck } from "../icons.jsx";
import { useDelivery, usePrice, useStore } from "../store.jsx";

/* Amazon-style photo zoom (owner, Dec 2026). Works over the whole photo area.
   Mouse, two-column layout: a lens on the photo and a 2.5× view covering the details column.
   Mouse, one-column layout (narrow window): the photo zooms in place and follows the mouse.
   Touch: tap to zoom in place, drag to look around, tap again to zoom out. */
const ZK = 2.5;
/* the second selling point under the price, true for the kind of product (products with logo printing show that instead) */
const USE = { "Cake Bases": FACTS[1], "Drum Boards": FACTS[1], "Pastry Bases": ["For small portions", "For slices, tarts and mini cakes."] };
const LID = ["Transparent lid", "The food can be seen without opening it."], HOME = ["Made in Haryana", "From our factory in Rai, Sonipat."];
function ZoomImg({ photo, alt, fill, scale }) {
  const ref = useRef(null);
  const [hz, setHz] = useState(null);     /* side-pane zoom: lens + pane geometry */
  const [tz, setTz] = useState(null);     /* in-place zoom: { x, y, how: "hover" | "tap" } */
  useEffect(() => { setHz(null); setTz(null); }, [photo.src]);
  useEffect(() => {
    const img = ref.current, gal = img.closest(".pp-gal");
    const frac = e => { const r = img.getBoundingClientRect(); return { r, fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height }; };
    const clamp = v => Math.max(0, Math.min(1, v));
    const move = e => {
      if (e.pointerType !== "mouse") { setTz(t => (t && t.how === "tap" ? { ...t, x: clamp(frac(e).fx) * 100, y: clamp(frac(e).fy) * 100 } : t)); return; }
      const { r, fx, fy } = frac(e);
      const l = gal.closest(".pp-l"), rc = l && l.parentElement.querySelector(".pp-r");
      const lr = l.getBoundingClientRect(), rr = rc && rc.getBoundingClientRect();
      const side = rr && rr.left >= lr.right - 2 && rr.width > 200;           /* details column sits beside the photo */
      if (!side) { setHz(null); setTz({ x: clamp(fx) * 100, y: clamp(fy) * 100, how: "hover" }); return; }
      const g = gal.getBoundingClientRect();
      const pw = rr.width, ph = Math.min(g.height, innerHeight - 120);
      const lw = Math.min(r.width, pw / ZK), lh = Math.min(r.height, ph / ZK);
      const lx = Math.max(0, Math.min(r.width - lw, fx * r.width - lw / 2)), ly = Math.max(0, Math.min(r.height - lh, fy * r.height - lh / 2));
      const k = pw / lw;
      setTz(null);
      setHz({ host: l, lens: { left: r.left - g.left + lx, top: r.top - g.top + ly, width: lw, height: lh },
        pane: { left: rr.left - lr.left, top: g.top - lr.top, width: pw, height: ph, backgroundImage: `url(${img.src})`,
          backgroundSize: `${r.width * k}px ${r.height * k}px`, backgroundPosition: `${-lx * k}px ${-ly * k}px` } });
    };
    const leave = e => { if (e.pointerType === "mouse") { setHz(null); setTz(t => (t && t.how === "hover" ? null : t)); } };
    const up = e => {
      if (e.pointerType === "mouse") return;
      if (e.target.closest("button, a")) return;
      const { fx, fy } = frac(e);
      setTz(t => (t ? null : { x: clamp(fx) * 100, y: clamp(fy) * 100, how: "tap" }));
    };
    const reset = () => { setHz(null); setTz(null); };
    gal.addEventListener("pointermove", move); gal.addEventListener("pointerleave", leave); gal.addEventListener("pointerup", up);
    addEventListener("resize", reset); addEventListener("scroll", () => setHz(null), { passive: true });
    return () => { gal.removeEventListener("pointermove", move); gal.removeEventListener("pointerleave", leave); gal.removeEventListener("pointerup", up); removeEventListener("resize", reset); };
  }, []);
  const hover = typeof matchMedia === "function" && matchMedia("(any-hover:hover)").matches;
  return (
    <>
      <img ref={ref} {...photo} sizes={photo.srcSet && (fill ? tz ? "200vw" : "(min-width:1024px) 640px, 94vw" : tz ? "(min-width:1024px) 1100px, 170vw" : "(min-width:1024px) 520px, 78vw")} fetchPriority="high" alt={alt} className={[fill && "fill", tz && "zin"].filter(Boolean).join(" ") || undefined} draggable={false}
        style={{ ...(tz ? { transformOrigin: `${tz.x}% ${tz.y}%` } : undefined), scale }} />
      {hz && <span className="pp-lens" style={hz.lens} aria-hidden="true" />}
      {hz && createPortal(<span className="pp-zoom" style={hz.pane} aria-hidden="true" />, hz.host)}
      <span className="pp-zhint" aria-hidden="true">{tz?.how === "tap" ? "Tap to zoom out" : hover ? "Hover to zoom" : "Tap to zoom"}</span>
    </>
  );
}


/* Bulk Orders on a product: down to the enquiry form in the footer, without leaving the product (owner, 26 Dec 2026).
   The first field gets the cursor on computers only, so a phone's keyboard doesn't cover the form. */
const toBulkForm = () => {
  const f = document.getElementById("bform");
  f.closest(".ft-q").scrollIntoView({ block: "start", behavior: REDUCE() ? "auto" : "smooth" });
  if (matchMedia("(hover:hover) and (pointer:fine)").matches) f.querySelector("input").focus({ preventScroll: true });
};

/* the size and colour a link asks for (/products/round-cake-base?size=10-inch&colour=black), as search results use */
function asked(p) {
  const q = new URLSearchParams(location.search), d = defOf(p), size = p.sizes.find(s => sizeKey(s[0]) === q.get("size"))?.[0] || d.size, c = q.get("colour"), colour = !p.mixed && p.colours.includes(c) ? c : d.colour;
  return isOffline(p, size, colour) ? d : { size, colour };
}

/* product detail — sizes sit in one swipeable row on phones and tablets, a grid of four on desktop */
export function Product({ p }) {
  const { addToCart, setBuybar, buyNow: buyOne } = useStore();
  const photos = Object.keys(p.img);
  const [st, setSt] = useState(() => { const d = asked(p); return { ...d, view: p.mixed ? photos[0] : d.colour }; });
  const [qty, setQty] = useState(() => startQty(p, st.size));
  const szRefs = useRef({}), sizePicked = useRef(false);

  const n = fixQty(p, qty, st.size);
  const unit = usePrice(p, st.size, n, st.colour), real = isReal(p), dlv = deliveryOf(p, st.size, n, st.colour), badge = inclText(p, dlv);
  const eta = useDelivery();
  const why = unit == null ? priceErr(p, st.size, n, st.colour) : "";   /* the server's reason there is no price */
  const cost = unit == null ? (why ? "—" : "…") : inr(unit * n);
  const more = p.more || [];
  const sized = p.mixed ? [] : (p.bySize?.[st.size] || []).filter(m => !m[3] || m[3] === st.colour).slice(0, 4);   /* photos of the chosen size come first */
  const extra = typeof st.view === "number" ? more[st.view] : sized.length ? sized[st.view === "s1" ? 1 : st.view === "s2" ? 2 : st.view === "s3" ? 3 : 0] || sized[0] : null;   /* a numeric view = one of the extra photos */
  const shown = p.img[st.view] ? st.view : photos[0];
  /* the gallery follows the chosen colour: its main photo and its own extra photos, four at most
     (products sold as mixed colours show one photo of each colour, then their shared photos, eight at most) */
  const mains = sized.length ? [] : p.mixed ? photos : photos.filter(c => c === (p.img[st.colour] ? st.colour : photos[0]));
  const extras = more.map((m, i) => [m, i]).filter(([m]) => !m[3] || (!p.mixed && m[3] === st.colour)).slice(0, Math.max(0, (p.mixed ? 8 : 4) - mains.length - sized.length));
  const sub = p.sizes.find(z => z[0] === st.size)?.[1];
  /* switched off in the admin panel (whole product, or this size and colour) */
  const off = isOffline(p, st.size, st.colour);
  const add = e => addToCart({ id: p.id, size: st.size, colour: st.colour, packs: n }, e?.currentTarget);
  /* Buy now: this product, size, colour and quantity only; the cart is left as it is */
  const buyNow = () => buyOne({ id: p.id, size: st.size, colour: st.colour, packs: n });

  /* the mobile buy bar mirrors the current choice */
  const addRef = useRef(add); addRef.current = add;
  useEffect(() => {
    setBuybar({ name: `${p.name}${dotSize(st.size)}${p.mixed ? "" : " · " + COLOURS[st.colour].n}`, price: off ? "Unavailable" : `${n.toLocaleString("en-IN")} ${unitOf(p, n)} · ${cost}`, add: e => addRef.current(e), off });
  }, [p, st, n, unit, cost, off, setBuybar]);
  useEffect(() => {
    if (!sizePicked.current) return;
    szRefs.current[st.size]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: REDUCE() ? "auto" : "smooth" });
  }, [st.size]);

  const pickSize = s => { sizePicked.current = true; setSt({ ...st, size: s, ...(p.bySize ? { view: st.colour } : {}) }); setQty(q => fixQty(p, q, s)); };
  const pickColour = c => setSt({ ...st, colour: c, view: c });
  const pickPhoto = c => setSt({ ...st, view: c, ...(!p.mixed && p.colours.includes(c) ? { colour: c } : {}) });

  /* related: same family first, then the rest (catalogue products only) */
  const rel = [...P.filter(x => x.cat === p.cat && x.id !== p.id), ...P.filter(x => x.cat !== p.cat)].slice(0, 4);
  const trust = [[<Leaf key="l" />, FACTS[0]], [<Star key="s" />, p.logo ? FACTS[2] : USE[p.cat] || (/container/i.test(p.cat) ? LID : HOME)], [<Box key="b" />, FACTS[3]]];
  const note = p.mixed ? "Orders come in mixed colours" : p.img[st.colour] ? "" : `Photo shows ${COLOURS[photos[0]].n.toLowerCase()} — ${COLOURS[st.colour].n.toLowerCase()} photo coming soon`;

  return (
    <>
      <div className="pp">
        <div className="pp-l">
          <div className="pp-gal"><i className="ring r1" aria-hidden="true" /><i className="ring r2" aria-hidden="true" />
            <ZoomImg photo={extra ? pic(extra[0]) : picOf(p, st.view)} alt={extra ? p.alt?.[extra[0]] || p.name : altOf(p, st.view)} fill={!!extra?.[2]} scale={sized.includes(extra) ? SIZE_SCALE[p.id]?.[st.size] : undefined} />
            {p.logo && <span className="pp-badge"><Tick />Logo printing available</span>}
            <div className="pp-gb">{extra ? extra[1] && !sized.includes(extra) && !/guide$/i.test(extra[1]) /* a guide has its own text; a label would cover it */ && <span className="pp-chip"><span>{extra[1]}</span></span> : <span className="pp-chip"><i style={{ background: COLOURS[shown].c }} /><span>Shown in {COLOURS[shown].n.toLowerCase()}</span></span>}
              {(!extra || sized.includes(extra)) && hasSize(st.size) && <span className="pp-chip dk"><Arrows /><span>{st.size}</span></span>}</div>
          </div>
          <p className="pp-note">{extra ? "" : note}</p>
          {sized.length + mains.length + extras.length > 1 && <div className="pp-thumbs" role="group" aria-label={`Photos, ${sized.length + mains.length + extras.length}`}>
            {sized.map((m, i) => <button key={m[0]} type="button" aria-pressed={extra === m} aria-label={`Show photo: ${m[1] || p.name}`} onClick={() => setSt({ ...st, view: `s${i}` })}>
              <img className={m[2] ? "fill" : undefined} {...pic(m[0], "160px")} alt="" loading="lazy" /></button>)}
            {mains.map(c => <button key={c} type="button" aria-pressed={!extra && c === shown} aria-label={`Show ${COLOURS[c].n.toLowerCase()} photo`} onClick={() => pickPhoto(c)}>
              <img {...pic(p.img[c], "160px")} alt="" loading="lazy" /></button>)}
            {extras.map(([[f, cap, full], i]) => <button key={f} type="button" aria-pressed={st.view === i} aria-label={`Show photo: ${cap}`} onClick={() => setSt({ ...st, view: i })}>
              <img className={full ? "fill" : undefined} {...pic(f, "160px")} alt="" loading="lazy" /></button>)}
          </div>}
        </div>
        <div className="pp-r">
          <div className="pp-hd"><a className="pp-k" href={`/categories/${catSlug(p.cat)}`}>{p.cat}</a><h1>{p.name}</h1><p>{p.desc}</p></div>
          {/* cost of the chosen quantity, right under the description (no box); the per-piece rate is a plain line after the quantity (owner, 24 Dec 2026) */}
          <div className="pp-cost"><small>Cost {real ? <>{badge && <span className="gst">{badge}</span>}{dlv === "quote" && <span className="gst q">Delivery quoted separately</span>}</> : <span className="sample">SAMPLE</span>}</small><b aria-live="polite">{cost}{unit != null && gstText(p) && <small className="inc"> {gstText(p)}</small>}</b>
            {why ? <span className="pp-why" role="status">{why}</span>
              : <span>{n.toLocaleString("en-IN")} {unitOf(p, n)}</span>}
            {unit != null && <span className="pp-each">{inr(unit)} per piece</span>}
            {eta && !off && <p className="pp-eta"><Truck /><span>Delivery by <b>{eta.plain}</b>{p.logo && <small>With your logo: by {eta.logo}</small>}</span></p>}
            <a href="/contact">Request bulk rates →</a></div>
          {hasSize(st.size) && <div className="pp-opt">
            <div className="pp-oh"><span>Size <em>· {st.size}{sub && !/mm/.test(p.sizes[0][1]) ? ` (${sub})` : ""}</em></span><small>Range {p.range}</small></div>
            <div className="pp-sizes" role="group" aria-label="Size">
              {p.sizes.map(([a, b]) => <button key={a} ref={el => { szRefs.current[a] = el; }} type="button" aria-pressed={a === st.size} onClick={() => pickSize(a)}>
                <b>{a}</b>{b && <small>{b}</small>}</button>)}
            </div>
            {p.sizes.length === 2 && !/oz/.test(p.sizes[0][1]) && <p className="pp-hint">Ask us about sizes in between.</p>}
          </div>}
          {p.mixed ? (
            <div className="pp-opt"><div className="pp-oh"><span>Colours <em>· mixed</em></span></div>
              <p className="pp-mix"><span className="dots" aria-hidden="true">{p.colours.map(c => <i key={c} style={{ background: COLOURS[c].c }} />)}</span>
                Supplied as a mix of {p.colours.map(c => COLOURS[c].n.toLowerCase()).join(", ")}. Colours are not chosen per order — just pick the size and quantity.</p></div>
          ) : (
            <div className="pp-opt"><div className="pp-oh"><span>Colour <em>· {COLOURS[st.colour].n}{COLOURS[st.colour].note ? " · " + COLOURS[st.colour].note : ""}</em></span></div>
              <div className="pp-cols" role="group" aria-label="Colour">
                {p.colours.map(c => <button key={c} type="button" aria-pressed={c === st.colour} onClick={() => pickColour(c)}><i style={{ background: COLOURS[c].c }} />{COLOURS[c].n}</button>)}
              </div></div>
          )}
          <div className="pp-buy">
            <div className="pp-bt"><div><small>{qtyLabel(p)}</small><QtyPick p={p} id="pq" value={n} onChange={setQty} size={st.size} /></div></div>
            <BulkCall p={p} size={st.size} />
            {off && <p className="pp-off" role="status"><b>Unavailable</b> {p.available === false ? "This product can't be ordered online right now." : `${hasSize(st.size) ? st.size : p.name}${p.mixed ? "" : " in " + COLOURS[st.colour].n.toLowerCase()} can't be ordered online right now — try another ${!hasSize(st.size) ? "colour" : p.mixed ? "size" : "size or colour"}.`} Call <a href={TEL}>{PHONE}</a> to ask.</p>}
            <div className="pp-ctas"><button className="btn btn-p" type="button" onClick={add} disabled={off}><Bag />{off ? "Unavailable" : "Add to cart"}</button>
              <button className="btn btn-n pp-buynow" type="button" onClick={buyNow} disabled={off}>Buy now</button>
              {p.logo ? <a className="btn btn-o" href={`/design/${p.id}`}><Pen />Customize with logo</a> : <button className="btn btn-o" type="button" onClick={toBulkForm}>Bulk Orders</button>}</div>
          </div>
          <div className="pp-trust">{trust.map(([ic, [t, d]]) => <div key={t}><span>{ic}</span><p><b>{t}</b>{d}</p></div>)}</div>
          {p.facts?.length > 0 && <div className="pp-tabs">
            <h2 className="pp-dh" id="ppDetH">Details</h2>
            <table className="pp-facts" aria-labelledby="ppDetH"><tbody>{p.facts.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          </div>}
        </div>
      </div>
      <section className="pp-rel" aria-labelledby="ppRelH">
        <div className="pp-relh"><div><span className="pp-k">Pairs well with</span><h2 id="ppRelH">Complete the order</h2></div><a href="/products">See all products →</a></div>
        <div className="pp-relg">{rel.map(x => {
          const d = defOf(x);
          return (
            <article className="pp-rc" key={x.id}>
              <a className="pp-rm" href={`/products/${x.id}`} tabIndex={-1} aria-hidden="true"><img {...picOf(x, x.mixed ? Object.keys(x.img)[0] : d.colour, d.size, "(min-width:1024px) 200px, 40vw")} alt="" loading="lazy" /></a>
              <div className="pp-rb"><span className="pp-k">{x.cat}</span><a className="nm" href={`/products/${x.id}`}>{x.name}</a><span className="rg">{x.range || x.short}</span>
                <div className="bt"><PriceTag p={x} />
                  {isOffline(x) ? <span className="pp-offt">Unavailable</span> : <button type="button" aria-label={`Add ${x.name} to cart`} onClick={e => addToCart({ id: x.id, size: d.size, colour: d.colour, packs: startQty(x) }, e.currentTarget)}>+ Add</button>}</div></div>
            </article>
          );
        })}</div>
      </section>
      <section className="pp-cta"><div><h2>Let’s pack<br /><em>something great.</em></h2><p>Bulk rates for bakeries, cake shops, cafés, cloud kitchens, caterers and distributors — ask us for carton rates, minimum order and delivery time.</p></div>
        <div className="pp-ca"><a className="btn btn-p" href={TEL}><Phone />Call {PHONE}</a><a className="btn btn-o" href="/contact">Get a bulk quote →</a></div></section>
    </>
  );
}

export function ProductView({ on, id }) {
  const p = on ? byId(id) : null;
  return (
    <section className={on ? "on" : undefined} id="v-product" aria-label="Product"><div className="page wrap">
      {p && <Product key={p.id} p={p} />}
    </div></section>
  );
}
