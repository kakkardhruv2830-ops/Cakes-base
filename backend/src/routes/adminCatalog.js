// Admin: products, categories, colours, photos, variants and inventory (stock movements).
// Every change is saved in the database the shop reads from (GET /api/catalog), so the website
// shows it on the next page load without editing source code or rebuilding.
import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { bad, db, h, logActivity, notFound, parse, transact } from "../core.js";
import { requireAdmin } from "../auth.js";
import { productInclude, shownProducts, stepsFor } from "../catalog.js";
import { productCode } from "../productCode.js";
import { forgetPhoto, photosSoon } from "../photos.js";
import { photoAlt, seoDescription, seoTips, seoTitle } from "../seo.js";
import { id, memUpload, paise, removeUpload, saveImage, sendCsv, sendRows } from "./adminUtil.js";

export const catalog = Router();
const slugify = s => s.toLowerCase().replace(/[″"]/g, "in").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const money = p => p == null ? null : p / 100;

// ---------- categories & colours ----------
const catSchema = z.object({ name: z.string().trim().min(2, "Please enter a name.").max(60), label: z.string().trim().max(60).optional().default(""), sortOrder: z.coerce.number().int().optional().default(0),
  active: z.boolean().optional().default(true), attributes: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]) });
const catOut = c => ({ ...c, attributes: J(c.attributes, []) });
catalog.get("/categories", requireAdmin("products:read"), h(async (_req, res) => res.json({ categories: (await db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { _count: { select: { products: true } } } })).map(catOut) })));
catalog.post("/categories", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(catSchema, req.body);
  if (await db.category.findFirst({ where: { OR: [{ name: b.name }, { slug: slugify(b.name) }] } })) throw bad("A category with this name already exists.");
  const c = await db.category.create({ data: { ...b, attributes: JSON.stringify(b.attributes), label: b.label || b.name, slug: slugify(b.name) } });
  await logActivity(req, "category.create", "category", c.id, b.name); res.status(201).json({ category: catOut(c) });
}));
catalog.put("/categories/:id", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(catSchema, req.body);
  const dupe = await db.category.findFirst({ where: { name: b.name, NOT: { id: id(req) } } }); if (dupe) throw bad("A category with this name already exists.");
  const c = await db.category.update({ where: { id: id(req) }, data: { ...b, attributes: JSON.stringify(b.attributes), label: b.label || b.name } });
  await logActivity(req, "category.update", "category", c.id, b); res.json({ category: catOut(c) });
}));
catalog.delete("/categories/:id", requireAdmin("products:write"), h(async (req, res) => {
  if (await db.product.count({ where: { categoryId: id(req) } })) throw bad("Move or archive this category's products first.");
  await db.category.delete({ where: { id: id(req) } }); await logActivity(req, "category.delete", "category", id(req)); res.json({ ok: true });
}));
catalog.get("/colours", requireAdmin("products:read"), h(async (_req, res) => res.json({ colours: await db.colour.findMany({ orderBy: { key: "asc" } }) })));
catalog.post("/colours", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(z.object({ key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "Use 2–30 lowercase letters or digits."), name: z.string().trim().min(1).max(40), swatch: z.string().trim().min(3).max(200), note: z.string().max(60).optional().default("") }), req.body);
  if (/[;{}<>]|url\s*\(/i.test(b.swatch)) throw bad("Swatch must be a colour or gradient.");
  const c = await db.colour.upsert({ where: { key: b.key }, update: b, create: b }); await logActivity(req, "colour.save", "colour", b.key); res.json({ colour: c });
}));

// ---------- products ----------
const avail = v => v.stock - v.reserved;
const stockState = v => !v.trackStock ? "untracked" : avail(v) <= 0 ? "out" : avail(v) <= v.lowStockAt ? "low" : "in";
const variantOut = (v, p) => ({ id: v.id, size: v.sizeLabel, colour: v.colourKey, sku: v.sku, active: v.active, trackStock: v.trackStock, stock: v.stock, reserved: v.reserved, available: avail(v),
  lowStockAt: v.lowStockAt, state: stockState(v), price: money(v.pricePaise), effectivePrice: money(v.pricePaise ?? p?.flatPricePaise ?? null), minQty: v.minQty, maxQty: v.maxQty, imageUrl: v.imageUrl, attrs: J(v.attrs, {}) });
export const adminProduct = p => ({
  id: p.id, slug: p.slug, name: p.name, categoryId: p.categoryId, category: p.category?.name, short: p.short, description: p.description, rangeText: p.rangeText,
  material: p.material, shape: p.shape, logoPrint: p.logoPrint, mixedColours: p.mixedColours, status: p.status, priceMode: p.priceMode, priceIsSample: p.priceIsSample,
  flatPrice: money(p.flatPricePaise), qtySteps: J(p.qtySteps, []), minQty: p.minQty, maxQty: p.maxQty, qtyIncrement: p.qtyIncrement,
  pricesIncludeGst: p.pricesIncludeGst, gstRatePct: p.gstRatePct, hsnCode: p.hsnCode, sortOrder: p.sortOrder, updatedAt: p.updatedAt, createdAt: p.createdAt,
  sku: p.sku, colourText: p.colourText, specs: J(p.specs, []), features: J(p.features, []), usage: p.usage, available: p.available, featured: p.featured, bestSeller: p.bestSeller,
  seoTitle: p.seoTitle, seoDescription: p.seoDescription, socialTitle: p.socialTitle, socialDescription: p.socialDescription, weightGrams: p.weightGrams, cartonQty: p.cartonQty, shippingNote: p.shippingNote,
  sizes: p.sizes?.map(s => ({ label: s.label, sub: s.sub })), colours: p.colours?.map(c => c.colourKey),
  images: p.images?.map(i => ({ id: i.id, url: i.url, colourKey: i.colourKey, sizeLabel: i.sizeLabel, caption: i.caption, alt: i.alt, fill: i.fill, sortOrder: i.sortOrder })),
  tiers: p.tiers?.map(t => ({ size: t.sizeLabel, qty: t.qty, price: t.unitPricePaise / 100,
    logo: money(t.logoPricePaise), ncr: money(t.freightNcrPaise), north: money(t.freightNorthPaise), rest: money(t.freightRestPaise) })),
  variants: p.variants?.map(v => variantOut(v, p)),
});
catalog.get("/products", requireAdmin("products:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim(), st = String(req.query.status || "");
  const ps = await db.product.findMany({ where: { ...(st ? { status: st } : { status: { not: "ARCHIVED" } }), ...(req.query.category ? { categoryId: +req.query.category } : {}) },
    include: { category: true, images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, variants: { orderBy: { id: "asc" } }, tiers: { orderBy: { id: "asc" } }, sizes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, colours: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  /* one row per colour, like separate products; drum boards are sold as mixed packs, so they stay one row */
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = ps.flatMap(p => (p.mixedColours || !p.colours.length ? [""] : p.colours.map(c => c.colourKey)).map(colour => ({ p, colour, vs: colour ? p.variants.filter(v => v.colourKey === colour) : p.variants })))
    .filter(r => { const t = [r.p.name, r.p.slug, r.p.sku, r.colour, ...r.vs.map(v => v.sku)].join(" ").toLowerCase(); return words.every(w => t.includes(w)); });
  res.json({ products: rows.map(({ p, colour, vs }) => ({ key: `${p.id}-${colour}`, colour, coloursCount: p.mixedColours ? 1 : p.colours.length, id: p.id, slug: p.slug, name: p.name, category: p.category.name, status: p.status, available: p.available, featured: p.featured, bestSeller: p.bestSeller,
    priceMode: p.priceMode, priceIsSample: p.priceIsSample, flatPrice: money(p.flatPricePaise), image: (p.images.find(i => colour ? i.colourKey === colour : i.colourKey) || p.images.find(i => i.colourKey) || p.images[0])?.url || "", variantCount: vs.filter(v => v.active).length,
    sizes: new Set(vs.filter(v => v.active).map(v => v.sizeLabel)).size, updatedAt: p.updatedAt })) });
}));
catalog.get("/products/:id", requireAdmin("products:read"), h(async (req, res) => {
  const p = await db.product.findUnique({ where: { id: id(req) }, include: productInclude }); if (!p) throw notFound("Product not found");
  res.json({ product: adminProduct(p) });
}));
const money0 = z.coerce.number().min(0).max(1e7);
/* freight add-on per piece for one zone: blank = not given (freight is then quoted) */
const freight0 = z.preprocess(v => v === "" || v === undefined ? null : v, z.coerce.number().min(0).max(1e5).nullable()).default(null);
const optInt = z.union([z.coerce.number().int().min(1).max(1e6), z.literal(""), z.null()]).optional().transform(v => v === "" || v == null ? null : v);
const optMoney = z.union([z.literal(""), z.null(), money0]).optional().transform(v => v === "" || v == null ? null : v); // empty first: z.coerce turns "" and null into 0
const variantSchema = z.object({ id: z.number().int().optional(), size: z.string().trim().min(1).max(30), colour: z.string().trim().min(1).max(30),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{0,60}$/, "Product code: capital letters, digits and dashes.").optional().default(""),
  price: optMoney, minQty: optInt, maxQty: optInt, active: z.boolean().optional().default(true), imageUrl: z.string().max(300).optional().default(""),
  attrs: z.record(z.string().max(40), z.string().max(60)).optional().default({}), trackStock: z.boolean().optional(), initialStock: z.coerce.number().int().min(0).max(1e7).optional(), lowStockAt: z.coerce.number().int().min(0).max(1e7).optional() });
const productSchema = z.object({
  name: z.string().trim().min(2, "Please enter a product name.").max(120), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/, "Product slug: lowercase letters, digits and dashes.").optional().or(z.literal("")),
  categoryId: z.coerce.number({ message: "Please choose a category." }).int().min(1, "Please choose a category."), short: z.string().max(200).default(""), description: z.string().max(5000).default(""), rangeText: z.string().max(100).default(""),
  material: z.string().max(80).default(""), shape: z.enum(["", "round", "square"]).default(""), logoPrint: z.boolean().default(false), mixedColours: z.boolean().default(false),
  priceMode: z.enum(["FLAT", "TIERED"]), priceIsSample: z.boolean(), flatPrice: optMoney, qtySteps: z.array(z.coerce.number().int().min(1).max(100000)).max(12).default([]),
  minQty: z.coerce.number().int().min(1).max(100000).default(1), maxQty: optInt, qtyIncrement: z.coerce.number().int().min(1).max(100000).default(1),
  pricesIncludeGst: z.boolean().nullable().optional(), gstRatePct: z.union([z.literal(""), z.null(), z.coerce.number().min(0).max(28)]).optional().transform(v => v === "" || v == null ? null : v),
  hsnCode: z.string().trim().regex(/^([0-9]{4,8})?$/, "HSN code: 4–8 digits.").default(""), sortOrder: z.coerce.number().int().default(0),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{0,40}$/, "Product code: capital letters, digits and dashes.").default(""), colourText: z.string().trim().max(80).default(""),
  specs: z.array(z.tuple([z.string().trim().max(60), z.string().trim().max(200)])).max(30).default([]), features: z.array(z.string().trim().max(200)).max(20).default([]), usage: z.string().max(1000).default(""),
  available: z.boolean().default(true), featured: z.boolean().default(false), bestSeller: z.boolean().default(false),
  seoTitle: z.string().trim().max(70, "SEO title: up to 70 characters.").default(""), seoDescription: z.string().trim().max(170, "SEO description: up to 170 characters.").default(""),
  socialTitle: z.string().trim().max(100, "Social title: up to 100 characters.").default(""), socialDescription: z.string().trim().max(200, "Social description: up to 200 characters.").default(""),
  weightGrams: optInt, cartonQty: optInt, shippingNote: z.string().max(300).default(""),
  sizes: z.array(z.object({ label: z.string().trim().min(1).max(30), sub: z.string().trim().max(40).default("") })).min(1, "Add at least one size or capacity.").max(30),
  colours: z.array(z.string()).min(1, "Pick at least one colour or finish.").max(12),
  tiers: z.array(z.object({ size: z.string(), qty: z.coerce.number().int().min(1).max(100000), price: money0, logo: freight0, ncr: freight0, north: freight0, rest: freight0 })).max(400).default([]),
  variants: z.array(variantSchema).max(200).optional(),
  publish: z.boolean().optional(),
});
/* the search texts the product would get, while the form is being filled in. Saves nothing. */
const seoSchema = z.object({ id: z.number().int().optional(), name: z.string().max(200).default(""), slug: z.string().max(100).default(""), categoryId: z.coerce.number().int().optional().catch(undefined), short: z.string().max(500).default(""), description: z.string().max(6000).default(""), rangeText: z.string().max(200).default(""),
  material: z.string().max(200).default(""), logoPrint: z.boolean().default(false), mixedColours: z.boolean().default(false), minQty: z.coerce.number().optional().catch(undefined), seoTitle: z.string().max(200).default(""), seoDescription: z.string().max(400).default(""),
  sizes: z.array(z.object({ label: z.string().max(60) })).max(40).default([]), colours: z.array(z.string().max(40)).max(20).default([]), images: z.array(z.object({ url: z.string().max(500), alt: z.string().max(300).default(""), caption: z.string().max(300).default(""), colourKey: z.string().max(40).default(""), sizeLabel: z.string().max(60).default("") })).max(40).default([]) });
catalog.post("/seo/suggest", requireAdmin("products:read"), h(async (req, res) => {
  const b = parse(seoSchema, req.body), [cat, colours, all] = await Promise.all([b.categoryId ? db.category.findUnique({ where: { id: b.categoryId } }) : null, db.colour.findMany({ orderBy: { key: "asc" } }), shownProducts()]);
  const names = Object.fromEntries(colours.map(c => [c.key, c.name])), p = { ...b, category: cat, colours: b.colours.map(colourKey => ({ colourKey })) }, auto = { ...p, seoTitle: "", seoDescription: "" };
  res.json({ title: seoTitle(auto, names), desc: seoDescription(auto, names, b.minQty), slug: slugify(b.name).slice(0, 80), alts: b.images.map(i => photoAlt(p, { ...i, alt: "" }, names)), ...seoTips(p, names, all) });
}));
async function saveProduct(req, existing) {
  const b = parse(productSchema, req.body);
  const slug = b.slug || existing?.slug || slugify(b.name);
  if (await db.product.findFirst({ where: { slug, ...(existing ? { NOT: { id: existing.id } } : {}) } })) throw bad("Another product already uses this product slug.", { field: "slug" });
  if (!(await db.category.findUnique({ where: { id: b.categoryId } }))) throw bad("Please choose a category.", { field: "categoryId" });
  const known = new Set((await db.colour.findMany({ orderBy: { key: "asc" } })).map(c => c.key));
  if (b.colours.some(c => !known.has(c))) throw bad("Unknown colour.");
  const labels = b.sizes.map(s => s.label); if (new Set(labels).size !== labels.length) throw bad("Each size must have a different name.");
  if (b.maxQty && b.maxQty < b.minQty) throw bad("The maximum order quantity must be at least the minimum.");
  if (b.priceMode === "TIERED") {
    if (!b.tiers.length) throw bad("Add at least one price to the wholesale price list.");
    if (b.tiers.some(t => !labels.includes(t.size))) throw bad("The price list has a size that isn't in the size list.");
    if (b.tiers.some(t => t.price <= 0)) throw bad("Prices must be above zero.");
  }
  const moved = existing && existing.slug !== slug;
  if (moved && existing.logoPrint) throw bad("The web address of a product with logo printing can't be changed: the designer and saved designs use it.", { field: "slug" });
  /* owner, 21 Dec 2026: printing on round, square and thumb cake bases only */
  if (b.logoPrint && !["round-cake-base", "square-cake-base", "cake-base-with-thumb"].includes(slug)) throw bad("Logo printing is only offered on round, square and thumb cake bases.");
  const colours = b.mixedColours ? ["mixed"] : b.colours;
  const wanted = b.variants?.length ? b.variants : labels.flatMap(s => colours.map(c => ({ size: s, colour: c, sku: "", price: null, minQty: null, maxQty: null, active: true, imageUrl: "", attrs: {} })));
  for (const v of wanted) {
    if (!labels.includes(v.size)) throw bad(`Variant size ${v.size} isn't in the size list.`);
    if (!colours.includes(v.colour)) throw bad(`Variant colour ${v.colour} isn't selected.`);
    if (v.maxQty && v.minQty && v.maxQty < v.minQty) throw bad(`${v.size} ${v.colour}: maximum is below the minimum.`);
  }
  const keys = wanted.map(v => `${v.size}|${v.colour}`); if (new Set(keys).size !== keys.length) throw bad("Two variants have the same size and colour.");
  const skus = wanted.map(v => v.sku).filter(Boolean); if (new Set(skus).size !== skus.length) throw bad("Each variant needs its own product code.");
  if (b.priceMode === "FLAT" && b.flatPrice == null && wanted.some(v => v.active && v.price == null)) throw bad("Enter a price per piece for the product, or for every variant.", { field: "flatPrice" });
  const data = { slug, name: b.name, categoryId: b.categoryId, short: b.short, description: b.description, rangeText: b.rangeText, material: b.material, shape: b.shape,
    logoPrint: b.logoPrint, mixedColours: b.mixedColours, priceMode: b.priceMode, priceIsSample: b.priceIsSample, flatPricePaise: b.flatPrice == null ? null : paise(b.flatPrice),
    qtySteps: b.priceMode === "FLAT" && b.qtySteps.length ? JSON.stringify([...new Set(b.qtySteps)].sort((x, y) => x - y)) : "",
    minQty: b.priceMode === "TIERED" ? Math.min(...b.tiers.map(t => t.qty)) : b.qtySteps.length ? Math.min(...b.qtySteps) : b.minQty, maxQty: b.maxQty, qtyIncrement: b.qtyIncrement,
    pricesIncludeGst: b.pricesIncludeGst ?? null, gstRatePct: b.gstRatePct, hsnCode: b.hsnCode, sortOrder: b.sortOrder,
    sku: b.sku, colourText: b.colourText, specs: b.specs.length ? JSON.stringify(b.specs.filter(s => s[0] && s[1])) : "", features: b.features.filter(Boolean).length ? JSON.stringify(b.features.filter(Boolean)) : "",
    usage: b.usage, available: b.available, featured: b.featured, bestSeller: b.bestSeller, seoTitle: b.seoTitle, seoDescription: b.seoDescription, socialTitle: b.socialTitle, socialDescription: b.socialDescription,
    weightGrams: b.weightGrams, cartonQty: b.cartonQty, shippingNote: b.shippingNote };
  const p = await transact(async tx => {
    const p = existing ? await tx.product.update({ where: { id: existing.id }, data }) : await tx.product.create({ data: { ...data, status: "DRAFT" } });
    /* the old web address keeps leading here */
    if (moved) await tx.oldAddress.upsert({ where: { slug: existing.slug }, update: { productId: p.id }, create: { slug: existing.slug, productId: p.id } });
    await tx.oldAddress.deleteMany({ where: { slug } });
    await tx.productSize.deleteMany({ where: { productId: p.id } });
    await tx.productSize.createMany({ data: b.sizes.map((s, i) => ({ productId: p.id, label: s.label, sub: s.sub, sortOrder: i })) });
    await tx.productColour.deleteMany({ where: { productId: p.id } });
    await tx.productColour.createMany({ data: b.colours.map((c, i) => ({ productId: p.id, colourKey: c, sortOrder: i })) });
    await tx.priceTier.deleteMany({ where: { productId: p.id } });
    if (b.priceMode === "TIERED") {
      const seen = new Map(b.tiers.map(t => [`${t.size}|${t.qty}`, t]));
      await tx.priceTier.createMany({ data: [...seen.values()].map(t => ({ productId: p.id, sizeLabel: t.size, qty: t.qty, unitPricePaise: paise(t.price),
        logoPricePaise: t.logo == null ? null : paise(t.logo), freightNcrPaise: t.ncr == null ? null : paise(t.ncr), freightNorthPaise: t.north == null ? null : paise(t.north), freightRestPaise: t.rest == null ? null : paise(t.rest) })) });
    }
    /* variants: existing ones are kept (their stock and order history stay); ones no longer wanted are switched off */
    const vs = await tx.productVariant.findMany({ where: { productId: p.id } });
    for (const v of vs) if (!keys.includes(`${v.sizeLabel}|${v.colourKey}`) && v.active) await tx.productVariant.update({ where: { id: v.id }, data: { active: false } });
    for (const w of wanted) {
      const ex = vs.find(v => v.sizeLabel === w.size && v.colourKey === w.colour);
      let sku = w.sku || ex?.sku || productCode(slug, w.size, w.colour) || `${b.sku || slug}-${slugify(w.size)}-${w.colour}`.toUpperCase().slice(0, 60);
      const clash = await tx.productVariant.findUnique({ where: { sku } });
      if (clash && clash.id !== ex?.id) { if (w.sku) throw bad(`Product code ${sku} is already used by another product.`); sku += "-" + crypto.randomBytes(2).toString("hex").toUpperCase(); }
      const vd = { sku, active: w.active, pricePaise: w.price == null ? null : paise(w.price), minQty: w.minQty, maxQty: w.maxQty, imageUrl: w.imageUrl || "", attrs: Object.keys(w.attrs || {}).length ? JSON.stringify(w.attrs) : "",
        ...(w.lowStockAt != null ? { lowStockAt: w.lowStockAt } : {}), ...(w.trackStock != null ? { trackStock: w.trackStock } : {}) };
      if (ex) await tx.productVariant.update({ where: { id: ex.id }, data: vd });
      else {
        const nv = await tx.productVariant.create({ data: { productId: p.id, sizeLabel: w.size, colourKey: w.colour, ...vd, ...(w.initialStock ? { stock: w.initialStock, trackStock: true } : {}) } });
        if (w.initialStock) await tx.inventoryTransaction.create({ data: { variantId: nv.id, delta: w.initialStock, stockAfter: w.initialStock, reason: "INITIAL", note: "Opening stock", adminId: req.user.id } });
      }
    }
    return tx.product.findUnique({ where: { id: p.id }, include: productInclude });
  });
  return { p, publish: b.publish };
}
function publishProblems(p) {
  const out = [];
  if (!p.images.length) out.push("Add at least one product photo.");
  else if (!p.images.some(i => i.colourKey)) out.push("Choose a primary photo.");
  if (!p.variants.some(v => v.active)) out.push("Switch on at least one variant.");
  if (!p.sizes.some(s => (stepsFor(p, s.label) ?? [1]).length)) out.push("Add prices before publishing.");
  if (p.priceMode === "FLAT" && p.flatPricePaise == null && p.variants.some(v => v.active && v.pricePaise == null)) out.push("Every variant needs a price per piece.");
  return out;
}
async function setStatus(req, p0, status) {
  if (status === "PUBLISHED") { const pr = publishProblems(p0); if (pr.length) throw bad(`Not published yet: ${pr.join(" ")}`, { problems: pr }); }
  const p = await db.product.update({ where: { id: p0.id }, data: { status } });
  await logActivity(req, `product.${status.toLowerCase()}`, "product", p.id, p.name);
  return p;
}
catalog.post("/products", requireAdmin("products:write"), h(async (req, res) => {
  const { p, publish } = await saveProduct(req, null); await logActivity(req, "product.create", "product", p.id, p.name);
  let status = p.status, warning;
  if (publish) { try { status = (await setStatus(req, p, "PUBLISHED")).status; } catch (e) { warning = e.message; } }
  res.status(201).json({ product: { ...adminProduct(p), status }, warning });
}));
catalog.put("/products/:id", requireAdmin("products:write"), h(async (req, res) => {
  const ex = await db.product.findUnique({ where: { id: id(req) } }); if (!ex) throw notFound("Product not found");
  const { p, publish } = await saveProduct(req, ex); await logActivity(req, "product.update", "product", p.id, p.name);
  let status = p.status, warning;
  if (publish && p.status !== "PUBLISHED") { try { status = (await setStatus(req, p, "PUBLISHED")).status; } catch (e) { warning = e.message; } }
  res.json({ product: { ...adminProduct(p), status }, warning });
}));
catalog.post("/products/:id/status", requireAdmin("products:write"), h(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]) }), req.body);
  const p0 = await db.product.findUnique({ where: { id: id(req) }, include: productInclude }); if (!p0) throw notFound("Product not found");
  const p = await setStatus(req, p0, status); res.json({ ok: true, status: p.status });
}));
/* temporarily unavailable: stays visible on the site, but can't be added to the cart or ordered */
catalog.patch("/products/:id/availability", requireAdmin("inventory:write"), h(async (req, res) => {
  const { available } = parse(z.object({ available: z.boolean() }), req.body);
  const p = await db.product.update({ where: { id: id(req) }, data: { available } }).catch(() => { throw notFound("Product not found"); });
  await logActivity(req, available ? "product.available" : "product.unavailable", "product", p.id, p.name); res.json({ ok: true, available: p.available });
}));

// ---------- photos ----------
const MAX_PHOTOS = 24;
catalog.post("/products/:id/images", requireAdmin("products:write"), memUpload(10).array("photos", 10), h(async (req, res) => {
  const p = await db.product.findUnique({ where: { id: id(req) }, include: { images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, colours: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } }); if (!p) throw notFound("Product not found");
  if (!req.files?.length) throw bad("Choose at least one photo.");
  if (p.images.length + req.files.length > MAX_PHOTOS) throw bad(`A product can have up to ${MAX_PHOTOS} photos.`);
  const alts = [].concat(req.body.alt || []), colourKey = String(req.body.colourKey || "");
  let order = Math.max(99, ...p.images.map(i => i.sortOrder)), first = !p.images.some(i => i.colourKey);
  const added = [];
  for (const [k, f] of req.files.entries()) {
    const url = await saveImage(f.buffer, "photo", slugify([p.name, colourKey && colourKey !== "mixed" ? colourKey : ""].join(" "))); added.push(url);
    /* the first photo of a product without a primary photo becomes the primary one */
    const ck = colourKey || (first && k === 0 ? (p.mixedColours ? "mixed" : p.colours[0]?.colourKey || "") : "");
    /* becomes the colour's main photo; the colour's other photos stay with it, further down */
    if (ck) await db.productImage.updateMany({ where: { productId: p.id }, data: { sortOrder: { increment: 1 } } });
    await db.productImage.create({ data: { productId: p.id, url, colourKey: ck, alt: String(alts[k] || "").slice(0, 160), caption: String(req.body.caption || "").slice(0, 120), sortOrder: ck ? 0 : ++order } });
  }
  photosSoon(added);
  await logActivity(req, "product.images_upload", "product", p.id, `${req.files.length} photo(s)`);
  res.status(201).json({ images: (await db.productImage.findMany({ where: { productId: p.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })) });
}));
catalog.put("/images/:id", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(z.object({ caption: z.string().max(120).optional(), alt: z.string().max(160).optional(), colourKey: z.string().max(30).optional(), sizeLabel: z.string().max(40).optional(), fill: z.boolean().optional(), primary: z.boolean().optional() }), req.body);
  const img = await db.productImage.findUnique({ where: { id: id(req) }, include: { product: { include: { colours: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } } } }); if (!img) throw notFound();
  const { primary, ...data } = b;
  if (primary) data.colourKey = img.colourKey || (img.product.mixedColours ? "mixed" : img.product.colours[0]?.colourKey || "");
  if (primary) await db.productImage.updateMany({ where: { productId: img.productId, NOT: { id: img.id } }, data: { sortOrder: { increment: 1 } } });
  const i = await db.productImage.update({ where: { id: img.id }, data: { ...data, ...(primary ? { sortOrder: 0 } : {}) } });
  await logActivity(req, "product.image_update", "product", img.productId, b); res.json({ image: i });
}));
catalog.post("/products/:id/images/order", requireAdmin("products:write"), h(async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()).max(MAX_PHOTOS) }), req.body);
  const imgs = await db.productImage.findMany({ where: { productId: id(req) } });
  if (ids.length !== imgs.length || ids.some(x => !imgs.some(i => i.id === x))) throw bad("The photo list changed. Please reload.");
  await transact(() => ids.map((x, k) => db.productImage.update({ where: { id: x }, data: { sortOrder: k } })));
  await logActivity(req, "product.images_reorder", "product", id(req)); res.json({ ok: true });
}));
catalog.delete("/images/:id", requireAdmin("products:write"), h(async (req, res) => {
  const img = await db.productImage.findUnique({ where: { id: id(req) } }); if (!img) throw notFound();
  await db.productImage.delete({ where: { id: img.id } });
  /* uploaded files go with their record; the original catalogue photos (bare names) live in the frontend and are never touched */
  if (await forgetPhoto(img.url)) removeUpload(img.url);
  await logActivity(req, "product.image_delete", "product", img.productId, img.url); res.json({ ok: true });
}));

// ---------- inventory ----------
catalog.get("/inventory", requireAdmin("inventory:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim(), size = [10, 20, 50, 100].includes(+req.query.size) ? +req.query.size : 10, page = Math.max(1, +req.query.page || 1);
  const ps = await db.product.findMany({ where: { status: req.query.status ? String(req.query.status) : { not: "ARCHIVED" },
    ...(q ? { OR: [{ name: { contains: q } }, { sku: { contains: q.toUpperCase() } }, { variants: { some: { sku: { contains: q.toUpperCase() } } } }] } : {}),
    ...(req.query.category ? { categoryId: +req.query.category } : {}), ...(req.query.avail === "on" ? { available: true } : req.query.avail === "off" ? { available: false } : {}) },
    include: { category: true, images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, variants: { orderBy: { id: "asc" } }, tiers: { orderBy: { id: "asc" } } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const rows = ps.map(p => {
    const vs = p.variants.filter(v => v.active).map(v => ({ ...variantOut(v, p), image: v.imageUrl || p.images.find(i => i.colourKey === v.colourKey)?.url || "" })), tr = vs.filter(v => v.trackStock);
    const state = !tr.length ? "untracked" : tr.some(v => v.state === "out") ? (tr.every(v => v.state === "out") ? "out" : "low") : tr.some(v => v.state === "low") ? "low" : "in";
    const prices = p.priceMode === "TIERED" ? p.tiers.map(t => t.unitPricePaise) : vs.map(v => v.effectivePrice == null ? null : v.effectivePrice * 100).filter(x => x != null);
    return { id: p.id, slug: p.slug, name: p.name, category: p.category.name, categoryId: p.categoryId, status: p.status, shape: p.shape, available: p.available, image: p.images.find(i => i.colourKey)?.url || p.images[0]?.url || "",
      sku: p.sku, priceMode: p.priceMode, priceIsSample: p.priceIsSample, priceMin: prices.length ? Math.min(...prices) / 100 : null, priceMax: prices.length ? Math.max(...prices) / 100 : null,
      minQty: p.minQty, maxQty: p.maxQty, stock: tr.reduce((s, v) => s + v.stock, 0), reserved: tr.reduce((s, v) => s + v.reserved, 0), availableStock: tr.reduce((s, v) => s + v.available, 0),
      tracked: tr.length, state, variants: vs };
  });
  const filtered = rows.filter(r => !req.query.stock || (req.query.stock === "low" ? r.variants.some(v => v.state === "low") : req.query.stock === "out" ? r.variants.some(v => v.state === "out") : r.state === req.query.stock));
  const all = await db.product.findMany({ where: { status: { not: "ARCHIVED" } }, include: { variants: { where: { active: true } } } });
  const summary = { total: all.length, unavailable: all.filter(p => !p.available).length,
    low: all.filter(p => p.variants.some(v => v.trackStock && avail(v) > 0 && avail(v) <= v.lowStockAt)).length,
    out: all.filter(p => p.variants.some(v => v.trackStock && avail(v) <= 0)).length,
    inStock: all.filter(p => p.available && p.status === "PUBLISHED" && p.variants.length && !p.variants.every(v => v.trackStock && avail(v) <= 0)).length,
    trackedVariants: all.reduce((s, p) => s + p.variants.filter(v => v.trackStock).length, 0) };
  res.json({ summary, products: filtered.slice((page - 1) * size, page * size), total: filtered.length, page, size, pages: Math.max(1, Math.ceil(filtered.length / size)) });
}));
/* the stock list: one row per thing on the shelf (product + size + colour), e.g. 5" Round Cake Base, Gold */
catalog.get("/inventory/items", requireAdmin("inventory:read"), h(async (req, res) => {
  const size = [10, 20, 50, 100].includes(+req.query.size) ? +req.query.size : 20, page = Math.max(1, +req.query.page || 1), f = req.query;
  const ps = await db.product.findMany({ where: { status: { not: "ARCHIVED" } }, include: productInclude, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const rows = ps.flatMap(p => {
    const si = new Map(p.sizes.map((x, i) => [x.label, i])), ci = new Map(p.colours.map((x, i) => [x.colourKey, i]));
    return p.variants.filter(v => v.active || (si.has(v.sizeLabel) && (p.mixedColours || ci.has(v.colourKey))))   // switched-off items stay listed so they can be switched on again
      .sort((x, y) => (ci.get(x.colourKey) ?? 99) - (ci.get(y.colourKey) ?? 99) || (si.get(x.sizeLabel) ?? 99) - (si.get(y.sizeLabel) ?? 99))
      .map(v => ({ ...variantOut(v, p), productId: p.id, slug: p.slug, name: p.name, category: p.category.name, categoryId: p.categoryId, status: p.status, productAvailable: p.available,
          image: v.imageUrl || (p.images.find(i => i.colourKey === v.colourKey) || p.images.find(i => i.colourKey) || p.images[0])?.url || "" }));
  });
  /* search: every word must match; a number means exactly that size, so "5 round gold" doesn't bring up 15" */
  const q = String(f.q || "").trim().toLowerCase(), words = q.split(/[^a-z0-9]+/).filter(Boolean);
  const hit = r => { if (!q || r.sku.toLowerCase().includes(q)) return true;
    const t = `${r.size} ${r.name} ${r.colour} ${r.category} ${r.sku}`.toLowerCase().split(/[^a-z0-9]+/);
    return words.every(w => t.some(x => /^\d+$/.test(w) ? x.startsWith(w) && !/^\d/.test(x.slice(w.length)) : x.startsWith(w))); };
  const on = r => r.active && r.productAvailable;
  const list = rows.filter(r => hit(r) && (!f.category || r.categoryId === +f.category) && (!f.colour || r.colour === f.colour) && (!f.stock || r.state === f.stock) && (!f.avail || on(r) === (f.avail === "on")));
  const n = k => rows.filter(r => r.state === k).length;
  res.json({ summary: { total: rows.length, in: n("in"), low: n("low"), out: n("out"), untracked: n("untracked"), pieces: rows.reduce((t, r) => t + (r.trackStock ? r.available : 0), 0) },
    colours: [...new Set(rows.map(r => r.colour))], items: list.slice((page - 1) * size, page * size), total: list.length, page, size, pages: Math.max(1, Math.ceil(list.length / size)) });
}));
const REASONS = { add: "RESTOCK", remove: "REMOVE", damaged: "DAMAGED", set: "CORRECTION" };
catalog.post("/inventory/:id/adjust", requireAdmin("inventory:write"), h(async (req, res) => {
  const b = parse(z.object({ mode: z.enum(["add", "remove", "damaged", "set"]).optional(), qty: z.coerce.number().int().min(0).max(1e7).optional(), note: z.string().trim().max(200).optional().default(""),
    trackStock: z.boolean().optional(), lowStockAt: z.coerce.number().int().min(0).max(1e7).optional(), active: z.boolean().optional() }), req.body);
  const r = await transact(async tx => {
    const v = await tx.productVariant.findUnique({ where: { id: id(req) } }); if (!v) throw notFound("Variant not found");
    let stock = v.stock, delta = 0;
    if (b.mode) {
      if (b.qty == null || (b.mode !== "set" && !b.qty)) throw bad("Enter how many pieces.");
      if (b.mode !== "add" && !b.note) throw bad("Please give a reason for this change.");
      stock = b.mode === "set" ? b.qty : b.mode === "add" ? v.stock + b.qty : v.stock - b.qty;
      if (stock < 0) throw bad(`Only ${v.stock} pieces are in stock — you can't remove ${b.qty}.`);
      if (stock < v.reserved) throw bad(`${v.reserved} pieces are reserved for open orders, so stock can't go below ${v.reserved}.`);
      delta = stock - v.stock;
    }
    /* guarded write: if an order reserved stock meanwhile, this fails instead of overwriting */
    const n = await tx.productVariant.updateMany({ where: { id: v.id, stock: v.stock, reserved: v.reserved }, data: { stock, ...(b.mode ? { trackStock: true } : {}),
      ...(b.trackStock != null ? { trackStock: b.trackStock } : {}), ...(b.lowStockAt != null ? { lowStockAt: b.lowStockAt } : {}), ...(b.active != null ? { active: b.active } : {}) } });
    if (!n.count) throw bad("The stock changed while you were editing. Please try again.");
    if (b.mode) await tx.inventoryTransaction.create({ data: { variantId: v.id, delta, stockAfter: stock, reason: REASONS[b.mode], note: b.note, adminId: req.user.id } });
    return { before: v, after: await tx.productVariant.findUnique({ where: { id: v.id } }) };
  });
  await logActivity(req, "inventory.adjust", "variant", r.after.id, { sku: r.after.sku, mode: b.mode, from: r.before.stock, to: r.after.stock, track: r.after.trackStock, low: r.after.lowStockAt, note: b.note });
  res.json({ variant: variantOut(r.after) });
}));
catalog.post("/inventory/bulk", requireAdmin("inventory:write"), h(async (req, res) => {
  const b = parse(z.object({ variantIds: z.array(z.number().int()).min(1, "Select items first.").max(500), action: z.enum(["available", "unavailable", "track", "untrack", "lowStockAt", "add"]),
    value: z.coerce.number().int().min(0).max(1e7).optional(), note: z.string().trim().max(200).optional().default("") }), req.body);
  let n = 0;
  if (b.action === "available" || b.action === "unavailable") n = (await db.productVariant.updateMany({ where: { id: { in: b.variantIds } }, data: { active: b.action === "available" } })).count;
  else if (b.action === "add") {
    if (!b.value) throw bad("Enter how many pieces to add to each item.");
    await transact(async tx => {
      const vs = await tx.productVariant.findMany({ where: { id: { in: b.variantIds } } });
      for (const v of vs) { const nv = await tx.productVariant.update({ where: { id: v.id }, data: { stock: { increment: b.value }, trackStock: true } });
        await tx.inventoryTransaction.create({ data: { variantId: v.id, delta: b.value, stockAfter: nv.stock, reason: "RESTOCK", note: b.note || "Bulk stock add", adminId: req.user.id } }); n++; }
    });
  } else n = (await db.productVariant.updateMany({ where: { id: { in: b.variantIds } }, data: b.action === "lowStockAt" ? { lowStockAt: b.value ?? 0 } : { trackStock: b.action === "track" } })).count;
  await logActivity(req, "inventory.bulk", "variant", b.variantIds.join(","), b); res.json({ ok: true, updated: n });
}));
catalog.get("/inventory/:id/history", requireAdmin("inventory:read"), h(async (req, res) => {
  const rows = await db.inventoryTransaction.findMany({ where: { variantId: id(req) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 });
  const admins = Object.fromEntries((await db.user.findMany({ where: { id: { in: [...new Set(rows.map(r => r.adminId).filter(Boolean))] } } })).map(u => [u.id, u.name || u.email]));
  const orders = Object.fromEntries((await db.order.findMany({ where: { id: { in: [...new Set(rows.map(r => r.orderId).filter(Boolean))] } }, select: { id: true, number: true } })).map(o => [o.id, o.number]));
  res.json({ history: rows.map(r => ({ ...r, by: r.adminId ? admins[r.adminId] : r.orderId ? "Order" : "System", order: orders[r.orderId] || null })) });
}));
catalog.get(["/inventory/export.csv", "/inventory/export.xlsx"], requireAdmin("inventory:read"), h(async (req, res) => {
  const vs = await db.productVariant.findMany({ include: { product: { include: { category: true } } }, orderBy: [{ productId: "asc" }, { id: "asc" }] });
  await logActivity(req, "inventory.export", "variant");
  await sendRows(req, res, "papyron-inventory", [["sku", "product", "category", "size", "colour", "offered", "product_available", "track_stock", "stock", "reserved", "available", "low_stock_at", "price_per_piece_inr", "min_qty", "max_qty"],
    ...vs.map(v => [v.sku, v.product.name, v.product.category.name, v.sizeLabel, v.colourKey, v.active ? 1 : 0, v.product.available ? 1 : 0, v.trackStock ? 1 : 0, v.stock, v.reserved, v.stock - v.reserved, v.lowStockAt,
      v.product.priceMode === "TIERED" ? "price list" : ((v.pricePaise ?? v.product.flatPricePaise ?? 0) / 100).toFixed(2), v.minQty ?? v.product.minQty, v.maxQty ?? v.product.maxQty ?? ""])]);
}));
/* CSV import: columns sku, stock[, track_stock, low_stock_at] — validated in full before anything changes */
catalog.post("/inventory/import", requireAdmin("inventory:write"), h(async (req, res) => {
  const text = String(req.body?.csv || "").replace(/^﻿/, "");
  const rows = text.split(/\r?\n/).filter(l => l.trim()).map(l => l.split(",").map(s => s.trim().replace(/^"|"$/g, "")));
  if (rows.length < 2) throw bad("The file has no rows.");
  const head = rows[0].map(s => s.toLowerCase()), iS = head.indexOf("sku"), iQ = head.indexOf("stock"), iT = head.indexOf("track_stock"), iL = head.indexOf("low_stock_at");
  if (iS < 0 || iQ < 0) throw bad("The first row must include the columns sku and stock.");
  const errors = [], plan = [];
  for (const [n, r] of rows.slice(1).entries()) {
    const v = await db.productVariant.findUnique({ where: { sku: r[iS] } }), q = Number(r[iQ]);
    if (!v) { errors.push(`Row ${n + 2}: unknown SKU ${r[iS]}`); continue; }
    if (!Number.isInteger(q) || q < 0) { errors.push(`Row ${n + 2}: stock must be a whole number`); continue; }
    if (q < v.reserved) { errors.push(`Row ${n + 2}: ${v.reserved} pieces of ${v.sku} are reserved for orders`); continue; }
    plan.push({ v, q, t: iT >= 0 && r[iT] !== "" ? r[iT] === "1" || /^(true|yes)$/i.test(r[iT]) : undefined, l: iL >= 0 && r[iL] !== "" ? Math.max(0, parseInt(r[iL]) || 0) : undefined });
  }
  if (errors.length) throw bad(`Nothing was changed. ${errors.length} problem(s): ${errors.slice(0, 5).join("; ")}`);
  await transact(async tx => { for (const { v, q, t, l } of plan) {
    await tx.$queryRaw`SELECT id FROM ProductVariant WHERE id = ${v.id} FOR UPDATE`;
    const now = await tx.productVariant.findUnique({ where: { id: v.id } });
    if (now.stock !== v.stock || now.reserved !== v.reserved) throw bad(`Nothing was changed. The stock of ${v.sku} changed while the file was being read. Please try again.`);
    await tx.productVariant.update({ where: { id: v.id }, data: { stock: q, ...(t != null ? { trackStock: t } : {}), ...(l != null ? { lowStockAt: l } : {}) } });
    if (q !== v.stock) await tx.inventoryTransaction.create({ data: { variantId: v.id, delta: q - v.stock, stockAfter: q, reason: "IMPORT", note: "CSV import", adminId: req.user.id } });
  } });
  await logActivity(req, "inventory.import", "variant", "", `${plan.length} rows`); res.json({ updated: plan.length });
}));
