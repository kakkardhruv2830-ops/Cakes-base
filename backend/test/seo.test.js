// Search texts made from the real product data, the owner's own texts, moved addresses and the Website Health page.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { photoAlt, seoDescription, seoTitle, seoTips } from "../src/seo.js";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const names = { gold: "Gold", white: "White" }, P = x => ({ name: "Round Cake Base", short: "", description: "", material: "", rangeText: "", sizes: [], colours: [], images: [], category: { name: "Cake Bases" }, ...x });
test("texts use only what the product says, fit the search result and keep the owner's words", () => {
  const full = P({ short: "Firm MDF round base", material: "MDF board", rangeText: '6" – 16"', colours: [{ colourKey: "gold" }, { colourKey: "white" }], logoPrint: true });
  assert.equal(seoTitle(full, names), "Round Cake Base – Gold, White | PAPYRON"); const d = seoDescription(full, names, 25);
  for (const w of ["Firm MDF round base.", '6" – 16"', "gold and white", "Logo printing available.", "25 pieces"]) assert.ok(d.includes(w), d);
  const bare = seoDescription(P({}), names, 1); assert.ok(!/undefined|null|logo|size|food|waterproof|mdf/i.test(bare + seoTitle(P({}), names)), bare);
  const long = P({ name: "A very long product name that goes on and on for cakes and more cakes", description: "word ".repeat(200) }); assert.ok(seoTitle(long, names).length <= 60 && seoDescription(long, names).length <= 160);
  assert.equal(seoTitle(P({ seoTitle: "Mine" }), names), "Mine"); assert.equal(seoDescription(P({ seoDescription: "My words" }), names), "My words");
  assert.equal(photoAlt(full, { colourKey: "gold", alt: "", caption: "" }, names), "Round Cake Base in gold"); assert.equal(photoAlt(full, { alt: "Own", caption: "x" }, names), "Own");
});
test("tips name real gaps and never stop the owner from saving", () => {
  const t = seoTips(P({}), names, []); assert.ok(t.problems.some(x => /description/i.test(x)) && t.problems.some(x => /photo/i.test(x)));
  const twin = P({ id: 1, seoTitle: "Same" }), other = P({ id: 2, name: "Other", seoTitle: "Same" }); assert.ok(seoTips(twin, names, [twin, other]).problems.some(x => /Other/.test(x)));
  const ok = P({ short: "Firm round base for cakes.", description: "A firm board for cakes. ".repeat(5), material: "MDF board", sizes: [{ label: '8"' }], colours: [{ colourKey: "gold" }], images: [{ url: "x" }] }), r = seoTips(ok, names, [ok]);
  assert.deepEqual(r.problems, []); assert.ok(r.phrases.some(p => p.text === "gold round cake base") && r.phrases.every(p => !/undefined/.test(p.text)));
});

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(4).toString("hex"); let db, site, owner, staff, cat, DATA;
const body = (slug, x = {}) => ({ name: "Seo Board " + slug, slug, categoryId: cat.id, short: "Firm board.", priceMode: "FLAT", priceIsSample: false, flatPrice: 5, minQty: 10, sizes: [{ label: '8"', sub: "" }], colours: ["gold"], ...x });
const send = async (m, u, b, who = owner) => { const r = await site.get("/api/admin" + u, who, m, b); return { ...(r.text ? r.json() : {}), status: r.status }; };
before(async () => { if (skip) return;
  DATA = mkdtempSync(path.join(os.tmpdir(), "papyron-seo-")); mkdirSync(path.join(DATA, "backups")); writeFileSync(path.join(DATA, "backups", "x.txt"), "");
  ({ db } = await import("../src/core.js")); cat = await db.category.create({ data: { slug: "seo-" + rnd(), name: "Seo " + rnd(), label: "x" } });
  owner = (await sessionFor(db)).headers; staff = (await sessionFor(db, "INVENTORY_MANAGER")).headers; site = await startSite({ DATA_DIR: DATA, PHOTO_JOBS: "0" }); });
after(async () => { if (skip) return; await db.product.updateMany({ where: { categoryId: cat.id }, data: { status: "ARCHIVED" } }); await db.photo.deleteMany({ where: { url: "/uploads/nofile.webp" } }); await site.stop(); await db.$disconnect(); });

it("a new product has a page, texts and a sitemap entry by itself; own texts replace the automatic ones", async () => {
  const s = "s-" + rnd(), r = await send("POST", "/products", body(s)); assert.equal(r.status, 201, JSON.stringify(r)); const id = r.product.id;
  await db.productImage.create({ data: { productId: id, url: "hw-round-gold", colourKey: "gold" } }); assert.equal((await send("POST", `/products/${id}/status`, { status: "PUBLISHED" })).status, 200);
  const h = (await site.get("/products/" + s)).text; assert.ok(h.includes("Firm board.")); assert.ok((await site.get("/sitemap.xml")).text.includes(`/products/${s}<`));
  assert.equal((await send("PUT", `/products/${id}`, body(s, { seoTitle: "Own title", seoDescription: "Own words." }))).status, 200);
  const h2 = (await site.get("/products/" + s)).text; assert.ok(h2.includes("<title>Own title</title>") && h2.includes('content="Own words."'));
});
it("a changed address keeps the old one working, also when changed twice or changed back", async () => {
  const [a, b, c] = [1, 2, 3].map(() => "m-" + rnd()), id = (await send("POST", "/products", body(a))).product.id; await db.productImage.create({ data: { productId: id, url: "hw-round-gold", colourKey: "gold" } }); await send("POST", `/products/${id}/status`, { status: "PUBLISHED" });
  await send("PUT", `/products/${id}`, body(b)); await send("PUT", `/products/${id}`, body(c));
  for (const x of [a, b]) { const r = await site.get("/products/" + x); assert.equal(r.status, 301); assert.equal(r.headers.location, "/products/" + c); }
  assert.equal((await site.get("/api/catalog")).json().moved[a], c);
  await send("PUT", `/products/${id}`, body(a)); assert.equal((await site.get("/products/" + a)).status, 200); assert.equal((await site.get("/products/" + c)).headers.location, "/products/" + a);
  const r = await db.product.findUnique({ where: { slug: "round-cake-base" } }); if (r) { const q = await send("PUT", `/products/${r.id}`, body("round-" + rnd(), { logoPrint: true, categoryId: r.categoryId })); assert.equal(q.status, 400); assert.match(q.error, /address/i); }
});
it("the form gets live suggestions without saving anything or clearing the shop's memory", async () => {
  const v = (await db.cacheState.findUnique({ where: { name: "public" } }))?.version, r = await send("POST", "/seo/suggest", { name: "Gold Tray", categoryId: cat.id, short: "Firm tray.", sizes: [{ label: '8"' }], colours: ["gold"], images: [{ url: "x", colourKey: "gold", alt: "" }] });
  assert.equal(r.status, 200, JSON.stringify(r)); assert.match(r.title, /^Gold Tray/); assert.equal(r.slug, "gold-tray"); assert.ok(r.desc.includes("Firm tray.")); assert.deepEqual(r.alts, ["Gold Tray"]); assert.ok(Array.isArray(r.problems));
  assert.equal((await db.cacheState.findUnique({ where: { name: "public" } }))?.version, v); assert.equal((await send("POST", "/seo/suggest", { name: "" })).status, 200);
});
it("Website Health shows real numbers, only to those who may see settings, and its buttons work", async () => {
  await db.photo.upsert({ where: { url: "/uploads/nofile.webp" }, update: {}, create: { url: "/uploads/nofile.webp", status: "FAILED", error: "The photo file is missing on the server." } });
  assert.equal((await send("GET", "/website-health", undefined, staff)).status, 403); const h = await send("GET", "/website-health"); assert.equal(h.status, 200, JSON.stringify(h));
  assert.equal(h.products.published, await db.product.count({ where: { status: "PUBLISHED", category: { active: true } } })); assert.ok(h.sitemap.count > 5 && Date.now() - new Date(h.sitemap.at) < 6e5); assert.equal(h.backup.last, null);
  assert.ok(h.photos.failed.some(f => f.url === "/uploads/nofile.webp" && f.error)); assert.ok(h.app.ok && h.app.database >= 0); assert.ok(Array.isArray(h.products.warnings)); assert.equal(h.hidden, true);
  const v = h.cache.version; for (const a of ["cache", "sitemap", "photos"]) { assert.equal((await send("POST", "/website-health/" + a, {}, staff)).status, 403); assert.equal((await send("POST", "/website-health/" + a, {})).status, 200, a); }
  assert.ok((await send("GET", "/website-health")).cache.version > v); assert.equal((await send("POST", "/website-health/other", {})).status, 404);
});
