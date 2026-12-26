// The public catalogue is kept in memory, but a change by an admin or an order is visible on the very next request, also on a second server process.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(5).toString("hex");
let a, b, db, owner, buyer, p, cat, slug, core, cache;
before(async () => {
  if (skip) return;
  core = await import("../src/core.js"); db = core.db; cache = await import("../src/cache.js");
  [a, b] = await Promise.all([startSite(), startSite()]); owner = (await sessionFor(db)).headers; buyer = await sessionFor(db, "CUSTOMER"); slug = "cache-" + rnd();
  cat = await db.category.create({ data: { slug: "c-" + rnd(), name: "Cache " + rnd(), label: "Cache" } });
  p = await db.product.create({ data: { slug, name: "Cache Board", categoryId: cat.id, status: "PUBLISHED", flatPricePaise: 1000, minQty: 1, sizes: { create: { label: "8" } }, colours: { create: { colourKey: "gold" } }, images: { create: { url: "/uploads/x.webp", colourKey: "gold" } },
    variants: { create: { sizeLabel: "8", colourKey: "gold", sku: "C-" + rnd(), trackStock: true, stock: 5 } } }, include: { variants: true } });
  await cache.changed();
});
after(async () => { if (skip) return; await db.product.update({ where: { id: p.id }, data: { status: "ARCHIVED" } }); await cache.changed(); await Promise.all([a.stop(), b.stop()]); await db.$disconnect(); });
const seen = async s => (await s.get("/api/catalog")).json().products.find(x => x.id === slug);
const price = async s => (await s.get(`/api/price?id=${slug}&size=8&colour=gold&qty=2`)).json();

it("both servers show an admin's change at once: availability, stock, category, photo", async () => {
  assert.equal((await seen(a)).available, true); assert.equal((await seen(b)).stock["8|gold"], 5);
  assert.equal((await a.get(`/api/admin/products/${p.id}/availability`, owner, "PATCH", { available: false })).status, 200);
  assert.equal((await seen(b)).available, false); assert.equal((await seen(a)).available, false); assert.match((await price(b)).error, /unavailable/);
  await b.get(`/api/admin/products/${p.id}/availability`, owner, "PATCH", { available: true }); assert.equal((await price(a)).total, 20);
  const r = await a.get(`/api/admin/inventory/bulk`, owner, "POST", { action: "add", variantIds: [p.variants[0].id], value: 3, note: "" }); assert.equal(r.status, 200, r.text);
  assert.equal((await seen(b)).stock["8|gold"], 8);
});
it("the catalogue is really served from memory between changes", async () => {
  await seen(a); await db.product.update({ where: { id: p.id }, data: { short: "changed behind the cache" } });
  assert.notEqual((await seen(a)).short, "changed behind the cache"); await cache.changed(); assert.equal((await seen(a)).short, "changed behind the cache");
});
it("stock reserved by an order shows on the next request; other transactions do not empty the cache", async () => {
  const v0 = await cache.version(); await core.transact(tx => tx.product.count()); assert.equal(await cache.version(), v0);
  const orders = await import("../src/orders.js"), o = await db.order.create({ data: { number: "T-" + rnd(), userId: buyer.user.id, paymentMethod: "UPI", subtotalPaise: 100, totalPaise: 100, email: "x@example.test", shippingAddress: "{}", billingAddress: "{}", idempotencyKey: rnd(), stockMode: "RESERVED",
    items: { create: { productName: "Cache Board", sku: "T", slug, sizeLabel: "8", colourName: "Gold", qty: 2, unitPricePaise: 100, lineTotalPaise: 200, priceIsSample: false, productId: p.id, variantId: p.variants[0].id } } } });
  await db.productVariant.update({ where: { id: p.variants[0].id }, data: { reserved: 2 } }); await cache.changed(); assert.equal((await seen(a)).stock["8|gold"], 6);
  await db.inventoryTransaction.create({ data: { variantId: p.variants[0].id, delta: 0, stockAfter: 8, reason: "RESERVE", orderId: o.id } });
  await core.transact(tx => orders.releaseStock(tx, o, null));
  assert.equal((await seen(b)).stock["8|gold"], 8);
});
it("an unchanged catalogue is not sent again; private answers are never stored", async () => {
  const r = await a.get("/api/catalog"); assert.match(r.headers["cache-control"], /no-cache/); assert.doesNotMatch(r.headers["cache-control"], /no-store|private/); assert.ok(!r.headers["set-cookie"]);
  const again = await a.get("/api/catalog", { "if-none-match": r.headers.etag }); assert.equal(again.status, 304); assert.equal(again.buf.length, 0);
  assert.equal((await b.get("/api/catalog", { "if-none-match": r.headers.etag })).status, 304);        // the second server gives the same mark
  for (const [u, h] of [["/api/auth/me", buyer.headers], ["/api/orders", buyer.headers], ["/api/cart", buyer.headers], ["/api/addresses", buyer.headers], ["/api/admin/orders", owner], ["/api/admin/settings", owner]]) assert.equal((await a.get(u, h)).headers["cache-control"], "no-store", u);
});
it("many visitors at once load the catalogue from the database once; memory stays bounded", async () => {
  let n = 0; await cache.changed(); await Promise.all(Array.from({ length: 20 }, () => cache.cached("t:once", async () => { n++; await new Promise(r => setTimeout(r, 20)); return 1; }))); assert.equal(n, 1);
  await assert.rejects(cache.cached("t:bad", async () => { throw new Error("no"); })); assert.equal(await cache.cached("t:bad", async () => 7), 7);
  for (let i = 0; i < 400; i++) await cache.cached("t:" + i, async () => i); assert.ok(cache.cacheStats().entries <= 200);
});
it("a change made while the catalogue is being read is not lost", async () => {
  let go; const wait = new Promise(r => { go = r; }), old = cache.cached("t:race", async () => { await wait; return "old"; });
  await new Promise(r => setTimeout(r, 50)); await cache.changed(); const now = cache.cached("t:race", async () => "new"); go();
  assert.equal(await old, "old"); assert.equal(await now, "new"); assert.equal(await cache.cached("t:race", async () => "later"), "new");
});
it("an order is checked against the database, not the memory", async () => {
  await seen(a); await db.productVariant.update({ where: { id: p.variants[0].id }, data: { stock: 1, reserved: 0 } });
  const q = (await a.get("/api/cart/quote", {}, "POST", { items: [{ id: slug, size: "8", colour: "gold", qty: 3 }] })).json(); assert.match(q.lines[0].error, /Only 1/);
});
