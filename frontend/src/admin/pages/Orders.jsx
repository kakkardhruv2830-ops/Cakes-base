import { hasSize } from "../../size.js";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { useAdmin, qs, setQs, rs, num, dd, dt, tm, fileUrl, go } from "../ctx.js";
import { Btn, Empty, ErrorBox, Field, Ico, L, Menu, Modal, NewBadge, PageHead, Pager, Pay, RangePick, Search, Skel, Stage, STAGE, Thumb, useDebounced, useLoad } from "../ui.jsx";
import { InvoiceModal } from "./InvoiceModal.jsx";
import { apiUrl } from "../../api.js";

/* Orders area: orders (expandable rows), and invoices */
export function OrdersArea({ rest }) {
  const { can } = useAdmin();
  const [sub, id] = rest;
  /* Customers moved to its own menu item; old links still work */
  useEffect(() => { if (sub === "customers") go("/customers" + (id ? "?open=" + id : ""), true); }, [sub, id]);
  if (sub === "customers") return null;
  return <div className="ad-page">
    <nav className="ad-subnav" aria-label="Orders sections">
      <L to="/orders" aria-current={!sub ? "page" : undefined}><Ico n="orders" s={18} />Orders</L>
      {can("invoices:read") && <L to="/orders/invoices" aria-current={sub === "invoices" ? "page" : undefined}><Ico n="file" s={18} />Invoices</L>}
    </nav>
    {sub === "invoices" ? <Invoices /> : <Orders />}
  </div>;
}

const TABS = [["", "All Orders"], ["NEW", "New"], ["IN_PROGRESS", "In Progress"], ["DISPATCHED", "Dispatched"], ["DELIVERED", "Delivered"], ["CANCELLED", "Cancelled"]];
const SORTS = [["date:desc", "Newest first"], ["date:asc", "Oldest first"], ["total:desc", "Highest total"], ["total:asc", "Lowest total"], ["freight:desc", "Highest freight"], ["customer:asc", "Customer A–Z"]];
const PAYS = [["", "All payments"], ["COD", "COD"], ["UPI", "Paid by QR"], ["PAID", "Paid"], ["UNPAID", "Not paid yet"], ["REFUNDED", "Refunded"]];

/* date ranges of the Orders page (India time, whole days, start and end included) */
const ORANGES = [["today", "Today"], ["yesterday", "Yesterday"], ["week", "This week"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom date range"], ["", "All time"]];

function Orders() {
  const q0 = qs();
  const [f, setF] = useState({ tab: q0.tab || "", q: q0.q || "", range: q0.range || "", from: q0.from || "", to: q0.to || "", payment: q0.payment || "", sort: q0.sort || "date:desc", page: +q0.page || 1, size: +q0.size || 10 });
  const [open, setOpen] = useState(q0.open ? +q0.open : null);
  const [chg, setChg] = useState(null); /* status picked in the list: { o, to } */
  const dq = useDebounced(f.q, 300);
  /* a custom range is sent once both dates are picked */
  const custom = f.range === "custom", rangeQ = custom ? (f.from && f.to ? { range: "custom", from: f.from, to: f.to } : {}) : { range: f.range };
  const params = new URLSearchParams(Object.entries({ tab: f.tab, q: dq, payment: f.payment, sort: f.sort, page: f.page, size: f.size, ...rangeQ }).filter(([, v]) => v !== "" && v != null)).toString();
  const [d, reload, err, busy] = useLoad("orders?" + params);
  const set = o => { const n = { ...f, page: 1, ...o }; setF(n); setOpen(null); setQs({ tab: n.tab, q: n.q, range: n.range, from: n.from, to: n.to, payment: n.payment, sort: n.sort === "date:desc" ? "" : n.sort, page: n.page > 1 ? n.page : "", size: n.size === 10 ? "" : n.size, open: "" }); };
  const toggle = id => setOpen(o => o === id ? null : id);
  const filtered = f.q || f.range || f.payment;
  const exportQs = new URLSearchParams(Object.entries({ tab: f.tab, q: dq, payment: f.payment, ...rangeQ }).filter(([, v]) => v)).toString();
  const sortBy = k => set({ sort: f.sort === `${k}:desc` ? `${k}:asc` : `${k}:desc` });
  const Th = ({ k, children, cls }) => <th className={cls} aria-sort={f.sort.startsWith(k + ":") ? (f.sort.endsWith("asc") ? "ascending" : "descending") : undefined}><button type="button" onClick={() => sortBy(k)}>{children}{f.sort.startsWith(k + ":") && <Ico n="chev" s={13} style={{ transform: f.sort.endsWith("asc") ? "rotate(180deg)" : "", marginLeft: 3 }} />}</button></th>;
  const t = d?.totals;
  /* the table area fills the rest of the screen, so its totals row is visible without scrolling the page */
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { const top = el.getBoundingClientRect().top + scrollY; el.style.maxHeight = Math.max(360, open ? innerHeight - 96 : innerHeight - top - 76) + "px";
      el.style.setProperty("--ow", el.clientWidth + "px"); /* opened details stay as wide as the visible table area */ };
    fit(); addEventListener("resize", fit); return () => removeEventListener("resize", fit);
  }, [!!d, open]);
  /* an opened order gets the whole screen: the table area moves to the top and its row to the top of the table */
  useEffect(() => {
    const el = box.current; if (!open || !el) return;
    const row = el.querySelector(`tr[aria-controls="od-${open}"]`); if (!row) return;
    const head = el.querySelector("thead")?.offsetHeight || 0;
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - 76, behavior: motion });
    el.scrollTo({ top: row.offsetTop - head, behavior: motion });
  }, [open]);

  return <>
    <PageHead title="Orders *Management*" sub="Track, update and invoice every order.">
      <a className="ad-btn ghost" href={fileUrl("orders/export.xlsx" + (exportQs ? "?" + exportQs : ""))} download><Ico n="down" s={18} />Export Excel</a>
      <a className="ad-btn ghost" href={fileUrl("orders/export.csv" + (exportQs ? "?" + exportQs : ""))} download><Ico n="down" s={18} />Export CSV</a>
    </PageHead>
    <div className="ad-tools">
      <Search value={f.q} onChange={v => set({ q: v })} placeholder="Search order ID, name, email or mobile" />
      <RangePick value={f.range} from={f.from} to={f.to} ranges={ORANGES} onChange={v => set(v)} />
      <select aria-label="Payment status" value={f.payment} onChange={e => set({ payment: e.target.value })}>{PAYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="Sort orders" value={f.sort} onChange={e => set({ sort: e.target.value })}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
    <div className="ad-tabs" role="tablist" aria-label="Order status">
      {TABS.map(([k, l]) => <button key={k} type="button" role="tab" className="ad-tab" aria-selected={f.tab === k} onClick={() => set({ tab: k })}>{l}<b>{d ? d.tabs[k || "ALL"] ?? 0 : "·"}</b></button>)}
    </div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">
      {!d ? <div style={{ padding: 18 }}><Skel rows={8} h={22} /></div> : <>
        <div ref={box} className="ad-tblw ad-otblw" style={{ opacity: busy ? .6 : 1, transition: "opacity .2s" }}>
          <table className="ad-tbl ad-otbl">
            <thead><tr><Th k="number">Order ID</Th><Th k="customer">Customer Name</Th><Th k="date">Date</Th><th className="num">Qty</th><th className="num">Subtotal</th><Th k="freight" cls="num">Freight</Th><th className="num">Logo Rates</th><Th k="total" cls="num">Grand Total</Th><th>Status</th></tr></thead>
            <tbody>{!d.orders.length ? <tr><td colSpan={9} className="ad-otbl-empty">
              <Empty icon="orders" title="No Orders Found" action={filtered || f.tab ? <Btn kind="ghost" icon="reset" onClick={() => set({ tab: "", q: "", range: "", from: "", to: "", payment: "" })}>Clear Filters</Btn> : null}>
                {filtered || f.tab ? "No orders match these filters." : "Orders placed on the website will appear here."}</Empty></td></tr>
              : d.orders.map(o => <Fragment key={o.id}>
              <tr className={`ad-orow${open === o.id ? " open" : ""}`} tabIndex={0} aria-expanded={open === o.id} aria-controls={`od-${o.id}`} aria-label={`Order ${o.number}, ${open === o.id ? "hide" : "show"} details`}
                onClick={() => toggle(o.id)} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(o.id); } }}>
                <td className="nw"><b>{o.number}</b>{o.containsSample && <small>sample prices</small>}</td>
                <td><span className="ad-ocust">{o.customer || o.email || "—"}</span>{o.company && <small>{o.company}</small>}</td>
                <td className="nw">{dd(o.placedAt)}<small>{tm(o.placedAt)}</small></td>
                <td className="num">{num(o.pieces)}</td>
                <td className="num">{rs(o.productSubtotal)}</td>
                <td className="num">{o.freightPending ? <span className="ad-pill amber">To quote</span> : rs(o.freight)}</td>
                <td className="num">{rs(o.logo)}</td>
                <td className="num"><b>{rs(o.total)}</b></td>
                <td><span className="ad-stcell"><StageSelect o={o} pick={to => setChg({ o, to })} />{o.isNew && <NewBadge />}</span></td>
              </tr>
              <tr className="ad-exp" id={`od-${o.id}`}><td colSpan={9} className="ad-exp-c" style={open === o.id ? undefined : { borderBottom: 0 }}>
                <div className={`ad-exp-in${open === o.id ? " on" : ""}`}><div>{open === o.id && <OrderDetail id={o.id} status={o.status} onChange={reload} />}</div></div>
              </td></tr>
            </Fragment>)}</tbody>
            <tfoot><tr className="ad-otot" aria-label={`Totals of ${num(t.count)} matching orders`}>
              <th scope="row">TOTAL</th><td /><td /><td />
              <td className="num">{rs(t.subtotal)}</td><td className="num">{rs(t.freight)}</td><td className="num">{rs(t.logo)}</td><td className="num">{rs(t.total)}</td><td />
            </tr></tfoot>
          </table>
        </div>
        <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} noun="orders" onPage={p => set({ page: p })} onSize={s => set({ size: s })} />
      </>}
    </div>
    {chg && <StageDialog o={chg.o} to={chg.to} close={() => setChg(null)} done={reload} />}
  </>;
}

/* ---------- status changes (with the dispatch form for "Dispatched") ---------- */
/* In Progress → Dispatched → Delivered (a placed order is In Progress at once; owner, 23 Dec 2026) */
function StageDialog({ o, to, close, done }) {
  const { call, notify } = useAdmin();
  const [site] = useState(() => api("site").catch(() => null));
  const [couriers, setCouriers] = useState([]);
  useEffect(() => { site.then(s => setCouriers(s?.shipping?.couriers || [])); }, [site]);
  const today = new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10);
  const [f, setF] = useState({ note: "", carrier: "", number: "", url: "", dispatchedAt: today, expectedDeliveryAt: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => { const v = e.target.value; setF(x => { const n = { ...x, [k]: v }; const cr = couriers.find(c => c.name === n.carrier); if ((k === "carrier" || k === "number") && cr?.trackingUrl && n.number) n.url = cr.trackingUrl.replace("{number}", n.number); return n; }); };
  const stage = to;
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await call(`orders/${o.id}/stage`, { method: "POST", body: { stage, note: f.note || undefined, ...(to === "DISPATCHED" && f.carrier.trim() ? { dispatch: { carrier: f.carrier, number: f.number, url: f.url, dispatchedAt: f.dispatchedAt, expectedDeliveryAt: f.expectedDeliveryAt } } : {}) } });
      notify(r.message); close(); done();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const T = { DISPATCHED: ["Mark as dispatched", "The parcel has left the factory. Stock is deducted once, now. The customer sees Dispatched and gets an email with the courier details you add."],
    DELIVERED: ["Mark as delivered", "The order is complete."], CANCELLED: ["Cancel order", "Reserved stock goes back on sale. Payments already received are not refunded automatically — record a refund separately."] }[to];
  return <Modal title={`${T[0]} · ${o.number}`} sub={T[1]} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Back</Btn><Btn kind={to === "CANCELLED" ? "danger" : "primary"} icon={to === "DISPATCHED" ? "truck" : to === "CANCELLED" ? "ban" : "check"} busy={busy} onClick={go}>{T[0]}</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    {to === "DISPATCHED" && o.freightPending && <div className="ad-note warn"><Ico n="warn" s={18} /><span>The freight charge hasn’t been set. Set it before dispatching.</span></div>}
    {to === "DISPATCHED" && <>
      <Field label="Courier company" hint="Optional. Add it now or later with Edit tracking."><input list="ad-couriers" value={f.carrier} onChange={set("carrier")} placeholder="e.g. Delhivery" autoComplete="off" /></Field>
      <datalist id="ad-couriers">{couriers.map(c => <option key={c.name} value={c.name} />)}</datalist>
      <div className="ad-row"><Field label="Tracking ID"><input value={f.number} onChange={set("number")} /></Field>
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
  const [send, setSend] = useState(false), [view, setView] = useState(false), [busy, setBusy] = useState(false);
  const inv = o.invoice;
  const generate = async () => {
    if (!(await confirm({ title: `Issue invoice for ${o.number}?`, body: <p>An invoice gets a permanent number and is stored as issued. It can’t be edited afterwards — later changes need a credit note or a separate charge.</p>, ok: "Generate invoice" }))) return;
    setBusy(true);
    try { const r = await call(`orders/${o.id}/invoice`, { method: "POST" }); notify(r.existed ? `Invoice ${r.invoice.number} already exists.` : `Invoice ${r.invoice.number} issued.`); done(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const items = [
    { label: inv ? "See invoice" : "Preview", icon: "eye", on: () => setView(true) },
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
          <Btn kind="ghost" icon="eye" onClick={() => setView(true)}>Preview Invoice</Btn>
          {o.freightPending && <p className="ad-muted" style={{ fontSize: 13 }}>Set the freight charge before issuing the invoice.</p>}</>}
      {inv && <p className="ad-muted" style={{ fontSize: 13 }}>{inv.number} · issued {dd(inv.issuedAt)}{inv.sentAt ? ` · sent to ${inv.sentTo} ${dt(inv.sentAt)}` : inv.emailStatus === "FAILED" ? " · last send failed" : " · not sent yet"}</p>}
    </div>
      : <div className="ad-invi"><Menu label={inv ? `Invoice ${inv.number}` : "Invoice options"} items={items} button={({ open, toggle }) =>
        <button type="button" className={`ad-ibtn${inv ? " has" : ""}`} aria-haspopup="menu" aria-expanded={open} aria-label={inv ? `Invoice ${inv.number}` : "Invoice options"} title={inv ? `${inv.number}${inv.sentAt ? " · sent" : ""}` : "No invoice yet"} onClick={e => { e.stopPropagation(); toggle(); }}>
          {busy ? <span className="ad-spin" /> : <Ico n="file" s={18} />}</button>} /></div>}
    {view && <InvoiceModal orders={[o]} close={() => setView(false)} done={done} />}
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
/* ---------- expanded order: items · customer & delivery · summary ---------- */
function OrderDetail({ id, status, onChange }) {
  const { can } = useAdmin();
  const [d, reload, err] = useLoad(`orders/${id}`);
  const [dlg, setDlg] = useState(null);
  const done = () => { reload(); onChange?.(); };
  /* the status was changed from the list while these details are open */
  useEffect(() => { if (d && status && d.order.status !== status) reload(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="ad-odet"><ErrorBox e={err} retry={reload} /></div>;
  if (!d) return <div className="ad-odet"><section><Skel rows={4} /></section><section><Skel rows={4} /></section><section><Skel rows={4} /></section></div>;
  const o = d.order, a = o.shippingAddress || {}, b = o.billingAddress || {};
  const sameAddr = JSON.stringify({ ...a, label: "" }) === JSON.stringify({ ...b, label: "" });
  const w = can("orders:write");
  return <div className="ad-odet">
    <section aria-label="Order items">
      <h3>Order Items <span className="ad-pill grey">{num(o.pieces)} pcs</span></h3>
      <div className="ad-items">{o.items.map(i => <div className="ad-oitem" key={i.id}>
        <div className="ad-item">
          <Thumb src={i.image} size={54} alt="" />
          <div><b>{i.name}</b>
            <small>{[hasSize(i.size) && i.size, i.colour, i.shape, i.thickness, `${num(i.qty)} pcs`].filter(Boolean).join(" · ")}</small>
            <small>{num(i.qty)} × {rs(i.unit)}{i.sample ? " · sample price" : ""}{i.hsn ? ` · HSN ${i.hsn}` : ""}</small></div>
          <div className="r"><b>{rs(i.total)}</b>{i.logo > 0 && <small>incl. logo {rs(i.logo)}</small>}{i.freight > 0 && <small>+ freight {rs(i.freight)}</small>}</div>
        </div>
        {i.customId && <ArtRow i={i} />}
      </div>)}</div>
      {o.note && <div className="ad-note" style={{ marginTop: 12 }}><Ico n="info" s={18} /><span><b>Customer note:</b> {o.note}</span></div>}
      {o.support?.length > 0 && <Support o={o} done={reload} />}
      <Notes o={o} done={reload} />
    </section>
    <section aria-label="Customer and delivery">
      <h3>Customer &amp; Delivery</h3>
      <div className="ad-kv">
        <div><Ico n="user" s={18} /><div><small>Customer</small><p>{o.customer || "—"}{o.company && <><br />{o.company}</>}{o.customerId && can("customers:read") && <><br /><L to={`/customers?open=${o.customerId}`}>View customer</L></>}</p></div></div>
        <div><Ico n="mail" s={18} /><div><small>Contact</small><p><a href={`mailto:${o.email}`}>{o.email}</a>{o.phone && <><br /><a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a></>}</p></div></div>
        <div><Ico n="truck" s={18} /><div><small>Shipping address</small><p>{addr(a)}</p></div></div>
        <div><Ico n="file" s={18} /><div><small>Billing address</small><p>{sameAddr ? "Same as shipping" : addr(b)}</p></div></div>
        {o.gstin && <div><Ico n="shield" s={18} /><div><small>GSTIN</small><p>{o.gstin}</p></div></div>}
        <div><Ico n="truck" s={18} /><div><small>Shipment <Stage s={o.stage} /></small><p>{o.tracking.carrier ? <>{o.tracking.carrier}{o.tracking.number && ` · ${o.tracking.number}`}{o.tracking.url && <><br /><a href={o.tracking.url} target="_blank" rel="noopener noreferrer">Tracking link</a></>}
          <br /><span className="ad-muted">Dispatched {dd(o.tracking.dispatchedAt)}{o.tracking.expectedDeliveryAt ? ` · expected ${dd(o.tracking.expectedDeliveryAt)}` : ""}{o.deliveredAt ? ` · delivered ${dd(o.deliveredAt)}` : ""}</span></> : o.stage === "CANCELLED" ? "Cancelled" : "Not dispatched yet"}</p>
          {w && o.tracking.carrier && <Btn kind="ghost sm" icon="edit" onClick={() => setDlg("tracking")}>Edit tracking</Btn>}</div></div>
      </div>
      <h3 style={{ marginTop: 16 }}>Order History</h3>
      <ol className="ad-timeline">{o.timeline.map((t, k) => {
        const label = t.status === "PENDING" ? "Order placed" : t.status === "CONFIRMED" ? "Confirmed" : STAGE[t.stage]?.[0] || t.status.charAt(0) + t.status.slice(1).toLowerCase();
        const note = t.note && t.note !== "Order placed" ? t.note : "";
        /* a later entry with the same status (freight, payment, refund) is headed by its note, not the status again */
        const repeat = k > 0 && o.timeline[k - 1].status === t.status && note;
        return <li key={k}>{repeat ? <b>{note}</b> : <><b>{label}</b>{note ? ` — ${note}` : ""}</>}<small>{dt(t.at)}{t.by ? ` · ${t.by}` : ""}</small></li>;
      })}</ol>
      {o.adjustments.length > 0 && <>
        <h3 style={{ marginTop: 16 }}>Changes to the total</h3>
        <ol className="ad-timeline">{o.adjustments.map((x, k) => <li key={k}>
          <b>{{ FREIGHT: "Freight changed", REFUND: "Refund", ADDITIONAL_CHARGE: "Additional charge" }[x.type] || x.type.charAt(0) + x.type.slice(1).toLowerCase()}</b> {x.amount > 0 ? "+" : x.amount < 0 ? "−" : ""}{rs(Math.abs(x.amount))}{x.note ? ` — ${x.note}` : ""}
          <small>{dt(x.at)}{x.by ? ` · ${x.by}` : ""} · {x.type === "REFUND" ? "received" : "total"} {rs(x.before)} → {rs(x.after)}</small></li>)}</ol>
      </>}
    </section>
    <section aria-label="Order summary">
      <h3>Order Summary <Stage s={o.stage} /></h3>
      <dl className="ad-dl">
        <dt>Product subtotal</dt><dd>{rs(o.productSubtotal)}</dd>
        <dt>Freight{w && !o.freightLocked && o.stage !== "CANCELLED" && <> · <button type="button" className="ad-link" onClick={() => setDlg("freight")}>{o.freightPending ? "set" : "edit"}</button></>}</dt>
        <dd>{o.freightPending ? <span className="ad-pill amber">To be quoted</span> : rs(o.freight)}</dd>
        <dt>Logo rate</dt><dd>{rs(o.logo)}</dd>
        {o.discount > 0 && <><dt>Discount</dt><dd>−{rs(o.discount)}</dd></>}
        {o.tax > 0 ? <><dt>GST {o.taxAdded ? "(added)" : "(included in prices)"}</dt><dd>{rs(o.tax)}</dd></> : <><dt>GST</dt><dd className="ad-muted">Not set on these products</dd></>}
        {o.adjustments.filter(x => x.type === "ADDITIONAL_CHARGE").map((x, k) => <Fragment key={k}><dt>{x.note || "Additional charge"}</dt><dd>{rs(x.amount)}</dd></Fragment>)}
        <dt className="tot">Grand total</dt><dd className="tot">{rs(o.total)}</dd>
        <dt>Payment</dt><dd><Pay m={o.paymentMethod} s={o.paymentStatus} /></dd>
        <dt>Amount paid</dt><dd>{rs(o.paidGross)}</dd>
        {o.refunded > 0 && <><dt>Refunded</dt><dd>−{rs(o.refunded)}</dd></>}
        <dt><b>Outstanding</b></dt><dd><b>{rs(o.outstanding)}</b></dd>
      </dl>
      {o.containsSample && <p className="ad-note" style={{ marginTop: 12 }}><Ico n="info" s={18} /><span>This order used SAMPLE prices.</span></p>}
      {o.payments.length > 0 && <ul className="ad-hist" style={{ marginTop: 10 }}>{o.payments.map(p => <li key={p.id}><span className={`d ${p.kind === "REFUND" ? "m" : "p"}`}>{p.kind === "REFUND" ? "−" : "+"}{rs(p.amount)}</span><span>{p.method?.replace("_", " ").toLowerCase()} {p.reference ? `· ${p.reference}` : ""}</span><small>{dt(p.at)}{p.by ? ` · ${p.by}` : ""}</small></li>)}</ul>}
      <InvoiceMenu o={o} done={done} full />
      {w && <UpdateStatus o={o} pick={setDlg} />}
      {w && <div className="ad-osum-a" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))" }}>
        {o.stage !== "CANCELLED" && o.outstanding > 0 && <Btn kind="soft sm" icon="rupee" onClick={() => setDlg("payment")}>Record payment</Btn>}
        {o.paidGross - o.refunded > 0 && <Btn kind="ghost sm" icon="reset" onClick={() => setDlg("refund")}>Record refund</Btn>}
        {o.stage !== "CANCELLED" && o.freightLocked && <Btn kind="ghost sm" icon="plus" onClick={() => setDlg("charge")}>Add charge</Btn>}
      </div>}
    </section>
    {["DISPATCHED", "DELIVERED", "CANCELLED"].includes(dlg) && <StageDialog o={o} to={dlg} close={() => setDlg(null)} done={done} />}
    {dlg === "freight" && <MoneyDialog o={o} kind="freight" close={() => setDlg(null)} done={done} />}
    {dlg === "payment" && <MoneyDialog o={o} kind="payment" close={() => setDlg(null)} done={done} />}
    {dlg === "refund" && <MoneyDialog o={o} kind="refund" close={() => setDlg(null)} done={done} />}
    {dlg === "charge" && <MoneyDialog o={o} kind="charge" close={() => setDlg(null)} done={done} />}
    {dlg === "tracking" && <TrackingDialog o={o} close={() => setDlg(null)} done={done} />}
  </div>;
}

/* Update status: the next steps this order can take (In Progress → Dispatched → Delivered, or Cancelled) */
const nextOf = s => (["PENDING", "CONFIRMED", "PROCESSING", "PACKED"].includes(s) ? ["DISPATCHED", "CANCELLED"] : ["SHIPPED", "IN_TRANSIT"].includes(s) ? ["DELIVERED"] : []);
/* status dropdown in the orders list: always In Progress, Dispatched and Delivered (owner, 23 Dec 2026). Steps the order cannot
   move to now are greyed out; cancelling is in the order details. Every choice is confirmed in StageDialog. */
const PICK = ["IN_PROGRESS", "DISPATCHED", "DELIVERED"];
function StageSelect({ o, pick }) {
  const { can } = useAdmin();
  const opts = nextOf(o.status);
  if (!can("orders:write") || !opts.length) return <Stage s={o.stage} />;
  return <label className={`ad-stsel ${STAGE[o.stage][1]}`} onClick={e => e.stopPropagation()}><span className="ad-sr">Change status of {o.number}</span>
    <select value={o.stage} onChange={e => pick(e.target.value)}>
      {PICK.map(s => <option key={s} value={s} disabled={s !== o.stage && !opts.includes(s)}>{STAGE[s][0]}</option>)}
    </select></label>;
}
function UpdateStatus({ o, pick }) {
  const opts = nextOf(o.status);
  if (!opts.length) return null;
  return <div className="ad-osum-a ad-updst"><Menu label={`Update status of ${o.number}`} align="left" items={opts.map(s => ({ label: s === "CANCELLED" ? "Cancel order" : `Mark ${STAGE[s][0].toLowerCase()}`, icon: s === "DISPATCHED" ? "truck" : s === "CANCELLED" ? "ban" : "check", danger: s === "CANCELLED", on: () => pick(s) }))}
    button={({ open, toggle }) => <button type="button" className="ad-btn" aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); toggle(); }}><Ico n="reset" s={18} />Update Status<Ico n="chev" s={16} /></button>} /></div>;
}

/* ---------- a printed line's artwork: one compact row, a preview window and the production downloads ---------- */
const mmIn = mm => (mm / 25.4).toFixed(2).replace(/\.?0+$/, "");
const artFile = (id, k) => fileUrl(`customizations/${id}/file/${k}`);
function artDownloads(i) {
  const r = i.art;
  return [
    r?.ready && { label: "Clean PDF", icon: "file", href: artFile(i.customId, "pdf"), download: "" },
    r?.ready && { label: "Transparent PNG", icon: "image", href: artFile(i.customId, "png"), download: "" },
    { label: r?.method === "TEXT" ? "Original text artwork" : "Original uploaded file", icon: "down", href: artFile(i.customId, "original"), download: "" },
    r?.ready && r?.light && { label: "White-on-black proof PDF", icon: "eye", href: artFile(i.customId, "proof"), download: "" },
  ];
}
function ArtRow({ i }) {
  const [view, setView] = useState(false);
  const r = i.art, d = i.design || {};
  const w = r?.wMm ?? d.printWmm, h = r?.hMm ?? d.printHmm, ink = r?.inkName || (d.ink === "GOLD" ? "Metallic gold" : "Black");
  const review = r?.artwork && (r.artwork.status !== "READY" || r.artwork.approval === "PENDING" || r.artwork.approval === "REJECTED");
  return <div className="ad-artrow">
    <span className={`ad-artth${r?.light ? " dark" : ""}`}>{r?.ready ? <img src={artFile(i.customId, "clean")} alt="" loading="lazy" /> : <b>{(r?.artwork?.ext || "file").toUpperCase()}</b>}</span>
    <div className="ad-artrow-t">
      <b>{ink} print · {mmIn(w)} × {mmIn(h)} in · {r?.position || d.position}</b>
      <small>{r?.method === "TEXT" ? `Text: ${[r.text1, r.text2].filter(Boolean).join(" / ")}` : r?.artwork?.name || d.artworkName || "Logo"}{review && <> · <span className="ad-warn-t">{r.artwork.status !== "READY" ? "needs manual review" : r.artwork.approval === "REJECTED" ? "artwork rejected" : "awaiting approval"}</span></>}</small>
    </div>
    <div className="ad-artrow-a">
      <button type="button" className="ad-btn ghost sm" onClick={() => setView(true)}><Ico n="eye" s={16} />View</button>
      <Menu label={`Download artwork for ${i.name}`} items={artDownloads(i)} button={({ open, toggle }) =>
        <button type="button" className="ad-btn sm" aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); toggle(); }}><Ico n="down" s={16} />Download artwork</button>} />
    </div>
    {view && <ArtView i={i} close={() => setView(false)} />}
  </div>;
}
const APPROVAL = { AUTO: ["Automatic", "grey"], PENDING: ["Needs review", "amber"], APPROVED: ["Approved", "green"], REJECTED: ["Rejected", "red"] };
function ArtView({ i, close }) {
  const { can, call, notify } = useAdmin();
  const [d, reload, err] = useLoad(`customizations/${i.customId}`);
  const [busy, setBusy] = useState(false);
  const r = i.art || {}, c = d?.customization, a = c?.artwork;
  const setApproval = async approval => {
    setBusy(true);
    try { await call(`artwork/${a.id}/approval`, { method: "POST", body: { approval } }); notify(`Artwork marked ${APPROVAL[approval][0].toLowerCase()}.`); reload(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const [al, ac] = APPROVAL[a?.approval] || APPROVAL.AUTO;
  return <Modal wide title={`Artwork · ${i.name}`} sub={`${[hasSize(i.size) && i.size, i.colour, `${num(i.qty)} pcs`].filter(Boolean).join(" · ")}`} onClose={close}
    foot={<><Btn kind="ghost" onClick={close}>Close</Btn><Menu label="Download artwork" align="right" items={artDownloads(i)} button={({ open, toggle }) =>
      <button type="button" className="ad-btn" aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); toggle(); }}><Ico n="down" s={18} />Download artwork</button>} /></>}>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-artv">
      <figure><div className={`ad-artv-bg${r.light ? " dark" : ""}${r.ready ? "" : " none"}`}>{r.ready ? <img src={artFile(i.customId, "clean")} alt="Artwork with the background removed" /> : <p>No automatic conversion for this {r.artwork?.ext?.toUpperCase() || ""} file. Download the original to check it.</p>}</div>
        <figcaption>{r.ready ? "Background removed" : "Original file kept for manual review"}{!r.ready ? "" : r.light ? " · shown on black because the artwork is white" : " · checkerboard = transparent"}</figcaption></figure>
      <figure><div className="ad-artv-pv">{r.preview ? <img src={apiUrl(`customizations/${i.customId}/preview.png`)} alt="The customised cake base" /> : <p>No preview saved.</p>}</div>
        <figcaption>On the cake base{r.ready ? "" : " · print area outlined"}</figcaption></figure>
    </div>
    {!c ? !err && <Skel rows={3} /> : <dl className="ad-artv-dl">
      <div><dt>Printing colour</dt><dd>{c.inkName || r.inkName}</dd></div>
      <div><dt>Print size</dt><dd>{c.printWmm} × {c.printHmm} mm ({mmIn(c.printWmm)} × {mmIn(c.printHmm)} in)</dd></div>
      <div><dt>Position</dt><dd>{c.position}</dd></div>
      <div><dt>Method</dt><dd>{c.methodName}</dd></div>
      {c.method === "TEXT" ? <><div><dt>Text</dt><dd>{c.text1}{c.text2 ? <><br />{c.text2}</> : null}</dd></div>
        <div><dt>Font</dt><dd>{c.font}{c.bold ? ", bold" : ""}{c.textCase !== "ORIGINAL" ? `, ${c.textCase.toLowerCase()}case` : ""}</dd></div></>
        : <div><dt>File</dt><dd>{a?.name || "—"}{a?.ext ? ` (${a.ext.toUpperCase()}${a.pages > 1 ? `, page ${a.page} of ${a.pages}` : ""})` : ""}</dd></div>}
      <div><dt>Artwork check</dt><dd><span className={`ad-pill ${ac}`}>{al}</span></dd></div>
    </dl>}
    {a?.note && <p className="ad-muted" style={{ fontSize: 13, marginTop: 8 }}>{a.note}</p>}
    {can("orders:write") && a && <div className="ad-art-dl">
      {a.approval !== "APPROVED" && <Btn kind="primary sm" busy={busy} onClick={() => setApproval("APPROVED")}>Approve artwork</Btn>}
      {a.approval !== "REJECTED" && <Btn kind="ghost sm" busy={busy} onClick={() => setApproval("REJECTED")}>Reject</Btn>}
      {a.approval !== "PENDING" && <Btn kind="ghost sm" busy={busy} onClick={() => setApproval("PENDING")}>Mark for review</Btn>}
    </div>}
  </Modal>;
}

const addr = a => !a?.line1 ? "—" : <>{a.name}{a.company ? `, ${a.company}` : ""}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}{a.phone && <><br />{a.phone}</>}</>;

/* problems the customer reported from Track Order → Contact Support */
function Support({ o, done }) {
  const { can, call, notify } = useAdmin();
  const [busy, setBusy] = useState(0);
  const resolve = async id => { setBusy(id); try { await call(`orders/${o.id}/support/${id}/resolve`, { method: "POST" }); notify("Marked resolved."); done(); } catch (x) { notify(x.message, "err"); } finally { setBusy(0); } };
  return <>
    <h3 style={{ marginTop: 6 }}>Customer support requests</h3>
    <ul className="ad-sup">{o.support.map(r => <li key={r.id} className={r.status === "OPEN" ? "open" : undefined}>
      <div className="ad-sup-h"><b>{r.issueLabel}</b><span className={`ad-pill ${r.status === "OPEN" ? "amber" : "green"}`}>{r.status === "OPEN" ? "Open" : "Resolved"}</span></div>
      <small>{r.item} · {dt(r.at)}{r.phone ? ` · ${r.phone}` : ""}</small>
      <p>{r.message}</p>
      {r.status === "OPEN" && can("orders:write") && <Btn kind="ghost sm" icon="ok" busy={busy === r.id} onClick={() => resolve(r.id)}>Mark resolved</Btn>}
    </li>)}</ul>
  </>;
}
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
function MoneyDialog({ o, kind, close, done }) {
  const { call, notify } = useAdmin();
  const net = o.paidGross - o.refunded;
  const init = { freight: o.freightPending ? "" : String(o.freight), payment: String(o.outstanding), refund: "", charge: "" }[kind];
  const [f, setF] = useState({ amount: init, note: "", reference: "", method: o.paymentMethod === "RAZORPAY" ? "RAZORPAY" : o.paymentMethod === "COD" ? "COD" : "BANK_TRANSFER", paidAt: new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const amt = Number(f.amount || 0);
  const T = {
    freight: ["Set freight charge", `The new total is recalculated and the customer is emailed when email is set up.${o.paymentMethod === "COD" ? " The invoice is issued with this total, so check the amount: freight can’t be changed afterwards." : ""}`, `New total ${rs(o.total - (o.freightPending ? 0 : o.freight) + amt)}`],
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
