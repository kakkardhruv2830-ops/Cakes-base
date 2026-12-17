import { useEffect, useRef, useState } from "react";
import { dt, fileUrl, go, imgUrl, L, Loading, PageHead, rs, Status, useAdmin, useLoad } from "../AdminApp.jsx";

export function Products() {
  const { can } = useAdmin();
  const [q, setQ] = useState(""), [st, setSt] = useState("");
  const [d, , e] = useLoad(`products?q=${encodeURIComponent(q)}&status=${st}`, [q, st]);
  return (
    <div className="ad-page">
      <PageHead title="Products">{can("products:write") && <L to="/products/new" className="ad-btn">Add product</L>}</PageHead>
      <div className="ad-filters"><input type="search" placeholder="Search products" aria-label="Search products" value={q} onChange={x => setQ(x.target.value)} />
        <select aria-label="Status" value={st} onChange={x => setSt(x.target.value)}><option value="">All statuses</option><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option><option value="ARCHIVED">Archived</option></select></div>
      {!d ? <Loading e={e} /> : <div className="ad-plist">{d.products.map(p => (
        <L key={p.id} to={`/products/${p.id}`} className="ad-prow">
          <img src={imgUrl(p.image)} alt="" loading="lazy" />
          <span><b>{p.name}</b><small>{p.category} · {p.variantCount} variants · {p.priceMode === "TIERED" ? "price list by quantity" : p.flatPrice != null ? `${rs(p.flatPrice)} / piece` : "no price"}{p.priceIsSample && " · SAMPLE price"}</small></span>
          <Status s={p.status} /></L>))}
        {!d.products.length && <p className="ad-muted">No products match.</p>}</div>}
    </div>
  );
}

const BLANK = { name: "", slug: "", categoryId: "", short: "", description: "", rangeText: "", material: "", shape: "", logoPrint: false, mixedColours: false,
  priceMode: "FLAT", priceIsSample: true, flatPrice: "", qtySteps: [], minQty: 2, pricesIncludeGst: null, gstRatePct: "", hsnCode: "", sortOrder: 0, sizes: [{ label: "", sub: "" }], colours: [], tiers: [], images: [] };

export function ProductEdit({ id }) {
  const isNew = id === "new";
  const { call, notify, confirm, can } = useAdmin();
  const [p, setP] = useState(isNew ? BLANK : null);
  const [cats, setCats] = useState([]), [colours, setColours] = useState([]);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  const edit = can("products:write");
  const load = () => call(`products/${id}`).then(r => { setP({ ...r.product, flatPrice: r.product.flatPrice ?? "", gstRatePct: r.product.gstRatePct ?? "" }); setDirty(false); }, x => setErr(x.message));
  useEffect(() => {
    call("categories").then(r => setCats(r.categories)); call("colours").then(r => setColours(r.colours));
    if (!isNew) load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <Loading e={err} />;
  const set = patch => { setP(x => ({ ...x, ...patch })); setDirty(true); };
  const sizes = p.sizes.map(s => s.label).filter(Boolean);
  const qtys = [...new Set(p.tiers.map(t => t.qty))].sort((a, b) => a - b);
  const tier = (s, q) => p.tiers.find(t => t.size === s && t.qty === q)?.price ?? "";
  const setTier = (s, q, v) => set({ tiers: [...p.tiers.filter(t => !(t.size === s && t.qty === q)), ...(v === "" ? [] : [{ size: s, qty: q, price: v }])] });

  const save = async e => {
    e.preventDefault(); setErr(""); setBusy(true);
    const body = { ...p, categoryId: Number(p.categoryId), flatPrice: p.flatPrice === "" ? null : Number(p.flatPrice), gstRatePct: p.gstRatePct === "" ? null : Number(p.gstRatePct),
      sizes: p.sizes.filter(s => s.label.trim()), tiers: p.tiers.filter(t => t.price !== "" && sizes.includes(t.size)).map(t => ({ ...t, price: Number(t.price) })), slug: p.slug || undefined };
    try {
      const r = await call(isNew ? "products" : `products/${id}`, { method: isNew ? "POST" : "PUT", body });
      notify(isNew ? "Product created as a draft. Add photos, then publish." : "Product saved — the website shows the change now.");
      if (isNew) go(`/products/${r.product.id}`, true); else { setP({ ...r.product, flatPrice: r.product.flatPrice ?? "", gstRatePct: r.product.gstRatePct ?? "" }); setDirty(false); }
    } catch (x) { setErr(x.message); notify(x.message, "err"); } finally { setBusy(false); }
  };
  const setStatus = async s => {
    if (dirty) return notify("Save your changes first.", "err");
    const q = { PUBLISHED: [`Publish ${p.name}?`, "It becomes visible and orderable on the website."], ARCHIVED: [`Archive ${p.name}?`, "It disappears from the website. Past orders keep their details."], DRAFT: [`Move ${p.name} to draft?`, "It disappears from the website until published again."] }[s];
    if (!(await confirm({ title: q[0], body: q[1], ok: s === "PUBLISHED" ? "Publish" : s === "ARCHIVED" ? "Archive" : "Move to draft", danger: s !== "PUBLISHED" }))) return;
    try { await call(`products/${id}/status`, { method: "POST", body: { status: s } }); notify(`Product ${s.toLowerCase()}.`); load(); } catch (x) { notify(x.message, "err"); }
  };
  return (
    <div className="ad-page">
      <PageHead title={isNew ? "New product" : p.name} back="/products">
        {!isNew && <><Status s={p.status} />{edit && p.status !== "PUBLISHED" && <button className="ad-btn" type="button" onClick={() => setStatus("PUBLISHED")}>Publish</button>}
          {edit && p.status === "PUBLISHED" && <button className="ad-btn ghost" type="button" onClick={() => setStatus("DRAFT")}>Unpublish</button>}
          {edit && p.status !== "ARCHIVED" && <button className="ad-btn ghost danger-t" type="button" onClick={() => setStatus("ARCHIVED")}>Archive</button>}
          {p.status === "PUBLISHED" && <a className="ad-btn ghost" href={`/#/product/${p.slug}`} target="_blank" rel="noopener">View on site ↗</a>}</>}
      </PageHead>
      <form className="ad-form ad-pe" onSubmit={save}>
        {err && <p className="ad-err" role="alert">{err}</p>}
        <fieldset className="ad-card" disabled={!edit}><legend>Basics</legend>
          <label>Name<input required value={p.name} onChange={e => set({ name: e.target.value })} /></label>
          <label>Link name (in the web address)<input value={p.slug} placeholder="made from the name" onChange={e => set({ slug: e.target.value.toLowerCase() })} /></label>
          <label>Category<select required value={p.categoryId} onChange={e => set({ categoryId: e.target.value })}><option value="">Choose…</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Short line (cards)<input value={p.short} onChange={e => set({ short: e.target.value })} /></label>
          <label>Description<textarea value={p.description} onChange={e => set({ description: e.target.value })} /></label>
          <label>Size range text<input value={p.rangeText} onChange={e => set({ rangeText: e.target.value })} placeholder={'e.g. 5" – 16" (13–41 cm)'} /></label>
          <label>Material<input value={p.material} onChange={e => set({ material: e.target.value })} /></label>
          <label>Shape (for the size card)<select value={p.shape} onChange={e => set({ shape: e.target.value })}><option value="">—</option><option value="round">Round</option><option value="square">Square</option></select></label>
          <label className="ad-chk"><input type="checkbox" checked={p.logoPrint} onChange={e => set({ logoPrint: e.target.checked })} /> Logo designer (owner: round cake base only)</label>
          <label>Display order<input type="number" value={p.sortOrder} onChange={e => set({ sortOrder: e.target.value })} /></label>
        </fieldset>
        <fieldset className="ad-card" disabled={!edit}><legend>Sizes</legend>
          {p.sizes.map((s, i) => <div className="ad-row" key={i}>
            <input aria-label={`Size ${i + 1}`} placeholder={'Size, e.g. 8"'} value={s.label} onChange={e => set({ sizes: p.sizes.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} />
            <input aria-label={`Size ${i + 1} detail`} placeholder="Detail, e.g. 20 cm" value={s.sub} onChange={e => set({ sizes: p.sizes.map((x, j) => j === i ? { ...x, sub: e.target.value } : x) })} />
            <button type="button" className="ad-btn ghost sm" aria-label={`Remove size ${s.label}`} onClick={() => set({ sizes: p.sizes.filter((_, j) => j !== i) })}>✕</button></div>)}
          <button type="button" className="ad-btn ghost sm" onClick={() => set({ sizes: [...p.sizes, { label: "", sub: "" }] })}>+ Add size</button>
        </fieldset>
        <fieldset className="ad-card" disabled={!edit}><legend>Colours</legend>
          <div className="ad-chips">{colours.filter(c => c.key !== "mixed").map(c => <label key={c.key} className={`ad-chip${p.colours.includes(c.key) ? " on" : ""}`}>
            <input type="checkbox" checked={p.colours.includes(c.key)} onChange={e => set({ colours: e.target.checked ? [...p.colours, c.key] : p.colours.filter(x => x !== c.key) })} />
            <i style={{ background: c.swatch }} />{c.name}</label>)}</div>
          <label className="ad-chk"><input type="checkbox" checked={p.mixedColours} onChange={e => set({ mixedColours: e.target.checked })} /> Supplied in mixed colours (customers don't choose a colour)</label>
        </fieldset>
        <fieldset className="ad-card" disabled={!edit}><legend>Price &amp; quantity</legend>
          <div className="ad-seg" role="radiogroup" aria-label="Pricing">
            <label className={p.priceMode === "FLAT" ? "on" : ""}><input type="radio" checked={p.priceMode === "FLAT"} onChange={() => set({ priceMode: "FLAT" })} /> One price per piece</label>
            <label className={p.priceMode === "TIERED" ? "on" : ""}><input type="radio" checked={p.priceMode === "TIERED"} onChange={() => set({ priceMode: "TIERED" })} /> Price list by size &amp; quantity</label></div>
          <label className="ad-chk"><input type="checkbox" checked={p.priceIsSample} onChange={e => set({ priceIsSample: e.target.checked })} /> These are SAMPLE prices (shown with a SAMPLE label). Untick only for prices you have confirmed.</label>
          {p.priceMode === "FLAT" ? <>
            <label>Price per piece (₹)<input type="number" step="0.01" min="0" value={p.flatPrice} onChange={e => set({ flatPrice: e.target.value })} /></label>
            <label>Fixed quantity steps (pieces, comma separated — empty for any quantity)<input value={p.qtySteps.join(", ")} onChange={e => set({ qtySteps: e.target.value.split(/[ ,]+/).filter(Boolean).map(Number).filter(n => n > 0) })} /></label>
            {!p.qtySteps.length && <label>Minimum pieces<input type="number" min="1" value={p.minQty} onChange={e => set({ minQty: e.target.value })} /></label>}
          </> : <TierGrid sizes={sizes} qtys={qtys} tier={tier} setTier={setTier} onAddQty={q => set({ tiers: [...p.tiers, ...sizes.map(s => ({ size: s, qty: q, price: "" }))] })}
            onRemoveQty={q => set({ tiers: p.tiers.filter(t => t.qty !== q) })} />}
          <p className="ad-muted">Customers only ever see the cost of the size and quantity they choose — never this list.</p>
        </fieldset>
        <fieldset className="ad-card" disabled={!edit}><legend>Tax (leave empty until confirmed)</legend>
          <label>HSN code<input value={p.hsnCode} inputMode="numeric" onChange={e => set({ hsnCode: e.target.value.trim() })} /></label>
          <label>GST rate (%)<input type="number" step="0.01" min="0" max="28" value={p.gstRatePct} onChange={e => set({ gstRatePct: e.target.value })} /></label>
          <label>Prices include GST?<select value={p.pricesIncludeGst == null ? "" : String(p.pricesIncludeGst)} onChange={e => set({ pricesIncludeGst: e.target.value === "" ? null : e.target.value === "true" })}>
            <option value="">Not confirmed</option><option value="true">Yes, GST included</option><option value="false">No, GST added on top</option></select></label>
          <p className="ad-muted">Invoices itemise GST only when the rate and this choice are set.</p>
        </fieldset>
        {edit && <div className="ad-sticky"><button className="ad-btn" type="submit" disabled={busy}>{busy ? "Saving…" : isNew ? "Create product" : "Save changes"}</button>{dirty && <span className="ad-muted">Unsaved changes</span>}</div>}
      </form>
      {!isNew && <Photos p={p} colours={p.mixedColours ? Object.keys(groupBy(p.images)) : p.colours} reload={load} edit={edit} />}
      {!isNew && <section className="ad-card"><h2>Variants</h2><p className="ad-muted">One per size and colour. Stock is managed under Inventory.</p>
        <div className="ad-scroll"><table className="ad-t"><thead><tr><th>SKU</th><th>Size</th><th>Colour</th><th>Stock</th></tr></thead><tbody>
          {p.variants.map(v => <tr key={v.id} className={v.active ? undefined : "off"}><td>{v.sku}</td><td>{v.size}</td><td>{v.colour}</td><td>{v.trackStock ? v.stock : "not tracked"}{!v.active && " · not offered"}</td></tr>)}</tbody></table></div></section>}
    </div>
  );
}
const groupBy = imgs => Object.fromEntries(imgs.filter(i => i.colourKey).map(i => [i.colourKey, 1]));

function TierGrid({ sizes, qtys, tier, setTier, onAddQty, onRemoveQty }) {
  const [nq, setNq] = useState("");
  return (
    <div>
      <div className="ad-scroll"><table className="ad-t ad-grid"><thead><tr><th>Size \ pieces</th>{qtys.map(q => <th key={q}>{q.toLocaleString("en-IN")} <button type="button" className="ad-x" aria-label={`Remove ${q} pieces column`} onClick={() => onRemoveQty(q)}>✕</button></th>)}</tr></thead>
        <tbody>{sizes.map(s => <tr key={s}><th>{s}</th>{qtys.map(q => <td key={q}><input aria-label={`${s} at ${q} pieces, ₹ per piece`} type="number" step="0.01" min="0" value={tier(s, q)} onChange={e => setTier(s, q, e.target.value)} placeholder="—" /></td>)}</tr>)}</tbody></table></div>
      <div className="ad-row"><input type="number" min="1" placeholder="Pieces, e.g. 2000" aria-label="New quantity step" value={nq} onChange={e => setNq(e.target.value)} />
        <button type="button" className="ad-btn ghost sm" onClick={() => { const v = Number(nq); if (Number.isInteger(v) && v > 0 && !qtys.includes(v)) { onAddQty(v); setNq(""); } }}>+ Add quantity step</button></div>
      <p className="ad-muted">₹ per piece. Leave a cell empty when that size isn't sold at that quantity.</p>
    </div>
  );
}

function Photos({ p, colours, reload, edit }) {
  const { call, notify, confirm } = useAdmin();
  const [ck, setCk] = useState(""), [cap, setCap] = useState(""), [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const upload = async () => {
    const files = fileRef.current.files; if (!files.length) return notify("Choose photos first.", "err");
    const fd = new FormData(); [...files].forEach(f => fd.append("photos", f)); fd.append("colourKey", ck); fd.append("caption", cap);
    setBusy(true);
    try { await call(`products/${p.id}/images`, { method: "POST", form: fd }); notify("Photos uploaded."); fileRef.current.value = ""; setCap(""); reload(); } catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const upd = async (img, body) => { try { await call(`images/${img.id}`, { method: "PUT", body }); reload(); } catch (x) { notify(x.message, "err"); } };
  const del = async img => { if (!(await confirm({ title: "Remove this photo?", body: "It disappears from the website.", ok: "Remove", danger: true }))) return; try { await call(`images/${img.id}`, { method: "DELETE" }); notify("Photo removed."); reload(); } catch (x) { notify(x.message, "err"); } };
  return (
    <section className="ad-card"><h2>Photos</h2>
      <p className="ad-muted">Use only genuine photos of the product. A photo linked to a colour is that colour's main photo; others are extra gallery photos.</p>
      <div className="ad-photos">{p.images.map(i => <figure key={i.id}><img src={imgUrl(i.url)} alt={i.caption || p.name} loading="lazy" />
        <figcaption>{edit ? <>
          <select aria-label="Main photo for colour" value={i.colourKey} onChange={e => upd(i, { colourKey: e.target.value })}><option value="">Gallery photo</option>{[...new Set([...colours, ...(p.mixedColours ? ["mixed", ...Object.keys(groupBy(p.images))] : [])])].map(c => <option key={c} value={c}>Main · {c}</option>)}</select>
          <input aria-label="Caption" defaultValue={i.caption} placeholder="Caption" onBlur={e => e.target.value !== i.caption && upd(i, { caption: e.target.value })} />
          <button type="button" className="ad-btn ghost sm danger-t" onClick={() => del(i)}>Remove</button></> : <small>{i.colourKey ? `Main · ${i.colourKey}` : i.caption}</small>}</figcaption></figure>)}</div>
      {edit && <div className="ad-form ad-up"><label>Add photos (WEBP, PNG or JPG, max 5 MB each)<input ref={fileRef} type="file" accept="image/webp,image/png,image/jpeg" multiple /></label>
        <label>Use as<select value={ck} onChange={e => setCk(e.target.value)}><option value="">Gallery photo</option>{colours.map(c => <option key={c} value={c}>Main photo · {c}</option>)}</select></label>
        <label>Caption<input value={cap} onChange={e => setCap(e.target.value)} /></label>
        <button className="ad-btn" type="button" disabled={busy} onClick={upload}>{busy ? "Uploading…" : "Upload"}</button></div>}
    </section>
  );
}

export function Categories() {
  const { call, notify, confirm, can } = useAdmin();
  const [d, reload, e] = useLoad("categories");
  const [f, setF] = useState({ name: "", label: "", sortOrder: 0 });
  if (!d) return <Loading e={e} />;
  const edit = can("products:write");
  const add = async ev => { ev.preventDefault(); try { await call("categories", { method: "POST", body: { ...f, active: true } }); notify("Category added."); setF({ name: "", label: "", sortOrder: 0 }); reload(); } catch (x) { notify(x.message, "err"); } };
  const upd = async (c, patch) => { try { await call(`categories/${c.id}`, { method: "PUT", body: { name: c.name, label: c.label, sortOrder: c.sortOrder, active: c.active, ...patch } }); notify("Saved."); reload(); } catch (x) { notify(x.message, "err"); } };
  const del = async c => { if (!(await confirm({ title: `Delete ${c.name}?`, ok: "Delete", danger: true }))) return; try { await call(`categories/${c.id}`, { method: "DELETE" }); notify("Deleted."); reload(); } catch (x) { notify(x.message, "err"); } };
  return (
    <div className="ad-page"><PageHead title="Categories" />
      <div className="ad-scroll"><table className="ad-t"><thead><tr><th>Name</th><th>Short label</th><th>Order</th><th>Products</th><th>Shown</th><th></th></tr></thead><tbody>
        {d.categories.map(c => <tr key={c.id}>
          <td>{edit ? <input aria-label="Name" defaultValue={c.name} onBlur={x => x.target.value !== c.name && upd(c, { name: x.target.value })} /> : c.name}</td>
          <td>{edit ? <input aria-label="Label" defaultValue={c.label} onBlur={x => x.target.value !== c.label && upd(c, { label: x.target.value })} /> : c.label}</td>
          <td>{edit ? <input aria-label="Order" type="number" className="ad-num" defaultValue={c.sortOrder} onBlur={x => +x.target.value !== c.sortOrder && upd(c, { sortOrder: +x.target.value })} /> : c.sortOrder}</td>
          <td>{c._count.products}</td>
          <td><input type="checkbox" aria-label="Shown on the website" disabled={!edit} checked={c.active} onChange={x => upd(c, { active: x.target.checked })} /></td>
          <td>{edit && !c._count.products && <button className="ad-btn ghost sm danger-t" type="button" onClick={() => del(c)}>Delete</button>}</td></tr>)}</tbody></table></div>
      {edit && <form className="ad-card ad-form" onSubmit={add}><h2>Add category</h2>
        <label>Name<input value={f.name} onChange={x => setF({ ...f, name: x.target.value })} /></label>
        <label>Short label<input value={f.label} onChange={x => setF({ ...f, label: x.target.value })} /></label>
        <button className="ad-btn" type="submit">Add</button></form>}
    </div>
  );
}

export function Inventory() {
  const { call, notify, can } = useAdmin();
  const [q, setQ] = useState(""), [only, setOnly] = useState("");
  const [d, reload, e] = useLoad(`inventory?q=${encodeURIComponent(q)}${only ? `&${only}=1` : ""}`, [q, only]);
  const [adj, setAdj] = useState(null), [hist, setHist] = useState(null);
  const edit = can("inventory:write");
  const csvRef = useRef(null);
  const importCsv = async () => {
    const f = csvRef.current.files[0]; if (!f) return notify("Choose a CSV file first.", "err");
    try { const r = await call("inventory/import", { method: "POST", body: { csv: await f.text() } }); notify(`Updated ${r.updated} variants.`); csvRef.current.value = ""; reload(); } catch (x) { notify(x.message, "err"); }
  };
  const showHist = async v => { setHist({ v, rows: null }); try { const r = await call(`inventory/${v.id}/history`); setHist({ v, rows: r.history }); } catch (x) { notify(x.message, "err"); } };
  return (
    <div className="ad-page"><PageHead title="Inventory"><a className="ad-btn ghost" href={fileUrl("inventory/export.csv")}>Export CSV</a></PageHead>
      <p className="ad-muted">Stock levels were not supplied, so tracking starts switched off (products are made to order). Switch on “track” for a variant to count its stock; orders then take stock off and cancellations put it back.</p>
      <div className="ad-filters"><input type="search" placeholder="Search SKU or product" aria-label="Search" value={q} onChange={x => setQ(x.target.value)} />
        <select aria-label="Show" value={only} onChange={x => setOnly(x.target.value)}><option value="">All variants</option><option value="tracked">Tracked only</option><option value="low">Low stock</option></select></div>
      {!d ? <Loading e={e} /> : <div className="ad-scroll"><table className="ad-t"><thead><tr><th>SKU</th><th>Product</th><th>Track</th><th>Stock</th><th>Low at</th><th></th></tr></thead><tbody>
        {d.variants.map(v => <tr key={v.id} className={v.active ? undefined : "off"}><td><small>{v.sku}</small></td><td>{v.product}<small>{v.size} · {v.colour}{!v.active && " · not offered"}</small></td>
          <td><input type="checkbox" aria-label={`Track stock for ${v.sku}`} disabled={!edit} checked={v.trackStock} onChange={async x => { try { await call(`inventory/${v.id}/adjust`, { method: "POST", body: { trackStock: x.target.checked } }); reload(); } catch (y) { notify(y.message, "err"); } }} /></td>
          <td className={v.trackStock && v.stock <= v.lowStockAt ? "bad" : undefined}>{v.trackStock ? v.stock : "—"}</td><td>{v.lowStockAt}</td>
          <td className="ad-nowrap">{edit && <button className="ad-btn ghost sm" type="button" onClick={() => setAdj({ v, mode: "add", qty: "", note: "", low: v.lowStockAt })}>Adjust</button>}
            <button className="ad-btn ghost sm" type="button" onClick={() => showHist(v)}>History</button></td></tr>)}</tbody></table></div>}
      {edit && <section className="ad-card ad-form"><h2>Import stock from CSV</h2><p className="ad-muted">Columns: <code>sku,stock</code> and optionally <code>track_stock,low_stock_at</code> — the export file works as a template. Nothing changes if any row has a problem.</p>
        <input ref={csvRef} type="file" accept=".csv,text/csv" aria-label="CSV file" /><button className="ad-btn" type="button" onClick={importCsv}>Import</button></section>}
      {adj && <div className="dlg-scrim" onClick={x => x.target === x.currentTarget && setAdj(null)}><form className="dlg ad-form" role="dialog" aria-modal="true" aria-labelledby="adjT" onSubmit={async x => {
        x.preventDefault();
        try { await call(`inventory/${adj.v.id}/adjust`, { method: "POST", body: { mode: adj.mode, qty: adj.qty === "" ? undefined : Number(adj.qty), note: adj.note, lowStockAt: Number(adj.low) } }); notify("Stock updated."); setAdj(null); reload(); }
        catch (y) { notify(y.message, "err"); } }}>
        <h2 id="adjT">Adjust {adj.v.sku}</h2><p className="ad-muted">Now: {adj.v.stock} pieces{!adj.v.trackStock && " (tracking is off)"}</p>
        <div className="ad-seg">{[["add", "Add"], ["remove", "Remove"], ["set", "Set to"]].map(([k, l]) => <label key={k} className={adj.mode === k ? "on" : ""}><input type="radio" checked={adj.mode === k} onChange={() => setAdj({ ...adj, mode: k })} />{l}</label>)}</div>
        <label>Pieces<input type="number" min="0" value={adj.qty} onChange={x => setAdj({ ...adj, qty: x.target.value })} autoFocus /></label>
        <label>Reason{adj.mode !== "add" && " (required)"}<input value={adj.note} onChange={x => setAdj({ ...adj, note: x.target.value })} placeholder="e.g. production batch, damaged, stock count" /></label>
        <label>Warn when stock is at or below<input type="number" min="0" value={adj.low} onChange={x => setAdj({ ...adj, low: x.target.value })} /></label>
        <div className="dlg-a"><button className="ad-btn ghost" type="button" onClick={() => setAdj(null)}>Cancel</button><button className="ad-btn" type="submit">Save</button></div></form></div>}
      {hist && <div className="dlg-scrim" onClick={x => x.target === x.currentTarget && setHist(null)}><div className="dlg wide" role="dialog" aria-modal="true" aria-labelledby="hT">
        <h2 id="hT">History · {hist.v.sku}</h2>{!hist.rows ? <p>Loading…</p> : !hist.rows.length ? <p className="ad-muted">No stock movements yet.</p> :
          <div className="ad-scroll"><table className="ad-t"><thead><tr><th>When</th><th>Change</th><th>After</th><th>Reason</th></tr></thead><tbody>
            {hist.rows.map(h => <tr key={h.id}><td>{dt(h.createdAt)}</td><td>{h.delta > 0 ? "+" : ""}{h.delta}</td><td>{h.stockAfter}</td><td>{h.reason}<small>{h.note}</small></td></tr>)}</tbody></table></div>}
        <div className="dlg-a"><span /><button className="ad-btn" type="button" onClick={() => setHist(null)}>Close</button></div></div></div>}
    </div>
  );
}
