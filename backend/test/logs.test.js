// Settings → Logs: orders, stock, new customers, enquiries and admin actions in one list, newest first.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), key = "LG" + crypto.randomBytes(5).toString("hex").toUpperCase();
let db, site, owner, manager, extra, customer, variant, order, cat;
const logs = async (query = "", who = owner) => { const r = await site.get(`/api/admin/logs${query}`, who.headers); return { status: r.status, ...JSON.parse(r.text) }; };
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js"));
  owner = await sessionFor(db); manager = await sessionFor(db, "MANAGER"); extra = await sessionFor(db, "INVENTORY_MANAGER");
  await db.user.update({ where: { id: extra.user.id }, data: { permissions: '["activity:read"]' } });
  customer = await db.user.create({ data: { email: `${key.toLowerCase()}@example.test`, name: `Buyer ${key}` } });
  cat = await db.category.create({ data: { slug: "logs-" + key.toLowerCase(), name: key, label: key } });
  const p = await db.product.create({ data: { slug: "lg-" + key.toLowerCase(), name: `Board ${key}`, categoryId: cat.id, short: "", description: "", material: "", variants: { create: { sizeLabel: '8"', colourKey: "gold", sku: key, stock: 100 } } }, include: { variants: true } });
  variant = p.variants[0];
  order = await db.order.create({ data: { number: key, userId: customer.id, paymentMethod: "COD", subtotalPaise: 100, totalPaise: 100, customerName: customer.name, email: customer.email, shippingAddress: "{}", billingAddress: "{}", idempotencyKey: key, history: { create: { status: "PENDING", note: "Order placed" } } } });
  await db.orderStatusHistory.create({ data: { orderId: order.id, status: "SHIPPED", note: "Sent by road", adminId: owner.user.id } });
  await db.enquiry.create({ data: { name: `Asker ${key}`, phone: "9000000000", source: "CONTACT" } });
  site = await startSite();
});
after(async () => { if (skip) return; await db.product.updateMany({ where: { categoryId: cat.id }, data: { status: "ARCHIVED" } }); await site.stop(); await db.$disconnect(); });

it("a new order, its next step, a new customer and an enquiry are listed", async () => {
  const d = await logs(`?q=${key}`), titles = d.logs.map(l => l.title);
  assert.equal(d.status, 200);
  for (const t of ["New order received", "Order Dispatched", "New customer", "New enquiry"]) assert.equal(titles.filter(x => x === t).length, 1, t);
  const sent = d.logs.find(l => l.title === "Order Dispatched");
  assert.equal(sent.by, "Session Test"); assert.equal(sent.item, key); assert.equal(sent.link, `/orders/${order.id}`);
});
it("adding and removing stock in admin is listed once each, with the pieces and who did it", async () => {
  for (const body of [{ mode: "add", qty: 50, note: "" }, { mode: "remove", qty: 20, note: "Sold in shop" }]) assert.equal((await site.get(`/api/admin/inventory/${variant.id}/adjust`, owner.headers, "POST", body)).status, 200);
  const d = await logs(`?q=${key}`), stock = d.logs.filter(l => l.kind === "stock");
  assert.deepEqual(stock.map(l => [l.title, l.change, l.stock, l.by]), [["Stock removed", -20, 130, "Session Test"], ["Stock added", 50, 150, "Session Test"]]);
  assert.equal(d.logs.filter(l => l.action === "inventory.adjust").length, 0);
});
it("the list is newest first, pages don't repeat or miss a line, and one kind can be chosen", async () => {
  const one = await logs(), two = await logs("?page=2"), all = [...one.logs, ...two.logs];
  assert.equal(new Set(all.map(l => l.id)).size, all.length); assert.ok(all.every((l, i) => !i || all[i - 1].at >= l.at));
  assert.equal(all.length, Math.min(one.total, 100)); assert.equal((await logs("?page=999999")).page, one.pages);
  assert.ok((await logs("?kind=customers")).logs.every(l => l.kind === "customers"));
});
it("only admins allowed to read the activity see it, and only the parts their role may see", async () => {
  assert.equal((await site.get("/api/admin/logs")).status, 401); assert.equal((await logs("", manager)).status, 403);
  const d = await logs(`?q=${key}`, extra);
  assert.deepEqual(d.kinds, ["stock", "admin"]); assert.ok(d.logs.length && d.logs.every(l => ["stock", "admin"].includes(l.kind)));
  assert.equal((await logs(`?kind=customers&q=${key}`, extra)).total, 0);
});
