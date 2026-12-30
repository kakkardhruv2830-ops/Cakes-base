import { dotSize, hasSize } from "../size.js";
import { CARD_BG, CAT_L, COLOURS, defOf, deliveryOf, entryOf, gstText, altOf, picOf, inclText, inr, isOffline, isReal, minOf, PHONE, startQty, TEL, tiersOf } from "../data.js";
import { usePrice } from "../store.jsx";
import { Heart, Plus } from "../icons.jsx";
import { useStore } from "../store.jsx";

/* product card (home grid + products page): real link, saved heart, quick add */
export function ProductCard({ p, i = 0, feat, anim }) {
  const { wish, toggleWish, addToCart } = useStore();
  const on = wish.includes(p.id), cat = CAT_L[p.cat] || p.cat;
  const d0 = defOf(p), off = isOffline(p, d0.size, d0.colour);   /* switched off in the admin panel */
  const quickAdd = e => { const d = defOf(p); addToCart({ id: p.id, size: d.size, colour: d.colour, packs: startQty(p) }, e.currentTarget); };
  const style = { "--bg": CARD_BG[p.id] || CARD_BG[p.cat], "--d": `${i * 0.04}s` };

  const heart = (
    <button className="heart" type="button" aria-pressed={on} onClick={() => toggleWish(p.id)}
      aria-label={`${on ? "Remove" : "Save"} ${p.name} ${on ? "from" : "to"} saved`}><Heart on={on} /></button>
  );
  const add = off ? (
    <button className="add off" type="button" disabled aria-label={`${p.name} is unavailable right now`}>Unavailable</button>
  ) : (
    <button className="add" type="button" onClick={quickAdd} aria-label={feat ? `Add to cart: ${p.name}` : `Add ${p.name} to cart`}>
      {feat ? "Add to cart" : <><Plus />Add</>}
    </button>
  );
  const price = <PriceTag p={p} />;
  const media = (tag) => (
    <div className="pc-m">
      <img className="im" {...picOf(p, d0.colour, d0.size, "(min-width:1024px) 300px, (min-width:600px) 40vw, 46vw")} alt={altOf(p, d0.colour, d0.size)} loading="lazy" decoding="async" />
      {tag}{p.logo && <span className="lg">LOGO PRINT</span>}{heart}
    </div>
  );
  const cls = `pc${feat ? " pc-f" : ""}${anim ? " in-anim" : ""}`;

  if (feat) return (
    <article className={cls} style={style}>
      {media(<span className="tag ft">Featured</span>)}
      <div className="pc-b"><span className="cat">{cat}</span><a className="nm" href={`/products/${p.id}`}>{p.name}</a><span className="sh">{p.short}</span>
        <span className="chips">{p.sizes.filter(z => hasSize(z[0])).slice(0, 3).map(z => <span key={z[0]}>{z[0]}</span>)}{p.sizes.length > 3 && <span>+{p.sizes.length - 3}</span>}</span>
        <div className="bot">{price}{add}</div></div>
    </article>
  );
  return (
    <article className={cls} style={style}>
      {media(<span className="tag">{cat}</span>)}
      <div className="pc-b"><span className="nmr"><a className="nm" href={`/products/${p.id}`}>{p.name}</a>
        {p.colours.length > 1 && <span className="dots" role="img" aria-label={`${p.colours.length} colours`}>{p.colours.slice(0, 4).map(c => <i key={c} style={{ background: COLOURS[c].c }} />)}</span>}</span>
        <span className="rg">{p.range || p.short}</span>
        <div className="bot">{price}{add}</div></div>
    </article>
  );
}

/* card price: the cost of the smallest order, with the per-piece rate as a plain line under it (owner, 24 Dec 2026) */
export function PriceTag({ p }) {
  const e = entryOf(p), u = usePrice(p, e.size, e.n), d = deliveryOf(p, e.size, e.n), badge = inclText(p, d);
  if (u == null && e.u == null && p.from == null) return <span className="pr"><b>Ask for price</b></span>;
  const total = u != null ? Math.round(u * e.n * 100) / 100 : e.total;
  return <span className="pr pr-real"><b>{inr(total)}{gstText(p) && <small className="inc"> {gstText(p)}</small>}</b><span>{e.n} pcs{dotSize(e.size)}{!isReal(p) && <> <span className="sample">SAMPLE</span></>}</span><span className="pcs1">{inr(u ?? e.u ?? total / e.n)} per piece</span>
    {badge && <span className="incl-b">{badge}</span>}{d === "quote" && <span className="incl-b q">Delivery quoted separately</span>}</span>;
}

/* the feature tile goes first when the list is the full, unfiltered range */
export function orderWithFeature(list, feature) {
  if (!feature || list.length < 5) return { list, f: null };
  const f = list.find(p => p.id === "kraft-paper-container") || list[0];
  return { list: [f, ...list.filter(p => p !== f)], f };
}

/* piece counter (min. per product, 2 unless the owner sets another) */
export function Qty({ id, value, onChange, min = 2 }) {
  const set = v => onChange(Math.max(min, Math.min(100000, v)));
  return (
    <div className="qty">
      <button type="button" aria-label="Fewer pieces" disabled={+value <= min} onClick={() => set((+value || min) - 1)}>−</button>
      <input id={id} type="number" min={min} max="100000" value={value} inputMode="numeric" aria-label="Pieces"
        onChange={e => onChange(e.target.value)} onBlur={() => set(Math.round(+value) || min)} />
      <button type="button" aria-label="More pieces" onClick={() => set((+value || min) + 1)}>+</button>
    </div>
  );
}
export const packs = v => Math.max(2, +v || 2);

/* quantity for any product: fixed piece steps for cake & pastry bases, the piece counter otherwise */
export function QtyPick({ p, id, value, onChange, size, custom }) {
  const t = tiersOf(p, size, custom);
  if (!t) return <Qty id={id} value={value} onChange={onChange} min={minOf(p)} />;
  return (
    <div className="moq" role="group" aria-label="Quantity in pieces">
      {t.map(n => <button key={n} type="button" aria-pressed={+value === n} onClick={() => onChange(n)}>{n.toLocaleString("en-IN")}</button>)}
    </div>
  );
}
export const qtyLabel = p => tiersOf(p) ? "Quantity (pieces)" : `Pieces (min. ${minOf(p)})`;
/* bulk orders above the largest step go by phone */
export function BulkCall({ p, size, custom }) {
  const t = tiersOf(p, size, custom); if (!t) return null;
  return <p className="moq-call">Need more than {t[t.length - 1].toLocaleString("en-IN")} pieces? For bulk orders call <a href={TEL}>{PHONE}</a></p>;
}
