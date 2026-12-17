import { Fragment, useEffect, useState } from "react";
import { ROOT } from "../../api.js";
import { useAdmin, qs, setQs, rs, num, dt, fileUrl, cname } from "../ctx.js";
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

const STATE = { in: ["In Stock", "green"], low: ["Low Stock", "amber"], out: ["Out of Stock", "red"], untracked: ["Not tracked", "grey"] };
const priceOf = p => p.priceMin == null ? "—" : p.priceMin === p.priceMax ? rs(p.priceMin) : `${rs(p.priceMin)} – ${rs(p.priceMax)}`;

function Stock() {
  const { can, call, notify, confirm } = useAdmin();
  const q0 = qs();
  const [f, setF] = useState({ q: q0.q || "", category: q0.category || "", stock: q0.stock || "", avail: q0.avail || "", page: +q0.page || 1, size: +q0.size || 10 });
  const dq = useDebounced(f.q);
  const params = new URLSearchParams(Object.entries({ ...f, q: dq }).filter(([, v]) => v !== "" && v != null)).toString();
  const [d, reload, err, busy] = useLoad("inventory?" + params);
  const [cats] = useLoad("categories");
  const [sel, setSel] = useState([]), [open, setOpen] = useState(null), [stockDlg, setStockDlg] = useState(null), [bulkLow, setBulkLow] = useState(false);
  const set = o => { const n = { ...f, page: 1, ...o }; setF(n); setSel([]); setQs({ q: n.q, category: n.category, stock: n.stock, avail: n.avail, page: n.page > 1 ? n.page : "", size: n.size === 10 ? "" : n.size }); };
  const w = can("inventory:write");
  const avail = async (p, v) => {
    if (!v && !(await confirm({ title: `Make ${p.name} unavailable?`, body: <p>Customers can still see it, but it shows “Currently unavailable” and can’t be added to the cart or ordered. Existing orders are not affected.</p>, ok: "Make unavailable" }))) return;
    try { await call(`products/${p.id}/availability`, { method: "PATCH", body: { available: v } }); notify(`${p.name} is now ${v ? "available" : "unavailable"} on the website.`); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const bulk = async (action, value) => {
    const labels = { available: "make available", unavailable: "make unavailable", track: "start tracking stock for", untrack: "stop tracking stock for" };
    if (action !== "lowStockAt" && !(await confirm({ title: `${labels[action][0].toUpperCase() + labels[action].slice(1)} ${sel.length} product${sel.length > 1 ? "s" : ""}?`, ok: "Apply" }))) return;
    try { const r = await call("inventory/bulk", { method: "POST", body: { productIds: sel, action, value } }); notify(`Updated ${r.updated} item${r.updated === 1 ? "" : "s"}.`); setSel([]); reload(); } catch (x) { notify(x.message, "err"); }
  };
  const s = d?.summary;
  const all = d?.products || [];
  const card = (k, label, v, icon, sub, on) => <button type="button" className="ad-card ad-kpi" aria-pressed={on} onClick={() => set(k)}><span className="ad-kpi-i"><Ico n={icon} s={21} /></span><h3>{label}</h3>{v == null ? <span className="ad-sk" style={{ height: 34, width: "50%" }} /> : <strong>{num(v)}</strong>}<small>{sub}</small></button>;

  return <>
    <PageHead title="Inventory *Management*" sub="Stock, reservations and availability for every product and variant.">
      <a className="ad-btn ghost" href={fileUrl("inventory/export.csv")} download><Ico n="down" s={18} />Export</a>
      {can("products:write") && <L to="/inventory/products/new" className="ad-btn"><Ico n="plus" s={18} />Add Product</L>}
    </PageHead>
    <div className="ad-isum">
      {card({ stock: "", avail: "" }, "Total Products", s?.total, "box", "Not archived", !f.stock && !f.avail)}
      {card({ stock: "in", avail: "" }, "In Stock", s?.inStock, "ok", "Published and orderable", f.stock === "in")}
      {card({ stock: "low", avail: "" }, "Low Stock", s?.low, "warn", s ? `${s.out} with a variant out of stock` : "", f.stock === "low")}
      {card({ avail: "off", stock: "" }, "Unavailable", s?.unavailable, "ban", "Hidden from ordering", f.avail === "off")}
    </div>
    <div className="ad-tools">
      <Search value={f.q} onChange={v => set({ q: v })} placeholder="Search product name or SKU" />
      <select aria-label="Category" value={f.category} onChange={e => set({ category: e.target.value })}><option value="">All categories</option>{cats?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Stock level" value={f.stock} onChange={e => set({ stock: e.target.value })}><option value="">All stock levels</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="untracked">Not tracked</option></select>
      <select aria-label="Availability" value={f.avail} onChange={e => set({ avail: e.target.value })}><option value="">Available &amp; unavailable</option><option value="on">Available</option><option value="off">Unavailable</option></select>
    </div>
    {s && !s.trackedVariants && <div className="ad-note"><Ico n="info" s={18} /><span>Stock isn’t tracked for any variant yet, so products can be ordered without a stock limit. Use <b>Add Stock</b> on a product to start tracking it.</span></div>}
    {w && sel.length > 0 && <div className="ad-bulk" role="region" aria-label="Bulk actions"><b>{sel.length} selected</b>
      <Btn kind="ghost sm" icon="ok" onClick={() => bulk("available")}>Make available</Btn><Btn kind="ghost sm" icon="ban" onClick={() => bulk("unavailable")}>Make unavailable</Btn>
      <Btn kind="ghost sm" icon="box" onClick={() => bulk("track")}>Track stock</Btn><Btn kind="ghost sm" icon="warn" onClick={() => setBulkLow(true)}>Low-stock level</Btn>
      <Btn kind="ghost sm" icon="x" onClick={() => setSel([])}>Clear</Btn></div>}
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">
      {!d ? <div style={{ padding: 18 }}><Skel rows={8} h={24} /></div> : !all.length
        ? <Empty icon="box" title="No products found" action={(f.q || f.category || f.stock || f.avail) ? <Btn kind="ghost" icon="reset" onClick={() => set({ q: "", category: "", stock: "", avail: "" })}>Clear Filters</Btn> : null}>Try a different search or filter.</Empty>
        : <>
          <div className="ad-tblw ad-only-d" style={{ opacity: busy ? .6 : 1, transition: "opacity .2s" }}><table className="ad-tbl">
            <thead><tr>
              {w && <th><input type="checkbox" className="ad-cb" aria-label="Select all on this page" checked={sel.length === all.length} onChange={e => setSel(e.target.checked ? all.map(p => p.id) : [])} /></th>}
              <th>Product</th><th>SKU / Variants</th><th className="num">Price / piece</th><th className="num">Min / Max</th><th className="num">Stock</th><th className="num">Reserved</th><th className="num">Available</th><th>Status</th><th>Available</th><th><span className="ad-sr">Actions</span></th></tr></thead>
            <tbody>{all.map(p => <Fragment key={p.id}>
              <tr>
                {w && <td><input type="checkbox" className="ad-cb" aria-label={`Select ${p.name}`} checked={sel.includes(p.id)} onChange={e => setSel(x => e.target.checked ? [...x, p.id] : x.filter(y => y !== p.id))} /></td>}
                <td><div className="ad-prod"><Thumb src={p.image} size={52} /><div><b>{p.name}</b><small>{p.category}{p.status !== "PUBLISHED" ? ` · ${p.status.toLowerCase()}` : ""}</small></div></div></td>
                <td><span className="nw">{p.sku || "—"}</span><small><button type="button" className="ad-link" aria-expanded={open === p.id} onClick={() => setOpen(o => o === p.id ? null : p.id)}>{p.variants.length} variant{p.variants.length === 1 ? "" : "s"}</button></small></td>
                <td className="num">{priceOf(p)}{p.priceIsSample && <small>SAMPLE</small>}</td>
                <td className="num">{num(p.minQty)} / {p.maxQty ? num(p.maxQty) : "—"}</td>
                <td className="num ad-qty">{p.tracked ? num(p.stock) : "—"}</td>
                <td className="num">{p.tracked ? num(p.reserved) : "—"}</td>
                <td className="num ad-qty">{p.tracked ? num(p.availableStock) : "—"}</td>
                <td><Pill c={STATE[p.state][1]} dot>{STATE[p.state][0]}</Pill></td>
                <td><Toggle on={p.available} disabled={!w} label={`${p.name} available on the website`} onChange={v => avail(p, v)} /></td>
                <td><div style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
                  {w && <Btn kind="soft sm" icon="plus" onClick={() => setStockDlg({ p })}>Add Stock</Btn>}
                  {can("products:write") && <L to={`/inventory/products/${p.id}`} className="ad-ibtn sm" aria-label={`Edit ${p.name}`} title="Edit product"><Ico n="edit" s={18} /></L>}
                  <Menu label={`More actions for ${p.name}`} items={[
                    { label: open === p.id ? "Hide variants" : "Show variants", icon: "list", on: () => setOpen(o => o === p.id ? null : p.id) },
                    w && { label: "Remove / correct stock", icon: "minus", on: () => setStockDlg({ p, mode: "remove" }) },
                    { label: "Stock history", icon: "history", on: () => setStockDlg({ p, tab: "history" }) },
                    { label: "View on website", icon: "ext", href: `${ROOT}#/product/${p.slug}`, target: "_blank" },
                  ]} /></div></td>
              </tr>
              {open === p.id && <tr><td colSpan={w ? 11 : 10} style={{ background: "var(--cream)" }}><VariantTable p={p} onStock={v => setStockDlg({ p, v })} /></td></tr>}
            </Fragment>)}</tbody>
          </table></div>
          <div className="ad-icards ad-only-m">{all.map(p => <div className="ad-icard" key={p.id}>
            <div className="ad-icard-h">
              {w && <input type="checkbox" className="ad-cb" aria-label={`Select ${p.name}`} checked={sel.includes(p.id)} onChange={e => setSel(x => e.target.checked ? [...x, p.id] : x.filter(y => y !== p.id))} />}
              <Thumb src={p.image} size={60} /><div><b>{p.name}</b><small className="ad-muted" style={{ display: "block" }}>{p.category} · {p.sku || `${p.variants.length} variants`}</small><span style={{ fontSize: 13 }}>{priceOf(p)}{p.priceIsSample ? " · SAMPLE" : ""}</span></div>
              <Pill c={STATE[p.state][1]} dot>{STATE[p.state][0]}</Pill>
            </div>
            <div className="ad-icard-s"><div><small>Stock</small><b>{p.tracked ? num(p.stock) : "—"}</b></div><div><small>Reserved</small><b>{p.tracked ? num(p.reserved) : "—"}</b></div><div><small>Available</small><b>{p.tracked ? num(p.availableStock) : "—"}</b></div></div>
            <div className="ad-icard-f">
              <label className="ad-check" style={{ minHeight: 44 }}><Toggle on={p.available} disabled={!w} label={`${p.name} available on the website`} onChange={v => avail(p, v)} /> {p.available ? "Available" : "Unavailable"}</label>
              <div style={{ display: "flex", gap: 6 }}>{w && <Btn kind="soft sm" icon="plus" onClick={() => setStockDlg({ p })}>Add Stock</Btn>}
                {can("products:write") && <L to={`/inventory/products/${p.id}`} className="ad-ibtn sm" aria-label={`Edit ${p.name}`}><Ico n="edit" s={18} /></L>}
                <Menu items={[{ label: "Variants & stock", icon: "list", on: () => setOpen(o => o === p.id ? null : p.id) }, { label: "Stock history", icon: "history", on: () => setStockDlg({ p, tab: "history" }) }, { label: "View on website", icon: "ext", href: `${ROOT}#/product/${p.slug}`, target: "_blank" }]} /></div>
            </div>
            {open === p.id && <VariantTable p={p} onStock={v => setStockDlg({ p, v })} compact />}
          </div>)}</div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} sizes={[10, 20, 50, 100]} noun="products" onPage={pg => set({ page: pg })} onSize={sz => set({ size: sz })} />
        </>}
    </div>
    {stockDlg && <StockDrawer p={stockDlg.p} v0={stockDlg.v} mode0={stockDlg.mode} tab0={stockDlg.tab} close={() => setStockDlg(null)} done={reload} />}
    {bulkLow && <BulkLow n={sel.length} close={() => setBulkLow(false)} apply={v => { setBulkLow(false); bulk("lowStockAt", v); }} />}
  </>;
}

function VariantTable({ p, onStock, compact }) {
  const { can } = useAdmin();
  if (!p.variants.length) return <p className="ad-muted">No active variants.</p>;
  if (compact) return <div className="ad-vrows">{p.variants.map(v => <div className="ad-vrow" key={v.id}>
    <span><b>{v.size}</b> · {cname(v.colour)}<br /><small className="ad-muted">{v.sku}</small></span>
    <span className="ad-qty">{v.trackStock ? `${num(v.available)} avail.` : "—"}</span>
    {can("inventory:write") ? <button type="button" className="ad-ibtn sm" aria-label={`Change stock of ${v.size} ${cname(v.colour)}`} onClick={() => onStock(v)}><Ico n="edit" s={17} /></button> : <span />}
  </div>)}</div>;
  return <table className="ad-tbl" style={{ background: "transparent" }}>
    <thead><tr><th>Size</th><th>Colour</th><th>SKU</th><th className="num">Price</th><th className="num">Stock</th><th className="num">Reserved</th><th className="num">Available</th><th className="num">Low at</th><th>Status</th><th /></tr></thead>
    <tbody>{p.variants.map(v => <tr key={v.id}><td>{v.size}</td><td>{cname(v.colour)}</td><td className="nw">{v.sku}</td><td className="num">{v.effectivePrice != null ? rs(v.effectivePrice) : "Tiered"}</td>
      <td className="num">{v.trackStock ? num(v.stock) : "—"}</td><td className="num">{v.trackStock ? num(v.reserved) : "—"}</td><td className="num ad-qty">{v.trackStock ? num(v.available) : "—"}</td><td className="num">{v.trackStock ? num(v.lowStockAt) : "—"}</td>
      <td><Pill c={STATE[v.state][1]} dot>{STATE[v.state][0]}</Pill></td>
      <td>{can("inventory:write") && <Btn kind="ghost sm" icon="edit" onClick={() => onStock(v)}>Stock</Btn>}</td></tr>)}</tbody>
  </table>;
}

function BulkLow({ n, close, apply }) {
  const [v, setV] = useState("100");
  return <Modal title="Set low-stock level" sub={`For every tracked variant of ${n} product${n > 1 ? "s" : ""}.`} onClose={close} foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" onClick={() => apply(+v)}>Apply</Btn></>}>
    <Field label="Warn when available stock is at or below"><input type="number" min="0" inputMode="numeric" value={v} onChange={e => setV(e.target.value)} /></Field>
  </Modal>;
}

/* Add / remove / damaged / correct stock for one variant, its thresholds, and its movement history */
const MODES = [["add", "Add"], ["remove", "Remove"], ["damaged", "Damaged"], ["set", "Correct"]];
const REASON = { RESTOCK: "Stock added", REMOVE: "Stock removed", DAMAGED: "Damaged", CORRECTION: "Correction", INITIAL: "Opening stock", RESERVE: "Reserved for order", RELEASE: "Reservation released", DISPATCH: "Dispatched", IMPORT: "Imported", ADJUST: "Adjusted" };
function StockDrawer({ p, v0, mode0, tab0, close, done }) {
  const { call, notify } = useAdmin();
  const [vid, setVid] = useState(v0?.id || p.variants[0]?.id);
  const [vs, setVs] = useState(p.variants);
  const v = vs.find(x => x.id === vid);
  const [tab, setTab] = useState(tab0 || "stock");
  const [mode, setMode] = useState(mode0 || "add"), [qty, setQty] = useState(mode0 === "set" ? "" : ""), [note, setNote] = useState("");
  const [low, setLow] = useState(String(v?.lowStockAt ?? 100));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [hist, reloadHist] = useLoad(v && tab === "history" ? `inventory/${v.id}/history` : null);
  useEffect(() => { setLow(String(v?.lowStockAt ?? 100)); setErr(""); }, [vid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <Modal title={p.name} onClose={close} side><Empty icon="box" title="No active variants" /></Modal>;
  const n = Math.max(0, parseInt(qty || "0", 10) || 0);
  const after = mode === "set" ? n : mode === "add" ? v.stock + n : v.stock - n;
  const bad = mode !== "add" && after < v.reserved ? `${num(v.reserved)} pieces are reserved for open orders, so stock can’t go below ${num(v.reserved)}.` : after < 0 ? "That’s more than the current stock." : "";
  const patch = async body => { const r = await call(`inventory/${v.id}/adjust`, { method: "POST", body }); setVs(x => x.map(y => y.id === v.id ? { ...y, ...r.variant } : y)); done(); return r; };
  const save = async () => {
    setErr("");
    if (mode !== "set" && !n) return setErr("Enter how many pieces.");
    if (mode !== "add" && !note.trim()) return setErr("Please give a reason for this change.");
    if (bad) return setErr(bad);
    setBusy(true);
    try { await patch({ mode, qty: n, note }); notify(`${p.name} ${v.size} ${cname(v.colour)}: stock ${num(v.stock)} → ${num(after)}.`); setQty(""); setNote(""); if (tab === "history") reloadHist(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const saveSettings = async body => { setBusy(true); setErr(""); try { await patch(body); notify("Saved."); } catch (x) { setErr(x.message); } finally { setBusy(false); } };

  return <Modal side title={tab === "history" ? "Stock history" : "Update stock"} sub={`${p.name} · ${p.category}`} onClose={close}
    foot={tab === "stock" ? <><Btn kind="ghost" onClick={close}>Close</Btn><Btn icon="save" busy={busy} onClick={save} disabled={!!bad}>Save stock</Btn></> : <Btn kind="ghost" onClick={close}>Close</Btn>}>
    <div className="ad-prod" style={{ marginBottom: 14 }}><Thumb src={v.imageUrl || p.image} size={56} /><div><b>{p.name}</b><small className="ad-muted">{p.sku || "—"}</small></div></div>
    <Field label="Variant"><select value={vid} onChange={e => setVid(+e.target.value)}>{vs.map(x => <option key={x.id} value={x.id}>{x.size} · {cname(x.colour)} — {x.sku}{x.trackStock ? ` (${num(x.available)} available)` : " (not tracked)"}</option>)}</select></Field>
    <div className="ad-seg" style={{ "--n": 2 }} role="tablist"><button type="button" role="tab" aria-pressed={tab === "stock"} onClick={() => setTab("stock")}>Stock</button><button type="button" role="tab" aria-pressed={tab === "history"} onClick={() => setTab("history")}>History</button></div>
    {tab === "stock" ? <>
      <div className="ad-stock3"><div><small>Physical</small><b>{num(v.stock)}</b></div><div><small>Reserved</small><b>{num(v.reserved)}</b></div><div><small>Available</small><b>{num(v.available)}</b></div></div>
      {!v.trackStock && <div className="ad-note"><Ico n="info" s={18} /><span>Stock isn’t tracked for this variant yet. Saving a stock change starts tracking it, and customers can then order only what is available.</span></div>}
      {err && <p className="ad-err" role="alert">{err}</p>}
      <div className="ad-seg" role="group" aria-label="Type of change">{MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
      <Field label={mode === "set" ? "Correct physical stock to" : "Quantity (pieces)"}>
        <div className="ad-stepper"><button type="button" aria-label="Less" onClick={() => setQty(String(Math.max(0, n - 10)))}><Ico n="minus" s={18} /></button>
          <input type="number" inputMode="numeric" min="0" value={qty} onChange={e => setQty(e.target.value)} placeholder="0" aria-label="Quantity" />
          <button type="button" aria-label="More" onClick={() => setQty(String(n + 10))}><Ico n="plus" s={18} /></button></div></Field>
      <Field label={mode === "add" ? "Note (optional)" : "Reason"} req={mode !== "add"} hint="Saved in the stock history."><input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={{ add: "e.g. Production batch 14", remove: "e.g. Used as samples", damaged: "e.g. Water damage in store", set: "e.g. Physical count 18 Dec" }[mode]} /></Field>
      <div className="ad-stock3"><div className="after"><small>Physical after</small><b style={{ color: bad ? "var(--red)" : undefined }}>{num(after)}</b></div><div className="after"><small>Reserved</small><b>{num(v.reserved)}</b></div><div className="after"><small>Available after</small><b>{num(Math.max(0, after - v.reserved))}</b></div></div>
      {bad && <p className="ad-fe">{bad}</p>}
      <hr style={{ border: 0, borderTop: "1px solid var(--line2)", margin: "18px 0" }} />
      <h3 style={{ font: "400 18px var(--serif)", color: "var(--sb)", marginBottom: 10 }}>Variant settings</h3>
      <label className="ad-check"><Toggle on={v.trackStock} label="Track stock for this variant" onChange={t => saveSettings({ trackStock: t })} /> Track stock (limit orders to what’s available)</label>
      <label className="ad-check"><Toggle on={v.active} label="Variant can be ordered" onChange={t => saveSettings({ active: t })} /> {v.active ? "Variant can be ordered" : "Variant unavailable — hidden from ordering"}</label>
      <Field label="Low-stock level" hint="Warn when available stock is at or below this."><div style={{ display: "flex", gap: 8 }}><input type="number" min="0" inputMode="numeric" value={low} onChange={e => setLow(e.target.value)} /><Btn kind="ghost" onClick={() => saveSettings({ lowStockAt: +low || 0 })}>Save</Btn></div></Field>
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
    <div className="ad-row"><Field label="Variant attributes" hint="Comma separated, e.g. Size, Colour, Capacity."><input value={f.attributes} onChange={set("attributes")} /></Field><Field label="Display order"><input type="number" value={f.sortOrder} onChange={set("sortOrder")} /></Field></div>
  </Modal>;
}

