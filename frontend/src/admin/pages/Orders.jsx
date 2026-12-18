import { Fragment, useEffect, useState } from "react";
import { api } from "../../api.js";
import { useAdmin, qs, setQs, rs, num, dd, dt, tm, fileUrl, go } from "../ctx.js";
import { Btn, Card, Empty, ErrorBox, Field, Ico, L, Menu, Modal, PageHead, Pager, Pay, RangePick, Search, Skel, Stage, STAGE, Thumb, Toggle, useDebounced, useLoad } from "../ui.jsx";

/* Orders area: orders (expandable rows), invoices and customers */
export function OrdersArea({ rest }) {
  const { can } = useAdmin();
  const [sub, id] = rest;
  return <div className="ad-page">
    {sub !== "customers" || !id ? <nav className="ad-subnav" aria-label="Orders sections">
      <L to="/orders" aria-current={!sub ? "page" : undefined}><Ico n="orders" s={18} />Orders</L>
      {can("invoices:read") && <L to="/orders/invoices" aria-current={sub === "invoices" ? "page" : undefined}><Ico n="file" s={18} />Invoices</L>}
      {can("customers:read") && <L to="/orders/customers" aria-current={sub === "customers" ? "page" : undefined}><Ico n="users" s={18} />Customers</L>}
    </nav> : null}
    {sub === "invoices" ? <Invoices /> : sub === "customers" ? (id ? <CustomerDetail id={id} /> : <Customers />) : <Orders />}
  </div>;
}

const TABS = [["", "All Orders"], ["IN_PROGRESS", "In Progress"], ["DISPATCHED", "Dispatched"], ["IN_TRANSIT", "In Transit"], ["DELIVERED", "Delivered"], ["CANCELLED", "Cancelled"]];
const SORTS = [["date:desc", "Newest first"], ["date:asc", "Oldest first"], ["total:desc", "Highest total"], ["total:asc", "Lowest total"], ["freight:desc", "Highest freight"], ["customer:asc", "Customer A–Z"]];
const PAYS = [["", "All payments"], ["PAID", "Paid"], ["PARTIAL", "Partly paid"], ["UNPAID", "Unpaid"], ["PENDING", "Payment pending"], ["FAILED", "Failed"], ["REFUNDED", "Refunded"]];

function Orders() {
  const q0 = qs();
  const [f, setF] = useState({ tab: q0.tab || "", q: q0.q || "", range: q0.range || "", from: q0.from || "", to: q0.to || "", payment: q0.payment || "", sort: q0.sort || "date:desc", page: +q0.page || 1, size: +q0.size || 10 });
  const [open, setOpen] = useState(q0.open ? +q0.open : null);
  const dq = useDebounced(f.q, 300);
  const params = new URLSearchParams(Object.entries({ ...f, q: dq, from: f.range === "custom" ? f.from : "", to: f.range === "custom" ? f.to : "" }).filter(([, v]) => v !== "" && v != null)).toString();
  const [d, reload, err, busy] = useLoad("orders?" + params);
  const set = o => { const n = { ...f, page: 1, ...o }; setF(n); setQs({ tab: n.tab, q: n.q, range: n.range, from: n.from, to: n.to, payment: n.payment, sort: n.sort === "date:desc" ? "" : n.sort, page: n.page > 1 ? n.page : "", size: n.size === 10 ? "" : n.size, open: "" }); };
  const toggle = id => setOpen(o => o === id ? null : id);
  const filtered = f.q || f.range || f.payment;
  const exportQs = new URLSearchParams(Object.entries({ tab: f.tab, q: dq, range: f.range, from: f.from, to: f.to, payment: f.payment }).filter(([, v]) => v)).toString();
  const sortBy = k => set({ sort: f.sort === `${k}:desc` ? `${k}:asc` : `${k}:desc` });
  const Th = ({ k, children, cls }) => <th className={cls}><button type="button" onClick={() => sortBy(k)} aria-sort={f.sort.startsWith(k + ":") ? (f.sort.endsWith("asc") ? "ascending" : "descending") : undefined}>{children}{f.sort.startsWith(k + ":") && <Ico n={f.sort.endsWith("asc") ? "chevL" : "chev"} s={13} style={f.sort.endsWith("asc") ? { transform: "rotate(90deg)" } : undefined} />}</button></th>;

  return <>
    <PageHead title="Orders *Management*" sub="Track, update and invoice every order.">
      <a className="ad-btn ghost" href={fileUrl("orders/export.csv" + (exportQs ? "?" + exportQs : ""))} download><Ico n="down" s={18} />Export CSV</a>
    </PageHead>
    <div className="ad-tools">
      <Search value={f.q} onChange={v => set({ q: v })} placeholder="Search order ID, name, email or mobile" />
      <RangePick value={f.range} from={f.from} to={f.to} allowAll onChange={v => set(v)} />
      <select aria-label="Payment status" value={f.payment} onChange={e => set({ payment: e.target.value })}>{PAYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="Sort orders" value={f.sort} onChange={e => set({ sort: e.target.value })}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
    <div className="ad-tabs" role="tablist" aria-label="Order status">
      {TABS.map(([k, l]) => <button key={k} type="button" role="tab" className="ad-tab" aria-selected={f.tab === k} onClick={() => set({ tab: k })}>{l}<b>{d ? d.tabs[k || "ALL"] ?? 0 : "·"}</b></button>)}
    </div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">
      {!d ? <div style={{ padding: 18 }}><Skel rows={8} h={22} /></div> : !d.orders.length
        ? <Empty icon="orders" title="No Orders Found" action={filtered || f.tab ? <Btn kind="ghost" icon="reset" onClick={() => set({ tab: "", q: "", range: "", from: "", to: "", payment: "" })}>Clear Filters</Btn> : null}>
          {filtered || f.tab ? "No orders match these filters." : "Orders placed on the website will appear here."}</Empty>
        : <>
          <div className="ad-tblw ad-otblw ad-only-d" style={{ opacity: busy ? .6 : 1, transition: "opacity .2s" }}>
            <table className="ad-tbl ad-otbl">
              <thead><tr><Th k="number">Order ID</Th><Th k="customer">Customer Name</Th><Th k="date">Order Date</Th><th className="num">Qty</th><th className="num">Subtotal</th><Th k="freight" cls="num">Freight</Th><th className="num">Tax</th><Th k="total" cls="num">Grand Total</Th><th>Payment</th><th>Order Status</th><th className="c">Invoice</th><th><span className="ad-sr">Actions and details</span></th></tr></thead>
              <tbody>{d.orders.map(o => <Fragment key={o.id}>
                <tr className={`ad-orow${open === o.id ? " open" : ""}`} onClick={e => { if (!e.target.closest("button,a,select,input,.ad-menu")) toggle(o.id); }}>
                  <td className="nw"><b>{o.number}</b>{o.containsSample && <small>sample prices</small>}</td>
                  <td>{o.customer || "—"}<small>{o.company || o.email}</small></td>
                  <td className="nw">{dd(o.placedAt)}<small>{tm(o.placedAt)}</small></td>
                  <td className="num">{num(o.pieces)}<small>{o.lines} line{o.lines > 1 ? "s" : ""}</small></td>
                  <td className="num">{rs(o.subtotal)}</td>
                  <td className="num">{o.freightPending ? <span className="ad-pill amber">To quote</span> : o.freight ? rs(o.freight) : <span className="ad-muted">Free</span>}</td>
                  <td className="num">{o.tax ? rs(o.tax) : <span className="ad-muted">—</span>}{o.tax > 0 && !o.taxAdded && <small>incl.</small>}</td>
                  <td className="num"><b>{rs(o.total)}</b></td>
                  <td><Pay s={o.paymentStatus} /></td>
                  <td><StageSelect o={o} done={reload} /></td>
                  <td className="c"><InvoiceMenu o={o} done={reload} /></td>
                  <td><div className="ad-rowact"><RowMenu o={o} open={() => setOpen(o.id)} /><button type="button" className="ad-chevb" aria-expanded={open === o.id} aria-controls={`od-${o.id}`} aria-label={`${open === o.id ? "Hide" : "Show"} details of ${o.number}`} onClick={() => toggle(o.id)}><Ico n="chev" s={18} /></button></div></td>
                </tr>
                <tr className="ad-exp" id={`od-${o.id}`}><td colSpan={12} className="ad-exp-c" style={open === o.id ? undefined : { borderBottom: 0 }}>
                  <div className={`ad-exp-in${open === o.id ? " on" : ""}`}><div>{open === o.id && <OrderDetail id={o.id} onChange={reload} />}</div></div>
                </td></tr>
              </Fragment>)}</tbody>
            </table>
          </div>
          <div className="ad-ocards ad-only-m">{d.orders.map(o => <div key={o.id} className={`ad-ocard${open === o.id ? " open" : ""}`}>
            <button type="button" aria-expanded={open === o.id} onClick={() => toggle(o.id)}>
              <span className="id">{o.number}</span><span className="amt">{rs(o.total)}</span>
              <span className="meta">{o.customer || o.email}<br />{dd(o.placedAt)} · {num(o.pieces)} pcs</span>
              <span className="meta" style={{ textAlign: "right" }}>Freight {o.freightPending ? "to quote" : o.freight ? rs(o.freight) : "free"}</span>
              <span className="row"><Stage s={o.stage} /><Pay s={o.paymentStatus} />{o.invoice && <span className="ad-pill gold"><Ico n="file" s={13} />{o.invoice.number}</span>}<Ico n="chev" s={18} style={{ marginLeft: "auto", transform: open === o.id ? "rotate(180deg)" : "", transition: "transform .25s" }} /></span>
            </button>
            {open === o.id && <OrderDetail id={o.id} onChange={reload} mobile />}
          </div>)}</div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} noun="orders" onPage={p => set({ page: p })} onSize={s => set({ size: s })} />
        </>}
    </div>
  </>;
}

/* ---------- status dropdown (with the dispatch form for "Dispatched") ---------- */
const nextOf = s => ({ PENDING: ["CONFIRM", "CANCELLED"], CONFIRMED: ["DISPATCHED", "CANCELLED"], PROCESSING: ["DISPATCHED", "CANCELLED"], PACKED: ["DISPATCHED", "CANCELLED"], SHIPPED: ["IN_TRANSIT", "DELIVERED"], IN_TRANSIT: ["DELIVERED"] }[s] || []);
function StageSelect({ o, done }) {
  const { can } = useAdmin();
  const [dlg, setDlg] = useState(null);
  const opts = nextOf(o.status);
  const [, c] = STAGE[o.stage] || [];
  if (!can("orders:write") || !opts.length) return <Stage s={o.stage} raw={o.status} />;
  return <>
    <label className={`ad-stsel ${c}`}><span className="ad-sr">Change status of {o.number}</span>
      <select value="" onChange={e => setDlg(e.target.value)}>
        <option value="" disabled>{STAGE[o.stage][0]}{o.status === "PENDING" ? " · new" : ""}</option>
        {opts.map(s => <option key={s} value={s}>{s === "CONFIRM" ? "Mark In Progress" : `Mark ${STAGE[s][0]}`}</option>)}
      </select></label>
    {dlg && <StageDialog o={o} to={dlg} close={() => setDlg(null)} done={done} />}
  </>;
}
function StageDialog({ o, to, close, done }) {
  const { call, notify } = useAdmin();
  const [site] = useState(() => api("site").catch(() => null));
  const [couriers, setCouriers] = useState([]);
  useEffect(() => { site.then(s => setCouriers(s?.shipping?.couriers || [])); }, [site]);
  const today = new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10);
  const [f, setF] = useState({ note: "", carrier: "", number: "", url: "", dispatchedAt: today, expectedDeliveryAt: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => { const v = e.target.value; setF(x => { const n = { ...x, [k]: v }; const cr = couriers.find(c => c.name === n.carrier); if ((k === "carrier" || k === "number") && cr?.trackingUrl && n.number) n.url = cr.trackingUrl.replace("{number}", n.number); return n; }); };
  const stage = to === "CONFIRM" ? "IN_PROGRESS" : to;
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await call(`orders/${o.id}/stage`, { method: "POST", body: { stage, note: f.note || undefined, ...(to === "IN_TRANSIT" ? { dispatch: { carrier: f.carrier, number: f.number, url: f.url, dispatchedAt: f.dispatchedAt, expectedDeliveryAt: f.expectedDeliveryAt } } : {}) } });
      notify(r.message); close(); done();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const T = { CONFIRM: ["Mark in progress", "The customer sees the order as In Progress. Reserved stock stays reserved."], DISPATCHED: ["Mark as dispatched", "The parcel has left the factory. Stock is deducted once, now. Add the courier and tracking ID at the In Transit step."],
    IN_TRANSIT: ["Mark as in transit", "Enter the courier and tracking ID. The customer sees them in My Orders and receives them by email."],
    DELIVERED: ["Mark as delivered", "The order is complete."], CANCELLED: ["Cancel order", "Reserved stock goes back on sale. Payments already received are not refunded automatically — record a refund separately."] }[to];
  return <Modal title={`${T[0]} · ${o.number}`} sub={T[1]} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Back</Btn><Btn kind={to === "CANCELLED" ? "danger" : "primary"} icon={to === "DISPATCHED" || to === "IN_TRANSIT" ? "truck" : to === "CANCELLED" ? "ban" : "check"} busy={busy} onClick={go}>{T[0]}</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    {to === "DISPATCHED" && o.freightPending && <div className="ad-note warn"><Ico n="warn" s={18} /><span>The freight charge hasn’t been set. Set it before dispatching.</span></div>}
    {to === "IN_TRANSIT" && <>
      <Field label="Courier company" req><input list="ad-couriers" value={f.carrier} onChange={set("carrier")} placeholder="e.g. Delhivery" autoComplete="off" /></Field>
      <datalist id="ad-couriers">{couriers.map(c => <option key={c.name} value={c.name} />)}</datalist>
      <div className="ad-row"><Field label="Tracking ID" hint="A tracking ID or a tracking link is needed."><input value={f.number} onChange={set("number")} /></Field>
        <Field label="Tracking link"><input type="url" value={f.url} onChange={set("url")} placeholder="https://" /></Field></div>
      <div className="ad-row"><Field label="Dispatch date"><input type="date" value={f.dispatchedAt} max={today} onChange={set("dispatchedAt")} /></Field>
        <Field label="Expected delivery"><input type="date" value={f.expectedDeliveryAt} min={f.dispatchedAt} onChange={set("expectedDeliveryAt")} /></Field></div>
    </>}
    <Field label={to === "CANCELLED" ? "Reason for cancelling" : "Note (optional)"} hint="Saved in the order timeline. The customer email includes it."><textarea rows={2} value={f.note} onChange={set("note")} maxLength={500} /></Field>
  </Modal>;
}

/* ---------- invoice menu: preview, generate, download, send, resend ---------- */
function InvoiceMenu({ o, done, full }) {
  const { can, call, notify, confirm } = useAdmin();
  const [send, setSend] = useState(false), [busy, setBusy] = useState(false);
  const inv = o.invoice;
  const generate = async () => {
    if (!(await confirm({ title: `Issue invoice for ${o.number}?`, body: <p>An invoice gets a permanent number and is stored as issued. It can’t be edited afterwards — later changes need a credit note or a separate charge.</p>, ok: "Generate invoice" }))) return;
    setBusy(true);
    try { const r = await call(`orders/${o.id}/invoice`, { method: "POST" }); notify(r.existed ? `Invoice ${r.invoice.number} already exists.` : `Invoice ${r.invoice.number} issued.`); done(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const items = [
    { label: "Preview", icon: "eye", href: inv ? fileUrl(`invoices/${inv.id}/pdf`) : fileUrl(`orders/${o.id}/invoice/preview`), target: "_blank" },
    !inv && can("invoices:write") && { label: "Generate invoice", icon: "file", on: generate, disabled: o.stage === "CANCELLED" || o.freightPending },
    inv && { label: "Download PDF", icon: "down", href: fileUrl(`invoices/${inv.id}/pdf?download=1`), download: "" },
    inv && can("invoices:write") && { label: inv.sentAt ? "Resend invoice" : "Send invoice", icon: "send", on: () => setSend(true) },
    inv && { label: "Print", icon: "print", href: fileUrl(`invoices/${inv.id}/pdf`), target: "_blank" },
  ];
  return <>
    {full ? <div className="ad-osum-a">
      {inv ? <><a className="ad-btn" href={fileUrl(`invoices/${inv.id}/pdf?download=1`)} download><Ico n="down" s={18} />Download Invoice</a>
        {can("invoices:write") && <Btn kind="ghost" icon="send" onClick={() => setSend(true)}>{inv.sentAt ? "Resend Invoice" : "Send Invoice"}</Btn>}
        <a className="ad-btn ghost" href={fileUrl(`invoices/${inv.id}/pdf`)} target="_blank" rel="noopener"><Ico n="print" s={18} />Print</a></>
        : <>{can("invoices:write") && <Btn icon="file" busy={busy} onClick={generate} disabled={o.stage === "CANCELLED" || o.freightPending}>Generate Invoice</Btn>}
          <a className="ad-btn ghost" href={fileUrl(`orders/${o.id}/invoice/preview`)} target="_blank" rel="noopener"><Ico n="eye" s={18} />Preview Invoice</a>
          {o.freightPending && <p className="ad-muted" style={{ fontSize: 13 }}>Set the freight charge before issuing the invoice.</p>}</>}
      {inv && <p className="ad-muted" style={{ fontSize: 13 }}>{inv.number} · issued {dd(inv.issuedAt)}{inv.sentAt ? ` · sent to ${inv.sentTo} ${dt(inv.sentAt)}` : inv.emailStatus === "FAILED" ? " · last send failed" : " · not sent yet"}</p>}
    </div>
      : <div className="ad-invi"><Menu label={inv ? `Invoice ${inv.number}` : "Invoice options"} items={items} button={({ open, toggle }) =>
        <button type="button" className={`ad-ibtn${inv ? " has" : ""}`} aria-haspopup="menu" aria-expanded={open} aria-label={inv ? `Invoice ${inv.number}` : "Invoice options"} title={inv ? `${inv.number}${inv.sentAt ? " · sent" : ""}` : "No invoice yet"} onClick={e => { e.stopPropagation(); toggle(); }}>
          {busy ? <span className="ad-spin" /> : <Ico n="file" s={18} />}</button>} /></div>}
    {send && <SendInvoice o={o} close={() => setSend(false)} done={done} />}
  </>;
}
function SendInvoice({ o, close, done }) {
  const { call, notify } = useAdmin();
  const [to, setTo] = useState(o.email || ""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const inv = o.invoice;
  const send = async () => {
    setBusy(true); setErr("");
    try { const r = await call(`invoices/${inv.id}/send`, { method: "POST", body: { to } }); notify(`Invoice ${inv.number} accepted by the mail server for ${r.to}.`); close(); done(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Modal title={`${inv.sentAt ? "Resend" : "Send"} invoice ${inv.number}`} sub={`Order ${o.number} · ${rs(o.total)}`} onClose={close}
    foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="send" busy={busy} onClick={send}>Send invoice</Btn></>}>
    {err && <div className="ad-note bad"><Ico n="warn" s={18} /><span>{err}{/SMTP/i.test(err) && <> <L to="/settings/email">Open email settings</L></>}</span></div>}
    <Field label="Send to" hint="The invoice PDF is attached. Success is shown only after the mail server accepts the message."><input type="email" value={to} onChange={e => setTo(e.target.value)} /></Field>
    {inv.sentAt && <p className="ad-muted">Last sent to {inv.sentTo} on {dt(inv.sentAt)}{inv.sendCount > 1 ? ` · ${inv.sendCount} sends` : ""}.</p>}
  </Modal>;
}
function RowMenu({ o, open }) {
  return <Menu label={`More actions for ${o.number}`} items={[
    { label: "View details", icon: "eye", on: open },
    { label: "Copy order ID", icon: "copy", on: () => navigator.clipboard?.writeText(o.number) },
    o.email && { label: "Email customer", icon: "mail", href: `mailto:${o.email}?subject=${encodeURIComponent("Your HAWK order " + o.number)}` },
    o.phone && { label: "Call customer", icon: "user", href: `tel:${o.phone.replace(/[^+\d]/g, "")}` },
  ]} />;
}

/* ---------- expanded order: items · customer & delivery · summary ---------- */
function OrderDetail({ id, onChange, mobile }) {
  const { can } = useAdmin();
  const [d, reload, err] = useLoad(`orders/${id}`);
  const [dlg, setDlg] = useState(null);
  const done = () => { reload(); onChange?.(); };
  if (err) return <div className="ad-odet"><ErrorBox e={err} retry={reload} /></div>;
  if (!d) return <div className="ad-odet"><section><Skel rows={4} /></section>{!mobile && <><section><Skel rows={4} /></section><section><Skel rows={4} /></section></>}</div>;
  const o = d.order, a = o.shippingAddress || {}, b = o.billingAddress || {};
  const sameAddr = JSON.stringify({ ...a, label: "" }) === JSON.stringify({ ...b, label: "" });
  const w = can("orders:write");
  return <div className="ad-odet">
    <section aria-label="Order items">
      <h3>Order Items <span className="ad-pill grey">{num(o.pieces)} pcs</span></h3>
      <div className="ad-items">{o.items.map(i => <div className="ad-item" key={i.id}>
        <Thumb src={i.image} size={54} alt="" />
        <div><b>{i.name}</b><small>{[i.size, i.colour, i.custom && "custom logo"].filter(Boolean).join(" · ")}</small><small>SKU {i.sku || "—"}{i.hsn ? ` · HSN ${i.hsn}` : ""}</small></div>
        <div className="r"><b>{rs(i.total)}</b><small>{num(i.qty)} × {rs(i.unit)}{i.sample ? " · sample" : ""}</small></div>
      </div>)}</div>
      {o.note && <div className="ad-note" style={{ marginTop: 12 }}><Ico n="info" s={18} /><span><b>Customer note:</b> {o.note}</span></div>}
      <h3 style={{ marginTop: 16 }}>Timeline</h3>
      <ol className="ad-timeline">{o.timeline.map((t, k) => {
        const label = t.status === "PENDING" ? "Order placed" : t.status.charAt(0) + t.status.slice(1).toLowerCase();
        const note = t.note && t.note !== "Order placed" ? t.note : "";
        /* A later entry with the same status (freight, payment, refund) is headed by its note, not the status again. */
        const repeat = k > 0 && o.timeline[k - 1].status === t.status && note;
        return <li key={k}>{repeat ? <b>{note}</b> : <><b>{label}</b>{note ? ` — ${note}` : ""}</>}<small>{dt(t.at)}{t.by ? ` · ${t.by}` : ""}</small></li>;
      })}</ol>
      {o.adjustments.length > 0 && <>
        <h3 style={{ marginTop: 16 }}>Changes to the total</h3>
        <ol className="ad-timeline">{o.adjustments.map((x, k) => <li key={k}>
          <b>{{ FREIGHT: "Freight changed", REFUND: "Refund", ADDITIONAL_CHARGE: "Additional charge" }[x.type] || x.type.charAt(0) + x.type.slice(1).toLowerCase()}</b> {x.amount > 0 ? "+" : x.amount < 0 ? "−" : ""}{rs(Math.abs(x.amount))}{x.note ? ` — ${x.note}` : ""}
          <small>{dt(x.at)}{x.by ? ` · ${x.by}` : ""} · {x.type === "REFUND" ? "received" : "total"} {rs(x.before)} → {rs(x.after)}</small></li>)}</ol>
      </>}
      <Notes o={o} done={reload} />
    </section>
    <section aria-label="Customer and delivery">
      <h3>Customer &amp; Delivery</h3>
      <div className="ad-kv">
        <div><Ico n="user" s={18} /><div><small>Customer</small><p>{o.customer || "—"}{o.company && <><br />{o.company}</>}{o.customerId && can("customers:read") && <><br /><L to={`/orders/customers/${o.customerId}`}>View customer</L></>}</p></div></div>
        <div><Ico n="mail" s={18} /><div><small>Contact</small><p><a href={`mailto:${o.email}`}>{o.email}</a>{o.phone && <><br /><a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a></>}</p></div></div>
        <div><Ico n="truck" s={18} /><div><small>Shipping address</small><p>{addr(a)}</p></div></div>
        <div><Ico n="file" s={18} /><div><small>Billing address</small><p>{sameAddr ? "Same as shipping" : addr(b)}</p></div></div>
        {o.gstin && <div><Ico n="shield" s={18} /><div><small>GSTIN</small><p>{o.gstin}</p></div></div>}
        <div><Ico n="truck" s={18} /><div><small>Shipment</small><p>{o.tracking.carrier ? <>{o.tracking.carrier}{o.tracking.number && ` · ${o.tracking.number}`}{o.tracking.url && <><br /><a href={o.tracking.url} target="_blank" rel="noopener noreferrer">Tracking link</a></>}
          <br /><span className="ad-muted">Dispatched {dd(o.tracking.dispatchedAt)}{o.tracking.expectedDeliveryAt ? ` · expected ${dd(o.tracking.expectedDeliveryAt)}` : ""}{o.deliveredAt ? ` · delivered ${dd(o.deliveredAt)}` : ""}</span></> : "Not dispatched yet"}</p>
          {w && o.tracking.carrier && <Btn kind="ghost sm" icon="edit" onClick={() => setDlg("tracking")}>Edit tracking</Btn>}</div></div>
      </div>
      {w && o.stage === "IN_PROGRESS" && o.next.length > 0 && <div className="ad-osum-a">
        {o.status === "PENDING" && <Btn kind="soft" icon="check" onClick={() => setDlg("CONFIRM")}>Mark in progress</Btn>}
        {o.next.includes("PACKED") && <Btn kind="soft" icon="box" onClick={() => setDlg("PACKED")}>Mark packed</Btn>}
        {o.next.includes("SHIPPED") && <Btn icon="truck" onClick={() => setDlg("DISPATCHED")}>Dispatch order</Btn>}
      </div>}
      {w && o.status === "SHIPPED" && <div className="ad-osum-a"><Btn icon="truck" onClick={() => setDlg("IN_TRANSIT")}>Mark in transit</Btn><Btn kind="soft" icon="ok" onClick={() => setDlg("DELIVERED")}>Mark delivered</Btn></div>}
      {w && o.status === "IN_TRANSIT" && <div className="ad-osum-a"><Btn icon="ok" onClick={() => setDlg("DELIVERED")}>Mark delivered</Btn></div>}
    </section>
    <section aria-label="Order summary">
      <h3>Order Summary <Stage s={o.stage} raw={o.status} /></h3>
      <dl className="ad-dl">
        <dt>Total pieces</dt><dd>{num(o.pieces)}</dd>
        <dt>Product subtotal</dt><dd>{rs(o.subtotal)}</dd>
        {o.discount > 0 && <><dt>Discount</dt><dd>−{rs(o.discount)}</dd></>}
        <dt>Freight{w && !o.freightLocked && o.stage !== "CANCELLED" && <> · <button type="button" className="ad-link" onClick={() => setDlg("freight")}>{o.freightPending ? "set" : "edit"}</button></>}</dt>
        <dd>{o.freightPending ? <span className="ad-pill amber">To be quoted</span> : o.freight ? rs(o.freight) : "Free"}</dd>
        {o.tax > 0 ? <><dt>GST {o.taxAdded ? "(added)" : "(included in prices)"}</dt><dd>{rs(o.tax)}</dd></> : <><dt>GST</dt><dd className="ad-muted">Not set on these products</dd></>}
        {o.adjustments.filter(x => x.type === "ADDITIONAL_CHARGE").map((x, k) => <Fragment key={k}><dt>{x.note || "Additional charge"}</dt><dd>{rs(x.amount)}</dd></Fragment>)}
        <dt className="tot">Grand total</dt><dd className="tot">{rs(o.total)}</dd>
        <dt>Paid</dt><dd>{rs(o.paidGross)}</dd>
        {o.refunded > 0 && <><dt>Refunded</dt><dd>−{rs(o.refunded)}</dd></>}
        <dt><b>Outstanding</b></dt><dd><b>{rs(o.outstanding)}</b></dd>
        <dt>Payment</dt><dd><Pay s={o.paymentStatus} /> <small className="ad-muted">{o.paymentMethod?.replace("_", " ").toLowerCase()}</small></dd>
      </dl>
      {o.containsSample && <p className="ad-note" style={{ marginTop: 12 }}><Ico n="info" s={18} /><span>This order used SAMPLE prices.</span></p>}
      {o.payments.length > 0 && <ul className="ad-hist" style={{ marginTop: 10 }}>{o.payments.map(p => <li key={p.id}><span className={`d ${p.kind === "REFUND" ? "m" : "p"}`}>{p.kind === "REFUND" ? "−" : "+"}{rs(p.amount)}</span><span>{p.method?.replace("_", " ").toLowerCase()} {p.reference ? `· ${p.reference}` : ""}</span><Pay s={p.status} /><small>{dt(p.at)}{p.by ? ` · ${p.by}` : ""}{p.note ? ` · ${p.note}` : ""}</small></li>)}</ul>}
      {w && o.stage !== "CANCELLED" && <div className="ad-osum-a" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))" }}>
        {o.outstanding > 0 && <Btn kind="soft sm" icon="rupee" onClick={() => setDlg("payment")}>Record payment</Btn>}
        {o.paidGross - o.refunded > 0 && <Btn kind="ghost sm" icon="reset" onClick={() => setDlg("refund")}>Record refund</Btn>}
        {o.freightLocked && <Btn kind="ghost sm" icon="plus" onClick={() => setDlg("charge")}>Add charge</Btn>}
      </div>}
      {o.stage === "CANCELLED" && w && o.paidGross - o.refunded > 0 && <div className="ad-osum-a"><Btn kind="ghost sm" icon="reset" onClick={() => setDlg("refund")}>Record refund</Btn></div>}
      <InvoiceMenu o={o} done={done} full />
    </section>
    {["CONFIRM", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "CANCELLED"].includes(dlg) && <StageDialog o={o} to={dlg} close={() => setDlg(null)} done={done} />}
    {dlg === "PACKED" && <SimpleStatus o={o} status="PACKED" close={() => setDlg(null)} done={done} />}
    {dlg === "freight" && <MoneyDialog o={o} kind="freight" close={() => setDlg(null)} done={done} />}
    {dlg === "payment" && <MoneyDialog o={o} kind="payment" close={() => setDlg(null)} done={done} />}
    {dlg === "refund" && <MoneyDialog o={o} kind="refund" close={() => setDlg(null)} done={done} />}
    {dlg === "charge" && <MoneyDialog o={o} kind="charge" close={() => setDlg(null)} done={done} />}
    {dlg === "tracking" && <TrackingDialog o={o} close={() => setDlg(null)} done={done} />}
  </div>;
}
const addr = a => !a?.line1 ? "—" : <>{a.name}{a.company ? `, ${a.company}` : ""}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}{a.phone && <><br />{a.phone}</>}</>;

function Notes({ o, done }) {
  const { call, notify, can } = useAdmin();
  const [t, setT] = useState(""), [busy, setBusy] = useState(false);
  const add = async e => { e.preventDefault(); if (!t.trim()) return; setBusy(true); try { await call(`orders/${o.id}/notes`, { method: "POST", body: { body: t } }); setT(""); notify("Note added."); done(); } catch (x) { notify(x.message, "err"); } finally { setBusy(false); } };
  return <>
    <h3 style={{ marginTop: 6 }}>Internal notes</h3>
    {o.notes.length ? <ul className="ad-hist">{o.notes.map(n => <li key={n.id} style={{ gridTemplateColumns: "1fr" }}><span>{n.body}</span><small>{dt(n.at)}{n.by ? ` · ${n.by}` : ""}</small></li>)}</ul> : <p className="ad-muted" style={{ fontSize: 13 }}>No notes yet. Notes are visible to admins only.</p>}
    {can("orders:write") && <form onSubmit={add} style={{ display: "flex", gap: 8, marginTop: 8 }}><input value={t} onChange={e => setT(e.target.value)} placeholder="Add a note for the team" aria-label="New internal note" maxLength={2000} /><Btn type="submit" kind="ghost" busy={busy} icon="plus">Add</Btn></form>}
  </>;
}
function SimpleStatus({ o, status, close, done }) {
  const { call, notify } = useAdmin();
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await call(`orders/${o.id}/status`, { method: "POST", body: { status } }); notify(`Order ${o.number} marked ${status.toLowerCase()}.`); close(); done(); } catch (x) { notify(x.message, "err"); setBusy(false); } };
  return <Modal title={`Mark ${o.number} as packed?`} sub="It stays In Progress until you dispatch it." onClose={close} foot={<><Btn kind="ghost" onClick={close}>Back</Btn><Btn icon="box" busy={busy} onClick={go}>Mark packed</Btn></>}><p className="ad-muted">The step is saved in the order timeline.</p></Modal>;
}
function MoneyDialog({ o, kind, close, done }) {
  const { call, notify } = useAdmin();
  const net = o.paidGross - o.refunded;
  const init = { freight: o.freightPending ? "" : String(o.freight), payment: String(o.outstanding), refund: "", charge: "" }[kind];
  const [f, setF] = useState({ amount: init, note: "", reference: "", method: o.paymentMethod === "RAZORPAY" ? "RAZORPAY" : o.paymentMethod === "COD" ? "COD" : "BANK_TRANSFER", paidAt: new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const amt = Number(f.amount || 0);
  const T = {
    freight: ["Set freight charge", "The new total is recalculated and the customer is emailed when email is set up.", `New total ${rs(o.total - (o.freightPending ? 0 : o.freight) + amt)}`],
    payment: ["Record payment", "Use this for bank transfers, UPI, cash or cheques you have actually received.", `Outstanding after: ${rs(Math.max(0, o.outstanding - amt))}`],
    refund: ["Record refund", `Record money you have returned to the customer. Up to ${rs(net)} can be refunded.`, ""],
    charge: ["Add a charge", "The order is invoiced or paid, so its total isn’t changed silently: this records a separate, visible charge the customer has to pay.", `New total ${rs(o.total + amt)}`],
  }[kind];
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const path = { freight: ["freight", "PUT"], payment: ["payments", "POST"], refund: ["refunds", "POST"], charge: ["charges", "POST"] }[kind];
      const body = kind === "payment" ? { amount: f.amount, method: f.method, reference: f.reference, note: f.note, paidAt: f.paidAt } : { amount: f.amount, note: f.note, ...(kind === "refund" ? { reference: f.reference } : {}) };
      const r = await call(`orders/${o.id}/${path[0]}`, { method: path[1], body });
      notify(r.message || { payment: "Payment recorded.", refund: "Refund recorded.", charge: "Charge added." }[kind] || "Saved."); close(); done();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Modal title={`${T[0]} · ${o.number}`} sub={T[1]} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" busy={busy} onClick={save}>Save</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    <Field label="Amount (₹)" req hint={T[2]}><div className="ad-in-pre"><span>₹</span><input type="number" inputMode="decimal" min="0" step="0.01" value={f.amount} onChange={set("amount")} /></div></Field>
    {kind === "payment" && <div className="ad-row">
      <Field label="Method"><select value={f.method} onChange={set("method")}>{[["BANK_TRANSFER", "Bank transfer"], ["UPI", "UPI"], ["CASH", "Cash"], ["CHEQUE", "Cheque"], ["COD", "Cash on delivery"], ["RAZORPAY", "Razorpay (manual)"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Date received"><input type="date" value={f.paidAt} onChange={set("paidAt")} /></Field></div>}
    {(kind === "payment" || kind === "refund") && <Field label="Reference" hint="UTR, UPI reference or cheque number."><input value={f.reference} onChange={set("reference")} maxLength={80} /></Field>}
    <Field label={kind === "refund" ? "Reason" : kind === "charge" ? "What is this charge for?" : "Note"} req={kind === "refund" || kind === "charge"}><textarea rows={2} value={f.note} onChange={set("note")} maxLength={300} /></Field>
  </Modal>;
}
function TrackingDialog({ o, close, done }) {
  const { call, notify } = useAdmin();
  const t = o.tracking, d10 = x => x ? new Date(new Date(x).getTime() + 330 * 6e4).toISOString().slice(0, 10) : "";
  const [f, setF] = useState({ carrier: t.carrier || "", number: t.number || "", url: t.url || "", dispatchedAt: d10(t.dispatchedAt), expectedDeliveryAt: d10(t.expectedDeliveryAt) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => { setBusy(true); setErr(""); try { await call(`orders/${o.id}/tracking`, { method: "PUT", body: f }); notify("Tracking updated."); close(); done(); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return <Modal title={`Tracking · ${o.number}`} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" busy={busy} onClick={save}>Save tracking</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    <Field label="Courier company"><input value={f.carrier} onChange={set("carrier")} /></Field>
    <div className="ad-row"><Field label="Tracking number"><input value={f.number} onChange={set("number")} /></Field><Field label="Tracking link"><input type="url" value={f.url} onChange={set("url")} /></Field></div>
    <div className="ad-row"><Field label="Dispatch date"><input type="date" value={f.dispatchedAt} onChange={set("dispatchedAt")} /></Field><Field label="Expected delivery"><input type="date" value={f.expectedDeliveryAt} onChange={set("expectedDeliveryAt")} /></Field></div>
  </Modal>;
}

/* ---------- invoices ---------- */
function Invoices() {
  const [range, setRange] = useState({ range: "", from: "", to: "" }), [q, setQ] = useState("");
  const p = range.range ? `?range=${range.range}${range.range === "custom" ? `&from=${range.from}&to=${range.to}` : ""}` : "";
  const [d, reload, err] = useLoad("invoices" + p);
  const list = d?.invoices.filter(i => !q || (i.number + i.order + i.email).toLowerCase().includes(q.toLowerCase())) || [];
  return <>
    <PageHead title="Issued *Invoices*" sub="Every issued invoice is stored permanently with its own number." />
    <div className="ad-tools"><Search value={q} onChange={setQ} placeholder="Search invoice, order or email" /><RangePick value={range.range} from={range.from} to={range.to} allowAll onChange={setRange} /></div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">{!d ? <div style={{ padding: 18 }}><Skel rows={6} /></div> : !list.length ? <Empty icon="file" title="No invoices yet">Generate an invoice from an order’s invoice menu.</Empty>
      : <div className="ad-tblw"><table className="ad-tbl">
        <thead><tr><th>Invoice</th><th>Order</th><th>Issued</th><th className="num">Total</th><th>Email</th><th><span className="ad-sr">Actions</span></th></tr></thead>
        <tbody>{list.map(i => <tr key={i.id}><td><b>{i.number}</b></td><td><L to={`/orders?q=${i.order}&open=${i.orderId}`}>{i.order}</L><small>{i.email}</small></td><td className="nw">{dd(i.issuedAt)}</td><td className="num">{rs(i.total)}</td>
          <td>{i.sentAt ? <span className="ad-pill green">Sent {dd(i.sentAt)}</span> : i.emailStatus === "FAILED" ? <span className="ad-pill red">Send failed</span> : <span className="ad-pill grey">Not sent</span>}{i.sentTo && <small>{i.sentTo}</small>}</td>
          <td><Menu items={[{ label: "Preview", icon: "eye", href: fileUrl(`invoices/${i.id}/pdf`), target: "_blank" }, { label: "Download PDF", icon: "down", href: fileUrl(`invoices/${i.id}/pdf?download=1`), download: "" }, { label: "Open order to send", icon: "send", on: () => go(`/orders?q=${i.order}&open=${i.orderId}`) }]} /></td></tr>)}</tbody>
      </table></div>}</div>
  </>;
}

/* ---------- customers ---------- */
function Customers() {
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [d, reload, err] = useLoad("customers" + (dq ? "?q=" + encodeURIComponent(dq) : ""));
  return <>
    <PageHead title="Customer *Accounts*" sub="Customers sign in with a one-time email code." />
    <div className="ad-tools"><Search value={q} onChange={setQ} placeholder="Search name, email or mobile" /></div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">{!d ? <div style={{ padding: 18 }}><Skel rows={6} /></div> : !d.customers.length ? <Empty icon="users" title="No customers found" />
      : <div className="ad-tblw"><table className="ad-tbl">
        <thead><tr><th>Customer</th><th>Mobile</th><th className="num">Orders</th><th className="num">Order value</th><th>Joined</th><th>Status</th></tr></thead>
        <tbody>{d.customers.map(c => <tr key={c.id}><td><L to={`/orders/customers/${c.id}`} className="ad-strong">{c.name || "—"}</L><small>{c.email}</small></td><td>{c.phone || "—"}</td><td className="num">{c.orders}</td><td className="num">{rs(c.spent)}</td><td className="nw">{dd(c.createdAt)}</td>
          <td>{c.disabled ? <span className="ad-pill red">Blocked</span> : c.verified ? <span className="ad-pill green">Verified</span> : <span className="ad-pill grey">Unverified</span>}</td></tr>)}</tbody>
      </table></div>}</div>
  </>;
}
function CustomerDetail({ id }) {
  const { call, notify, can, confirm } = useAdmin();
  const [d, reload, err] = useLoad(`customers/${id}`);
  if (err) return <ErrorBox e={err} retry={reload} />;
  if (!d) return <Skel rows={8} />;
  const c = d.customer;
  const block = async v => { if (v && !(await confirm({ title: `Block ${c.email}?`, body: <p>They are signed out and can’t sign in or order until unblocked.</p>, ok: "Block customer", danger: true }))) return; try { await call(`customers/${c.id}`, { method: "POST", body: { disabled: v } }); notify(v ? "Customer blocked." : "Customer unblocked."); reload(); } catch (x) { notify(x.message, "err"); } };
  return <>
    <PageHead title={c.name || c.email} crumbs={[["/orders/customers", "Customers"], [null, c.name || c.email]]} sub={`${c.email}${c.phone ? " · " + c.phone : ""} · joined ${dd(c.createdAt)}`}>
      {can("customers:write") && <label className="ad-check"><Toggle on={!c.disabled} onChange={v => block(!v)} label="Account active" /> Account {c.disabled ? "blocked" : "active"}</label>}
    </PageHead>
    <div className="ad-grid2">
      <Card title="Orders" pad={false}>{!c.orders.length ? <Empty icon="orders" title="No orders yet" /> : <div className="ad-tblw"><table className="ad-tbl"><thead><tr><th>Order</th><th>Date</th><th className="num">Total</th><th>Status</th></tr></thead>
        <tbody>{c.orders.map(o => <tr key={o.id}><td><L to={`/orders?q=${o.number}&open=${o.id}`} className="ad-strong">{o.number}</L></td><td className="nw">{dd(o.placedAt)}</td><td className="num">{rs(o.total)}</td><td><Stage s={o.stage} /></td></tr>)}</tbody></table></div>}</Card>
      <Card title="Saved addresses">{!c.addresses.length ? <p className="ad-muted">No saved addresses.</p> : <div className="ad-kv">{c.addresses.map(a => <div key={a.id}><Ico n="truck" s={18} /><div><small>{a.label || "Address"}{a.isDefault ? " · default" : ""}</small><p>{addr(a)}</p></div></div>)}</div>}</Card>
    </div>
  </>;
}
