import { useEffect, useMemo, useRef, useState } from "react";
import { ROOT } from "../../api.js";
import { useAdmin, rs, num, dd, imgUrl, cname, withColour, go } from "../ctx.js";
import { Btn, Empty, ErrorBox, Field, Ico, L, Menu, PageHead, Pill, Search, Skel, Thumb, Toggle, useDebounced, useLoad } from "../ui.jsx";

const FR_ZONES = [["ncr", "Delhi NCR"], ["north", "HR / PB / RJ / UP / HP / J&K"], ["rest", "Rest of India"]];
const STATUS = { PUBLISHED: ["Published", "green"], DRAFT: ["Draft", "amber"], ARCHIVED: ["Archived", "grey"] };

/* ---------- product list ---------- */
export function Products() {
  const { can, call, notify, confirm } = useAdmin();
  const [q, setQ] = useState(""), [st, setSt] = useState(""), [cat, setCat] = useState("");
  const dq = useDebounced(q);
  const [d, reload, err, busy] = useLoad(`products?${new URLSearchParams(Object.entries({ q: dq, status: st, category: cat }).filter(([, v]) => v))}`);
  const [cats] = useLoad("categories");
  const title = p => withColour(p.name, p.colour);
  const setStatus = async (p, status) => {
    const T = { PUBLISHED: ["Publish", "It appears on the website straight away."], DRAFT: ["Unpublish", "It disappears from the website. Orders already placed are kept."], ARCHIVED: ["Archive", "It is hidden from the website and from these lists. Order history is kept."] }[status];
    if (!(await confirm({ title: `${T[0]} ${p.name}?`, body: <p>{T[1]}{p.coloursCount > 1 && <> This applies to <b>all {p.coloursCount} colours</b> of {p.name}.</>}</p>, ok: T[0], danger: status === "ARCHIVED" }))) return;
    try { await call(`products/${p.id}/status`, { method: "POST", body: { status } }); notify(`${p.name}: ${STATUS[status][0].toLowerCase()}.`); reload(); } catch (x) { notify(x.message, "err"); }
  };
  return <>
    <PageHead title="Product *Catalogue*" sub="Everything the website shows comes from here — no rebuild needed.">
      {can("products:write") && <L to="/inventory/products/new" className="ad-btn"><Ico n="plus" s={18} />Add Product</L>}
    </PageHead>
    <div className="ad-tools">
      <Search value={q} onChange={setQ} placeholder="Search name, colour or product code" />
      <select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{cats?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Status" value={st} onChange={e => setSt(e.target.value)}><option value="">Published &amp; drafts</option><option value="PUBLISHED">Published</option><option value="DRAFT">Drafts</option><option value="ARCHIVED">Archived</option></select>
    </div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">{!d ? <div style={{ padding: 18 }}><Skel rows={8} h={24} /></div> : !d.products.length
      ? <Empty icon="tag" title="No products found" action={can("products:write") ? <L to="/inventory/products/new" className="ad-btn"><Ico n="plus" s={18} />Add Product</L> : null} />
      : <div className="ad-tblw" style={{ opacity: busy ? .6 : 1 }}><table className="ad-tbl">
        <thead><tr><th>Product</th><th>Category</th><th>Pricing</th><th className="num">Sizes</th><th>Status</th><th>Updated</th><th /></tr></thead>
        <tbody>{d.products.map(p => <tr key={p.key}>
          <td><div className="ad-prod"><Thumb src={p.image} size={52} /><div>{can("products:write") ? <L to={`/inventory/products/${p.id}`} className="ad-strong">{title(p)}</L> : <b>{title(p)}</b>}
            <small>{p.slug}{p.featured ? " · featured" : ""}{p.bestSeller ? " · best seller" : ""}{!p.available ? " · unavailable" : ""}</small></div></div></td>
          <td>{p.category}</td>
          <td>{p.priceMode === "TIERED" ? "Wholesale tiers" : rs(p.flatPrice)}{p.priceIsSample && <small>SAMPLE prices</small>}</td>
          <td className="num">{p.sizes}</td>
          <td><Pill c={STATUS[p.status][1]} dot>{STATUS[p.status][0]}</Pill></td>
          <td className="nw">{dd(p.updatedAt)}</td>
          <td><div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
            {can("products:write") && <L to={`/inventory/products/${p.id}`} className="ad-ibtn sm" aria-label={`Edit ${title(p)}`}><Ico n="edit" s={18} /></L>}
            <Menu label={`More actions for ${title(p)}`} items={[
              p.status === "PUBLISHED" && { label: "View on website", icon: "ext", href: `${ROOT}products/${p.slug}`, target: "_blank" },
              can("products:write") && p.status !== "PUBLISHED" && { label: "Publish", icon: "ok", on: () => setStatus(p, "PUBLISHED") },
              can("products:write") && p.status === "PUBLISHED" && { label: "Unpublish (draft)", icon: "eyeOff", on: () => setStatus(p, "DRAFT") },
              can("products:write") && p.status !== "ARCHIVED" && { label: "Archive", icon: "trash", danger: true, on: () => setStatus(p, "ARCHIVED") },
            ]} /></div></td>
        </tr>)}</tbody></table></div>}</div>
  </>;
}

/* ---------- add / edit product ---------- */
const TABS = [["basic", "Basic Details", "file"], ["variants", "Variants & Pricing", "tag"], ["inventory", "Inventory & Shipping", "truck"], ["specs", "Specifications", "list"], ["preview", "Preview", "eye"]];
const BLANK = { name: "", slug: "", categoryId: "", short: "", description: "", rangeText: "", material: "", shape: "", logoPrint: false, mixedColours: false, priceMode: "FLAT", priceIsSample: true,
  flatPrice: "", qtySteps: [], minQty: 1, maxQty: "", qtyIncrement: 1, pricesIncludeGst: null, gstRatePct: "", hsnCode: "", sortOrder: 0, sku: "", colourText: "", specs: [], features: [], usage: "",
  available: true, featured: false, bestSeller: false, seoTitle: "", seoDescription: "", socialTitle: "", socialDescription: "", weightGrams: "", cartonQty: "", shippingNote: "", sizes: [], colours: [], tiers: [], variants: [], images: [], status: "DRAFT" };
const fromApi = p => ({ ...BLANK, ...p, categoryId: String(p.categoryId), flatPrice: p.flatPrice ?? "", maxQty: p.maxQty ?? "", gstRatePct: p.gstRatePct ?? "", weightGrams: p.weightGrams ?? "", cartonQty: p.cartonQty ?? "",
  variants: (p.variants || []).map(v => ({ ...v, price: v.price ?? "", minQty: v.minQty ?? "", maxQty: v.maxQty ?? "" })) });
const keyOf = (s, c) => `${s}|${c}`;

export function ProductEditor({ id }) {
  const { call, notify, confirm, can } = useAdmin();
  const [d, , loadErr] = useLoad(id ? `products/${id}` : null);
  const [cats] = useLoad("categories"), [cols] = useLoad("colours");
  const [f, setF] = useState(id ? null : BLANK), [saved, setSaved] = useState(id ? null : JSON.stringify(BLANK));
  const [tab, setTab] = useState("basic"), [errs, setErrs] = useState({}), [busy, setBusy] = useState(""), [pending, setPending] = useState([]);
  const gridRef = useRef(null);
  useEffect(() => { /* a new tab starts at its top, just under the sticky tab bar */
    const g = gridRef.current, bar = g?.previousElementSibling; if (!g || !bar) return;
    const gap = g.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
    if (gap < 0) scrollBy({ top: gap - 12 });
  }, [tab]);
  useEffect(() => { if (d) { const v = fromApi(d.product); setF(v); setSaved(JSON.stringify(v)); } }, [d]);
  const dirty = f && (JSON.stringify(f) !== saved || pending.length > 0);
  useEffect(() => { const b = e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }; addEventListener("beforeunload", b); return () => removeEventListener("beforeunload", b); }, [dirty]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const inp = k => ({ value: f?.[k] ?? "", onChange: e => set(k, e.target.value) });
  const colours = cols?.colours || [];

  /* variants follow sizes × colours; existing rows keep their id, SKU, stock and settings */
  const variantRows = useMemo(() => {
    if (!f) return [];
    const cs = f.mixedColours ? ["mixed"] : f.colours;
    return f.sizes.flatMap(s => cs.map(c => f.variants.find(v => v.size === s.label && v.colour === c) || { size: s.label, colour: c, sku: "", price: "", minQty: "", maxQty: "", active: true, imageUrl: "", trackStock: false, stock: 0, reserved: 0, available: 0, lowStockAt: 100, initialStock: "", isNew: true }));
  }, [f]);
  const setVar = (row, k, v) => setF(x => { const has = x.variants.some(y => y.size === row.size && y.colour === row.colour); return { ...x, variants: has ? x.variants.map(y => y.size === row.size && y.colour === row.colour ? { ...y, [k]: v } : y) : [...x.variants, { ...row, [k]: v }] }; });

  const validate = publish => {
    const e = {};
    if (!f.name.trim() || f.name.trim().length < 2) e.name = "Please enter a product name.";
    if (!f.categoryId) e.categoryId = "Please choose a category.";
    if (f.slug && !/^[a-z0-9-]{2,80}$/.test(f.slug)) e.slug = "Lowercase letters, digits and dashes only.";
    if (f.sku && !/^[A-Za-z0-9-]{0,40}$/.test(f.sku)) e.sku = "Letters, digits and dashes only.";
    if (!f.sizes.length) e.sizes = "Add at least one size or capacity.";
    if (!f.mixedColours && !f.colours.length) e.colours = "Pick at least one colour or finish.";
    if (f.priceMode === "FLAT" && f.flatPrice === "" && variantRows.some(v => v.active && v.price === "")) e.flatPrice = "Enter a price per piece, or a price on every variant.";
    if (f.priceMode === "TIERED" && !f.tiers.length) e.tiers = "Add at least one wholesale price.";
    if (f.maxQty !== "" && +f.maxQty < +f.minQty) e.maxQty = "Must be at least the minimum.";
    if (f.hsnCode && !/^[0-9]{4,8}$/.test(f.hsnCode)) e.hsnCode = "HSN code: 4–8 digits.";
    if (f.seoTitle.length > 70) e.seoTitle = "Up to 70 characters.";
    if (f.seoDescription.length > 170) e.seoDescription = "Up to 170 characters.";
    if (f.socialTitle.length > 100) e.socialTitle = "Up to 100 characters.";
    if (f.socialDescription.length > 200) e.socialDescription = "Up to 200 characters.";
    if (publish && !f.images.length && !pending.length) e.images = "Add at least one photo before publishing.";
    setErrs(e);
    const first = Object.keys(e)[0];
    if (first) { const t = { name: "basic", categoryId: "basic", slug: "basic", sku: "basic", images: "basic", seoTitle: "basic", seoDescription: "basic", socialTitle: "basic", socialDescription: "basic", sizes: "variants", colours: "variants", flatPrice: "variants", tiers: "variants", maxQty: "variants", hsnCode: "variants" }[first]; if (t) setTab(t); notify("Please check the highlighted fields.", "err"); }
    return !first;
  };
  const payload = publish => ({
    name: f.name, slug: f.slug, categoryId: +f.categoryId, short: f.short, description: f.description, rangeText: f.rangeText, material: f.material, shape: f.shape, logoPrint: f.logoPrint, mixedColours: f.mixedColours,
    priceMode: f.priceMode, priceIsSample: f.priceIsSample, flatPrice: f.flatPrice, qtySteps: f.qtySteps, minQty: f.minQty || 1, maxQty: f.maxQty, qtyIncrement: f.qtyIncrement || 1,
    pricesIncludeGst: f.pricesIncludeGst, gstRatePct: f.gstRatePct, hsnCode: f.hsnCode, sortOrder: f.sortOrder, sku: f.sku, colourText: f.colourText, specs: f.specs.filter(s => s[0] || s[1]), features: f.features.filter(Boolean),
    usage: f.usage, available: f.available, featured: f.featured, bestSeller: f.bestSeller, seoTitle: f.seoTitle, seoDescription: f.seoDescription, socialTitle: f.socialTitle, socialDescription: f.socialDescription, weightGrams: f.weightGrams, cartonQty: f.cartonQty, shippingNote: f.shippingNote,
    sizes: f.sizes, colours: f.mixedColours ? (f.colours.length ? f.colours : [colours[0]?.key].filter(Boolean)) : f.colours, tiers: f.priceMode === "TIERED" ? f.tiers : [],
    variants: variantRows.map(v => ({ ...(v.id ? { id: v.id } : {}), size: v.size, colour: v.colour, sku: v.sku || "", price: v.price, minQty: v.minQty, maxQty: v.maxQty, active: v.active !== false, imageUrl: v.imageUrl || "",
      ...(v.isNew ? { trackStock: !!v.trackStock || +v.initialStock > 0, initialStock: +v.initialStock || 0, lowStockAt: +v.lowStockAt || 0 } : {}) })),
    publish: publish && !!id,
  });
  const save = async publish => {
    if (!validate(publish)) return;
    setBusy(publish ? "pub" : "draft");
    try {
      const r = await call(id ? `products/${id}` : "products", { method: id ? "PUT" : "POST", body: payload(publish) });
      let p = r.product, warn = r.warning;
      if (pending.length) {
        const form = new FormData(); pending.forEach(x => { form.append("photos", x.file); form.append("alt", x.alt); });
        const up = await call(`products/${p.id}/images`, { method: "POST", form }); p = { ...p, images: up.images }; setPending([]);
      }
      if (publish && !id) { try { await call(`products/${p.id}/status`, { method: "POST", body: { status: "PUBLISHED" } }); p.status = "PUBLISHED"; } catch (x) { warn = x.message; } }
      const v = fromApi(p); setF(v); setSaved(JSON.stringify(v));
      if (warn) notify(`Saved as draft. ${warn}`, "err"); else notify(publish ? `${p.name} is live on the website.` : `${p.name} saved${p.status === "PUBLISHED" ? " — the website shows the changes now" : " as a draft"}.`);
      if (!id) go(`/inventory/products/${p.id}`, true);
    } catch (x) {
      if (x.data?.field) setErrs({ [x.data.field]: x.message });
      notify(x.message, "err");
    } finally { setBusy(""); }
  };
  const cancel = async () => { if (dirty && !(await confirm({ title: "Discard your changes?", body: <p>Unsaved changes on this product will be lost.</p>, ok: "Discard", danger: true }))) return; setPending([]); setSaved(JSON.stringify(f)); history.length > 1 ? history.back() : go("/inventory/products"); };

  const back = <div className="ad-back"><button type="button" onClick={cancel}><Ico n="chevL" s={18} />Back</button></div>;
  if (loadErr) return <div className="ad-page">{back}<ErrorBox e={loadErr} /></div>;
  if (!f || !cats) return <div className="ad-page"><Skel rows={10} h={26} /></div>;
  const cat = cats.categories.find(c => String(c.id) === String(f.categoryId));
  const tabErr = { basic: ["name", "categoryId", "slug", "sku", "images", "seoTitle", "seoDescription"], variants: ["sizes", "colours", "flatPrice", "tiers", "maxQty", "hsnCode"] };
  const p = { f, set, inp, errs, colours, variantRows, setVar, cat, pending, setPending, id, reloadImages: imgs => { setF(x => ({ ...x, images: imgs })); setSaved(s => { const o = JSON.parse(s); o.images = imgs; return JSON.stringify(o); }); } };

  return <div className="ad-page">
    {back}
    <PageHead title={id ? <>Edit <em>{f.name || "Product"}</em></> : "Add *Product*"}
      sub={id ? <>{<Pill c={STATUS[f.status][1]} dot>{STATUS[f.status][0]}</Pill>} {f.status === "PUBLISHED" && <a href={`${ROOT}products/${f.slug}`} target="_blank" rel="noopener">View on website</a>}</> : "Fill in the details, then save as a draft or publish."} />
    <div className="ad-ptabs" role="tablist" aria-label="Product sections">{TABS.map(([k, l, i]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><Ico n={i} s={17} />{l}{tabErr[k]?.some(e => errs[e]) && <i aria-label="has errors" />}</button>)}</div>
    <div className="ad-pgrid" ref={gridRef}>
      <div className="ad-stack">
        {tab === "basic" && <Basic {...p} cats={cats.categories} />}
        {tab === "variants" && <Variants {...p} />}
        {tab === "inventory" && <InvShip {...p} />}
        {tab === "specs" && <Specs {...p} />}
        {tab === "preview" && <Preview {...p} big />}
      </div>
      {tab !== "preview" && <aside className="ad-only-d"><Preview {...p} /></aside>}
    </div>
    {can("products:write") && <div className="ad-savebar">
      <span className="grow">{dirty ? <span className="ad-dirty">You have unsaved changes</span> : <span className="ad-muted">All changes saved</span>}</span>
      <Btn kind="ghost" onClick={cancel}>Cancel</Btn>
      <Btn kind="ghost" icon="eye" onClick={() => setTab("preview")}>Preview</Btn>
      {f.status !== "PUBLISHED" ? <><Btn kind="ghost" icon="save" busy={busy === "draft"} disabled={!!busy} onClick={() => save(false)}>Save as Draft</Btn><Btn icon="ok" busy={busy === "pub"} disabled={!!busy} onClick={() => save(true)}>Save &amp; Publish</Btn></>
        : <Btn icon="save" busy={busy === "draft"} disabled={!!busy || !dirty} onClick={() => save(false)}>Save Changes</Btn>}
    </div>}
  </div>;
}

function Sec({ title, children, sub }) { return <section className="ad-card"><header className="ad-card-h"><div><h2>{title}</h2>{sub && <p className="ad-muted" style={{ fontSize: 13.5, marginTop: 4 }}>{sub}</p>}</div></header>{children}</section>; }

function Basic({ f, set, inp, errs, cats, cat, id, pending, setPending, reloadImages }) {
  return <>
    <Sec title="Basic information">
      <Field label="Product name" req error={errs.name}><input {...inp("name")} maxLength={120} placeholder="e.g. Round Cake Base" /></Field>
      <div className="ad-row">
        <Field label="Category" req error={errs.categoryId}><select {...inp("categoryId")}><option value="">Choose a category</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Product code (main)" error={errs.sku} hint="Used to make codes for new products. Products on the approved list get theirs automatically."><input {...inp("sku")} onChange={e => set("sku", e.target.value.toUpperCase())} maxLength={40} placeholder="e.g. RCB" /></Field>
      </div>
      <Field label="Short description" hint={`${f.short.length}/200 · shown on product cards`}><input {...inp("short")} maxLength={200} /></Field>
      <Field label="Full description" hint="Plain text. Blank lines start a new paragraph."><textarea rows={6} {...inp("description")} maxLength={5000} /></Field>
      <div className="ad-row"><Field label="Material"><input {...inp("material")} maxLength={80} placeholder="e.g. MDF board" /></Field><Field label="Colour / finish text" hint="Optional wording shown with the colours."><input {...inp("colourText")} maxLength={80} /></Field></div>
      <div className="ad-row"><Field label="Size range text" hint="e.g. 5″ – 14″"><input {...inp("rangeText")} maxLength={100} /></Field>
        <Field label="Shape" hint="Used by the logo-base designer."><select {...inp("shape")}><option value="">Not applicable</option><option value="round">Round</option><option value="square">Square</option></select></Field></div>
      {cat?.attributes?.length > 0 && <p className="ad-note"><Ico n="info" s={18} /><span>{cat.name} variants usually describe: {cat.attributes.join(", ")}.</span></p>}
    </Sec>
    <Photos f={f} id={id} pending={pending} setPending={setPending} reloadImages={reloadImages} err={errs.images} />
    <Sec title="Visibility">
      <label className="ad-check"><Toggle on={f.available} onChange={v => set("available", v)} label="Available to order" /> Available to order <small className="ad-muted">— off shows “Currently unavailable” on the website</small></label>
      <label className="ad-check"><Toggle on={f.featured} onChange={v => set("featured", v)} label="Featured" /> Featured product</label>
      <label className="ad-check"><Toggle on={f.bestSeller} onChange={v => set("bestSeller", v)} label="Best seller" /> Best seller badge</label>
      <Field label="Display order" hint="Lower numbers show first."><input type="number" {...inp("sortOrder")} style={{ maxWidth: 160 }} /></Field>
    </Sec>
    <Seo f={f} set={set} inp={inp} errs={errs} id={id} pending={pending} reloadImages={reloadImages} />
  </>;
}

/* how the product is found on Google. Everything is filled in by itself from the product's details; the owner may write their own. */
function Seo({ f, set, inp, errs, id, reloadImages }) {
  const { call, notify } = useAdmin();
  const bad = !!(errs.slug || errs.seoTitle || errs.seoDescription || errs.socialTitle || errs.socialDescription), [open, setOpen] = useState(() => location.hash === "#seo"), [s, setS] = useState(null), box = useRef(null);
  const minQty = f.priceMode === "TIERED" ? Math.min(...f.tiers.map(t => +t.qty).filter(Boolean)) : f.qtySteps.length ? Math.min(...f.qtySteps) : +f.minQty;
  const ask = useDebounced(JSON.stringify({ id: id ? +id : undefined, name: f.name, slug: f.slug, categoryId: +f.categoryId || undefined, short: f.short, description: f.description, rangeText: f.rangeText, material: f.material, logoPrint: f.logoPrint, mixedColours: f.mixedColours, minQty: Number.isFinite(minQty) ? minQty : undefined,
    seoTitle: f.seoTitle, seoDescription: f.seoDescription, sizes: f.sizes.map(x => ({ label: x.label })), colours: f.colours, images: f.images.map(i => ({ url: i.url, alt: i.alt || "", caption: i.caption || "", colourKey: i.colourKey || "", sizeLabel: i.sizeLabel || "" })) }), 500);
  const shown = open || bad;
  useEffect(() => { if (!shown) return; let on = true; call("seo/suggest", { method: "POST", body: JSON.parse(ask) }).then(r => on && setS(r), () => {}); return () => { on = false; }; }, [ask, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (location.hash === "#seo") box.current?.scrollIntoView({ block: "start" }); }, []);
  const title = f.seoTitle || s?.title || f.name, desc = f.seoDescription || s?.desc || "", slug = f.slug || s?.slug || "name";
  const alt = async (img, v) => { if (v === img.alt) return; try { const r = await call(`images/${img.id}`, { method: "PUT", body: { alt: v } }); reloadImages(f.images.map(x => x.id === img.id ? { ...x, alt: r.image.alt } : x)); notify("Photo description saved."); } catch (x) { notify(x.message, "err"); } };
  return <details className="ad-card ad-seo" id="seo" ref={box} open={shown} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><span><b>SEO Settings</b><small>Filled in automatically. Open to see or change how this product looks on Google.</small></span><Ico n="chev" s={20} /></summary>
    <div className="ad-gprev" aria-label="Search result preview"><small>{location.host} › products › {slug}</small><b>{title}</b><p>{desc || "The description appears here once the product has some details."}</p></div>
    <Field label="SEO title" error={errs.seoTitle} hint={f.seoTitle ? `${f.seoTitle.length}/70 · empty = automatic` : "Automatic. Write here to use your own."}><input {...inp("seoTitle")} maxLength={80} placeholder={s?.title || ""} /></Field>
    <Field label="Meta description" error={errs.seoDescription} hint={f.seoDescription ? `${f.seoDescription.length}/170 · empty = automatic` : "Automatic. Write here to use your own."}><textarea rows={3} {...inp("seoDescription")} maxLength={180} placeholder={s?.desc || ""} /></Field>
    <Field label="Social title" error={errs.socialTitle} hint={f.socialTitle ? `${f.socialTitle.length}/100 · empty = the SEO title` : "Shown when the link is shared on WhatsApp or Facebook. Empty = the SEO title."}><input {...inp("socialTitle")} maxLength={110} placeholder={title} /></Field>
    <Field label="Social description" error={errs.socialDescription} hint={f.socialDescription ? `${f.socialDescription.length}/200 · empty = the meta description` : "Empty = the meta description."}><textarea rows={2} {...inp("socialDescription")} maxLength={210} placeholder={desc} /></Field>
    {(f.seoTitle || f.seoDescription || f.socialTitle || f.socialDescription) && <p style={{ marginBottom: 14 }}><Btn kind="ghost" icon="reset" onClick={() => ["seoTitle", "seoDescription", "socialTitle", "socialDescription"].forEach(k => set(k, ""))}>Use the automatic texts</Btn></p>}
    <Field label="Web address" error={errs.slug} hint={id ? "If you change it, the old address keeps working and leads to the new one." : "Made from the name."}><input {...inp("slug")} onChange={e => set("slug", e.target.value.toLowerCase())} placeholder={s?.slug || ""} maxLength={80} /></Field>
    {f.images.length > 0 && <div className="ad-alts"><b>What each photo shows</b><small className="ad-muted">Read aloud to people who can’t see the photo, and used by image search. Empty = automatic.</small>
      {f.images.map((img, k) => <label key={img.id}><img src={imgUrl(img.url)} alt="" loading="lazy" /><input key={img.alt} aria-label={`Description of photo ${k + 1}`} defaultValue={img.alt} placeholder={s?.alts?.[k] || ""} maxLength={160} onBlur={e => alt(img, e.target.value.trim())} /></label>)}</div>}
    {s && <div className="ad-tips">{s.problems.length ? s.problems.map(p => <p key={p}><Ico n="info" s={17} /><span>{p}</span></p>) : <p className="ok"><Ico n="ok" s={17} /><span>Nothing is missing.</span></p>}</div>}
    {s?.phrases.length > 0 && <div className="ad-tips"><b>Phrases from this product’s details</b><small className="ad-muted">Use the ones that fit in the description, in normal sentences.</small><div className="ad-phr">{s.phrases.map(p => <Pill key={p.text} c={p.used ? "green" : "grey"}>{p.text}{p.used ? " · used" : ""}</Pill>)}</div></div>}
  </details>;
}

/* photos: drag-and-drop upload, primary photo, reorder (drag or arrows), alt text, remove */
function Photos({ f, id, pending, setPending, reloadImages, err }) {
  const { call, notify, confirm } = useAdmin();
  const [over, setOver] = useState(false), [busy, setBusy] = useState(false), [drag, setDrag] = useState(null), [dropAt, setDropAt] = useState(null);
  const inputRef = useRef(null);
  const take = async files => {
    const ok = [...files].filter(x => /^image\/(jpeg|png|webp)$/.test(x.type) && x.size <= 8 * 1024 * 1024), bad = files.length - ok.length;
    if (bad) notify(`${bad} file${bad > 1 ? "s were" : " was"} skipped: use JPG, PNG or WebP up to 8 MB.`, "err");
    if (!ok.length) return;
    if (!id) { setPending(p => [...p, ...ok.map(file => ({ file, url: URL.createObjectURL(file), alt: "" }))]); return; }
    setBusy(true);
    try { const form = new FormData(); ok.forEach(x => { form.append("photos", x); form.append("alt", ""); }); const r = await call(`products/${id}/images`, { method: "POST", form }); reloadImages(r.images); notify(`${ok.length} photo${ok.length > 1 ? "s" : ""} uploaded and optimised.`); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const upd = async (img, body) => { try { await call(`images/${img.id}`, { method: "PUT", body }); const r = await call(`products/${id}`); reloadImages(r.product.images); } catch (x) { notify(x.message, "err"); } };
  const del = async img => { if (!(await confirm({ title: "Remove this photo?", ok: "Remove", danger: true }))) return; try { await call(`images/${img.id}`, { method: "DELETE" }); reloadImages(f.images.filter(i => i.id !== img.id)); } catch (x) { notify(x.message, "err"); } };
  const move = async (from, to) => {
    if (to < 0 || to >= f.images.length || from === to) return;
    const list = [...f.images]; const [m] = list.splice(from, 1); list.splice(to, 0, m); reloadImages(list);
    try { await call(`products/${id}/images/order`, { method: "POST", body: { ids: list.map(i => i.id) } }); } catch (x) { notify(x.message, "err"); }
  };
  const primary = f.images.find(i => i.colourKey) || f.images[0];
  return <Sec title="Photos" sub="Genuine product photos only. JPG, PNG or WebP up to 8 MB — they are resized and converted to WebP for the website.">
    {err && <p className="ad-fe" role="alert" style={{ marginBottom: 10 }}>{err}</p>}
    <div className={`ad-drop${over ? " on" : ""}`} role="button" tabIndex={0} onClick={() => inputRef.current.click()} onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), inputRef.current.click())}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      <span>{busy ? <span className="ad-spin" /> : <Ico n="cloud" s={26} />}</span><b>Drag photos here or tap to choose</b><small>Up to 10 at a time · the first photo becomes the primary one</small>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => { take(e.target.files); e.target.value = ""; }} />
    </div>
    {(f.images.length > 0 || pending.length > 0) && <div className="ad-photos">
      {f.images.map((img, k) => <div key={img.id} className={`ad-photo${drag === k ? " drag" : ""}${dropAt === k && drag !== k ? " over" : ""}`} draggable onDragStart={() => setDrag(k)} onDragEnd={() => { setDrag(null); setDropAt(null); }}
        onDragOver={e => { e.preventDefault(); setDropAt(k); }} onDrop={e => { e.preventDefault(); if (drag != null) move(drag, k); setDrag(null); setDropAt(null); }}>
        <div className="im"><img src={imgUrl(img.url)} alt={img.alt || ""} loading="lazy" /></div>
        {img === primary && <span className="pr"><Pill c="gold">Primary</Pill></span>}
        <input key={img.alt} aria-label="Alt text" placeholder="Alt text (automatic)" defaultValue={img.alt} maxLength={160} onBlur={e => e.target.value !== img.alt && upd(img, { alt: e.target.value })} />
        {f.sizes.length > 1 && <select aria-label="Show this photo for" value={img.sizeLabel || ""} onChange={e => upd(img, { sizeLabel: e.target.value })}><option value="">All sizes</option>{f.sizes.map(z => <option key={z.label} value={z.label}>{z.label} only</option>)}</select>}
        <div className="ctl">
          <button type="button" className="ad-ibtn" aria-label="Move earlier" disabled={k === 0} onClick={() => move(k, k - 1)}><Ico n="chevL" s={17} /></button>
          <button type="button" className="ad-ibtn" aria-label="Make primary photo" title="Make primary" disabled={img === primary} onClick={() => upd(img, { primary: true })}><Ico n="star" s={17} /></button>
          <button type="button" className="ad-ibtn" aria-label="Remove photo" onClick={() => del(img)}><Ico n="trash" s={17} /></button>
          <button type="button" className="ad-ibtn" aria-label="Move later" disabled={k === f.images.length - 1} onClick={() => move(k, k + 1)}><Ico n="chevR" s={17} /></button>
        </div>
      </div>)}
      {pending.map((x, k) => <div key={x.url} className="ad-photo"><div className="im"><img src={x.url} alt="" /></div>{k === 0 && !f.images.length && <span className="pr"><Pill c="gold">Primary</Pill></span>}
        <input aria-label="Alt text" placeholder="Alt text" value={x.alt} onChange={e => setPending(p => p.map((y, j) => j === k ? { ...y, alt: e.target.value } : y))} />
        <div className="ctl"><small className="ad-muted" style={{ alignSelf: "center", paddingLeft: 6 }}>Uploads on save</small><button type="button" className="ad-ibtn" aria-label="Remove photo" onClick={() => setPending(p => p.filter((_, j) => j !== k))}><Ico n="trash" s={17} /></button></div></div>)}
    </div>}
  </Sec>;
}

function Variants({ f, set, inp, errs, colours, variantRows, setVar }) {
  const [size, setSize] = useState({ label: "", sub: "" });
  const addSize = () => { const l = size.label.trim(); if (!l || f.sizes.some(s => s.label === l)) return; set("sizes", [...f.sizes, { label: l, sub: size.sub.trim() }]); setSize({ label: "", sub: "" }); };
  const moveSize = (k, d) => { const s = [...f.sizes]; const [m] = s.splice(k, 1); s.splice(k + d, 0, m); set("sizes", s); };
  const qtys = [...new Set(f.tiers.map(t => t.qty))].sort((a, b) => a - b);
  const [newQty, setNewQty] = useState(""), [extraQ, setExtraQ] = useState([]);
  const tierVal = (s, q) => f.tiers.find(t => t.size === s && t.qty === q)?.price ?? "";
  const setTier = (s, q, v) => { const old = f.tiers.find(t => t.size === s && t.qty === q); set("tiers", [...f.tiers.filter(t => t !== old), ...(v === "" ? [] : [{ ...old, size: s, qty: q, price: v }])]); };
  /* freight add-on per piece for one delivery zone (only where the size and quantity has a price) */
  const [zone, setZone] = useState("ncr");
  const frVal = (s, q) => f.tiers.find(t => t.size === s && t.qty === q)?.[zone] ?? "";
  const setFr = (s, q, v) => set("tiers", f.tiers.map(t => t.size === s && t.qty === q ? { ...t, [zone]: v === "" ? null : v } : t));
  /* price per piece for logo / text printed orders (owner, 21 Dec 2026); blank = the normal price */
  const logoVal = (s, q) => f.tiers.find(t => t.size === s && t.qty === q)?.logo ?? "";
  const setLogo = (s, q, v) => set("tiers", f.tiers.map(t => t.size === s && t.qty === q ? { ...t, logo: v === "" ? null : v } : t));
  const allQ = [...new Set([...qtys, ...extraQ])].sort((a, b) => a - b);
  const addQty = () => { const q = parseInt(newQty, 10); if (!q || allQ.includes(q)) return; setExtraQ(x => [...x, q]); setNewQty(""); };
  const dropQty = q => { setExtraQ(x => x.filter(y => y !== q)); set("tiers", f.tiers.filter(t => t.qty !== q)); };
  return <>
    <Sec title="Sizes, capacities & colours">
      <Field label="Sizes / capacities" error={errs.sizes} hint="Order matters: the website lists them in this order.">
        <div className="ad-chips">{f.sizes.map((s, k) => <span key={s.label} className="ad-chip" aria-pressed="true">{s.label}{s.sub && <small className="ad-muted">{s.sub}</small>}
          {k > 0 && <button type="button" className="x" aria-label={`Move ${s.label} earlier`} onClick={() => moveSize(k, -1)}><Ico n="chevL" s={14} /></button>}
          <button type="button" className="x" aria-label={`Remove ${s.label}`} onClick={() => set("sizes", f.sizes.filter(x => x !== s))}><Ico n="x" s={14} /></button></span>)}</div>
      </Field>
      <div className="ad-row" style={{ "--c": 3, alignItems: "end" }}>
        <Field label="New size label"><input value={size.label} onChange={e => setSize({ ...size, label: e.target.value })} onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addSize())} placeholder={'e.g. 8" or 500 ml'} maxLength={30} /></Field>
        <Field label="Sub-label (optional)"><input value={size.sub} onChange={e => setSize({ ...size, sub: e.target.value })} placeholder="e.g. 20 cm" maxLength={40} /></Field>
        <Field label=" "><Btn kind="ghost" icon="plus" onClick={addSize}>Add size</Btn></Field>
      </div>
      <label className="ad-check"><Toggle on={f.mixedColours} onChange={v => set("mixedColours", v)} label="Sold as mixed colours" /> Sold as one mixed-colour pack (no colour choice)</label>
      {!f.mixedColours && <Field label="Colours / finishes" error={errs.colours}><div className="ad-chips" role="group">{colours.filter(c => c.key !== "mixed").map(c => <button type="button" key={c.key} className="ad-chip" aria-pressed={f.colours.includes(c.key)}
        onClick={() => set("colours", f.colours.includes(c.key) ? f.colours.filter(x => x !== c.key) : [...f.colours, c.key])}><i style={{ background: c.swatch }} />{c.name}</button>)}</div></Field>}
    </Sec>
    <Sec title="Pricing" sub="Prices stay marked SAMPLE on the website until real prices are confirmed.">
      <div className="ad-seg" style={{ "--n": 2 }} role="group" aria-label="Price type"><button type="button" aria-pressed={f.priceMode === "FLAT"} onClick={() => set("priceMode", "FLAT")}>Price per piece</button><button type="button" aria-pressed={f.priceMode === "TIERED"} onClick={() => set("priceMode", "TIERED")}>Wholesale tiers</button></div>
      <label className="ad-check"><Toggle on={f.priceIsSample} onChange={v => set("priceIsSample", v)} label="Prices are samples" /> Mark prices as SAMPLE on the website</label>
      {f.priceMode === "FLAT" ? <>
        <div className="ad-row" style={{ "--c": 3 }}>
          <Field label="Price per piece (₹)" error={errs.flatPrice} hint="Variants can override it."><div className="ad-in-pre"><span>₹</span><input type="number" min="0" step="0.01" inputMode="decimal" {...inp("flatPrice")} /></div></Field>
          <Field label="Minimum order (pcs)"><input type="number" min="1" inputMode="numeric" {...inp("minQty")} /></Field>
          <Field label="Maximum order (pcs)" error={errs.maxQty} hint="Blank = no limit."><input type="number" min="1" inputMode="numeric" {...inp("maxQty")} /></Field>
        </div>
        <div className="ad-row"><Field label="Order in multiples of" hint="e.g. 50 means 50, 100, 150…"><input type="number" min="1" inputMode="numeric" {...inp("qtyIncrement")} /></Field>
          <Field label="Fixed pack sizes (optional)" hint="Comma separated, e.g. 100, 500, 1000. Overrides min / multiples."><input value={f.qtySteps.join(", ")} onChange={e => set("qtySteps", e.target.value.split(/[,\s]+/).map(x => parseInt(x, 10)).filter(x => x > 0))} /></Field></div>
      </> : <>
        {errs.tiers && <p className="ad-fe" role="alert">{errs.tiers}</p>}
        <p className="ad-muted" style={{ fontSize: 13.5, marginBottom: 10 }}>Price per piece by size and order quantity. Leave a cell blank if that quantity isn’t sold for that size.</p>
        {!f.sizes.length ? <p className="ad-note"><Ico n="info" s={18} /><span>Add sizes first.</span></p> : <div className="ad-tblw"><table className="ad-tbl ad-vtbl">
          <thead><tr><th>Size</th>{allQ.map(q => <th key={q} className="num">{num(q)} pcs <button type="button" className="ad-ibtn sm" aria-label={`Remove ${q} pcs column`} onClick={() => dropQty(q)}><Ico n="x" s={13} /></button></th>)}</tr></thead>
          <tbody>{f.sizes.map(s => <tr key={s.label}><td><b>{s.label}</b></td>{allQ.map(q => <td key={q}><input type="number" min="0" step="0.01" inputMode="decimal" aria-label={`${s.label} at ${q} pcs, ₹ per piece`} value={tierVal(s.label, q)} onChange={e => setTier(s.label, q, e.target.value)} /></td>)}</tr>)}</tbody>
        </table></div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10, maxWidth: 360 }}><input type="number" min="1" inputMode="numeric" placeholder="Add quantity, e.g. 1000" aria-label="New quantity column" value={newQty} onChange={e => setNewQty(e.target.value)} onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addQty())} /><Btn kind="ghost" icon="plus" onClick={addQty}>Add</Btn></div>
        {!!f.sizes.length && <>
          <h4 style={{ margin: "22px 0 6px", fontSize: 15 }}>Freight add-on by delivery zone</h4>
          <p className="ad-muted" style={{ fontSize: 13.5, marginBottom: 10 }}>₹ per piece, added at checkout when Shipping &amp; Freight is set to “Freight by zone”. Leave a cell blank if it isn’t known: orders with it then get the freight quoted by you.</p>
          <div className="ad-seg" style={{ "--n": 3, marginBottom: 10 }} role="group" aria-label="Delivery zone">{FR_ZONES.map(([k, l]) => <button key={k} type="button" aria-pressed={zone === k} onClick={() => setZone(k)}>{l}</button>)}</div>
          <div className="ad-tblw"><table className="ad-tbl ad-vtbl">
            <thead><tr><th>Size</th>{allQ.map(q => <th key={q} className="num">{num(q)} pcs</th>)}</tr></thead>
            <tbody>{f.sizes.map(s => <tr key={s.label}><td><b>{s.label}</b></td>{allQ.map(q => { const priced = tierVal(s.label, q) !== ""; return <td key={q}><input type="number" min="0" step="0.01" inputMode="decimal" disabled={!priced}
              aria-label={`Freight for ${s.label} at ${q} pcs, ${FR_ZONES.find(z => z[0] === zone)[1]}, ₹ per piece`} placeholder={priced ? "" : "—"} value={priced ? frVal(s.label, q) : ""} onChange={e => setFr(s.label, q, e.target.value)} /></td>; })}</tr>)}</tbody>
          </table></div>
          {f.logoPrint && <>
            <h4 style={{ margin: "22px 0 6px", fontSize: 15 }}>Price for logo / text printed orders</h4>
            <p className="ad-muted" style={{ fontSize: 13.5, marginBottom: 10 }}>Logo and text orders are sold in 1,000 pieces only. Leave a cell blank to charge the price of the size’s largest quantity above + ₹1 per piece, or type your own ₹ per piece. Freight is the largest quantity’s.</p>
            <div className="ad-tblw"><table className="ad-tbl ad-vtbl">
              <thead><tr><th>Size</th><th className="num">1,000 pcs</th></tr></thead>
              <tbody>{f.sizes.map(s => { const q = allQ.filter(x => tierVal(s.label, x) !== "").pop(), priced = q != null; return <tr key={s.label}><td><b>{s.label}</b></td><td><input type="number" min="0" step="0.01" inputMode="decimal" disabled={!priced}
                aria-label={`Logo-print price for ${s.label}, 1,000 pcs, ₹ per piece`} placeholder={priced ? String(Math.round(+tierVal(s.label, q) * 100 + 100) / 100) : "—"} value={priced ? logoVal(s.label, q) : ""} onChange={e => setLogo(s.label, q, e.target.value)} /></td></tr>; })}</tbody>
            </table></div>
          </>}
        </>}
      </>}
    </Sec>
    <Sec title="Tax" sub="Enter GST and HSN only as confirmed by your accountant. Leave them blank if unsure — nothing is assumed.">
      <div className="ad-row" style={{ "--c": 3 }}>
        <Field label="Prices include GST?"><select value={f.pricesIncludeGst == null ? "" : f.pricesIncludeGst ? "yes" : "no"} onChange={e => set("pricesIncludeGst", e.target.value === "" ? null : e.target.value === "yes")}><option value="">Not set</option><option value="yes">Yes, included</option><option value="no">No, added at checkout</option></select></Field>
        <Field label="GST rate (%)"><input type="number" min="0" max="28" step="0.01" {...inp("gstRatePct")} /></Field>
        <Field label="HSN code" error={errs.hsnCode}><input inputMode="numeric" {...inp("hsnCode")} maxLength={8} /></Field>
      </div>
    </Sec>
    <Sec title="Variants" sub="One row per size and colour. Each variant gets its own product code; price, minimum and maximum are optional overrides.">
      {!variantRows.length ? <p className="ad-muted">Add sizes and colours to create variants.</p> : <div className="ad-tblw"><table className="ad-tbl ad-vtbl">
        <thead><tr><th>On</th><th>Variant</th><th>Product code</th>{f.priceMode === "FLAT" && <th>Price ₹</th>}<th>Min</th><th>Max</th><th>Photo</th></tr></thead>
        <tbody>{variantRows.map(v => <tr key={keyOf(v.size, v.colour)} style={{ opacity: v.active === false ? .55 : 1 }}>
          <td><Toggle small on={v.active !== false} label={`${v.size} ${cname(v.colour)} on sale`} onChange={x => setVar(v, "active", x)} /></td>
          <td className="nw"><b>{v.size}</b> · {cname(v.colour)}{v.isNew && <small>new</small>}</td>
          <td><input className="w-s" value={v.sku || ""} placeholder="Auto" onChange={e => setVar(v, "sku", e.target.value.toUpperCase())} aria-label="Product code" /></td>
          {f.priceMode === "FLAT" && <td><input className="w-xs" type="number" min="0" step="0.01" value={v.price} placeholder={f.flatPrice || "—"} onChange={e => setVar(v, "price", e.target.value)} aria-label="Price override" /></td>}
          <td><input className="w-xs" type="number" min="1" value={v.minQty} placeholder={String(f.minQty || 1)} onChange={e => setVar(v, "minQty", e.target.value)} aria-label="Minimum override" /></td>
          <td><input className="w-xs" type="number" min="1" value={v.maxQty} placeholder={f.maxQty || "—"} onChange={e => setVar(v, "maxQty", e.target.value)} aria-label="Maximum override" /></td>
          <td><select value={v.imageUrl || ""} onChange={e => setVar(v, "imageUrl", e.target.value)} aria-label="Variant photo" style={{ minWidth: 110 }}><option value="">Default</option>{f.images.map((im, k) => <option key={im.id} value={im.url}>Photo {k + 1}</option>)}</select></td>
        </tr>)}</tbody></table></div>}
    </Sec>
  </>;
}

function InvShip({ f, inp, variantRows, setVar, set }) {
  return <>
    <Sec title="Stock" sub="Opening stock can be set for new variants here. Stock of existing variants changes only through Add Stock in Inventory, so every change is recorded.">
      <label className="ad-check"><Toggle on={f.available} onChange={v => set("available", v)} label="Available to order" /> Available to order on the website</label>
      {!variantRows.length ? <p className="ad-muted">Add sizes and colours first.</p> : <div className="ad-tblw"><table className="ad-tbl ad-vtbl">
        <thead><tr><th>Variant</th><th>Track</th><th className="num">Stock</th><th className="num">Reserved</th><th>Low at</th></tr></thead>
        <tbody>{variantRows.map(v => <tr key={keyOf(v.size, v.colour)}><td className="nw"><b>{v.size}</b> · {cname(v.colour)}<small>{v.sku || "Code on save"}</small></td>
          {v.isNew ? <><td><Toggle small on={!!v.trackStock || +v.initialStock > 0} label="Track stock" onChange={x => setVar(v, "trackStock", x)} /></td>
            <td><input className="w-xs" type="number" min="0" inputMode="numeric" placeholder="Opening" value={v.initialStock ?? ""} onChange={e => setVar(v, "initialStock", e.target.value)} aria-label="Opening stock" /></td><td className="num">—</td>
            <td><input className="w-xs" type="number" min="0" value={v.lowStockAt ?? 100} onChange={e => setVar(v, "lowStockAt", e.target.value)} aria-label="Low stock limit" /></td></>
            : <><td>{v.trackStock ? <Pill c="green">Yes</Pill> : <Pill c="grey">No</Pill>}</td><td className="num ad-qty">{v.trackStock ? num(v.stock) : "—"}</td><td className="num">{v.trackStock ? num(v.reserved) : "—"}</td><td className="num">{v.trackStock ? num(v.lowStockAt) : "—"}</td></>}
        </tr>)}</tbody></table></div>}
      {f.id && <p style={{ marginTop: 12 }}><L to={`/inventory?q=${encodeURIComponent(f.name)}`}>Open in Inventory to add or remove stock →</L></p>}
    </Sec>
    <Sec title="Shipping">
      <div className="ad-row"><Field label="Weight per piece (grams)"><input type="number" min="1" inputMode="numeric" {...inp("weightGrams")} /></Field><Field label="Pieces per carton"><input type="number" min="1" inputMode="numeric" {...inp("cartonQty")} /></Field></div>
      <Field label="Shipping note" hint="Shown on the product page, e.g. packing details."><textarea rows={2} {...inp("shippingNote")} maxLength={300} /></Field>
    </Sec>
  </>;
}

function Specs({ f, set, inp }) {
  const specs = f.specs.length ? f.specs : [["", ""]];
  const feats = f.features.length ? f.features : [""];
  return <>
    <Sec title="Specifications" sub="Only facts you can confirm — e.g. thickness, material, food-grade status.">
      <div className="ad-specs">{specs.map((s, k) => <div key={k}>
        <input aria-label="Specification name" placeholder="e.g. Thickness" value={s[0]} onChange={e => set("specs", specs.map((x, j) => j === k ? [e.target.value, x[1]] : x))} maxLength={60} />
        <input aria-label="Specification value" placeholder="e.g. 3 mm" value={s[1]} onChange={e => set("specs", specs.map((x, j) => j === k ? [x[0], e.target.value] : x))} maxLength={200} />
        <button type="button" className="ad-ibtn" aria-label="Remove specification" onClick={() => set("specs", specs.filter((_, j) => j !== k))}><Ico n="trash" s={17} /></button></div>)}</div>
      <Btn kind="ghost sm" icon="plus" onClick={() => set("specs", [...specs, ["", ""]])} style={{ marginTop: 10 }}>Add specification</Btn>
    </Sec>
    <Sec title="Key features">
      <div className="ad-specs">{feats.map((x, k) => <div key={k} style={{ gridTemplateColumns: "1fr 44px" }}>
        <input aria-label={`Feature ${k + 1}`} value={x} onChange={e => set("features", feats.map((y, j) => j === k ? e.target.value : y))} maxLength={200} />
        <button type="button" className="ad-ibtn" aria-label="Remove feature" onClick={() => set("features", feats.filter((_, j) => j !== k))}><Ico n="trash" s={17} /></button></div>)}</div>
      <Btn kind="ghost sm" icon="plus" onClick={() => set("features", [...feats, ""])} style={{ marginTop: 10 }}>Add feature</Btn>
    </Sec>
    <Sec title="Usage & care"><Field label="How to use / storage"><textarea rows={4} {...inp("usage")} maxLength={1000} /></Field></Sec>
  </>;
}

/* storefront-style preview built from the form */
function Preview({ f, cat, colours, pending, big }) {
  const img = (f.images.find(i => i.colourKey) || f.images[0])?.url || pending[0]?.url;
  const prices = f.priceMode === "TIERED" ? f.tiers.map(t => +t.price).filter(x => x > 0) : [+f.flatPrice, ...f.variants.map(v => +v.price)].filter(x => x > 0);
  const from = prices.length ? Math.min(...prices) : null;
  const sw = k => colours.find(c => c.key === k)?.swatch;
  return <div className={big ? "ad-grid2" : ""}>
    <div className="ad-preview">
      <div className="ad-preview-im">{img ? <img src={imgUrl(img)} alt="" /> : <span className="ad-muted"><Ico n="image" s={40} /></span>}</div>
      <div className="ad-preview-b">
        <small>{cat?.label || cat?.name || "Category"}</small>
        <h3>{f.name || "Product name"}</h3>
        {f.short && <p>{f.short}</p>}
        <span className="pr">{from != null ? <>From {rs(from)} <small style={{ fontSize: 12 }}>/ piece</small></> : <span className="ad-muted" style={{ fontSize: 15 }}>Price not set</span>}{f.priceIsSample && from != null && <> <Pill c="gold">SAMPLE</Pill></>}</span>
        {f.sizes.length > 0 && <div className="ad-chips">{f.sizes.slice(0, 8).map(s => <span key={s.label} className="ad-chip" style={{ minHeight: 32 }}>{s.label}</span>)}</div>}
        {!f.mixedColours && f.colours.length > 0 && <div className="ad-chips">{f.colours.map(c => <span key={c} className="ad-chip" style={{ minHeight: 32 }}><i style={{ background: sw(c) }} />{cname(c)}</span>)}</div>}
        {!f.available && <p className="ad-note warn" style={{ margin: 0 }}><Ico n="ban" s={18} /><span>Currently unavailable — customers can’t add it to the cart.</span></p>}
        <span className="ad-btn" aria-hidden="true" style={{ pointerEvents: "none", opacity: f.available ? 1 : .45 }}>Add to cart</span>
      </div>
    </div>
    {big && <section className="ad-card"><header className="ad-card-h"><h2>Product <em>details</em></h2></header>
      {f.description ? f.description.split(/\n\s*\n/).map((t, k) => <p key={k} style={{ marginTop: 0 }}>{t}</p>) : <p className="ad-muted">No description yet.</p>}
      {f.specs.filter(s => s[0] && s[1]).length > 0 && <dl className="ad-dl" style={{ marginTop: 12 }}>{f.specs.filter(s => s[0] && s[1]).map((s, k) => <div key={k} style={{ display: "contents" }}><dt>{s[0]}</dt><dd>{s[1]}</dd></div>)}</dl>}
      {f.features.filter(Boolean).length > 0 && <ul>{f.features.filter(Boolean).map((x, k) => <li key={k}>{x}</li>)}</ul>}
      {f.shippingNote && <p className="ad-muted">{f.shippingNote}</p>}
      <h3 style={{ font: "400 17px var(--serif)", color: "var(--sb)", margin: "16px 0 8px" }}>Before publishing</h3>
      <ul className="ad-lowlist">{[["Name and category", f.name && f.categoryId], ["At least one photo", f.images.length || pending.length], ["Sizes and colours", f.sizes.length && (f.mixedColours || f.colours.length)], ["Prices", from != null]].map(([l, ok]) =>
        <li key={l}><Ico n={ok ? "ok" : "warn"} s={18} style={{ color: ok ? "var(--green)" : "var(--amber)" }} /><div>{l}</div></li>)}</ul>
    </section>}
  </div>;
}

