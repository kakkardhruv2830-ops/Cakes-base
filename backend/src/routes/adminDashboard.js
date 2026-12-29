// Dashboard and sales reports: every number is read from the database (Asia/Kolkata calendar, INR).
// Revenue = payments actually received (manual records or verified online payments) minus refunds.
import { Router } from "express";
import { db, h } from "../core.js";
import { requireAdmin } from "../auth.js";
import { ACTIVE, GROUP, isNew, newWhere, PRIMARY } from "../orders.js";
import { gstPaiseOf } from "../freight.js";
import { smtpConfigured } from "../mail.js";
import { razorpayConfigured } from "../payments.js";
import { daysOf, istKey, istMonthStart, istRange, todayKey, istDayStart } from "./adminUtil.js";

export const dashboard = Router();

const money = p => Math.round(p) / 100;
async function revenueBetween(from, to) {
  const gs = await db.payment.groupBy({ by: ["kind", "status"], _sum: { amountPaise: true }, where: { status: { in: ["PAID", "REFUNDED"] }, OR: [{ paidAt: { gte: from, lte: to } }, { paidAt: null, updatedAt: { gte: from, lte: to } }] } });
  return gs.reduce((s, g) => s + (g.kind === "REFUND" ? -g._sum.amountPaise : g.status === "PAID" ? g._sum.amountPaise : 0), 0);
}
const pct = (now, before) => before ? Math.round((now - before) / before * 1000) / 10 : null;   /* null = no earlier figure to compare with */

dashboard.get("/dashboard", requireAdmin("dashboard"), h(async (req, res) => {
  const r = istRange(req.query, "30d");
  const m0 = istMonthStart(), m1 = istMonthStart(new Date(), -1), now = new Date();
  /* same span of last month, for a fair month-to-date comparison */
  const lastSpanEnd = new Date(Math.min(m0.getTime() - 1, m1.getTime() + (now - m0)));
  const tracked = { trackStock: true, active: true, product: { status: { not: "ARCHIVED" } } };
  const [active, awaitingDispatch, delivered, todayOrders, monthOrders, lastMonthOrders, revMonth, revLast, revAll, products, productsNew, customers, customersNew,
    variants, recent, rangeOrders, pending, freightPending] = await Promise.all([
    db.order.count({ where: { status: { in: ACTIVE } } }),
    db.order.count({ where: { status: { in: GROUP.IN_PROGRESS } } }),
    db.order.count({ where: { status: "DELIVERED" } }),
    db.order.count({ where: { placedAt: { gte: istDayStart(todayKey()) } } }),
    db.order.count({ where: { placedAt: { gte: m0 } } }),
    db.order.count({ where: { placedAt: { gte: m1, lte: lastSpanEnd } } }),
    revenueBetween(m0, now), revenueBetween(m1, lastSpanEnd), revenueBetween(new Date(0), now),
    db.product.count({ where: { status: { not: "ARCHIVED" } } }), db.product.count({ where: { status: { not: "ARCHIVED" }, createdAt: { gte: m0 } } }),
    db.user.count({ where: { role: "CUSTOMER" } }), db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: m0 } } }),
    db.productVariant.findMany({ where: tracked, include: { product: { select: { id: true, name: true, images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1 } } } } }),
    db.order.findMany({ take: 6, orderBy: [{ placedAt: "desc" }, { id: "desc" }], include: { user: { select: { name: true } }, _count: { select: { items: true } } } }),
    db.order.findMany({ where: { placedAt: { gte: r.from, lte: r.to } }, select: { id: true, placedAt: true, status: true, freightStatus: true, subtotalPaise: true, discountPaise: true, shippingPaise: true, totalPaise: true,
      items: { select: { productId: true, productName: true, qty: true, lineTotalPaise: true } } } }),
    db.order.count({ where: newWhere() }), db.order.count({ where: { freightStatus: "PENDING", status: { not: "CANCELLED" } } }),
  ]);
  const avail = v => v.stock - v.reserved;
  const low = variants.filter(v => avail(v) > 0 && avail(v) <= v.lowStockAt), out = variants.filter(v => avail(v) <= 0);

  /* trend: received revenue and orders per day in the range */
  const days = daysOf(r), byDay = Object.fromEntries(days.map(d => [d, { day: d, revenue: 0, orders: 0 }]));
  for (const o of rangeOrders) { const k = istKey(o.placedAt); if (byDay[k]) byDay[k].orders++; }
  const pays = await db.payment.findMany({ where: { status: { in: ["PAID", "REFUNDED"] }, paidAt: { gte: r.from, lte: r.to } }, select: { paidAt: true, kind: true, amountPaise: true } });
  for (const p of pays) { const k = istKey(p.paidAt); if (byDay[k]) byDay[k].revenue += p.kind === "REFUND" ? -p.amountPaise : p.amountPaise; }
  const trend = days.map(d => ({ ...byDay[d], revenue: money(byDay[d].revenue) }));

  /* status distribution, best sellers and categories for orders placed in the range (cancelled orders excluded from sales) */
  const status = { IN_PROGRESS: 0, DISPATCHED: 0, DELIVERED: 0, CANCELLED: 0 };
  for (const o of rangeOrders) status[PRIMARY[o.status]]++;
  const live = rangeOrders.filter(o => o.status !== "CANCELLED");
  const prodIds = [...new Set(live.flatMap(o => o.items.map(i => i.productId)).filter(Boolean))];
  const cats = Object.fromEntries((await db.product.findMany({ where: { id: { in: prodIds } }, include: { category: true, images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1 } } })).map(p => [p.id, p]));
  const best = {}, byCat = {};
  for (const o of live) for (const i of o.items) {
    const p = cats[i.productId], k = i.productId || i.productName;
    (best[k] ||= { name: i.productName, image: p?.images[0]?.url || "", pieces: 0, sales: 0, orders: new Set() });
    best[k].pieces += i.qty; best[k].sales += i.lineTotalPaise; best[k].orders.add(o.id);
    const c = p?.category?.name || "Other"; (byCat[c] ||= { name: c, pieces: 0, sales: 0 }); byCat[c].pieces += i.qty; byCat[c].sales += i.lineTotalPaise;
  }
  res.json({
    range: { key: r.key, label: r.label, from: r.fromKey, to: r.toKey },
    kpi: {
      activeOrders: { value: active, awaitingDispatch },
      ordersThisMonth: { value: monthOrders, change: pct(monthOrders, lastMonthOrders), previous: lastMonthOrders },
      revenueThisMonth: { value: money(revMonth), change: pct(revMonth, revLast), previous: money(revLast) },
      totalProducts: { value: products, newThisMonth: productsNew },
    },
    stats: { lifetimeRevenue: money(revAll), todayOrders, awaitingDispatch, delivered, pending, freightPending, lowStock: low.length, outOfStock: out.length,
      customers, customersNew, rangeOrders: rangeOrders.length, rangeSales: money(live.reduce((s, o) => s + o.totalPaise, 0)), rangeRevenue: money(trend.reduce((s, d) => s + d.revenue * 100, 0)),
      /* products and freight kept apart (customers see them together; owner, 21 Dec 2026) — orders placed in the range, cancelled excluded */
      rangeProducts: money(live.reduce((s, o) => s + o.subtotalPaise - o.discountPaise, 0)), rangeFreight: money(live.reduce((s, o) => s + o.shippingPaise, 0)),
      rangeCombined: money(live.reduce((s, o) => s + o.subtotalPaise - o.discountPaise + o.shippingPaise, 0)),
      rangeFreightPending: live.filter(o => o.freightStatus === "PENDING").length },
    trend, status,
    best: Object.values(best).map(b => ({ ...b, orders: b.orders.size, sales: money(b.sales) })).sort((a, b) => b.sales - a.sales).slice(0, 6),
    categories: Object.values(byCat).map(c => ({ ...c, sales: money(c.sales) })).sort((a, b) => b.sales - a.sales),
    recent: recent.map(o => ({ id: o.id, number: o.number, customer: o.customerName || o.user.name || o.email, email: o.email, total: money(o.totalPaise), status: o.status, stage: PRIMARY[o.status], isNew: isNew(o), paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, placedAt: o.placedAt, items: o._count.items })),
    lowStock: [...out, ...low].sort((a, b) => avail(a) - avail(b)).slice(0, 6).map(v => ({ id: v.id, productId: v.product.id, name: v.product.name, size: v.sizeLabel, colour: v.colourKey, sku: v.sku, available: avail(v), stock: v.stock, reserved: v.reserved, lowStockAt: v.lowStockAt, image: v.imageUrl || v.product.images[0]?.url || "" })),
    trackedVariants: variants.length,
    config: { smtp: smtpConfigured(), razorpay: razorpayConfigured() },
  });
}));

/* detailed sales report for a range (Dashboard → Sales report) */
dashboard.get("/reports", requireAdmin("reports"), h(async (req, res) => {
  const r = istRange(req.query, "30d");
  const os = await db.order.findMany({ where: { placedAt: { gte: r.from, lte: r.to } }, include: { items: { orderBy: { id: "asc" } } } });
  const live = os.filter(o => o.status !== "CANCELLED");
  const count = (arr, f) => arr.reduce((m, o) => { const k = f(o); m[k] = (m[k] || 0) + 1; return m; }, {});
  const sales = live.reduce((s, o) => s + o.totalPaise, 0), received = await revenueBetween(r.from, r.to);
  res.json({ range: { key: r.key, label: r.label, from: r.fromKey, to: r.toKey }, orders: live.length, cancelled: os.length - live.length,
    sales: money(sales), received: money(received), freight: money(live.reduce((s, o) => s + o.shippingPaise, 0)), tax: money(live.reduce((s, o) => s + gstPaiseOf(o), 0)),
    avgOrder: live.length ? money(sales / live.length) : 0, pieces: live.reduce((s, o) => s + o.items.reduce((t, i) => t + i.qty, 0), 0),
    newCustomers: await db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: r.from, lte: r.to } } }),
    byStatus: count(os, o => PRIMARY[o.status]), byPayment: count(live, o => o.paymentMethod) });
}));

/* small counters for the sidebar badge and the notification bell */
dashboard.get("/notifications", requireAdmin(), h(async (req, res) => {
  const can = p => ["*", p].some(x => req.perms.includes(x));
  const items = [];
  if (can("orders:read")) {
    const [fresh, freight, dispatch] = await Promise.all([db.order.count({ where: newWhere() }), db.order.count({ where: { freightStatus: "PENDING", status: { not: "CANCELLED" } } }),
      db.order.count({ where: { status: { in: GROUP.IN_PROGRESS } } })]);
    if (fresh) items.push({ kind: "orders", text: `${fresh} new order${fresh > 1 ? "s" : ""} in the last 24 hours`, link: "/orders?tab=NEW" });
    if (freight) items.push({ kind: "freight", text: `${freight} order${freight > 1 ? "s need" : " needs"} a freight quote`, link: "/orders" });
    res.locals.badge = dispatch;
    const [enq, prob] = await Promise.all([db.enquiry.count({ where: { status: "OPEN" } }), db.supportRequest.count({ where: { status: "OPEN" } })]);
    res.locals.enq = enq + prob;
    if (prob) items.push({ kind: "problem", text: `${prob} problem${prob > 1 ? "s" : ""} reported by customers`, link: "/enquiries" });
    if (enq) items.push({ kind: "enquiry", text: `${enq} new bulk enquir${enq > 1 ? "ies" : "y"}`, link: "/enquiries" });
  }
  if (can("inventory:read")) {
    const vs = await db.productVariant.findMany({ where: { trackStock: true, active: true, product: { status: { not: "ARCHIVED" } } }, select: { stock: true, reserved: true, lowStockAt: true } });
    const out = vs.filter(v => v.stock - v.reserved <= 0).length, low = vs.filter(v => v.stock - v.reserved > 0 && v.stock - v.reserved <= v.lowStockAt).length;
    if (out) items.push({ kind: "stock", text: `${out} variant${out > 1 ? "s" : ""} out of stock`, link: "/inventory?stock=out" });
    if (low) items.push({ kind: "stock", text: `${low} variant${low > 1 ? "s" : ""} running low`, link: "/inventory?stock=low" });
  }
  if (can("emails:read")) {
    const failed = await db.emailLog.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 864e5) } } });
    if (failed) items.push({ kind: "email", text: `${failed} email${failed > 1 ? "s" : ""} failed in the last 24 hours`, link: "/settings/email" });
  }
  res.json({ items, ordersBadge: res.locals.badge || 0, enquiriesBadge: res.locals.enq || 0 });
}));
