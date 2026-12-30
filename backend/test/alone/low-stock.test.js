// Low stock email (owner, 30 Dec 2026): every product row has its own limit; one email when the pieces left to sell drop below it.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { db } from "../../src/core.js";
import { lowStockMail } from "../../src/lowStock.js";
import { mailbox } from "../helpers/mailbox.js";
import { sessionFor, skip, startSite } from "../helpers/site.js";

let box, site, owner, vs, old;
/* what the website's timer and the cron job do, in a process of its own with the local mailbox */
const check = (env = {}) => promisify(execFile)(process.execPath, ["--input-type=module", "-e", `const m=await import("./src/mail.js"),l=await import("./src/lowStock.js"),{db}=await import("./src/core.js");await m.reloadMail();await l.lowStock();await db.$disconnect()`],
  { cwd: path.join(import.meta.dirname, "../.."), env: { ...process.env, ...box.env, ...env } });
const change = async (v, body) => { const r = await site.get(`/api/admin/inventory/${v.id}/adjust`, { ...owner.headers, "x-requested-with": "fetch" }, "POST", body); assert.equal(r.status, 200, r.text); return r.json().variant; };
const text = raw => { const m = Buffer.from(JSON.parse(raw).raw, "base64url").toString(); return m.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); };
const mails = () => box.mails.map(m => { try { return text(m); } catch { return m.replace(/=\r?\n/g, ""); } }).filter(m => m.includes(owner.user.email));

before(async () => {
  if (skip) return;
  box = await mailbox(); site = await startSite(); owner = await sessionFor(db);
  old = await db.productVariant.findMany({ where: { active: true, product: { status: "PUBLISHED" } }, take: 3, orderBy: { id: "asc" } });
  vs = old;
  await db.productVariant.updateMany({ data: { lowStockAt: 0, lowStockMailedAt: null } });
  await db.emailLog.deleteMany({ where: { kind: "admin_low_stock" } });
});
after(async () => {
  if (skip) return;
  for (const v of old) await db.productVariant.update({ where: { id: v.id }, data: { stock: v.stock, reserved: v.reserved, trackStock: v.trackStock, lowStockAt: v.lowStockAt, lowStockMailedAt: null } });
  await db.inventoryTransaction.deleteMany({ where: { adminId: owner.user.id } });
  await db.user.delete({ where: { id: owner.user.id } }).catch(() => {});
  await site.stop(); box.stop(); await db.$disconnect();
});

test("each product has its own limit, and only the one below it is mailed, once, until it is restocked", { skip }, async () => {
  const [a, b] = vs;
  await db.productVariant.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { stock: 0, reserved: 0 } });
  await change(a, { mode: "add", qty: 100, lowStockAt: 50 });
  await change(b, { mode: "add", qty: 100, lowStockAt: 20 });
  await check(); assert.equal(mails().length, 0, "nothing is low yet");
  await change(a, { mode: "remove", qty: 50, note: "test" }); await change(b, { mode: "remove", qty: 60, note: "test" });
  await check(); assert.equal(mails().length, 0, "exactly at the limit is not less than it; 40 is above the other product's 20");
  await change(a, { mode: "remove", qty: 1, note: "test" });
  await check(); assert.equal(mails().length, 1);
  const m = mails()[0];
  assert.ok(m.includes("Subject: =?UTF-8?Q?Low_stock=3A_")); assert.ok(m.includes(a.sku) && !m.includes(b.sku));
  assert.ok(m.includes("Current quantity left: 49 pieces") && m.includes("Your limit: 50 pieces"));
  await change(a, { mode: "remove", qty: 9, note: "test" });
  await check(); assert.equal(mails().length, 1, "not again while it stays low");
  await change(a, { mode: "add", qty: 60 }); await check();
  await change(a, { mode: "remove", qty: 80, note: "test" });
  await check(); assert.equal(mails().length, 2, "again after a restock");
});

test("pieces kept for open orders count as gone, and two checks at the same moment send one email", { skip }, async () => {
  const c = vs[2], n = mails().length;
  await db.productVariant.update({ where: { id: c.id }, data: { stock: 100, reserved: 75, trackStock: true, lowStockAt: 30 } });
  await Promise.all([check(), check()]);
  assert.equal(mails().length, n + 1); 
  for (const t of ["Current quantity left: 25 pieces", "Total in inventory: 100 pieces", "Kept for open orders: 75 pieces"]) assert.ok(mails().at(-1).includes(t), t);
});

test("no limit, no quantity set, or not on sale: no email", { skip }, async () => {
  const c = vs[2], n = mails().length, set = data => db.productVariant.update({ where: { id: c.id }, data: { stock: 5, reserved: 0, trackStock: true, active: true, lowStockAt: 30, lowStockMailedAt: null, ...data } });
  for (const x of [{ lowStockAt: 0 }, { trackStock: false }, { active: false }]) { await set(x); await check(); }
  await set({ lowStockAt: 0 }); assert.equal(mails().length, n);
});

test("an email that could not be sent is tried again later, not forgotten", { skip }, async () => {
  const c = vs[2], n = mails().length;
  await db.productVariant.update({ where: { id: c.id }, data: { stock: 5, reserved: 0, trackStock: true, lowStockAt: 30, lowStockMailedAt: null } });
  const broken = box.env.NODE_OPTIONS.replace(/base64,([^"]+)/, (_, b) => "base64," + Buffer.from(`globalThis.fetch=async()=>{throw new Error("down")}`).toString("base64"));
  await check({ NODE_OPTIONS: broken });
  assert.equal((await db.productVariant.findUnique({ where: { id: c.id } })).lowStockMailedAt, null);
  assert.equal(await db.emailLog.count({ where: { kind: "admin_low_stock", status: "FAILED", to: owner.user.email } }), 1);
  await check(); assert.equal(mails().length, n, "waits 15 minutes after a failure");
  await db.emailLog.updateMany({ where: { kind: "admin_low_stock", status: "FAILED" }, data: { createdAt: new Date(Date.now() - 16 * 6e4) } });
  await check(); assert.equal(mails().length, n + 1);
});

test("several products share one email, and names are safe in it", () => {
  const i = { name: `Base 8", <b>Gold</b>`, sku: "CB08", left: 1, limit: 1500, stock: 1, reserved: 0 };
  assert.equal(lowStockMail([i]).subject, `Low stock: Base 8", <b>Gold</b> (1 piece left)`);
  const m = lowStockMail([i, { ...i, sku: "CB10", left: 20 }]);
  assert.equal(m.subject, "Low stock: 2 products are below their limit");
  assert.ok(m.html.includes("CB08") && m.html.includes("CB10") && m.html.includes("&lt;b&gt;Gold") && !m.html.includes("<b>Gold"));
  assert.match(m.text, /CB10\): 20 pieces left, limit 1,500 pieces/);
});
