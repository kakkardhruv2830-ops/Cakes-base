// Cake-base printing (owner, 21 Dec 2026): customer upload and saved designs (/api/...), and the
// admin's artwork files, approval and print settings (/api/admin/...).
import { Router } from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { bad, db, h, HttpError, logActivity, notFound, parse, setSetting } from "../core.js";
import { loadAdmin, loadCustomer, requireAdmin } from "../auth.js";
import { productInclude, publicProduct } from "../catalog.js";
import { isLightArt, printPdf } from "../artwork.js";
import { artPath, CUSTOM_DEFAULTS, CUSTOM_DIR, CUSTOM_PRODUCTS, customSettings, extOf, EXT_OK, fitted, INK_NAME, inkscapePath, INKS, METHOD_NAME,
  newArtId, placement, previewImage, printFile, processArtwork, sniff } from "../artwork.js";

export const customize = Router();
customize.use(loadCustomer);

/* fonts offered for custom text (the browser draws them; the names are checked here) */
export const FONTS = ["Poppins", "Montserrat", "Playfair Display", "Cormorant Garamond", "Cinzel", "Great Vibes", "Libre Baskerville", "Bodoni Moda"];

const uploadLimit = rateLimit({ windowMs: 15 * 6e4, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: "Too many uploads from this connection. Please wait a few minutes and try again." } });
const designLimit = rateLimit({ windowMs: 15 * 6e4, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: "Too many designs saved. Please wait a few minutes and try again." } });
const idOk = s => typeof s === "string" && /^[\w-]{16,40}$/.test(s);

async function customProducts() {
  const ps = await db.product.findMany({ where: { slug: { in: CUSTOM_PRODUCTS }, status: "PUBLISHED", logoPrint: true }, include: productInclude });
  return CUSTOM_PRODUCTS.map(s => ps.find(p => p.slug === s)).filter(Boolean);
}

/* everything the design page needs: bases, print positions per colour and size, limits */
customize.get("/customize/config", h(async (_req, res) => {
  const cfg = await customSettings(), ps = await customProducts();
  res.json({
    maxUploadMb: cfg.maxUploadMb, minTextMm: cfg.minTextMm, printWmm: cfg.printWmm, printHmm: cfg.printHmm, inks: INKS, fonts: FONTS,
    cdr: !!inkscapePath(),
    products: ps.map(p => {
      const pub = publicProduct(p), colours = p.colours.map(c => c.colourKey).filter(c => INKS[c]);
      const places = {};
      for (const c of colours) { places[c] = {}; for (const s of p.sizes) { const pl = placement(cfg, p.slug, c, s.label); if (pl) places[c][s.label] = pl; } }
      return { id: p.slug, name: pub.name, colours, sizes: p.sizes.map(s => [s.label, s.sub || ""]), places };
    }),
  });
}));

/* ---------- artwork upload ---------- */
const artOut = a => ({ id: a.id, name: a.originalName, ext: a.ext, source: a.source, status: a.status, note: a.statusNote, pages: a.pages, page: a.page,
  width: a.widthPx, height: a.heightPx, ar: a.widthPx && a.heightPx ? a.widthPx / a.heightPx : null,
  clean: a.status === "READY" ? `api/artwork/${a.id}/clean.png?v=${a.page}` : "", mask: a.status === "READY" ? `api/artwork/${a.id}/mask.png?v=${a.page}` : "", render: a.status === "READY" ? `api/artwork/${a.id}/render.png?v=${a.page}` : "" });

customize.post("/artwork", uploadLimit, h(async (req, res) => {
  const cfg = await customSettings(), maxB = Math.round(cfg.maxUploadMb * 1024 * 1024);
  await new Promise((ok, fail) => multer({ storage: multer.memoryStorage(), limits: { fileSize: maxB, files: 1, fields: 4 } }).single("file")(req, res,
    e => (e ? fail(e.code === "LIMIT_FILE_SIZE" ? bad(`That file is over ${cfg.maxUploadMb} MB. Please upload a smaller file.`) : bad("The file couldn't be uploaded. Please try again.")) : ok())));
  const f = req.file; if (!f) throw bad("Please choose a file.");
  const source = req.body?.source === "TEXT" ? "TEXT" : "UPLOAD";
  const claimed = extOf(f.originalname), real = sniff(f.buffer);
  let ext = real === "zip" && claimed === "cdr" ? "cdr" : real;
  if (!ext || !EXT_OK.includes(ext)) throw bad("Please upload a PNG, JPG, WebP, SVG, PDF or CorelDRAW (CDR) file.");
  if (source === "TEXT" && ext !== "png") throw bad("Text artwork must be a PNG.");
  if (claimed === "cdr" && ext !== "cdr") throw bad("This file isn't a CorelDRAW file. Please check it and try again.");
  const id = newArtId();
  let r;
  try { r = await processArtwork(id, f.buffer, ext, 1); }
  catch (e) { if (e.status === 503) throw e; r = { status: "FAILED", note: e.message?.startsWith("We couldn't") || e.message?.startsWith("This SVG") ? e.message : "This file couldn't be read. Please check it or export it again as PNG or PDF.", pages: 1, page: 1 }; }
  const a = await db.artwork.create({ data: { id, userId: req.user?.id ?? null, source, originalName: String(f.originalname || "logo").slice(0, 160), ext, bytes: f.size,
    status: r.status, statusNote: r.note || "", pages: r.pages || 1, page: r.page || 1, widthPx: r.width || 0, heightPx: r.height || 0,
    approval: r.status === "MANUAL" || cfg.manualApproval ? "PENDING" : "AUTO" } });
  res.status(r.status === "FAILED" ? 422 : 200).json({ artwork: artOut(a), ...(r.status === "FAILED" ? { error: a.statusNote } : {}) });
}));

/* multipage PDF: draw another page */
customize.post("/artwork/:id/page", uploadLimit, h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const a = await db.artwork.findUnique({ where: { id: req.params.id } }); if (!a || a.ext !== "pdf") throw notFound();
  const page = parse(z.object({ page: z.coerce.number().int().min(1).max(a.pages) }), req.body).page;
  const r = await processArtwork(a.id, readFileSync(artPath(a.id, "original.pdf")), "pdf", page).catch(e => { if (e.status === 503) throw e; return { status: "FAILED", note: e.message, page }; });
  const u = await db.artwork.update({ where: { id: a.id }, data: { status: r.status, statusNote: r.note || "", page: r.page || page, widthPx: r.width || 0, heightPx: r.height || 0 } });
  res.status(r.status === "FAILED" ? 422 : 200).json({ artwork: artOut(u), ...(r.status === "FAILED" ? { error: u.statusNote || "That page has no logo on it." } : {}) });
}));

/* the processed images (by unguessable id): background-removed logo and the one-colour mask */
customize.get("/artwork/:id/:file", h(async (req, res) => {
  const f = { "clean.png": "clean.png", "mask.png": "mask.png", "render.png": "render.png" }[req.params.file];
  if (!f || !idOk(req.params.id)) throw notFound();
  const p = artPath(req.params.id, f); if (!existsSync(p)) throw notFound();
  res.set({ "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" }).type("png").send(readFileSync(p));
}));

/* ---------- saved designs ---------- */
const design = z.object({
  product: z.string().max(100), size: z.string().max(40), colour: z.string().max(20), method: z.enum(["LOGO", "TEXT"]), ink: z.enum(["BLACK", "GOLD"]),
  artworkId: z.string().max(40), text1: z.string().trim().max(40).default(""), text2: z.string().trim().max(40).default(""),
  font: z.string().max(40).default(""), bold: z.boolean().default(false), textCase: z.enum(["ORIGINAL", "UPPER", "LOWER"]).default("ORIGINAL"),
  confirm: z.literal(true, { error: "Please confirm that the artwork and preview are correct." }),
});
export function customView(c, a) {
  return { id: c.id, product: c.productSlug, size: c.sizeLabel, colour: c.colourKey, method: c.method, methodName: METHOD_NAME[c.method], ink: c.ink, inkName: INK_NAME[c.ink],
    text1: c.text1, text2: c.text2, font: c.font, bold: c.bold, textCase: c.textCase, printWmm: c.printWmm, printHmm: c.printHmm, position: c.position,
    artwork: a ? { id: a.id, name: a.originalName, ext: a.ext, status: a.status, note: a.statusNote, page: a.page, pages: a.pages, approval: a.approval } : null,
    preview: `api/customizations/${c.id}/preview.png` };
}
customize.post("/customizations", designLimit, h(async (req, res) => {
  const b = parse(design, req.body), cfg = await customSettings();
  const p = (await customProducts()).find(x => x.slug === b.product); if (!p) throw bad("Printing isn't offered on this product.");
  if (!p.sizes.some(s => s.label === b.size)) throw bad("Please choose a size.");
  if (!p.colours.some(c => c.colourKey === b.colour) || !INKS[b.colour]) throw bad("Please choose a base colour.");
  if (!INKS[b.colour].includes(b.ink)) throw bad(`${b.colour[0].toUpperCase() + b.colour.slice(1)} bases print in ${INKS[b.colour].map(i => INK_NAME[i].toLowerCase()).join(" or ")} only.`);
  if (b.method === "TEXT") {
    if (!b.text1) throw bad("Please type your text.");
    if (!FONTS.includes(b.font)) throw bad("Please choose a font.");
  }
  if (!idOk(b.artworkId)) throw bad("Please add your logo or text first.");
  const a = await db.artwork.findUnique({ where: { id: b.artworkId } });
  if (!a || a.status === "FAILED") throw bad("Please add your logo or text first.");
  if ((b.method === "TEXT") !== (a.source === "TEXT")) throw bad("Please add your logo or text again.");
  if (a.userId && req.user?.id !== a.userId) throw bad("Please upload your logo again.");
  const pl = placement(cfg, p.slug, b.colour, b.size), ar = a.widthPx && a.heightPx ? a.widthPx / a.heightPx : null, f = fitted(pl, ar);
  const id = newArtId();
  const mask = a.status === "READY" ? readFileSync(artPath(a.id, "mask.png")) : null;
  writeFileSync(path.join(CUSTOM_DIR, `${id}.png`), await previewImage(pl, mask, b.ink, ar, 900));
  const c = await db.customization.create({ data: { id, userId: req.user?.id ?? null, productSlug: p.slug, sizeLabel: b.size, colourKey: b.colour, method: b.method, ink: b.ink, artworkId: a.id,
    text1: b.method === "TEXT" ? b.text1 : "", text2: b.method === "TEXT" ? b.text2 : "", font: b.method === "TEXT" ? b.font : "", bold: b.method === "TEXT" && b.bold, textCase: b.textCase,
    printWmm: f.wMm, printHmm: f.hMm, position: pl.position } });
  res.json({ customization: customView(c, a) });
}));
customize.get("/customizations/:id", h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const c = await db.customization.findUnique({ where: { id: req.params.id }, include: { artwork: true } }); if (!c) throw notFound();
  res.json({ customization: customView(c, c.artwork) });
}));
customize.get("/customizations/:id/preview.png", h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const p = path.join(CUSTOM_DIR, `${req.params.id}.png`); if (!existsSync(p)) throw notFound();
  res.set({ "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" }).type("png").send(readFileSync(p));
}));

/* the saved designs a cart or order refers to, checked against its product, size and colour */
export async function designsFor(lines) {
  const ids = [...new Set(lines.map(l => l.customId).filter(idOk))];
  const cs = ids.length ? await db.customization.findMany({ where: { id: { in: ids } }, include: { artwork: true } }) : [];
  return Object.fromEntries(cs.map(c => [c.id, c]));
}

/* ---------- admin ---------- */
/* is the artwork light (white)? read once from its background-removed file */
const lightCache = new Map();
async function lightOf(a) {
  if (!a || a.status !== "READY") return false;
  if (!lightCache.has(a.id)) { const f = artPath(a.id, "clean.png"); lightCache.set(a.id, existsSync(f) ? await isLightArt(readFileSync(f)).catch(() => false) : false); }
  return lightCache.get(a.id);
}
/* what the order page needs to show a printed line's artwork row: never file paths, only what exists */
export async function artSummaries(ids) {
  if (!ids.length) return {};
  const cs = await db.customization.findMany({ where: { id: { in: ids } }, include: { artwork: true } });
  const out = {};
  for (const c of cs) {
    const a = c.artwork, ready = a?.status === "READY";
    out[c.id] = { method: c.method, ink: c.ink, inkName: INK_NAME[c.ink], wMm: c.printWmm, hMm: c.printHmm, position: c.position, text1: c.text1, text2: c.text2, font: c.font,
      artwork: a ? { name: a.originalName, ext: a.ext, source: a.source, status: a.status, note: a.statusNote, approval: a.approval, pages: a.pages, page: a.page } : null,
      ready, light: await lightOf(a), preview: existsSync(path.join(CUSTOM_DIR, `${c.id}.png`)) };
  }
  return out;
}
export const customizeAdmin = Router();

const sendFile = (res, file, name, type) => { if (!existsSync(file)) throw notFound("That file isn't available."); res.set({ "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "_")}"`, "X-Content-Type-Options": "nosniff" }).type(type).send(readFileSync(file)); };
const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "application/octet-stream", pdf: "application/pdf", cdr: "application/octet-stream" };
customizeAdmin.get("/customizations/:id", loadAdmin, requireAdmin("orders:read"), h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const c = await db.customization.findUnique({ where: { id: req.params.id }, include: { artwork: true } }); if (!c) throw notFound();
  res.json({ customization: { ...customView(c, c.artwork), artwork: c.artwork && { ...customView(c, c.artwork).artwork, approvalNote: c.artwork.approvalNote, bytes: c.artwork.bytes, source: c.artwork.source } } });
}));
/* original / background removed / print file / preview */
customizeAdmin.get("/customizations/:id/file/:kind", loadAdmin, requireAdmin("orders:read"), h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const c = await db.customization.findUnique({ where: { id: req.params.id }, include: { artwork: true } }); if (!c) throw notFound();
  const a = c.artwork, base = `${c.id.slice(0, 8)}-${c.productSlug}`;
  switch (req.params.kind) {
    case "preview": return sendFile(res, path.join(CUSTOM_DIR, `${c.id}.png`), `${base}-preview.png`, "png");
    case "original": if (!a) throw notFound(); return sendFile(res, artPath(a.id, `original.${a.ext}`), a.source === "TEXT" ? `${base}-text.png` : a.originalName || `${base}-original.${a.ext}`, TYPES[a.ext]);
    case "clean": if (!a) throw notFound(); return sendFile(res, artPath(a.id, "clean.png"), `${base}-background-removed.png`, "png");
    case "png": case "pdf": case "proof": {
      if (!a || a.status !== "READY" || !existsSync(artPath(a.id, "mask.png"))) throw bad("There is no production file yet: this artwork needs manual review. Download the original file instead.");
      const mask = readFileSync(artPath(a.id, "mask.png")), size = `${c.printWmm}x${c.printHmm}mm`;
      if (req.params.kind === "png") return res.set({ "Content-Disposition": `attachment; filename="${base}-transparent-${c.ink.toLowerCase()}-${size}.png"` }).type("png").send(await printFile(mask, c.ink, c.printWmm));
      if (req.params.kind === "proof" && !(await lightOf(a))) throw bad("The white-on-black proof is only for light (white) artwork.");
      const proof = req.params.kind === "proof";
      const pdf = await printPdf(mask, c.ink, c.printWmm, c.printHmm, { proof, title: `${proof ? "Proof (not for production)" : "Print file"} · ${c.productSlug} · ${size}` });
      return res.set({ "Content-Disposition": `attachment; filename="${base}-${proof ? "proof-white-on-black" : `clean-${c.ink.toLowerCase()}`}-${size}.pdf"` }).type("pdf").send(pdf);
    }
    case "print": {
      if (!a || a.status !== "READY") throw bad("There is no print file yet: the artwork needs manual review.");
      res.set({ "Content-Disposition": `attachment; filename="${base}-print-${c.ink.toLowerCase()}-${c.printWmm}x${c.printHmm}mm.png"` }).type("png").send(await printFile(readFileSync(artPath(a.id, "mask.png")), c.ink, c.printWmm));
      return;
    }
    default: throw notFound();
  }
}));
customizeAdmin.post("/artwork/:id/approval", loadAdmin, requireAdmin("orders:write"), h(async (req, res) => {
  if (!idOk(req.params.id)) throw notFound();
  const b = parse(z.object({ approval: z.enum(["PENDING", "APPROVED", "REJECTED"]), note: z.string().trim().max(500).default("") }), req.body);
  const a = await db.artwork.update({ where: { id: req.params.id }, data: { approval: b.approval, approvalNote: b.note, approvedAt: b.approval === "APPROVED" ? new Date() : null } }).catch(() => null);
  if (!a) throw notFound();
  await logActivity(req, "artwork.approval", "artwork", a.id, b); res.json({ ok: true, approval: a.approval });
}));
const num = (lo, hi) => z.coerce.number().min(lo).max(hi);
customizeAdmin.get("/customize-settings", loadAdmin, requireAdmin("settings:read"), h(async (_req, res) => res.json({ settings: await customSettings(), defaults: CUSTOM_DEFAULTS, cdr: !!inkscapePath() })));
customizeAdmin.put("/customize-settings", loadAdmin, requireAdmin("settings:write"), h(async (req, res) => {
  const b = parse(z.object({ maxUploadMb: num(1, 50), printWmm: num(5, 120), printHmm: num(5, 120), edgeMarginMm: num(0, 40), minTextMm: num(.5, 10),
    thumbMaxWmm: num(5, 120).nullable(), thumbMaxHmm: num(5, 120).nullable(), manualApproval: z.boolean() }), req.body);
  await setSetting("customize", b); await logActivity(req, "settings.update", "setting", "customize");
  res.json({ ok: true, settings: await customSettings() });
}));
export { HttpError };
