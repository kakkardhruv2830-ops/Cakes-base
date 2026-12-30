// Runs alone, after the other tests (npm run test:alone): they change the same records at the same moment.
// Every product photo gets smaller copies by itself: new uploads and old photos. Shape, colours and transparency stay as they are.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { sessionFor, skip, startSite } from "../helpers/site.js";

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(5).toString("hex");
let db, photos, site, owner, prod, DATA;
const noise = (w, h, a) => sharp(crypto.randomBytes(24 * 24 * 3), { raw: { width: 24, height: 24, channels: 3 } }).resize(w, h, { fit: "fill", kernel: "cubic" }).ensureAlpha(a);
before(async () => {
  if (skip) return;
  DATA = mkdtempSync(path.join(os.tmpdir(), "papyron-photos-")); process.env.DATA_DIR = DATA;
  ({ db } = await import("../../src/core.js")); photos = await import("../../src/photos.js"); site = await startSite({ DATA_DIR: DATA, PHOTO_JOBS: "0" }); owner = (await sessionFor(db)).headers;
  const cat = await db.category.create({ data: { slug: "p-" + rnd(), name: "Photos " + rnd(), label: "x" } });
  prod = await db.product.create({ data: { slug: "photo-" + rnd(), name: "Photo Board", categoryId: cat.id, status: "PUBLISHED", flatPricePaise: 1000, minQty: 1, sizes: { create: { label: "8" } }, colours: { create: { colourKey: "gold" } }, variants: { create: { sizeLabel: "8", colourKey: "gold", sku: "P-" + rnd() } } } });
});
after(async () => { if (skip) return; await db.product.update({ where: { id: prod.id }, data: { status: "ARCHIVED" } }); await db.photo.deleteMany({ where: { url: { startsWith: "/uploads/" } } }); await site.stop(); await db.$disconnect(); });
const send = async (buf, type = "image/jpeg") => { const f = new FormData(); f.set("photos", new Blob([buf], { type }), "x"); const r = await fetch(`${site.base}/api/admin/products/${prod.id}/images`, { method: "POST", body: f, headers: { ...owner, origin: site.base } }); return { status: r.status, body: await r.json() }; };
const row = async url => { for (let i = 0; i < 200; i++) { const r = await db.photo.findUnique({ where: { url } }); if (r) return r; await new Promise(r => setTimeout(r, 50)); } throw new Error("not processed"); };
const file = (r, w, ext = "webp") => path.join(DATA, "img", `${r.hash}-${w}.${ext}`);

it("a new upload gets all smaller sizes by itself: turned the right way, same shape, no hidden data, original kept", async () => {
  const jpg = await noise(1800, 1200, 1).removeAlpha().withMetadata({ orientation: 6, exif: { IFD0: { Copyright: "secret-place" } } }).jpeg({ quality: 90 }).toBuffer();
  const up = await send(jpg); assert.equal(up.status, 201, JSON.stringify(up.body)); const url = up.body.images[0].url, r = await row(url);
  assert.equal(r.status, "READY"); assert.deepEqual([r.width, r.height], [1067, 1600]); assert.equal(r.widths, "320,640,960");
  for (const w of [320, 640, 960]) { const b = readFileSync(file(r, w)), m = await sharp(b).metadata(); assert.equal(m.width, w); assert.ok(Math.abs(m.height / m.width - 1.5) < .01); assert.ok(!m.exif && !b.includes("secret-place")); }
  const keep = readdirSync(path.join(DATA, "private", "originals")); assert.equal(keep.length, 1); assert.ok(readFileSync(path.join(DATA, "private", "originals", keep[0])).equals(jpg));
});
it("the shop is told about the sizes, and they are served to be kept for a year", async () => {
  const { url } = await db.productImage.findFirst({ where: { productId: prod.id } }), r = await row(url), c = (await site.get("/api/catalog")).json();
  assert.deepEqual(c.photos[url], [r.width, r.height, r.hash, [320, 640, 960], r.avif ? 1 : 0]);
  const f = await site.get(`/img/${r.hash}-320.webp`); assert.equal(f.status, 200); assert.equal(f.headers["content-type"], "image/webp"); assert.match(f.headers["cache-control"], /31536000.*immutable/); assert.equal((await site.get("/img/none-320.webp")).status, 404);
});
it("see-through parts and colours stay; AVIF is used only when clearly smaller", async () => {
  const png = await sharp({ create: { width: 900, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: await sharp({ create: { width: 500, height: 300, channels: 4, background: { r: 208, g: 145, b: 18, alpha: 1 } } }).png().toBuffer(), left: 200, top: 150 }]).png().toBuffer();
  const up = await send(png, "image/png"), r = await row(up.body.images.at(-1).url);
  for (const ext of r.avif ? ["webp", "avif"] : ["webp"]) { const { data, info } = await sharp(file(r, 320, ext)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), at = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    assert.ok(at(3, 3)[3] < 5, ext); const p = at(160, 106); assert.ok(Math.abs(p[0] - 208) < 7 && Math.abs(p[1] - 145) < 7 && Math.abs(p[2] - 18) < 12 && p[3] > 250, ext + p); }
  if (r.avif) { const sum = e => r.widths.split(",").reduce((s, w) => s + readFileSync(file(r, w, e)).length, 0); assert.ok(sum("avif") <= sum("webp") * .85); }
});
it("old catalogue photos and home page photos are processed too; a broken file is reported and does not stop the others", async () => {
  await db.photo.deleteMany({ where: { url: { in: ["hw-round-gold", "hw-kraft-open"] } } }); writeFileSync(path.join(DATA, "uploads", "broken.webp"), "not a picture");
  await db.productImage.createMany({ data: [{ productId: prod.id, url: "hw-round-gold", sortOrder: 90 }, { productId: prod.id, url: "/uploads/broken.webp", sortOrder: 91 }, { productId: prod.id, url: "/uploads/gone.webp", sortOrder: 92 }] });
  await photos.photoWork({ only: u => ["hw-round-gold", "hw-kraft-open", "/uploads/broken.webp", "/uploads/gone.webp"].includes(u) });
  assert.equal((await row("hw-round-gold")).status, "READY"); assert.equal((await row("hw-kraft-open")).status, "READY");
  for (const u of ["/uploads/broken.webp", "/uploads/gone.webp"]) { const b = await row(u); assert.equal(b.status, "FAILED"); assert.ok(b.error); }
  const c = (await site.get("/api/catalog")).json(); assert.ok(c.photos["hw-kraft-open"]); assert.ok(!c.photos["/uploads/broken.webp"]);
});
it("lost copies are made again; done and failed photos are not worked on twice", async () => {
  const r = await row("hw-round-gold"), only = u => ["hw-round-gold", "/uploads/broken.webp"].includes(u); assert.equal((await photos.photoWork({ only })).done, 0);
  unlinkSync(file(r, 320)); assert.equal((await photos.photoWork({ only })).done, 1); assert.ok(existsSync(file(r, 320)));
});
it("deleting a photo removes its copies and original, unless another photo uses the same picture", async () => {
  const [a, b] = await db.productImage.findMany({ where: { productId: prod.id, url: { startsWith: "/uploads/" }, NOT: { url: { in: ["/uploads/broken.webp", "/uploads/gone.webp"] } } }, orderBy: { id: "asc" } }), r = await row(a.url);
  await db.photo.create({ data: { url: "/uploads/twin.webp", hash: r.hash, width: 1, height: 1, widths: "320", status: "READY" } });
  const del = await site.get(`/api/admin/images/${a.id}`, owner, "DELETE", {}); assert.equal(del.status, 200, del.text + site.log().slice(-600)); assert.ok(existsSync(file(r, 320))); assert.equal(await db.photo.findUnique({ where: { url: a.url } }), null);
  const rb = await row(b.url); await site.get(`/api/admin/images/${b.id}`, owner, "DELETE", {}); assert.ok(!existsSync(file(rb, 320))); assert.equal(readdirSync(path.join(DATA, "private", "originals")).length, 0);
});
test("the home page's photos are all in the list", async () => {
  const { HOME_PHOTOS } = await import("../../src/photos.js"), s = readFileSync("../frontend/src/data.js", "utf8"), part = s.slice(s.indexOf("export const RANGE"), s.indexOf("/* how large each size"));
  assert.deepEqual([...HOME_PHOTOS].sort(), [...new Set(part.match(/"(?:hw|tilt)-[\w-]+"/g).map(x => x.slice(1, -1)))].sort());
});
