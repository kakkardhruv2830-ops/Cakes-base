/* Customer login (email + one-time code), sessions, saved addresses, PIN-code lookup, invoice email HTML. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { financialYear, rupeesInWords, taxInvoiceHtml } from "../src/invoice.js";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-account-"));
const config = { dataDir, adminToken: "", corsOrigins: [], logoMaxBytes: 5e6, logoKeepDays: 30, trustProxy: "",
  enquiryLimit: 50, uploadLimit: 50, orderLimit: 50, upi: {} };
const codes = {};
const notifier = { enabled: false, customerMail: true, enquiry: async () => {}, loginCode: async (e, c) => { codes[e] = c; return true; } };
const quiet = { info() {}, error() {} };
const pinCalls = [];
let pinDown = false;
const fakeFetch = async url => {
  pinCalls.push(url);
  if (pinDown) throw new Error("network down");
  const pin = url.split("/").pop();
  const body = pin === "131029"
    ? [{ Status: "Success", PostOffice: [{ Name: "Jatheri", District: "Sonipat", State: "Haryana" }, { Name: "Rai", District: "Sonipat", State: "Haryana" }] }]
    : [{ Status: "Error", PostOffice: null }];
  return new Response(JSON.stringify(body), { status: 200 });
};
let db, server, base;
before(async () => {
  db = openDb(dataDir);
  server = createApp({ db, config, notifier, log: quiet, fetchImpl: fakeFetch }).listen(0, "127.0.0.1");
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const json = (method, p, body, headers = {}) => fetch(base + p, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const as = cookie => (method, p, body) => json(method, p, body, { Cookie: cookie });

describe("login with an email code", () => {
  let cookie;
  test("bad email refused; a code is sent; asking again at once is refused", async () => {
    assert.equal((await json("POST", "/auth/request", { email: "nope" })).status, 422);
    const r = await json("POST", "/auth/request", { email: "Asha@Example.com" });
    assert.deepEqual(await r.json(), { ok: true, minutes: 10 });
    assert.match(codes["asha@example.com"], /^\d{6}$/);
    assert.equal((await json("POST", "/auth/request", { email: "asha@example.com" })).status, 429);
    /* the code is stored hashed, never in plain text */
    assert.ok(!JSON.stringify(db.prepare("SELECT * FROM login_codes").all()).includes(codes["asha@example.com"]));
  });

  test("wrong code counts down; the right code logs in with an HttpOnly cookie", async () => {
    const wrong = codes["asha@example.com"] === "000000" ? "111111" : "000000";
    const r = await json("POST", "/auth/verify", { email: "asha@example.com", code: wrong });
    assert.equal(r.status, 422);
    assert.match((await r.json()).error, /4 tries left/);
    const ok = await json("POST", "/auth/verify", { email: "ASHA@example.com", code: codes["asha@example.com"] });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { email: "asha@example.com", name: "", phone: "" });
    const set = ok.headers.get("set-cookie");
    assert.match(set, /sb_session=[\w-]{40,}/);
    assert.match(set, /HttpOnly/);
    assert.match(set, /SameSite=Lax/);
    cookie = set.split(";")[0];
    /* a used code cannot be used again */
    assert.equal((await json("POST", "/auth/verify", { email: "asha@example.com", code: codes["asha@example.com"] })).status, 422);
  });

  test("me, profile, logout", async () => {
    const me = as(cookie);
    assert.equal(await (await json("GET", "/auth/me")).json(), null);
    assert.equal((await (await me("GET", "/auth/me")).json()).email, "asha@example.com");
    assert.equal((await me("PATCH", "/account", { name: "Asha", phone: "12" })).status, 422);
    assert.equal((await (await me("PATCH", "/account", { name: "Asha", phone: "98110 12345" })).json()).name, "Asha");
    await me("POST", "/auth/logout");
    assert.equal(await (await me("GET", "/auth/me")).json(), null);
  });

  test("five wrong codes lock that code", async () => {
    await json("POST", "/auth/request", { email: "eve@example.com" });
    for (let i = 0; i < 5; i++) await json("POST", "/auth/verify", { email: "eve@example.com", code: codes["eve@example.com"] === "000000" ? "111111" : "000000" });
    const r = await json("POST", "/auth/verify", { email: "eve@example.com", code: codes["eve@example.com"] });
    assert.match((await r.json()).error, /Too many wrong tries/);
  });

  test("DEV_ANY_OTP: any code works only with email off and outside production", async () => {
    for (const [extra, customerMail, want] of [[{}, false, 200], [{ production: true }, false, 422], [{}, true, 422]]) {
      const s = createApp({ db, config: { ...config, devAnyOtp: true, ...extra }, notifier: { ...notifier, customerMail }, log: { info() {}, error() {} } }).listen(0, "127.0.0.1");
      await new Promise(r => s.once("listening", r));
      const email = "any@example.com";
      db.prepare("DELETE FROM login_codes WHERE email = ?").run(email);
      db.prepare("INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?)").run(email, "0".repeat(64), Date.now() + 6e4, Date.now());
      const r = await fetch(`http://127.0.0.1:${s.address().port}/api/auth/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code: "111111" }) });
      assert.equal(r.status, want);
      s.close();
    }
  });

  test("without email set up, the code goes to the server log (local testing)", async () => {
    const lines = [];
    const s = createApp({ db, config, notifier: { ...notifier, customerMail: false }, log: { info: l => lines.push(l), error() {} } }).listen(0, "127.0.0.1");
    await new Promise(r => s.once("listening", r));
    await fetch(`http://127.0.0.1:${s.address().port}/api/auth/request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "dev@example.com" }) });
    s.close();
    assert.match(lines.join("\n"), /code for dev@example.com: \d{6}/);
  });
});

describe("saved addresses", () => {
  let me, other, a1, a2;
  before(async () => {
    for (const email of ["kiran@example.com", "ravi@example.com"]) await json("POST", "/auth/request", { email });
    const c1 = (await json("POST", "/auth/verify", { email: "kiran@example.com", code: codes["kiran@example.com"] })).headers.get("set-cookie").split(";")[0];
    const c2 = (await json("POST", "/auth/verify", { email: "ravi@example.com", code: codes["ravi@example.com"] })).headers.get("set-cookie").split(";")[0];
    me = as(c1); other = as(c2);
  });
  const shop = { label: "Shop", name: "Kiran", phone: "9811012345", line1: "12 Mall Road", city: "Sonipat", state: "Haryana", pin: "131029" };

  test("needs a login; validates PIN, phone and GSTIN", async () => {
    assert.equal((await json("GET", "/account/addresses")).status, 401);
    const bad = await (await me("POST", "/account/addresses", { ...shop, pin: "12", phone: "1", gstin: "BAD" })).json();
    for (const re of [/phone/, /PIN/, /GSTIN/]) assert.ok(bad.errors.some(e => re.test(e)), re);
  });

  test("add several; the first is the default; switch, edit and delete", async () => {
    let r = await (await me("POST", "/account/addresses", shop)).json();
    a1 = r.id;
    assert.equal(r.items[0].isDefault, true);
    r = await (await me("POST", "/account/addresses", { ...shop, label: "Warehouse", line1: "Plot 7", gstin: "06ABCDE1234F1Z5" })).json();
    a2 = r.id;
    assert.equal(r.items.length, 2);
    assert.equal(r.items.find(a => a.id === a1).isDefault, true);
    r = await (await me("POST", `/account/addresses/${a2}/default`)).json();
    assert.equal(r.items[0].id, a2);
    r = await (await me("PATCH", `/account/addresses/${a1}`, { ...shop, line1: "14 Mall Road" })).json();
    assert.equal(r.items.find(a => a.id === a1).line1, "14 Mall Road");
    r = await (await me("DELETE", `/account/addresses/${a2}`)).json();
    assert.deepEqual(r.items.map(a => [a.id, a.isDefault]), [[a1, true]]);
    /* the first address filled the empty profile */
    assert.equal((await (await me("GET", "/auth/me")).json()).name, "Kiran");
  });

  test("nobody else can see, edit or delete them", async () => {
    assert.equal((await (await other("GET", "/account/addresses")).json()).items.length, 0);
    assert.equal((await other("PATCH", `/account/addresses/${a1}`, shop)).status, 404);
    assert.equal((await other("DELETE", `/account/addresses/${a1}`)).status, 404);
  });
});

describe("PIN code lookup", () => {
  test("fills city, state and areas; cached after the first call", async () => {
    const r = await (await fetch(base + "/pincode/131029")).json();
    assert.deepEqual(r, { pin: "131029", city: "Sonipat", state: "Haryana", areas: ["Jatheri", "Rai"] });
    const n = pinCalls.length;
    await fetch(base + "/pincode/131029");
    assert.equal(pinCalls.length, n);
  });
  test("bad, unknown and unreachable", async () => {
    assert.equal((await fetch(base + "/pincode/012345")).status, 422);
    assert.equal((await fetch(base + "/pincode/999999")).status, 404);
    pinDown = true;
    assert.equal((await fetch(base + "/pincode/110001")).status, 503);
    assert.equal((await fetch(base + "/pincode/131029")).status, 200);   /* still served from the cache */
    pinDown = false;
  });
});

describe("tax invoice", () => {
  const order = (state, extra = {}) => ({ ref: "SO-26-0001", invoiceNo: "SBAI/WEB/2026-27/1", invoiceAt: "2026-12-15T10:00:00Z", paidAt: "2026-12-15T10:00:00Z",
    email: "a@b.c", name: "Asha", company: "<script>x</script>", gstin: "07ASDPK1255C2Z7", subtotal: 840750, gst: 151335, gstRate: 18, total: 992100, samplePrices: false,
    billing: { name: "A&B", line1: "1", city: "C", state, pin: "110018" }, shipping: { name: "A&B", line1: "1", city: "C", state, pin: "110018" },
    items: [{ productId: "round-cake-base", name: "Round", size: "12\"", colour: "white", qty: 150, unit: 1340, line: 201000, custom: true, text: "<img src=x>" },
      { productId: "square-cake-base", name: "Square", size: "18\"", colour: "white", qty: 350, unit: 1828, line: 639750 }], ...extra });
  const profile = { legalName: "Shree Balaji Agro Industries", gstin: "06ABSFS9754Q1ZU", bankName: "HDFC BANK LTD", bankIfsc: "HDFC0004400", terms: "Subject to HARYANA Jurisdiction only." };

  test("amount in words and financial year, as on the owner's invoice", () => {
    assert.equal(rupeesInWords(992100), "NINE THOUSAND NINE HUNDRED AND TWENTY-ONE RUPEES ONLY");
    assert.equal(rupeesInWords(12345600), "ONE LAKH TWENTY-THREE THOUSAND FOUR HUNDRED AND FIFTY-SIX RUPEES ONLY");
    assert.equal(financialYear(new Date("2026-12-15T10:00:00Z")), "2026-27");
    assert.equal(financialYear(new Date("2027-03-31T17:00:00Z")), "2026-27");   /* 31 Mar, 10:30 pm IST */
    assert.equal(financialYear(new Date("2027-03-31T19:00:00Z")), "2027-28");   /* already 1 Apr in India */
  });
  test("other state: IGST; place of supply with state code; PAN from GSTIN; round off", () => {
    const h = taxInvoiceHtml(order("Delhi"), profile, { "round-cake-base": "48236900" });
    assert.match(h, /TAX INVOICE/);
    assert.match(h, /ORIGINAL FOR RECIPIENT/);
    assert.match(h, /06ABSFS9754Q1ZU/);
    assert.match(h, /Delhi \( 07 \)/);
    assert.match(h, /ASDPK1255C/);
    assert.match(h, /Add : IGST/);
    assert.doesNotMatch(h, /CGST/);
    assert.match(h, /48236900/);
    assert.match(h, /150\.00 PCS/);
    assert.match(h, /13\.400/);
    assert.match(h, /2,010\.000/);
    assert.match(h, /361\.80/);                 /* 18 % of ₹2,010 */
    assert.match(h, /Round off Amount<\/td><td[^>]*>0\.15/);
    assert.match(h, /₹9,921\.00/);
    assert.match(h, /HDFC0004400/);
    assert.doesNotMatch(h, /SAMPLE PRICES/);
    assert.doesNotMatch(h, /<\/td>"/);          /* no stray markup between cells */
    assert.doesNotMatch(h.replace(/<[^>]*>/g, ""), /">/);
  });
  test("same state (Haryana): CGST + SGST, half each", () => {
    const h = taxInvoiceHtml(order("Haryana"), profile, {});
    assert.match(h, /Add : CGST/);
    assert.match(h, /Add : SGST/);
    assert.doesNotMatch(h, /IGST/);
    assert.match(h, /9\.00/);
  });
  test("escapes customer text; marks sample prices", () => {
    const h = taxInvoiceHtml(order("Delhi", { samplePrices: true }), profile, {});
    assert.ok(!h.includes("<script>x"));
    assert.ok(!h.includes("<img src=x>"));
    assert.match(h, /&lt;SCRIPT&gt;|&lt;script&gt;/);
    assert.match(h, /SAMPLE PRICES — NOT A VALID TAX INVOICE/);
  });
});

test("sameSite refuses cross-site writes and lets the site's own through", async () => {
  const { sameSite } = await import("../src/http.js");
  const run = (method, headers) => {
    let err = null;
    sameSite(["https://shop.example"])({ method, get: h => headers[h] }, {}, e => { err = e || null; });
    return err?.status || 200;
  };
  assert.equal(run("POST", { "sec-fetch-site": "cross-site", origin: "https://evil.example" }), 403);
  assert.equal(run("POST", { "sec-fetch-site": "cross-site", origin: "https://shop.example" }), 200);
  assert.equal(run("POST", { "sec-fetch-site": "same-origin" }), 200);
  assert.equal(run("GET", { "sec-fetch-site": "cross-site" }), 200);
});
