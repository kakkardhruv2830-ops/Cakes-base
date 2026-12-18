import { useEffect, useRef, useState } from "react";
import { byId, COLOURS, imgOf, rupees } from "../data.js";
import { createOrder, toApiItem } from "../api.js";
import { Honeypot } from "../components/Chrome.jsx";
import { AddressBook, addrLines, LoginGate } from "../components/Account.jsx";
import { cartKey, useStore } from "../store.jsx";

/* #/checkout in three steps:
   1 · log in with an email code in a popup (skipped when signed in); nothing else shows until then
   2 · choose a saved delivery address (add / edit / delete here too), optional billing address and note
   3 · "Continue to payment" saves the order and opens #/order/<ref>/<token> with the UPI QR.
   The order is confirmed, and its invoice emailed to the login email, once the payment is confirmed. */
export function Checkout({ on }) {
  const { cart, setCart, cartTotals: tot, pricing, setCartOpen, user, logout } = useStore();
  const [shipId, setShipId] = useState(null);
  const [billId, setBillId] = useState("");       /* "" = same as delivery */
  const [addrs, setAddrs] = useState([]);
  const [note, setNote] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const errRef = useRef(null);
  useEffect(() => { if (err) errRef.current?.focus(); }, [err]);
  /* another account (or a logout) must never see the last one's choices */
  useEffect(() => { setShipId(null); setBillId(""); setAddrs([]); setNote(""); setErr(null); }, [user?.email]);

  if (!on) return <section aria-label="Checkout" />;
  const step = !user ? 1 : 2;

  const place = async () => {
    if (busy) return;
    if (!shipId) { setErr({ m: "Please choose a delivery address." }); return; }
    setBusy(true); setErr(null);
    try {
      const o = await createOrder({ addressId: shipId, billingAddressId: billId || undefined, note, website: hp, items: cart.map(toApiItem) });
      setCart([]); setNote("");
      location.hash = `#/order/${o.ref}/${o.token}`;
    } catch (x) {
      if (x.status === 401) { logout(); setErr({ m: "Please log in again." }); }
      else setErr({ m: x.message || "Something went wrong. Please try again.", quote: x.status === 0 || x.status >= 500 || x.status === 429 });
    } finally { setBusy(false); }
  };

  const ship = addrs.find(a => a.id === shipId);
  return (
    <section className="on" id="v-checkout" aria-label="Checkout"><div className="page wrap">
      <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>Checkout</span></nav>
      <h1 className="pt">Checkout</h1>
      {!cart.length ? <div className="co-empty"><p>Your cart is empty.</p><a className="btn btn-p" href="#/products">Browse products</a></div> :
      user === undefined ? <p className="hint">Checking your login…</p> :
      !user ? <LoginGate text="Please log in to continue to delivery and payment." /> :
      <>
      <ol className="co-steps" aria-label="Checkout steps">
        {["Log in", "Address", "Pay"].map((l, i) => <li key={l} className={i + 1 < step ? "done" : i + 1 === step ? "on" : ""} aria-current={i + 1 === step ? "step" : undefined}><span>{i + 1}</span>{l}</li>)}
      </ol>
      <div className="co-grid">
        <aside className="co-sum" aria-labelledby="coSH">
          <h2 id="coSH" className="h3">Your order</h2>
          <ul>{cart.map((c, i) => { const p = byId(c.id), l = tot.items[i]; return (
            <li key={cartKey(c)}><img src={imgOf(p, c.colour)} alt="" />
              <span><b>{p.name}</b><small>{c.size} · {COLOURS[c.colour].n}{c.custom ? " · with logo" : ""}<br />{c.packs.toLocaleString("en-IN")} × {rupees(l.unit)}</small></span>
              <b>{rupees(l.line)}</b></li>); })}</ul>
          <div className="co-t"><span>Subtotal</span><span>{rupees(tot.subtotal)}</span></div>
          <div className="co-t"><span>GST{tot.gstRate ? ` ${tot.gstRate}%` : ""}</span><span>{tot.gstRate ? rupees(tot.gst) : "Included / not set"}</span></div>
          {tot.roundOff !== 0 && <div className="co-t"><span>Round off</span><span>{tot.roundOff < 0 ? "−" : ""}{rupees(Math.abs(tot.roundOff))}</span></div>}
          <div className="co-t co-tt"><span>Total {pricing.sample !== false && <span className="sample">SAMPLE</span>}</span><b>{rupees(tot.total)}</b></div>
          <p className="hint">Delivery charges, if any, are confirmed by us before dispatch. <button type="button" className="linkish" onClick={() => setCartOpen(true)}>Edit cart</button></p>
        </aside>

        <div className="co-main">
          <>
            <div className="co-box co-who">
              <span>Logged in as <b>{user.email}</b> — your invoice is emailed here.</span>
              <button type="button" className="linkish" onClick={logout}>Not you? Log out</button>
            </div>
            <div className="co-box">
              <h2 className="h3">Delivery address</h2>
              <AddressBook selectable selected={shipId} onSelect={setShipId} onChange={setAddrs} />
            </div>
            {addrs.length > 0 && <div className="co-box q co-pay">
              {addrs.length > 1 && <>
                <label htmlFor="coBill">Billing address <small>(for the invoice)</small></label>
                <select id="coBill" value={billId} onChange={e => setBillId(e.target.value ? +e.target.value : "")}>
                  <option value="">Same as delivery address</option>
                  {addrs.filter(a => a.id !== shipId).map(a => <option key={a.id} value={a.id}>{[a.label, a.company || a.name, a.city].filter(Boolean).join(" · ")}</option>)}
                </select></>}
              <label htmlFor="coNote">Note <small>(optional)</small></label>
              <textarea id="coNote" rows={3} placeholder="Delivery timing, print colour, anything we should know" value={note} onChange={e => setNote(e.target.value)} />
              <Honeypot value={hp} onChange={setHp} />
              {ship && <p className="hint co-to">Delivering to {ship.name}, {addrLines(ship).join(", ")}</p>}
              {err && <div className="adm-err" role="alert" tabIndex={-1} ref={errRef}>{err.m}{err.quote && <> <a href="#/contact">Send a quote request</a></>}</div>}
              <button className="btn btn-p" type="button" onClick={place} disabled={busy || !pricing.orders || !shipId}>
                {busy ? "Saving your order…" : `Continue to payment · ${rupees(tot.total)}`}</button>
              <p className="hint">{!pricing.orders ? <>Online orders are not available right now. <a href="#/contact">Send a quote request</a> instead.</>
                : pricing.upi ? <>Next: a UPI QR with the exact amount — pay with any UPI app. Your order is confirmed and the invoice emailed once the payment reaches us.</>
                : <>Next: we call to confirm the details and how to pay. The invoice is emailed once the payment reaches us.</>}</p>
            </div>}
          </>
        </div>
      </div>
      </>}
    </div></section>
  );
}
