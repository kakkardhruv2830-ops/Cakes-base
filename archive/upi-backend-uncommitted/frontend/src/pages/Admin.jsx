import { useCallback, useEffect, useState } from "react";
import { admin, download, getPricing, invoiceUrl } from "../api.js";
import { byId, COLOURS, inr, rupees } from "../data.js";
import { useStore } from "../store.jsx";

/* Owner's inbox, not linked from the menus. Needs the server's ADMIN_TOKEN, kept only for this browser tab.
   #/admin, #/admin/<SB-ref>          enquiries and quote requests
   #/admin/orders, #/admin/orders/<SO-ref>  paid online orders
   #/admin/prices                     the price list the site and checkout use */
const KEY = "sb-admin";
const readTok = () => { try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; } };
const keepTok = t => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

const ST = { new: "New", contacted: "Contacted", quoted: "Quoted", won: "Won", lost: "Lost", spam: "Spam" };
const FILTERS = [["open", "Open"], ["new", "New"], ["contacted", "Contacted"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"], ["spam", "Spam"], ["", "All"]];
export const OST = { pending_payment: "Awaiting payment", paid: "Paid", processing: "Processing", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };
const OFILTERS = [["open", "To do"], ["pending_payment", "Awaiting payment"], ["paid", "Paid"], ["processing", "Processing"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["cancelled", "Cancelled"], ["", "All"]];
const when = iso => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const digits = p => p.replace(/[^\d+]/g, "");
const wa = p => { let d = p.replace(/\D/g, ""); if (d.length === 10) d = "91" + d; return `https://wa.me/${d}`; };
const addr = a => [a.line1, a.line2, `${a.city}, ${a.state} ${a.pin}`].filter(Boolean).join(", ");

export function Admin({ on, b, c }) {
  const { toast } = useStore();
  const [tok, setTok] = useState(readTok);
  const [err, setErr] = useState("");
  const tab = b === "orders" ? "orders" : b === "prices" ? "prices" : "enq";

  const fail = useCallback(e => {
    if (e.status === 401) { keepTok(""); setTok(""); setErr("That admin token is not right."); }
    else setErr(e.status === 0 ? "The server is not reachable. Is the backend running?" : e.message);
  }, []);
  useEffect(() => setErr(""), [tab]);

  if (!on) return <section aria-label="Owner’s inbox" />;
  return (
    <section className="on" id="v-admin" aria-label="Owner’s inbox"><div className="page wrap adm">
      {!tok ? <Login err={err} onToken={t => { keepTok(t); setTok(t); setErr(""); }} /> : <>
        <div className="adm-top">
          <div><span className="kicker">Owner’s inbox</span><h1 className="pt adm-h">{{ enq: "Enquiries", orders: "Orders", prices: "Prices & invoice" }[tab]}</h1></div>
          <div className="adm-acts">
            <button className="btn btn-o btn-sm" type="button" onClick={() => { keepTok(""); setTok(""); }}>Log out</button>
          </div>
        </div>
        <nav className="adm-tabs" aria-label="Inbox sections">
          {[["#/admin", "enq", "Enquiries"], ["#/admin/orders", "orders", "Orders"], ["#/admin/prices", "prices", "Prices & invoice"]].map(([h, k, l]) =>
            <a key={k} href={h} aria-current={tab === k ? "page" : undefined}>{l}</a>)}
        </nav>
        {err && <p className="adm-err" role="alert">{err}</p>}
        {tab === "enq" && <Enquiries tok={tok} refId={b} fail={fail} toast={toast} />}
        {tab === "orders" && <Orders tok={tok} refId={c} fail={fail} toast={toast} />}
        {tab === "prices" && <><Prices tok={tok} fail={fail} toast={toast} /><InvoiceSettings tok={tok} fail={fail} toast={toast} /></>}
      </>}
    </div></section>
  );
}

function Login({ err, onToken }) {
  const [v, setV] = useState("");
  return (
    <form className="q adm-login" onSubmit={e => { e.preventDefault(); if (v.trim()) onToken(v.trim()); }}>
      <span className="kicker">Owner’s inbox</span>
      <h1 className="h3" style={{ marginTop: 8 }}>Enquiries, orders &amp; prices</h1>
      <p className="hint">Enter the admin token set on the server (ADMIN_TOKEN). It is kept only until this tab closes.</p>
      <label htmlFor="admT">Admin token</label>
      <input id="admT" type="password" autoComplete="current-password" value={v} onChange={e => setV(e.target.value)} />
      {err && <p className="adm-err" role="alert">{err}</p>}
      <button className="btn btn-p" type="submit" style={{ marginTop: 16 }}>Open inbox</button>
    </form>
  );
}

/* a filterable, searchable list with "show more"; shared by enquiries and orders */
function useList(on, fetchPage, deps) {
  const [list, setList] = useState(null);
  const [counts, setCounts] = useState({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (more = false) => {
    setBusy(true);
    try {
      const offset = more && list ? list.items.length : 0;
      const { r, counts } = await fetchPage(offset);
      setList(l => (more && l ? { ...r, items: [...l.items, ...r.items] } : r));
      setCounts(counts);
    } finally { setBusy(false); }
  }, [list, fetchPage]);
  const [status, q] = deps;
  useEffect(() => { if (!on) return; const t = setTimeout(() => load(false).catch(() => {}), q ? 300 : 0); return () => clearTimeout(t); },
    [on, status, q]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, counts, busy, load };
}

function Enquiries({ tok, refId, fail, toast }) {
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const fetchPage = useCallback(async offset => {
    try {
      const [r, s] = await Promise.all([admin.list(tok, { status, q, offset, limit: 30 }), admin.stats(tok)]);
      return { r, counts: s.counts };
    } catch (e) { fail(e); throw e; }
  }, [tok, status, q, fail]);
  const { list, counts, busy, load } = useList(true, fetchPage, [status, q]);
  const open = (counts.new || 0) + (counts.contacted || 0) + (counts.quoted || 0);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return <>
    <div className="adm-acts adm-sub">
      <button className="btn btn-o btn-sm" type="button" onClick={() => admin.exportCsv(tok, { status: status === "open" ? "" : status, q })
        .then(b => download(b, `enquiries-${new Date().toISOString().slice(0, 10)}.csv`), fail)}>Export CSV</button>
    </div>
    <div className={refId ? "adm-grid has-d" : "adm-grid"}>
      <div className="adm-list">
        <div className="adm-chips" role="group" aria-label="Filter by status">
          {FILTERS.map(([k, l]) => <button key={k || "all"} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>
            {l} <span>{k === "open" ? open : k ? counts[k] || 0 : total}</span></button>)}
        </div>
        <label className="sr" htmlFor="admQ">Search enquiries</label>
        <input id="admQ" className="s-in" type="search" placeholder="Search name, phone, reference…" value={q} onChange={e => setQ(e.target.value)} />
        {list && !list.items.length && <p className="adm-empty">{busy ? "Loading…" : "No enquiries here yet."}</p>}
        <ul className="adm-rows">
          {list?.items.map(e => (
            <li key={e.ref}><a className={refId === e.ref ? "adm-row on" : "adm-row"} href={`#/admin/${e.ref}`} aria-current={refId === e.ref ? "true" : undefined}>
              <span className="r1"><b>{e.name}</b><i className={`adm-st s-${e.status}`}>{ST[e.status] || e.status}</i></span>
              <span className="r2">{e.ref} · {when(e.created_at)} · {e.kind === "bulk" ? "Bulk enquiry" : "Quote"}</span>
              <span className="r3">{e.phone}{e.item_count ? ` · ${e.item_count} item${e.item_count > 1 ? "s" : ""}` : ""}{e.custom_count ? " · logo" : ""}{e.estimate ? ` · ${inr(e.estimate)}` : ""}</span>
            </a></li>))}
        </ul>
        {list && list.items.length < list.total && <button className="btn btn-o btn-sm adm-more" type="button" disabled={busy} onClick={() => load(true).catch(() => {})}>
          {busy ? "Loading…" : `Show more (${list.total - list.items.length})`}</button>}
      </div>
      {refId && <Detail key={refId} tok={tok} refId={refId} fail={fail} toast={toast} onChanged={() => load(false).catch(() => {})} />}
    </div>
  </>;
}

function Detail({ tok, refId, fail, toast, onChanged }) {
  const [e, setE] = useState(null);
  const [st, setSt] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { admin.get(tok, refId).then(d => { setE(d); setSt(d.status); }, fail); }, [tok, refId, fail]);

  if (!e) return <div className="adm-d"><a className="adm-back" href="#/admin">← All enquiries</a><p className="adm-empty">Loading…</p></div>;
  const save = async ev => {
    ev.preventDefault();
    setSaving(true);
    try {
      const d = await admin.update(tok, e.ref, { status: st, note: note.trim() });
      setE(d); setNote(""); toast(`${e.ref} saved`); onChanged();
    } catch (x) { x.status === 422 ? toast(x.message) : fail(x); } finally { setSaving(false); }
  };
  const logos = [...new Set(e.items.map(i => i.logo_id).filter(Boolean))];

  return (
    <article className="adm-d" aria-labelledby="admDH">
      <a className="adm-back" href="#/admin">← All enquiries</a>
      <div className="adm-dh"><h2 id="admDH" className="h3">{e.name}</h2><i className={`adm-st s-${e.status}`}>{ST[e.status]}</i></div>
      <p className="adm-meta">{e.ref} · {e.kind === "bulk" ? "Bulk enquiry" : "Quote request"} · {when(e.created_at)}</p>
      <Contact phone={e.phone} email={e.email} subject={`Your enquiry ${e.ref} — Shree Balaji Agro Industries`} />
      {e.product && <p className="adm-f"><b>Product</b>{e.product}</p>}
      {e.message && <div className="adm-f"><b>Message</b><p className="adm-msg">{e.message}</p></div>}
      {e.items.length > 0 && <div className="adm-f"><b>Items</b>
        <ul className="adm-items">{e.items.map(i => {
          const p = byId(i.product_id);
          return <li key={i.id}>
            <span className="n">{i.name}</span>
            <span>{i.size} · {(COLOURS[i.colour] || { n: i.colour }).n} · {i.qty.toLocaleString("en-IN")} pieces</span>
            {i.custom ? <span className="lg">Logo print{i.print_text ? ` · text “${i.print_text}”` : ""}{i.logo_id ? "" : " · no logo file sent"}</span> : null}
            <span className="pr">{inr(i.unit_price)} / piece → {inr(i.line_total)}{p ? "" : " · product no longer listed"}</span>
          </li>;
        })}</ul>
        <p className="adm-sum">Estimate <span className="sample">SAMPLE</span> <b>{inr(e.estimate)}</b><small>The price list at the time of the request, before GST.</small></p>
      </div>}
      <Logos tok={tok} ids={logos} toast={toast} />
      <form className="q adm-upd" onSubmit={save}>
        <label htmlFor="admS">Status</label>
        <select id="admS" value={st} onChange={x => setSt(x.target.value)}>{Object.entries(ST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label htmlFor="admN">Note</label>
        <textarea id="admN" rows={3} placeholder="e.g. Called, sending carton rates on WhatsApp" value={note} onChange={x => setNote(x.target.value)} />
        <button className="btn btn-p" type="submit" disabled={saving || (st === e.status && !note.trim())}>{saving ? "Saving…" : "Save"}</button>
      </form>
      <History rows={e.activity} names={ST} />
    </article>
  );
}

const Contact = ({ phone, email, subject }) => (
  <div className="adm-contact">
    <a className="btn btn-p btn-sm" href={`tel:${digits(phone)}`}>Call {phone}</a>
    <a className="btn btn-o btn-sm" href={wa(phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
    {email && <a className="btn btn-o btn-sm" href={`mailto:${email}?subject=${encodeURIComponent(subject)}`}>Email</a>}
  </div>
);

function Logos({ tok, ids, toast }) {
  if (!ids.length) return null;
  const get = id => admin.logo(tok, id).then(({ blob, name }) => download(blob, name), () => toast("That logo file is missing."));
  return <div className="adm-f"><b>Logo files</b><div className="adm-contact">
    {ids.map((id, k) => <button key={id} className="btn btn-o btn-sm" type="button" onClick={() => get(id)}>Download logo{ids.length > 1 ? ` ${k + 1}` : ""}</button>)}</div></div>;
}

const History = ({ rows, names }) => (
  <div className="adm-f"><b>History</b><ol className="adm-log">{[...rows].reverse().map((a, k) => <li key={k}>
    <time>{when(a.created_at)}</time>
    <span>{a.status_to && a.status_from ? `${names[a.status_from]} → ${names[a.status_to]}` : a.status_to ? names[a.status_to] : ""}{a.note ? `${a.status_to ? " · " : ""}${a.note}` : ""}</span>
  </li>)}</ol></div>
);

/* ---------------- orders ---------------- */
function Orders({ tok, refId, fail, toast }) {
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const fetchPage = useCallback(async offset => {
    try { const r = await admin.orders(tok, { status, q, offset, limit: 30 }); return { r, counts: r.counts }; }
    catch (e) { fail(e); throw e; }
  }, [tok, status, q, fail]);
  const { list, counts, busy, load } = useList(true, fetchPage, [status, q]);
  const n = k => k === "open" ? (counts.pending_payment || 0) + (counts.paid || 0) + (counts.processing || 0) + (counts.shipped || 0)
    : k ? counts[k] || 0 : Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className={refId ? "adm-grid has-d" : "adm-grid"}>
      <div className="adm-list">
        <div className="adm-chips" role="group" aria-label="Filter orders by status">
          {OFILTERS.map(([k, l]) => <button key={k || "all"} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l} <span>{n(k)}</span></button>)}
        </div>
        <label className="sr" htmlFor="admOQ">Search orders</label>
        <input id="admOQ" className="s-in" type="search" placeholder="Search name, phone, order or invoice no.…" value={q} onChange={e => setQ(e.target.value)} />
        {list && !list.items.length && <p className="adm-empty">{busy ? "Loading…" : "No orders here yet."}</p>}
        <ul className="adm-rows">
          {list?.items.map(o => (
            <li key={o.ref}><a className={refId === o.ref ? "adm-row on" : "adm-row"} href={`#/admin/orders/${o.ref}`} aria-current={refId === o.ref ? "true" : undefined}>
              <span className="r1"><b>{o.company || o.name}</b><i className={`adm-st o-${o.status}`}>{OST[o.status] || o.status}</i></span>
              <span className="r2">{o.ref}{o.invoice_no ? ` · ${o.invoice_no}` : ""} · {when(o.created_at)}</span>
              <span className="r3">{o.payment_claim && o.status === "pending_payment" ? "UTR given · " : ""}{rupees(o.total)} · {o.item_count} item{o.item_count === 1 ? "" : "s"}{o.custom_count ? " · logo" : ""} · {o.phone}</span>
            </a></li>))}
        </ul>
        {list && list.items.length < list.total && <button className="btn btn-o btn-sm adm-more" type="button" disabled={busy} onClick={() => load(true).catch(() => {})}>
          {busy ? "Loading…" : `Show more (${list.total - list.items.length})`}</button>}
      </div>
      {refId && <OrderDetail key={refId} tok={tok} refId={refId} fail={fail} toast={toast} onChanged={() => load(false).catch(() => {})} />}
    </div>
  );
}

const NEXT = { pending_payment: ["paid", "cancelled"], paid: ["processing", "shipped", "delivered", "cancelled"], processing: ["shipped", "delivered", "cancelled"],
  shipped: ["delivered", "cancelled"], delivered: [], cancelled: [] };

function OrderDetail({ tok, refId, fail, toast, onChanged }) {
  const [o, setO] = useState(null);
  const [st, setSt] = useState("");
  const [note, setNote] = useState("");
  const [payRef, setPayRef] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { admin.order(tok, refId).then(d => { setO(d); setSt(d.status); setPayRef(d.paymentClaim ? `UPI ${d.paymentClaim}` : ""); }, fail); }, [tok, refId, fail]);
  if (!o) return <div className="adm-d"><a className="adm-back" href="#/admin/orders">← All orders</a><p className="adm-empty">Loading…</p></div>;
  const save = async ev => {
    ev.preventDefault();
    if (st === "paid" && o.status !== "paid" && !confirm(`Have you seen ${rupees(o.total)} for ${o.ref} in your bank account?\n\nThe order is confirmed and invoice is emailed to ${o.email}.`)) return;
    if (st === "cancelled" && st !== o.status && !confirm(`Cancel order ${o.ref}?${o.paidAt ? " Any refund is made outside this inbox." : ""}`)) return;
    setSaving(true);
    try { const d = await admin.updateOrder(tok, o.ref, { status: st, note: note.trim(), ...(st === "paid" ? { paymentRef: payRef.trim() } : {}) }); setO(d); setSt(d.status); setNote(""); setPayRef(""); toast(`${o.ref} saved`); onChanged(); }
    catch (x) { x.status === 422 ? toast(x.message) : fail(x); } finally { setSaving(false); }
  };
  const logos = [...new Set(o.items.map(i => i.logoId).filter(Boolean))];
  const resend = async () => {
    try { setO(await admin.sendInvoice(tok, o.ref)); toast(`Invoice emailed to ${o.email}`); } catch (x) { toast(x.message); }
  };
  return (
    <article className="adm-d" aria-labelledby="admOH">
      <a className="adm-back" href="#/admin/orders">← All orders</a>
      <div className="adm-dh"><h2 id="admOH" className="h3">{o.company || o.name}</h2><i className={`adm-st o-${o.status}`}>{OST[o.status]}</i></div>
      <p className="adm-meta">{o.ref}{o.invoiceNo ? ` · ${o.invoiceNo}` : ""} · {when(o.createdAt)}{o.paidAt ? ` · paid ${when(o.paidAt)}` : ""}</p>
      <Contact phone={o.phone} email={o.email} subject={`Your order ${o.ref} — Shree Balaji Agro Industries`} />
      <div className="adm-contact" style={{ marginTop: 10 }}>
        <a className="btn btn-o btn-sm" href={`#/order/${o.ref}/${o.token}`} target="_blank" rel="noopener">Customer’s order page</a>
        {o.invoiceNo && <a className="btn btn-o btn-sm" href={invoiceUrl(o.ref, o.token)} target="_blank" rel="noopener">Tax invoice {o.invoiceNo}</a>}
      </div>
      <div className="adm-f"><b>Customer</b>{o.name}{o.company ? ` · ${o.company}` : ""}{o.gstin ? ` · GSTIN ${o.gstin}` : ""}<br />{o.phone} · {o.email}</div>
      <div className="adm-f"><b>Deliver to</b>{addr(o.shipping)}</div>
      {JSON.stringify(o.billing) !== JSON.stringify(o.shipping) && <div className="adm-f"><b>Billing address</b>{addr(o.billing)}</div>}
      {o.note && <div className="adm-f"><b>Customer note</b><p className="adm-msg">{o.note}</p></div>}
      <div className="adm-f"><b>Items</b>
        <ul className="adm-items">{o.items.map(i => <li key={i.id}>
          <span className="n">{i.name}</span>
          <span>{i.size} · {(COLOURS[i.colour] || { n: i.colour }).n} · {i.qty.toLocaleString("en-IN")} pieces</span>
          {i.custom ? <span className="lg">Logo print{i.text ? ` · text “${i.text}”` : ""}{i.logoId ? "" : " · no logo file"}</span> : null}
          <span className="pr">{rupees(i.unit)} / piece → {rupees(i.line)}</span>
        </li>)}</ul>
        <p className="adm-sum">Subtotal {rupees(o.subtotal)}{o.gst ? ` · GST ${o.gstRate}% ${rupees(o.gst)}` : ""} · Total <b>{rupees(o.total)}</b>
          {o.samplePrices && <span className="sample">SAMPLE</span>}
          {o.paymentClaim && !o.paidAt && <small className="adm-claim">Customer says paid by UPI · UTR <b>{o.paymentClaim}</b> ({when(o.claimAt)}). Not verified — check the bank account.</small>}
          {o.invoiceNo && <small>Invoice {o.invoiceNo} · {o.invoiceSentAt ? `emailed to ${o.email} ${when(o.invoiceSentAt)}` : "not emailed yet"}{" "}
            <button type="button" className="linkish" onClick={resend}>{o.invoiceSentAt ? "Send again" : "Send now"}</button></small>}
          <small>{o.paidAt ? `Paid ${when(o.paidAt)}${o.paymentRef ? ` · ref. ${o.paymentRef}` : ""}` : o.status === "cancelled" ? "Cancelled." : "Not paid yet — mark it paid below when the money arrives."}</small></p>
      </div>
      <Logos tok={tok} ids={logos} toast={toast} />
      {o.invoiceNo && <EInvoice key={o.invoiceNo} tok={tok} o={o} setO={setO} toast={toast} fail={fail} />}
      {NEXT[o.status]?.length > 0 && <form className="q adm-upd" onSubmit={save}>
        <label htmlFor="admOS">Status</label>
        <select id="admOS" value={st} onChange={x => setSt(x.target.value)}>
          {[o.status, ...NEXT[o.status]].map(k => <option key={k} value={k}>{k === "paid" && o.status !== "paid" ? "Mark as paid (emails the invoice)" : OST[k]}</option>)}</select>
        {st === "paid" && o.status !== "paid" && <><label htmlFor="admOP">Payment reference <small>(optional)</small></label>
          <input id="admOP" placeholder="UTR / UPI ref. / cheque no. / cash" value={payRef} onChange={x => setPayRef(x.target.value)} /></>}
        <label htmlFor="admON">Note</label>
        <textarea id="admON" rows={3} placeholder="e.g. Dispatched by DTDC, docket 1234" value={note} onChange={x => setNote(x.target.value)} />
        <button className="btn btn-p" type="submit" disabled={saving || (st === o.status && !note.trim())}>{saving ? "Saving…" : "Save"}</button>
      </form>}
      <History rows={o.activity} names={OST} />
    </article>
  );
}

/* ---------------- prices ---------------- */
const toRs = p => (p == null ? "" : String(p / 100));
const toPaise = v => { const s = String(v).trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

function Prices({ tok, fail, toast }) {
  const { setPricing } = useStore();
  const [t, setT] = useState(null);
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const fill = d => { setT(d); setF({ logo: toRs(d.logoCharge || null), gst: String(d.gstRate || 0), sample: d.sample !== false,
    p: Object.fromEntries(d.products.map(p => [p.id, Object.fromEntries(p.sizes.map(s => [s.size, toRs(s.paise)]))])),
    hsn: Object.fromEntries(d.products.map(p => [p.id, p.hsn || ""])) }); };
  useEffect(() => { admin.pricing(tok).then(fill, fail); }, [tok, fail]);
  if (!f) return <p className="adm-empty">Loading…</p>;

  const save = async e => {
    e.preventDefault();
    const prices = {};
    for (const p of t.products) for (const s of p.sizes) {
      const v = toPaise(f.p[p.id][s.size]);
      if (Number.isNaN(v) || v === 0 || v < 0) { toast(`${p.name} ${s.size}: enter a price in rupees, or leave it blank.`); return; }
      if (v !== s.paise) (prices[p.id] ||= {})[s.size] = v;
    }
    const logo = toPaise(f.logo) ?? 0, gst = Number(f.gst);
    if (Number.isNaN(logo) || logo < 0) { toast("Logo-print charge: enter rupees per piece, or leave it blank."); return; }
    setSaving(true);
    try {
      fill(await admin.savePricing(tok, { prices, logoCharge: logo, gstRate: gst, sample: f.sample, hsn: f.hsn }));
      getPricing().then(p => setPricing({ ...p, offline: false }), () => {});
      toast("Prices saved — the website shows them now.");
    } catch (x) { x.status === 422 ? toast(x.message) : fail(x); } finally { setSaving(false); }
  };
  const setP = (id, size, v) => setF(x => ({ ...x, p: { ...x.p, [id]: { ...x.p[id], [size]: v } } }));
  return (
    <form className="adm-prices" onSubmit={save}>
      <p className="hint">Prices are per piece, in rupees, before GST. A blank size uses the catalogue’s SAMPLE “from” price (shown in grey). Checkout, the cart, enquiries and invoices all use this list.</p>
      <div className="adm-pg">
        <label className="adm-pf"><span>Logo-print charge (₹ / piece)</span>
          <input inputMode="decimal" placeholder="0" value={f.logo} onChange={e => setF({ ...f, logo: e.target.value })} /></label>
        <label className="adm-pf"><span>GST rate</span>
          <select value={f.gst} onChange={e => setF({ ...f, gst: e.target.value })}>{[0, 5, 12, 18, 28].map(r => <option key={r} value={r}>{r}%</option>)}</select></label>
        <label className="adm-ck"><input type="checkbox" checked={f.sample} onChange={e => setF({ ...f, sample: e.target.checked })} />
          <span>Prices are still SAMPLE (shows the SAMPLE label on the site and invoices)</span></label>
      </div>
      {t.products.map(p => (
        <fieldset key={p.id} className="adm-pp">
          <legend>{p.name}</legend>
          <label className="adm-pf adm-hsn"><span>HSN code <small>(printed on the tax invoice)</small></span>
            <input inputMode="numeric" maxLength={8} placeholder="e.g. 4 to 8 digits" value={f.hsn[p.id]}
              onChange={e => setF(x => ({ ...x, hsn: { ...x.hsn, [p.id]: e.target.value.replace(/\D/g, "") } }))} /></label>
          <div className="adm-ps">{p.sizes.map(s => (
            <label key={s.size} className="adm-pf"><span>{s.size}</span>
              <input inputMode="decimal" aria-label={`${p.name} ${s.size} price in rupees`} placeholder={toRs(p.from)}
                value={f.p[p.id][s.size]} onChange={e => setP(p.id, s.size, e.target.value)} /></label>))}</div>
        </fieldset>))}
      <div className="adm-psave"><button className="btn btn-p" type="submit" disabled={saving}>{saving ? "Saving…" : "Save prices"}</button></div>
    </form>
  );
}

/* e-invoice details (from the GST portal or billing software) and vehicle number, printed on the invoice */
function EInvoice({ tok, o, setO, toast, fail }) {
  const [f, setF] = useState({ irn: o.irn || "", ackNo: o.ackNo || "", ackDate: o.ackDate || "", vehicleNo: o.vehicleNo || "" });
  const [saving, setSaving] = useState(false);
  const save = async e => {
    e.preventDefault();
    setSaving(true);
    try { setO(await admin.updateOrder(tok, o.ref, { einvoice: f })); toast("Saved — use “Send again” to email the updated invoice"); }
    catch (x) { x.status === 422 ? toast(x.message) : fail(x); } finally { setSaving(false); }
  };
  const fld = (k, l, extra = {}) => <label className="adm-pf"><span>{l}</span><input value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...extra} /></label>;
  return (
    <form className="adm-f adm-ei" onSubmit={save}>
      <b>E-invoice &amp; transport <small>(optional, printed on the invoice)</small></b>
      <div className="adm-pg">
        {fld("irn", "IRN (64 characters)", { maxLength: 64, autoComplete: "off" })}
        {fld("ackNo", "Ack no.", { inputMode: "numeric" })}
        {fld("ackDate", "Ack date", { placeholder: "2026-10-19 12:49:00" })}
        {fld("vehicleNo", "Vehicle number", { autoCapitalize: "characters" })}
      </div>
      <button className="btn btn-o btn-sm" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
    </form>
  );
}

/* seller details and number series for the GST tax invoice */
const INV_FIELDS = [["legalName", "Business name"], ["address", "Address (as on the invoice)", "area"], ["contactName", "Contact name"], ["phone", "Phone"],
  ["email", "Email"], ["gstin", "GSTIN"], ["bankName", "Bank name"], ["bankBranch", "Branch"], ["bankAccount", "Account number"], ["bankIfsc", "IFSC"],
  ["terms", "Terms and conditions (one per line)", "area"], ["prefix", "Invoice number prefix"]];
function InvoiceSettings({ tok, fail, toast }) {
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { admin.invoiceSettings(tok).then(setF, fail); }, [tok, fail]);
  if (!f) return null;
  const save = async e => {
    e.preventDefault();
    setSaving(true);
    try { setF(await admin.saveInvoiceSettings(tok, { ...Object.fromEntries(INV_FIELDS.map(([k]) => [k, f[k]])), nextNo: Number(f.nextNo) })); toast("Invoice details saved"); }
    catch (x) { x.status === 422 ? toast(x.message) : fail(x); } finally { setSaving(false); }
  };
  return (
    <form className="adm-prices adm-inv" onSubmit={save}>
      <h2 className="h3">Tax invoice details</h2>
      <p className="hint">Printed on every GST tax invoice the website issues and emails. Next invoice number: <b>{f.example}</b> (financial year {f.fy}).
        Use a prefix your billing software does not use, so the numbers never clash.</p>
      <div className="adm-pg">
        {INV_FIELDS.map(([k, l, kind]) => (
          <label key={k} className={`adm-pf${kind ? " wide" : ""}`}><span>{l}</span>
            {kind ? <textarea rows={3} value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })} />
              : <input value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })} />}</label>))}
        <label className="adm-pf"><span>Next invoice number</span>
          <input inputMode="numeric" value={f.nextNo} onChange={e => setF({ ...f, nextNo: e.target.value.replace(/\D/g, "") })} /></label>
      </div>
      <div className="adm-psave"><button className="btn btn-p" type="submit" disabled={saving}>{saving ? "Saving…" : "Save invoice details"}</button></div>
    </form>
  );
}
