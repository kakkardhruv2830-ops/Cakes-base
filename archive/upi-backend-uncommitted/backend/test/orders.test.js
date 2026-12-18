/* Pricing, orders (logged-in customers, saved addresses), UPI QR, invoices, and the inbox's order routes. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";

const TOKEN = "test-admin-token-1234567890";
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-orders-"));
const config = { dataDir, adminToken: TOKEN, corsOrigins: [], logoMaxBytes: 5e6, logoKeepDays: 30, trustProxy: "",
  enquiryLimit: 50, uploadLimit: 50, orderLimit: 50, upi: { vpa: "test-merchant@examplebank", name: "Test Shop & Co" } };
const placed = [], invoices = [], codes = {};
const notifier = { enabled: true, customerMail: true, enquiry: async () => {}, order: async o => { placed.push(o); },
  loginCode: async (email, code) => { codes[email] = code; return true; }, invoice: async o => { invoices.push(o); return true; } };
const quiet = { info() {}, error() {} };
let db, server, base;

before(async () => {
  db = openDb(dataDir);
  server = createApp({ db, config, notifier, log: quiet }).listen(0, "127.0.0.1");
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const json = (method, p, body, headers = {}) => fetch(base + p, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const admin = (method, p, body) => json(method, "/admin" + p, body, { Authorization: `Bearer ${TOKEN}` });
const addr = { line1: "12 Mall Road", city: "Sonipat", state: "Haryana", pin: "131001" };
const home = { label: "Shop", name: "Asha", phone: "98110 12345", ...addr };
/* logs in by email + code; returns a fetch that sends the session cookie */
async function login(email) {
  await json("POST", "/auth/request", { email });
  const r = await json("POST", "/auth/verify", { email, code: codes[email] });
  const cookie = r.headers.get("set-cookie").split(";")[0];
  return (method, p, body) => json(method, p, body, { Cookie: cookie });
}
const items = [{ id: "round-cake-base", size: "10\"", colour: "gold", qty: 100, custom: true, text: "Asha Bakes" },
  { id: "kraft-paper-container", size: "750 ml", colour: "kraft", qty: 3 }];

describe("pricing", () => {
  test("defaults: every size at the SAMPLE from-price, no GST, no logo charge", async () => {
    const p = await (await fetch(base + "/pricing")).json();
    assert.deepEqual(p, { prices: {}, logoCharge: 0, gstRate: 0, sample: true, orders: true, upi: true });
  });

  test("owner sets per-size prices, logo charge and GST; bad values are refused", async () => {
    let r = await admin("PUT", "/pricing", { prices: { "round-cake-base": { "10\"": 650 } }, logoCharge: 150, gstRate: 18 });
    assert.equal(r.status, 200);
    const t = await r.json();
    assert.equal(t.products.find(p => p.id === "round-cake-base").sizes.find(s => s.size === "10\"").paise, 650);
    for (const bad of [{ prices: { nope: { "1": 1 } } }, { prices: { "round-cake-base": { "9\"": 100 } } }, { prices: { "round-cake-base": { "10\"": 6.5 } } },
      { prices: { "round-cake-base": { "10\"": 0 } } }, { gstRate: 40 }, { logoCharge: -1 }]) {
      assert.equal((await admin("PUT", "/pricing", bad)).status, 422, JSON.stringify(bad));
    }
    assert.equal((await json("PUT", "/admin/pricing", { gstRate: 5 })).status, 401);
  });
});

describe("orders", () => {
  let order, asha, addressId;
  before(async () => {
    asha = await login("asha@example.com");
    addressId = (await (await asha("POST", "/account/addresses", home)).json()).id;
  });

  test("ordering needs a login", async () => {
    assert.equal((await json("POST", "/orders", { addressId, items })).status, 401);
  });

  test("order is priced on the server, whatever the browser says; no invoice until paid", async () => {
    const r = await asha("POST", "/orders", { addressId, items: items.map(i => ({ ...i, unit: 1 })) });
    assert.equal(r.status, 201);
    order = await r.json();
    /* 100 × (₹6.50 + ₹1.50 logo) + 3 × ₹10 = ₹830; GST 18 % per line = ₹144 + ₹5.40 = ₹149.40;
       ₹979.40 rounded to the rupee (round off −₹0.40), as on the tax invoice */
    assert.equal(order.total, 97900);
    assert.match(order.ref, /^SO-\d\d-\d{4}$/);
    assert.equal(order.invoiceNo, undefined);
    assert.equal(placed.length, 1);
    assert.equal(placed[0].email, "asha@example.com");      /* the login email, not something typed */
    assert.equal(placed[0].shipping.name, "Asha");
  });

  test("validation: empty cart, someone else's or no address; honeypot", async () => {
    assert.match((await (await asha("POST", "/orders", { addressId, items: [] })).json()).error, /empty/);
    assert.match((await (await asha("POST", "/orders", { items })).json()).error, /delivery address/);
    const bob = await login("bob@example.com");
    assert.match((await (await bob("POST", "/orders", { addressId, items })).json()).error, /delivery address/);
    assert.equal((await asha("POST", "/orders", { addressId, items, website: "spam.example" })).status, 400);
  });

  test("the order link needs the order's token", async () => {
    assert.equal((await fetch(`${base}/orders/${order.ref}?t=wrong`)).status, 404);
    const o = await (await fetch(`${base}/orders/${order.ref}?t=${order.token}`)).json();
    assert.equal(o.status, "pending_payment");
    assert.equal(o.invoiceNo, null);
    assert.equal(o.paidAt, null);
    assert.equal(o.items[0].logoId, undefined);
    assert.equal(o.token, undefined);
  });

  test("a second order; the customer sees both in their account", async () => {
    await asha("POST", "/orders", { addressId, items: [items[1]] });
    const mine = await (await asha("GET", "/account/orders")).json();
    assert.equal(mine.items.length, 2);
    assert.equal(mine.items[1].ref, order.ref);
    assert.equal(mine.items[1].token, order.token);
  });

  test("UPI QR: exact order amount and number from the server; needs the token", async () => {
    assert.equal((await fetch(`${base}/orders/${order.ref}/upi?t=wrong`)).status, 404);
    const q = await (await fetch(`${base}/orders/${order.ref}/upi?t=${order.token}`)).json();
    assert.equal(q.uri, `upi://pay?pa=test-merchant%40examplebank&pn=Test%20Shop%20%26%20Co&am=979.00&cu=INR&tr=${order.ref}&tn=Order%20${order.ref}`);
    assert.match(q.svg, /^<svg[^>]+viewBox/);
    assert.equal(q.amount, 97900);
  });

  test("UTR from the customer is stored as a hint only; the order stays unpaid", async () => {
    const claim = body => json("POST", `/orders/${order.ref}/claim`, body);
    assert.equal((await claim({ token: "wrong", utr: "412345678901" })).status, 404);
    assert.equal((await claim({ token: order.token, utr: "12" })).status, 422);
    assert.equal((await claim({ token: order.token, utr: "<script>" })).status, 422);
    const o = await (await claim({ token: order.token, utr: " 4123 4567 8901 " })).json();
    assert.equal(o.paymentClaim, "412345678901");
    assert.equal(o.status, "pending_payment");
    assert.equal(o.paidAt, null);
    const a = await (await admin("GET", `/orders/${order.ref}`)).json();
    assert.match(a.activity.at(-1).note, /UTR 412345678901 — check the bank/);
  });

  test("UPI off without a valid UPI ID", async () => {
    for (const vpa of ["", "not-a-upi-id", "a@1bank"]) {
      const s = createApp({ db, config: { ...config, upi: { vpa } }, notifier, log: quiet }).listen(0, "127.0.0.1");
      await new Promise(r => s.once("listening", r));
      const u = `http://127.0.0.1:${s.address().port}/api`;
      assert.equal((await (await fetch(u + "/pricing")).json()).upi, false, vpa);
      assert.equal((await fetch(`${u}/orders/${order.ref}/upi?t=${order.token}`)).status, 404);
      s.close();
    }
  });

  test("inbox: unpaid orders must be marked paid first; paying numbers the invoice and emails it; then ships", async () => {
    assert.equal((await admin("PATCH", `/orders/${order.ref}`, { status: "shipped" })).status, 422);
    assert.equal((await admin("POST", `/orders/${order.ref}/send-invoice`)).status, 422);
    const paid = await (await admin("PATCH", `/orders/${order.ref}`, { status: "paid", paymentRef: "UTR 1234", note: "Bank transfer" })).json();
    assert.equal(paid.status, "paid");
    assert.equal(paid.paymentRef, "UTR 1234");
    assert.ok(paid.paidAt);
    assert.match(paid.invoiceNo, /^SBAI\/WEB\/\d{4}-\d\d\/1$/);
    assert.ok(paid.invoiceSentAt);
    assert.equal(invoices.length, 1);
    assert.equal(invoices[0].email, "asha@example.com");
    assert.ok(paid.activity.some(a => /UTR 1234 · Bank transfer/.test(a.note || "")));
    assert.match(paid.activity.at(-1).note, /Invoice SBAI\/WEB\/\d{4}-\d\d\/1 emailed to asha@example.com/);
    assert.equal((await admin("POST", `/orders/${order.ref}/send-invoice`)).status, 200);
    assert.equal(invoices.length, 2);
    const shipped = await (await admin("PATCH", `/orders/${order.ref}`, { status: "shipped", note: "Docket 123" })).json();
    assert.equal(shipped.status, "shipped");
    assert.equal((await admin("PATCH", `/orders/${order.ref}`, { status: "paid" })).status, 422);
    const list = await (await admin("GET", "/orders?status=open")).json();
    assert.equal(list.total, 2);   /* shipped + the second order, still awaiting payment */
    assert.equal(list.counts.pending_payment, 1);
    const o = await (await admin("GET", `/orders/${order.ref}`)).json();
    assert.equal(o.token, order.token);
    assert.equal((await json("PATCH", `/admin/orders/${order.ref}`, { status: "delivered" })).status, 401);
    /* once paid, no QR and no more UTR claims */
    assert.equal((await fetch(`${base}/orders/${order.ref}/upi?t=${order.token}`)).status, 409);
    assert.equal((await json("POST", `/orders/${order.ref}/claim`, { token: order.token, utr: "412345678902" })).status, 409);
  });

  test("invoice settings, HSN codes and e-invoice details end up on the invoice page", async () => {
    let r = await admin("PUT", "/invoice-settings", { gstin: "06ABSFS9754Q1ZU", bankName: "HDFC BANK LTD", bankIfsc: "hdfc0004400", bankAccount: "12345678", terms: "Subject to HARYANA Jurisdiction only." });
    const p = await r.json();
    assert.equal(p.bankIfsc, "HDFC0004400");
    assert.equal(p.nextNo, 2);                                 /* invoice 1 was used above */
    for (const bad of [{ gstin: "BAD" }, { bankIfsc: "X" }, { bankAccount: "12ab" }, { prefix: "a//b" }, { nextNo: 1 }]) {
      assert.equal((await admin("PUT", "/invoice-settings", bad)).status, 422, JSON.stringify(bad));
    }
    assert.equal((await (await admin("PUT", "/invoice-settings", { nextNo: 150 })).json()).example.endsWith("/150"), true);
    r = await admin("PUT", "/pricing", { hsn: { "round-cake-base": "48236900" } });
    assert.equal((await r.json()).products.find(x => x.id === "round-cake-base").hsn, "48236900");
    assert.equal((await admin("PUT", "/pricing", { hsn: { "round-cake-base": "12" } })).status, 422);
    assert.equal((await admin("PATCH", `/orders/${order.ref}`, { einvoice: { irn: "short" } })).status, 422);
    const irn = "a".repeat(64);
    const o = await (await admin("PATCH", `/orders/${order.ref}`, { einvoice: { irn, ackNo: "132629403918282", ackDate: "2026-10-19 12:49:00", vehicleNo: "dl01lap5816" } })).json();
    assert.equal(o.vehicleNo, "DL01LAP5816");
    const page = await fetch(`${base}/orders/${order.ref}/invoice?t=${order.token}`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /script-src 'nonce-/);
    const html = await page.text();
    for (const s of ["TAX INVOICE", "06ABSFS9754Q1ZU", "48236900", irn, "DL01LAP5816", "HDFC0004400", "Haryana ( 06 )", "Add : CGST", order.ref]) assert.ok(html.includes(s), s);
    assert.equal((await fetch(`${base}/orders/${order.ref}/invoice?t=wrong`)).status, 404);
  });

  test("quote requests use the same prices", async () => {
    const r = await json("POST", "/enquiries", { kind: "quote", name: "Q", phone: "9811864847", items: [items[0]] });
    assert.equal((await r.json()).estimate, 800);
  });
});
