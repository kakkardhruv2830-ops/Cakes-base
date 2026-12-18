import { useEffect, useRef, useState } from "react";
import { COLOURS, rupees, SELLER } from "../data.js";
import { claimPaid, getOrder, getUpi, invoiceUrl } from "../api.js";
import { useStore } from "../store.jsx";

/* #/order/<ref>/<token>: the customer's order page: payment (UPI QR), order summary, and once paid
   a link to the GST tax invoice (the same document that is emailed; print or save it as PDF).
   The token in the link is the only key to the order, so the link is private to the customer. */
const MSG = {
  pending_payment: ["Waiting for your payment", "Your order is confirmed as soon as the payment reaches us; we then email your invoice."],
  paid: ["Order confirmed — thank you!", "We have received your payment and are getting your order ready."],
  processing: ["Your order is being made", "We will let you know when it is dispatched."],
  shipped: ["Your order is on its way", "Call us if you need the dispatch details."],
  delivered: ["Delivered", "Thank you for ordering with us."],
  cancelled: ["This order is cancelled", "Call us if you have any questions about it."],
};
const day = iso => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/* "Rupees One Lakh Twenty Thousand and Fifty Paise Only" — Indian numbering */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
const three = n => (n >= 100 ? ONES[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " : "") : "") + (n % 100 ? two(n % 100) : "");
function words(n) {
  if (!n) return "Zero";
  const parts = [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]], out = [];
  for (const [v, w] of parts) if (n >= v) { out.push(words(Math.floor(n / v)) + " " + w); n %= v; }
  if (n) out.push(three(n));
  return out.join(" ");
}
export const inWords = paise => `Rupees ${words(Math.floor(paise / 100))}${paise % 100 ? ` and ${two(paise % 100)} Paise` : ""} Only`;

export function OrderView({ on, refId, token }) {
  const { pricing } = useStore();
  const [o, setO] = useState(null);
  const [err, setErr] = useState("");
  const [upi, setUpi] = useState(null);
  useEffect(() => { if (!on) { setO(null); setErr(""); } }, [on]);   /* never show (or ask a QR for) a stale order */
  useEffect(() => {
    if (!on || !refId) return;
    let stop = false;
    setO(null);
    let t, tries = 0;
    const load = () => getOrder(refId, token).then(d => {
      if (stop) return;
      setO(d); setErr("");
      /* while it waits for payment, check every 15 s (for up to an hour) so the page turns "confirmed" by itself */
      if (d.status === "pending_payment" && tries++ < 240) t = setTimeout(load, 15000);
    }, e => {
      if (stop) return;
      if (e.status === 0 && tries) { t = setTimeout(load, 30000); return; }    /* a network blip while polling */
      setErr(e.status === 404 ? "We could not find this order. Please check the link, or call us with your order number." : e.message);
    });
    load();
    return () => { stop = true; clearTimeout(t); };
  }, [on, refId, token]);
  /* the UPI QR, only while the order waits for payment and UPI is set up on the server */
  const waiting = o?.status === "pending_payment";
  useEffect(() => {
    setUpi(null);
    if (!on || !waiting || !pricing.upi) return;
    let stop = false;
    getUpi(refId, token).then(d => !stop && setUpi(d), () => {});
    return () => { stop = true; };
  }, [on, waiting, pricing.upi, refId, token]);
  const qrSrc = upi && "data:image/svg+xml;charset=utf-8," + encodeURIComponent(upi.svg);

  if (!on) return <section aria-label="Your order" />;
  const [head, sub] = o ? MSG[o.status] || [o.status, ""] : [];
  const same = o && JSON.stringify(o.billing) === JSON.stringify(o.shipping);
  return (
    <section className="on" id="v-order" aria-label="Your order"><div className="page wrap">
      {err && <div className="ord-msg"><h1 className="h3">Order {refId}</h1><p className="adm-err" role="alert">{err}</p><a className="btn btn-p" href="#/">Back to the shop</a></div>}
      {!o && !err && <p className="adm-empty">Loading your order…</p>}
      {o && <>
        <div className={`ord-msg st-${o.status}`} role="status">
          <h1 className="h3">{head}</h1>
          <p>{o.status === "pending_payment" && upi ? "Scan the QR below to pay. This page updates by itself once we confirm the payment, and the invoice is emailed to you." : sub}
            {o.invoiceSentAt ? <> Invoice <b>{o.invoiceNo}</b> was emailed to <b>{o.email}</b>.</> : null} Order <b>{o.ref}</b>. Keep this page’s link to see your order and invoice again.</p>
          <div className="ord-acts">
            {o.invoiceNo
              ? <a className="btn btn-p" href={invoiceUrl(o.ref, token)} target="_blank" rel="noopener">View / print tax invoice</a>
              : <button className="btn btn-o" type="button" onClick={() => print()}>Print this page</button>}
            <a className="btn btn-o" href="#/products">Continue shopping</a>
          </div>
        </div>

        {upi && <UpiPay upi={upi} qrSrc={qrSrc} o={o} token={token} onClaim={setO} />}

        <article className="inv" aria-label="Order summary">
          <header className="inv-h">
            <div className="inv-from">
              <img src="assets/logo.webp" alt="" width="52" height="56" />
              <div><b>{SELLER.name}</b>{SELLER.address.map(l => <span key={l}>{l}</span>)}<span>{SELLER.phone} · {SELLER.email}</span></div>
            </div>
            <div className="inv-t">
              <h2>Order summary</h2>
              <dl>
                {o.invoiceNo && <><dt>Invoice no.</dt><dd>{o.invoiceNo}</dd></>}
                <dt>Date</dt><dd>{day(o.invoiceAt || o.createdAt)}</dd>
                <dt>Order no.</dt><dd>{o.ref}</dd>
              </dl>
            </div>
          </header>

          <div className="inv-to">
            <div><b>Bill to</b><span>{o.company || o.name}</span>{o.company && <span>{o.name}</span>}
              <span>{o.billing.line1}</span>{o.billing.line2 && <span>{o.billing.line2}</span>}<span>{o.billing.city}, {o.billing.state} {o.billing.pin}</span>
              <span>{o.phone} · {o.email}</span>{o.gstin && <span>GSTIN {o.gstin}</span>}</div>
            <div><b>Ship to</b>{same ? <span>Same as billing address</span> : <>
              <span>{o.name}</span><span>{o.shipping.line1}</span>{o.shipping.line2 && <span>{o.shipping.line2}</span>}
              <span>{o.shipping.city}, {o.shipping.state} {o.shipping.pin}</span></>}</div>
          </div>

          <div className="inv-tw">
            <table className="inv-tb">
              <thead><tr><th scope="col">#</th><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
              <tbody>{o.items.map((i, k) => <tr key={i.id}>
                <td>{k + 1}</td>
                <td><b>{i.name}</b><small>{i.size} · {(COLOURS[i.colour] || { n: i.colour }).n}{i.custom ? ` · logo print${i.text ? ` “${i.text}”` : ""}` : ""}</small></td>
                <td>{i.qty.toLocaleString("en-IN")}</td><td>{rupees(i.unit)}</td><td>{rupees(i.line)}</td>
              </tr>)}</tbody>
            </table>
          </div>

          <div className="inv-tot">
            <div><span>Subtotal</span><span>{rupees(o.subtotal)}</span></div>
            {o.gstRate > 0 && <div><span>GST @ {o.gstRate}%</span><span>{rupees(o.gst)}</span></div>}
            {o.roundOff ? <div><span>Round off</span><span>{o.roundOff < 0 ? "−" : ""}{rupees(Math.abs(o.roundOff))}</span></div> : null}
            <div className="inv-g"><span>Total</span><b>{rupees(o.total)}</b></div>
            <p>{inWords(o.total)}</p>
          </div>

          <div className="inv-pay">
            <b>Payment</b>
            {o.paidAt ? <span>Paid on {day(o.paidAt)}{o.paymentRef ? ` · reference ${o.paymentRef}` : ""}</span>
              : o.status === "cancelled" ? <span>Cancelled</span>
              : upi ? <span>Payment due: {rupees(o.total)}. Pay by UPI to {upi.vpa} ({upi.name}) — scan the QR; it carries the amount and order number.</span>
              : <span>Payment due: {rupees(o.total)}. We will contact you with payment details — please quote {o.invoiceNo || o.ref} when you pay.</span>}
            {upi && <img className="inv-qr" src={qrSrc} alt={`UPI QR code to pay ${rupees(o.total)}`} width="120" height="120" />}
          </div>
          {o.note && <div className="inv-pay"><b>Customer note</b><span>{o.note}</span></div>}

          <footer className="inv-f">
            {o.samplePrices && <p className="inv-sample"><span className="sample">SAMPLE</span> Prices on this invoice are sample prices; the final price will be confirmed by us.</p>}
            <p>{o.invoiceNo ? <>GST tax invoice {o.invoiceNo} was issued for this order — <a href={invoiceUrl(o.ref, token)} target="_blank" rel="noopener">view or print it</a>.</>
              : "Your GST tax invoice is issued, and emailed to you, as soon as your payment is confirmed."} Delivery charges, if any, are confirmed before dispatch.</p>
            <p>Computer-generated document; no signature needed. Questions? Call {SELLER.phone}.</p>
          </footer>
        </article>
      </>}
    </div></section>
  );
}

/* scan (desktop) or tap (phone) to pay; then, optionally, the UTR so we can find the payment faster */
function UpiPay({ upi, qrSrc, o, token, onClaim }) {
  const [utr, setUtr] = useState("");
  const [state, setState] = useState(null);   /* null | "sending" | { err } */
  const [copied, setCopied] = useState(false);
  const inRef = useRef(null);
  const send = async e => {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    try { onClaim(await claimPaid(o.ref, token, utr)); setUtr(""); setState(null); }
    catch (x) { setState({ err: x.message }); inRef.current?.focus(); }
  };
  const copy = () => navigator.clipboard?.writeText(upi.vpa).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
  return (
    <section className="upi" aria-labelledby="upiH">
      <div className="upi-qr">
        <img src={qrSrc} alt={`UPI QR code: pay ${rupees(upi.amount)} to ${upi.name}`} width="240" height="240" />
      </div>
      <div className="upi-b">
        <h2 id="upiH" className="h3">Scan &amp; pay {rupees(upi.amount)}</h2>
        <p>Scan with Google Pay, PhonePe, Paytm, BHIM or your bank’s UPI app. The amount and order number <b>{o.ref}</b> fill in automatically.</p>
        <a className="btn btn-p upi-app" href={upi.uri}>Pay {rupees(upi.amount)} with a UPI app</a>
        <p className="upi-to">Paying to <b>{upi.name}</b><br /><span className="upi-id">{upi.vpa}</span>
          <button type="button" className="linkish" onClick={copy}>{copied ? "Copied" : "Copy UPI ID"}</button></p>
        {o.paymentClaim ? <p className="upi-ok" role="status">Thank you — you sent UTR <b>{o.paymentClaim}</b>. We mark the order paid as soon as the money shows in our account.</p> :
        <form className="upi-f" onSubmit={send} noValidate>
          <label htmlFor="upiU">Paid? Enter the UPI reference / UTR <small>(optional, helps us find it)</small></label>
          <div><input id="upiU" ref={inRef} inputMode="text" autoComplete="off" maxLength={40} placeholder="e.g. 412345678901" value={utr} onChange={e => setUtr(e.target.value)} />
            <button className="btn btn-o" type="submit" disabled={state === "sending" || utr.trim().length < 6}>{state === "sending" ? "Sending…" : "Send"}</button></div>
          {state?.err && <p className="adm-err" role="alert">{state.err}</p>}
        </form>}
        <p className="hint">Your order shows as paid once we see the payment in our bank account — usually the same working day.</p>
      </div>
    </section>
  );
}
