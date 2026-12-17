import { useEffect, useState } from "react";
import { api, apiUrl } from "../api.js";
import { byId, inr, inr2 } from "../data.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { useStore } from "../store.jsx";
import { Field, Msg, useForm } from "./Auth.jsx";
import { AddressFields, checkAddr, EMPTY_ADDR, placedNow } from "./Checkout.jsx";

/* My account: profile, orders (with tracking and invoices), addresses, saved list. Customers sign in with email codes, so there is no password here. */
const TABS = [["", "Profile"], ["orders", "Orders"], ["addresses", "Addresses"], ["wishlist", "Saved"]];
export const STATUS_L = { PENDING: "Received", CONFIRMED: "Confirmed", PROCESSING: "Being prepared", PACKED: "Packed", SHIPPED: "Shipped", DELIVERED: "Delivered", CANCELLED: "Cancelled" };
export const PAY_L = { UNPAID: "Not paid yet", PENDING: "Payment pending", PAID: "Paid", FAILED: "Payment failed", REFUNDED: "Refunded", COD: "Pay on delivery", BANK_TRANSFER: "Bank transfer", RAZORPAY: "Online (Razorpay)" };
const date = d => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function AccountView({ on, tab = "", sub, n }) {
  const { user, authReady, logout } = useStore();
  useEffect(() => { if (on && authReady && !user) location.replace("#/login"); }, [on, authReady, user]);
  const t = TABS.some(([k]) => k === tab) ? tab : "";
  return (
    <section className={on ? "on" : undefined} id="v-account" aria-label="My account"><div className="page wrap">
      {on && user && <div className="acct">
        <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>My account</span></nav>
        <div className="acct-h"><div><span className="kicker">My account</span><h1 className="pt">Hello{user.name ? `, ${user.name.split(" ")[0]}` : ""}</h1></div>
          <button className="btn btn-o btn-sm" type="button" onClick={async () => { await logout(); location.hash = "#/"; }}>Log out</button></div>
        <nav className="acct-tabs" aria-label="Account sections">
          {TABS.map(([k, l]) => <a key={k} href={`#/account${k ? "/" + k : ""}`} aria-current={t === k ? "page" : undefined}>{l}</a>)}
        </nav>
        <div className="acct-body" key={`${t}-${sub}-${n}`}>
          {t === "" && <Profile />}
          {t === "orders" && (sub ? <OrderDetail number={sub} /> : <Orders />)}
          {t === "addresses" && <Addresses />}
          {t === "wishlist" && <Wishlist />}
        </div>
      </div>}
    </div></section>
  );
}

function Profile() {
  const { user, setUser, toast } = useStore();
  const { f, err, setErr, msg, setMsg, busy, bind, run } = useForm({ name: user.name, phone: user.phone });
  const save = async e => {
    e.preventDefault();
    if (!f.name.trim()) { setErr({ name: "Please enter your name." }); return; }
    if (f.phone && !/^[+0-9 ()-]{8,20}$/.test(f.phone.trim())) { setErr({ phone: "Please enter a valid phone number." }); return; }
    const r = await run(() => api("account/profile", { method: "PATCH", body: f }));
    if (r) { setUser(r.user); setMsg({ kind: "ok", text: "Saved." }); }
  };
  const resend = async () => {
    try { const r = await api("auth/resend-verification", { method: "POST" });
      toast(r.emailStatus === "SENT" ? `Check ${user.email} for the link.` : "Email sending isn't set up on this website yet.", r.emailStatus === "SENT" ? "Confirmation email sent" : "Email not sent", r.emailStatus === "SENT" ? undefined : "err"); }
    catch (e) { toast(e.message, "Couldn't send", "err"); }
  };
  return (
    <form className="acct-card" noValidate onSubmit={save}>
      <h2>Profile</h2>
      <p className="acct-mail">{user.email} · {user.emailVerified ? <span className="pill ok">Email confirmed</span> : <><span className="pill warn">Email not confirmed</span> <button type="button" className="btn btn-t" onClick={resend}>Send confirmation link</button></>}</p>
      <Msg m={msg} />
      <Field id="pf-n" label="Full name" autoComplete="name" error={err.name} {...bind("name")} />
      <Field id="pf-p" label="Phone" type="tel" autoComplete="tel" inputMode="tel" error={err.phone} {...bind("phone")} />
      <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}

function Orders() {
  const [os, setOs] = useState(null), [e, setE] = useState(null);
  useEffect(() => { placedNow.number = null; api("orders").then(r => setOs(r.orders)).catch(x => setE(x.message)); }, []);
  if (e) return <div className="form-msg err" role="alert">{e}</div>;
  if (!os) return <p>Loading…</p>;
  if (!os.length) return <div className="acct-card"><h2>Orders</h2><p className="empty">No orders yet.</p><a className="btn btn-p" href="#/products">See all products</a></div>;
  return (
    <div className="acct-list">
      {os.map(o => <a key={o.number} className="ord-row" href={`#/account/orders/${encodeURIComponent(o.number)}`}>
        <span><b>{o.number}</b><small>{date(o.placedAt)} · {o.items.length} item{o.items.length === 1 ? "" : "s"}</small></span>
        <span className={`pill st-${o.status.toLowerCase()}`}>{STATUS_L[o.status]}</span>
        <b>{inr(o.total)}</b></a>)}
    </div>
  );
}

const STEPS = ["PENDING", "CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"];
function OrderDetail({ number }) {
  const { confirm, toast } = useStore();
  const [o, setO] = useState(null), [e, setE] = useState(null);
  /* "thank you" banner right after checkout (cleared when the customer leaves this order) */
  const placed = placedNow.number === number;
  useEffect(() => { api(`orders/${encodeURIComponent(number)}`).then(r => setO(r.order)).catch(x => setE(x.message)); }, [number]);
  if (e) return <div className="form-msg err" role="alert">{e} <a href="#/account/orders">Back to orders</a></div>;
  if (!o) return <p>Loading…</p>;
  const at = STEPS.indexOf(o.status === "PROCESSING" ? "CONFIRMED" : o.status);
  const cancel = async () => {
    if (!(await confirm({ title: `Cancel order ${o.number}?`, body: "This can't be undone. You can place a new order any time.", ok: "Cancel order", cancel: "Keep order", danger: true }))) return;
    try { const r = await api(`orders/${encodeURIComponent(o.number)}/cancel`, { method: "POST" }); setO(r.order); toast(o.number, "Order cancelled"); }
    catch (x) { toast(x.message, "Couldn't cancel", "err"); }
  };
  const A = a => <p className="addr">{a.name}<br />{a.line1}{a.line2 && <><br />{a.line2}</>}<br />{a.city}, {a.state} {a.pincode}<br />{a.phone}</p>;
  return (
    <div className="acct-card ord">
      <a className="btn btn-t back" href="#/account/orders">← All orders</a>
      {placed && <div className="form-msg ok" role="status"><b>Thank you — your order is placed.</b> We'll confirm it and the delivery cost with you shortly.</div>}
      <div className="ord-h"><h2>Order {o.number}</h2><span className={`pill st-${o.status.toLowerCase()}`}>{STATUS_L[o.status]}</span></div>
      <p className="ord-meta">Placed {date(o.placedAt)} · {PAY_L[o.paymentMethod]} · {PAY_L[o.paymentStatus]}</p>
      {o.status !== "CANCELLED" && <ol className="track" aria-label="Order progress">
        {STEPS.map((s, i) => <li key={s} className={i <= at ? "done" : undefined} aria-current={i === at ? "step" : undefined}><i aria-hidden="true" /><span>{STATUS_L[s]}</span></li>)}
      </ol>}
      {(o.tracking.number || o.tracking.url) && <p className="ord-track">Tracking: {o.tracking.carrier} {o.tracking.number} {o.tracking.url && <a href={o.tracking.url} target="_blank" rel="noopener noreferrer">Track parcel →</a>}</p>}
      <ul className="ord-items">{o.items.map((i, k) => { const p = byId(i.slug); return (
        <li key={k}><span><b>{p ? <a href={`#/product/${i.slug}`}>{i.name}</a> : i.name}</b><small>{i.size} · {i.colour}{i.custom ? " · with logo" : ""}</small>
          <small>{i.qty.toLocaleString("en-IN")} pcs × {inr2(i.unit)}{i.sample && <> <span className="sample">SAMPLE</span></>}</small></span><b>{inr(i.total)}</b></li>); })}</ul>
      <div className="co-tot big"><span>Total</span><b>{inr(o.total)}</b></div>
      <p className="co-fine">Delivery cost is confirmed with you before dispatch.{o.containsSample ? " SAMPLE prices are confirmed before dispatch too." : ""}</p>
      <div className="ord-addr"><div><h3>Delivery address</h3>{A(o.shippingAddress)}</div><div><h3>Billing address</h3>{A(o.billingAddress)}{o.gstin && <p>GSTIN {o.gstin}</p>}</div></div>
      {o.history.length > 0 && <><h3>History</h3><ul className="ord-hist">{o.history.map((h, k) => <li key={k}><b>{STATUS_L[h.status]}</b> · {new Date(h.at).toLocaleString("en-IN")}{h.note && <> — {h.note}</>}</li>)}</ul></>}
      <div className="ord-acts">
        {o.invoice ? <a className="btn btn-p btn-sm" href={apiUrl(`orders/${encodeURIComponent(o.number)}/invoice.pdf`)} target="_blank" rel="noopener">Download invoice {o.invoice.number}</a>
          : <span className="co-fine">The invoice appears here once it is issued.</span>}
        {o.status === "PENDING" && o.paymentStatus !== "PAID" && <button className="btn btn-o btn-sm" type="button" onClick={cancel}>Cancel order</button>}
      </div>
    </div>
  );
}

function Addresses() {
  const { confirm, toast } = useStore();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);           /* null | "new" | address */
  const [a, setA] = useState(EMPTY_ADDR);
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState(null);
  const load = () => api("account/addresses").then(r => setList(r.addresses)).catch(x => setMsg({ kind: "err", text: x.message }));
  useEffect(() => { load(); }, []);
  const open = x => { setEdit(x); setA(x === "new" ? EMPTY_ADDR : { ...EMPTY_ADDR, ...x }); setErr({}); setMsg(null); };
  const save = async e => {
    e.preventDefault();
    const er = checkAddr(a); setErr(er); if (Object.keys(er).length) return;
    const { id, ...body } = a;
    try { await api(edit === "new" ? "account/addresses" : `account/addresses/${id}`, { method: edit === "new" ? "POST" : "PUT", body }); setEdit(null); toast("Address saved."); load(); }
    catch (x) { setMsg({ kind: "err", text: x.message }); }
  };
  const del = async x => {
    if (!(await confirm({ title: "Delete this address?", body: `${x.name}, ${x.line1}, ${x.city}`, ok: "Delete", danger: true }))) return;
    try { await api(`account/addresses/${x.id}`, { method: "DELETE" }); toast("Address deleted."); load(); } catch (y) { toast(y.message, "Couldn't delete", "err"); }
  };
  const makeDefault = async x => { try { const { id, ...body } = x; await api(`account/addresses/${id}`, { method: "PUT", body: { ...body, isDefault: true } }); load(); } catch (y) { toast(y.message, "Couldn't save", "err"); } };
  if (edit) return (
    <form className="acct-card" noValidate onSubmit={save}>
      <h2>{edit === "new" ? "New address" : "Edit address"}</h2><Msg m={msg} />
      <Field id="ad-l" label="Label (optional, e.g. Shop, Warehouse)" value={a.label} onChange={e => setA({ ...a, label: e.target.value })} />
      <AddressFields a={a} set={setA} err={err} idp="ad" />
      <div className="ord-acts"><button className="btn btn-p" type="submit">Save address</button><button className="btn btn-o" type="button" onClick={() => setEdit(null)}>Cancel</button></div>
    </form>
  );
  return (
    <div className="acct-card"><h2>Addresses</h2><Msg m={msg} />
      {!list ? <p>Loading…</p> : !list.length ? <p className="empty">No saved addresses yet.</p> :
        <ul className="addr-list">{list.map(x => <li key={x.id}><p><b>{x.name}{x.label ? ` · ${x.label}` : ""}</b>{x.isDefault && <span className="pill ok">Default</span>}<br />{x.line1}{x.line2 && `, ${x.line2}`}, {x.city}, {x.state} {x.pincode}<br />{x.phone}{x.gstin && ` · GSTIN ${x.gstin}`}</p>
          <div className="ord-acts"><button className="btn btn-o btn-sm" type="button" onClick={() => open(x)}>Edit</button>{!x.isDefault && <button className="btn btn-t" type="button" onClick={() => makeDefault(x)}>Make default</button>}<button className="btn btn-t danger" type="button" onClick={() => del(x)}>Delete</button></div></li>)}</ul>}
      <button className="btn btn-p" type="button" onClick={() => open("new")}>Add an address</button>
    </div>
  );
}

function Wishlist() {
  const { wish } = useStore();
  const list = wish.map(byId).filter(Boolean);
  return (
    <div><h2 className="acct-h2">Saved products</h2>
      {list.length ? <div className="pgrid">{list.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}</div> : <div className="acct-card"><p className="empty">Nothing saved yet — tap the heart on a product to keep it here.</p><a className="btn btn-p" href="#/products">See all products</a></div>}
    </div>
  );
}

