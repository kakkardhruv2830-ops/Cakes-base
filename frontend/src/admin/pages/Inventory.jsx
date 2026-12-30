import { dotSize, hasSize, sizeDot, spSize } from "../../size.js";
import { useEffect, useState } from "react";
import { ROOT } from "../../api.js";
import { useAdmin, qs, setQs, num, dt, fileUrl, cname, withColour, go } from "../ctx.js";
import { Btn, Empty, ErrorBox, Field, Ico, L, Menu, Modal, PageHead, Pager, Pill, Search, Skel, Thumb, Toggle, useDebounced, useLoad } from "../ui.jsx";
import { Products, ProductEditor } from "./Products.jsx";

/* Inventory area: stock (default), products (+ editor) and categories */
export function InventoryArea({ rest }) {
  const { can } = useAdmin();
  const [sub, id] = rest;
  if (sub === "products" && id) return <ProductEditor id={id === "new" ? null : id} />;
  return <div className="ad-page">
    <nav className="ad-subnav" aria-label="Inventory sections">
      {can("inventory:read") && <L to="/inventory" aria-current={!sub ? "page" : undefined}><Ico n="box" s={18} />Stock</L>}
      {can("products:read") && <L to="/inventory/products" aria-current={sub === "products" ? "page" : undefined}><Ico n="tag" s={18} />Products</L>}
      {can("products:read") && <L to="/inventory/categories" aria-current={sub === "categories" ? "page" : undefined}><Ico n="layers" s={18} />Categories</L>}
    </nav>
    {sub === "products" ? <Products /> : sub === "categories" ? <Categories /> : can("inventory:read") ? <Stock /> : <Products />}
  </div>;
}

const STATE = { in: ["In Stock", "green"], low: ["Low Stock", "amber"], out: ["Out of Stock", "red"], untracked: ["Quantity not set", "grey"] };

/* One row per size and colour. "Left to sell" = stock − pieces in open orders, so it drops the moment a customer orders. */
function Stock() {
  const { can, call, notify, confirm } = useAdmin();
  const q0 = qs();
  const [f, setF] = useState({ q: q0.q || "", category: q0.category || "", colour: q0.colour || "", stock: q0.stock || "", avail: q0.avail || "", page: +q0.page || 1, size: +q0.size || 20 });
  const dq = useDebounced(f.q);
  const params = new URLSearchParams(Object.entries({ ...f, q: dq }).filter(([, v]) => v !== "" && v != null)).toString();
  const [d, reload, err, busy] = useLoad("inventory/items?" + params);
  const [cats] = useLoad("categories");
  const [sel, setSel] = useState([]), [stockDlg, setStockDlg] = useState(null), [ask, setAsk] = useState(null);
  const set = o => { const n = { ...f, page: 1, ...o }; setF(n); setSel([]); setQs({ ...n, page: n.page > 1 ? n.page : "", size: n.size === 20 ? "" : n.size }); };
  const clear = { q: "", category: "", colour: "", stock: "", avail: "" };
  const w = can("inventory:write");
  const title = r => withColour(r.name, r.colour), full = r => `${hasSize(r.size) ? `${r.size} ` : ""}${title(r)}`;
  const avail = async (r, v) => {
    if (!v && !(await confirm({ title: `Stop selling ${full(r)}?`, body: <p>Customers can’t order this size and colour until you switch it back on. Other sizes and colours, and existing orders, are not affected.</p>, ok: "Stop selling" }))) return;
    try { await call(`inventory/${r.id}/adjust`, { method: "POST", body: { active: v } }); notify(`${full(r)} is now ${v ? "available" : "unavailable"} on the website.`); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const bulk = async (action, value) => {
    const T = { available: "Make available", unavailable: "Make unavailable" }[action];
    if (T && !(await confirm({ title: `${T}: ${sel.length} item${sel.length > 1 ? "s" : ""}?`, ok: "Apply" }))) return;
    try { const r = await call("inventory/bulk", { method: "POST", body: { variantIds: sel, action, value } }); notify(`Updated ${r.updated} item${r.updated === 1 ? "" : "s"}.`); setSel([]); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const s = d?.summary, all = d?.items || [];
  const card = (k, label, v, icon, sub) => <button type="button" className="ad-card ad-kpi" aria-pressed={f.stock === k} onClick={() => set({ stock: k })}><span className="ad-kpi-i"><Ico n={icon} s={21} /></span><h3>{label}</h3>{v == null ? <span className="ad-sk" style={{ height: 34, width: "50%" }} /> : <strong>{num(v)}</strong>}<small>{sub}</small></button>;
  const tick = r => w && <input type="checkbox" className="ad-cb" aria-label={`Select ${full(r)}`} checked={sel.includes(r.id)} onChange={e => setSel(x => e.target.checked ? [...x, r.id] : x.filter(y => y !== r.id))} />;
  const n = (r, k) => r.trackStock ? num(r[k]) : "—";
  const sub = r => <small>{r.sku}{r.status !== "PUBLISHED" ? ` · ${r.status.toLowerCase()}` : ""}{!r.productAvailable ? " · whole product unavailable" : ""}</small>;
  const acts = r => <div className="ad-iact">
    {w && <Btn kind="soft sm" icon="plus" onClick={() => setStockDlg({ r })}>{r.trackStock ? "Add Stock" : "Set Stock"}</Btn>}
    <Menu label={`More actions for ${full(r)}`} items={[
      w && r.trackStock && { label: "Remove stock", icon: "minus", on: () => setStockDlg({ r, mode: "remove" }) },
      { label: "Stock history", icon: "history", on: () => setStockDlg({ r, tab: "history" }) },
      can("products:write") && { label: "Edit product", icon: "edit", on: () => go(`/inventory/products/${r.productId}`) },
      { label: "View on website", icon: "ext", href: `${ROOT}products/${r.slug}`, target: "_blank" },
    ]} /></div>;
  const toggle = r => <Toggle on={r.active && r.productAvailable} disabled={!w || !r.productAvailable} label={`${full(r)} available on the website`} onChange={v => avail(r, v)} />;

  return <>
    <PageHead title="Inventory *Management*" sub="How many pieces you have of every size and colour. Customer orders come off automatically.">
      <a className="ad-btn ghost" href={fileUrl("inventory/export.xlsx")} download><Ico n="down" s={18} />Export Excel</a>
      <a className="ad-btn ghost" href={fileUrl("inventory/export.csv")} download><Ico n="down" s={18} />Export CSV</a>
      {can("products:write") && <L to="/inventory/products/new" className="ad-btn"><Ico n="plus" s={18} />Add Product</L>}
    </PageHead>
    <div className="ad-isum">
      {card("", "All Items", s?.total, "box", s ? `${num(s.pieces)} pieces left to sell` : "")}
      {card("in", "In Stock", s?.in, "ok", "Above their limit")}
      {card("low", "Low Stock", s?.low, "warn", "Time to restock")}
      {card("out", "Out of Stock", s?.out, "ban", "Customers can’t order these")}
    </div>
    <div className="ad-tools">
      <Search value={f.q} onChange={v => set({ q: v })} placeholder="Search, e.g. 5 round gold" />
      <select aria-label="Category" value={f.category} onChange={e => set({ category: e.target.value })}><option value="">All categories</option>{cats?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Colour" value={f.colour} onChange={e => set({ colour: e.target.value })}><option value="">All colours</option>{d?.colours.map(c => <option key={c} value={c}>{cname(c)}</option>)}</select>
      <select aria-label="Stock level" value={f.stock} onChange={e => set({ stock: e.target.value })}><option value="">All stock levels</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="untracked">Quantity not set</option></select>
      <select aria-label="Availability" value={f.avail} onChange={e => set({ avail: e.target.value })}><option value="">Available &amp; unavailable</option><option value="on">Available</option><option value="off">Unavailable</option></select>
    </div>
    {s?.untracked > 0 && <div className="ad-note"><Ico n="info" s={18} /><span><b>{num(s.untracked)} item{s.untracked === 1 ? " has" : "s have"} no quantity yet.</b> Customers can order {s.untracked === 1 ? "it" : "them"} without a limit, and orders can’t be counted off until you enter how many you have. {f.stock !== "untracked" && <button type="button" className="ad-link" onClick={() => set({ ...clear, stock: "untracked" })}>Show {s.untracked === 1 ? "it" : "them"}</button>}</span></div>}
    {w && sel.length > 0 && <div className="ad-bulk" role="region" aria-label="Bulk actions"><b>{sel.length} selected</b>
      <Btn kind="ghost sm" icon="plus" onClick={() => setAsk("add")}>Add stock</Btn><Btn kind="ghost sm" icon="warn" onClick={() => setAsk("lowStockAt")}>Low stock limit</Btn>
      <Btn kind="ghost sm" icon="ok" onClick={() => bulk("available")}>Make available</Btn><Btn kind="ghost sm" icon="ban" onClick={() => bulk("unavailable")}>Make unavailable</Btn>
      <Btn kind="ghost sm" icon="x" onClick={() => setSel([])}>Clear</Btn></div>}
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">
      {!d ? <div style={{ padding: 18 }}><Skel rows={8} h={24} /></div> : !all.length
        ? <Empty icon="box" title="No items found" action={(f.q || f.category || f.colour || f.stock || f.avail) ? <Btn kind="ghost" icon="reset" onClick={() => set(clear)}>Clear Filters</Btn> : null}>Try a different search or filter.</Empty>
        : <>
          <div className="ad-tblw ad-itblw ad-only-d" style={{ opacity: busy ? .6 : 1, transition: "opacity .2s" }}><table className="ad-tbl ad-itbl">
            <thead><tr>
              {w && <th><input type="checkbox" className="ad-cb" aria-label="Select all on this page" checked={sel.length === all.length} onChange={e => setSel(e.target.checked ? all.map(r => r.id) : [])} /></th>}
              <th>Product</th><th>Size</th><th className="num">Total stock</th><th className="num">In orders</th><th className="num">Left to sell</th><th>Status</th><th>On website</th><th><span className="ad-sr">Actions</span></th></tr></thead>
            <tbody>{all.map(r => <tr key={r.id}>
              {w && <td>{tick(r)}</td>}
              <td><div className="ad-prod"><Thumb src={r.image} size={46} /><div><b>{title(r)}</b>{sub(r)}</div></div></td>
              <td className="nw">{hasSize(r.size) ? <b>{r.size}</b> : <span className="ad-muted" aria-label="No size">—</span>}</td>
              <td className="num">{n(r, "stock")}</td><td className="num">{n(r, "reserved")}</td><td className="num ad-left">{n(r, "available")}{r.lowStockAt > 0 && <small className="ad-lim">Limit {num(r.lowStockAt)}</small>}</td>
              <td><Pill c={STATE[r.state][1]} dot>{STATE[r.state][0]}</Pill></td>
              <td>{toggle(r)}</td><td>{acts(r)}</td>
            </tr>)}</tbody>
          </table></div>
          <div className="ad-icards ad-only-m" style={{ opacity: busy ? .6 : 1 }}>{all.map(r => <div className="ad-icard" key={r.id}>
            <div className="ad-icard-h">{tick(r)}<Thumb src={r.image} size={54} /><div><b>{sizeDot(r.size)}{title(r)}</b><span className="ad-isub">{sub(r)}<Pill c={STATE[r.state][1]} dot>{STATE[r.state][0]}</Pill></span></div></div>
            <div className="ad-icard-s"><div><small>Total stock</small><b>{n(r, "stock")}</b></div><div><small>In orders</small><b>{n(r, "reserved")}</b></div><div><small>Left to sell</small><b>{n(r, "available")}</b>{r.lowStockAt > 0 && <small className="ad-lim">Limit {num(r.lowStockAt)}</small>}</div></div>
            <div className="ad-icard-f"><label className="ad-istate">{toggle(r)}{r.active && r.productAvailable ? "On website" : "Off website"}</label>{acts(r)}</div>
          </div>)}</div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} sizes={[10, 20, 50, 100]} noun="items" onPage={pg => set({ page: pg })} onSize={sz => set({ size: sz })} />
        </>}
    </div>
    {stockDlg && <StockDrawer p={{ id: stockDlg.r.productId, name: stockDlg.r.name, category: stockDlg.r.category, image: stockDlg.r.image, variants: [stockDlg.r] }} v0={stockDlg.r} mode0={stockDlg.mode} tab0={stockDlg.tab} close={() => setStockDlg(null)} done={reload} />}
    {ask && <BulkAsk add={ask === "add"} n={sel.length} close={() => setAsk(null)} apply={v => { setAsk(null); bulk(ask, v); }} />}
  </>;
}

function BulkAsk({ add, n, close, apply }) {
  const [v, setV] = useState(add ? "" : "100");
  return <Modal title={add ? "Add stock" : "Set low stock limit"} sub={`${add ? "The same quantity is added to each of" : "For"} the ${n} selected item${n > 1 ? "s" : ""}.`} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" disabled={add && !(+v > 0)} onClick={() => apply(+v)}>{add ? `Add to ${n} item${n > 1 ? "s" : ""}` : "Apply"}</Btn></>}>
    <Field label={add ? "Pieces to add to each item" : "Email when pieces left to sell are less than"} hint={add ? undefined : "0 means no limit and no email."}><input type="number" min="0" inputMode="numeric" value={v} onChange={e => setV(e.target.value)} /></Field>
  </Modal>;
}

/* "Round Cake Base" in white -> name "Cake Base – White", shape "Round" */
const SHAPE = /^(Round|Square|Rectangle|Triangle)\s+/i;
const partsOf = (p, v) => ({ p, v, name: withColour(p.name.replace(SHAPE, ""), v.colour), shape: p.name.match(SHAPE)?.[1] || (p.shape ? p.shape[0].toUpperCase() + p.shape.slice(1) : ""), size: v.size });

/* Add or remove stock for one variant (picked by name, shape and size), its thresholds, and its movement history */
const MODES = [["add", "Add"], ["remove", "Remove"]];
const REASON = { RESTOCK: "Stock added", REMOVE: "Stock removed", DAMAGED: "Damaged", CORRECTION: "Correction", INITIAL: "Opening stock", RESERVE: "Reserved for order", RELEASE: "Reservation released", UNRESERVE: "Order cancelled, pieces released", DISPATCH: "Dispatched", IMPORT: "Imported", ADJUST: "Adjusted" };
function StockDrawer({ p: p0, v0, mode0, tab0, close, done }) {
  const { call, notify } = useAdmin();
  const [vid, setVid] = useState(v0?.id || p0.variants[0]?.id);
  const [list] = useLoad("inventory?size=100"), [saved, setSaved] = useState({});   /* saved: variants changed while open */
  const opts = (list?.products.some(x => x.variants.some(y => y.id === vid)) ? list.products : [p0]).flatMap(x => x.variants.map(y => partsOf(x, { ...y, ...saved[y.id] })));
  const cur = opts.find(x => x.v.id === vid), v = cur?.v, p = cur?.p || p0;
  const uniq = k => [...new Set(k)];
  /* keep the other choices when that combination exists, else take the closest one */
  const pick = o => { const w = { ...cur, ...o }, c = opts.filter(x => x.name === w.name), s = c.filter(x => x.shape === w.shape), m = s.length ? s : c; setVid((m.find(x => x.size === w.size) || m[0]).v.id); };
  const [tab, setTab] = useState(tab0 || "stock");
  const [mode, setMode] = useState(mode0 || "add"), [qty, setQty] = useState(""), [note, setNote] = useState("");
  const [low, setLow] = useState(String(v?.lowStockAt ?? 100));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [hist, reloadHist] = useLoad(v && tab === "history" ? `inventory/${v.id}/history` : null);
  useEffect(() => { setLow(String(v?.lowStockAt ?? 100)); setErr(""); }, [vid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <Modal title={p.name} onClose={close} side><Empty icon="box" title="No active variants" /></Modal>;
  const n = Math.max(0, parseInt(qty || "0", 10) || 0);
  const after = mode === "add" ? v.stock + n : v.stock - n;
  const bad = mode !== "add" && after < v.reserved ? `${num(v.reserved)} pieces are reserved for open orders, so stock can’t go below ${num(v.reserved)}.` : after < 0 ? "That’s more than the current stock." : "";
  const patch = async body => { const r = await call(`inventory/${v.id}/adjust`, { method: "POST", body }); setSaved(x => ({ ...x, [v.id]: { stock: r.variant.stock, reserved: r.variant.reserved, available: r.variant.available, trackStock: r.variant.trackStock, lowStockAt: r.variant.lowStockAt, active: r.variant.active, state: r.variant.state } })); done(); return r; };
  const save = async () => {
    setErr("");
    if (!n) return setErr("Enter how many pieces.");
    if (mode !== "add" && !note.trim()) return setErr("Please give a reason for this change.");
    if (bad) return setErr(bad);
    setBusy(true);
    try { await patch({ mode, qty: n, note }); notify(`${p.name}${spSize(v.size)} ${cname(v.colour)}: stock ${num(v.stock)} → ${num(after)}.`); setQty(""); setNote(""); if (tab === "history") reloadHist(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const saveSettings = async body => { setBusy(true); setErr(""); try { await patch(body); notify("Saved."); } catch (x) { setErr(x.message); } finally { setBusy(false); } };

  return <Modal side title={tab === "history" ? "Stock history" : "Update stock"} sub={p.category} onClose={close}
    foot={tab === "stock" ? <><Btn kind="ghost" onClick={close}>Close</Btn><Btn icon="save" busy={busy} onClick={save} disabled={!!bad}>Save stock</Btn></> : <Btn kind="ghost" onClick={close}>Close</Btn>}>
    <div className="ad-prod" style={{ marginBottom: 14 }}><Thumb src={v.image || p.image} size={56} /><div><b>{withColour(p.name, v.colour)}{dotSize(v.size)}</b><small className="ad-muted">{v.sku}{v.trackStock ? "" : " · quantity not set"}</small></div></div>
    <div className="ad-pick3">
      <Field label="Name"><select value={cur.name} onChange={e => pick({ name: e.target.value })}>{uniq(opts.map(x => x.name)).map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Shape"><select value={cur.shape} disabled={uniq(opts.filter(x => x.name === cur.name).map(x => x.shape)).length < 2} onChange={e => pick({ shape: e.target.value })}>{uniq(opts.filter(x => x.name === cur.name).map(x => x.shape)).map(x => <option key={x} value={x}>{x || "Not applicable"}</option>)}</select></Field>
      <Field label="Size"><select value={cur.size} disabled={!hasSize(cur.size)} onChange={e => pick({ size: e.target.value })}>{opts.filter(x => x.name === cur.name && x.shape === cur.shape).map(x => <option key={x.v.id} value={x.size}>{hasSize(x.size) ? x.size : "Not applicable"}</option>)}</select></Field>
    </div>
    <div className="ad-seg" style={{ "--n": 2 }} role="tablist"><button type="button" role="tab" aria-pressed={tab === "stock"} onClick={() => setTab("stock")}>Stock</button><button type="button" role="tab" aria-pressed={tab === "history"} onClick={() => setTab("history")}>History</button></div>
    {tab === "stock" ? <>
      <div className="ad-stock3"><div><small>Total stock</small><b>{num(v.stock)}</b></div><div><small>In orders</small><b>{num(v.reserved)}</b></div><div><small>Left to sell</small><b>{num(v.available)}</b></div></div>
      {!v.trackStock && <div className="ad-note"><Ico n="info" s={18} /><span>No quantity is set for this item yet. Once you save one, customers can order only what is left, and every order comes off it automatically.</span></div>}
      {err && <p className="ad-err" role="alert">{err}</p>}
      <div className="ad-seg" style={{ "--n": 2 }} role="group" aria-label="Type of change">{MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
      <Field label="Quantity (pieces)">
        <div className="ad-stepper"><button type="button" aria-label="Less" onClick={() => setQty(String(Math.max(0, n - 10)))}><Ico n="minus" s={18} /></button>
          <input type="number" inputMode="numeric" min="0" value={qty} onChange={e => setQty(e.target.value)} placeholder="0" aria-label="Quantity" />
          <button type="button" aria-label="More" onClick={() => setQty(String(n + 10))}><Ico n="plus" s={18} /></button></div></Field>
      <Field label={mode === "add" ? "Note (optional)" : "Reason"} req={mode !== "add"} hint="Saved in the stock history."><input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={{ add: "e.g. Production batch 14", remove: "e.g. Damaged, or used as samples" }[mode]} /></Field>
      <div className="ad-stock3"><div className="after"><small>Total after</small><b style={{ color: bad ? "var(--red)" : undefined }}>{num(after)}</b></div><div className="after"><small>In orders</small><b>{num(v.reserved)}</b></div><div className="after"><small>Left after</small><b>{num(Math.max(0, after - v.reserved))}</b></div></div>
      {bad && <p className="ad-fe">{bad}</p>}
      <hr style={{ border: 0, borderTop: "1px solid var(--line2)", margin: "18px 0" }} />
      <h3 style={{ font: "400 18px var(--serif)", color: "var(--sb)", marginBottom: 10 }}>Variant settings</h3>
      <label className="ad-check"><Toggle on={v.trackStock} label="Track stock for this variant" onChange={t => saveSettings({ trackStock: t })} /> Track stock (limit orders to what’s available)</label>
      <label className="ad-check"><Toggle on={v.active} label="Variant can be ordered" onChange={t => saveSettings({ active: t })} /> {v.active ? "Variant can be ordered" : "Variant unavailable — hidden from ordering"}</label>
      <Field label="Low stock limit for this product" hint="You get an email when the pieces left to sell are less than this. 0 means no limit and no email."><div style={{ display: "flex", gap: 8 }}><input type="number" min="0" inputMode="numeric" value={low} onChange={e => setLow(e.target.value)} /><Btn kind="ghost" onClick={() => saveSettings({ lowStockAt: +low || 0 })}>Save</Btn></div></Field>
    </> : !hist ? <Skel rows={6} /> : !hist.history.length ? <Empty icon="history" title="No stock movements yet" />
      : <ul className="ad-hist">{hist.history.map(h => <li key={h.id}><span className={`d ${h.delta >= 0 ? "p" : "m"}`}>{h.delta > 0 ? "+" : ""}{num(h.delta)}</span><span>{REASON[h.reason] || h.reason}{h.order ? ` · ${h.order}` : ""}</span><span className="ad-muted">→ {num(h.stockAfter)}</span><small>{dt(h.createdAt)} · {h.by}{h.note && h.note !== h.order ? ` · ${h.note}` : ""}</small></li>)}</ul>}
  </Modal>;
}

/* ---------- categories ---------- */
function Categories() {
  const { can, call, notify, confirm } = useAdmin();
  const [d, reload, err] = useLoad("categories");
  const [edit, setEdit] = useState(null);
  const del = async c => {
    if (!(await confirm({ title: `Delete ${c.name}?`, body: <p>Only empty categories can be deleted.</p>, ok: "Delete", danger: true }))) return;
    try { await call(`categories/${c.id}`, { method: "DELETE" }); notify("Category deleted."); reload(); } catch (x) { notify(x.message, "err"); }
  };
  return <>
    <PageHead title="Product *Categories*" sub="Categories group products on the website and decide which attributes their variants use.">
      {can("products:write") && <Btn icon="plus" onClick={() => setEdit({})}>Add Category</Btn>}
    </PageHead>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">{!d ? <div style={{ padding: 18 }}><Skel rows={5} /></div> : !d.categories.length ? <Empty icon="layers" title="No categories yet" />
      : <div className="ad-tblw"><table className="ad-tbl"><thead><tr><th>Category</th><th>Card label</th><th>Variant attributes</th><th className="num">Products</th><th className="num">Order</th><th>Status</th><th /></tr></thead>
        <tbody>{d.categories.map(c => <tr key={c.id}><td><b>{c.name}</b><small>{c.slug}</small></td><td>{c.label || "—"}</td><td>{c.attributes?.length ? c.attributes.join(", ") : <span className="ad-muted">Size, colour</span>}</td><td className="num">{c._count?.products ?? 0}</td><td className="num">{c.sortOrder}</td><td>{c.active ? <Pill c="green" dot>Shown</Pill> : <Pill c="grey" dot>Hidden</Pill>}</td>
          <td>{can("products:write") && <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}><button type="button" className="ad-ibtn sm" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}><Ico n="edit" s={18} /></button><button type="button" className="ad-ibtn sm" aria-label={`Delete ${c.name}`} disabled={(c._count?.products ?? 0) > 0} onClick={() => del(c)}><Ico n="trash" s={18} /></button></div>}</td></tr>)}</tbody></table></div>}</div>
    {edit && <CategoryDialog c={edit} close={() => setEdit(null)} done={reload} />}
  </>;
}
function CategoryDialog({ c, close, done }) {
  const { call, notify } = useAdmin();
  const [f, setF] = useState({ name: c.name || "", label: c.label || "", sortOrder: c.sortOrder ?? 0, active: c.active ?? true, attributes: (c.attributes || []).join(", ") });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true); setErr("");
    try { await call(c.id ? `categories/${c.id}` : "categories", { method: c.id ? "PUT" : "POST", body: { ...f, attributes: f.attributes.split(",").map(s => s.trim()).filter(Boolean) } }); notify(c.id ? "Category saved." : "Category added."); close(); done(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Modal title={c.id ? `Edit ${c.name}` : "Add category"} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" busy={busy} onClick={save}>Save</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    <div className="ad-row"><Field label="Name" req><input value={f.name} onChange={set("name")} maxLength={60} /></Field><Field label="Short label on cards" hint="e.g. Cake bases"><input value={f.label} onChange={set("label")} maxLength={60} /></Field></div>
    <label className="ad-check"><Toggle on={f.active} label="Show this category on the website" onChange={v => setF(x => ({ ...x, active: v }))} /> Show on the website</label>
    <div className="ad-row"><Field label="Variant attributes" hint="Comma separated, e.g. Size, Colour, Capacity."><input value={f.attributes} onChange={set("attributes")} placeholder="Size, colour (default)" /></Field><Field label="Display order"><input type="number" value={f.sortOrder} onChange={set("sortOrder")} /></Field></div>
  </Modal>;
}

