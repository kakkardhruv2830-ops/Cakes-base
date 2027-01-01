import { go } from "../nav.js";
import { dotSize, hasSize, spSize } from "../size.js";
import { useEffect, useState } from "react";
import { byId, COLOURS, gstText, inclText, inr2, isReal, LOC, picOf, src, tiersOf } from "../data.js";
import { api } from "../api.js";
import { useCartQuote } from "../components/Chrome.jsx";
import { lineKey, useStore } from "../store.jsx";
import { CartDesign, CustomThumb } from "../components/CustomLine.jsx";
import { ArrowR, AwardIco, CartIco, Heart, InfoIco, Layers, LeafLine, LockIco, ShieldTick, SupportIco, Tick, TrashIco, Truck } from "../icons.jsx";

/* Quantity rules the admin set for a product and size: steps (fixed piece counts), or min / max /
   increment, plus the stock left when the owner tracks it. The server checks all of these again. */
export function qtyRules(p, size, colour, custom) {
  const steps = tiersOf(p, size, custom);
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
const key = lineKey;
/* bigger packs have their own rate, so a price is only compared with the same quantity */
const seenKey = c => `${key(c)}|${c.packs}|${LOC?.zone || ""}`;   /* a new delivery zone isn't a price change */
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

function CartPage() {
  const { cart, setCart, toast, confirm, wish, toggleWish, setWish, user } = useStore();
  const [info, setInfo] = useState(false);
  const quote = useCartQuote(cart, true);
  /* say it here, not only at the last step, when no way of paying is switched on */
  const [payOn, setPayOn] = useState(null);
  useEffect(() => { api("checkout/options").then(r => setPayOn(!!r.online || !!r.methods?.some(m => m.id === "COD"))).catch(() => {}); }, []);
  /* prices seen when the page opened: tell the customer if one changes before checkout */
  const [seen, setSeen] = useState({});
  useEffect(() => {
    if (!quote || quote.busy) return;
    setSeen(s => { const n = { ...s }; cart.forEach((c, i) => { const l = quote.lines?.[i]; if (l?.unitPaise != null && n[seenKey(c)] == null) n[seenKey(c)] = l.unitPaise; }); return n; });
  }, [quote]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQty = (i, v, why) => {
    const c = cart[i], p = byId(c.id), r = qtyRules(p, c.size, c.colour, c.custom), n = snapQty(r, v);
    if (+v < r.min) toast(`The minimum for ${p.name}${spSize(c.size)} is ${pcs(r.min)}.`, "Minimum quantity", "err");
    else if (+v > r.max) toast(r.stock != null && r.stock < (p.maxQty || Infinity) ? `Only ${pcs(r.stock)} of ${p.name}${spSize(c.size)} in stock.` : `The most you can order online is ${pcs(r.max)}.`, r.stock != null ? "Insufficient stock" : "Maximum quantity", "err");
    if (n === c.packs) return;
    setCart(cs => cs.map((x, j) => (j === i ? { ...x, packs: n } : x)));
    if (why !== "silent") toast(`${p.name}${dotSize(c.size)}: ${pcs(n)}`, "Quantity updated");
  };
  const step = (i, d) => {
    const c = cart[i], r = qtyRules(byId(c.id), c.size, c.colour, c.custom);
    if (r.steps) { const k = r.steps.indexOf(c.packs) + d; if (k >= 0 && k < r.steps.length) setQty(i, r.steps[k]); else setQty(i, d < 0 ? r.min - 1 : r.max + 1); return; }
    setQty(i, c.packs + d * r.inc);
  };
  const remove = i => { const c = cart[i], p = byId(c.id); setCart(cs => cs.filter((_, j) => j !== i)); toast(`${p.name}${dotSize(c.size)}`, "Removed from cart"); };
  const allToWish = () => {
    setWish(w => [...new Set([...w, ...cart.map(c => c.id)])]);
    setCart([]); toast("Your products are saved in your wishlist.", "Moved to wishlist");
  };
  const clear = async () => {
    if (await confirm({ title: "Clear your cart?", body: "All products will be removed from your cart.", ok: "Clear cart", danger: true })) { setCart([]); toast("All products removed.", "Cart cleared"); }
  };

  if (!cart.length) return (
    <div className="cx-empty">
      <span className="cx-empty-i" aria-hidden="true"><CartIco size={40} w={1.5} /></span>
      <h1 className="cx-h">Your cart is <em>empty</em></h1>
      <p>Cake bases, pastry bases, drum boards and paper containers with lids — add what your bakery needs.</p>
      <a className="btn btn-p" href="/products">Explore Products</a>
    </div>
  );

  const lines = quote?.lines || [];
  const busy = !quote || quote.busy;
  const blocked = busy || !!quote?.err || lines.some(l => l.error);
  const pieces = cart.reduce((s, c) => s + c.packs, 0);
  const anySample = cart.some(c => byId(c.id) && !isReal(byId(c.id)));
  const changed = cart.filter((c, i) => lines[i]?.unitPaise != null && !busy && seen[seenKey(c)] != null && seen[seenKey(c)] !== lines[i].unitPaise);
  const checkout = () => { try { sessionStorage.removeItem("sb-buynow"); sessionStorage.removeItem("sb-checkout"); } catch { /* private mode */ } go(user ? "/checkout/address" : "/login/checkout"); };

  const count = `${cart.length} item${cart.length === 1 ? "" : "s"}`;
  /* the final total is a whole rupee; before the delivery charge is known the plain sum is shown */
  const off = !busy && quote.deliveryIncluded ? quote.roundOff || 0 : 0;
  const total = busy ? "…" : rs(quote.subtotalPaise + Math.round(((quote.taxAdded || 0) + off) * 100));

  return (
    <>
      <header className="cx-top">
        <h1 className="cx-h"><span className="cx-big">Shopping Cart</span><span className="cx-small">My Cart</span> <span className="cx-cnt">({count}<span className="cx-big"> · {pcs(pieces)}</span>)</span></h1>
        <p className="cx-lead">Review your selected items and proceed to checkout.</p>
      </header>
      {changed.length > 0 && <div className="form-msg warn" role="status">The price of {changed.map(c => byId(c.id).name).join(", ")} has changed since you opened the cart. The new price is shown below.</div>}
      {quote?.err && <div className="form-msg err" role="alert">{quote.err}</div>}
      <div className="cx-grid">
        <div className="cx-main">
          <ul className="cx-list" aria-label="Products in your cart">
            {cart.map((c, i) => {
              const p = byId(c.id), l = lines[i], r = qtyRules(p, c.size, c.colour, c.custom), saved = wish.includes(c.id);
              /* "In Stock" only where the owner tracks the stock; otherwise the product is simply on sale */
              const out = r.stock != null && r.stock < c.packs;
              const last = r.steps ? r.steps.filter(x => x <= r.max).pop() : r.max;
              return (
                <li className={`cx-it${l?.error ? " bad" : ""}${l?.lineTotalPaise >= 1e6 ? " wide" : ""}`} key={key(c)}>
                  <a className="cx-im" href={`/products/${c.id}`} tabIndex={-1} aria-hidden="true">{c.customId ? <CustomThumb id={c.customId} alt="" /> : <img {...picOf(p, c.colour, c.size, "140px")} alt="" loading="lazy" />}</a>
                  <div className="cx-b">
                    <a className="cx-n" href={`/products/${c.id}`}>{p.name}</a>
                    <span className="cx-v">{hasSize(c.size) && <span><i>Size: </i>{c.size}</span>}<span><i>Colour: </i>{colourName(c.colour)}</span></span>{c.custom && (c.customId ? <span className="cx-v"><span className="cx-dsg"><i>Custom print: </i><CartDesign id={c.customId} /></span></span> : <span className="cx-v"><span className="cx-dsg">Custom print: please <a href={`/design/${c.id}`}>add your design again</a></span></span>)}
                    {l?.sku && <span className="cx-sku">Product code: {l.sku}</span>}
                    {!l?.error && <span className={`cx-st${out ? " no" : ""}`}>{out ? "Not enough stock" : <><Tick size={13} />{r.stock != null ? "In Stock" : "Available"}</>}</span>}
                    <span className="cx-u">{isReal(p) ? inclText(p, l?.freightPaise ? "incl" : null) && <small className="gst">{inclText(p, l?.freightPaise ? "incl" : null)}</small> : <span className="sample">SAMPLE</span>}</span>
                  </div>
                  <div className="cx-acts">
                    <button type="button" className={`cx-a${saved ? " on" : ""}`} aria-pressed={saved} aria-label={`Save ${p.name} to wishlist`} onClick={() => toggleWish(c.id)}><Heart on={saved} size={21} w={1.7} /></button>
                    <button type="button" className="cx-a del" aria-label={`Remove ${p.name}${spSize(c.size)} from cart`} onClick={() => remove(i)}><TrashIco size={21} /></button>
                  </div>
                  <div className="cx-row">
                    <div className="cx-q" role="group" aria-label={`Quantity for ${p.name}`}>
                      <button type="button" aria-label="Fewer pieces" disabled={c.packs <= r.min} onClick={() => step(i, -1)}>−</button>
                      <QtyInput value={c.packs} onCommit={v => setQty(i, v)} label={`${p.name} pieces`} />
                      <button type="button" aria-label="More pieces" disabled={r.steps ? c.packs >= (last ?? 0) : c.packs + r.inc > r.max} onClick={() => step(i, 1)}>+</button>
                    </div>
                    <span className="cx-rule">{r.steps ? `Packs: ${r.steps.map(n => n.toLocaleString("en-IN")).join(", ")}` : <>Min: {pcs(r.min)}{r.inc > 1 && <><i />Step: {r.inc}</>}</>}</span>
                  </div>
                  <b className="cx-t">{l?.error ? "—" : <>{rs(l?.lineTotalPaise)}{l && gstText(p) && <small className="inc"> {gstText(p)}</small>}</>}</b>
                  {l?.error && <p className="ci-err cx-err" role="alert">{l.error}</p>}
                </li>
              );
            })}
          </ul>
          <div className="cx-tools">
            <button type="button" onClick={allToWish}><Heart size={20} w={1.7} />Move all to Wishlist</button>
            <button type="button" onClick={clear}><TrashIco size={20} />Clear Cart</button>
            <span>Total Quantity: <b>{pcs(pieces)}</b></span>
          </div>
        </div>
        <aside className="cx-sum" aria-label="Order summary">
          <h2>Order Summary</h2>
          <dl className="sum-l">
            <div><dt>Items Subtotal <small>({pcs(pieces)})</small></dt><dd>{busy ? "…" : rs(quote.subtotalPaise)}</dd></div>
            <div><dt>Delivery</dt><dd className={quote?.deliveryIncluded ? "free" : "mut"}>{busy ? "…" : quote.deliveryIncluded ? "Free delivery" : quote.freight?.pending && LOC ? "Quoted by our team" : "Calculated after address selection"}</dd></div>
            <div><dt>Taxes (GST)</dt><dd className={quote?.taxAdded > 0 ? undefined : "mut"}>{busy ? "…" : quote.taxAdded > 0 ? inr2(quote.taxAdded) : quote.taxKnown === false && !lines.every(l => l.gstIncl) ? "Shown at checkout" : "Included in prices"}</dd></div>
            {off !== 0 && <div><dt>Round off</dt><dd>{inr2(off)}</dd></div>}
          </dl>
          <div className="sum-tot"><span>Order Total {!quote?.deliveryIncluded && <small>before delivery</small>}</span><b>{total}</b></div>
          <div className="sum-d cx-est"><Truck size={28} /><span><b>Estimated Delivery</b>{busy ? "…" : quote?.deliveryEstimate || (LOC ? "Confirmed after your order is processed" : "Enter your pincode to see the date")}</span>
            <button type="button" aria-label="About the delivery estimate" aria-expanded={info} aria-controls="cx-info" onClick={() => setInfo(x => !x)}><InfoIco size={20} /></button>
            <p id="cx-info" hidden={!info}>{quote?.deliveryIncluded ? "Delivery is free. The date is for an order placed today, to your pincode. Products printed with a logo take longer, and the whole order comes together." : "The delivery charge and date depend on your address. You will see them before you place the order."}</p></div>
          {anySample && <p className="sum-f"><span className="sample">SAMPLE</span> Prices marked SAMPLE are examples until PAPYRON confirms its price list.</p>}
          {lines.some(l => l.error) && <p className="ci-err" role="alert">Please fix the items marked in red first.</p>}
          {payOn === false && <p className="sum-f cx-nopay" role="note"><b>Online payment is not available yet.</b> You can keep your cart, but an order can't be paid here at the moment. Please <a href="/#bulk">send a bulk enquiry</a> or call us to order.</p>}
          <button className="btn btn-p cx-go" type="button" disabled={blocked} onClick={checkout}><LockIco size={22} />Proceed to Checkout<ArrowR size={20} /></button>
          <a className="btn cx-more" href="/products">Continue Shopping</a>
          <ul className="cx-trust"><li><ShieldTick size={30} />Secure Checkout</li><li><AwardIco size={30} />Quality Packaging</li><li><SupportIco size={30} />Support &amp; Assistance</li></ul>
        </aside>
      </div>
      <div className="cx-strip">
        <img src={src("auth/round-gold-flat")} alt="" loading="lazy" />
        <ul><li><Truck size={32} /><span>Pan India<br />Delivery</span></li><li><AwardIco size={32} /><span>Food-Grade<br />Paper &amp; Board</span></li>
          <li><Layers size={32} /><span>Wide Range<br />of Packaging</span></li><li><LeafLine size={32} /><span>Custom Logo<br />Printing Available</span></li></ul>
      </div>
      {/* phones and tablets: the checkout button stays in reach */}
      <div className="cx-bar"><button className="btn btn-p" type="button" disabled={blocked} onClick={checkout}><LockIco size={22} />Proceed to Checkout<ArrowR size={20} /></button></div>
    </>
  );
}

function QtyInput({ value, onCommit, label }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const done = () => { if (String(value) !== v) onCommit(v); };
  return <input value={v} aria-label={label} inputMode="numeric" onChange={e => setV(e.target.value.replace(/\D/g, ""))} onBlur={done} onKeyDown={e => { if (e.key === "Enter") done(); }} />;
}
