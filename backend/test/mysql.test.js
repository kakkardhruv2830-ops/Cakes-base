// The rules that must hold on MySQL / MariaDB: no overselling, one order per payment, exact ids, long text kept whole.
// Writes test rows, so it runs only on a local database whose name says it is for tests (shop_mysql…, …test…).
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";

const url = new URL(process.env.DATABASE_URL || "mysql://x/none");
const safe = url.protocol === "mysql:" && ["127.0.0.1", "localhost"].includes(url.hostname) && /test|shop_mysql/.test(url.pathname);
const it = (name, fn) => test(name, { skip: safe ? false : "needs a local MySQL test database" }, fn);
const rnd = () => crypto.randomBytes(6).toString("hex");
const all = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

let db, checkout, orders, invoice, user, product, prov;
before(async () => {
  if (!safe) return;
  ({ db } = await import("../src/core.js"));
  checkout = await import("../src/checkout.js"); orders = await import("../src/orders.js"); invoice = await import("../src/invoice.js");
  prov = { id: "TEST" };
  user = await db.user.create({ data: { email: `t-${rnd()}@example.test`, name: "Test Buyer" } });
  const cat = await db.category.upsert({ where: { slug: "mysql-test" }, update: {}, create: { slug: "mysql-test", name: "MySQL test", active: false } });
  product = await db.product.create({ data: { slug: `t-${rnd()}`, name: "Golden Test Board", categoryId: cat.id } });
});
after(async () => {
  if (!safe) return;
  await new Promise(r => setTimeout(r, 300));
  await db.$disconnect();
});

const variant = stock => db.productVariant.create({ data: { productId: product.id, sizeLabel: rnd(), colourKey: "gold", sku: `T-${rnd()}`, trackStock: true, stock } });
const line = (v, qty) => ({ id: product.slug, name: product.name, size: v.sizeLabel, colour: "gold", qty, productId: product.id, variantId: v.id, trackStock: true, unitPaise: 100, lineTotalPaise: 100 * qty });
const addr = JSON.stringify({ name: "Test Buyer", phone: "9000000000", line1: "1 Test Road", city: "Sonipat", state: "Haryana", pincode: "131001" });
const session = (v, qty = 1) => db.checkoutSession.create({ data: { publicId: rnd() + rnd(), userId: user.id, source: "BUY_NOW", items: JSON.stringify([line(v, qty)]), stage: "PAYMENT", shipping: addr, billing: addr,
  subtotalPaise: 100 * qty, totalPaise: 100 * qty, expiresAt: new Date(Date.now() + 36e5) } });
const pay = cs => db.paymentSession.create({ data: { reference: "PAPPT" + rnd().toUpperCase(), checkoutId: cs.id, provider: "TEST", amountPaise: cs.totalPaise, expiresAt: new Date(Date.now() + 36e5) } });
const paid = (p, eventId = `evt_${rnd()}`) => ({ eventId, type: "PAID", reference: p.reference, amountPaise: p.amountPaise, currency: "INR", providerPaymentId: `pay_${rnd()}` });
const reserved = async v => (await db.productVariant.findUnique({ where: { id: v.id } })).reserved;

it("12 buyers pay at once for 5 in stock: exactly 5 are reserved, no order number repeats", async () => {
  const v = await variant(5), ps = [];
  for (let i = 0; i < 12; i++) ps.push(await pay(await session(v)));
  const rs = await Promise.all(ps.map(p => checkout.handleEvent(prov, paid(p))));
  assert.ok(rs.every(r => r.result.startsWith("CONFIRMED")), JSON.stringify(rs));
  assert.equal(await reserved(v), 5);
  const os = await db.order.findMany({ where: { items: { some: { variantId: v.id } } } });
  assert.equal(new Set(os.map(o => o.number)).size, 12);
  assert.equal(os.filter(o => o.status === "CONFIRMED").length, 5);     // the other 7 wait for the team
});

it("the same payment message 6 times at once makes one order, one reservation and one invoice", async () => {
  const v = await variant(50), p = await pay(await session(v, 3)), ev = paid(p);
  await all(6, () => checkout.handleEvent(prov, ev));
  await all(4, () => checkout.handleEvent(prov, paid(p)));              // and again under new event ids
  const os = await db.order.findMany({ where: { items: { some: { variantId: v.id } } }, include: { invoice: true, payments: true } });
  assert.equal(os.length, 1); assert.equal(os[0].payments.length, 1); assert.ok(os[0].invoice);
  assert.equal(await reserved(v), 3);
});

it("two different payments for one checkout at once: one order, the second kept as a duplicate to refund", async () => {
  for (let k = 0; k < 4; k++) {
    const v = await variant(50), cs = await session(v), a = await pay(cs), b = await pay(cs);
    await Promise.all([checkout.handleEvent(prov, paid(a)), checkout.handleEvent(prov, paid(b))]);
    assert.equal(await db.order.count({ where: { items: { some: { variantId: v.id } } } }), 1);
    assert.deepEqual((await db.paymentSession.findMany({ where: { checkoutId: cs.id } })).map(x => x.status).sort(), ["DUPLICATE", "PAID"]);
    assert.equal(await reserved(v), 1);
  }
});

it("a payment message whose first handling was cut off is processed when it is sent again", async () => {
  const v = await variant(5), p = await pay(await session(v)), ev = paid(p);
  await db.paymentEvent.create({ data: { provider: "TEST", eventId: ev.eventId, type: "PAID", verified: true, amountPaise: p.amountPaise, currency: "INR" } });   // stored, then the server stopped
  await checkout.handleEvent(prov, ev);
  assert.equal(await db.order.count({ where: { items: { some: { variantId: v.id } } } }), 1);
});

const paidOrder = async (v, qty) => { const p = await pay(await session(v, qty)); return (await checkout.confirmPaid(p.id, "x")).order; };
it("cancelling twice at once gives the stock back once", async () => {
  const v = await variant(50); await paidOrder(v, 4); const o = await paidOrder(v, 6);
  await Promise.allSettled([1, 2, 3].map(() => orders.changeStatus(o.id, "CANCELLED", "", null)));
  assert.equal(await reserved(v), 4);
});
it("dispatching twice at once takes the stock once", async () => {
  const v = await variant(50); await paidOrder(v, 4); const o = await paidOrder(v, 6);
  await db.order.update({ where: { id: o.id }, data: { status: "PROCESSING" } });
  await Promise.allSettled([1, 2, 3].map(() => orders.changeStatus(o.id, "SHIPPED", "", null, {})));
  const n = await db.productVariant.findUnique({ where: { id: v.id } });
  assert.deepEqual([n.stock, n.reserved], [44, 4]);
});
it("the invoice is issued once when asked for 5 times at once", async () => {
  const v = await variant(50), o = await paidOrder(v, 1);
  await db.invoice.deleteMany({ where: { orderId: o.id } });
  const rs = await all(5, () => invoice.issueInvoice(o.id));
  assert.equal(new Set(rs.map(r => r.number)).size, 1);
  assert.equal(await db.invoice.count({ where: { orderId: o.id } }), 1);
});
it("orders move to In Progress once, even when two jobs run together", async () => {
  const v = await variant(50), o = await paidOrder(v, 1);
  await db.order.update({ where: { id: o.id }, data: { placedAt: new Date(Date.now() - 36e5) } });
  await all(4, () => orders.autoProgress());
  assert.equal(await db.orderStatusHistory.count({ where: { orderId: o.id, status: "PROCESSING" } }), 1);
});
it("a login code allows only 5 tries, even all at once", async () => {
  const c = await db.otpChallenge.create({ data: { publicId: rnd(), email: user.email, purpose: "LOGIN", codeHash: "x", deliverable: true, expiresAt: new Date(Date.now() + 6e5) } });
  const n = await all(12, () => db.otpChallenge.updateMany({ where: { id: c.id, attempts: { lt: 5 }, consumedAt: null }, data: { attempts: { increment: 1 } } }));
  assert.equal(n.reduce((s, x) => s + x.count, 0), 5);
});

it("ids and emails match exactly, names are searched without caring about capitals", async () => {
  const id = "AbC" + rnd(); await db.artwork.create({ data: { id, source: "TEXT", ext: "png" } });
  assert.equal(await db.artwork.findUnique({ where: { id: id.toLowerCase() } }), null);
  await db.artwork.create({ data: { id: id.toLowerCase(), source: "TEXT", ext: "png" } });
  const e = rnd(); await db.user.create({ data: { email: `jose-${e}@example.test` } });
  assert.equal(await db.user.findUnique({ where: { email: `josé-${e}@example.test` } }), null);
  assert.ok(await db.product.findFirst({ where: { id: product.id, name: { contains: "gOLDEN test" } } }));
});
it("long text, ₹, Hindi, emoji and large files come back whole", async () => {
  const s = "₹ हिन्दी é 📦 ".repeat(400), big = "x".repeat(2_000_000), pdf = crypto.randomBytes(3_000_000), key = "t:" + rnd();
  await db.product.update({ where: { id: product.id }, data: { description: s, usage: s.slice(0, 1000), short: "₹".repeat(200), seoDescription: "é".repeat(170) } });
  assert.equal((await db.product.findUnique({ where: { id: product.id } })).description, s);
  await db.setting.create({ data: { key, value: big } });
  assert.equal((await db.setting.findUnique({ where: { key } })).value.length, big.length);
  const v = await variant(5), o = await paidOrder(v, 1);
  const i = await db.invoice.upsert({ where: { orderId: o.id }, update: { pdf, snapshot: s }, create: { orderId: o.id, number: "T" + rnd(), pdf, snapshot: s } });
  const back = await db.invoice.findUnique({ where: { id: i.id }, omit: { pdf: false } });
  assert.ok(pdf.equals(Buffer.from(back.pdf))); assert.equal(back.snapshot, s);
  await db.setting.delete({ where: { key } });
});
