import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { byId, CMP, COLOURS, defOf, FACTS, fixQty, imgOf, inr, inr2, isOffline, isReal, P, priceErr, perOf, PHONE, REDUCE, src, startQty, TEL, unitOf } from "../data.js";
import { BulkCall, PriceTag, qtyLabel, QtyPick } from "../components/ProductCard.jsx";
import { Arrows, Bag, Box, Chev, Leaf, Pen, Phone, Star, Tick } from "../icons.jsx";
import { usePrice, useStore } from "../store.jsx";

/* Amazon-style photo zoom (owner, Dec 2026). Works over the whole photo area.
   Mouse, two-column layout: a lens on the photo and a 2.5× view covering the details column.
   Mouse, one-column layout (narrow window): the photo zooms in place and follows the mouse.
   Touch: tap to zoom in place, drag to look around, tap again to zoom out. */
const ZK = 2.5;
function ZoomImg({ src, alt, fill }) {
  const ref = useRef(null);
  const [hz, setHz] = useState(null);     /* side-pane zoom: lens + pane geometry */
  const [tz, setTz] = useState(null);     /* in-place zoom: { x, y, how: "hover" | "tap" } */
  useEffect(() => { setHz(null); setTz(null); }, [src]);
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
        pane: { left: rr.left - lr.left, top: g.top - lr.top, width: pw, height: ph, backgroundImage: `url(${img.currentSrc || img.src})`,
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
      <img ref={ref} src={src} alt={alt} className={[fill && "fill", tz && "zin"].filter(Boolean).join(" ") || undefined} draggable={false}
        style={tz ? { transformOrigin: `${tz.x}% ${tz.y}%` } : undefined} />
      {hz && <span className="pp-lens" style={hz.lens} aria-hidden="true" />}
      {hz && createPortal(<span className="pp-zoom" style={hz.pane} aria-hidden="true" />, hz.host)}
      <span className="pp-zhint" aria-hidden="true">{tz?.how === "tap" ? "Tap to zoom out" : hover ? "Hover to zoom" : "Tap to zoom"}</span>
    </>
  );
}

/* Amazon-style info cards (owner, Dec 2026). Built in HTML around the genuine product photo; every
   line comes from the product data (sizes, material, finish, logo printing, lids) — nothing invented. */
function InfoCard({ kind, p, colour, size }) {
  const sub = p.sizes.find(z => z[0] === size)?.[1] || "";
  const box = p.cat === "Paper Containers";
  const v = sub && sub !== "mm" ? `${size} (${sub})` : `${size}${sub ? " " + sub : ""}`;
  /* measure where the product really starts and ends in the photo (non-transparent pixels),
     so the size arrow runs exactly edge to edge */
  const [edge, setEdge] = useState(null);
  const src = imgOf(p, colour);
  useEffect(() => {
    let off = false; const im = new Image();
    im.onload = () => {
      const w = 200, h = Math.round(200 * im.naturalHeight / im.naturalWidth), c = document.createElement("canvas");
      c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(im, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data; let l = w, r = 0;
      for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 40) { const cx = i % w; if (cx < l) l = cx; if (cx > r) r = cx; }
      if (!off && r > l) setEdge({ l: l / w * 100, r: (w - 1 - r) / w * 100 });
    };
    im.src = src; return () => { off = true; };
  }, [src]);
  const img = <img className="ic-img" src={src} alt={`${p.name} in ${COLOURS[colour]?.n.toLowerCase() || colour}`} />;
  if (kind === "c-size") return (
    <div className="ic">
      <h3 className="ic-t">{v} <span>{p.name}</span></h3>
      <div className="ic-stage">
        {!box && <div className="ic-m" style={edge ? { left: `${edge.l}%`, right: `${edge.r}%` } : undefined}><span>Width – {v}</span><i aria-hidden="true" /></div>}
        {img}
      </div>
      <p className="ic-f">{box ? `Capacity ${v} · ` : ""}Available {p.range}</p>
    </div>
  );
  const lid = box && (CMP[p.colours[0]]?.lid);
  const facts = [p.material, COLOURS[colour] && `${COLOURS[colour].n}${COLOURS[colour].note ? " · " + COLOURS[colour].note : ""}`,
    p.mixed && "Supplied in mixed colours", lid, p.logo && "Logo printing available", `Sizes ${p.range}`].filter(Boolean).slice(0, 4);
  return (
    <div className="ic ic-feat">
      <h3 className="ic-t">{p.name}</h3>
      <div className="ic-row">{facts.slice(0, 2).map(f => <span key={f} className="ic-c"><i aria-hidden="true" />{f}</span>)}</div>
      <div className="ic-stage">{img}</div>
      <div className="ic-row dk">{facts.slice(2).map(f => <span key={f} className="ic-c"><i aria-hidden="true" />{f}</span>)}</div>
    </div>
  );
}

const TABS = [["d", "Details"], ["l", "Logo printing"], ["s", "Delivery"]];

/* product detail — sizes sit in one swipeable row on phones and tablets, a grid of four on desktop */
export function Product({ p }) {
  const { addToCart, setBuybar, buyNow: buyOne } = useStore();
  const photos = Object.keys(p.img);
  const [st, setSt] = useState(() => { const d = defOf(p); return { ...d, view: p.mixed ? photos[0] : d.colour }; });
  const [qty, setQty] = useState(() => startQty(p));
  const [tab, setTab] = useState(0);
  const tabs = TABS.filter(([k]) => k !== "l" || p.logo);
  const szRefs = useRef({}), tabRefs = useRef([]), sizePicked = useRef(false);

  const n = fixQty(p, qty, st.size);
  const unit = usePrice(p, st.size, n, st.colour), real = isReal(p);
  const why = unit == null ? priceErr(p, st.size, n, st.colour) : "";   /* the server's reason there is no price */
  const cost = unit == null ? (why ? "—" : "…") : inr(unit * n);
  const more = p.more || [];
  const extra = typeof st.view === "number" ? more[st.view] : null;   /* a numeric view = one of the extra photos */
  const card = st.view === "c-size" || st.view === "c-feat" ? st.view : null;   /* Amazon-style info cards built from the genuine photo */
  const shown = p.img[st.view] ? st.view : photos[0];
  const sub = p.sizes.find(z => z[0] === st.size)?.[1];
  /* switched off in the admin panel (whole product, or this size and colour) */
  const off = isOffline(p, st.size, st.colour);
  const add = e => addToCart({ id: p.id, size: st.size, colour: st.colour, packs: n }, e?.currentTarget);
  /* Buy now: this product, size, colour and quantity only; the cart is left as it is */
  const buyNow = () => buyOne({ id: p.id, size: st.size, colour: st.colour, packs: n });

  /* the mobile buy bar mirrors the current choice */
  const addRef = useRef(add); addRef.current = add;
  useEffect(() => {
    setBuybar({ name: `${p.name} · ${st.size}${p.mixed ? "" : " · " + COLOURS[st.colour].n}`, price: off ? "Unavailable" : `${n.toLocaleString("en-IN")} ${unitOf(p, n)} · ${cost}`, add: e => addRef.current(e), off });
  }, [p, st, n, unit, cost, off, setBuybar]);
  useEffect(() => {
    if (!sizePicked.current) return;
    szRefs.current[st.size]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: REDUCE() ? "auto" : "smooth" });
  }, [st.size]);

  const pickSize = s => { sizePicked.current = true; setSt({ ...st, size: s }); setQty(q => fixQty(p, q, s)); };
  const pickColour = c => setSt({ ...st, colour: c, view: c });
  const pickPhoto = c => setSt({ ...st, view: c, ...(!p.mixed && p.colours.includes(c) ? { colour: c } : {}) });
  const tabKeys = (e, i) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return;
    e.preventDefault(); const j = (i + d + tabs.length) % tabs.length; setTab(j); tabRefs.current[j].focus();
  };

  /* related: same family first, then the rest (catalogue products only) */
  const rel = [...P.filter(x => x.cat === p.cat && x.id !== p.id), ...P.filter(x => x.cat !== p.cat)].slice(0, 4);
  const trust = [[<Leaf key="l" />, FACTS[0]], p.logo ? [<Star key="s" />, FACTS[2]] : [<Star key="s" />, FACTS[1]], [<Box key="b" />, FACTS[3]]];
  const note = p.mixed ? "Orders come in mixed colours" : p.img[st.colour] ? "" : `Photo shows ${COLOURS[photos[0]].n.toLowerCase()} — ${COLOURS[st.colour].n.toLowerCase()} photo coming soon`;

  return (
    <>
      <nav className="pp-crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><Chev /><a href="#/products">Products</a><Chev />
        <a href={`#/products/${p.cat}`}>{p.cat}</a><Chev /><span aria-current="page">{p.name}</span></nav>
      <div className="pp">
        <div className="pp-l">
          <div className="pp-gal"><i className="ring r1" aria-hidden="true" /><i className="ring r2" aria-hidden="true" />
            {card ? <InfoCard kind={card} p={p} colour={st.colour} size={st.size} /> : <ZoomImg src={extra ? src(extra[0]) : imgOf(p, st.view)} alt={extra ? `${p.name}: ${extra[1]}` : p.name} fill={!!extra?.[2]} />}
            {p.logo && !card && <span className="pp-badge"><Tick />Logo printing available</span>}
            {!card && <div className="pp-gb">{extra ? <span className="pp-chip"><span>{extra[1]}</span></span> : <span className="pp-chip"><i style={{ background: COLOURS[shown].c }} /><span>Shown in {COLOURS[shown].n.toLowerCase()}</span></span>}
              {!extra && <span className="pp-chip dk"><Arrows /><span>{st.size}</span></span>}</div>}
          </div>
          <p className="pp-note">{extra || card ? "" : note}</p>
          {photos.length + more.length + 2 > 1 && (
            <div className="pp-thumbs" role="group" aria-label={`Photos, ${photos.length + more.length + 2}`}>
              {photos.map(c => <button key={c} type="button" aria-pressed={!extra && c === shown} aria-label={`Show ${COLOURS[c].n.toLowerCase()} photo`} onClick={() => pickPhoto(c)}>
                <img src={src(p.img[c])} alt="" loading="lazy" /></button>)}
              {more.map(([f, cap, full], i) => <button key={f} type="button" aria-pressed={st.view === i} aria-label={`Show photo: ${cap}`} onClick={() => setSt({ ...st, view: i })}>
                <img className={full ? "fill" : undefined} src={src(f)} alt="" loading="lazy" /></button>)}
              {[["c-size", "Size"], ["c-feat", "Features"]].map(([k, l]) => <button key={k} type="button" className="tcard" aria-pressed={st.view === k} aria-label={`Show ${l.toLowerCase()} card`} onClick={() => setSt({ ...st, view: k })}>
                <img src={imgOf(p, st.colour)} alt="" loading="lazy" /><b>{l}</b></button>)}
            </div>
          )}
        </div>
        <div className="pp-r">
          <div className="pp-hd"><span className="pp-k">{p.cat}</span><h1>{p.name}</h1><p>{p.desc}</p></div>
          {/* cost of the chosen quantity, right under the description (no box); per-piece price lives in Details */}
          <div className="pp-cost"><small>Cost {real ? (p.gstIncl ? <span className="gst">incl. GST</span> : null) : <span className="sample">SAMPLE</span>}</small><b aria-live="polite">{cost}</b>
            {why ? <span className="pp-why" role="status">{why}</span>
              : <span>{n.toLocaleString("en-IN")} {unitOf(p, n)} × {unit == null ? "…" : real ? inr2(unit) : inr(unit)} per {perOf(p)}</span>}
            <a href="#/contact">Request bulk rates →</a></div>
          <div className="pp-opt">
            <div className="pp-oh"><span>Size <em>· {st.size}{sub && !/mm/.test(p.sizes[0][1]) ? ` (${sub})` : ""}</em></span><small>Range {p.range}</small></div>
            <div className="pp-sizes" role="group" aria-label="Size">
              {p.sizes.map(([a, b]) => <button key={a} ref={el => { szRefs.current[a] = el; }} type="button" aria-pressed={a === st.size} onClick={() => pickSize(a)}>
                <b>{a}</b>{b && <small>{b}</small>}</button>)}
            </div>
            {p.sizes.length === 2 && !/oz/.test(p.sizes[0][1]) && <p className="pp-hint">Ask us about sizes in between.</p>}
          </div>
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
            {off && <p className="pp-off" role="status"><b>Unavailable</b> {p.available === false ? "This product can't be ordered online right now." : `${st.size}${p.mixed ? "" : " in " + COLOURS[st.colour].n.toLowerCase()} can't be ordered online right now — try another ${p.mixed ? "size" : "size or colour"}.`} Call <a href={TEL}>{PHONE}</a> to ask.</p>}
            <div className="pp-ctas"><button className="btn btn-p" type="button" onClick={add} disabled={off}><Bag />{off ? "Unavailable" : "Add to cart"}</button>
              <button className="btn btn-n pp-buynow" type="button" onClick={buyNow} disabled={off}>Buy now</button>
              {p.logo ? <a className="btn btn-o" href={`#/design/${p.id}`}><Pen />Customize with logo</a> : <a className="btn btn-o" href="#/contact">Request a quote</a>}</div>
          </div>
          <div className="pp-trust">{trust.map(([ic, [t, d]]) => <div key={t}><span>{ic}</span><p><b>{t}</b>{d}</p></div>)}</div>
          <div className="pp-tabs">
            <div className="pp-tl" role="tablist" aria-label="Product information">
              {tabs.map(([k, l], i) => <button key={k} ref={el => { tabRefs.current[i] = el; }} type="button" role="tab" id={`ppt-${k}`} aria-controls={`ppp-${k}`}
                aria-selected={i === tab} tabIndex={i === tab ? 0 : -1} onClick={() => setTab(i)} onKeyDown={e => tabKeys(e, i)}>{l}</button>)}
            </div>
            <div className="pp-panel pp-specs" role="tabpanel" id="ppp-d" aria-labelledby="ppt-d" hidden={tabs[tab][0] !== "d"}>
              <div><span>Category</span><b>{p.cat}</b></div>{p.material && <div><span>Material</span><b>{p.material}</b></div>}
              {!real && p.from != null && <div><span>Price per {perOf(p)}</span><b>From {inr(p.from)} <span className="sample">SAMPLE</span></b></div>}<div><span>Sizes</span><b>{p.range}</b></div><div><span>Colours</span><b>{p.colours.map(c => COLOURS[c].n).join(", ")}{p.mixed ? " (mixed)" : ""}</b></div></div>
            {p.logo && <p className="pp-panel" role="tabpanel" id="ppp-l" aria-labelledby="ppt-l" hidden={tabs[tab][0] !== "l"}>
              Send us your logo and we print it on this product for bulk orders. Use <b>Customize with logo</b> to preview it, then send an enquiry for the carton rate.</p>}
            <p className="pp-panel" role="tabpanel" id="ppp-s" aria-labelledby="ppt-s" hidden={tabs[tab][0] !== "s"}>We make these at HSIDC Food Park, Rai, Sonipat, Haryana. Delivery time and cost depend on your city and order size — ask us when you send a bulk enquiry.</p>
          </div>
        </div>
      </div>
      <section className="pp-rel" aria-labelledby="ppRelH">
        <div className="pp-relh"><div><span className="pp-k">Pairs well with</span><h2 id="ppRelH">Complete the order</h2></div><a href="#/products">See all products →</a></div>
        <div className="pp-relg">{rel.map(x => {
          const d = defOf(x);
          return (
            <article className="pp-rc" key={x.id}>
              <a className="pp-rm" href={`#/product/${x.id}`} tabIndex={-1} aria-hidden="true"><img src={imgOf(x, x.mixed ? Object.keys(x.img)[0] : d.colour)} alt="" loading="lazy" /></a>
              <div className="pp-rb"><span className="pp-k">{x.cat}</span><a className="nm" href={`#/product/${x.id}`}>{x.name}</a><span className="rg">{x.range}</span>
                <div className="bt">{isReal(x) || x.from == null ? <PriceTag p={x} /> : <span className="pr"><b>{inr(x.from)}</b> <span className="sample">SAMPLE</span> / {perOf(x)}</span>}
                  {isOffline(x) ? <span className="pp-offt">Unavailable</span> : <button type="button" aria-label={`Add ${x.name} to cart`} onClick={e => addToCart({ id: x.id, size: d.size, colour: d.colour, packs: startQty(x) }, e.currentTarget)}>+ Add</button>}</div></div>
            </article>
          );
        })}</div>
      </section>
      <section className="pp-cta"><div><h2>Let’s pack<br /><em>something great.</em></h2><p>Bulk rates for bakeries, cake shops, cafés, cloud kitchens, caterers and distributors — ask us for carton rates, minimum order and delivery time.</p></div>
        <div className="pp-ca"><a className="btn btn-p" href={TEL}><Phone />Call {PHONE}</a><a className="btn btn-o" href="#/contact">Get a bulk quote →</a></div></section>
    </>
  );
}

export function ProductView({ on, id }) {
  const p = on ? byId(id) : null;
  useEffect(() => { if (on && !p) location.hash = "#/products"; }, [on, p]);
  return (
    <section className={on ? "on" : undefined} id="v-product" aria-label="Product"><div className="page wrap">
      {p && <Product key={p.id} p={p} />}
    </div></section>
  );
}
