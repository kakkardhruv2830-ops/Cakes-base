// Google Analytics: off without an ID, never before the visitor agrees, and nothing about who the customer is.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { cleanPath, cleanQuery, itemOf, purchaseOf } from "../../../frontend/src/analytics.js";
import { sessionFor, skip, startSite } from "../helpers/site.js";

const it = (n, f) => test(n, { skip }, f); let db, site, owner, saved;
before(async () => { if (skip) return; ({ db } = await import("../../src/core.js")); saved = await db.setting.findUnique({ where: { key: "seo" } }); site = await startSite({ PUBLIC_URL: "https://shop.example", NODE_ENV: "production" }); owner = (await sessionFor(db)).headers; });
after(async () => { if (skip) return; if (saved) await db.setting.update({ where: { key: "seo" }, data: { value: saved.value } }); else await db.setting.deleteMany({ where: { key: "seo" } }); await site.stop(); await db.$disconnect(); });
const put = ga => site.get("/api/admin/settings/seo", owner, "PUT", { ...(saved ? JSON.parse(typeof saved.value === "string" ? saved.value : JSON.stringify(saved.value)) : {}), ga });

test("addresses are sent without order numbers, pincodes or anything typed", () => {
  for (const [a, b] of [["/", "/"], ["/products/round-cake-base", "/products/round-cake-base"], ["/categories/cake-bases", "/categories/cake-bases"], ["/account/orders/PAP-000012/track", "/account"], ["/checkout/confirmation/PAP-000012", "/checkout/confirmation"], ["/checkout/payment", "/checkout/payment"], ["/login/checkout", "/login"], ["/products/a@b.in", "/other"]]) assert.equal(cleanPath(a), b);
  assert.equal(cleanQuery("?utm_source=whatsapp&utm_medium=social&email=a@b.in&pin=400001&size=8-inch"), "?utm_source=whatsapp&utm_medium=social"); assert.equal(cleanQuery("?utm_source=a@b.in"), ""); assert.equal(cleanQuery(""), "");
});
test("a purchase carries the goods and the amount, never the customer", () => {
  const now = Date.parse("2027-01-02T10:00:00Z"), o = { number: "PAP-000012", paymentStatus: "PAID", placedAt: "2027-01-02T09:00:00Z", total: 613, shipping: 0, email: "who@mail.test", customerName: "Some Person", gstin: "06AAAAA0000A1Z5", note: "ring the bell", shippingAddress: { line1: "12 Long Street", pincode: "400001", phone: "9800000000" }, paymentReference: "CF123",
    items: [{ slug: "round-cake-base", name: "Round Cake Base", size: '8"', colour: "Gold", qty: 50, unit: 12.25, total: 612.5, text: "Secret Bakery", design: { text1: "Secret Bakery" } }] };
  const p = purchaseOf(o, "h4sh", now); assert.deepEqual(p, { transaction_id: "h4sh", currency: "INR", value: 613, shipping: 0, items: [{ item_id: "round-cake-base", item_name: "Round Cake Base", item_variant: '8" Gold', price: 12.25, quantity: 50 }] });
  for (const s of ["PAP-", "mail", "Person", "06AAAAA", "bell", "Street", "400001", "98000", "CF123", "Secret"]) assert.ok(!JSON.stringify(p).includes(s), s);
  assert.equal(purchaseOf({ ...o, paymentStatus: "PENDING" }, "h", now), null, "only paid orders"); assert.equal(purchaseOf({ ...o, placedAt: "2026-12-20T09:00:00Z" }, "h", now), null, "an old order opened again is not a new sale");
  assert.deepEqual(itemOf({ id: "x", name: "X", cat: "Cats" }, { size: "One size", colour: "", qty: 2 }), { item_id: "x", item_name: "X", item_category: "Cats", quantity: 2 });
});
it("off until the owner saves an ID; then the shop, the safety rules and the privacy policy follow", async () => {
  const ga = async () => (await site.get("/api/site")).json().ga, privacy = async () => (await site.get("/legal/privacy")).text;
  assert.equal((await put("")).status, 200); assert.equal(await ga(), ""); let t = await privacy(); assert.ok(t.includes("We do not use advertising or tracking cookies.")); assert.ok(!/Analytics/.test(t));
  for (const x of ["UA-12345-1", "G-", "<script>alert(1)</script>", "GTM-ABC123"]) assert.equal((await put(x)).status, 400, x);
  assert.equal((await put('<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST12345X"></script>')).status, 200); assert.equal(await ga(), "G-TEST12345X", "the whole code may be pasted");
  t = await privacy(); assert.match(t, /Google Analytics/); assert.match(t, /only if you (agree|allow)/i); assert.ok(t.includes("data-ga-ask")); assert.ok(!t.includes("We do not use advertising or tracking cookies."));
  const h = await site.get("/"), csp = h.headers["content-security-policy"] || h.headers["content-security-policy-report-only"]; assert.ok(/script-src[^;]*googletagmanager\.com/.test(csp) && /connect-src[^;]*google-analytics\.com/.test(csp)); assert.ok(!/gtag|googletagmanager/.test(h.text), "the page itself loads nothing from Google");
});
it("a test copy never counts visits", async () => { const t = await startSite({ PUBLIC_URL: "https://shop.example", NODE_ENV: "production", NO_INDEX: "1" }); try { assert.equal((await t.get("/api/site")).json().ga, ""); } finally { await t.stop(); } });
it("words customers search with are on the pages, and each size carries its description", async () => {
  const t = async u => (await site.get(u)).text; assert.match(await t("/about"), /Papyron is a manufacturer of food-grade paper and board products/);
  const { categoryContent } = await import("../../src/content.js"), intro = s => categoryContent({ id: 1, slug: s, name: s }, [], {}).intro;
  assert.match(intro("cake-bases"), /golden, white or black/); assert.match(intro("pastry-bases"), /golden, white or black/); assert.match(intro("paper-containers"), /^Disposable paper containers/);
  const p = await db.product.findFirst({ where: { status: "ACTIVE", description: { not: "" }, sizes: { some: {} } }, select: { slug: true } }); if (!p) return;
  for (const m of (await t("/products/" + p.slug)).matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) for (const v of JSON.parse(m[1]).hasVariant || []) assert.ok(v.description, v.name);
});
