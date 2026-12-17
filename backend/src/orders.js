// Order placement, status changes and stock movements.
//
// Stock policy (documented in README): variants only hold stock when the owner turns on
// "track stock". For tracked variants stock is taken off when the order is placed (inside the
// same transaction, guarded so it can never go below zero) and put back if the order is
// cancelled. Orders waiting for an online payment are cancelled — and their stock released —
// after `orders.pendingPaymentHoldHours` (default 24 h) without a successful payment.
import { bad, db, getSetting, HttpError, nextNumber, PUBLIC_URL, rupees } from "./core.js";
import { quoteItems } from "./catalog.js";
import { esc, layout, sendMail } from "./mail.js";

export const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED"];
export const PAY_STATUSES = ["UNPAID", "PENDING", "PAID", "FAILED", "REFUNDED"];
const NEXT = {
  PENDING: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["PROCESSING", "PACKED", "SHIPPED", "CANCELLED"], PROCESSING: ["PACKED", "SHIPPED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"], SHIPPED: ["DELIVERED"], DELIVERED: [], CANCELLED: [],
};
export const allowedNext = s => NEXT[s] || [];

export async function placeOrder(user, body) {
  const ex = await db.order.findUnique({ where: { idempotencyKey: body.idempotencyKey } });
  if (ex) {
    if (ex.userId !== user.id) throw bad("Please refresh the page and try again.");
    return { order: ex, repeated: true };
  }
  const pay = await getSetting("payments"), ordersCfg = await getSetting("orders");
  const m = pay?.[body.paymentMethod];
  if (!m?.enabled) throw bad("That payment method isn't available.");
  if (body.paymentMethod === "RAZORPAY" && !(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)) throw bad("Online payment isn't set up yet.");
  if (ordersCfg?.requireVerifiedEmail && !user.emailVerifiedAt) throw new HttpError(403, "Please confirm your email address before placing an order.", { needVerify: true });

  const q = await quoteItems(body.items);
  if (!q.lines.length) throw bad("Your cart is empty.");
  if (!q.ok) throw new HttpError(409, "Some items in your cart need attention.", { lines: q.lines.map(({ _p, _l, ...r }) => r) });

  const order = await db.$transaction(async tx => {
    for (const l of q.lines) {
      const v = l._l.variant;
      if (!v.trackStock) continue;
      const r = await tx.productVariant.updateMany({ where: { id: v.id, stock: { gte: l.qty } }, data: { stock: { decrement: l.qty } } });
      if (!r.count) throw new HttpError(409, `${l.name} ${l.size} just went out of stock.`);
    }
    const n = await nextNumber(tx, `order-${new Date().getFullYear()}`);
    const o = await tx.order.create({ data: {
      number: `HAWK-${new Date().getFullYear()}-${String(n).padStart(5, "0")}`, userId: user.id, email: user.email,
      paymentMethod: body.paymentMethod, paymentStatus: body.paymentMethod === "RAZORPAY" ? "PENDING" : "UNPAID",
      subtotalPaise: q.subtotalPaise, shippingPaise: 0, totalPaise: q.subtotalPaise, containsSample: q.anySample,
      shippingAddress: JSON.stringify(body.shipping), billingAddress: JSON.stringify(body.billing || body.shipping),
      customerGstin: body.gstin || "", customerNote: body.note || "", idempotencyKey: body.idempotencyKey,
      items: { create: q.lines.map(l => ({ productId: l._p.id, variantId: l._l.variant.id, productName: l._p.name, slug: l._p.slug, sku: l.sku,
        sizeLabel: l.size, colourName: l.colourName, custom: l.custom, qty: l.qty, unitPricePaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise,
        priceIsSample: l._p.priceIsSample, pricesIncludeGst: l._p.pricesIncludeGst, gstRatePct: l._p.gstRatePct, hsnCode: l._p.hsnCode })) },
      history: { create: { status: "PENDING", note: "Order placed" } },
    }, include: { items: true } });
    for (const l of q.lines) {
      const v = l._l.variant; if (!v.trackStock) continue;
      const nv = await tx.productVariant.findUnique({ where: { id: v.id } });
      await tx.inventoryTransaction.create({ data: { variantId: v.id, delta: -l.qty, stockAfter: nv.stock, reason: "ORDER", orderId: o.id, note: o.number } });
    }
    const cart = await tx.cart.findUnique({ where: { userId: user.id } });
    if (cart) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    return o;
  });
  const mail = body.paymentMethod === "RAZORPAY" ? null : await mailOrderPlaced(order);
  return { order, repeated: false, emailStatus: mail?.status };
}

/* put stock back for a cancelled order (once) */
export async function releaseStock(tx, order, adminId) {
  if (order.stockReleasedAt) return;
  const txs = await tx.inventoryTransaction.findMany({ where: { orderId: order.id, reason: "ORDER" } });
  for (const t of txs) {
    const v = await tx.productVariant.update({ where: { id: t.variantId }, data: { stock: { increment: -t.delta } } });
    await tx.inventoryTransaction.create({ data: { variantId: t.variantId, delta: -t.delta, stockAfter: v.stock, reason: "CANCEL", orderId: order.id, adminId: adminId ?? null, note: order.number } });
  }
  await tx.order.update({ where: { id: order.id }, data: { stockReleasedAt: new Date() } });
}

export async function changeStatus(orderId, status, note, adminId) {
  const o = await db.order.findUnique({ where: { id: orderId } });
  if (!o) throw new HttpError(404, "Order not found");
  if (status === o.status) return o;
  if (!allowedNext(o.status).includes(status)) throw bad(`An order that is ${o.status.toLowerCase()} can't move to ${status.toLowerCase()}.`);
  const upd = await db.$transaction(async tx => {
    if (status === "CANCELLED") await releaseStock(tx, o, adminId);
    await tx.orderStatusHistory.create({ data: { orderId, status, note: note || "", adminId: adminId ?? null } });
    return tx.order.update({ where: { id: orderId }, data: { status } });
  });
  const full = await db.order.findUnique({ where: { id: orderId } });
  const mail = await mailStatus(full, note);
  return { ...upd, emailStatus: mail.status };
}

/* cancel online-payment orders that were never paid (runs every 15 minutes) */
export async function expireUnpaid() {
  const hrs = (await getSetting("orders"))?.pendingPaymentHoldHours ?? 24;
  const old = await db.order.findMany({ where: { paymentMethod: "RAZORPAY", paymentStatus: { in: ["PENDING", "FAILED"] }, status: "PENDING", placedAt: { lt: new Date(Date.now() - hrs * 36e5) } } });
  for (const o of old) await db.$transaction(async tx => {
    await releaseStock(tx, o, null);
    await tx.orderStatusHistory.create({ data: { orderId: o.id, status: "CANCELLED", note: `Payment not completed within ${hrs} hours` } });
    await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
  });
}

const itemsTable = o => `<table style="width:100%;border-collapse:collapse;font-size:14px">${o.items.map(i =>
  `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.productName)} — ${esc(i.sizeLabel)}, ${esc(i.colourName)}${i.custom ? ", with logo" : ""}<br><small>${i.qty.toLocaleString("en-IN")} pcs × ${rupees(i.unitPricePaise)}${i.priceIsSample ? " (SAMPLE price)" : ""}</small></td><td style="text-align:right;border-bottom:1px solid #eee">${rupees(i.lineTotalPaise)}</td></tr>`).join("")}
<tr><td style="padding:8px 0"><b>Total</b></td><td style="text-align:right"><b>${rupees(o.totalPaise)}</b></td></tr></table>`;

export async function mailOrderPlaced(order) {
  const o = order.items ? order : await db.order.findUnique({ where: { id: order.id }, include: { items: true } });
  const note = (await getSetting("orders"))?.shippingNote || "";
  return sendMail({ to: o.email, kind: "order", subject: `Order ${o.number} received — HAWK`,
    html: layout(`Thank you — order ${o.number} received`, `<p>We've received your order and will confirm it shortly.</p>${itemsTable(o)}<p style="font-size:13px;color:#556">${esc(note)}</p>${o.containsSample ? '<p style="font-size:13px;color:#556">Some prices are SAMPLE prices; we will confirm the final price with you before dispatch.</p>' : ""}`,
      { url: `${PUBLIC_URL}/#/account/orders/${o.number}`, label: "View your order" }),
    text: `Order ${o.number} received. Total ${rupees(o.totalPaise)}. ${PUBLIC_URL}/#/account/orders/${o.number}` });
}
async function mailStatus(o, note) {
  const label = { CONFIRMED: "confirmed", PROCESSING: "being prepared", PACKED: "packed", SHIPPED: "shipped", DELIVERED: "delivered", CANCELLED: "cancelled" }[o.status] || o.status.toLowerCase();
  const track = o.status === "SHIPPED" && (o.trackingNumber || o.trackingUrl) ? `<p>Tracking: ${esc(o.trackingCarrier)} ${esc(o.trackingNumber)} ${o.trackingUrl ? `<a href="${esc(o.trackingUrl)}">track parcel</a>` : ""}</p>` : "";
  return sendMail({ to: o.email, kind: "status", subject: `Order ${o.number} is ${label} — HAWK`,
    html: layout(`Your order is ${label}`, `<p>Order <b>${esc(o.number)}</b> is now ${label}.</p>${track}${note ? `<p>${esc(note)}</p>` : ""}`, { url: `${PUBLIC_URL}/#/account/orders/${o.number}`, label: "View order" }),
    text: `Order ${o.number} is ${label}.` });
}

/* customer-facing view of an order (no internal notes) */
export function orderView(o) {
  return { number: o.number, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, placedAt: o.placedAt,
    subtotal: o.subtotalPaise / 100, shipping: o.shippingPaise / 100, total: o.totalPaise / 100, containsSample: o.containsSample,
    shippingAddress: JSON.parse(o.shippingAddress), billingAddress: JSON.parse(o.billingAddress), gstin: o.customerGstin, note: o.customerNote,
    tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl },
    items: (o.items || []).map(i => ({ name: i.productName, slug: i.slug, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty, unit: i.unitPricePaise / 100, total: i.lineTotalPaise / 100, sample: i.priceIsSample })),
    history: (o.history || []).map(h => ({ status: h.status, at: h.createdAt, note: h.note })),
    invoice: o.invoice ? { number: o.invoice.number, issuedAt: o.invoice.issuedAt } : null };
}
