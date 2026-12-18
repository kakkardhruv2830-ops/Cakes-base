import { useEffect, useState } from "react";
import { account } from "../api.js";
import { rupees } from "../data.js";
import { AddressBook, LoginGate } from "../components/Account.jsx";
import { useStore } from "../store.jsx";

/* #/account: log in, profile, saved addresses (add / edit / delete / default) and past orders */
const OST = { pending_payment: "Awaiting payment", paid: "Confirmed", processing: "Being made", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };
const day = iso => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function AccountPage({ on }) {
  const { user, setUser, logout, toast } = useStore();
  const [orders, setOrders] = useState(null);
  const [p, setP] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!on || !user) { setOrders(null); return; }
    setP({ name: user.name, phone: user.phone });
    account.orders().then(r => setOrders(r.items), () => setOrders([]));
  }, [on, user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!on) return <section aria-label="My account" />;
  const saveProfile = async e => {
    e.preventDefault();
    setSaving(true);
    try { setUser(await account.update(p)); toast("Details saved"); } catch (x) { toast(x.message); } finally { setSaving(false); }
  };
  return (
    <section className="on" id="v-account" aria-label="My account"><div className="page wrap">
      <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>My account</span></nav>
      <h1 className="pt">My account</h1>
      {user === undefined ? <p className="hint">Loading…</p>
      : !user ? <LoginGate text="Please log in to see your orders and saved addresses." />
      : <div className="acc-grid">
        <div className="co-box">
          <h2 className="h3">Your details</h2>
          <p className="acc-email">{user.email} <button type="button" className="linkish" onClick={() => { location.hash = "#/"; setTimeout(logout); }}>Log out</button></p>
          {p && <form className="q" onSubmit={saveProfile}>
            <div className="co-row">
              <div><label htmlFor="acN">Name</label><input id="acN" autoComplete="name" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></div>
              <div><label htmlFor="acP">Phone</label><input id="acP" type="tel" inputMode="tel" autoComplete="tel" value={p.phone} onChange={e => setP({ ...p, phone: e.target.value })} /></div>
            </div>
            <button className="btn btn-o" type="submit" disabled={saving}>{saving ? "Saving…" : "Save details"}</button>
          </form>}
        </div>
        <div className="co-box">
          <h2 className="h3">Saved addresses</h2>
          <AddressBook />
        </div>
        <div className="co-box acc-orders">
          <h2 className="h3">Your orders</h2>
          {!orders ? <p className="hint">Loading…</p> : !orders.length ? <p className="hint">No orders yet. <a href="#/products">Browse products</a></p> :
          <ul className="adm-rows">{orders.map(o => (
            <li key={o.ref}><a className="adm-row" href={`#/order/${o.ref}/${o.token}`}>
              <span className="r1"><b>{o.ref}</b><i className={`adm-st o-${o.status}`}>{OST[o.status] || o.status}</i></span>
              <span className="r2">{day(o.createdAt)} · {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {rupees(o.total)}{o.invoiceNo ? ` · invoice ${o.invoiceNo}` : ""}</span>
              <span className="r3">{o.status === "pending_payment" ? "Pay or check payment →" : o.invoiceNo ? "View invoice →" : "View order →"}</span>
            </a></li>))}</ul>}
        </div>
      </div>}
    </div></section>
  );
}
