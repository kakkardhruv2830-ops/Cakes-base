import { useEffect, useRef, useState } from "react";
import { api, newKey } from "../api.js";
import { byId, COLOURS, imgOf, inr, inr2, isReal } from "../data.js";
import { useCartQuote } from "../components/Chrome.jsx";
import { useStore } from "../store.jsx";
import { Field, Msg } from "./Auth.jsx";

/* order just placed in this visit: its page shows a "thank you" banner (kept in memory, so a remount keeps it and a reload drops it) */
export const placedNow = { number: null };

/* Checkout. Needs a signed-in customer (guests are sent to log in and come straight back with
   the cart intact). Prices, quantities and stock are checked again on the server when the
   order is placed; one idempotency key per attempt means a double tap can't create two orders. */
export const EMPTY_ADDR = { label: "", name: "", phone: "", line1: "", line2: "", city: "", state: "", pincode: "", gstin: "" };
export const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
export function checkAddr(a) {
  const e = {};
  if (!a.name.trim()) e.name = "Please enter the name.";
  if (!/^[+0-9 ()-]{8,20}$/.test(a.phone.trim())) e.phone = "Please enter a valid phone number.";
  if (a.line1.trim().length < 3) e.line1 = "Please enter the address.";
  if (a.city.trim().length < 2) e.city = "Please enter the city.";
  if (!a.state) e.state = "Please choose the state.";
  if (!/^[1-9][0-9]{5}$/.test(a.pincode.trim())) e.pincode = "Please enter a valid 6-digit PIN code.";
  if (a.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(a.gstin.trim().toUpperCase())) e.gstin = "That GSTIN doesn't look right.";
  return e;
}
/* address form fields (used by checkout and the account's address book) */
export function AddressFields({ a, set, err = {}, idp, gst = true }) {
  const b = k => ({ value: a[k] ?? "", onChange: e => set({ ...a, [k]: e.target.value }) });
  return (
    <div className="addr-f">
      <Field id={`${idp}-n`} label="Full name" autoComplete="name" error={err.name} {...b("name")} />
      <Field id={`${idp}-p`} label="Phone" type="tel" inputMode="tel" autoComplete="tel" error={err.phone} {...b("phone")} />
      <div className="full"><Field id={`${idp}-l1`} label="Address (building, street)" autoComplete="address-line1" error={err.line1} {...b("line1")} /></div>
      <div className="full"><Field id={`${idp}-l2`} label="Area, landmark (optional)" autoComplete="address-line2" error={err.line2} {...b("line2")} /></div>
      <Field id={`${idp}-c`} label="City" autoComplete="address-level2" error={err.city} {...b("city")} />
      <div className={`fld${err.state ? " bad" : ""}`}><label htmlFor={`${idp}-s`}>State</label>
        <div className="fld-in"><select id={`${idp}-s`} autoComplete="address-level1" aria-invalid={!!err.state || undefined} {...b("state")}><option value="">Choose…</option>{STATES.map(s => <option key={s}>{s}</option>)}</select></div>
        {err.state && <p className="fld-e" role="alert">{err.state}</p>}</div>
      <Field id={`${idp}-z`} label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} error={err.pincode} {...b("pincode")} />
      {gst && <Field id={`${idp}-g`} label="GSTIN (optional, for a GST invoice)" error={err.gstin} {...b("gstin")} onChange={e => set({ ...a, gstin: e.target.value.toUpperCase() })} />}
    </div>
  );
}
const addrLine = a => [a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(", ");
const strip = ({ id, isDefault, ...a }) => a;   // eslint-disable-line no-unused-vars

export function CheckoutView({ on, n }) {
  const { user, authReady } = useStore();
  useEffect(() => { if (on && authReady && !user) location.replace("#/login/checkout"); }, [on, authReady, user]);
  return (
    <section className={on ? "on" : undefined} id="v-checkout" aria-label="Checkout"><div className="page wrap">
      {on && user && <Checkout key={n} />}
      {on && !authReady && <p className="empty">Loading…</p>}
    </div></section>
  );
}

function Checkout() {
  const { cart, setCart, user, setUser, toast, confirm } = useStore();
  const quote = useCartQuote(cart, true);
  const [opts, setOpts] = useState(null);
  const [addrs, setAddrs] = useState(null);
  const [pick, setPick] = useState("new");
  const [ship, setShip] = useState(EMPTY_ADDR);
  const [save, setSave] = useState(true);
  const [billSame, setBillSame] = useState(true);
  const [bill, setBill] = useState(EMPTY_ADDR);
  const [gstin, setGstin] = useState("");
  const [method, setMethod] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const formRef = useRef(null);

  useEffect(() => {
    api("checkout/options").then(o => { setOpts(o); if (o.methods.length === 1) setMethod(o.methods[0].id); }).catch(e => setMsg({ kind: "err", text: e.message }));
    api("account/addresses").then(r => { setAddrs(r.addresses); const d = r.addresses.find(a => a.isDefault) || r.addresses[0]; if (d) { setPick(String(d.id)); setGstin(d.gstin || ""); } })
      .catch(() => setAddrs([]));
    setShip(s => ({ ...s, name: user.name || "", phone: user.phone || "" }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const resend = async () => {
    try { const r = await api("auth/resend-verification", { method: "POST" }); toast(r.emailStatus === "SENT" ? `Check ${user.email} for the link.` : "Email sending isn't set up on this website yet. Please call us to confirm your account.", r.emailStatus === "SENT" ? "Confirmation email sent" : "Email not sent", r.emailStatus === "SENT" ? undefined : "err"); }
    catch (e) { toast(e.message, "Couldn't send", "err"); }
  };

  if (!cart.length) return (
    <div className="co-empty"><h1 className="pt">Checkout</h1><p className="empty">Your cart is empty.</p><a className="btn btn-p" href="#/products">See all products</a></div>
  );
  const needVerify = opts?.requireVerifiedEmail && !user.emailVerified;
  const bad = quote?.lines?.some(l => l.error);
  const sample = cart.some(c => byId(c.id) && !isReal(byId(c.id)));

  const place = async e => {
    e.preventDefault(); if (busy) return;
    const shipping = pick === "new" ? ship : strip(addrs.find(a => String(a.id) === pick) || {});
    const er = {};
    if (pick === "new") Object.assign(er, Object.fromEntries(Object.entries(checkAddr(ship)).map(([k, v]) => ["s_" + k, v])));
    if (!billSame) Object.assign(er, Object.fromEntries(Object.entries(checkAddr(bill)).map(([k, v]) => ["b_" + k, v])));
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim())) er.gstin = "That GSTIN doesn't look right.";
    if (!method) er.method = "Please choose how you'll pay.";
    setErr(er);
    if (Object.keys(er).length) { setMsg({ kind: "err", text: "Please check the highlighted fields." }); setTimeout(() => formRef.current?.querySelector("[aria-invalid=true], .pay-bad input")?.focus(), 0); return; }
    if (bad) { setMsg({ kind: "err", text: "Some items in your cart need attention first." }); return; }
    const ok = await confirm({ title: "Place this order?", ok: "Place order",
      body: <><p>{cart.length} item{cart.length === 1 ? "" : "s"} · <b>{inr(quote.subtotalPaise / 100)}</b>{sample ? " (includes SAMPLE prices)" : ""}</p><p>Payment: {opts.methods.find(m => m.id === method)?.label}. Delivery cost is confirmed with you before dispatch.</p></> });
    if (!ok) return;
    setBusy(true); setMsg(null);
    try {
      if (pick === "new" && save) {
        try { await api("account/addresses", { method: "POST", body: { ...ship, isDefault: !addrs?.length } }); } catch { /* the order still goes through */ }
      }
      const r = await api("orders", { method: "POST", body: { items: cart.map(c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom })),
        shipping: { ...shipping, gstin: gstin || shipping.gstin || "" }, billing: billSame ? undefined : bill, gstin: gstin || undefined, note: note || undefined, paymentMethod: method, idempotencyKey: key.current } });
      if (method === "RAZORPAY") await payOnline(r.number);
      setCart([]);
      placedNow.number = r.number;
      toast(r.emailStatus && r.emailStatus !== "SENT" ? "Your order is saved. The confirmation email couldn't be sent (email isn't set up yet)." : `Order ${r.number}`, "Order placed");
      location.hash = `#/account/orders/${encodeURIComponent(r.number)}`;
    } catch (e2) {
      if (e2.data?.needVerify) setUser({ ...user, emailVerified: false });
      setMsg({ kind: "err", text: e2.message });
      formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    } finally { setBusy(false); }
  };

  return (
    <form className="co" ref={formRef} noValidate onSubmit={place}>
      <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>Checkout</span></nav>
      <h1 className="pt">Checkout</h1>
      <Msg m={msg} />
      <div className="co-grid">
        <div className="co-main">
          <fieldset className="co-box"><legend>1 · Your details</legend>
            <p className="co-who"><b>{user.name}</b> · {user.email}</p>
            {needVerify && <div className="form-msg err"><p>Please confirm your email address ({user.email}) before placing an order, using the link in our confirmation email.</p>
              <button className="btn btn-o btn-sm" type="button" onClick={resend}>Send the link again</button></div>}
          </fieldset>
          <fieldset className="co-box"><legend>2 · Delivery address</legend>
            {addrs == null ? <p>Loading…</p> : <>
              {addrs.length > 0 && <div className="co-addrs" role="radiogroup" aria-label="Saved addresses">
                {addrs.map(a => <label key={a.id} className={`co-addr${pick === String(a.id) ? " on" : ""}`}><input type="radio" name="addr" value={a.id} checked={pick === String(a.id)} onChange={() => { setPick(String(a.id)); setGstin(a.gstin || ""); }} />
                  <span><b>{a.name}{a.label ? ` · ${a.label}` : ""}</b>{addrLine(a)}<small>{a.phone}</small></span></label>)}
                <label className={`co-addr${pick === "new" ? " on" : ""}`}><input type="radio" name="addr" value="new" checked={pick === "new"} onChange={() => setPick("new")} /><span><b>Use a new address</b></span></label>
              </div>}
              {pick === "new" && <>
                <AddressFields a={ship} set={setShip} idp="sa" gst={false} err={Object.fromEntries(Object.entries(err).filter(([k]) => k.startsWith("s_")).map(([k, v]) => [k.slice(2), v]))} />
                <label className="chk"><input type="checkbox" checked={save} onChange={e => setSave(e.target.checked)} /> Save this address to my account</label>
              </>}
            </>}
          </fieldset>
          <fieldset className="co-box"><legend>3 · Billing &amp; GST</legend>
            <label className="chk"><input type="checkbox" checked={billSame} onChange={e => setBillSame(e.target.checked)} /> Billing address is the same as delivery</label>
            {!billSame && <AddressFields a={bill} set={setBill} idp="ba" gst={false} err={Object.fromEntries(Object.entries(err).filter(([k]) => k.startsWith("b_")).map(([k, v]) => [k.slice(2), v]))} />}
            <Field id="co-g" label="GSTIN (optional, for a GST invoice)" value={gstin} error={err.gstin} onChange={e => setGstin(e.target.value.toUpperCase())} maxLength={15} />
          </fieldset>
          <fieldset className={`co-box${err.method ? " pay-bad" : ""}`}><legend>4 · Payment</legend>
            {!opts ? <p>Loading…</p> : opts.methods.length === 0 ? <div className="form-msg err">Online ordering is not open yet — no payment method is switched on. Please <a href="#/contact">send us a quote request</a> instead.</div> :
              <div className="co-pay" role="radiogroup" aria-label="Payment method" aria-invalid={!!err.method || undefined}>
                {opts.methods.map(m => <label key={m.id} className={`co-addr${method === m.id ? " on" : ""}`}><input type="radio" name="pay" value={m.id} checked={method === m.id} onChange={() => { setMethod(m.id); setErr(x => ({ ...x, method: null })); }} />
                  <span><b>{m.label}</b>{m.id === "COD" && <small>Pay when the order is delivered. We confirm the order and delivery cost with you first.</small>}
                    {m.id === "BANK_TRANSFER" && <small style={{ whiteSpace: "pre-line" }}>{m.details}</small>}
                    {m.id === "RAZORPAY" && <small>UPI, cards and net banking via Razorpay.</small>}</span></label>)}
              </div>}
            {err.method && <p className="fld-e" role="alert">{err.method}</p>}
            {opts?.shippingNote && <p className="co-note">{opts.shippingNote}</p>}
          </fieldset>
          <fieldset className="co-box"><legend>5 · Note (optional)</legend>
            <label className="sr" htmlFor="co-n">Note for us</label>
            <textarea id="co-n" className="co-ta" maxLength={500} placeholder="Delivery instructions, logo details…" value={note} onChange={e => setNote(e.target.value)} />
          </fieldset>
        </div>
        <aside className="co-sum" aria-label="Order summary">
          <h2>Order summary</h2>
          <ul>{cart.map((c, i) => { const p = byId(c.id), l = quote?.lines?.[i]; return (
            <li key={i}><img src={imgOf(p, c.colour)} alt="" /><span><b>{p.name}</b><small>{c.size} · {COLOURS[c.colour]?.n || c.colour}{c.custom ? " · with logo" : ""}</small>
              <small>{c.packs.toLocaleString("en-IN")} pcs × {l?.unitPaise != null ? (isReal(p) ? inr2(l.unitPaise / 100) : inr(l.unitPaise / 100)) : "…"}{!isReal(p) && <> <span className="sample">SAMPLE</span></>}</small>
              {l?.error && <small className="ci-err" role="alert">{l.error}</small>}</span>
              <b>{l?.lineTotalPaise != null ? inr(l.lineTotalPaise / 100) : "…"}</b></li>); })}</ul>
          <div className="co-tot"><span>Subtotal</span><b>{quote && !quote.busy ? inr(quote.subtotalPaise / 100) : "…"}</b></div>
          <div className="co-tot"><span>Delivery</span><span>Confirmed before dispatch</span></div>
          <div className="co-tot big"><span>Total</span><b>{quote && !quote.busy ? inr(quote.subtotalPaise / 100) : "…"}</b></div>
          <p className="co-fine">{sample ? "Items marked SAMPLE carry sample prices; we confirm the final price with you before dispatch. " : ""}Cake base prices include GST.</p>
          {bad && <p className="ci-err" role="alert">Some items need attention — change them in the cart.</p>}
          <button className="btn btn-p" type="submit" disabled={busy || !quote || quote.busy || bad || needVerify || !opts?.methods.length}>{busy ? "Placing order…" : "Place order"}</button>
          <a className="btn btn-t" href="#/" onClick={e => { e.preventDefault(); history.back(); }}>Back to shopping</a>
        </aside>
      </div>
    </form>
  );
}

/* Razorpay Checkout (only offered when the server has merchant keys) */
async function payOnline(number) {
  const o = await api("payments/razorpay/order", { method: "POST", body: { number } });
  await new Promise((ok, bad) => {
    if (window.Razorpay) return ok();
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = ok; s.onerror = () => bad(new Error("The payment window couldn't load."));
    document.head.appendChild(s);
  });
  return new Promise((ok, bad) => {
    const rz = new window.Razorpay({ key: o.key, order_id: o.razorpayOrderId, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: { email: o.email },
      theme: { color: "#4c7974" },
      handler: r => api("payments/razorpay/verify", { method: "POST", body: r }).then(ok, bad),
      modal: { ondismiss: () => bad(new Error(`Order ${number} is saved but not paid yet. You can pay from your account.`)) } });
    rz.open();
  });
}
