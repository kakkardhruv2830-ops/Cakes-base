// The whole way of a real customer over web requests: sign up and log in by email code, cart, address, online payment, order, admin.
// Cashfree, India Post and the mail service are stand-ins on this computer: no real payment, no notification and no email is ever made.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { after, before, test } from "node:test";
import { mailbox } from "./helpers/mailbox.js";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), SECRET = "test-secret-" + crypto.randomBytes(6).toString("hex"), email = `journey-${crypto.randomBytes(5).toString("hex")}@example.test`;
const post = `const f0=globalThis.fetch;globalThis.fetch=(u,o)=>/postalpincode\\.in/.test(String(u?.url||u))?Promise.resolve(new Response(JSON.stringify([{Status:"Success",Message:"ok",PostOffice:[{State:"Tamil Nadu",District:"Chennai",Block:"NA",Name:"Chennai"}]}]))):f0(u,o)`;
let db, site, box, bank, admin, jar = "", asked = [];
const J = r => ({ status: r.status, ...JSON.parse(r.text || "{}") });
const cookies = r => [r.headers["set-cookie"] || []].flat().map(c => c.split(";")[0]).join("; ");
const call = async (url, method = "GET", body) => { const r = await site.get("/api/" + url, { cookie: jar }, method, body); const c = cookies(r); if (c) jar = c; return J(r); };
const code = async n => { const m = (await box.wait(email, n)).at(-1); return /code is (\d{6})/.exec(m)?.[1]; };
const hook = (o, secret = SECRET) => { const raw = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: o.ref, order_amount: o.amount, order_currency: "INR" }, payment: { cf_payment_id: o.id, payment_status: "SUCCESS", payment_amount: o.amount, payment_currency: "INR" } } }), ts = String(Date.now());
  return fetch(site.base + "/api/payments/webhook/cashfree", { method: "POST", headers: { "content-type": "application/json", "x-webhook-timestamp": ts, "x-webhook-signature": crypto.createHmac("sha256", secret).update(ts + raw).digest("base64") }, body: raw }).then(async r => ({ status: r.status, ...(await r.json()) })); };
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js")); admin = await sessionFor(db, "OWNER"); box = await mailbox();
  bank = http.createServer(async (q, r) => { let b = ""; for await (const c of q) b += c; if (q.method === "POST") asked.push(JSON.parse(b)); r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(q.method === "POST" ? { cf_order_id: "cf-1", payment_session_id: "session_local" } : [])); });
  await new Promise(r => bank.listen(0, "127.0.0.1", r));
  site = await startSite({ ...box.env, NODE_ENV: "development", PHOTO_JOBS: "0", PAYMENT_PROVIDER: "cashfree", CASHFREE_ENV: "sandbox", CASHFREE_FLOW: "checkout", CASHFREE_APP_ID: "test-app", CASHFREE_SECRET_KEY: SECRET, CASHFREE_BASE_URL: `http://127.0.0.1:${bank.address().port}`,
    NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(post).toString("base64")}" ${box.env.NODE_OPTIONS}` });
});
after(async () => { if (skip) return; await site?.stop(); box?.stop(); bank?.closeAllConnections(); bank?.close(); await clean({ email }); await db.user.deleteMany({ where: { id: admin.user.id } }); await db.$disconnect(); });
/* takes the test order out again, with the stock it had reserved */
async function clean(where) {
  for (const o of await db.order.findMany({ where, include: { items: true } })) {
    const held = await db.inventoryTransaction.findMany({ where: { orderId: o.id, reason: "RESERVE" } });
    for (const h of held) await db.productVariant.updateMany({ where: { id: h.variantId }, data: { reserved: { decrement: o.items.find(i => i.variantId === h.variantId)?.qty || 0 } } });
    await db.inventoryTransaction.deleteMany({ where: { orderId: o.id } }); await db.invoice.deleteMany({ where: { orderId: o.id } }); await db.order.delete({ where: { id: o.id } });
  }
  await db.user.deleteMany({ where: { email: where.email } });
}

it("sign up, log out and log in with emailed codes; a wrong code is refused", async () => {
  const s = await call("auth/otp/signup", "POST", { name: "Journey Test", email, acceptTerms: true }); assert.equal(s.status, 200, s.error);
  const c1 = await code(1); assert.match(c1, /^\d{6}$/);
  assert.equal((await call("auth/otp/signup/verify", "POST", { challenge: s.challenge, code: c1 === "000000" ? "000001" : "000000" })).status, 400);
  assert.equal((await call("auth/me")).user, null);
  assert.equal((await call("auth/otp/signup/verify", "POST", { challenge: s.challenge, code: c1 })).status, 201); assert.equal((await call("auth/me")).user.email, email);
  await call("auth/logout", "POST", {}); jar = ""; assert.equal((await call("auth/me")).user, null);
  const l = await call("auth/otp/login", "POST", { email }); assert.equal(l.status, 200, l.error);
  assert.equal((await call("auth/otp/login/verify", "POST", { challenge: l.challenge, code: await code(2) })).status, 200); assert.equal((await call("auth/me")).user.email, email);
});
it("cart → address → payment: Cashfree is asked for the server's price; only a genuine message for the exact amount makes one order", async () => {
  const p = (await call("catalog")).products.find(x => x.id === "round-cake-base"), line = { id: p.id, size: p.entry.size, colour: p.mixed ? "mixed" : p.colours[0], qty: p.entry.n };
  assert.equal((await call("cart", "PUT", { items: [{ ...line, price: 1 }] })).status, 200);
  const ck = await call("checkout", "POST", { source: "CART", items: [line] }); assert.ok(ck.status < 300, ck.error); const id = ck.checkout.id;
  const a = await call("account/addresses", "POST", { name: "Journey Test", phone: "9000000000", line1: "1 Test Road", line2: "Test Area", city: "Chennai", state: "Tamil Nadu", pincode: "600001" }); assert.equal(a.status, 201, a.error);
  const r = await call(`checkout/${id}/address`, "POST", { addressId: a.address?.id ?? a.id }); assert.equal(r.status, 200, r.error); const total = r.checkout.total;
  const pay = await call(`checkout/${id}/payment`, "POST", { total: 1 }); assert.ok(pay.status < 300, pay.error); const ref = pay.payment.reference;
  assert.equal(asked.length, 1); assert.equal(asked[0].order_amount, total); assert.equal(asked[0].order_id, ref); assert.equal(asked[0].order_currency, "INR");
  const count = () => db.order.count({ where: { email } });
  assert.equal((await hook({ ref, amount: total, id: 1 }, "wrong")).status, 400); assert.equal(await count(), 0, "a forged message makes no order");
  await hook({ ref, amount: total - 1, id: 2 }); assert.equal(await count(), 0, "a wrong amount makes no order");
  const ok = await hook({ ref, amount: total, id: 3 }); assert.equal(ok.status, 200); await hook({ ref, amount: total, id: 3 }); await hook({ ref, amount: total, id: 4 });
  assert.equal(await count(), 1, "one order, however often the message comes");
  const o = await db.order.findFirst({ where: { email } }); assert.equal(o.totalPaise, total * 100); assert.equal(o.paymentStatus, "PAID"); assert.match(o.number, /^PAP-/);
  assert.equal((await call("cart")).items.length, 0, "the bought line left the cart");
  assert.equal(await db.invoice.count({ where: { orderId: o.id } }), 1);
  const list = await call("orders"); assert.ok(JSON.stringify(list).includes(o.number), "the customer sees it");
  const seen = J(await site.get("/api/admin/orders?q=" + o.number, admin.headers)); assert.ok(JSON.stringify(seen).includes(o.number), "the admin sees it");
  const pdf = await site.get(`/api/orders/${o.number}/invoice.pdf`, { cookie: jar }); assert.equal(pdf.status, 200); assert.equal((await site.get(`/api/orders/${o.number}/invoice.pdf`)).status, 401, "the invoice is private");
  assert.equal((await site.get("/api/admin/orders")).status, 401, "nobody else does");
  assert.ok((await box.wait(email, 3)).some(m => m.includes(o.number)), "confirmation email, caught locally");
});
