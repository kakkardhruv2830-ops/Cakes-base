/* End-to-end API tests: a real server on a free port, a throwaway data folder. Run: npm test */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { cleanupLogos } from "../src/cleanup.js";

const TOKEN = "test-admin-token-1234567890";
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-api-"));
const config = { dataDir, adminToken: TOKEN, corsOrigins: ["http://127.0.0.1:5173"], logoMaxBytes: 5e6, logoKeepDays: 30, trustProxy: "", enquiryLimit: 30, uploadLimit: 30 };
const sent = [];
const notifier = { enabled: true, enquiry: async (e, items, logos) => { sent.push({ e, items, logos }); return true; } };
const quiet = { info() {}, error() {} };
let db, server, base;

before(async () => {
  db = openDb(dataDir);
  server = createApp({ db, config, notifier, log: quiet }).listen(0, "127.0.0.1");
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const post = (p, body, headers = {}) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const admin = (p, init = {}) => fetch(base + "/admin" + p, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...(init.headers || {}) } });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const uploadLogo = (buf, name = "logo.png", type = "image/png") => {
  const fd = new FormData(); fd.append("logo", new Blob([buf], { type }), name);
  return fetch(base + "/logos", { method: "POST", body: fd });
};

describe("public API", () => {
  test("health and catalogue", async () => {
    assert.deepEqual(await (await fetch(base + "/health")).json(), { ok: true, email: true });
    const c = await (await fetch(base + "/catalogue")).json();
    assert.equal(c.samplePrices, true);
    const round = c.products.find(p => p.id === "round-cake-base");
    assert.deepEqual(round.quantitySteps, [100, 500, 1000, 1500]);
    assert.ok(c.products.find(p => p.id === "cake-drum-board").colours.includes("mixed"));
  });

  test("bulk enquiry with only name and phone", async () => {
    const r = await post("/enquiries", { kind: "bulk", name: "Asha Bakers", phone: "+91 98100 00000", product: "1,000 pieces of 10\" round cake base" });
    assert.equal(r.status, 201);
    const j = await r.json();
    assert.match(j.ref, /^SB-\d\d-\d{4,}$/);
    assert.equal(j.estimate, 0);
    assert.equal(sent.at(-1).e.ref, j.ref);
  });

  test("quote with cart items: server works out the SAMPLE estimate", async () => {
    const r = await post("/enquiries", { kind: "quote", name: "Ravi", phone: "9811864847", email: "ravi@example.com", message: "Cart",
      items: [{ id: "round-cake-base", size: "8\"", colour: "gold", qty: 500 }, { id: "cake-drum-board", size: "30 cm", colour: "mixed", qty: 20 },
        { id: "kraft-paper-container", size: "750 ml", colour: "kraft", qty: 2 }] });
    assert.equal(r.status, 201);
    assert.equal((await r.json()).estimate, 4 * 500 + 35 * 20 + 10 * 2);
  });

  test("rejects items that are not in the catalogue", async () => {
    const bad = [
      [{ id: "no-such", size: "8\"", colour: "gold", qty: 100 }, /unknown product/],
      [{ id: "round-cake-base", size: "9\"", colour: "gold", qty: 100 }, /no size/],
      [{ id: "round-cake-base", size: "8\"", colour: "silver", qty: 100 }, /does not come in/],
      [{ id: "round-cake-base", size: "8\"", colour: "gold", qty: 250 }, /steps of 100, 500, 1000, 1500/],
      [{ id: "kraft-paper-container", size: "750 ml", colour: "kraft", qty: 1 }, /quantity must be 2/],
      [{ id: "cake-drum-board", size: "30 cm", colour: "gold", qty: 2, custom: true }, /not offered/],
    ];
    for (const [item, re] of bad) {
      const r = await post("/enquiries", { kind: "quote", name: "X", phone: "9811864847", items: [item] });
      assert.equal(r.status, 422);
      assert.match((await r.json()).error, re);
    }
  });

  test("needs a name and a real-looking phone; bad JSON is a 400", async () => {
    let r = await post("/enquiries", { kind: "bulk", name: "", phone: "abc" });
    assert.equal(r.status, 422);
    assert.equal((await r.json()).errors.length, 2);
    r = await fetch(base + "/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
    assert.equal(r.status, 400);
  });

  test("honeypot: bots get a 201 but nothing is stored", async () => {
    const before = db.prepare("SELECT COUNT(*) n FROM enquiries").get().n;
    const r = await post("/enquiries", { kind: "bulk", name: "Bot", phone: "1234567", website: "http://spam" });
    assert.equal(r.status, 201);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM enquiries").get().n, before);
  });

  test("logo upload checks the real file type, then rides along with the quote", async () => {
    assert.equal((await uploadLogo(Buffer.from("not an image"), "x.png")).status, 415);
    assert.equal((await uploadLogo(Buffer.from("<html><script>alert(1)</script>"), "x.svg", "image/svg+xml")).status, 415);
    assert.equal((await uploadLogo(Buffer.alloc(5e6 + 1, 1))).status, 413);
    const svg = await uploadLogo(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'), "l.svg", "image/svg+xml");
    assert.equal(svg.status, 201);
    const up = await uploadLogo(PNG);
    assert.equal(up.status, 201);
    const { id, type } = await up.json();
    assert.equal(type, "image/png");
    const r = await post("/enquiries", { kind: "quote", name: "Logo Co", phone: "9811864847",
      items: [{ id: "round-cake-base", size: "10\"", colour: "black", qty: 100, custom: true, logoId: id, text: "Logo Co Bakery" }] });
    assert.equal(r.status, 201);
    assert.equal(sent.at(-1).logos[0].id, id);
    const bad = await post("/enquiries", { kind: "quote", name: "Y", phone: "9811864847",
      items: [{ id: "round-cake-base", size: "10\"", colour: "black", qty: 100, custom: true, logoId: "feedface" }] });
    assert.equal(bad.status, 422);
  });

  test("rate limit: too many enquiries from one IP get a 429", async () => {
    const app = createApp({ db: openDb(":memory:"), config: { ...config, enquiryLimit: 2 }, notifier, log: quiet });
    const s = app.listen(0, "127.0.0.1"); await new Promise(r => s.once("listening", r));
    const send = () => fetch(`http://127.0.0.1:${s.address().port}/api/enquiries`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk", name: "Z", phone: "9811864847" }) });
    assert.deepEqual([(await send()).status, (await send()).status], [201, 201]);
    const r = await send();
    assert.equal(r.status, 429);
    assert.ok(+r.headers.get("retry-after") > 0);
    s.close();
  });

  test("CORS only for the allowed origin", async () => {
    const ok = await fetch(base + "/health", { headers: { Origin: "http://127.0.0.1:5173" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "http://127.0.0.1:5173");
    const no = await fetch(base + "/health", { headers: { Origin: "https://evil.example" } });
    assert.equal(no.headers.get("access-control-allow-origin"), null);
  });
});

describe("owner inbox (admin API)", () => {
  test("switched off without ADMIN_TOKEN, and says why", async () => {
    const s = createApp({ db: openDb(":memory:"), config: { ...config, adminToken: "" }, notifier, log: quiet }).listen(0, "127.0.0.1");
    await new Promise(r => s.once("listening", r));
    const r = await fetch(`http://127.0.0.1:${s.address().port}/api/admin/stats`, { headers: { Authorization: "Bearer " } });
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /ADMIN_TOKEN/);
    s.close();
  });

  test("needs the token", async () => {
    assert.equal((await fetch(base + "/admin/enquiries")).status, 401);
    assert.equal((await fetch(base + "/admin/enquiries", { headers: { Authorization: "Bearer wrong" } })).status, 401);
  });

  test("list, search, read, move through statuses with notes", async () => {
    const list = await (await admin("/enquiries")).json();
    assert.equal(list.total, 3);
    assert.equal(list.items[0].name, "Logo Co");
    assert.equal(list.items[0].ip_hash, undefined);
    assert.equal((await (await admin("/enquiries?q=Asha")).json()).total, 1);

    const ref = list.items[0].ref;
    const one = await (await admin(`/enquiries/${ref}`)).json();
    assert.equal(one.items[0].print_text, "Logo Co Bakery");
    assert.equal(one.activity.length, 1);

    let r = await admin(`/enquiries/${ref}`, { method: "PATCH", body: JSON.stringify({ status: "quoted", note: "Sent rate card on WhatsApp" }) });
    assert.equal(r.status, 200);
    const upd = await r.json();
    assert.equal(upd.status, "quoted");
    assert.deepEqual(upd.activity.at(-1), { ...upd.activity.at(-1), status_from: "new", status_to: "quoted", note: "Sent rate card on WhatsApp" });
    assert.equal((await admin(`/enquiries/${ref}`, { method: "PATCH", body: JSON.stringify({ status: "shipped" }) })).status, 422);
    assert.equal((await admin("/enquiries/SB-00-9999")).status, 404);

    const stats = await (await admin("/stats")).json();
    assert.equal(stats.counts.quoted, 1);
    assert.equal(stats.counts.new, 2);
    assert.equal((await (await admin("/enquiries?status=open")).json()).total, 3);
  });

  test("logo download is an attachment and sandboxed", async () => {
    const one = await (await admin("/enquiries?q=Logo")).json();
    const full = await (await admin(`/enquiries/${one.items[0].ref}`)).json();
    const r = await admin(`/logos/${full.items[0].logo_id}`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition"), /attachment/);
    assert.match(r.headers.get("content-security-policy"), /sandbox/);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
  });

  test("CSV export escapes formulas", async () => {
    await post("/enquiries", { kind: "bulk", name: "=HYPERLINK(\"x\")", phone: "9811864847" });
    const bytes = Buffer.from(await (await admin("/export.csv")).arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);   /* BOM, so Excel opens it as UTF-8 */
    const csv = bytes.toString("utf8");
    assert.match(csv, /ref,created_at/);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  });

  test("cleanup keeps logos used in enquiries, drops old unused ones", async () => {
    db.prepare("UPDATE logos SET created_at = '2000-01-01T00:00:00.000Z'").run();
    assert.equal(cleanupLogos(db, config), 1);       /* the SVG that was never sent */
    assert.equal(db.prepare("SELECT COUNT(*) n FROM logos").get().n, 1);
  });
});
