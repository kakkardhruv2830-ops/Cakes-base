import { hasSize } from "../../size.js";
import { Fragment, useState } from "react";
import { useAdmin, qs, setQs, rs, num, dd, tm } from "../ctx.js";
import { Btn, Empty, ErrorBox, Ico, L, PageHead, Pager, Pay, Search, Skel, Stage, Thumb, Toggle, useDebounced, useLoad } from "../ui.jsx";
import { InvoiceModal } from "./InvoiceModal.jsx";

/* Customers: numbered list; a row opens to everything that customer has ordered */
export function Customers() {
  const { can } = useAdmin();
  const q0 = qs();
  const [q, setQ] = useState(q0.q || ""), [open, setOpen] = useState(q0.open ? +q0.open : null), [page, setPage] = useState(1), [size, setSize] = useState(25), [inv, setInv] = useState(null);
  const dq = useDebounced(q);
  const [d, reload, err] = useLoad("customers" + (dq ? "?q=" + encodeURIComponent(dq) : ""));
  const all = d?.customers || [];
  /* a link to one customer opens on the page that customer is on */
  const [jumped, setJumped] = useState(!q0.open);
  if (d && !jumped) { const k = all.findIndex(c => c.id === open); setJumped(true); if (k >= 0) setPage(Math.floor(k / size) + 1); }
  const list = all.slice((page - 1) * size, page * size);
  const toggle = id => { const v = open === id ? null : id; setOpen(v); setQs({ open: v }); };
  const seeInvoice = c => <Btn kind="ghost sm" icon="file" disabled={!c.orders} title={c.orders ? undefined : "No orders yet"} onClick={() => setInv(c.invoiceOrders)}>See invoice</Btn>;
  const status = c => c.disabled ? <span className="ad-pill red">Blocked</span> : c.verified ? <span className="ad-pill green">Verified</span> : <span className="ad-pill grey">Unverified</span>;
  return <div className="ad-page">
    <PageHead title="Customer *Details*" sub="Open a customer to see everything they have ordered." />
    <div className="ad-tools"><Search value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search name, email or mobile" /></div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">{!d ? !err && <div style={{ padding: 18 }}><Skel rows={6} /></div> : !all.length ? <Empty icon="users" title="No customers found">{dq ? "Try another name, email or mobile number." : "Customers appear here when they sign up on the website."}</Empty> : <>
      <div className="ad-tblw ad-cust-d"><table className="ad-tbl ad-otbl ad-ctbl">
        <thead><tr><th>S. No.</th><th>Customer Name</th><th>Email</th><th>Mobile</th><th className="num">Orders</th><th className="num">Order Value</th><th>Last Order</th>{can("invoices:read") && <th>Invoice</th>}<th><span className="ad-sr">Order details</span></th></tr></thead>
        <tbody>{list.map((c, k) => <Fragment key={c.id}>
          <tr className={`ad-orow${open === c.id ? " open" : ""}`} onClick={e => { if (!e.target.closest("button,a")) toggle(c.id); }}>
            <td>{(page - 1) * size + k + 1}</td>
            <td><b>{c.name || "—"}</b>{c.company && <small>{c.company}</small>}{(c.disabled || !c.verified) && <div style={{ marginTop: 4 }}>{status(c)}</div>}</td>
            <td className="em"><a href={`mailto:${c.email}`}>{c.email}</a></td><td className="nw">{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : "—"}</td>
            <td className="num">{num(c.orders)}</td><td className="num"><b>{rs(c.spent)}</b></td><td className="nw">{c.lastOrderAt ? dd(c.lastOrderAt) : "—"}</td>
            {can("invoices:read") && <td>{seeInvoice(c)}</td>}
            <td><button type="button" className="ad-chevb" aria-expanded={open === c.id} aria-label={`${open === c.id ? "Hide" : "Show"} orders of ${c.name || c.email}`} onClick={() => toggle(c.id)}><Ico n="chev" s={18} /></button></td>
          </tr>
          <tr className="ad-exp"><td colSpan={can("invoices:read") ? 9 : 8} className="ad-exp-c" style={open === c.id ? undefined : { borderBottom: 0 }}>
            <div className={`ad-exp-in${open === c.id ? " on" : ""}`}><div>{open === c.id && <History id={c.id} see={setInv} status={status} onChange={reload} />}</div></div></td></tr>
        </Fragment>)}</tbody></table></div>
      <div className="ad-ocards ad-cust-m">{list.map((c, k) => <div key={c.id} className={`ad-ocard${open === c.id ? " open" : ""}`}>
        <button type="button" aria-expanded={open === c.id} onClick={() => toggle(c.id)}>
          <span className="id">{(page - 1) * size + k + 1}. {c.name || "—"}</span><span className="amt">{rs(c.spent)}</span>
          <span className="meta" style={{ gridColumn: "1 / -1", overflowWrap: "anywhere" }}>{c.email}<br />{c.phone || "No mobile number"}</span>
          <span className="row">{status(c)}<span className="ad-pill gold">{c.orders} order{c.orders === 1 ? "" : "s"}</span><Ico n="chev" s={18} style={{ marginLeft: "auto", transform: open === c.id ? "rotate(180deg)" : "", transition: "transform .25s" }} /></span>
        </button>
        {can("invoices:read") && <div className="ad-cust-inv">{seeInvoice(c)}</div>}
        {open === c.id && <History id={c.id} see={setInv} status={status} onChange={reload} />}
      </div>)}</div>
      <Pager page={page} pages={Math.ceil(all.length / size)} total={all.length} size={size} noun="customers" onPage={setPage} onSize={s => { setSize(s); setPage(1); }} />
    </>}</div>
    {inv && <InvoiceModal orders={inv} close={() => setInv(null)} done={reload} />}
  </div>;
}

function History({ id, see, status, onChange }) {
  const { can, call, notify, confirm } = useAdmin();
  const [d, reload, err] = useLoad(`customers/${id}`);
  if (err) return <div className="ad-chist"><ErrorBox e={err} retry={reload} /></div>;
  if (!d) return <div className="ad-chist"><Skel rows={4} /></div>;
  const c = d.customer;
  const block = async v => {
    if (v && !(await confirm({ title: `Block ${c.email}?`, body: <p>They are signed out and can’t sign in or order until unblocked.</p>, ok: "Block customer", danger: true }))) return;
    try { await call(`customers/${c.id}`, { method: "POST", body: { disabled: v } }); notify(v ? "Customer blocked." : "Customer unblocked."); reload(); onChange(); } catch (x) { notify(x.message, "err"); }
  };
  return <div className="ad-chist">
    <div className="ad-chist-h">{status(c)}<span>Joined {dd(c.createdAt)}</span>
      {can("customers:write") && <label className="ad-check"><Toggle small on={!c.disabled} onChange={v => block(!v)} label="Account active" /> Account {c.disabled ? "blocked" : "active"}</label>}</div>
    {c.addresses.length > 0 && <details className="ad-cadr"><summary>Saved addresses ({c.addresses.length})</summary><div>{c.addresses.map(a => <p key={a.id}><b>{a.label || a.name}{a.isDefault ? " · default" : ""}</b><br />{[a.company, a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`, a.phone].filter(Boolean).join(", ")}</p>)}</div></details>}
    {!c.orders.length ? <p className="ad-muted">No orders yet.</p> : c.orders.map(o => <section key={o.id} className="ad-cord">
      <header><div>{can("orders:read") ? <L to={`/orders?q=${o.number}&open=${o.id}`} className="ad-strong">{o.number}</L> : <b>{o.number}</b>}<small>{dd(o.placedAt)}, {tm(o.placedAt)}</small></div>
        <Stage s={o.stage} /><Pay m={o.paymentMethod} s={o.paymentStatus} />
        {can("invoices:read") && <Btn kind="ghost sm" icon="file" onClick={() => see([o])}>See invoice</Btn>}</header>
      <div className="ad-items">{o.items.map(i => <div className="ad-item" key={i.id}><Thumb src={i.image} size={48} /><div><b>{i.name}</b><small>{[hasSize(i.size) && i.size, i.colour, i.sku].filter(Boolean).join(" · ")}{i.sample ? " · sample price" : ""}</small></div>
        <div className="r"><b>{rs(i.total)}</b><small>{num(i.qty)} × {rs(i.unit)}</small></div></div>)}</div>
      <dl><div><dt>Pieces</dt><dd>{num(o.pieces)}</dd></div><div><dt>Subtotal</dt><dd>{rs(o.subtotal)}</dd></div>{o.discount > 0 && <div><dt>Discount</dt><dd>−{rs(o.discount)}</dd></div>}
        <div><dt>Freight</dt><dd>{o.freightPending ? "To quote" : o.freight ? rs(o.freight) : "Free"}</dd></div>{o.tax > 0 && <div><dt>Tax{o.taxAdded ? "" : " (included)"}</dt><dd>{rs(o.tax)}</dd></div>}
        <div><dt>Total</dt><dd><b>{rs(o.total)}</b></dd></div><div><dt>Paid</dt><dd>{rs(o.paid)}</dd></div>
        {(o.tracking.number || o.tracking.carrier) && <div><dt>Courier</dt><dd>{o.tracking.url ? <a href={o.tracking.url} target="_blank" rel="noopener noreferrer">{o.tracking.carrier} {o.tracking.number}</a> : `${o.tracking.carrier} ${o.tracking.number}`}</dd></div>}</dl>
    </section>)}
  </div>;
}
