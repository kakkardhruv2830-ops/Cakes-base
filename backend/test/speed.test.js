// The shop must not get slower as orders and customers grow: lists come page by page, invoice files stay out of lists, queries use indexes.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(5).toString("hex");
let site, db, admin, users, tag;
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js")); site = await startSite(); admin = (await sessionFor(db)).headers; tag = "pg" + rnd();
  await db.user.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ email: `${tag}-${i}@example.test`, name: `${tag} ${i}`, createdAt: new Date(Date.now() + i * 1000) })) });
  users = await db.user.findMany({ where: { email: { startsWith: tag } }, orderBy: { createdAt: "desc" } });
  const a = JSON.stringify({ name: "x", line1: "x", city: "x", state: "Delhi", pincode: "110001" });
  for (const [i, u] of users.slice(0, 12).entries()) await db.order.create({ data: { number: `T-${tag}-${i}`, userId: u.id, paymentMethod: "UPI", subtotalPaise: 100, totalPaise: 100, email: u.email, customerName: u.name, shippingAddress: a, billingAddress: a, idempotencyKey: `${tag}${i}`,
    items: { create: { productName: "Board", sku: "T", slug: "x", sizeLabel: "8", colourName: "Gold", qty: 1, unitPricePaise: 100, lineTotalPaise: 100, priceIsSample: false } }, invoice: { create: { number: `I-${tag}-${i}`, snapshot: "{}", pdf: Buffer.from("%PDF-stored") } } } });
});
after(async () => { if (skip) return; await site.stop(); await db.$disconnect(); });
const get = async p => { const r = await site.get("/api/admin/" + p, admin); assert.equal(r.status, 200, p + r.text.slice(0, 200)); return r.json(); };

it("customers come page by page, with the totals of all pages", async () => {
  const a = await get(`customers?q=${tag}&size=10`), b = await get(`customers?q=${tag}&size=10&page=3`);
  assert.equal(a.customers.length, 10); assert.equal(a.total, 30); assert.equal(a.pages, 3); assert.equal(b.customers.length, 10);
  assert.ok(!b.customers.some(x => a.customers.some(y => y.id === x.id)));
});
it("a link to one customer opens the page that customer is on", async () => {
  const r = await get(`customers?q=${tag}&size=10&open=${users[14].id}`); assert.equal(r.page, 2); assert.ok(r.customers.some(c => c.id === users[14].id));
});
it("invoices and emails come page by page, and search looks at all of them", async () => {
  const a = await get(`invoices?q=${tag}&size=10`); assert.equal(a.invoices.length, 10); assert.equal(a.total, 12);
  assert.equal((await get(`invoices?q=${users[0].email}`)).total, 1);
  await db.emailLog.createMany({ data: Array.from({ length: 12 }, () => ({ to: `${tag}@example.test`, kind: "t", subject: "t", status: "FAILED" })) });
  const e = await get("emails?status=FAILED&size=10"); assert.equal(e.emails.length, 10); assert.ok(e.total >= 12 && e.pages >= 2);
});
it("an order or a list never carries the invoice file, but the file itself opens exactly as stored", async () => {
  const o = await db.order.findFirst({ where: { number: `T-${tag}-0` }, include: { invoice: true } }); assert.ok(o.invoice && !("pdf" in o.invoice));
  const r = await site.get(`/api/admin/invoices/${o.invoice.id}/pdf`, admin); assert.equal(r.text, "%PDF-stored");
  const { issueInvoice } = await import("../src/invoice.js"); await issueInvoice(o.id);        // issued already: must not be drawn again
  assert.equal(Buffer.from((await db.invoice.findUnique({ where: { id: o.invoice.id }, select: { pdf: true } })).pdf).toString(), "%PDF-stored");
});
it("text is sent compressed; hashed files are kept for a year, pages and private answers are not", async () => {
  const page = await site.get("/", { "accept-encoding": "br, gzip" }); assert.equal(page.headers["content-encoding"], "br"); assert.equal(page.headers["cache-control"], "no-cache");
  const js = brotliDecompressSync(page.buf).toString().match(/static\/index-[\w-]+\.js/)[0], f = await site.get("/" + js, { "accept-encoding": "gzip" });
  assert.equal(f.headers["content-encoding"], "gzip"); assert.match(f.headers["cache-control"], /max-age=31536000.*immutable/);
  for (const p of ["/api/auth/me", "/api/admin/auth/me", "/api/orders"]) assert.match((await site.get(p)).headers["cache-control"], /no-store/, p);
  assert.equal((await site.get("/static/none.js")).status, 404);
});
it("the busiest questions use an index instead of reading the whole table", async () => {
  const uid = users[0].id, ask = async sql => { const r = await db.$queryRawUnsafe("EXPLAIN " + sql); const key = r[0].key ?? r[0].f6; /* MySQL 9 names the columns f0…f11 through Prisma; the 7th is "key" */ assert.ok(key, `${sql} → no index`); return r[0]; };
  await ask(`SELECT * FROM \`Order\` WHERE userId = ${uid} ORDER BY placedAt DESC`);
  for (const [t, keys] of Object.entries({ Order: ["userId,placedAt", "status,placedAt", "paymentStatus,placedAt"], Payment: ["status,paidAt"], Invoice: ["issuedAt"], EmailLog: ["status,id", "createdAt"], User: ["role,createdAt"], Session: ["expiresAt"],
    OtpChallenge: ["createdAt"], CheckoutSession: ["stage,expiresAt"], PaymentSession: ["status,expiresAt"], InventoryTransaction: ["variantId,createdAt", "orderId,reason"], Product: ["status,sortOrder"] })) {
    const by = {}; for (const r of await db.$queryRawUnsafe(`SHOW INDEX FROM \`${t}\``)) (by[r.Key_name] ??= [])[Number(r.Seq_in_index) - 1] = r.Column_name;
    for (const k of keys) assert.ok(Object.values(by).some(c => c.join(",").startsWith(k)), `${t} needs an index on ${k}`);
  }
});
