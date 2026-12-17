import { useState } from "react";
import { dd, dt, fileUrl, L, Loading, PageHead, rs, Status, useAdmin, useLoad } from "../AdminApp.jsx";
import { DateRange } from "./Overview.jsx";

const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED"];
const PAYS = ["UNPAID", "PENDING", "PAID", "FAILED", "REFUNDED"];

export function Orders() {
  const init = new URLSearchParams(location.search);
  const [f, setF] = useState({ q: "", status: init.get("status") || "", payment: "", from: "", to: "", page: 1 });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "")).toString();
  const [d, , e] = useLoad(`orders?${qs}`, [qs]);
  const set = p => setF({ ...f, ...p, page: p.page || 1 });
  return (
    <div className="ad-page">
      <PageHead title="Orders"><a className="ad-btn ghost" href={fileUrl(`orders/export.csv?${qs}`)}>Export CSV</a></PageHead>
      <div className="ad-filters">
        <input type="search" placeholder="Order no., email or name" aria-label="Search orders" value={f.q} onChange={x => set({ q: x.target.value })} />
        <select aria-label="Status" value={f.status} onChange={x => set({ status: x.target.value })}><option value="">All statuses</option>{STATUSES.map(s => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select>
        <select aria-label="Payment" value={f.payment} onChange={x => set({ payment: x.target.value })}><option value="">All payments</option>{PAYS.map(s => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select>
      </div>
      <DateRange v={{ from: f.from, to: f.to }} set={r => set(r)} />
      {!d ? <Loading e={e} /> : <>
        <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Payment</th><th>Invoice</th></tr></thead><tbody>
          {d.orders.map(o => <tr key={o.id}><td><L to={`/orders/${o.id}`}>{o.number}</L><small>{dt(o.placedAt)} · {o.items} item{o.items === 1 ? "" : "s"}</small></td>
            <td>{o.customer}<small>{o.email}</small></td><td>{rs(o.total)}{o.containsSample && <small>incl. SAMPLE prices</small>}</td><td><Status s={o.status} /></td>
            <td><Status s={o.paymentStatus} /><small>{o.paymentMethod.replace("_", " ")}</small></td><td>{o.invoice || "—"}</td></tr>)}</tbody></table></div>
        {!d.orders.length && <p className="ad-muted">No orders match.</p>}
        {d.pages > 1 && <div className="ad-pager"><button className="ad-btn ghost sm" disabled={d.page <= 1} onClick={() => setF({ ...f, page: d.page - 1 })}>← Newer</button><span>Page {d.page} of {d.pages} · {d.total} orders</span>
          <button className="ad-btn ghost sm" disabled={d.page >= d.pages} onClick={() => setF({ ...f, page: d.page + 1 })}>Older →</button></div>}
      </>}
    </div>
  );
}

export function OrderDetail({ id }) {
  const { call, notify, confirm, can } = useAdmin();
  const [d, reload, e] = useLoad(`orders/${id}`);
  const [st, setSt] = useState({ status: "", note: "" });
  const [note, setNote] = useState("");
  const [tr, setTr] = useState(null);
  const [to, setTo] = useState("");
  if (!d) return <Loading e={e} />;
  const o = d.order, edit = can("orders:write"), inv = can("invoices:write");
  const track = tr || o.tracking;
  const A = a => <p className="ad-addr">{a.name}<br />{a.line1}{a.line2 && <>, {a.line2}</>}<br />{a.city}, {a.state} {a.pincode}<br />{a.phone}</p>;
  const mailNote = s => s === "SENT" ? "Customer emailed." : s === "NOT_CONFIGURED" ? "No email sent — SMTP isn't configured." : s === "FAILED" ? "The email failed to send." : "";

  const changeStatus = async ev => {
    ev.preventDefault(); if (!st.status) return notify("Choose the new status.", "err");
    if (!(await confirm({ title: `Mark ${o.number} as ${st.status.toLowerCase()}?`, body: st.status === "CANCELLED" ? "Any stock taken by this order is put back. The customer is notified by email (if email is set up)." : "The customer is notified by email (if email is set up).", ok: "Update status", danger: st.status === "CANCELLED" }))) return;
    try { const r = await call(`orders/${id}/status`, { method: "POST", body: st }); notify(`Status updated. ${mailNote(r.emailStatus)}`, r.emailStatus === "SENT" ? "ok" : "err"); setSt({ status: "", note: "" }); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const setPay = async s => {
    if (!(await confirm({ title: `Mark payment as ${s.toLowerCase()}?`, body: "Only do this once you have checked your bank/cash records.", ok: "Confirm" }))) return;
    try { await call(`orders/${id}/payment`, { method: "POST", body: { paymentStatus: s } }); notify("Payment status updated."); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const addNote = async ev => { ev.preventDefault(); try { await call(`orders/${id}/notes`, { method: "POST", body: { body: note } }); setNote(""); notify("Note added."); reload(); } catch (x) { notify(x.message, "err"); } };
  const saveTrack = async ev => { ev.preventDefault(); try { await call(`orders/${id}/tracking`, { method: "PUT", body: track }); setTr(null); notify("Tracking saved."); reload(); } catch (x) { notify(x.message, "err"); } };
  const issue = async () => {
    if (!(await confirm({ title: "Issue an invoice?", body: <><p>This takes the next invoice number and freezes the invoice as it is now. It can't be undone.</p>{o.containsSample && <p><b>This order contains SAMPLE prices.</b> Confirm the final prices first.</p>}</>, ok: "Issue invoice" }))) return;
    try { await call(`orders/${id}/invoice`, { method: "POST" }); notify("Invoice issued."); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const send = async () => {
    const addr = (to || o.email).trim();
    if (!(await confirm({ title: "Email this invoice?", body: <p>Invoice <b>{o.invoice.number}</b> (PDF) will be sent to <b>{addr}</b>.</p>, ok: "Send email" }))) return;
    try { const r = await call(`invoices/${o.invoice.id}/send`, { method: "POST", body: { to: addr } }); notify(r.status === "SENT" ? `Invoice sent to ${addr}.` : r.status === "NOT_CONFIGURED" ? "Not sent: email (SMTP) isn't configured on the server." : `Not sent: ${r.error || "the email failed"}.`, r.status === "SENT" ? "ok" : "err"); reload(); }
    catch (x) { notify(x.message, "err"); }
  };
  return (
    <div className="ad-page">
      <PageHead title={`Order ${o.number}`} back="/orders"><Status s={o.status} /><Status s={o.paymentStatus} /></PageHead>
      <p className="ad-muted">Placed {dt(o.placedAt)} by <L to={`/customers/${o.customerId}`}>{o.customer || o.email}</L> · {o.email}{o.phone && ` · ${o.phone}`} · {o.paymentMethod.replace("_", " ")}</p>
      {o.containsSample && <p className="ad-warn">This order contains SAMPLE prices. Confirm final prices with the customer before dispatch.</p>}
      <div className="ad-two">
        <section className="ad-card"><h2>Items</h2>
          <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>
            {o.items.map((i, k) => <tr key={k}><td>{i.name}<small>{i.size} · {i.colour}{i.custom && " · WITH LOGO"} · {i.sku}{i.sample && " · SAMPLE"}</small></td><td>{i.qty.toLocaleString("en-IN")}</td><td>{rs(i.unit)}</td><td>{rs(i.total)}</td></tr>)}
            <tr><th colSpan="3">Total</th><th>{rs(o.total)}</th></tr></tbody></table></div>
          {o.note && <p><b>Customer note:</b> {o.note}</p>}
          <div className="ad-two tight"><div><h3>Ship to</h3>{A(o.shippingAddress)}</div><div><h3>Bill to</h3>{A(o.billingAddress)}{o.gstin && <p>GSTIN {o.gstin}</p>}</div></div>
        </section>
        <div>
          {edit && o.next.length > 0 && <form className="ad-card ad-form" onSubmit={changeStatus}><h2>Update status</h2>
            <label>New status<select value={st.status} onChange={x => setSt({ ...st, status: x.target.value })}><option value="">Choose…</option>{o.next.map(s => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select></label>
            <label>Message to the customer (optional)<input value={st.note} onChange={x => setSt({ ...st, note: x.target.value })} /></label>
            <button className="ad-btn" type="submit">Update</button></form>}
          {edit && <section className="ad-card"><h2>Payment</h2><p>{o.paymentMethod.replace("_", " ")} · <Status s={o.paymentStatus} /></p>
            <div className="ad-chips">{PAYS.filter(s => s !== o.paymentStatus).map(s => <button key={s} type="button" className="ad-chip" onClick={() => setPay(s)}>Mark {s.toLowerCase()}</button>)}</div>
            {o.payments.map((p, k) => <p key={k} className="ad-muted">{p.provider} {p.providerPaymentId} · {rs(p.amount)} · {p.status} · {dt(p.at)}</p>)}</section>}
          {edit && <form className="ad-card ad-form" onSubmit={saveTrack}><h2>Tracking</h2>
            <label>Courier<input value={track.carrier} onChange={x => setTr({ ...track, carrier: x.target.value })} /></label>
            <label>Tracking number<input value={track.number} onChange={x => setTr({ ...track, number: x.target.value })} /></label>
            <label>Tracking link<input type="url" value={track.url} placeholder="https://" onChange={x => setTr({ ...track, url: x.target.value })} /></label>
            <button className="ad-btn ghost" type="submit">Save tracking</button></form>}
          <section className="ad-card"><h2>Invoice</h2>
            {o.invoice ? <>
              <p><b>{o.invoice.number}</b> · issued {dd(o.invoice.issuedAt)}{o.invoice.sentAt && ` · emailed to ${o.invoice.sentTo} ${dt(o.invoice.sentAt)}`}{o.invoice.emailStatus && o.invoice.emailStatus !== "SENT" && ` · last email: ${o.invoice.emailStatus.toLowerCase().replace("_", " ")}`}</p>
              <div className="ad-chips"><a className="ad-btn ghost sm" href={fileUrl(`invoices/${o.invoice.id}/pdf`)} target="_blank" rel="noopener">Preview PDF</a><a className="ad-btn ghost sm" href={fileUrl(`invoices/${o.invoice.id}/pdf?download=1`)}>Download</a></div>
              {inv && <div className="ad-form"><label>Send to<input type="email" value={to} placeholder={o.email} onChange={x => setTo(x.target.value)} /></label><button className="ad-btn" type="button" onClick={send}>Email invoice…</button></div>}
            </> : inv && o.status !== "CANCELLED" ? <button className="ad-btn" type="button" onClick={issue}>Issue invoice…</button> : <p className="ad-muted">No invoice.</p>}
          </section>
        </div>
      </div>
      <div className="ad-two">
        <section className="ad-card"><h2>History</h2><ul className="ad-ul">{o.history.map((h, k) => <li key={k}><Status s={h.status} /> {dt(h.at)}{h.by && ` · ${h.by}`}{h.note && ` — ${h.note}`}</li>)}</ul></section>
        <section className="ad-card"><h2>Internal notes</h2><p className="ad-muted">Only admins see these.</p>
          {edit && <form className="ad-form" onSubmit={addNote}><textarea aria-label="New note" value={note} onChange={x => setNote(x.target.value)} /><button className="ad-btn ghost" type="submit">Add note</button></form>}
          <ul className="ad-ul">{o.notes.map(n => <li key={n.id}><small>{dt(n.at)} · {n.by}</small>{n.body}</li>)}</ul></section>
      </div>
    </div>
  );
}

export function Customers() {
  const [q, setQ] = useState("");
  const [d, , e] = useLoad(`customers?q=${encodeURIComponent(q)}`, [q]);
  return (
    <div className="ad-page"><PageHead title="Customers" />
      <div className="ad-filters"><input type="search" placeholder="Name, email or phone" aria-label="Search customers" value={q} onChange={x => setQ(x.target.value)} /></div>
      {!d ? <Loading e={e} /> : <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Customer</th><th>Orders</th><th>Spent</th><th>Joined</th><th>Email</th></tr></thead><tbody>
        {d.customers.map(c => <tr key={c.id} className={c.disabled ? "off" : undefined}><td><L to={`/customers/${c.id}`}>{c.name || c.email}</L><small>{c.email}{c.phone && ` · ${c.phone}`}</small></td>
          <td>{c.orders}</td><td>{rs(c.spent)}</td><td>{dd(c.createdAt)}</td><td>{c.verified ? "confirmed" : "not confirmed"}{c.disabled && " · disabled"}</td></tr>)}</tbody></table>
        {!d.customers.length && <p className="ad-muted">No customers yet.</p>}</div>}
    </div>
  );
}

export function CustomerDetail({ id }) {
  const { call, notify, confirm, can } = useAdmin();
  const [d, reload, e] = useLoad(`customers/${id}`);
  if (!d) return <Loading e={e} />;
  const c = d.customer, edit = can("customers:write");
  const upd = async (body, q) => { if (q && !(await confirm(q))) return; try { await call(`customers/${id}`, { method: "POST", body }); notify("Saved."); reload(); } catch (x) { notify(x.message, "err"); } };
  return (
    <div className="ad-page"><PageHead title={c.name || c.email} back="/customers" />
      <section className="ad-card"><p>{c.email} · {c.phone || "no phone"} · joined {dd(c.createdAt)} · last sign-in {dt(c.lastLoginAt)}</p>
        <p>Email {c.verified ? "confirmed" : "not confirmed"}{c.disabled && " · account disabled"}</p>
        {edit && <div className="ad-chips">
          {!c.verified && <button className="ad-btn ghost sm" type="button" onClick={() => upd({ verified: true }, { title: "Mark email as confirmed?", body: "Only do this if you have confirmed the address another way (e.g. by phone).", ok: "Mark confirmed" })}>Mark email confirmed</button>}
          <button className="ad-btn ghost sm danger-t" type="button" onClick={() => upd({ disabled: !c.disabled }, c.disabled ? null : { title: "Disable this account?", body: "The customer is signed out and can't sign in. Orders are kept.", ok: "Disable", danger: true })}>{c.disabled ? "Enable account" : "Disable account"}</button></div>}</section>
      <section className="ad-card"><h2>Orders</h2>{c.orders.length ? <div className="ad-scroll"><table className="ad-t"><tbody>{c.orders.map(o => <tr key={o.id}><td><L to={`/orders/${o.id}`}>{o.number}</L><small>{dt(o.placedAt)}</small></td><td>{rs(o.total)}</td><td><Status s={o.status} /></td></tr>)}</tbody></table></div> : <p className="ad-muted">No orders.</p>}</section>
      <section className="ad-card"><h2>Addresses</h2>{c.addresses.length ? c.addresses.map(a => <p key={a.id} className="ad-addr">{a.name} · {a.line1}{a.line2 && `, ${a.line2}`}, {a.city}, {a.state} {a.pincode} · {a.phone}{a.gstin && ` · GSTIN ${a.gstin}`}</p>) : <p className="ad-muted">None saved.</p>}</section>
    </div>
  );
}

export function Invoices() {
  const [r, setR] = useState({ from: "", to: "" });
  const [d, , e] = useLoad(`invoices?${new URLSearchParams(Object.entries(r).filter(([, v]) => v))}`, [r.from, r.to]);
  return (
    <div className="ad-page"><PageHead title="Invoices" />
      <DateRange v={r} set={setR} />
      {!d ? <Loading e={e} /> : <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Invoice</th><th>Order</th><th>Total</th><th>Emailed</th><th></th></tr></thead><tbody>
        {d.invoices.map(i => <tr key={i.id}><td>{i.number}<small>{dd(i.issuedAt)}</small></td><td><L to={`/orders/${i.orderId}`}>{i.order}</L><small>{i.email}</small></td><td>{rs(i.total)}</td>
          <td>{i.sentAt ? `${dd(i.sentAt)} · ${i.sentTo}` : i.emailStatus ? i.emailStatus.toLowerCase().replace("_", " ") : "—"}</td>
          <td><a className="ad-btn ghost sm" href={fileUrl(`invoices/${i.id}/pdf`)} target="_blank" rel="noopener">PDF</a></td></tr>)}</tbody></table>
        {!d.invoices.length && <p className="ad-muted">No invoices yet. Issue one from an order.</p>}</div>}
    </div>
  );
}
