import { sizeDot, spSize } from "../size.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiUrl } from "../api.js";
import { Logo } from "../logo.jsx";
import { count, itemOf, trackPurchase } from "../analytics.js";
import { byId, COLOURS, inr2, LOC } from "../data.js";
import { REDUCE_UI, useStore } from "../store.jsx";
import { go, goUp, swap, upLink } from "../nav.js";
import { designText, linePic, previewUrl } from "../components/CustomLine.jsx";
import { AddressCard, AddressForm, addrText, placeOf, useAddressActions } from "../components/Address.jsx";
import { ArrowR, CalIco, ChevLeft, CopyIco, DownloadIco, MailIco, PackageIco, PackageTick, PinIco, Plus, QrIco, ShieldIco, Tick, XCircle } from "../icons.jsx";
import { pcs } from "./Cart.jsx";

/* Three-stage checkout: /checkout/address → /checkout/payment → /checkout/confirmation/:orderId.
   The server holds the checkout (what is bought, the amounts it calculated) and only it can turn a
   verified payment into an order. This page never marks anything paid: it asks and waits. */
const CK = "sb-checkout", BUY = "sb-buynow";
const ss = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* private */ } }, del: k => { try { sessionStorage.removeItem(k); } catch { /* private */ } } };
/* back from the payment page: the address carries the checkout (?ck=…), in case it opened in another tab */
{
  const q = new URLSearchParams(location.search), ck = q.get("ck");
  if (ck && /^[\w-]{6,60}$/.test(ck)) { ss.set(CK, ck); q.delete("ck"); history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : "") + location.hash); }
}
/* Cashfree.js draws the UPI QR on our payment page and can open Cashfree's own page; loaded only on the payment step */
let cfLoad = null;
const loadCashfree = () => (cfLoad ||= new Promise((ok, no) => {
  if (window.Cashfree) return ok(window.Cashfree);
  const s = document.createElement("script");
  s.src = "https://sdk.cashfree.com/js/v3/cashfree.js"; s.async = true;
  s.onload = () => (window.Cashfree ? ok(window.Cashfree) : no(new Error("missing")));
  s.onerror = () => { s.remove(); no(new Error("blocked")); };
  document.head.append(s);
}).catch(e => { cfLoad = null; throw e; }));
const money = n => (n == null ? "…" : inr2(n));

export function CheckoutView({ on, stage, id, n }) {
  const { user, authReady } = useStore();
  const st = ["address", "payment", "confirmation"].includes(stage) ? stage : "address";
  useEffect(() => {
    if (!on) return;
    if (!stage) { swap("/checkout/address"); return; }
    if (authReady && !user) swap("/login/checkout");
  }, [on, stage, authReady, user]);
  return (
    <section className={on ? "on" : undefined} id="v-checkout" aria-label="Checkout"><div className="page wrap ck">
      {on && !authReady && <p className="ck-load">Loading…</p>}
      {on && user && st === "address" && <AddressStage key={n} />}
      {on && user && st === "payment" && <PaymentStage key={n} />}
      {on && user && st === "confirmation" && <Confirmation key={`${id}-${n}`} number={id} />}
    </div></section>
  );
}

/* ---------- progress: Address → Payment → Order Confirmed ---------- */
export function Steps({ at }) {
  const s = [["Address", PinIco], ["Payment", QrIco], ["Order Confirmed", PackageIco]];
  return (
    <ol className="steps" aria-label="Checkout progress">
      {s.map(([l, Ico], i) => (
        <li key={l} className={i < at ? "done" : i === at ? "cur" : undefined} aria-current={i === at || (at === 3 && i === 2) ? "step" : undefined}>
          <span className="st-i" aria-hidden="true">{i < at ? <Tick /> : <Ico size={18} />}</span>
          <span className="st-l">{l}<span className="sr">{i < at ? " (done)" : i === at ? " (current step)" : ""}</span></span>
        </li>
      ))}
    </ol>
  );
}
function Head({ at, back, onBack }) {
  return (
    <div className="ck-top">
      <a className="ck-back" href={back} onClick={onBack}><ChevLeft size={20} /><span className="ck-h">Checkout</span></a>
      <Steps at={at} />
    </div>
  );
}

/* ---------- order summary column ---------- */
function Summary({ cv, locked, title = "Order Summary", children }) {
  const L = locked || {};
  const sub = L.subtotal ?? cv.subtotal, fr = locked ? L.freight : cv.freight?.ok && !cv.freight.pending ? cv.freight.amount : null;
  const taxAdded = L.taxAdded ?? cv.taxAdded, total = locked ? L.total : cv.total, off = locked ? L.roundOff : fr == null ? 0 : cv.roundOff;
  return (
    <aside className="ck-sum" aria-label="Order summary">
      <h2>{title} <small>({cv.lines.length} item{cv.lines.length === 1 ? "" : "s"})</small></h2>
      <ul className="ck-items">{cv.lines.map((l, i) => (
        <li key={i}><img {...(l.customId ? { src: previewUrl(l.customId) } : linePic(l.id, l.colour, l.size, "64px"))} alt="" loading="lazy" />
          <span><b>{l.name}</b><small>{sizeDot(l.size)}{l.colourName || l.colour}{l.custom ? " · custom printed" : ""}</small>
            <small>{pcs(l.qty)}{l.sample && <> <span className="sample">SAMPLE</span></>}</small>
            {l.error && <small className="ci-err" role="alert">{l.error}</small>}</span>
          <b>{money(l.total)}</b></li>))}</ul>
      <dl className="sum-l">
        <div><dt>Items ({pcs(cv.pieces)})</dt><dd>{money(sub)}</dd></div>
        <div><dt>Delivery{cv.freight?.zone && !cv.freight.included && <small className="sum-z"> · {cv.freight.zone}</small>}</dt><dd className={cv.freight?.included ? "free" : fr == null ? "mut" : undefined}>{cv.freight?.included ? "Free delivery" : fr == null ? (cv.freight?.pending ? "Quoted by our team" : cv.freight?.error ? "Not available" : "Calculated after address selection") : fr === 0 ? (cv.freight?.pending ? "To be confirmed" : "Free") : money(fr)}</dd></div>
        {taxAdded > 0 && <div><dt>GST</dt><dd>{money(taxAdded)}</dd></div>}
        {cv.taxIncluded && !(taxAdded > 0) && <div><dt>GST</dt><dd className="mut">Included in prices</dd></div>}
        {!!off && <div><dt>Round off</dt><dd>{money(off)}</dd></div>}
      </dl>
      <div className="sum-tot"><span>Order Total</span><b>{fr == null && !locked ? money(sub + (taxAdded || 0)) : money(total)}</b></div>
      {((fr == null && !locked) || (locked && cv.freight?.pending)) && <p className="sum-f">Total before delivery charges.</p>}
      <p className="sum-d"><CalIco size={20} /><span><small>Estimated Delivery</small><b>{cv.delivery || "Shown when you choose the address"}</b></span></p>
      {cv.anySample && <p className="sum-f"><span className="sample">SAMPLE</span> Some prices are sample prices; PAPYRON confirms the final price before dispatch.</p>}
      {children}
    </aside>
  );
}

/* start or resume the checkout kept for this tab */
async function openCheckout(cart) {
  const id = ss.get(CK);
  if (id) {
    try { const r = await api(`checkout/${encodeURIComponent(id)}`); if (["ADDRESS", "PAYMENT"].includes(r.checkout.stage)) return r.checkout; } catch { /* start a new one */ }
  }
  const buy = ss.get(BUY);
  const items = buy ? [JSON.parse(buy)] : cart.map(c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom, ...(c.customId ? { customId: c.customId } : {}) }));
  const r = await api("checkout", { method: "POST", body: { source: buy ? "BUY_NOW" : "CART", items } });
  ss.set(CK, r.checkout.id);
  return r.checkout;
}

/* ---------- stage 1: delivery address ---------- */
let begun = "";
function AddressStage() {
  const { cart, addrs, loadAddrs, deliverTo, setDeliverId, toast } = useStore();
  const [cv, setCv] = useState(null), [err, setErr] = useState(null), [lines, setLines] = useState(null);
  const [pick, setPick] = useState(null), [bill, setBill] = useState(null), [same, setSame] = useState(true), [gstin, setGstin] = useState("");
  const [form, setForm] = useState(null);           /* null | "new" | address being edited */
  const [busy, setBusy] = useState(false);
  const [moved, setMoved] = useState(null), shown = useRef(null);   /* the total changed with the address: { was, now } */
  const { remove } = useAddressActions();
  const formRef = useRef(null);

  useEffect(() => {
    if (!ss.get(BUY) && !cart.length && !ss.get(CK)) { setErr({ empty: true }); return; }
    const buy = ss.get(BUY), goods = buy ? [buy] : cart, key = JSON.stringify(goods);   /* counted once for the same goods */
    if (goods.length && begun !== key) { begun = key; count("begin_checkout", { items: goods.filter(l => byId(l.id)).map(l => itemOf(byId(l.id), { size: l.size, colour: COLOURS[l.colour]?.n || l.colour, qty: l.qty ?? l.packs })) }); }
    openCheckout(cart).then(c => {
      if (c.stage === "PAYMENT") return api(`checkout/${c.id}/back`, { method: "POST" }).then(r => setCv(r.checkout));
      setCv(c);
    }).catch(e => { if (e.data?.lines) setLines(e.data.lines); setErr({ text: e.message }); });
    loadAddrs();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* default choice: the checkout's address, then the header's delivery address, then the default */
  useEffect(() => {
    if (!addrs?.length) { setPick(null); return; }
    setPick(p => (addrs.some(a => a.id === p) ? p : (addrs.find(a => a.id === cv?.addressId) || deliverTo || addrs[0]).id));
  }, [addrs, cv?.addressId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const a = addrs?.find(x => x.id === pick); if (a && !gstin) setGstin(a.gstin || ""); }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  /* the order summary follows the chosen address (its delivery zone sets the delivered price); with no address yet it uses the
     zone of the pincode given at the start of the site. Prices only: nothing is saved until "Continue to Payment". */
  const cvId = cv?.id, cvStage = cv?.stage;
  useEffect(() => {
    if (!cvId || cvStage !== "ADDRESS" || addrs == null) return;
    const q = pick ? `addressId=${pick}` : LOC?.zone ? `zone=${encodeURIComponent(LOC.zone)}` : "";
    if (!q) return;
    let off = false;
    const known = c => (c.freight?.ok && !c.freight.pending ? c.total : null);
    (async () => {
      const r = await api(`checkout/${encodeURIComponent(cvId)}?${q}`);
      if (off || r.checkout.stage !== "ADDRESS") return;
      /* the price seen until now: the last address chosen here, or first the prices for the pincode given on the website */
      if (pick && shown.current == null && LOC?.zone) shown.current = await api("cart/quote", { method: "POST", body: { zone: LOC.zone, items: r.checkout.lines.map(l => ({ id: l.id, size: l.size, colour: l.colour, qty: l.qty, custom: !!l.custom, ...(l.customId ? { customId: l.customId } : {}) })) } })
        .then(x => (x.freight.ok && !x.freight.pending ? x.total : null)).catch(() => null);
      if (off) return;
      const now = known(r.checkout), was = shown.current;
      if (now != null) { setMoved(was != null && was !== now ? { was, now } : null); shown.current = now; }
      setCv(r.checkout);
    })().catch(() => {});
    return () => { off = true; };
  }, [pick, cvId, cvStage, addrs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (form) setTimeout(() => formRef.current?.scrollIntoView({ block: "start", behavior: REDUCE_UI() ? "auto" : "smooth" }), 30); }, [form]);

  if (err?.empty) return <><Head at={0} back="/cart" /><div className="ck-empty"><p>Your cart is empty.</p><a className="btn btn-p" href="/products">Explore Products</a></div></>;
  if (err && !cv) return (
    <><Head at={0} back="/cart" />
      <div className="form-msg err" role="alert">{err.text}</div>
      {lines && <ul className="ck-bad">{lines.filter(l => l.error).map((l, i) => <li key={i}><b>{l.name || l.id}{spSize(l.size)}</b> — {l.error}</li>)}</ul>}
      <a className="btn btn-p" href="/cart">Back to cart</a></>
  );
  if (!cv) return <><Head at={0} back="/cart" /><div className="ck-skel" aria-busy="true"><i /><i /><i /></div></>;

  const next = async () => {
    if (busy) return;
    if (!pick) { toast("Please add or choose a delivery address.", "Address needed", "err"); return; }
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) { toast("That GSTIN doesn't look right.", "Check GSTIN", "err"); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api(`checkout/${cv.id}/address`, { method: "POST", body: { addressId: pick, billingAddressId: same ? null : bill, gstin: gstin || undefined } });
      setDeliverId(pick); setCv(r.checkout);
      go("/checkout/payment");
    } catch (e) {
      if (e.data?.lines) setLines(e.data.lines);
      if (e.data?.expired) ss.del(CK);
      setErr({ text: e.message });
    } finally { setBusy(false); }
  };
  const source = cv.source === "BUY_NOW";
  return (
    <>
      <Head at={0} back={source ? "/" : "/cart"} onBack={e => { if (history.length > 1) { e.preventDefault(); history.back(); } }} />
      <div className="ck-grid">
        <div className="ck-main">
          <h1 className="ck-t"><span>1.</span> Delivery Address</h1>
          {source && <p className="ck-note">Buying one product now — the items in your cart stay saved.</p>}
          {err && <div className="form-msg err" role="alert">{err.text}{lines && <ul>{lines.filter(l => l.error).map((l, i) => <li key={i}>{l.name || l.id}{spSize(l.size)}: {l.error}</li>)}</ul>}</div>}
          {addrs == null ? <div className="ck-skel" aria-busy="true"><i /><i /></div> : (
            <div className="ck-addrs" role="radiogroup" aria-label="Delivery address">
              {addrs.map(a => <AddressCard key={a.id} a={a} name="ck-ship" selected={pick === a.id} onSelect={x => setPick(x.id)} onEdit={x => setForm(x)}
                onRemove={async x => { if (await remove(x) && pick === x.id) setPick(null); }} />)}
              {!addrs.length && !form && <p className="ck-note">Add the address we should deliver to.</p>}
            </div>
          )}
          {form ? (
            <div className="ck-form" ref={formRef}><h2>{form === "new" ? "Add a new address" : `Edit ${placeOf(form)}`}</h2>
              <AddressForm init={form === "new" ? { isDefault: !addrs?.length } : form} idp="ck" onCancel={() => setForm(null)}
                onSaved={async a => { await loadAddrs(); setPick(a.id); setForm(null); }} /></div>
          ) : <button className="ac-add" type="button" onClick={() => setForm("new")}><Plus />Add New Address</button>}

          {addrs?.length > 0 && <details className="ck-bill">
            <summary>Billing details &amp; GSTIN <small>(optional, for business invoices)</small></summary>
            <label className="chk"><input type="checkbox" checked={same} onChange={e => { setSame(e.target.checked); if (!e.target.checked && !bill) setBill(pick); }} /> Billing address is the same as delivery</label>
            {!same && <div className="ck-addrs" role="radiogroup" aria-label="Billing address">{addrs.map(a => <AddressCard key={a.id} a={a} compact name="ck-bill" selected={bill === a.id} onSelect={x => setBill(x.id)} />)}</div>}
            <div className="fld"><label htmlFor="ck-gst">GSTIN for the invoice</label><div className="fld-in"><input id="ck-gst" maxLength={15} value={gstin} onChange={e => setGstin(e.target.value.toUpperCase().trim())} placeholder="e.g. 06ABCDE1234F1Z5" /></div></div>
          </details>}
          <p className="ck-moved" role="status">{moved && !form && <>Your order total is now <b>{money(moved.now)}</b> (it was {money(moved.was)}). Our prices include delivery, so they depend on the delivery address.</>}</p>
          <div className={`ck-cta${form ? " off" : ""}`}>
            <button className="btn btn-p ck-go" type="button" disabled={busy || !pick || !!form} onClick={next}>{busy ? "Checking prices & delivery…" : <>Continue to Payment <ArrowR size={20} /></>}</button>
            <p className="ck-fine"><ShieldIco size={16} />Prices, stock and delivery are checked again on our server before you pay.</p>
          </div>
        </div>
        <Summary cv={cv} />
      </div>
    </>
  );
}

/* ---------- stage 2: payment (QR) ---------- */
const PAY_TXT = {
  PENDING: ["Waiting for payment…", "This page will update automatically once your payment is confirmed."],
  FAILED: ["Payment failed", "The payment was not completed. No order was placed. You can try again."],
  EXPIRED: ["Payment request expired", "This QR is no longer valid. Create a new one to pay."],
  CANCELLED: ["Payment request cancelled", "No order was placed. Create a new payment request to continue."],
  PAID: ["Payment received", "Confirming your order…"],
  DUPLICATE: ["Payment received", "Confirming your order…"],
};
/* paid on the provider's own page */
const PAGE_TXT = {
  PENDING: ["Waiting for payment…", "Already paid? Stay here: this page confirms your order by itself, usually within a few seconds."],
  EXPIRED: ["The time to pay ran out", "No order was placed. Start the payment again to continue."],
  CANCELLED: ["Payment cancelled", "No order was placed. Start the payment again to continue."],
};
/* Cashfree's own QR component (upiQr): a dynamic UPI QR for exactly this payment, drawn by Cashfree inside our page.
   It needs no S2S permission, only the website whitelisted at Cashfree. It never confirms anything: the order is
   placed only when the server has verified the payment (webhook or status check), which the page asks for every 3 s. */
function CashfreeQr({ page, onState }) {
  const box = useRef(null), tell = useRef(onState);
  tell.current = onState;
  useEffect(() => {
    let off = false, qr = null, over = false;
    const say = s => { if (!off && !over) { over = s === "error"; tell.current(s); } };
    say("loading");
    const slow = setTimeout(() => say("error"), 20000);
    (async () => {
      try {
        const Cashfree = await loadCashfree();
        if (off || !box.current) return;
        const cf = Cashfree({ mode: page.sandbox ? "sandbox" : "production" });
        const el = document.createElement("div");      /* Cashfree fills this one; React leaves it alone */
        box.current.replaceChildren(el);
        qr = cf.create("upiQr", { values: { size: "216px" } });
        qr.on("loaderror", () => { clearTimeout(slow); say("error"); });
        /* sent when Cashfree has made the QR; until then the box only holds a blurred sample or nothing */
        qr.on("paymentrequested", () => { clearTimeout(slow); say("on"); });
        let asked = false;
        qr.on("ready", async () => {
          if (asked || off) return;
          asked = true;
          try { const r = await cf.pay({ paymentMethod: qr, paymentSessionId: page.token, redirect: "if_required" }); if (r?.error) say("error"); }
          catch { say("error"); }
        });
        qr.mount(el);
      } catch { clearTimeout(slow); say("error"); }
    })();
    return () => { off = true; clearTimeout(slow); try { qr?.destroy(); } catch { /* already gone */ } box.current?.replaceChildren(); };
  }, [page.token, page.sandbox]);
  return <div className="cf-qr" ref={box} role="img" aria-label="UPI QR code for this payment" />;
}
function PaymentStage() {
  const { toast } = useStore();
  const [cv, setCv] = useState(null), [pay, setPay] = useState(null), [cfg, setCfg] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [codOn, setCodOn] = useState(false), [codBusy, setCodBusy] = useState(false);
  const said = useRef(""), [opening, setOpening] = useState(false);
  const [qrSt, setQrSt] = useState("loading"), [qrTry, setQrTry] = useState(0);     /* Cashfree's QR: loading, on, error */
  const id = ss.get(CK);
  useEffect(() => { api("checkout/options").then(r => setCodOn(!!r.methods?.some(m => m.id === "COD"))).catch(() => {}); }, []);
  const placeCod = async () => {
    setCodBusy(true); setErr(null);
    try {
      const r = await api(`checkout/${encodeURIComponent(id)}/cod`, { method: "POST" });
      ss.del(CK); ss.del(BUY); toast(r.number, "Order placed — pay on delivery");
      swap(`/checkout/confirmation/${encodeURIComponent(r.number)}`);
    } catch (e) { setErr(e); } finally { setCodBusy(false); }
  };

  const start = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api(`checkout/${encodeURIComponent(id)}/payment`, { method: "POST" });
      setCv(r.checkout); setCfg(r.configured); setPay(r.payment || null);
      if (r.changed) toast("The amount was updated with the latest prices.", "Amount updated");
    } catch (e) {
      if (e.status === 409 && e.data?.order) { swap(`/checkout/confirmation/${encodeURIComponent(e.data.order)}`); return; }
      if (e.status === 409 && e.data?.stage === "ADDRESS") { swap("/checkout/address"); return; }
      try { const r = await api(`checkout/${encodeURIComponent(id)}`); setCv(r.checkout); } catch { /* shown below */ }
      setErr(e);
    } finally { setBusy(false); }
  }, [id, toast]);

  useEffect(() => {
    if (!id) { swap("/checkout/address"); return; }     /* no skipping the address stage */
    api(`checkout/${encodeURIComponent(id)}`).then(r => {
      const c = r.checkout;
      if (c.order) { swap(`/checkout/confirmation/${encodeURIComponent(c.order.number)}`); return; }
      if (c.stage !== "PAYMENT") { swap("/checkout/address"); return; }
      setCv(c); start();
    }).catch(() => { ss.del(CK); swap("/checkout/address"); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* poll the server for the verified status (the customer can't mark anything paid) */
  useEffect(() => {
    if (!pay || pay.status !== "PENDING") return;
    let off = false;
    const tick = async () => {
      try {
        const r = await api(`checkout/payment/${encodeURIComponent(pay.reference)}`);
        if (off) return;
        setPay(p => ({ ...p, ...r.payment }));
        if (r.payment.order) { ss.del(CK); ss.del(BUY); toast(r.payment.order, "Order confirmed"); swap(`/checkout/confirmation/${encodeURIComponent(r.payment.order)}`); }
      } catch (e) { if (!off && e.status === 0) toast(e.message, "Network error", "err"); }
    };
    const t = setInterval(tick, 3000);
    const vis = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { off = true; clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [pay?.reference, pay?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pay?.status !== "PENDING") return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [pay?.status]);
  useEffect(() => {
    if (!pay || said.current === pay.status) return;
    said.current = pay.status;
    if (pay.status === "FAILED") toast("No money was taken and no order was placed.", "Payment failed", "err");
    if (pay.status === "EXPIRED") toast(pay.byPage ? "Start the payment again to continue." : "Create a new QR to pay.", "Payment expired", "err");
  }, [pay?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = async e => {
    e.preventDefault();
    try { await api(`checkout/${encodeURIComponent(id)}/back`, { method: "POST" }); } catch { /* the address page starts again anyway */ }
    if (window.navigation?.canGoBack) { history.back(); return; }   /* the address step is the page before; pushing it again would trap Back */
    goUp("/checkout/address");
  };
  /* the browser's Back button can bring this page back exactly as it was left */
  useEffect(() => { const f = e => { if (e.persisted) setOpening(false); }; addEventListener("pageshow", f); return () => removeEventListener("pageshow", f); }, []);
  const openPage = async () => {
    setOpening(true);
    try {
      const Cashfree = await loadCashfree();
      const r = await Cashfree({ mode: pay.page.sandbox ? "sandbox" : "production" }).checkout({ paymentSessionId: pay.page.token, redirectTarget: "_self" });
      if (r?.error) throw new Error(r.error.message);
    } catch { setOpening(false); toast("Please check your connection and try again.", "The payment page didn't open", "err"); }
  };
  const cancel = async () => {
    if (pay?.status === "PENDING") { try { await api(`checkout/payment/${encodeURIComponent(pay.reference)}/cancel`, { method: "POST" }); } catch { /* best effort */ } }
    setPay(p => (p ? { ...p, status: "CANCELLED" } : p));
  };

  if (!cv) return <><Head at={1} back="/checkout/address" /><div className="ck-skel" aria-busy="true"><i /><i /></div></>;
  const left = pay?.expiresAt ? Math.max(0, Math.floor((new Date(pay.expiresAt).getTime() - now) / 1000)) : null;
  const live = pay?.status === "PENDING" ? pay.page : null;     /* a cancelled or finished payment must not keep a QR that can be scanned */
  const byPage = pay ? !!pay.byPage : cfg !== false;     /* until it is known: no empty QR box */
  const [t1, t2] = (byPage && PAGE_TXT[pay?.status]) || PAY_TXT[pay?.status] || ["", ""];
  const test = cv.provider?.testMode || pay?.testMode;
  const amount = pay?.amount ?? cv.locked?.total ?? cv.total;
  const noUpi = !!err?.data?.freightPending && codOn;      // delivery still to be quoted: UPI can't start, pay on delivery can
  return (
    <>
      <Head at={1} back="/checkout/address" onBack={back} />
      {test && <div className="test-band" role="note"><b>TEST MODE</b> Simulated payments only — no real money is collected and this QR cannot be paid.</div>}
      {pay?.page?.sandbox && <div className="test-band" role="note"><b>TEST MODE</b> Simulated payments only — no real money is collected.</div>}
      <div className="ck-grid">
        <div className="ck-main">
          <h1 className="ck-t"><span>2.</span> Payment</h1>
          {noUpi && <div className="form-msg" role="status">The delivery charge for this order will be confirmed by our team, so online payment isn't available yet. You can place the order with Pay on Delivery below.</div>}
          {err && !noUpi && <div className="form-msg err" role="alert">{err.message}{err.data?.freightPending && <> <a href="/#bulk">Send a bulk enquiry</a> or call us.</>}
            {err.data?.lines && <ul>{err.data.lines.filter(l => l.error).map((l, i) => <li key={i}>{l.name || l.id}{spSize(l.size)}: {l.error}</li>)}</ul>}</div>}
          {!noUpi && <div className="pay-card">
            {byPage && cfg !== false && <div className="pay-qr">
              {live && qrSt !== "error" ? <><CashfreeQr key={`${live.token}-${qrTry}`} page={live} onState={setQrSt} />{qrSt === "loading" && <span className="qr-wait" role="status"><i className="spin" aria-hidden="true" />Creating your QR…</span>}</>
                : <QrPlaceholder label={live ? "QR NOT AVAILABLE" : busy || !pay ? "…" : (pay.status === "PAID" || pay.status === "DUPLICATE") ? "PAID" : "QR CLOSED"} seed={pay?.reference || "x"} dim />}
            </div>}
            {!byPage && <div className="pay-qr">
              {cfg === false ? <QrPlaceholder label="NOT CONFIGURED" /> : pay?.qr && /^(data:image\/|https:)/.test(pay.qr) ? <img src={pay.qr} alt="UPI QR code for this payment" width="220" height="220" />
                : <QrPlaceholder label={test ? "TEST MODE · NOT PAYABLE" : busy ? "…" : "QR UNAVAILABLE"} seed={pay?.reference || "x"} dim={pay && pay.status !== "PENDING"} />}
            </div>}
            <div className="pay-info">
              {cfg === false ? <>
                <h2>Payment service is not configured yet.</h2>
                <p>Online UPI payment will be switched on by PAPYRON soon. Nothing can be paid here and no order has been placed. Please <a href="/#bulk">send a bulk enquiry</a> or call us to order.</p>
              </> : byPage ? <>
                <h2>Scan &amp; Pay with UPI</h2>
                <p>{live && qrSt === "error" ? "The QR has ended or couldn't be loaded. Show a new QR, or pay on Cashfree's secure page instead." : live && qrSt === "loading" ? "Your QR is being created. This takes a few seconds." : "Scan this QR using any UPI app (GPay, PhonePe, Paytm, BHIM, etc.). The amount is filled in for you."}</p>
              </> : <>
                <h2>Scan &amp; Pay with UPI</h2>
                <p>Scan this QR using any UPI app (GPay, PhonePe, Paytm, BHIM, etc.).</p>
                {pay?.upiIntent && /^upi:/.test(pay.upiIntent) && <a className="btn btn-o pay-app" href={pay.upiIntent}>Pay with UPI App</a>}
              </>}
              <dl className="pay-dl">
                <div><dt>Amount payable</dt><dd className="amt">{money(amount)}</dd></div>
                {pay && <div><dt>Payment reference</dt><dd className="ref">{pay.reference}</dd></div>}
                {pay?.status === "PENDING" && left != null && <div><dt>{byPage ? "Time left to pay" : "QR valid for"}</dt><dd>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</dd></div>}
              </dl>
              {live && qrSt === "error" && <button className="btn btn-p pay-go" type="button" disabled={opening} onClick={() => { setQrSt("loading"); setQrTry(x => x + 1); }}>Show a new QR</button>}
              {/* a phone can't scan its own screen: there the UPI apps open from Cashfree's page. On a computer this is only the way out when the QR fails */}
              {live && <button className={`btn btn-o pay-go${qrSt === "error" ? "" : " only-touch"}`} type="button" disabled={opening || busy || codBusy} onClick={openPage}>{opening ? "Opening payment page…" : qrSt === "error" ? "Pay on Cashfree's page" : "Pay with UPI App"}</button>}
            </div>
          </div>}
          {pay && <div className={`pay-st st-${pay.status.toLowerCase()}`} role="status" aria-live="polite">
            <span className="pay-st-i" aria-hidden="true">{pay.status === "PENDING" ? <i className="spin" /> : ["FAILED", "EXPIRED", "CANCELLED"].includes(pay.status) ? <XCircle size={22} /> : <Tick />}</span>
            <span><b>{t1}</b><small>{pay.failureReason && pay.status === "FAILED" ? pay.failureReason : t2}</small></span>
          </div>}
          {codOn && <div className="pay-card pay-cod">
            <div className="pay-info">
              <h2>Pay on Delivery (COD)</h2>
              <p>Place the order now and pay in cash when it is delivered. {cfg === false || noUpi ? "" : byPage ? "Or pay by UPI above instead." : "Or use the UPI QR above instead."}</p>
              <button className="btn btn-p" type="button" disabled={codBusy || busy} onClick={placeCod}>{codBusy ? "Placing order…" : <>Place Order — Pay on Delivery · {money(amount)}</>}</button>
            </div>
          </div>}
          <div className="pay-acts">
            {pay && ["FAILED", "EXPIRED", "CANCELLED"].includes(pay.status) && <button className="btn btn-p" type="button" disabled={busy} onClick={start}>{busy ? "Please wait…" : byPage ? "Start payment again" : "Create a new payment QR"}</button>}
            {err && !pay && cfg !== false && !noUpi && <button className="btn btn-p" type="button" disabled={busy} onClick={start}>Try again</button>}
            <a className="btn btn-o" href="/checkout/address" onClick={back}>Change address</a>
            {pay?.status === "PENDING" && <button className="btn btn-t" type="button" onClick={cancel}>Cancel payment</button>}
          </div>
          {cfg !== false && !noUpi && (!byPage || (live && qrSt !== "error")) && <ol className="pay-how"><li>Open any UPI app on your phone.</li><li>Scan the QR and check the amount and reference.</li><li>Approve the payment. This page confirms your order by itself — there is nothing else to press.</li></ol>}
        </div>
        <Summary cv={cv} locked={cv.locked} />
      </div>
    </>
  );
}

/* a visibly labelled, non-payable stand-in (never a real UPI QR made from invented details) */
function QrPlaceholder({ label, seed = "papyron", dim }) {
  let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const cells = []; const N = 21;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const finder = (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7);
    if (finder) continue;
    h = (h * 1103515245 + 12345) >>> 0;
    if ((h >> 16) & 1) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  }
  const F = ({ x, y }) => <g><rect x={x} y={y} width="7" height="7" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" /></g>;
  return (
    <div className={`qr-ph${dim ? " dim" : ""}`} role="img" aria-label={`Placeholder, not a payable QR code: ${label}`}>
      <svg viewBox="-1 -1 23 23" aria-hidden="true"><g fill="#15241E">{cells}<F x={0} y={0} /><F x={N - 7} y={0} /><F x={0} y={N - 7} /></g></svg>
      <span className="qr-lbl">{label}</span>
    </div>
  );
}

/* ---------- stage 3: order confirmed (read-only: refreshing creates nothing) ---------- */
function Confirmation({ number }) {
  const { toast, reloadCart } = useStore();
  const [o, setO] = useState(null), [err, setErr] = useState(null);
  useEffect(() => {
    ss.del(CK); ss.del(BUY);
    api(`orders/${encodeURIComponent(number)}`).then(r => { setO(r.order); trackPurchase(r.order).catch(() => {}); }).catch(e => setErr(e.message));
    reloadCart();
  }, [number, reloadCart]);
  if (err) return <><Head at={2} back="/account/orders" onBack={upLink} /><div className="form-msg err" role="alert">{err} <a href="/account/orders">See my orders</a></div></>;
  if (!o) return <><Head at={2} back="/account/orders" onBack={upLink} /><div className="ck-skel" aria-busy="true"><i /><i /></div></>;
  const paid = o.paymentStatus === "PAID", cod = o.paymentMethod === "COD";
  const copy = async () => { try { await navigator.clipboard.writeText(o.number); toast(o.number, "Order ID copied"); } catch { toast("Select the order ID and copy it.", "Couldn't copy", "err"); } };
  const s = o.shippingAddress;
  const mail = o.confirmationEmail;
  return (
    <>
      <Head at={paid || cod ? 3 : 2} back="/account/orders" onBack={upLink} />
      <div className="cf">
        {cod ? <>
          <div className={`cf-art${REDUCE_UI() ? "" : " anim"}`} aria-hidden="true"><Logo alt="" /><span className="cf-ck"><PackageTick size={30} /></span></div>
          <h1 className="cf-h">Order <em>Placed!</em></h1>
          <p className="cf-p">Thank you for your order. {o.freightPending ? <>Our team will confirm the delivery charge. It will be added to {money(o.total)}, and you pay in cash on delivery.</> : <>Please keep {money(o.total)} ready to pay in cash when it is delivered.</>}</p>
        </> : paid ? <>
          <div className={`cf-art${REDUCE_UI() ? "" : " anim"}`} aria-hidden="true"><Logo alt="" /><span className="cf-ck"><PackageTick size={30} /></span></div>
          <h1 className="cf-h">Order <em>Confirmed!</em></h1>
          <p className="cf-p">Thank you for your order. We've received your payment and your order has been placed successfully.</p>
        </> : <>
          <h1 className="cf-h">Order {o.number}</h1>
          <p className="cf-p">This order's payment is not confirmed ({o.paymentStatus.toLowerCase()}).</p>
        </>}
        <div className="cf-id"><span>Order ID: <b>{o.number}</b></span><button className="icon-btn" type="button" aria-label="Copy order ID" onClick={copy}><CopyIco size={19} /></button></div>
        <div className="cf-facts">
          <p><Tick /><span><small>Payment</small><b>{cod ? "Pay on delivery" : paid ? "Paid" : o.paymentStatus} · {money(o.total)}{o.freightPending ? " + delivery" : ""}</b>{o.paymentReference && <small>Ref {o.paymentReference}</small>}</span></p>
          <p><CalIco size={22} /><span><small>Estimated Delivery</small><b>{o.deliveryEstimate || "Confirmed after order processing"}</b></span></p>
          <p><MailIco size={22} /><span><small>{o.invoice ? `Invoice ${o.invoice.number}` : "Invoice"}</small>
            <b>{o.invoice ? (o.invoice.emailStatus === "SENT" ? "Invoice sent" : "Issued — download below") : "Not issued yet"}</b>
            <small>{mail?.status === "SENT" ? `Confirmation emailed to ${mail.to}` : mail ? "Confirmation email not sent (email is not set up yet)" : ""}</small></span></p>
        </div>
        <div className="cf-acts">
          <a className="btn btn-p" href={`/account/orders/${encodeURIComponent(o.number)}/track`}>Track Order <ArrowR size={20} /></a>
          {o.invoice ? <a className="btn btn-o" href={apiUrl(`orders/${encodeURIComponent(o.number)}/invoice.pdf`)} target="_blank" rel="noopener" onClick={() => toast(o.invoice.number, "Invoice downloaded")}><DownloadIco size={20} />Download Invoice</a>
            : <button className="btn btn-o" type="button" disabled title="The invoice is available once PAPYRON issues it"><DownloadIco size={20} />Download Invoice</button>}
          <a className="btn btn-t" href="/products">Continue Shopping</a>
        </div>
        {!o.invoice && <p className="cf-note">The invoice can be downloaded here and in My Orders once PAPYRON issues it.</p>}
        <div className="cf-more">
          <div><h2>Delivery address</h2><p className="addr">{s.name}{s.company ? `, ${s.company}` : ""}<br />{addrText(s)}<br />Mobile {s.phone}</p></div>
          <div><h2>Items</h2><ul className="ck-items">{o.items.map((i, k) => <li key={k}><img {...(i.customId ? { src: previewUrl(i.customId) } : linePic(i.slug, i.colour, i.size, "64px"))} alt="" loading="lazy" />
            <span><b>{i.name}</b><small>{sizeDot(i.size)}{i.colour}{i.custom ? " · custom printed" : ""}</small>{i.design && <small>{designText(i.design)}</small>}<small>{pcs(i.qty)}{i.sample && <> <span className="sample">SAMPLE</span></>}</small></span><b>{money(i.total)}</b></li>)}</ul></div>
        </div>
      </div>
    </>
  );
}
