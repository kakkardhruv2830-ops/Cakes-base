// Smaller copies of every product photo, made by the server: phones get a small file, large screens a sharp one.
// The photo itself is never changed: same shape, same colours, see-through parts stay. Copies are in DATA_DIR/img under a name
// made from the picture's content, so browsers can keep them for good; they can be made again at any time and are not backed up.
import crypto from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { changed } from "./cache.js";
import { DATA_DIR, db } from "./core.js";
import { alone } from "./jobs.js";

const SIZES = [320, 640, 960, 1280, 1600], IMG = path.join(DATA_DIR, "img"), ORIG = path.join(DATA_DIR, "private", "originals");
const FRONT = path.resolve(import.meta.dirname, "../../frontend"), ASSETS = [path.join(FRONT, "dist/assets"), path.join(FRONT, "public/assets")];
export const IMG_DIR = IMG;
/* photos on the home page that may not belong to a product (frontend/src/data.js: RANGE, CMP, TILTS) */
export const HOME_PHOTOS = ["hw-square-pair-foil", "hw-round-gold-foil", "hw-round-black-flat", "hw-handle-gold", "hw-square-gold-foil", "hw-pround-gold-front", "hw-prect-white-front", "hw-psquare-gold-front", "hw-ptri-black",
  "hw-drum-silver", "hw-drum-rosegold", "hw-drum-gold", "hw-kraft-open", "hw-kraft-closed", "hw-kraft-large", "hw-white-low-1", "hw-white-tall-lid", "hw-white-range", "hw-white-wide-1",
  "tilt-gold-round", "tilt-black-square", "tilt-gold-handle", "tilt-gold-square"];
sharp.concurrency(1); sharp.cache({ memory: 40, files: 0, items: 50 });      // shared hosting: one picture at a time, little memory

/* a photo reference → its file: "/uploads/x.webp" or a bare catalogue name */
const fileOf = url => url.startsWith("/uploads/") ? path.join(DATA_DIR, "uploads", path.basename(url)) : /^[\w-]+(\/[\w-]+)*$/.test(url) ? ASSETS.map(d => path.join(d, url + ".webp")).find(existsSync) : undefined;
/* /photo/<picture>/<what it shows>.webp (seo.js, photoPath) → the picture */
export const photoFile = (req, res) => { const f = fileOf(req.params[0]); return f && existsSync(f) ? res.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800").sendFile(f) : res.status(404).type("txt").send("Not found"); };
const copies = r => r.widths.split(",").filter(Boolean).flatMap(w => [`${r.hash}-${w}.webp`, ...(r.avif ? [`${r.hash}-${w}.avif`] : [])]);
const put = (name, buf) => { const t = path.join(IMG, `${name}.${process.pid}.tmp`); writeFileSync(t, buf); renameSync(t, path.join(IMG, name)); };
const drop = f => { try { unlinkSync(f); } catch { /* gone */ } };

async function make(url) {
  const file = fileOf(url); if (!file || !existsSync(file)) throw new Error("The photo file is missing on the server.");
  const buf = readFileSync(file), hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16), m = await sharp(buf, { failOn: "error" }).metadata();
  const [width, height] = m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height], webp = [], avif = [];
  for (const w of SIZES.filter(w => w < width)) {
    const small = await sharp(buf, { failOn: "error" }).rotate().resize({ width: w }).toColourspace("srgb").png({ compressionLevel: 1 }).toBuffer(), b = await sharp(small).webp({ quality: 80, alphaQuality: 100, effort: 5 }).toBuffer();
    if (b.length >= buf.length) continue;                              // no gain: the photo itself is used
    webp.push([w, b]); avif.push([w, await sharp(small).avif({ quality: 60, effort: 4 }).toBuffer()]);
  }
  const sum = l => l.reduce((s, [, b]) => s + b.length, 0), useAvif = avif.length > 0 && sum(avif) <= sum(webp) * .85;
  mkdirSync(IMG, { recursive: true });
  for (const [w, b] of webp) put(`${hash}-${w}.webp`, b);
  if (useAvif) for (const [w, b] of avif) put(`${hash}-${w}.avif`, b);
  return { hash, width, height, widths: webp.map(x => x[0]).join(","), avif: useAvif, sourceBytes: buf.length, savedBytes: webp.length ? Math.max(0, buf.length - (useAvif ? avif : webp)[0][1].length) : 0, status: "READY", error: "" };
}
/* every photo that visitors can see: products (also drafts, so they are ready when published), size/colour photos, home page */
export async function wantedPhotos() {
  const [a, b] = await Promise.all([db.productImage.findMany({ orderBy: { id: "desc" }, select: { url: true }, where: { product: { status: { not: "ARCHIVED" } } } }), db.productVariant.findMany({ select: { imageUrl: true }, where: { imageUrl: { not: "" } } })]);
  return [...new Set([...a.map(x => x.url), ...b.map(x => x.imageUrl), ...HOME_PHOTOS])].filter(u => u && !/^https?:/.test(u));
}
async function todo(only) {
  const urls = (await wantedPhotos()).filter(only || (() => true)), have = new Map((await db.photo.findMany()).map(r => [r.url, r]));
  return urls.filter(u => { const r = have.get(u); if (!r) return true; if (r.status === "FAILED") return false;
    const f = fileOf(u); return copies(r).some(c => !existsSync(path.join(IMG, c))) || (f && existsSync(f) && statSync(f).size !== r.sourceBytes); });
}
/* works through everything that is missing, one photo after the other; only one server process does it at a time */
export async function photoWork({ only, minutes = 15 } = {}) {
  let done = 0, failed = 0; const end = Date.now() + minutes * 6e4;
  const r = await alone("photos", async () => {
    const tried = new Set();
    /* newest first, and looked up again after each one: a photo uploaded meanwhile is next */
    for (let url; Date.now() < end && (url = (await todo(only)).find(u => !tried.has(u)));) {
      tried.add(url);
      const old = await db.photo.findUnique({ where: { url } }), data = await make(url).catch(e => ({ status: "FAILED", error: String(e.message).slice(0, 300) }));
      await db.photo.upsert({ where: { url }, update: data, create: { url, ...data } });
      if (old && data.hash && old.hash !== data.hash) await dropCopies(old);
      if (data.status === "READY") done++; else { failed++; console.error("photo", url, data.error); }
      if ((done + failed) % 10 === 0) await changed();
    }
  });
  if (done + failed) await changed();
  return { done, failed, skipped: !!r.skipped };
}
/* for the Website Health page */
export async function photoStatus() {
  const [waiting, rows] = await Promise.all([todo(), db.photo.findMany({ orderBy: { updatedAt: "desc" } })]), ready = rows.filter(r => r.status === "READY");
  return { ready: ready.length, waiting: waiting.length, savedBytes: ready.reduce((s, r) => s + r.savedBytes, 0), lastAt: ready[0]?.updatedAt ?? null, failed: rows.filter(r => r.status === "FAILED").slice(0, 20).map(r => ({ url: r.url, error: r.error, at: r.updatedAt })) };
}
/* in the background, so the admin does not wait: the given new photos, or everything that is missing.
   A photo itself is shown until its copies are ready. */
let running = false, next = null;
export function photosSoon(urls) {
  next = urls && next !== "all" ? [...(next || []), ...urls] : "all";
  if (running) return; running = true;
  (async () => { while (next) { const l = next; next = null; await photoWork(l === "all" ? {} : { only: u => l.includes(u) }).catch(e => console.error("photos", e.message)); } })().finally(() => { running = false; });
}
async function dropCopies(r) { if (r.hash && !(await db.photo.count({ where: { hash: r.hash, NOT: { url: r.url } } }))) for (const c of copies(r)) drop(path.join(IMG, c)); }
/* the original file as the admin uploaded it, kept privately in case better copies are wanted later */
export function keepOriginal(url, buf, format) { mkdirSync(ORIG, { recursive: true }); writeFileSync(path.join(ORIG, `${path.basename(url, ".webp")}.${format}`), buf); }
/* a photo that no product uses any more */
export async function forgetPhoto(url) {
  if (await db.productImage.count({ where: { url } }) || await db.productVariant.count({ where: { imageUrl: url } })) return false;
  const r = await db.photo.findUnique({ where: { url } });
  if (r) { await dropCopies(r); await db.photo.deleteMany({ where: { url } }); }
  if (url.startsWith("/uploads/") && existsSync(ORIG)) { const b = path.basename(url, ".webp"); for (const f of readdirSync(ORIG)) if (path.parse(f).name === b) drop(path.join(ORIG, f)); }
  return true;
}
/* photo → [width, height, name, [widths], AVIF?] for the shop */
export async function photoMap(urls) {
  const list = await db.photo.findMany({ where: { status: "READY", url: { in: [...new Set([...urls, ...HOME_PHOTOS])] } } });
  return Object.fromEntries(list.map(r => [r.url, [r.width, r.height, r.hash, r.widths.split(",").filter(Boolean).map(Number), r.avif ? 1 : 0]]));
}
