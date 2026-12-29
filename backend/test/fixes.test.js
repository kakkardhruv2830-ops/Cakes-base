// Found in the full check of 29 Dec 2026: the pincode decides the delivery price, refunds show and are emailed correctly,
// customer problems reach the bell and the Enquiries page, and Logs names money entries properly.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import { mailbox } from "./helpers/mailbox.js";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), key = "FX" + crypto.randomBytes(5).toString("hex").toUpperCase();
/* a stand-in for India Post: [state, district, block]. 500001 behaves like a service that is down */
const PINS = { 600001: [["Tamil Nadu", "Chennai", "NA"]], 110001: [["Delhi", "Central Delhi", "New Delhi"], ["Delhi", "New Delhi", "New Delhi"]], 122001: [["Haryana", "Gurgaon", "Gurgaon"]], 131029: [["Haryana", "Sonipat", "Rai"]],
  160055: [["Punjab", "Rupnagar", "S.A.S.Nagar (Mohali)"]], 194101: [["Jammu & Kashmir", "Leh", "Leh"]], 605001: [["Pondicherry", "Pondicherry", "Pondicherry"]] };
const stub = `const P=${JSON.stringify(PINS)},f0=globalThis.fetch;globalThis.fetch=(u,o)=>{const m=String(u?.url||u).match(/postalpincode\\.in\\/pincode\\/(\\d+)/);if(!m)return f0(u,o);if(m[1]==="500001")return Promise.reject(new Error("down"));const l=P[m[1]];return Promise.resolve(new Response(JSON.stringify([l?{Status:"Success",Message:"ok",PostOffice:l.map(([State,District,Block])=>({State,District,Block,Name:District}))}:{Status:"Error",Message:"No records found",PostOffice:null}])))}`;
let db, site, box, owner, buyer, orders = [];
const J = r => ({ status: r.status, ...JSON.parse(r.text) });
const call = async (who, url, method = "GET", body) => J(await site.get("/api/" + url, who.headers, method, body));
const addr = o => ({ name: "Test Buyer", phone: "9000000000", line1: "1 Test Road", line2: "Test Area", city: "Chennai", state: "Tamil Nadu", pincode: "600001", ...o });
const newOrder = async (n, o = {}) => {
  const r = await db.order.create({ data: { number: key + n, userId: buyer.user.id, paymentMethod: "UPI", paymentStatus: "PAID", subtotalPaise: 100000, totalPaise: 100000, customerName: "Test Buyer", email: buyer.user.email, shippingAddress: "{}", billingAddress: "{}", idempotencyKey: key + n,
    history: { create: { status: "PENDING", note: "Order placed online — payment received" } }, payments: { create: { method: "UPI", provider: "manual", amountPaise: 100000, status: "PAID", kind: "PAYMENT", paidAt: new Date() } }, ...o } });
  orders.push(r.id); return r;
};
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js"));
  owner = await sessionFor(db); buyer = await sessionFor(db, "CUSTOMER"); box = await mailbox();
  site = await startSite({ ...box.env, NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(stub).toString("base64")}" ${box.env.NODE_OPTIONS}` });
});
after(async () => {
  if (skip) return;
  await site?.stop(); box?.stop();
  await db.order.deleteMany({ where: { id: { in: orders } } });
  await db.user.deleteMany({ where: { id: { in: [owner.user.id, buyer.user.id] } } }); await db.$disconnect();
});

it("an address is only saved when its state is the pincode's state", async () => {
  const wrong = await call(buyer, "account/addresses", "POST", addr({ state: "Delhi", city: "Delhi" }));
  assert.equal(wrong.status, 400); assert.equal(wrong.field, "state"); assert.match(wrong.error, /600001 is in Tamil Nadu, not Delhi/);
  const none = await call(buyer, "account/addresses", "POST", addr({ pincode: "999999" }));
  assert.equal(none.status, 400); assert.equal(none.field, "pincode");
  for (const o of [{}, { pincode: "160055", state: "Chandigarh", city: "Chandigarh" }, { pincode: "194101", state: "Ladakh", city: "Leh" }, { pincode: "605001", state: "Puducherry", city: "Puducherry" }, { pincode: "500001", state: "Telangana", city: "Hyderabad" }])
    assert.equal((await call(buyer, "account/addresses", "POST", addr(o))).status, 201, JSON.stringify(o));
});
it("a wrongly typed address saved earlier can't be used for an order", async () => {
  const a = await db.address.create({ data: { ...addr({ state: "Delhi", city: "Delhi" }), userId: buyer.user.id } });
  const v = await db.productVariant.findFirst({ where: { active: true, trackStock: false, product: { status: "PUBLISHED", priceMode: "TIERED" } }, include: { product: true, tiers: { orderBy: { minQty: "asc" } } } }).catch(() => null)
    || await db.productVariant.findFirst({ where: { active: true, product: { status: "PUBLISHED" } }, include: { product: true } });
  const cs = await db.checkoutSession.create({ data: { publicId: key, userId: buyer.user.id, source: "CART", items: JSON.stringify([{ id: v.product.slug, size: v.sizeLabel, colour: v.colourKey, qty: 100, custom: false }]), subtotalPaise: 0, totalPaise: 0, expiresAt: new Date(Date.now() + 36e5) } });
  const r = await call(buyer, `checkout/${key}/address`, "POST", { addressId: a.id });
  assert.equal(r.status, 400); assert.match(r.error, /not Delhi/);
  await db.checkoutSession.delete({ where: { id: cs.id } });
});
it("the price zone follows the pincode, not the state or city typed with it", async () => {
  const f0 = globalThis.fetch; globalThis.fetch = f0; (0, eval)(stub);
  try {
    const { zoneForAddress } = await import("../src/pincode.js");
    assert.equal(await zoneForAddress({ pincode: "600001", state: "Delhi", city: "Delhi" }), "REST");
    assert.equal(await zoneForAddress({ pincode: "600001", state: "Haryana", city: "Gurugram" }), "REST");
    assert.equal(await zoneForAddress({ pincode: "122001", state: "Haryana", city: "Anything" }), "NCR");
    assert.equal(await zoneForAddress({ pincode: "110001", state: "Delhi", city: "Delhi" }), "NCR");
    assert.equal(await zoneForAddress({ pincode: "131029", state: "Haryana", city: "Gurugram" }), "NORTH");
    assert.equal(await zoneForAddress({ pincode: "500001", state: "Haryana", city: "Sonipat" }), "NORTH", "service down: state and city");
  } finally { globalThis.fetch = f0; }
});
it("the pincode answer gives the city and state for the address form", async () => {
  const d = await call(buyer, "pincode/110001"); assert.deepEqual([d.city, d.state, d.zone], ["Delhi", "Delhi", "NCR"]);
  const p = await call(buyer, "pincode/605001"); assert.equal(p.state, "Puducherry");
});

it("part refund: Partly refunded, nothing outstanding, customer emailed; full refund: Refunded", async () => {
  const o = await newOrder("A"), refund = amount => call(owner, `admin/orders/${o.id}/refunds`, "POST", { amount, note: "private reason", reference: "UTR123" });
  const r = await refund(100); assert.equal(r.status, 200, r.error); assert.equal(r.paymentStatus, "PARTIALLY_REFUNDED");
  let d = (await call(owner, `admin/orders/${o.id}`)).order;
  assert.deepEqual([d.outstanding, d.refunded, d.paidGross], [0, 100, 1000]);
  assert.equal((await call(owner, `admin/orders?q=${o.number}&payment=PARTIALLY_REFUNDED`)).total, 1);
  const csv = (await site.get(`/api/admin/orders/export.csv?q=${o.number}`, owner.headers)).text.trim().split(/\r?\n/).map(l => l.split(","));
  const col = n => csv[1][csv[0].findIndex(h => h.replace(/\W/g, "") === n)].replace(/"/g, "");
  assert.deepEqual([col("paid_inr"), col("outstanding_inr")], ["900.00", "0.00"]);
  const [m] = await box.wait(buyer.user.email), text = m.replace(/=\r?\n/g, "");
  assert.match(text, /Refund[_ ]for[_ ]order/); assert.match(text, /UTR123/); assert.doesNotMatch(text, /private reason/);
  assert.equal((await refund(900)).paymentStatus, "REFUNDED");
  d = (await call(owner, `admin/orders/${o.id}`)).order; assert.equal(d.outstanding, 0);
});
it("a refund on a part-paid order still leaves the rest due", async () => {
  const o = await newOrder("B", { paymentMethod: "COD", paymentStatus: "PARTIAL", payments: { create: { method: "CASH", provider: "manual", amountPaise: 50000, status: "PAID", kind: "PAYMENT", paidAt: new Date() } } });
  assert.equal((await call(owner, `admin/orders/${o.id}/refunds`, "POST", { amount: 100, note: "too much" })).paymentStatus, "PARTIAL");
  assert.equal((await call(owner, `admin/orders/${o.id}`)).order.outstanding, 600);
});
it("Logs calls a refund a refund, also on a delivered order", async () => {
  const o = await newOrder("C", { status: "DELIVERED" });
  await call(owner, `admin/orders/${o.id}/refunds`, "POST", { amount: 50, note: "chipped" });
  const l = (await call(owner, `admin/logs?q=${o.number}`)).logs;
  assert.ok(l.some(x => x.title === "Refund recorded")); assert.ok(!l.some(x => x.title === "Order Delivered")); assert.ok(l.some(x => x.title === "New order received"));
});
it("a customer's problem is in the bell and on the Enquiries page until it is solved", async () => {
  const o = await newOrder("D"), before = await call(owner, "admin/notifications");
  const s = await db.supportRequest.create({ data: { orderId: o.id, userId: buyer.user.id, issue: "DAMAGED", message: `Broken ${key}` } });
  const n = await call(owner, "admin/notifications");
  assert.equal(n.enquiriesBadge, before.enquiriesBadge + 1); assert.ok(n.items.some(i => i.kind === "problem" && i.link === "/enquiries"));
  const find = async st => { const e = await call(owner, `admin/enquiries?status=${st}`); return [e.problems.find(p => p.id === s.id), e]; };
  const [p, e] = await find("OPEN"); assert.equal(p.order, o.number); assert.equal(p.issueLabel, "Damaged product"); assert.equal(e.open, n.enquiriesBadge);
  assert.equal((await call(owner, `admin/orders/${o.id}/support/${s.id}/resolve`, "POST", {})).status, 200);
  assert.equal((await find("OPEN"))[0], undefined); assert.ok((await find("DONE"))[0]);
  assert.equal((await call(owner, "admin/notifications")).enquiriesBadge, before.enquiriesBadge);
});
