import { useState } from "react";
import { dd, dt, L, Loading, PageHead, rs, Status, useAdmin, useLoad } from "../AdminApp.jsx";

export function Dashboard() {
  const [d, , e] = useLoad("dashboard");
  if (!d) return <Loading e={e} />;
  const missing = [!d.config.smtp && "Email (SMTP) is not set up — customers get no emails and invoices can't be emailed.",
    !d.config.razorpay && "Razorpay keys are not set — online payment (UPI/cards) is off.", !d.config.gstin && "Business GSTIN is empty — invoices are plain invoices, not tax invoices."].filter(Boolean);
  return (
    <div className="ad-page">
      <PageHead title="Dashboard" />
      {missing.length > 0 && <div className="ad-warn"><b>Still to set up</b><ul>{missing.map(m => <li key={m}>{m}</li>)}</ul><L to="/settings">Open settings →</L></div>}
      <div className="ad-stats">
        <div><small>Orders today</small><b>{d.ordersToday}</b></div>
        <div><small>Waiting for confirmation</small><b>{d.pending}</b><L to="/orders?status=PENDING">View</L></div>
        <div><small>Sales, last 30 days</small><b>{rs(d.revenue30)}</b><small>{d.orders30} orders (not cancelled)</small></div>
        <div><small>Customers</small><b>{d.customers}</b></div>
        <div><small>Products</small><b>{d.products.PUBLISHED || 0}</b><small>live · {d.products.DRAFT || 0} draft · {d.products.ARCHIVED || 0} archived</small></div>
      </div>
      <div className="ad-two">
        <section className="ad-card"><h2>Recent orders</h2>
          {d.recent.length ? <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>
            {d.recent.map(o => <tr key={o.id}><td><L to={`/orders/${o.id}`}>{o.number}</L><small>{dt(o.placedAt)}</small></td><td>{o.customer}</td><td>{rs(o.total)}</td><td><Status s={o.status} /></td></tr>)}</tbody></table></div>
            : <p className="ad-muted">No orders yet.</p>}</section>
        <section className="ad-card"><h2>Low stock</h2>
          {d.lowStock.length ? <ul className="ad-ul">{d.lowStock.map(v => <li key={v.id}>{v.name} · {v.sku} — <b>{v.stock}</b> left</li>)}</ul>
            : <p className="ad-muted">Nothing low. Stock is only counted for variants with “track stock” switched on (Inventory).</p>}</section>
      </div>
    </div>
  );
}

const iso = d => d.toISOString().slice(0, 10);
export function DateRange({ v, set }) {
  const preset = days => set({ from: iso(new Date(Date.now() - (days - 1) * 864e5)), to: iso(new Date()) });
  return (
    <div className="ad-range">
      <label>From<input type="date" value={v.from} max={v.to} onChange={e => set({ ...v, from: e.target.value })} /></label>
      <label>To<input type="date" value={v.to} min={v.from} onChange={e => set({ ...v, to: e.target.value })} /></label>
      <span className="ad-chips">{[[7, "7 days"], [30, "30 days"], [90, "90 days"]].map(([n, l]) => <button key={n} type="button" className="ad-chip" onClick={() => preset(n)}>{l}</button>)}</span>
    </div>
  );
}

export function Reports() {
  const [r, setR] = useState({ from: iso(new Date(Date.now() - 29 * 864e5)), to: iso(new Date()) });
  const [d, , e] = useLoad(`reports?from=${r.from}&to=${r.to}`, [r.from, r.to]);
  const max = d ? Math.max(1, ...d.byDay.map(x => x.revenue)) : 1;
  return (
    <div className="ad-page">
      <PageHead title="Reports" />
      <DateRange v={r} set={setR} />
      {!d ? <Loading e={e} /> : <>
        <div className="ad-stats">
          <div><small>Sales (not cancelled)</small><b>{rs(d.revenue)}</b></div><div><small>Paid</small><b>{rs(d.paid)}</b></div>
          <div><small>Orders</small><b>{d.orders}</b><small>{d.cancelled} cancelled</small></div><div><small>Average order</small><b>{rs(d.avgOrder)}</b></div>
          <div><small>New customers</small><b>{d.newCustomers}</b></div>
        </div>
        <section className="ad-card"><h2>Sales by day</h2>
          <div className="ad-bars" role="img" aria-label="Sales by day">{d.byDay.map(x => <span key={x.day} title={`${x.day}: ${rs(x.revenue)}, ${x.orders} orders`} style={{ height: `${Math.max(2, x.revenue / max * 100)}%` }} />)}</div>
          <div className="ad-bars-x"><span>{dd(d.from)}</span><span>{dd(d.to)}</span></div></section>
        <div className="ad-two">
          <section className="ad-card"><h2>Top products</h2>{d.topProducts.length ? <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Product</th><th>Pieces</th><th>Sales</th></tr></thead><tbody>
            {d.topProducts.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.qty.toLocaleString("en-IN")}</td><td>{rs(p.revenue)}</td></tr>)}</tbody></table></div> : <p className="ad-muted">No sales in this period.</p>}</section>
          <section className="ad-card"><h2>Orders by status</h2><ul className="ad-ul">{Object.entries(d.byStatus).map(([k, v]) => <li key={k}><Status s={k} /> {v}</li>)}</ul>
            <h2>By payment method</h2><ul className="ad-ul">{Object.entries(d.byPayment).map(([k, v]) => <li key={k}>{k.replace("_", " ")}: {v}</li>)}</ul></section>
        </div>
      </>}
    </div>
  );
}

export function Settings() {
  const { call, notify, can } = useAdmin();
  const [d, reload, e] = useLoad("settings");
  if (!d) return <Loading e={e} />;
  const edit = can("settings:write");
  const save = async (key, value) => { try { await call(`settings/${key}`, { method: "PUT", body: value }); notify("Settings saved."); reload(); } catch (x) { notify(x.message, "err"); } };
  return (
    <div className="ad-page">
      <PageHead title="Settings" />
      {!edit && <p className="ad-warn">Your role can view settings but not change them.</p>}
      <section className="ad-card"><h2>Server configuration</h2><p className="ad-muted">Set in <code>storefront/backend/.env</code> on the server (never in the browser).</p>
        <ul className="ad-ul">
          <li>Email (SMTP): {d.env.smtp ? <b className="ok">configured</b> : <b className="bad">not configured</b>} {d.env.mailFrom && `· from ${d.env.mailFrom}`}</li>
          <li>Razorpay keys: {d.env.razorpay ? <b className="ok">configured</b> : <b className="bad">not configured</b>} · webhook secret: {d.env.razorpayWebhook ? "set" : "not set"}</li>
          <li>Website address used in emails: {d.env.publicUrl || "—"}</li></ul></section>
      <SettingForm title="Business details (shown on invoices)" k="business" v={d.settings.business} save={save} edit={edit} fields={[
        ["legalName", "Legal name"], ["brand", "Brand"], ["address", "Address", "area"], ["phone", "Phone"], ["email", "Email"],
        ["gstin", "GSTIN (leave empty until confirmed)"], ["state", "State (for CGST/SGST vs IGST)"], ["stateCode", "State code"]]} />
      <PaymentsForm v={d.settings.payments} save={save} edit={edit} razorpay={d.env.razorpay} />
      <SettingForm title="Orders" k="orders" v={d.settings.orders} save={save} edit={edit} fields={[
        ["requireVerifiedEmail", "Customers must confirm their email before ordering", "bool"], ["shippingNote", "Delivery note shown at checkout", "area"],
        ["pendingPaymentHoldHours", "Hours to hold stock for an unpaid online payment", "num"], ["invoicePrefix", "Invoice number prefix"]]} />
    </div>
  );
}
function SettingForm({ title, k, v, save, edit, fields }) {
  const [f, setF] = useState(v || {});
  return (
    <form className="ad-card ad-form" onSubmit={e => { e.preventDefault(); save(k, f); }}>
      <h2>{title}</h2>
      {fields.map(([n, l, t]) => t === "bool" ? <label key={n} className="ad-chk"><input type="checkbox" disabled={!edit} checked={!!f[n]} onChange={e => setF({ ...f, [n]: e.target.checked })} /> {l}</label>
        : <label key={n}>{l}{t === "area" ? <textarea disabled={!edit} value={f[n] ?? ""} onChange={e => setF({ ...f, [n]: e.target.value })} /> : <input disabled={!edit} type={t === "num" ? "number" : "text"} value={f[n] ?? ""} onChange={e => setF({ ...f, [n]: e.target.value })} />}</label>)}
      {edit && <button className="ad-btn" type="submit">Save</button>}
    </form>
  );
}
function PaymentsForm({ v, save, edit, razorpay }) {
  const [f, setF] = useState(v);
  const set = (m, k, val) => setF({ ...f, [m]: { ...f[m], [k]: val } });
  return (
    <form className="ad-card ad-form" onSubmit={e => { e.preventDefault(); save("payments", f); }}>
      <h2>Payment methods</h2>
      <p className="ad-muted">Only switch on what you can actually accept. Online payment needs Razorpay keys on the server.</p>
      {[["COD", "Pay on delivery"], ["BANK_TRANSFER", "Bank transfer"], ["RAZORPAY", "Razorpay (UPI, cards, net banking)"]].map(([m, l]) => (
        <fieldset key={m} className="ad-fs"><legend>{l}</legend>
          <label className="ad-chk"><input type="checkbox" disabled={!edit || (m === "RAZORPAY" && !razorpay)} checked={!!f[m]?.enabled} onChange={e => set(m, "enabled", e.target.checked)} /> Offer at checkout{m === "RAZORPAY" && !razorpay && " (keys not configured)"}</label>
          <label>Label shown to customers<input disabled={!edit} value={f[m]?.label || ""} onChange={e => set(m, "label", e.target.value)} /></label>
          {m === "BANK_TRANSFER" && <label>Bank account details shown at checkout<textarea disabled={!edit} value={f[m]?.details || ""} onChange={e => set(m, "details", e.target.value)} placeholder="Account name, number, IFSC, bank" /></label>}
        </fieldset>))}
      {edit && <button className="ad-btn" type="submit">Save</button>}
    </form>
  );
}

export function EmailLog() {
  const [d, , e] = useLoad("emails");
  if (!d) return <Loading e={e} />;
  return (
    <div className="ad-page"><PageHead title="Email log" />
      {!d.smtp && <p className="ad-warn">SMTP is not configured, so no email has actually been sent. Each attempt is listed as “not configured”.</p>}
      <div className="ad-scroll"><table className="ad-t"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>
        {d.emails.map(m => <tr key={m.id}><td>{dt(m.createdAt)}</td><td>{m.to}</td><td>{m.subject}</td><td><Status s={m.status} />{m.error && <small>{m.error}</small>}</td></tr>)}</tbody></table></div>
      {!d.emails.length && <p className="ad-muted">No emails yet.</p>}
    </div>
  );
}

export function Activity() {
  const [d, , e] = useLoad("activity");
  if (!d) return <Loading e={e} />;
  return (
    <div className="ad-page"><PageHead title="Activity log" />
      <div className="ad-scroll"><table className="ad-t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th><th>Details</th></tr></thead><tbody>
        {d.activity.map(a => <tr key={a.id}><td>{dt(a.at)}</td><td>{a.by || "—"}</td><td>{a.action}</td><td>{a.entity} {a.entityId}</td><td className="ad-wrap"><small>{a.details}</small></td></tr>)}</tbody></table></div>
    </div>
  );
}

export function AdminUsers() {
  const { call, notify, confirm, me } = useAdmin();
  const [d, reload, e] = useLoad("users");
  const [f, setF] = useState({ email: "", name: "", role: "STAFF", password: "" });
  if (!d) return <Loading e={e} />;
  const add = async ev => {
    ev.preventDefault();
    try { await call("users", { method: "POST", body: f }); notify("Admin user added. They must change the password at first sign-in."); setF({ email: "", name: "", role: "STAFF", password: "" }); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const upd = async (u, body, q) => { if (q && !(await confirm(q))) return; try { await call(`users/${u.id}`, { method: "POST", body }); notify("Saved."); reload(); } catch (x) { notify(x.message, "err"); } };
  return (
    <div className="ad-page"><PageHead title="Admin users" />
      <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Email</th><th>Role</th><th>Last sign-in</th><th></th></tr></thead><tbody>
        {d.users.map(u => <tr key={u.id}><td>{u.email}<small>{u.name}</small></td>
          <td>{u.id === me.id ? u.role : <select value={u.role} onChange={ev => upd(u, { role: ev.target.value })}>{["STAFF", "MANAGER", "SUPER_ADMIN"].map(r => <option key={r}>{r}</option>)}</select>}</td>
          <td>{dt(u.lastLoginAt)}</td>
          <td>{u.id !== me.id && <button className="ad-btn ghost sm" type="button" onClick={() => upd(u, { disabled: !u.disabled }, u.disabled ? null : { title: `Disable ${u.email}?`, body: "They are signed out and can't sign in until enabled again.", ok: "Disable", danger: true })}>{u.disabled ? "Enable" : "Disable"}</button>}</td></tr>)}</tbody></table></div>
      <form className="ad-card ad-form" onSubmit={add}><h2>Add an admin user</h2>
        <p className="ad-muted">Staff: orders and stock. Manager: also products, customers, invoices, reports. Super admin: everything incl. settings and users.</p>
        <label>Email<input type="email" value={f.email} onChange={ev => setF({ ...f, email: ev.target.value })} /></label>
        <label>Name<input value={f.name} onChange={ev => setF({ ...f, name: ev.target.value })} /></label>
        <label>Role<select value={f.role} onChange={ev => setF({ ...f, role: ev.target.value })}><option>STAFF</option><option>MANAGER</option><option>SUPER_ADMIN</option></select></label>
        <label>Starting password (8+ characters; they must change it)<input type="password" autoComplete="new-password" value={f.password} onChange={ev => setF({ ...f, password: ev.target.value })} /></label>
        <button className="ad-btn" type="submit">Add user</button></form>
    </div>
  );
}
