import { useEffect, useState } from "react";
import { api, apiUrl } from "../api.js";
import { byId, inr2 } from "../data.js";
import { hasSize, sizeDot } from "../size.js";
import { useStore } from "../store.jsx";
import { designText, linePic, previewUrl } from "../components/CustomLine.jsx";
import { payText } from "./Account.jsx";
import { pcs } from "./Cart.jsx";
import { ArrowR, BagIco, CalIco, CheckCircle, ChevRight, CopyIco, DownloadIco, PackageIco, PinIco, SupportIco, TickBig, Truck, XCircle } from "../icons.jsx";

/* Track Order (owner's design, 19 Dec 2026). Everything shown comes from the saved order: the stages and
   their times are its real status history, and nothing is filled in before PAPYRON enters it. */
const day = d => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const short = d => { const x = new Date(d); return `${x.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${x.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase()}`; };
const full = d => { const x = new Date(d); return `${x.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}, ${x.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase()}`; };

const RANK = { PENDING: 0, CONFIRMED: 0, PROCESSING: 1, PACKED: 1, SHIPPED: 2, IN_TRANSIT: 2, DELIVERED: 3 };
const STAGES = [
  ["Order Placed", PackageIco, ["PENDING", "CONFIRMED"], () => "We've received your order.", ""],
  ["In Progress", PackageIco, ["PROCESSING", "PACKED"], s => (s === "PACKED" ? "Your order is packed and ready to leave." : ["PENDING", "CONFIRMED"].includes(s) ? "Waiting for our team to start preparing your order." : "Your order is being prepared and packed."), "Preparation has not started yet"],
  ["Dispatched", Truck, ["SHIPPED", "IN_TRANSIT"], () => "Your order has left our factory and is on its way to you.", "Yet to be dispatched"],
  ["Delivered", CheckCircle, ["DELIVERED"], () => "Your order has been delivered.", "Yet to be delivered"],
];

export function Track({ number }) {
  const { toast } = useStore();
  const [o, setO] = useState(null), [e, setE] = useState(null);
  useEffect(() => {
    let live = true;
    const load = first => api(`orders/${encodeURIComponent(number)}`).then(r => live && setO(r.order)).catch(x => live && first && setE(x.message));
    load(true);
    /* new status when the customer comes back to the page */
    const vis = () => document.visibilityState === "visible" && load(false);
    document.addEventListener("visibilitychange", vis);
    return () => { live = false; document.removeEventListener("visibilitychange", vis); };
  }, [number]);
  /* a just-placed order moves to In Progress by itself after two minutes: show it without a reload */
  const waiting = ["PENDING", "CONFIRMED"].includes(o?.status);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => document.visibilityState === "visible" && api(`orders/${encodeURIComponent(number)}`).then(r => setO(r.order)).catch(() => {}), 15e3);
    return () => clearInterval(t);
  }, [number, waiting]);

  const head = (
    <header className="tk-hero">
      <div><h1 className="acx-h">Track <em>Order</em></h1><p>Real-time updates on your order</p></div>
      <div className="tk-art" aria-hidden="true"><img src="/assets/hw-kraft-closed.webp" alt="" /><img src="/assets/hw-kraft-large.webp" alt="" /></div>
    </header>
  );
  if (e) return <div className="tk">{head}<div className="form-msg err" role="alert">{e}</div></div>;
  if (!o) return <div className="tk">{head}<div className="ck-skel" aria-busy="true"><i /><i /></div></div>;

  const N = encodeURIComponent(o.number), details = `/account/orders/${N}`;
  const cancelled = o.status === "CANCELLED", at = RANK[o.status] ?? 0;
  const firstAt = sts => o.history.find(h => sts.includes(h.status))?.at;
  const t = o.tracking || {}, url = t.url && /^https?:\/\//.test(t.url) ? t.url : "";
  const stageAt = (i, sts) => (i === 0 && o.placedAt) || (i === 2 && t.dispatchedAt) || firstAt(sts);
  const a = o.shippingAddress, paid = o.paymentStatus === "PAID";
  const pay = `${payText(o)} (${inr2(o.total)})`;
  const eta = o.status === "DELIVERED" ? null : t.expectedDeliveryAt ? day(t.expectedDeliveryAt) : o.deliveryEstimate || "Confirmed after order processing";
  const deliveredAt = firstAt(["DELIVERED"]);
  const copy = async () => { try { await navigator.clipboard.writeText(t.number); toast(t.number, "Tracking ID copied"); } catch { toast("Select the number and copy it.", "Couldn't copy", "err"); } };

  return (
    <div className="tk">
      {head}
      <section className="tk-card tk-main" aria-label="Order status">
        <div className="tk-bar">
          <p className="tk-id"><PackageIco size={32} /><b>Order ID: {o.number}</b></p>
          <p className="tk-on"><CalIco size={28} /><span><small>Placed on </small><b>{full(o.placedAt)}</b></span></p>
          <p className="tk-pay"><BagIco size={28} /><span><small>Payment<i>: </i></small><b className={paid ? "tk-paid" : undefined}>{pay}</b></span></p>
          {o.invoice ? <a className="btn btn-o tk-inv" href={apiUrl(`orders/${N}/invoice.pdf`)} target="_blank" rel="noopener" aria-label="Download invoice"><DownloadIco size={20} /><span>Download Invoice</span></a>
            : <p className="tk-noinv">Invoice available once issued</p>}
        </div>
        {cancelled ? (
          <div className="tr-cancel tk-cancel" role="status"><XCircle size={30} /><span><b>This order was cancelled</b><small>{firstAt(["CANCELLED"]) ? full(firstAt(["CANCELLED"])) : ""}{o.paymentStatus === "REFUNDED" ? " · Refunded" : paid || o.paymentStatus === "PARTIALLY_REFUNDED" ? " · Our team will contact you about the refund." : ""}</small></span></div>
        ) : (
          <ol className="tk-steps" aria-label="Order progress">
            {STAGES.map(([title, Ico, sts, text, wait], i) => {
              const done = i < at || o.status === "DELIVERED", cur = i === at, on = i <= at, ts = on && stageAt(i, sts);
              return (
                <li key={title} className={[on && "on", i < at && "past", cur && "cur", o.status === "DELIVERED" && "fin"].filter(Boolean).join(" ") || undefined} aria-current={cur ? "step" : undefined}>
                  <span className="tk-dot" aria-hidden="true">{done || i === 0 ? <TickBig size={26} /> : <Ico size={28} />}</span>
                  <div><b>{title}</b>{ts && <time dateTime={new Date(ts).toISOString()}>{short(ts)}</time>}<p>{on ? text(i === at ? o.status : "") : wait}</p></div>
                </li>);
            })}
          </ol>
        )}
      </section>

      <div className="tk-cols">
        <section className="tk-card tk-det" aria-label="Order details">
          <h2>Order Details</h2>
          <div className="tk-items"><h3>Ordered Products ({o.items.length})</h3>
            <ul>{o.items.map((i, k) => (
              <li key={k}><img {...(i.customId ? { src: previewUrl(i.customId) } : linePic(i.slug, i.colour, i.size, "104px"))} alt="" loading="lazy" />
                <div><b>{byId(i.slug) ? <a href={`/products/${i.slug}`}>{i.name}</a> : i.name}</b>
                  <small>{hasSize(i.size) && <>Size: {i.size}<i> | </i></>}Colour: {i.colour}{i.custom ? " | Custom printed" : ""}</small>{i.design && <small>{designText(i.design)}</small>}
                  {i.sku && <small>Product code: {i.sku}</small>}{i.sample && <span className="sample">SAMPLE</span>}</div>
                <span className="tk-q">Qty: {pcs(i.qty)}</span><b className="tk-p">{inr2(i.total)}</b></li>))}</ul></div>
          <dl>
            <div><dt>Items Subtotal</dt><dd>{inr2(o.subtotal)}</dd></div>
            {o.discount > 0 && <div><dt>Discount</dt><dd>−{inr2(o.discount)}</dd></div>}
            <div><dt>Delivery</dt><dd className={!o.freightPending && !o.shipping ? "free" : undefined}>{o.freightPending ? "To be confirmed" : o.shipping ? inr2(o.shipping) : "Free delivery"}</dd></div>
            {o.taxAdded > 0 ? <div><dt>GST</dt><dd>{inr2(o.taxAdded)}</dd></div> : o.tax > 0 ? <div><dt>GST (included in prices)</dt><dd>{inr2(o.tax)}</dd></div> : null}
            {!!o.roundOff && <div><dt>Round off</dt><dd>{inr2(o.roundOff)}</dd></div>}
            <div className="tk-total"><dt>Order Total</dt><dd>{inr2(o.total)}</dd></div>
          </dl>
        </section>

        <div className="tk-side">
          {!cancelled && <section className="tk-card tk-info tk-eta"><CalIco size={30} /><div>
            {eta ? <><h2>Estimated Delivery</h2><b>{eta}</b></> : <><h2>Delivered on</h2><b>{deliveredAt ? day(deliveredAt) : "Delivered"}</b></>}</div></section>}
          {!cancelled && <section className="tk-card tk-info"><Truck size={30} /><div><h2>Courier Details</h2>
            {t.carrier || t.number ? <>
              {t.carrier && <b>{t.carrier}</b>}
              {t.number && <p className="tk-no">Tracking ID:<span>{t.number}</span><button className="icon-btn" type="button" aria-label="Copy tracking ID" onClick={copy}><CopyIco size={20} /></button></p>}
              {url && <a className="tk-link" href={url} target="_blank" rel="noopener noreferrer">Track on Courier Website <ArrowR size={18} /></a>}
            </> : <p>Shown here once your order is dispatched.</p>}</div></section>}
          <section className="tk-card tk-info tk-addr"><PinIco size={30} /><div><h2>Shipping Address</h2>
            <p className="tk-nm">{a.name}{a.company ? `, ${a.company}` : ""}</p>
            <p>{[a.line1, a.line2, a.landmark && `Near ${a.landmark}`].filter(Boolean).join(", ")}<br />{a.city}, {a.state} – {a.pincode}<br />Mobile: {a.phone}</p></div></section>
          <a className="tk-card tk-more" href={details}><PackageIco size={30} /><span><b>Products &amp; Price Details</b><small>{o.items.length} product{o.items.length === 1 ? "" : "s"} · {inr2(o.total)}</small></span><ChevRight size={22} /></a>
        </div>
      </div>

      <section className="tk-help" aria-label="Help with this order">
        <SupportIco size={46} /><div><h2>Need Help?</h2><p>Have a question about this order? Our support team is here to help.</p></div>
        <a className="btn btn-o tk-sup" href={`/account/orders/${N}/support`}><SupportIco size={22} />Contact Support</a>
        <a className="btn btn-p tk-view" href={details}>View Order Details <ArrowR size={20} /></a>
      </section>
    </div>
  );
}
