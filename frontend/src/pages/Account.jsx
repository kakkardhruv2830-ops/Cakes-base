import { sizeDot } from "../size.js";
import { useEffect, useMemo, useState } from "react";
import { api, apiUrl } from "../api.js";
import { byId, COLOURS, EMAIL, inr2, PHONE, TEL } from "../data.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { AddressCard, AddressForm, addrText, useAddressActions } from "../components/Address.jsx";
import { useStore } from "../store.jsx";
import { go, swap, upLink } from "../nav.js";
import { designText, linePic, previewUrl } from "../components/CustomLine.jsx";
import { Field, Msg } from "../components/form.jsx";
import { Track } from "./Track.jsx";
import { OrderSupport } from "./Support.jsx";
import { pcs, qtyRules, snapQty } from "./Cart.jsx";
import { CalIco, CartIco, ChevLeft, DownloadIco, EditIco, Heart, LogoutIco, OrdersIco, PinIco, Plus, SearchLine, ShieldTick, SupportIco, UserLine } from "../icons.jsx";

/* Customer account: profile, orders (details, tracking, invoices), addresses, saved list.
   Customers sign in with email codes, so there are no password settings here. */
/* what the customer sees (owner, 21 Dec 2026): Order placed → In progress → Dispatched → Delivered */
export const STATUS_L = { PENDING: "Order placed", CONFIRMED: "Order placed", PROCESSING: "In progress", PACKED: "In progress", SHIPPED: "Dispatched", IN_TRANSIT: "Dispatched", DELIVERED: "Delivered", CANCELLED: "Cancelled" };
/* payment shown by how the customer pays: COD, or paid by QR */
export const payText = o => {
  const m = o.paymentMethod, s = o.paymentStatus;
  if (s === "REFUNDED" || s === "PARTIALLY_REFUNDED") return PAY_L[s];
  if (m === "COD") return s === "PAID" ? "COD · Paid" : "COD (cash on delivery)";
  if (m === "UPI" || m === "RAZORPAY") return s === "PAID" ? "Paid by QR" : s === "FAILED" ? "QR payment failed" : s === "PARTIAL" ? "QR · Partly paid" : "QR · Not paid";
  if (m === "BANK_TRANSFER") return s === "PAID" ? "Paid by bank transfer" : "Bank transfer";
  return PAY_L[s] || s;
};
const payCls = o => o.paymentStatus === "PAID" ? "pay-paid" : o.paymentStatus === "FAILED" ? "pay-failed" : ["REFUNDED", "PARTIALLY_REFUNDED"].includes(o.paymentStatus) ? "pay-refunded" : "pay-due";
export const PAY_L = { UNPAID: "Not paid", PENDING: "Payment pending", PAID: "Paid", FAILED: "Payment failed", REFUNDED: "Refunded", PARTIALLY_REFUNDED: "Partly refunded", COD: "Pay on delivery", BANK_TRANSFER: "Bank transfer", RAZORPAY: "Online", UPI: "UPI" };
const GROUP = { PENDING: "progress", CONFIRMED: "progress", PROCESSING: "progress", PACKED: "progress", SHIPPED: "dispatched", IN_TRANSIT: "dispatched", DELIVERED: "delivered", CANCELLED: "cancelled" };
const FILTERS = [["all", "All Orders"], ["progress", "In Progress"], ["dispatched", "Dispatched"], ["delivered", "Delivered"], ["cancelled", "Cancelled"]];
/* the date typed by the team at dispatch, if any, else the one promised with the order */
const etaOf = o => o.tracking?.expectedDeliveryAt ? date(o.tracking.expectedDeliveryAt) : o.deliveryEstimate;
const DATES = [["any", "Any time"], ["30", "Last 30 days"], ["180", "Last 6 months"], ["year", "This year"]];
const date = d => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const when = d => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const money = n => inr2(n);
const NAV = [["profile", "My Profile", UserLine], ["orders", "My Orders", OrdersIco], ["addresses", "Saved Addresses", PinIco], ["cart", "My Cart", CartIco], ["wishlist", "Wishlist", Heart]];

export function AccountView({ on, tab = "", sub, sub2, n }) {
  const { user, authReady, logout } = useStore();
  useEffect(() => { if (on && authReady && !user) swap("/login"); }, [on, authReady, user]);
  const t = ["orders", "addresses", "wishlist"].includes(tab) ? tab : "profile";
  const track = t === "orders" && sub && sub2 === "track";   /* Track Order uses the full width, without the account menu */
  const support = t === "orders" && sub && sub2 === "support";   /* Contact Support for one order, full width too */
  return (
    <section className={on ? "on" : undefined} id="v-account" aria-label="My account"><div className="page wrap acx">
      {on && !authReady && <p className="ck-load">Loading…</p>}
      {on && user && track && <Track key={`${sub}-${n}`} number={sub} />}
      {on && user && support && <OrderSupport key={`${sub}-${n}`} number={sub} />}
      {on && user && !track && !support && <div className="acx-grid">
        <aside className="acx-side" aria-label="Account">
          <div className="acx-me"><span className="pm-av lg" aria-hidden="true">{(user.email || "?").charAt(0).toUpperCase()}</span><span><b>{user.name || "Your account"}</b><small>{user.email}</small></span></div>
          <nav className="acx-nav" aria-label="Account sections">
            {NAV.map(([k, l, Ico]) => <a key={k} href={k === "cart" ? "/cart" : `/account/${k}`} aria-current={t === k ? "page" : undefined}><Ico size={19} />{l}</a>)}
            <button type="button" onClick={async () => { await logout(); go("/"); }}><LogoutIco size={19} />Logout</button>
          </nav>
        </aside>
        <div className="acx-body" key={`${t}-${sub}-${sub2}-${n}`}>
          {t === "profile" && <Profile />}
          {/* key: refetch on every visit — the account view stays mounted between routes */}
          {t === "orders" && (sub ? <OrderDetail key={n} number={sub} /> : <Orders key={n} />)}
          {t === "addresses" && <Addresses />}
          {t === "wishlist" && <Wishlist />}
        </div>
      </div>}
    </div></section>
  );
}

/* ---------- My Profile ---------- */
function Profile() {
  const { user, setUser, toast, addrs } = useStore();
  /* the mobile number here is the Home address's (owner, 19 Dec 2026); the server keeps the same rule */
  const homes = (addrs || []).filter(a => a.type === "HOME"), home = homes.find(a => a.isDefault) || homes[0];
  const phone = home?.phone || user.phone;
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: user.name || "", phone: user.phone || "", company: user.company || "", gstin: user.gstin || "" });
  const [err, setErr] = useState({}), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false);
  const b = k => ({ value: f[k], onChange: e => { setF(x => ({ ...x, [k]: k === "gstin" ? e.target.value.toUpperCase() : e.target.value })); setErr(x => ({ ...x, [k]: null })); } });
  const save = async e => {
    e.preventDefault();
    const er = {};
    if (!f.name.trim()) er.name = "Please enter your name.";
    if (!home && f.phone.trim() && !/^(?:\+?91|0)?[6-9]\d{9}$/.test(f.phone.replace(/[\s()-]/g, ""))) er.phone = "Please enter a valid 10-digit Indian mobile number.";
    if (f.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin.trim())) er.gstin = "That GSTIN doesn't look right.";
    setErr(er); if (Object.keys(er).length) return;
    setBusy(true); setMsg(null);
    try { const r = await api("account/profile", { method: "PATCH", body: home ? { ...f, phone: undefined } : f }); setUser(r.user); setEdit(false); toast("Your details are saved.", "Profile updated"); }
    catch (x) { if (x.data?.field && x.data.field in f) setErr({ [x.data.field]: x.message }); else setMsg({ kind: "err", text: x.message }); }
    finally { setBusy(false); }
  };
  return (
    <>
      <h1 className="acx-h">My <em>Profile</em></h1>
      <div className="acx-card pf">
        <div className="pf-top"><span className="pm-av xl" aria-hidden="true">{(user.email || "?").charAt(0).toUpperCase()}</span>
          <div><h2>{user.name || "Your name"}</h2><p className="pf-mail">{user.email} {user.emailVerified && <span className="pf-ok"><ShieldTick size={16} />Verified</span>}</p>
            <p className="pf-since">Customer since {date(user.createdAt || Date.now())}</p></div>
          {!edit && <button className="btn btn-o btn-sm pf-edit" type="button" onClick={() => setEdit(true)}><EditIco size={17} />Edit Profile</button>}</div>
        {edit ? (
          <form className="pf-form" noValidate onSubmit={save}><Msg m={msg} />
            <div className="af-grid">
              <Field id="pf-n" label="Full name" autoComplete="name" error={err.name} {...b("name")} />
              {home ? <div className="fld"><label htmlFor="pf-p">Mobile number</label><div className="fld-in"><input id="pf-p" type="tel" readOnly aria-describedby="pf-ph" value={home.phone} /></div>
                <p className="pf-hint" id="pf-ph">From your Home address. Edit that address below to change it.</p></div>
                : <Field id="pf-p" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" error={err.phone} {...b("phone")} />}
              <Field id="pf-c" label="Company name (optional)" autoComplete="organization" error={err.company} {...b("company")} />
              <Field id="pf-g" label="GSTIN (optional)" maxLength={15} error={err.gstin} {...b("gstin")} />
            </div>
            <div className="af-acts"><button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button className="btn btn-o" type="button" onClick={() => setEdit(false)}>Cancel</button></div>
          </form>
        ) : (
          <dl className="pf-dl">
            <div><dt>Full name</dt><dd>{user.name || "—"}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Mobile number</dt><dd>{phone || "—"}{!home && !phone && addrs && <small className="pf-hint">Save a Home address to show its number here.</small>}</dd></div>
            <div><dt>Company</dt><dd>{user.company || "—"}</dd></div>
            <div><dt>GSTIN</dt><dd>{user.gstin || "—"}</dd></div>
            <div><dt>Account created</dt><dd>{user.createdAt ? date(user.createdAt) : "—"}</dd></div>
          </dl>
        )}
        <EmailChange />
      </div>
      <Addresses inProfile />
    </>
  );
}

/* changing the email: a code goes to the new address and must be entered here */
function EmailChange() {
  const { user, setUser, toast } = useStore();
  const [open, setOpen] = useState(false), [email, setEmail] = useState(""), [ch, setCh] = useState(null), [code, setCode] = useState("");
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  if (!open) return <p className="pf-chg">Need to change your email? <button className="btn btn-t" type="button" onClick={() => setOpen(true)}>Change email address</button></p>;
  const ask = async e => {
    e.preventDefault(); setErr(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setErr("Please enter a valid email address."); return; }
    setBusy(true);
    try { const r = await api("account/email/request", { method: "POST", body: { email: email.trim() } }); setCh(r.challenge);
      setNote(r.emailConfigured ? `We sent a 6-digit code to ${r.email}.` : "Email sending isn't set up on this website yet, so the code can't be delivered."); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const verify = async e => {
    e.preventDefault(); setErr(null);
    if (!/^\d{6}$/.test(code)) { setErr("Please enter the 6-digit code."); return; }
    setBusy(true);
    try { const r = await api("account/email/verify", { method: "POST", body: { challenge: ch, code } }); setUser(r.user); toast(r.user.email, "Email address changed"); setOpen(false); setCh(null); setCode(""); setEmail(""); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="pf-em" noValidate onSubmit={ch ? verify : ask}>
      <h3>Change email address</h3>
      <p className="pf-since">Current: {user.email}. For security, the new address must be confirmed with a one-time code.</p>
      {!ch ? <Field id="pf-em" label="New email address" type="email" autoComplete="email" value={email} error={err} onChange={e => setEmail(e.target.value)} />
        : <><p className="pf-since" role="status">{note}</p><Field id="pf-code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} error={err} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} /></>}
      <div className="af-acts"><button className="btn btn-p btn-sm" type="submit" disabled={busy}>{busy ? "Please wait…" : ch ? "Confirm new email" : "Send code"}</button>
        <button className="btn btn-o btn-sm" type="button" onClick={() => { setOpen(false); setCh(null); setErr(null); }}>Cancel</button></div>
    </form>
  );
}

/* ---------- saved addresses ---------- */
function Addresses({ inProfile }) {
  const { addrs, loadAddrs } = useStore();
  const [form, setForm] = useState(null);
  const { remove, makeDefault } = useAddressActions();
  useEffect(() => { loadAddrs(); }, [loadAddrs]);
  const H = inProfile ? "h2" : "h1";
  return (
    <div className={inProfile ? "acx-card" : undefined}>
      <div className="acx-row"><H className={inProfile ? "acx-h2" : "acx-h"}>Saved <em>Addresses</em></H>
        {!form && <button className="btn btn-o btn-sm" type="button" onClick={() => setForm("new")}><Plus />Add Address</button>}</div>
      {form && <div className="acx-card ck-form"><h2>{form === "new" ? "Add a new address" : "Edit address"}</h2>
        <AddressForm init={form === "new" ? { isDefault: !addrs?.length } : form} idp="acx" onCancel={() => setForm(null)} onSaved={async () => { await loadAddrs(); setForm(null); }} /></div>}
      {addrs == null ? <div className="ck-skel" aria-busy="true"><i /><i /></div> : !addrs.length ? <p className="acx-empty">No saved addresses yet.</p> :
        <div className="acx-addrs">{addrs.map(a => <div key={a.id} className="am-row">
          <AddressCard a={a} onEdit={x => setForm(x)} onRemove={remove} />
          {!a.isDefault && <button className="btn btn-t am-def" type="button" onClick={() => makeDefault(a)}>Set as default</button>}</div>)}</div>}
    </div>
  );
}

/* ---------- My Orders ---------- */
function useBuyAgain() {
  const { addToCart, toast } = useStore();
  return async o => {
    let added = 0, skipped = [];
    for (const i of o.items) {
      const p = byId(i.slug);
      /* the order keeps the colour's name; find today's colour key for it */
      const ck = p && (p.mixed ? "mixed" : p.colours.find(k => k === i.colour || (COLOURS[k]?.n || "").toLowerCase() === String(i.colour).toLowerCase()));
      if (!p || !ck || p.available === false || !p.sizes.some(z => z[0] === i.size)) { skipped.push(i.name); continue; }
      /* the same quantity, made valid for today's rules; today's price (the server prices it) */
      const qty = snapQty(qtyRules(p, i.size, ck, i.custom), i.qty);
      if (await addToCart({ id: p.id, size: i.size, colour: ck, packs: qty, ...(i.custom ? { custom: true, ...(i.customId ? { customId: i.customId } : {}) } : {}) })) added++; else skipped.push(i.name);
    }
    if (skipped.length) toast(`${skipped.join(", ")} couldn't be added (no longer available as ordered).`, "Some items skipped", "err");
    if (added) go("/cart");
  };
}
function Orders() {
  const [os, setOs] = useState(null), [e, setE] = useState(null);
  const [q, setQ] = useState(""), [f, setF] = useState("all"), [d, setD] = useState("any");
  const buyAgain = useBuyAgain();
  useEffect(() => { api("orders").then(r => setOs(r.orders)).catch(x => setE(x.message)); }, []);
  const list = useMemo(() => (os || []).filter(o => {
    if (q.trim() && !o.number.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (f !== "all" && GROUP[o.status] !== f) return false;
    const t = new Date(o.placedAt);
    if (d === "year" && t.getFullYear() !== new Date().getFullYear()) return false;
    if (/^\d+$/.test(d) && Date.now() - t.getTime() > +d * 864e5) return false;
    return true;
  }), [os, q, f, d]);
  return (
    <>
      <h1 className="acx-h">My <em>Orders</em></h1>
      {e && <div className="form-msg err" role="alert">{e}</div>}
      {os && os.length > 0 && <div className="od-tools">
        <label className="od-search"><SearchLine size={18} /><span className="sr">Search by order ID</span><input type="search" placeholder="Search by order ID" value={q} onChange={x => setQ(x.target.value)} /></label>
        <label className="od-date"><span className="sr">Order date</span><select value={d} onChange={x => setD(x.target.value)}>{DATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <div className="od-tabs" role="group" aria-label="Order status">{FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
      </div>}
      {!os && !e ? <div className="ck-skel" aria-busy="true"><i /><i /></div> : os && !os.length ? (
        <div className="cx-empty"><span className="cx-empty-i" aria-hidden="true"><OrdersIco size={38} /></span><h2 className="cx-h">No orders <em>yet</em></h2><p>Your orders will appear here after checkout.</p><a className="btn btn-p" href="/products">Explore Products</a></div>
      ) : os && !list.length ? <p className="acx-empty">No orders match these filters.</p> : (
        <ul className="od-list">{list.map(o => {
          const pieces = o.items.reduce((s, i) => s + i.qty, 0), N = encodeURIComponent(o.number);
          return (
            <li key={o.number} className="od">
              <div className="od-h"><span><b>{o.number}</b><small>Placed {date(o.placedAt)}</small></span>
                <span className="od-pills"><span className={`pill st-${GROUP[o.status] || o.status.toLowerCase()}`}>{STATUS_L[o.status]}</span><span className={`pill ${payCls(o)}`}>{payText(o)}</span></span></div>
              <div className="od-b">
                <div className="od-th">{o.items.slice(0, 4).map((i, k) => <img key={k} {...(i.customId ? { src: previewUrl(i.customId) } : linePic(i.slug, i.colour, i.size, "52px"))} alt="" loading="lazy" />)}{o.items.length > 4 && <span>+{o.items.length - 4}</span>}</div>
                <div className="od-names">{o.items.slice(0, 3).map((i, k) => <span key={k}>{i.name} <small>· {sizeDot(i.size)}{pcs(i.qty)}</small></span>)}{o.items.length > 3 && <small>and {o.items.length - 3} more</small>}</div>
                <div className="od-tot"><small>{pcs(pieces)}</small><b>{money(o.total)}</b><small><CalIco size={15} />{etaOf(o) || "Delivery date confirmed after processing"}</small></div>
              </div>
              <div className="od-acts">
                <a className="btn btn-o btn-sm" href={`/account/orders/${N}`}>View Details</a>
                {o.status !== "CANCELLED" && <a className="btn btn-o btn-sm" href={`/account/orders/${N}/track`}>Track Order</a>}
                {o.invoice && <a className="btn btn-t" href={apiUrl(`orders/${N}/invoice.pdf`)} target="_blank" rel="noopener"><DownloadIco size={17} />Invoice</a>}
                <button className="btn btn-p btn-sm" type="button" onClick={() => buyAgain(o)}>Buy Again</button>
              </div>
            </li>);
        })}</ul>
      )}
    </>
  );
}

function useOrder(number) {
  const [o, setO] = useState(null), [e, setE] = useState(null);
  useEffect(() => { api(`orders/${encodeURIComponent(number)}`).then(r => setO(r.order)).catch(x => setE(x.message)); }, [number]);
  return [o, e];
}
const Back = () => <a className="ck-back" href="/account/orders" onClick={upLink}><ChevLeft size={18} />All orders</a>;
const Support = ({ number }) => (
  <div className="od-sup"><SupportIco size={22} /><span><b>Need help with this order?</b><small>Call <a href={TEL}>{PHONE}</a> or email <a href={`mailto:${EMAIL}?subject=${encodeURIComponent("Order " + number)}`}>{EMAIL}</a>, quoting {number}.</small></span></div>
);
const Addr = ({ a }) => <p className="addr">{a.name}{a.company ? `, ${a.company}` : ""}<br />{addrText(a)}{a.country && a.country !== "India" ? `, ${a.country}` : ""}<br />Mobile {a.phone}{a.gstin ? <><br />GSTIN {a.gstin}</> : null}</p>;

/* ---------- Order details (the prices saved with the order, never today's) ---------- */
function OrderDetail({ number }) {
  const { toast } = useStore();
  const [o, e] = useOrder(number);
  if (e) return <><Back /><div className="form-msg err" role="alert">{e}</div></>;
  if (!o) return <><Back /><div className="ck-skel" aria-busy="true"><i /><i /></div></>;
  const N = encodeURIComponent(o.number);
  return (
    <>
      <Back />
      <div className="acx-row"><h1 className="acx-h">Order <em>{o.number}</em></h1><span className="od-pills"><span className={`pill st-${GROUP[o.status] || o.status.toLowerCase()}`}>{STATUS_L[o.status]}</span><span className={`pill ${payCls(o)}`}>{payText(o)}</span></span></div>
      <p className="od-meta">Placed {when(o.placedAt)}{o.paymentReference && <> · Payment ref {o.paymentReference}</>}</p>
      <div className="acx-card">
        <ul className="ck-items big">{o.items.map((i, k) => <li key={k}><img {...(i.customId ? { src: previewUrl(i.customId) } : linePic(i.slug, i.colour, i.size, "64px"))} alt="" loading="lazy" />
          <span><b>{byId(i.slug) ? <a href={`/products/${i.slug}`}>{i.name}</a> : i.name}</b><small>{sizeDot(i.size)}{i.colour}{i.custom ? " · custom printed" : ""}</small>{i.design && <small>{designText(i.design)}</small>}
            <small>{pcs(i.qty)}{i.sample && <> <span className="sample">SAMPLE</span></>}</small></span><b>{money(i.total)}</b></li>)}</ul>
        <dl className="sum-l">
          <div><dt>Items</dt><dd>{money(o.subtotal)}</dd></div>
          {o.discount > 0 && <div><dt>Discount</dt><dd>−{money(o.discount)}</dd></div>}
          <div><dt>Delivery</dt><dd className={!o.freightPending && !o.shipping ? "free" : undefined}>{o.freightPending ? "To be confirmed" : o.shipping ? money(o.shipping) : "Free delivery"}</dd></div>
          {o.taxAdded > 0 ? <div><dt>GST</dt><dd>{money(o.taxAdded)}</dd></div> : o.tax > 0 ? <div><dt>GST (included in prices)</dt><dd>{money(o.tax)}</dd></div> : null}
          {!!o.roundOff && <div><dt>Round off</dt><dd>{money(o.roundOff)}</dd></div>}
        </dl>
        <div className="sum-tot"><span>Grand Total</span><b>{money(o.total)}</b></div>
        <p className="sum-d"><CalIco size={20} /><span><small>Estimated delivery</small><b>{etaOf(o) || "Confirmed after order processing"}</b></span></p>
      </div>
      <div className="od-addr"><div className="acx-card"><h2>Shipping address</h2><Addr a={o.shippingAddress} /></div><div className="acx-card"><h2>Billing address</h2><Addr a={o.billingAddress} />{o.gstin && <p>GSTIN for invoice: {o.gstin}</p>}</div></div>
      <div className="od-acts">
        {o.invoice ? <a className="btn btn-o" href={apiUrl(`orders/${N}/invoice.pdf`)} target="_blank" rel="noopener" onClick={() => toast(o.invoice.number, "Invoice downloaded")}><DownloadIco size={19} />Download Invoice</a>
          : <span className="acx-empty">The invoice appears here once PAPYRON issues it.</span>}
        {o.status !== "CANCELLED" && <a className="btn btn-p" href={`/account/orders/${N}/track`}>Track Order</a>}
      </div>
      <Support number={o.number} />
    </>
  );
}

/* ---------- Wishlist ---------- */
function Wishlist() {
  const { wish } = useStore();
  const list = wish.map(byId).filter(Boolean);
  return (
    <><h1 className="acx-h">My <em>Wishlist</em></h1>
      {list.length ? <div className="pgrid">{list.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}</div>
        : <div className="cx-empty"><span className="cx-empty-i" aria-hidden="true"><Heart size={34} w={1.6} /></span><p>Nothing saved yet — tap the heart on a product to keep it here.</p><a className="btn btn-p" href="/products">Explore Products</a></div>}
    </>
  );
}
