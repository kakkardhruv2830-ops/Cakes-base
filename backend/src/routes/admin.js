// Admin API. Every route checks the signed-in admin's role on the server (RBAC in auth.js)
// and every change is written to the admin activity log.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import path from "node:path";
import crypto from "node:crypto";
import { mkdirSync, unlinkSync } from "node:fs";
import { z } from "zod";
import { bad, db, getSetting, h, HttpError, logActivity, notFound, parse, setSetting } from "../core.js";
import { ADMIN_ROLES, checkPassword, COOKIE, dropSessions, endSession, hashPassword, loadAdmin, okPassword, PASSWORD_RULE, permsOf, publicUser, requireAdmin, startSession, verifyLogin } from "../auth.js";
import { productInclude, stepsFor } from "../catalog.js";
import { allowedNext, changeStatus, PAY_STATUSES, STATUSES } from "../orders.js";
import { invoicePdf, issueInvoice } from "../invoice.js";
import { esc, layout, sendMail, smtpConfigured } from "../mail.js";
import { razorpayConfigured } from "../payments.js";

export const admin = Router();
admin.use(loadAdmin);
export const UPLOAD_DIR = path.resolve(import.meta.dirname, "../../uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });

const loginLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many sign-in attempts. Please wait 15 minutes." } });
const csvCell = v => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
const csv = rows => rows.map(r => r.map(csvCell).join(",")).join("\r\n");
const sendCsv = (res, name, rows) => res.type("text/csv").set("Content-Disposition", `attachment; filename="${name}"`).send("﻿" + csv(rows));
const id = req => { const n = Number(req.params.id); if (!Number.isInteger(n)) throw notFound(); return n; };
const range = q => {
  const from = q.from ? new Date(q.from + "T00:00:00") : new Date(Date.now() - 29 * 864e5);
  const to = q.to ? new Date(q.to + "T23:59:59.999") : new Date();
  if (isNaN(from) || isNaN(to) || from > to) throw bad("Please pick a valid date range.");
  return { from, to };
};

// ---------- auth ----------
admin.post("/auth/login", loginLimit, h(async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email("Please enter a valid email address."), password: z.string().min(1, "Please enter your password.") }), req.body);
  let user;
  try { user = await verifyLogin(b.email, b.password); } catch (e) { await logActivity(req, "admin.login_failed", "user", "", b.email); throw e; }
  if (!ADMIN_ROLES.includes(user.role)) { await logActivity(req, "admin.login_denied", "user", user.id); throw new HttpError(401, "That email and password don't match."); }
  await startSession(req, res, user, "admin");
  req.user = user; await logActivity(req, "admin.login", "user", user.id);
  res.json({ user: publicUser(user), perms: permsOf(user) });
}));
admin.post("/auth/logout", h(async (req, res) => { if (req.user) await logActivity(req, "admin.logout", "user", req.user.id); await endSession(req, res, "admin"); res.json({ ok: true }); }));
admin.get("/auth/me", h(async (req, res) => res.json({ user: publicUser(req.user), perms: req.user ? permsOf(req.user) : [] })));
admin.post("/auth/password", loginLimit, h(async (req, res) => {
  if (!req.user) throw new HttpError(401, "Please sign in.");
  const b = parse(z.object({ current: z.string().min(1, "Please enter your current password."), password: z.string().refine(okPassword, PASSWORD_RULE) }), req.body);
  if (!(await checkPassword(b.current, req.user.passwordHash))) throw bad("Your current password is not right.", { field: "current" });
  if (b.current === b.password) throw bad("Choose a new password that's different from the current one.");
  const u = await db.user.update({ where: { id: req.user.id }, data: { passwordHash: await hashPassword(b.password), mustChangePassword: false } });
  await dropSessions(u.id, req.cookies[COOKIE.admin]);
  await logActivity(req, "admin.password_changed", "user", u.id);
  res.json({ user: publicUser(u), perms: permsOf(u) });
}));

// ---------- dashboard ----------
admin.get("/dashboard", requireAdmin("dashboard"), h(async (_req, res) => {
  const d30 = new Date(Date.now() - 30 * 864e5), today = new Date(); today.setHours(0, 0, 0, 0);
  const live = { status: { not: "CANCELLED" } };
  const [ordersToday, pending, rev30, ord30, customers, products, lowStock, recent] = await Promise.all([
    db.order.count({ where: { placedAt: { gte: today } } }), db.order.count({ where: { status: "PENDING" } }),
    db.order.aggregate({ _sum: { totalPaise: true }, where: { ...live, placedAt: { gte: d30 } } }), db.order.count({ where: { ...live, placedAt: { gte: d30 } } }),
    db.user.count({ where: { role: "CUSTOMER" } }), db.product.groupBy({ by: ["status"], _count: true }),
    db.$queryRaw`SELECT v.id, v.sku, v.stock, v.lowStockAt, p.name FROM ProductVariant v JOIN Product p ON p.id = v.productId WHERE v.trackStock = 1 AND v.stock <= v.lowStockAt ORDER BY v.stock LIMIT 10`,
    db.order.findMany({ take: 8, orderBy: { placedAt: "desc" }, include: { user: true } }),
  ]);
  res.json({ ordersToday, pending, revenue30: (rev30._sum.totalPaise || 0) / 100, orders30: ord30, customers,
    products: Object.fromEntries(products.map(p => [p.status, p._count])), lowStock: lowStock.map(r => ({ ...r, id: Number(r.id), stock: Number(r.stock), lowStockAt: Number(r.lowStockAt) })),
    recent: recent.map(o => ({ id: o.id, number: o.number, customer: o.user.name || o.email, total: o.totalPaise / 100, status: o.status, paymentStatus: o.paymentStatus, placedAt: o.placedAt })),
    config: { smtp: smtpConfigured(), razorpay: razorpayConfigured(), gstin: !!(await getSetting("business"))?.gstin } });
}));

// ---------- categories ----------
const catSchema = z.object({ name: z.string().trim().min(2, "Please enter a name.").max(60), label: z.string().trim().max(60).optional().default(""), sortOrder: z.coerce.number().int().optional().default(0), active: z.boolean().optional().default(true) });
const slugify = s => s.toLowerCase().replace(/[″"]/g, "in").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
admin.get("/categories", requireAdmin("products:read"), h(async (_req, res) => res.json({ categories: await db.category.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { products: true } } } }) })));
admin.post("/categories", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(catSchema, req.body);
  if (await db.category.findFirst({ where: { OR: [{ name: b.name }, { slug: slugify(b.name) }] } })) throw bad("A category with this name already exists.");
  const c = await db.category.create({ data: { ...b, label: b.label || b.name, slug: slugify(b.name) } });
  await logActivity(req, "category.create", "category", c.id, b.name); res.status(201).json({ category: c });
}));
admin.put("/categories/:id", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(catSchema, req.body);
  const dupe = await db.category.findFirst({ where: { name: b.name, NOT: { id: id(req) } } }); if (dupe) throw bad("A category with this name already exists.");
  const c = await db.category.update({ where: { id: id(req) }, data: { ...b, label: b.label || b.name } });
  await logActivity(req, "category.update", "category", c.id, b); res.json({ category: c });
}));
admin.delete("/categories/:id", requireAdmin("products:write"), h(async (req, res) => {
  if (await db.product.count({ where: { categoryId: id(req) } })) throw bad("Move or delete this category's products first.");
  await db.category.delete({ where: { id: id(req) } }); await logActivity(req, "category.delete", "category", id(req)); res.json({ ok: true });
}));

// ---------- products ----------
const adminProduct = p => ({
  id: p.id, slug: p.slug, name: p.name, categoryId: p.categoryId, category: p.category?.name, short: p.short, description: p.description, rangeText: p.rangeText,
  material: p.material, shape: p.shape, logoPrint: p.logoPrint, mixedColours: p.mixedColours, status: p.status, priceMode: p.priceMode, priceIsSample: p.priceIsSample,
  flatPrice: p.flatPricePaise == null ? null : p.flatPricePaise / 100, qtySteps: p.qtySteps ? JSON.parse(p.qtySteps) : [], minQty: p.minQty,
  pricesIncludeGst: p.pricesIncludeGst, gstRatePct: p.gstRatePct, hsnCode: p.hsnCode, sortOrder: p.sortOrder, updatedAt: p.updatedAt,
  sizes: p.sizes?.map(s => ({ label: s.label, sub: s.sub })), colours: p.colours?.map(c => c.colourKey),
  images: p.images?.map(i => ({ id: i.id, url: i.url, colourKey: i.colourKey, caption: i.caption, fill: i.fill, sortOrder: i.sortOrder })),
  tiers: p.tiers?.map(t => ({ size: t.sizeLabel, qty: t.qty, price: t.unitPricePaise / 100 })),
  variants: p.variants?.map(v => ({ id: v.id, size: v.sizeLabel, colour: v.colourKey, sku: v.sku, active: v.active, trackStock: v.trackStock, stock: v.stock })),
});
admin.get("/colours", requireAdmin("products:read"), h(async (_req, res) => res.json({ colours: await db.colour.findMany() })));
admin.post("/colours", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(z.object({ key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "Use 2–30 lowercase letters or digits."), name: z.string().trim().min(1).max(40), swatch: z.string().trim().min(3).max(200), note: z.string().max(60).optional().default("") }), req.body);
  if (/[;{}<>]|url\s*\(/i.test(b.swatch)) throw bad("Swatch must be a colour or gradient.");
  const c = await db.colour.upsert({ where: { key: b.key }, update: b, create: b }); await logActivity(req, "colour.save", "colour", b.key); res.json({ colour: c });
}));
admin.get("/products", requireAdmin("products:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim(), st = String(req.query.status || "");
  const ps = await db.product.findMany({ where: { ...(q ? { OR: [{ name: { contains: q } }, { slug: { contains: q } }] } : {}), ...(st ? { status: st } : {}), ...(req.query.category ? { categoryId: +req.query.category } : {}) },
    include: { category: true, images: { take: 1, orderBy: { sortOrder: "asc" } }, _count: { select: { variants: true } } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  res.json({ products: ps.map(p => ({ ...adminProduct(p), image: p.images[0]?.url, variantCount: p._count.variants })) });
}));
admin.get("/products/:id", requireAdmin("products:read"), h(async (req, res) => {
  const p = await db.product.findUnique({ where: { id: id(req) }, include: productInclude }); if (!p) throw notFound("Product not found");
  res.json({ product: adminProduct(p) });
}));
const money = z.coerce.number().min(0).max(1e7);
const productSchema = z.object({
  name: z.string().trim().min(2, "Please enter a product name.").max(120), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/, "Link name: lowercase letters, digits and dashes.").optional(),
  categoryId: z.coerce.number().int(), short: z.string().max(200).default(""), description: z.string().max(3000).default(""), rangeText: z.string().max(100).default(""),
  material: z.string().max(80).default(""), shape: z.enum(["", "round", "square"]).default(""), logoPrint: z.boolean().default(false), mixedColours: z.boolean().default(false),
  priceMode: z.enum(["FLAT", "TIERED"]), priceIsSample: z.boolean(), flatPrice: money.nullable().optional(), qtySteps: z.array(z.coerce.number().int().min(1).max(100000)).max(12).default([]),
  minQty: z.coerce.number().int().min(1).max(100000).default(1), pricesIncludeGst: z.boolean().nullable().optional(), gstRatePct: z.coerce.number().min(0).max(28).nullable().optional(),
  hsnCode: z.string().trim().regex(/^([0-9]{4,8})?$/, "HSN code: 4–8 digits.").default(""), sortOrder: z.coerce.number().int().default(0),
  sizes: z.array(z.object({ label: z.string().trim().min(1).max(30), sub: z.string().trim().max(40).default("") })).min(1, "Add at least one size.").max(30),
  colours: z.array(z.string()).min(1, "Pick at least one colour.").max(12),
  tiers: z.array(z.object({ size: z.string(), qty: z.coerce.number().int().min(1).max(100000), price: money })).max(400).default([]),
});
async function saveProduct(req, existing) {
  const b = parse(productSchema, req.body);
  const slug = b.slug || existing?.slug || slugify(b.name);
  if (await db.product.findFirst({ where: { slug, ...(existing ? { NOT: { id: existing.id } } : {}) } })) throw bad("Another product already uses this link name.");
  if (!(await db.category.findUnique({ where: { id: b.categoryId } }))) throw bad("Please choose a category.");
  const known = new Set((await db.colour.findMany()).map(c => c.key));
  if (b.colours.some(c => !known.has(c))) throw bad("Unknown colour.");
  const labels = b.sizes.map(s => s.label); if (new Set(labels).size !== labels.length) throw bad("Each size must have a different name.");
  if (b.priceMode === "FLAT" && b.flatPrice == null) throw bad("Enter the price per piece, or switch to a price list by quantity.");
  if (b.priceMode === "TIERED") {
    if (!b.tiers.length) throw bad("Add at least one price to the price list.");
    if (b.tiers.some(t => !labels.includes(t.size))) throw bad("The price list has a size that isn't in the size list.");
    if (b.tiers.some(t => t.price <= 0)) throw bad("Prices must be above zero.");
  }
  if (b.logoPrint) { /* owner: logo customisation is only offered on the round cake base */
    if (slug !== "round-cake-base") throw bad("Logo customisation is only offered on the round cake base.");
  }
  const data = { slug, name: b.name, categoryId: b.categoryId, short: b.short, description: b.description, rangeText: b.rangeText, material: b.material, shape: b.shape,
    logoPrint: b.logoPrint, mixedColours: b.mixedColours, priceMode: b.priceMode, priceIsSample: b.priceIsSample, flatPricePaise: b.flatPrice == null ? null : Math.round(b.flatPrice * 100),
    qtySteps: b.priceMode === "FLAT" && b.qtySteps.length ? JSON.stringify([...new Set(b.qtySteps)].sort((x, y) => x - y)) : "",
    minQty: b.priceMode === "TIERED" ? Math.min(...b.tiers.map(t => t.qty)) : b.qtySteps.length ? Math.min(...b.qtySteps) : b.minQty,
    pricesIncludeGst: b.pricesIncludeGst ?? null, gstRatePct: b.gstRatePct ?? null, hsnCode: b.hsnCode, sortOrder: b.sortOrder };
  const colours = b.mixedColours ? ["mixed"] : b.colours;
  return db.$transaction(async tx => {
    const p = existing ? await tx.product.update({ where: { id: existing.id }, data }) : await tx.product.create({ data: { ...data, status: "DRAFT" } });
    await tx.productSize.deleteMany({ where: { productId: p.id } });
    await tx.productSize.createMany({ data: b.sizes.map((s, i) => ({ productId: p.id, label: s.label, sub: s.sub, sortOrder: i })) });
    await tx.productColour.deleteMany({ where: { productId: p.id } });
    await tx.productColour.createMany({ data: b.colours.map((c, i) => ({ productId: p.id, colourKey: c, sortOrder: i })) });
    await tx.priceTier.deleteMany({ where: { productId: p.id } });
    if (b.priceMode === "TIERED") {
      const seen = new Map(b.tiers.map(t => [`${t.size}|${t.qty}`, t]));
      await tx.priceTier.createMany({ data: [...seen.values()].map(t => ({ productId: p.id, sizeLabel: t.size, qty: t.qty, unitPricePaise: Math.round(t.price * 100) })) });
    }
    /* variants: keep existing (stock history), switch off ones no longer offered, add new combinations */
    const vs = await tx.productVariant.findMany({ where: { productId: p.id } });
    const want = labels.flatMap(s => colours.map(c => [s, c]));
    for (const v of vs) { const on = want.some(([s, c]) => s === v.sizeLabel && c === v.colourKey); if (on !== v.active) await tx.productVariant.update({ where: { id: v.id }, data: { active: on } }); }
    for (const [s, c] of want) if (!vs.some(v => v.sizeLabel === s && v.colourKey === c)) {
      let sku = `${slug}-${slugify(s)}-${c}`.toUpperCase(); if (await tx.productVariant.findUnique({ where: { sku } })) sku += "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      await tx.productVariant.create({ data: { productId: p.id, sizeLabel: s, colourKey: c, sku } });
    }
    return tx.product.findUnique({ where: { id: p.id }, include: productInclude });
  });
}
admin.post("/products", requireAdmin("products:write"), h(async (req, res) => {
  const p = await saveProduct(req, null); await logActivity(req, "product.create", "product", p.id, p.name); res.status(201).json({ product: adminProduct(p) });
}));
admin.put("/products/:id", requireAdmin("products:write"), h(async (req, res) => {
  const ex = await db.product.findUnique({ where: { id: id(req) } }); if (!ex) throw notFound("Product not found");
  const p = await saveProduct(req, ex); await logActivity(req, "product.update", "product", p.id, p.name); res.json({ product: adminProduct(p) });
}));
admin.post("/products/:id/status", requireAdmin("products:write"), h(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]) }), req.body);
  const p0 = await db.product.findUnique({ where: { id: id(req) }, include: productInclude }); if (!p0) throw notFound("Product not found");
  if (status === "PUBLISHED") {
    if (!p0.images.some(i => i.colourKey)) throw bad("Add a main photo (linked to a colour) before publishing.");
    if (!p0.sizes.some(s => (stepsFor(p0, s.label) ?? [1]).length)) throw bad("Add prices before publishing.");
  }
  const p = await db.product.update({ where: { id: p0.id }, data: { status } });
  await logActivity(req, `product.${status.toLowerCase()}`, "product", p.id, p.name); res.json({ ok: true, status: p.status });
}));
const upload = multer({ storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (_r, f, cb) => cb(null, crypto.randomBytes(12).toString("hex") + ({ "image/webp": ".webp", "image/png": ".png", "image/jpeg": ".jpg" })[f.mimetype]) }),
  limits: { fileSize: 5e6, files: 10 }, fileFilter: (_r, f, cb) => cb(/^image\/(webp|png|jpeg)$/.test(f.mimetype) ? null : bad("Please upload WEBP, PNG or JPG photos (max 5 MB)."), true) });
admin.post("/products/:id/images", requireAdmin("products:write"), upload.array("photos", 10), h(async (req, res) => {
  const p = await db.product.findUnique({ where: { id: id(req) }, include: { images: true } }); if (!p) throw notFound("Product not found");
  if (!req.files?.length) throw bad("Choose at least one photo.");
  const colourKey = String(req.body.colourKey || ""), caption = String(req.body.caption || "").slice(0, 120);
  let order = Math.max(99, ...p.images.map(i => i.sortOrder));
  for (const f of req.files) {
    if (colourKey) await db.productImage.updateMany({ where: { productId: p.id, colourKey }, data: { colourKey: "", sortOrder: ++order } });
    await db.productImage.create({ data: { productId: p.id, url: "/uploads/" + f.filename, colourKey, caption, sortOrder: colourKey ? 0 : ++order } });
  }
  await logActivity(req, "product.images_upload", "product", p.id, `${req.files.length} photo(s)`);
  res.status(201).json({ images: (await db.productImage.findMany({ where: { productId: p.id }, orderBy: { sortOrder: "asc" } })) });
}));
admin.put("/images/:id", requireAdmin("products:write"), h(async (req, res) => {
  const b = parse(z.object({ caption: z.string().max(120).optional(), colourKey: z.string().max(30).optional(), fill: z.boolean().optional(), sortOrder: z.coerce.number().int().optional() }), req.body);
  const img = await db.productImage.findUnique({ where: { id: id(req) } }); if (!img) throw notFound();
  if (b.colourKey) await db.productImage.updateMany({ where: { productId: img.productId, colourKey: b.colourKey, NOT: { id: img.id } }, data: { colourKey: "" } });
  const i = await db.productImage.update({ where: { id: img.id }, data: b });
  await logActivity(req, "product.image_update", "product", img.productId, b); res.json({ image: i });
}));
admin.delete("/images/:id", requireAdmin("products:write"), h(async (req, res) => {
  const img = await db.productImage.findUnique({ where: { id: id(req) } }); if (!img) throw notFound();
  await db.productImage.delete({ where: { id: img.id } });
  /* uploaded files go with their record; the original catalogue photos (bare names) live in the frontend and are never touched */
  if (img.url.startsWith("/uploads/")) { try { unlinkSync(path.join(UPLOAD_DIR, path.basename(img.url))); } catch { /* already gone */ } }
  await logActivity(req, "product.image_delete", "product", img.productId, img.url); res.json({ ok: true });
}));

// ---------- inventory ----------
admin.get("/inventory", requireAdmin("inventory:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const vs = await db.productVariant.findMany({ where: { ...(q ? { OR: [{ sku: { contains: q } }, { product: { name: { contains: q } } }] } : {}), ...(req.query.tracked === "1" ? { trackStock: true } : {}), ...(req.query.low === "1" ? { trackStock: true } : {}) },
    include: { product: { select: { name: true, status: true } } }, orderBy: [{ productId: "asc" }, { id: "asc" }] });
  const list = vs.filter(v => req.query.low !== "1" || v.stock <= v.lowStockAt);
  res.json({ variants: list.map(v => ({ id: v.id, sku: v.sku, product: v.product.name, productStatus: v.product.status, size: v.sizeLabel, colour: v.colourKey, active: v.active, trackStock: v.trackStock, stock: v.stock, lowStockAt: v.lowStockAt })) });
}));
admin.post("/inventory/:id/adjust", requireAdmin("inventory:write"), h(async (req, res) => {
  const b = parse(z.object({ mode: z.enum(["add", "remove", "set"]).optional(), qty: z.coerce.number().int().min(0).max(1e7).optional(), note: z.string().trim().max(200).optional().default(""),
    trackStock: z.boolean().optional(), lowStockAt: z.coerce.number().int().min(0).max(1e7).optional() }), req.body);
  const v = await db.productVariant.findUnique({ where: { id: id(req) } }); if (!v) throw notFound("Variant not found");
  const r = await db.$transaction(async tx => {
    let stock = v.stock, delta = 0;
    if (b.mode && b.qty != null) {
      if (b.mode !== "set" && !b.qty) throw bad("Enter how many pieces.");
      if (b.mode === "set" || b.mode === "add" || b.mode === "remove") { if (!b.note && b.mode !== "add") throw bad("Please add a short reason for this change."); }
      stock = b.mode === "set" ? b.qty : b.mode === "add" ? v.stock + b.qty : v.stock - b.qty;
      if (stock < 0) throw bad(`Only ${v.stock} pieces in stock — you can't remove ${b.qty}.`);
      delta = stock - v.stock;
    }
    const nv = await tx.productVariant.update({ where: { id: v.id }, data: { stock, ...(b.trackStock != null ? { trackStock: b.trackStock } : {}), ...(b.lowStockAt != null ? { lowStockAt: b.lowStockAt } : {}) } });
    if (delta) await tx.inventoryTransaction.create({ data: { variantId: v.id, delta, stockAfter: stock, reason: b.mode === "add" ? "RESTOCK" : "ADJUSTMENT", note: b.note, adminId: req.user.id } });
    return nv;
  });
  await logActivity(req, "inventory.adjust", "variant", v.id, { sku: v.sku, from: v.stock, to: r.stock, track: r.trackStock, note: b.note });
  res.json({ variant: r });
}));
admin.get("/inventory/:id/history", requireAdmin("inventory:read"), h(async (req, res) => {
  res.json({ history: await db.inventoryTransaction.findMany({ where: { variantId: id(req) }, orderBy: { createdAt: "desc" }, take: 200 }) });
}));
admin.get("/inventory/export.csv", requireAdmin("inventory:read"), h(async (req, res) => {
  const vs = await db.productVariant.findMany({ include: { product: true }, orderBy: [{ productId: "asc" }, { id: "asc" }] });
  await logActivity(req, "inventory.export", "variant");
  sendCsv(res, "inventory.csv", [["sku", "product", "size", "colour", "active", "track_stock", "stock", "low_stock_at"], ...vs.map(v => [v.sku, v.product.name, v.sizeLabel, v.colourKey, v.active ? 1 : 0, v.trackStock ? 1 : 0, v.stock, v.lowStockAt])]);
}));
/* CSV import: columns sku, stock[, track_stock, low_stock_at] — validated in full before anything changes */
admin.post("/inventory/import", requireAdmin("inventory:write"), h(async (req, res) => {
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
    plan.push({ v, q, t: iT >= 0 && r[iT] !== "" ? r[iT] === "1" || /^true|yes$/i.test(r[iT]) : undefined, l: iL >= 0 && r[iL] !== "" ? Math.max(0, parseInt(r[iL]) || 0) : undefined });
  }
  if (errors.length) throw bad(`Nothing was changed. ${errors.length} problem(s): ${errors.slice(0, 5).join("; ")}`);
  await db.$transaction(async tx => { for (const { v, q, t, l } of plan) {
    await tx.productVariant.update({ where: { id: v.id }, data: { stock: q, ...(t != null ? { trackStock: t } : {}), ...(l != null ? { lowStockAt: l } : {}) } });
    if (q !== v.stock) await tx.inventoryTransaction.create({ data: { variantId: v.id, delta: q - v.stock, stockAfter: q, reason: "IMPORT", note: "CSV import", adminId: req.user.id } });
  } });
  await logActivity(req, "inventory.import", "variant", "", `${plan.length} rows`); res.json({ updated: plan.length });
}));

// ---------- orders ----------
const orderList = o => ({ id: o.id, number: o.number, customer: o.user?.name || "", email: o.email, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
  total: o.totalPaise / 100, items: o._count?.items ?? o.items?.length, placedAt: o.placedAt, containsSample: o.containsSample, invoice: o.invoice?.number || null });
function orderWhere(q) {
  const w = {};
  if (q.status) w.status = String(q.status);
  if (q.payment) w.paymentStatus = String(q.payment);
  if (q.q) w.OR = [{ number: { contains: String(q.q) } }, { email: { contains: String(q.q).toLowerCase() } }, { user: { name: { contains: String(q.q) } } }];
  if (q.from || q.to) { const r = range(q); w.placedAt = { gte: r.from, lte: r.to }; }
  return w;
}
admin.get("/orders", requireAdmin("orders:read"), h(async (req, res) => {
  const page = Math.max(1, +req.query.page || 1), where = orderWhere(req.query);
  const [total, os] = await Promise.all([db.order.count({ where }), db.order.findMany({ where, include: { user: true, invoice: true, _count: { select: { items: true } } }, orderBy: { placedAt: "desc" }, skip: (page - 1) * 25, take: 25 })]);
  res.json({ orders: os.map(orderList), total, page, pages: Math.max(1, Math.ceil(total / 25)) });
}));
admin.get("/orders/export.csv", requireAdmin("orders:read"), h(async (req, res) => {
  const os = await db.order.findMany({ where: orderWhere(req.query), include: { user: true, items: true, invoice: true }, orderBy: { placedAt: "desc" } });
  await logActivity(req, "orders.export", "order", "", `${os.length} orders`);
  sendCsv(res, "orders.csv", [["order", "placed_at", "customer", "email", "status", "payment_method", "payment_status", "items", "total_inr", "sample_prices", "invoice", "ship_city", "ship_state", "ship_pincode"],
    ...os.map(o => { const a = JSON.parse(o.shippingAddress); return [o.number, o.placedAt.toISOString(), o.user.name, o.email, o.status, o.paymentMethod, o.paymentStatus, o.items.reduce((s, i) => s + i.qty, 0), (o.totalPaise / 100).toFixed(2), o.containsSample ? 1 : 0, o.invoice?.number || "", a.city, a.state, a.pincode]; })]);
}));
admin.get("/orders/:id", requireAdmin("orders:read"), h(async (req, res) => {
  const o = await db.order.findUnique({ where: { id: id(req) }, include: { user: true, items: true, history: { orderBy: { createdAt: "asc" } }, notes: { orderBy: { createdAt: "desc" } }, payments: true, invoice: true } });
  if (!o) throw notFound("Order not found");
  const admins = Object.fromEntries((await db.user.findMany({ where: { role: { in: ADMIN_ROLES } } })).map(u => [u.id, u.name || u.email]));
  res.json({ order: { ...orderList(o), subtotal: o.subtotalPaise / 100, shipping: o.shippingPaise / 100, customerId: o.userId, phone: o.user.phone,
    shippingAddress: JSON.parse(o.shippingAddress), billingAddress: JSON.parse(o.billingAddress), gstin: o.customerGstin, note: o.customerNote,
    tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl }, next: allowedNext(o.status),
    items: o.items.map(i => ({ name: i.productName, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty, unit: i.unitPricePaise / 100, total: i.lineTotalPaise / 100, sample: i.priceIsSample, hsn: i.hsnCode, gst: i.gstRatePct })),
    history: o.history.map(x => ({ status: x.status, note: x.note, at: x.createdAt, by: x.adminId ? admins[x.adminId] : null })),
    notes: o.notes.map(n => ({ id: n.id, body: n.body, at: n.createdAt, by: admins[n.adminId] })),
    payments: o.payments.map(p => ({ method: p.method, provider: p.provider, providerPaymentId: p.providerPaymentId, amount: p.amountPaise / 100, status: p.status, at: p.createdAt })),
    invoice: o.invoice ? { id: o.invoice.id, number: o.invoice.number, issuedAt: o.invoice.issuedAt, sentAt: o.invoice.sentAt, sentTo: o.invoice.sentTo, emailStatus: o.invoice.emailStatus } : null } });
}));
admin.post("/orders/:id/status", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ status: z.enum(STATUSES), note: z.string().trim().max(500).optional() }), req.body);
  const r = await changeStatus(id(req), b.status, b.note, req.user.id);
  await logActivity(req, "order.status", "order", id(req), b); res.json({ ok: true, status: r.status, emailStatus: r.emailStatus });
}));
admin.post("/orders/:id/payment", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ paymentStatus: z.enum(PAY_STATUSES), note: z.string().trim().max(200).optional() }), req.body);
  const o = await db.order.findUnique({ where: { id: id(req) } }); if (!o) throw notFound("Order not found");
  await db.$transaction([db.order.update({ where: { id: o.id }, data: { paymentStatus: b.paymentStatus } }),
    db.orderStatusHistory.create({ data: { orderId: o.id, status: o.status, note: `Payment marked ${b.paymentStatus.toLowerCase()}${b.note ? ": " + b.note : ""}`, adminId: req.user.id } })]);
  await logActivity(req, "order.payment", "order", o.id, b); res.json({ ok: true });
}));
admin.post("/orders/:id/notes", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ body: z.string().trim().min(1, "Write a note first.").max(2000) }), req.body);
  if (!(await db.order.findUnique({ where: { id: id(req) } }))) throw notFound("Order not found");
  const n = await db.orderNote.create({ data: { orderId: id(req), adminId: req.user.id, body: b.body } });
  await logActivity(req, "order.note", "order", id(req)); res.status(201).json({ note: n });
}));
admin.put("/orders/:id/tracking", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ carrier: z.string().trim().max(60).default(""), number: z.string().trim().max(80).default(""), url: z.string().trim().max(300).refine(v => !v || /^https?:\/\//.test(v), "Tracking link must start with https://").default("") }), req.body);
  await db.order.update({ where: { id: id(req) }, data: { trackingCarrier: b.carrier, trackingNumber: b.number, trackingUrl: b.url } });
  await logActivity(req, "order.tracking", "order", id(req), b); res.json({ ok: true });
}));

// ---------- invoices ----------
admin.post("/orders/:id/invoice", requireAdmin("invoices:write"), h(async (req, res) => {
  const o = await db.order.findUnique({ where: { id: id(req) }, include: { invoice: true } }); if (!o) throw notFound("Order not found");
  if (o.invoice) return res.json({ invoice: o.invoice, existed: true });
  if (o.status === "CANCELLED") throw bad("Cancelled orders don't get an invoice.");
  const inv = await issueInvoice(o.id); await logActivity(req, "invoice.issue", "invoice", inv.id, inv.number);
  res.status(201).json({ invoice: inv });
}));
admin.get("/invoices", requireAdmin("invoices:read"), h(async (req, res) => {
  const w = {}; if (req.query.from || req.query.to) { const r = range(req.query); w.issuedAt = { gte: r.from, lte: r.to }; }
  const inv = await db.invoice.findMany({ where: w, include: { order: true }, orderBy: { id: "desc" }, take: 500 });
  res.json({ invoices: inv.map(i => ({ id: i.id, number: i.number, orderId: i.orderId, order: i.order.number, email: i.order.email, total: i.order.totalPaise / 100, issuedAt: i.issuedAt, sentAt: i.sentAt, sentTo: i.sentTo, emailStatus: i.emailStatus })) });
}));
admin.get("/invoices/:id/pdf", requireAdmin("invoices:read"), h(async (req, res) => {
  const inv = await db.invoice.findUnique({ where: { id: id(req) } }); if (!inv) throw notFound("Invoice not found");
  res.type("application/pdf").set("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="${inv.number.replace(/\//g, "-")}.pdf"`).send(await invoicePdf(inv));
}));
admin.post("/invoices/:id/send", requireAdmin("invoices:write"), h(async (req, res) => {
  const b = parse(z.object({ to: z.string().trim().toLowerCase().email("Please enter a valid email address.") }), req.body);
  const inv = await db.invoice.findUnique({ where: { id: id(req) }, include: { order: true } }); if (!inv) throw notFound("Invoice not found");
  const pdf = await invoicePdf(inv);
  const r = await sendMail({ to: b.to, kind: "invoice", subject: `Invoice ${inv.number} for order ${inv.order.number} — HAWK`,
    html: layout(`Invoice ${inv.number}`, `<p>Please find attached the invoice for your order <b>${esc(inv.order.number)}</b>.</p>`), text: `Invoice ${inv.number} for order ${inv.order.number} is attached.`,
    attachments: [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] });
  await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: r.status, ...(r.status === "SENT" ? { sentAt: new Date(), sentTo: b.to } : {}) } });
  await logActivity(req, "invoice.send", "invoice", inv.id, { to: b.to, status: r.status });
  res.json({ status: r.status, error: r.error });
}));

// ---------- customers ----------
admin.get("/customers", requireAdmin("customers:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const us = await db.user.findMany({ where: { role: "CUSTOMER", ...(q ? { OR: [{ email: { contains: q.toLowerCase() } }, { name: { contains: q } }, { phone: { contains: q } }] } : {}) },
    include: { orders: { select: { totalPaise: true, status: true } } }, orderBy: { createdAt: "desc" }, take: 500 });
  res.json({ customers: us.map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, verified: !!u.emailVerifiedAt, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    orders: u.orders.length, spent: u.orders.filter(o => o.status !== "CANCELLED").reduce((s, o) => s + o.totalPaise, 0) / 100 })) });
}));
admin.get("/customers/:id", requireAdmin("customers:read"), h(async (req, res) => {
  const u = await db.user.findFirst({ where: { id: id(req), role: "CUSTOMER" }, include: { addresses: true, orders: { orderBy: { placedAt: "desc" }, include: { invoice: true, _count: { select: { items: true } } } } } });
  if (!u) throw notFound("Customer not found");
  res.json({ customer: { id: u.id, name: u.name, email: u.email, phone: u.phone, verified: !!u.emailVerifiedAt, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    addresses: u.addresses, orders: u.orders.map(o => orderList({ ...o, user: u })) } });
}));
admin.post("/customers/:id", requireAdmin("customers:write"), h(async (req, res) => {
  const b = parse(z.object({ disabled: z.boolean().optional(), verified: z.boolean().optional() }), req.body);
  const u = await db.user.findFirst({ where: { id: id(req), role: "CUSTOMER" } }); if (!u) throw notFound("Customer not found");
  await db.user.update({ where: { id: u.id }, data: { ...(b.disabled != null ? { disabled: b.disabled } : {}), ...(b.verified != null ? { emailVerifiedAt: b.verified ? u.emailVerifiedAt || new Date() : null } : {}) } });
  if (b.disabled) await dropSessions(u.id);
  await logActivity(req, "customer.update", "user", u.id, b); res.json({ ok: true });
}));

// ---------- reports ----------
admin.get("/reports", requireAdmin("reports"), h(async (req, res) => {
  const { from, to } = range(req.query);
  const os = await db.order.findMany({ where: { placedAt: { gte: from, lte: to } }, include: { items: true } });
  const live = os.filter(o => o.status !== "CANCELLED");
  const byDay = {}; for (const o of live) { const d = o.placedAt.toISOString().slice(0, 10); (byDay[d] ||= { orders: 0, revenue: 0 }); byDay[d].orders++; byDay[d].revenue += o.totalPaise / 100; }
  const prods = {}; for (const o of live) for (const i of o.items) { const k = i.productName; (prods[k] ||= { name: k, qty: 0, revenue: 0 }); prods[k].qty += i.qty; prods[k].revenue += i.lineTotalPaise / 100; }
  const count = (arr, k) => arr.reduce((m, o) => (m[o[k]] = (m[o[k]] || 0) + 1, m), {});
  const revenue = live.reduce((s, o) => s + o.totalPaise, 0) / 100, paid = live.filter(o => o.paymentStatus === "PAID").reduce((s, o) => s + o.totalPaise, 0) / 100;
  const days = []; for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 864e5)) { const k = d.toISOString().slice(0, 10); days.push({ day: k, ...(byDay[k] || { orders: 0, revenue: 0 }) }); }
  res.json({ from, to, orders: live.length, cancelled: os.length - live.length, revenue, paid, avgOrder: live.length ? revenue / live.length : 0,
    newCustomers: await db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: from, lte: to } } }),
    byDay: days, byStatus: count(os, "status"), byPayment: count(live, "paymentMethod"), topProducts: Object.values(prods).sort((a, b) => b.revenue - a.revenue).slice(0, 10) });
}));

// ---------- settings ----------
const settingSchemas = {
  business: z.object({ legalName: z.string().trim().min(2).max(120), brand: z.string().trim().max(120), address: z.string().trim().max(400), phone: z.string().trim().max(40), email: z.string().trim().max(120),
    gstin: z.string().trim().toUpperCase().refine(v => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "That GSTIN doesn't look right."), state: z.string().trim().max(60), stateCode: z.string().trim().max(4) }),
  payments: z.object({ COD: z.object({ enabled: z.boolean(), label: z.string().max(80) }), BANK_TRANSFER: z.object({ enabled: z.boolean(), label: z.string().max(80), details: z.string().max(1000) }),
    RAZORPAY: z.object({ enabled: z.boolean(), label: z.string().max(80) }) }),
  orders: z.object({ requireVerifiedEmail: z.boolean(), shippingNote: z.string().max(500), pendingPaymentHoldHours: z.coerce.number().int().min(1).max(168), invoicePrefix: z.string().trim().regex(/^[A-Z0-9-]{1,12}$/, "Invoice prefix: up to 12 capital letters, digits or dashes.") }),
};
admin.get("/settings", requireAdmin("settings:read"), h(async (_req, res) => {
  const out = {}; for (const k of Object.keys(settingSchemas)) out[k] = await getSetting(k);
  res.json({ settings: out, env: { smtp: smtpConfigured(), mailFrom: process.env.MAIL_FROM || "", razorpay: razorpayConfigured(), razorpayWebhook: !!process.env.RAZORPAY_WEBHOOK_SECRET, publicUrl: process.env.PUBLIC_URL || "" } });
}));
admin.put("/settings/:key", requireAdmin("settings:write"), h(async (req, res) => {
  const s = settingSchemas[req.params.key]; if (!s) throw notFound("Unknown setting");
  const v = parse(s, req.body);
  if (req.params.key === "payments" && v.BANK_TRANSFER.enabled && !v.BANK_TRANSFER.details.trim()) throw bad("Add the bank account details customers should pay to, or keep bank transfer switched off.");
  if (req.params.key === "payments" && v.RAZORPAY.enabled && !razorpayConfigured()) throw bad("Razorpay keys are not set on the server (.env). It can't be switched on yet.");
  await setSetting(req.params.key, v); await logActivity(req, "settings.update", "setting", req.params.key);
  res.json({ ok: true, value: v });
}));

// ---------- logs & admin users ----------
admin.get("/emails", requireAdmin("emails:read"), h(async (_req, res) => res.json({ smtp: smtpConfigured(), emails: await db.emailLog.findMany({ orderBy: { id: "desc" }, take: 200 }) })));
admin.get("/activity", requireAdmin("activity:read"), h(async (_req, res) => {
  const rows = await db.adminActivityLog.findMany({ orderBy: { id: "desc" }, take: 300, include: { admin: { select: { email: true, name: true } } } });
  res.json({ activity: rows.map(r => ({ id: r.id, at: r.createdAt, by: r.admin?.email || "", action: r.action, entity: r.entity, entityId: r.entityId, details: r.details, ip: r.ip })) });
}));
admin.get("/users", requireAdmin("users:manage"), h(async (_req, res) => res.json({ users: (await db.user.findMany({ where: { role: { in: ADMIN_ROLES } }, orderBy: { id: "asc" } })).map(u => ({ ...publicUser(u), disabled: u.disabled, lastLoginAt: u.lastLoginAt })) })));
admin.post("/users", requireAdmin("users:manage"), h(async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email("Please enter a valid email address."), name: z.string().trim().max(80).default(""), role: z.enum(["STAFF", "MANAGER", "SUPER_ADMIN"]), password: z.string().refine(okPassword, PASSWORD_RULE) }), req.body);
  if (await db.user.findUnique({ where: { email: b.email } })) throw bad("An account with this email already exists.");
  const u = await db.user.create({ data: { email: b.email, name: b.name, role: b.role, passwordHash: await hashPassword(b.password), mustChangePassword: true, emailVerifiedAt: new Date() } });
  await logActivity(req, "admin_user.create", "user", u.id, { email: b.email, role: b.role }); res.status(201).json({ user: publicUser(u) });
}));
admin.post("/users/:id", requireAdmin("users:manage"), h(async (req, res) => {
  const b = parse(z.object({ disabled: z.boolean().optional(), role: z.enum(["STAFF", "MANAGER", "SUPER_ADMIN"]).optional() }), req.body);
  if (id(req) === req.user.id) throw bad("You can't change your own account here.");
  const u = await db.user.findFirst({ where: { id: id(req), role: { in: ADMIN_ROLES } } }); if (!u) throw notFound();
  await db.user.update({ where: { id: u.id }, data: b }); if (b.disabled) await dropSessions(u.id);
  await logActivity(req, "admin_user.update", "user", u.id, b); res.json({ ok: true });
}));
