// Order placement, status changes, stock movements, freight, payments and adjustments.
//
// Stock policy (README): variants hold stock only when "track stock" is on. Placing an order
// RESERVES the pieces (reserved += qty, only while stock − reserved covers it, inside the same
// transaction). Dispatch takes them off the physical stock exactly once (stockDeductedAt).
// Cancelling before dispatch releases the reservation. Orders from before this change
// (stockMode DEDUCTED) took stock at placement and get it back on cancellation, as before.
//
// Money (whole paise): total = subtotal − discount + freight + GST added on top of prices that
// exclude GST. Every later change to the money is an OrderAdjustment row (who, when, before, after).
// Paid orders and orders with an issued invoice are never silently re-priced.
import { bad, db, getSetting, HttpError, nextNumber, PUBLIC_URL, rupees, lockOrder, stockChanged, transact } from "./core.js";
import { quoteItems, spSize } from "./catalog.js";
import { deliveryEstimate, foldFreight, freightFor, roundOffOf, roundTotal } from "./freight.js";
import { esc, layout, sendMail, smtpConfigured, teamTo } from "./mail.js";
import { addrLines, sendOrderMail } from "./orderMails.js";
import { invoicePdf, issueInvoice } from "./invoice.js";

export const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "IN_TRANSIT", "DELIVERED", "CANCELLED"];
export const PAY_STATUSES = ["UNPAID", "PENDING", "PARTIAL", "PAID", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"];
/* the stages the admin works with (owner, 23 Dec 2026): In Progress → Dispatched → Delivered, or Cancelled.
   A placed order is In Progress for the admin at once, with a "New" badge for a day (isNew). The customer sees
   "Order placed" (PENDING, CONFIRMED) for two minutes first, until autoProgress moves the order to PROCESSING.
   The detailed statuses stay underneath; an older order that was In Transit counts as Dispatched. */
export const PRIMARY = { PENDING: "IN_PROGRESS", CONFIRMED: "IN_PROGRESS", PROCESSING: "IN_PROGRESS", PACKED: "IN_PROGRESS", SHIPPED: "DISPATCHED", IN_TRANSIT: "DISPATCHED", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED" };
export const PRIMARY_TO = { IN_PROGRESS: "PROCESSING", DISPATCHED: "SHIPPED", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED" };
export const GROUP = { IN_PROGRESS: ["PENDING", "CONFIRMED", "PROCESSING", "PACKED"], DISPATCHED: ["SHIPPED", "IN_TRANSIT"], DELIVERED: ["DELIVERED"], CANCELLED: ["CANCELLED"] };
/* the "New" badge and the New tab: orders placed in the last 24 hours, unless cancelled */
export const NEW_MS = 24 * 36e5;
export const isNew = o => o.status !== "CANCELLED" && Date.now() - o.placedAt.getTime() < NEW_MS;
export const newWhere = () => ({ status: { not: "CANCELLED" }, placedAt: { gt: new Date(Date.now() - NEW_MS) } });
export const ACTIVE = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "IN_TRANSIT"];
const NEXT = {
  PENDING: ["CONFIRMED", "PROCESSING", "SHIPPED", "CANCELLED"], CONFIRMED: ["PROCESSING", "PACKED", "SHIPPED", "CANCELLED"], PROCESSING: ["PACKED", "SHIPPED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"], SHIPPED: ["IN_TRANSIT", "DELIVERED"], IN_TRANSIT: ["DELIVERED"], DELIVERED: [], CANCELLED: [],
};
export const allowedNext = s => NEXT[s] || [];
export const primaryNext = s => [...new Set(allowedNext(s).map(x => PRIMARY[x]))].filter(p => p !== PRIMARY[s]);

export const orderNumber = n => `PAP-${String(n).padStart(6, "0")}`;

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
  const fr = await freightFor(q, body.shipping);
  if (!fr.ok) throw bad(fr.error);
  if (fr.pending && body.paymentMethod === "RAZORPAY") throw bad("Freight for this order will be quoted by us first. Please choose another payment method; you can pay once the freight is confirmed.");

  const estimate = await deliveryEstimate(body.shipping, q.lines);
  const order = await transact(async tx => {
    for (const l of q.lines) {
      const v = l._l.variant;
      if (!v.trackStock) continue;
      /* reserve only while stock − reserved covers it (guarded update: never oversells under concurrency) */
      stockChanged(tx);
      const n = await tx.$executeRaw`UPDATE ProductVariant SET reserved = reserved + ${l.qty} WHERE id = ${v.id} AND trackStock = true AND stock - reserved >= ${l.qty}`;
      if (!n) throw new HttpError(409, `${l.name}${spSize(l.size)} just went out of stock.`);
    }
    const n = await nextNumber(tx, "order-seq");
    const total = roundTotal(q.subtotalPaise + fr.paise + q.taxAddedPaise);
    const o = await tx.order.create({ data: {
      number: orderNumber(n), userId: user.id, email: user.email,
      customerName: body.shipping.name || user.name || "", customerPhone: body.shipping.phone || user.phone || "", customerCompany: body.shipping.company || body.billing?.company || "",
      paymentMethod: body.paymentMethod, paymentStatus: body.paymentMethod === "RAZORPAY" ? "PENDING" : "UNPAID",
      subtotalPaise: q.subtotalPaise, shippingPaise: fr.paise, freightStatus: fr.pending ? "PENDING" : "FINAL", freightNote: fr.pending ? fr.label : "",
      taxPaise: q.taxPaise, taxAddedPaise: q.taxAddedPaise, totalPaise: total, containsSample: q.anySample, stockMode: "RESERVED",
      shippingAddress: JSON.stringify(body.shipping), billingAddress: JSON.stringify(body.billing || body.shipping),
      customerGstin: body.gstin || "", customerNote: body.note || "", idempotencyKey: body.idempotencyKey, deliveryEstimate: estimate,
      items: { create: q.lines.map((l, i) => ({ freightPaise: !fr.pending && fr.perLine ? fr.perLine[i] || 0 : 0, productId: l._p.id, variantId: l._l.variant.id, productName: l._p.name, slug: l._p.slug, sku: l.sku,
        sizeLabel: l.size, colourName: l.colourName, custom: l.custom, customId: l.custom ? l.customId || null : null, qty: l.qty, unitPricePaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise, logoPaise: l._l.logoPaise || 0,
        priceIsSample: l._p.priceIsSample, pricesIncludeGst: l._p.pricesIncludeGst, gstRatePct: l._p.gstRatePct, hsnCode: l._p.hsnCode })) },
      history: { create: { status: "PENDING", note: "Order placed" } },
    }, include: { items: { orderBy: { id: "asc" } } } });
    for (const l of q.lines) {
      const v = l._l.variant; if (!v.trackStock) continue;
      const nv = await tx.productVariant.findUnique({ where: { id: v.id } });
      await tx.inventoryTransaction.create({ data: { variantId: v.id, delta: 0, stockAfter: nv.stock, reason: "RESERVE", orderId: o.id, note: `${o.number}: ${l.qty} reserved` } });
    }
    const cart = await tx.cart.findUnique({ where: { userId: user.id } });
    if (cart) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    return o;
  });
  const mail = body.paymentMethod === "RAZORPAY" ? null : await mailOrderPlaced(order);
  notifyAdmins(order).catch(() => {});
  return { order, repeated: false, emailStatus: mail?.status };
}

/* reserved pieces per variant for an order, from its RESERVE rows */
async function reservations(tx, orderId) {
  const items = await tx.orderItem.findMany({ where: { orderId } });
  const rows = await tx.inventoryTransaction.findMany({ where: { orderId, reason: "RESERVE" } });
  const ids = new Set(rows.map(r => r.variantId));
  return items.filter(i => i.variantId && ids.has(i.variantId)).map(i => ({ variantId: i.variantId, qty: i.qty }));
}

/* cancelled: give back what the order holds (once) */
export async function releaseStock(tx, order, adminId) {
  if (order.stockReleasedAt) return;
  stockChanged(tx);
  if (order.stockMode === "DEDUCTED") {
    const txs = await tx.inventoryTransaction.findMany({ where: { orderId: order.id, reason: "ORDER" } });
    for (const t of txs) {
      const v = await tx.productVariant.update({ where: { id: t.variantId }, data: { stock: { increment: -t.delta } } });
      await tx.inventoryTransaction.create({ data: { variantId: t.variantId, delta: -t.delta, stockAfter: v.stock, reason: "CANCEL", orderId: order.id, adminId: adminId ?? null, note: order.number } });
    }
  } else if (!order.stockDeductedAt) {
    for (const r of await reservations(tx, order.id)) {
      await tx.$executeRaw`UPDATE ProductVariant SET reserved = GREATEST(0, reserved - ${r.qty}) WHERE id = ${r.variantId}`;
      const v = await tx.productVariant.findUnique({ where: { id: r.variantId } });
      await tx.inventoryTransaction.create({ data: { variantId: r.variantId, delta: 0, stockAfter: v.stock, reason: "UNRESERVE", orderId: order.id, adminId: adminId ?? null, note: `${order.number}: ${r.qty} released` } });
    }
  }
  await tx.order.update({ where: { id: order.id }, data: { stockReleasedAt: new Date() } });
}

/* dispatched: take reserved pieces off the physical stock (exactly once) */
async function deductStock(tx, order, adminId) {
  if (order.stockMode !== "RESERVED" || order.stockDeductedAt) return;
  stockChanged(tx);
  for (const r of await reservations(tx, order.id)) {
    const n = await tx.$executeRaw`UPDATE ProductVariant SET stock = stock - ${r.qty}, reserved = GREATEST(0, reserved - ${r.qty}) WHERE id = ${r.variantId} AND stock >= ${r.qty}`;
    if (!n) throw new HttpError(409, "Not enough physical stock to dispatch this order. Check the stock count first.");
    const v = await tx.productVariant.findUnique({ where: { id: r.variantId } });
    await tx.inventoryTransaction.create({ data: { variantId: r.variantId, delta: -r.qty, stockAfter: v.stock, reason: "DISPATCH", orderId: order.id, adminId: adminId ?? null, note: order.number } });
  }
  await tx.order.update({ where: { id: order.id }, data: { stockDeductedAt: new Date() } });
}

/* dispatch = { carrier, number, url, dispatchedAt, expectedDeliveryAt } (required when moving to SHIPPED) */
export async function changeStatus(orderId, status, note, adminId, dispatch) {
  const o = await db.order.findUnique({ where: { id: orderId } });
  if (!o) throw new HttpError(404, "Order not found");
  if (status === o.status) return { ...o, emailStatus: null };
  if (!allowedNext(o.status).includes(status)) throw bad(`An order that is ${label(o.status)} can't move to ${label(status)}.`);
  if (status === "SHIPPED" && o.freightStatus === "PENDING") throw bad("Set the freight charge for this order before dispatching it.");
  /* the courier and tracking id are entered when the parcel goes in transit (and are emailed to the customer then) */
  if (status === "IN_TRANSIT" && (!dispatch?.carrier || !(dispatch.number || dispatch.url))) throw bad("Enter the courier and a tracking ID or link to mark this order in transit.");
  const upd = await transact(async tx => {
    const cur = await lockOrder(tx, orderId);
    if (cur.status !== o.status) throw new HttpError(409, "This order was just updated by someone else. Please reload the page.");
    if (status === "CANCELLED") await releaseStock(tx, cur, adminId);
    if (status === "SHIPPED") await deductStock(tx, cur, adminId);
    await tx.orderStatusHistory.create({ data: { orderId, status, note: note || "", adminId: adminId ?? null } });
    const now = new Date();
    return tx.order.update({ where: { id: orderId }, data: { status,
      /* courier details are optional when dispatching; the customer sees them in Track Order and the email */
      ...(status === "SHIPPED" ? { dispatchedAt: dispatch?.dispatchedAt || now, ...(dispatch?.carrier ? { trackingCarrier: dispatch.carrier, trackingNumber: dispatch.number || "", trackingUrl: dispatch.url || "",
        expectedDeliveryAt: dispatch.expectedDeliveryAt || null } : {}) } : {}),
      ...(status === "IN_TRANSIT" ? { trackingCarrier: dispatch.carrier, trackingNumber: dispatch.number || "", trackingUrl: dispatch.url || "",
        expectedDeliveryAt: dispatch.expectedDeliveryAt || null, ...(o.dispatchedAt ? {} : { dispatchedAt: now }) } : {}),
      ...(status === "DELIVERED" ? { deliveredAt: now } : {}), ...(status === "CANCELLED" ? { cancelledAt: now } : {}) } });
  });
  /* the status is already saved. The customer email goes out in the background, so a slow or unreachable mail
     server never holds up the admin (it is recorded in the email log either way). */
  mailStatus(upd, note).catch(e => console.error("status mail", e.message));
  return { ...upd, emailStatus: "SENDING" };
}
const label = s => ({ PENDING: "awaiting confirmation", CONFIRMED: "confirmed", PROCESSING: "in progress", PACKED: "packed", SHIPPED: "dispatched", IN_TRANSIT: "in transit", DELIVERED: "delivered", CANCELLED: "cancelled" })[s] || s.toLowerCase();

/* net amount received: payments − refunds */
export async function paidOf(tx, orderId) {
  const ps = await tx.payment.findMany({ where: { orderId, status: { in: ["PAID", "REFUNDED"] } } });
  const paid = ps.filter(p => p.kind === "PAYMENT" && p.status === "PAID").reduce((s, p) => s + p.amountPaise, 0);
  const refunded = ps.filter(p => p.kind === "REFUND").reduce((s, p) => s + p.amountPaise, 0);
  return { paid, refunded, net: paid - refunded };
}
/* what the customer still has to pay. Money given back after the order was fully paid is not owed again */
export const dueOf = (total, { paid, net }) => paid >= total ? 0 : Math.max(0, total - net);
async function syncPayStatus(tx, order) {
  const { paid, refunded, net } = await paidOf(tx, order.id);
  const total = order.totalPaise;
  let st = order.paymentStatus;
  if (refunded && net <= 0) st = "REFUNDED";
  else if (net >= total && total > 0) st = "PAID";
  else if (refunded && paid >= total) st = "PARTIALLY_REFUNDED";   /* paid in full, part of it given back: nothing is due */
  else if (net > 0) st = "PARTIAL";
  else if (paid === 0 && ["PAID", "PARTIAL", "PARTIALLY_REFUNDED", "REFUNDED"].includes(st)) st = order.paymentMethod === "RAZORPAY" ? "PENDING" : "UNPAID";
  return tx.order.update({ where: { id: order.id }, data: { paymentStatus: st } });
}

/* manual payment record (cash, bank transfer, UPI received outside the site) */
export async function recordPayment(orderId, { amountPaise, method, reference, note, paidAt }, adminId) {
  return transact(async tx => {
    const o = await lockOrder(tx, orderId); if (!o) throw new HttpError(404, "Order not found");
    if (o.status === "CANCELLED") throw bad("This order is cancelled.");
    const { net } = await paidOf(tx, orderId);
    if (amountPaise <= 0) throw bad("Enter the amount received.");
    if (net + amountPaise > o.totalPaise) throw bad(`That is more than the ${rupees(o.totalPaise - net)} still due.`);
    await tx.payment.create({ data: { orderId, method: method || o.paymentMethod, provider: "manual", amountPaise, status: "PAID", kind: "PAYMENT", reference: reference || "", note: note || "", adminId, paidAt: paidAt || new Date() } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Payment of ${rupees(amountPaise)} recorded${reference ? ` (ref ${reference})` : ""}`, adminId } });
    return syncPayStatus(tx, o);
  });
}
export async function recordRefund(orderId, { amountPaise, reference, note }, adminId) {
  const r = await transact(async tx => {
    const o = await lockOrder(tx, orderId); if (!o) throw new HttpError(404, "Order not found");
    const { net } = await paidOf(tx, orderId);
    if (amountPaise <= 0) throw bad("Enter the refund amount.");
    if (amountPaise > net) throw bad(`Only ${rupees(net)} has been received, so no more than that can be refunded.`);
    if (!note) throw bad("Please give the reason for the refund.");
    await tx.payment.create({ data: { orderId, method: o.paymentMethod, provider: "manual", amountPaise, status: "REFUNDED", kind: "REFUND", reference: reference || "", note, adminId, paidAt: new Date() } });
    await tx.orderAdjustment.create({ data: { orderId, type: "REFUND", amountPaise: -amountPaise, beforePaise: net, afterPaise: net - amountPaise, note, adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Refund of ${rupees(amountPaise)}: ${note}`, adminId } });
    return syncPayStatus(tx, o);
  });
  /* the refund is saved; the customer's email goes out in the background. The reason is the admin's own note, so it is not sent */
  mailRefund(r, amountPaise, reference).catch(e => console.error("refund mail", e.message));
  return { ...r, emailStatus: smtpConfigured() ? "SENDING" : "NOT_CONFIGURED" };
}
const mailRefund = (o, amountPaise, reference) => sendMail({ to: o.email, kind: "refund", orderId: o.id, subject: `Refund for order ${o.number} — PAPYRON`,
  html: layout("Your refund", `<p>Hi ${esc(o.customerName || "there")},</p><p>We have refunded <b>${rupees(amountPaise)}</b> for your order <b>${esc(o.number)}</b>.</p>${reference ? `<p>Reference: <b>${esc(reference)}</b></p>` : ""}<p>If you have any questions about this refund, please contact us.</p>`,
    { url: `${PUBLIC_URL}/account/orders/${o.number}`, label: "View order" }),
  text: `Hi ${o.customerName || "there"},\n\nWe have refunded ${rupees(amountPaise)} for your order ${o.number}.${reference ? ` Reference: ${reference}.` : ""}\n\nIf you have any questions about this refund, please contact us.\n\nView order: ${PUBLIC_URL}/account/orders/${o.number}` });

/* freight can be set or revised until the order is paid or invoiced. After that, use an adjustment.
   A pay-on-delivery order whose freight was to be quoted gets its invoice here, now that the total is final. */
export async function setFreight(orderId, paise, note, adminId) {
  const r = await transact(async tx => {
    await lockOrder(tx, orderId); const o = await tx.order.findUnique({ where: { id: orderId }, include: { invoice: true } }); if (!o) throw new HttpError(404, "Order not found");
    if (o.status === "CANCELLED" || o.status === "DELIVERED") throw bad("Freight can't be changed on a closed order.");
    const { net } = await paidOf(tx, orderId);
    if (o.invoice) throw bad("An invoice was issued for this order, so its freight is locked. Record an additional charge or a refund instead.");
    /* freight still to be quoted can always be set, even after an advance: the order can't be dispatched without it */
    if (o.freightStatus !== "PENDING" && (net > 0 || o.paymentStatus === "PAID")) throw bad("Payment has been received for this order, so its freight is locked. Record an additional charge or a refund instead.");
    const total = roundTotal(o.subtotalPaise - o.discountPaise + paise + o.taxAddedPaise);
    await tx.orderAdjustment.create({ data: { orderId, type: "FREIGHT", amountPaise: paise - o.shippingPaise, beforePaise: o.totalPaise, afterPaise: total, note: note || "", adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Freight set to ${rupees(paise)}${note ? `: ${note}` : ""}`, adminId } });
    await syncPayStatus(tx, await tx.order.update({ where: { id: orderId }, data: { shippingPaise: paise, totalPaise: total, freightStatus: "FINAL", freightNote: note || "" } }));
    return tx.order.findUnique({ where: { id: orderId }, include: { items: { orderBy: { id: "asc" } } } });
  });
  let inv = null, pdf = null;
  if (r.paymentMethod === "COD") try { inv = await issueInvoice(r.id); pdf = await invoicePdf(inv); } catch (e) { console.error("invoice at freight", e.message); }
  const mail = await sendMail({ to: r.email, kind: "freight", orderId: r.id, invoiceId: inv?.id, subject: `Freight confirmed for order ${r.number} — PAPYRON`,
    html: layout(`Freight for order ${r.number}`, `<p>The freight (delivery) charge for your order is <b>${rupees(r.shippingPaise)}</b>.${pdf ? ` Your invoice <b>${esc(inv.number)}</b> is attached.` : ""}</p>${itemsTable(r)}`, { url: `${PUBLIC_URL}/account/orders/${r.number}`, label: "View order" }),
    text: `Freight for order ${r.number}: ${rupees(r.shippingPaise)}. New total ${rupees(r.totalPaise)}.`,
    attachments: pdf ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] : undefined });
  if (inv) await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: mail.status, sendCount: { increment: mail.status === "NOT_CONFIGURED" ? 0 : 1 }, lastError: mail.error || "",
    ...(mail.status === "SENT" ? { sentAt: new Date(), sentTo: r.email } : {}) } }).catch(() => {});
  return { order: r, invoice: inv, emailStatus: mail.status };
}

/* documented extra charge after payment (e.g. freight revised once the goods were weighed) */
export async function addCharge(orderId, { amountPaise, note }, adminId) {
  const r = await transact(async tx => {
    await lockOrder(tx, orderId); const o = await tx.order.findUnique({ where: { id: orderId }, include: { invoice: true } }); if (!o) throw new HttpError(404, "Order not found");
    if (o.invoice) throw bad("An invoice was issued for this order. Raise a separate invoice for the extra charge.");
    if (["CANCELLED", "DELIVERED"].includes(o.status)) throw bad("This order is closed.");
    if (amountPaise <= 0) throw bad("Enter the extra amount.");
    if (!note) throw bad("Please describe the extra charge.");
    await tx.orderAdjustment.create({ data: { orderId, type: "ADDITIONAL_CHARGE", amountPaise, beforePaise: o.totalPaise, afterPaise: o.totalPaise + amountPaise, note, adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Additional charge ${rupees(amountPaise)}: ${note}`, adminId } });
    const u = await tx.order.update({ where: { id: orderId }, data: { totalPaise: o.totalPaise + amountPaise } });
    return syncPayStatus(tx, u);
  });
  const mail = await sendMail({ to: r.email, kind: "adjustment", orderId: r.id, subject: `Update to order ${r.number} — PAPYRON`,
    html: layout(`An additional charge was added to order ${r.number}`, `<p>${esc(note)}: <b>${rupees(amountPaise)}</b>.</p><p>New order total: <b>${rupees(r.totalPaise)}</b>.</p>`, { url: `${PUBLIC_URL}/account/orders/${r.number}`, label: "View order" }),
    text: `Additional charge on order ${r.number}: ${rupees(amountPaise)} (${note}). New total ${rupees(r.totalPaise)}.` });
  return { order: r, emailStatus: mail.status };
}

/* a new order moves to In Progress by itself two minutes after it is placed (owner, 23 Dec 2026).
   Only orders that are ready to be worked on: pay on delivery / bank transfer, or already paid. An online order
   still waiting for its payment stays as it is. No email: the customer already has the order confirmation. */
export const AUTO_PROGRESS_MS = 2 * 6e4;
export async function autoProgress() {
  const due = await db.order.findMany({ where: { status: { in: ["PENDING", "CONFIRMED"] }, placedAt: { lte: new Date(Date.now() - AUTO_PROGRESS_MS) },
    OR: [{ paymentMethod: { in: ["COD", "BANK_TRANSFER"] } }, { paymentStatus: "PAID" }] }, select: { id: true } });
  for (const { id } of due) await transact(async tx => {
    const n = await tx.order.updateMany({ where: { id, status: { in: ["PENDING", "CONFIRMED"] } }, data: { status: "PROCESSING" } });
    if (n.count) await tx.orderStatusHistory.create({ data: { orderId: id, status: "PROCESSING", note: "Moved to In Progress automatically" } });
  });
}

/* cancel online-payment orders that were never paid (runs every 15 minutes) */
export async function expireUnpaid() {
  const hrs = (await getSetting("orders"))?.pendingPaymentHoldHours ?? 24;
  const old = await db.order.findMany({ where: { paymentMethod: "RAZORPAY", paymentStatus: { in: ["PENDING", "FAILED"] }, status: "PENDING", placedAt: { lt: new Date(Date.now() - hrs * 36e5) } } });
  for (const o of old) await transact(async tx => {
    const cur = await lockOrder(tx, o.id);
    if (cur.status !== "PENDING" || cur.paymentStatus === "PAID") return;     // paid or handled meanwhile
    await releaseStock(tx, cur, null);
    await tx.orderStatusHistory.create({ data: { orderId: o.id, status: "CANCELLED", note: `Payment not completed within ${hrs} hours` } });
    await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  });
}

const itemsTable = o => `<table style="width:100%;border-collapse:collapse;font-size:14px">${o.items.map(i =>
  `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.productName)} —${spSize(i.sizeLabel) ? `${esc(spSize(i.sizeLabel))},` : ""} ${esc(i.colourName)}${i.custom ? ", with logo" : ""}<br><small>${i.qty.toLocaleString("en-IN")} pcs${i.priceIsSample ? " (SAMPLE price)" : ""}</small></td><td style="text-align:right;border-bottom:1px solid #eee">${rupees(i.lineTotalPaise)}</td></tr>`).join("")}
<tr><td style="padding:6px 0">Products</td><td style="text-align:right">${rupees(o.subtotalPaise)}</td></tr>
${o.discountPaise ? `<tr><td>Discount</td><td style="text-align:right">−${rupees(o.discountPaise)}</td></tr>` : ""}
<tr><td style="padding:6px 0">Freight</td><td style="text-align:right">${o.freightStatus === "PENDING" ? "to be confirmed" : rupees(o.shippingPaise)}</td></tr>
${o.taxAddedPaise ? `<tr><td>GST</td><td style="text-align:right">${rupees(o.taxAddedPaise)}</td></tr>` : ""}
${roundOffOf(o) ? `<tr><td>Round off</td><td style="text-align:right">${rupees(roundOffOf(o))}</td></tr>` : ""}
<tr><td style="padding:8px 0"><b>Total</b></td><td style="text-align:right"><b>${rupees(o.totalPaise)}${o.freightStatus === "PENDING" ? " + freight" : ""}</b></td></tr></table>`;

/* pay-on-delivery and bank-transfer orders: the same "confirmed" email, without saying a payment was received */
export const mailOrderPlaced = (order, inv = null, pdf = null) => sendOrderMail("order_confirmed", order, { kind: "order", inv, pdf });
/* new order alert to the team (Admin → Settings → Email → Team email, else the admins): the whole order, so it can be prepared from the email */
export async function notifyAdmins(o, inv = null, pdf = null) {
  if (!smtpConfigured()) return;
  const pay = `${o.paymentStatus === "PAID" ? "Paid" : "Not paid yet"} (${o.paymentMethod === "COD" ? "cash on delivery" : o.paymentMethod})`, row = (k, v) => v ? `<b>${k}:</b> ${esc(v)}<br>` : "";
  for (const to of await teamTo()) await sendMail({ to, kind: "admin_order", orderId: o.id, subject: `New order ${o.number} — ${rupees(o.totalPaise)}`,
    html: layout(`New order ${o.number}`, `<p>${row("Customer", o.customerName || o.email)}${row("Email", o.email)}${row("GSTIN", o.customerGstin)}${row("Payment", pay)}${row("Customer's note", o.customerNote)}</p>
${itemsTable(o)}<p style="margin-top:18px"><b>Deliver to</b><br>${addrLines(o).map(esc).join("<br>")}</p>`, { url: `${PUBLIC_URL.replace(/\/$/, "")}/admin/orders?q=${o.number}`, label: "Open in admin" }),
    text: [`New order ${o.number}`, `Customer: ${o.customerName || o.email} (${o.email})`, `Payment: ${pay}`, ...o.items.map(i => `${i.productName}, ${i.sizeLabel}, ${i.colourName}: ${i.qty} pcs, ${rupees(i.lineTotalPaise)}`),
      `Total: ${rupees(o.totalPaise)}`, `Deliver to: ${addrLines(o).join(", ")}`, o.customerNote && `Note: ${o.customerNote}`].filter(Boolean).join("\n"),
    attachments: pdf && inv ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] : undefined });
}
const STATUS_MAIL = { PROCESSING: "order_in_progress", SHIPPED: "order_out_for_delivery", IN_TRANSIT: "order_out_for_delivery", DELIVERED: "order_delivered" };
async function mailStatus(o, note) {
  if (STATUS_MAIL[o.status]) return sendOrderMail(STATUS_MAIL[o.status], o, { note });
  const l = label(o.status);
  return sendMail({ to: o.email, kind: "status", orderId: o.id, subject: `Order ${o.number} is ${l} — PAPYRON`,
    html: layout(`Your order is ${l}`, `<p>Order <b>${esc(o.number)}</b> is now ${l}.</p>${note ? `<p>${esc(note)}</p>` : ""}`, { url: `${PUBLIC_URL}/account/orders/${o.number}`, label: "View order" }),
    text: `Order ${o.number} is ${l}.` });
}

/* a printed line's design for the order pages: the saved snapshot and the preview picture */
export const designOf = i => { if (!i.custom || !i.customId) return {}; let d = null; try { d = JSON.parse(i.customization || "null"); } catch { /* old line */ }
  return { customId: i.customId, preview: `api/customizations/${i.customId}/preview.png`, design: d && { method: d.method, ink: d.ink, text1: d.text1, text2: d.text2, font: d.font, bold: d.bold, textCase: d.textCase,
    printWmm: d.printWmm, printHmm: d.printHmm, position: d.position, artworkName: d.artworkName } }; };
/* customer-facing view of an order (no internal notes) */
/* the customer's view of an order: freight inside the line prices, delivery free (foldFreight) */
export function orderView(order) {
  const o = foldFreight(order), items = o.items;
  return { number: o.number, status: o.status, stage: PRIMARY[o.status], paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, placedAt: o.placedAt,
    subtotal: o.subtotalPaise / 100, discount: o.discountPaise / 100, shipping: o.shippingPaise / 100, deliveryIncluded: o.deliveryFree, freightPending: o.freightStatus === "PENDING",
    tax: o.taxPaise / 100, taxAdded: o.taxAddedPaise / 100, roundOff: roundOffOf(o) / 100, total: o.totalPaise / 100, containsSample: o.containsSample,
    shippingAddress: JSON.parse(o.shippingAddress), billingAddress: JSON.parse(o.billingAddress), gstin: o.customerGstin, note: o.customerNote,
    tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl, dispatchedAt: o.dispatchedAt, expectedDeliveryAt: o.expectedDeliveryAt },
    items: items.map(i => { const t = i.lineTotalPaise;
      return { id: i.id, name: i.productName, slug: i.slug, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty, unit: Math.round(t / i.qty) / 100, total: t / 100, sample: i.priceIsSample, ...designOf(i) }; }),
    history: (o.history || []).map(h => ({ status: h.status, at: h.createdAt, note: h.note })),
    invoice: o.invoice ? { number: o.invoice.number, issuedAt: o.invoice.issuedAt, emailStatus: o.invoice.emailStatus || "", sentAt: o.invoice.sentAt || null } : null,
    paymentReference: o.paymentReference || "", deliveryEstimate: o.deliveryEstimate || "", customerName: o.customerName, email: o.email };
}
