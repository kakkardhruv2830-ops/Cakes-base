import { useEffect, useState } from "react";
import { byId, COLOURS, imgOf, inr2, isReal, tiersOf } from "../data.js";
import { useCartQuote } from "../components/Chrome.jsx";
import { useStore } from "../store.jsx";
import { CartIco, ChevLeft, Heart, ShieldIco, TrashIco, Truck } from "../icons.jsx";

/* Quantity rules the admin set for a product and size: steps (fixed piece counts), or min / max /
   increment, plus the stock left when the owner tracks it. The server checks all of these again. */
export function qtyRules(p, size, colour) {
  const steps = tiersOf(p, size);
  const stock = p.stock?.[`${size}|${colour}`];
  const max = Math.min(p.maxQty || 100000, stock ?? Infinity);
  return { steps, min: steps ? steps[0] : p.minQty || 1, inc: p.inc || 1, max, stock };
}
/* nearest allowed quantity for a typed value */
export function snapQty(r, v) {
  v = Math.round(+v) || 0;
  if (r.steps) { const ok = r.steps.filter(x => x <= r.max); return ok.includes(v) ? v : (ok.filter(x => x <= v).pop() || ok[0] || r.steps[0]); }
  v = Math.max(r.min, Math.min(r.max, v));
  if (r.inc > 1) v = r.min + Math.floor((v - r.min) / r.inc) * r.inc;
  return v;
}
const key = c => [c.id, c.size, c.colour, !!c.custom].join("|");
export const colourName = c => COLOURS[c]?.n || c;
export const pcs = n => `${Number(n).toLocaleString("en-IN")} pc${n === 1 ? "" : "s"}`;
/* money from the server's paise, always with two decimals */
export const rs = paise => (paise == null ? "…" : inr2(paise / 100));

export function CartView({ on }) {
  return (
    <section className={on ? "on" : undefined} id="v-cart" aria-label="Shopping cart"><div className="page wrap cx">
      {on && <CartPage />}
    </div></section>
  );
}

function BackLink() {
  const go = e => { if (history.length > 1) { e.preventDefault(); history.back(); } };
  return <a className="cx-back" href="#/products" onClick={go}><ChevLeft size={20} /> Back</a>;
}

function CartPage() {
  const { cart, setCart, toast, wish, toggleWish, user } = useStore();
  const quote = useCartQuote(cart, true);
  /* prices seen when the page opened: tell the customer if one changes before checkout */
  const [seen, setSeen] = useState({});
  useEffect(() => {
    if (!quote || quote.busy) return;
    setSeen(s => { const n = { ...s }; cart.forEach((c, i) => { const l = quote.lines?.[i]; if (l?.unitPaise != null && n[key(c)] == null) n[key(c)] = l.unitPaise; }); return n; });
  }, [quote]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQty = (i, v, why) => {
    const c = cart[i], p = byId(c.id), r = qtyRules(p, c.size, c.colour), n = snapQty(r, v);
    if (+v < r.min) toast(`The minimum for ${p.name} ${c.size} is ${pcs(r.min)}.`, "Minimum quantity", "err");
    else if (+v > r.max) toast(r.stock != null && r.stock < (p.maxQty || Infinity) ? `Only ${pcs(r.stock)} of ${p.name} ${c.size} in stock.` : `The most you can order online is ${pcs(r.max)}.`, r.stock != null ? "Insufficient stock" : "Maximum quantity", "err");
    if (n === c.packs) return;
    setCart(cs => cs.map((x, j) => (j === i ? { ...x, packs: n } : x)));
    if (why !== "silent") toast(`${p.name} · ${c.size}: ${pcs(n)}`, "Quantity updated");
  };
  const step = (i, d) => {
    const c = cart[i], r = qtyRules(byId(c.id), c.size, c.colour);
    if (r.steps) { const k = r.steps.indexOf(c.packs) + d; if (k >= 0 && k < r.steps.length) setQty(i, r.steps[k]); else setQty(i, d < 0 ? r.min - 1 : r.max + 1); return; }
    setQty(i, c.packs + d * r.inc);
  };
  const remove = i => { const c = cart[i], p = byId(c.id); setCart(cs => cs.filter((_, j) => j !== i)); toast(`${p.name} · ${c.size}`, "Removed from cart"); };
  const toWish = i => { const c = cart[i]; if (!wish.includes(c.id)) toggleWish(c.id); setCart(cs => cs.filter((_, j) => j !== i)); };

  if (!cart.length) return (
    <div className="cx-empty">
      <BackLink />
      <span className="cx-empty-i" aria-hidden="true"><CartIco size={40} w={1.5} /></span>
      <h1 className="cx-h">Your cart is <em>empty</em></h1>
      <p>Cake bases, pastry bases, drum boards and paper containers with lids — add what your bakery needs.</p>
      <a className="btn btn-p" href="#/products">Explore Products</a>
    </div>
  );

  const lines = quote?.lines || [];
  const busy = !quote || quote.busy;
  const blocked = busy || !!quote?.err || lines.some(l => l.error);
  const pieces = cart.reduce((s, c) => s + c.packs, 0);
  const anySample = cart.some(c => byId(c.id) && !isReal(byId(c.id)));
  const changed = cart.filter((c, i) => lines[i]?.unitPaise != null && seen[key(c)] != null && seen[key(c)] !== lines[i].unitPaise);
  const checkout = () => { try { sessionStorage.removeItem("sb-buynow"); sessionStorage.removeItem("sb-checkout"); } catch { /* private mode */ } location.hash = user ? "#/checkout/address" : "#/login/checkout"; };

  return (
    <>
      <BackLink />
      <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>Cart</span></nav>
      <h1 className="cx-h">Shopping <em>Cart</em> <span className="cx-cnt">({cart.length} item{cart.length === 1 ? "" : "s"} · {pcs(pieces)})</span></h1>
      {changed.length > 0 && <div className="form-msg warn" role="status">The price of {changed.map(c => byId(c.id).name).join(", ")} has changed since you opened the cart. The new price is shown below.</div>}
      {quote?.err && <div className="form-msg err" role="alert">{quote.err}</div>}
      <div className="cx-grid">
        <ul className="cx-list" aria-label="Products in your cart">
          {cart.map((c, i) => {
            const p = byId(c.id), l = lines[i], r = qtyRules(p, c.size, c.colour);
            return (
              <li className={`cx-it${l?.error ? " bad" : ""}`} key={key(c)}>
                <a className="cx-im" href={`#/product/${c.id}`} tabIndex={-1} aria-hidden="true"><img src={imgOf(p, c.colour)} alt="" loading="lazy" /></a>
                <div className="cx-b">
                  <a className="cx-n" href={`#/product/${c.id}`}>{p.name}</a>
                  <span className="cx-v">Size {c.size} · {colourName(c.colour)}{c.custom ? " · with your logo" : ""}{l?.sku ? <> · SKU {l.sku}</> : null}</span>
                  <span className="cx-u">{rs(l?.unitPaise)} <small>per piece{isReal(p) && p.gstIncl ? " incl. GST" : ""}</small>{!isReal(p) && <span className="sample">SAMPLE</span>}</span>
                  {r.stock != null && <span className="cx-st">{r.stock > 0 ? `${pcs(r.stock)} in stock` : "Out of stock"}</span>}
                  {l?.error && <p className="ci-err" role="alert">{l.error}</p>}
                  <div className="cx-row">
                    {r.steps ? (
                      <label className="cx-sel"><span className="sr">Quantity for {p.name}</span>
                        <select value={c.packs} onChange={e => setQty(i, e.target.value)}>
                          {r.steps.map(n => <option key={n} value={n} disabled={n > r.max}>{pcs(n)}</option>)}
                        </select></label>
                    ) : (
                      <div className="qty cx-q" role="group" aria-label={`Quantity for ${p.name}`}>
                        <button type="button" aria-label="Fewer pieces" disabled={c.packs <= r.min} onClick={() => step(i, -1)}>−</button>
                        <QtyInput value={c.packs} onCommit={v => setQty(i, v)} label={`${p.name} pieces`} />
                        <button type="button" aria-label="More pieces" disabled={c.packs + r.inc > r.max} onClick={() => step(i, 1)}>+</button>
                      </div>
                    )}
                    <span className="cx-rule">{r.steps ? "Fixed pack sizes" : `Min ${pcs(r.min)}${r.inc > 1 ? ` · steps of ${r.inc}` : ""}${Number.isFinite(r.max) && r.max < 100000 ? ` · max ${pcs(r.max)}` : ""}`}</span>
                  </div>
                  <div className="cx-acts">
                    <button type="button" className="cx-a" onClick={() => remove(i)}><TrashIco size={17} />Remove</button>
                    <button type="button" className="cx-a" onClick={() => toWish(i)}><Heart size={16} w={1.8} />Move to Wishlist</button>
                  </div>
                </div>
                <div className="cx-t"><small>{pcs(c.packs)} × {rs(l?.unitPaise)}</small><b>{rs(l?.lineTotalPaise)}</b></div>
              </li>
            );
          })}
        </ul>
        <aside className="cx-sum" aria-label="Order summary">
          <h2>Order Summary</h2>
          <dl className="sum-l">
            <div><dt>Items subtotal <small>({pcs(pieces)})</small></dt><dd>{busy ? "…" : rs(quote.subtotalPaise)}</dd></div>
            <div><dt>Discount</dt><dd>—</dd></div>
            <div><dt>Delivery / freight</dt><dd className="mut">Calculated after address selection</dd></div>
            <div><dt>Taxes</dt><dd className="mut">{busy ? "…" : quote.taxAdded > 0 ? inr2(quote.taxAdded) : quote.taxKnown === false ? "Shown at checkout" : "Included in prices"}</dd></div>
          </dl>
          <div className="sum-tot"><span>Order total <small>(before delivery)</small></span><b>{busy ? "…" : rs(quote.subtotalPaise + Math.round((quote.taxAdded || 0) * 100))}</b></div>
          <p className="sum-d"><Truck size={18} />Delivery estimate is shown after you choose an address.</p>
          {anySample && <p className="sum-f"><span className="sample">SAMPLE</span> Prices marked SAMPLE are examples until HAWK confirms its price list.</p>}
          <button className="btn btn-p cx-go" type="button" disabled={blocked} onClick={checkout}>Proceed to Checkout</button>
          {lines.some(l => l.error) && <p className="ci-err" role="alert">Please fix the items marked in red first.</p>}
          <a className="btn btn-t" href="#/products">Continue Shopping</a>
          <p className="sum-f"><ShieldIco size={16} />Prices, stock and delivery are checked again on our server at checkout.</p>
        </aside>
      </div>
      {/* phones: the total and checkout button stay in reach */}
      <div className="cx-bar"><span><small>Subtotal</small><b>{busy ? "…" : rs(quote.subtotalPaise)}</b></span>
        <button className="btn btn-p" type="button" disabled={blocked} onClick={checkout}>Checkout</button></div>
    </>
  );
}

function QtyInput({ value, onCommit, label }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const done = () => { if (String(value) !== v) onCommit(v); };
  return <input value={v} aria-label={label} inputMode="numeric" onChange={e => setV(e.target.value.replace(/\D/g, ""))} onBlur={done} onKeyDown={e => { if (e.key === "Enter") done(); }} />;
}
