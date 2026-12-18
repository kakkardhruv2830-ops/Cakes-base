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
import { bad, db, getSetting, HttpError, nextNumber, PUBLIC_URL, rupees } from "./core.js";
import { quoteItems } from "./catalog.js";
import { freightFor } from "./freight.js";
import { esc, layout, sendMail } from "./mail.js";

export const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "IN_TRANSIT", "DELIVERED", "CANCELLED"];
export const PAY_STATUSES = ["UNPAID", "PENDING", "PARTIAL", "PAID", "FAILED", "REFUNDED"];
/* the four statuses the admin works with; the detailed ones stay underneath */
export const PRIMARY = { PENDING: "IN_PROGRESS", CONFIRMED: "IN_PROGRESS", PROCESSING: "IN_PROGRESS", PACKED: "IN_PROGRESS", SHIPPED: "DISPATCHED", IN_TRANSIT: "IN_TRANSIT", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED" };
export const PRIMARY_TO = { IN_PROGRESS: "PROCESSING", DISPATCHED: "SHIPPED", IN_TRANSIT: "IN_TRANSIT", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED" };
export const GROUP = { IN_PROGRESS: ["PENDING", "CONFIRMED", "PROCESSING", "PACKED"], DISPATCHED: ["SHIPPED"], IN_TRANSIT: ["IN_TRANSIT"], DELIVERED: ["DELIVERED"], CANCELLED: ["CANCELLED"] };
export const ACTIVE = ["CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "IN_TRANSIT"];
const NEXT = {
  PENDING: ["CONFIRMED", "PROCESSING", "CANCELLED"], CONFIRMED: ["PROCESSING", "PACKED", "SHIPPED", "CANCELLED"], PROCESSING: ["PACKED", "SHIPPED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"], SHIPPED: ["IN_TRANSIT", "DELIVERED"], IN_TRANSIT: ["DELIVERED"], DELIVERED: [], CANCELLED: [],
};
export const allowedNext = s => NEXT[s] || [];
export const primaryNext = s => [...new Set(allowedNext(s).map(x => PRIMARY[x]))].filter(p => p !== PRIMARY[s] || s === "PENDING");

export const orderNumber = n => `HWK-${String(n).padStart(6, "0")}`;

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
  const fr = await freightFor(q.subtotalPaise, body.shipping.state);
  if (!fr.ok) throw bad(fr.error);
  if (fr.pending && body.paymentMethod === "RAZORPAY") throw bad("Freight for this order will be quoted by us first. Please choose another payment method; you can pay once the freight is confirmed.");

  const order = await db.$transaction(async tx => {
    for (const l of q.lines) {
      const v = l._l.variant;
      if (!v.trackStock) continue;
      /* reserve only while stock − reserved covers it (guarded update: never oversells under concurrency) */
      const n = await tx.$executeRaw`UPDATE "ProductVariant" SET "reserved" = "reserved" + ${l.qty} WHERE "id" = ${v.id} AND "trackStock" = true AND "stock" - "reserved" >= ${l.qty}`;
      if (!n) throw new HttpError(409, `${l.name} ${l.size} just went out of stock.`);
    }
    const n = await nextNumber(tx, "order-seq");
    const total = q.subtotalPaise + fr.paise + q.taxAddedPaise;
    const o = await tx.order.create({ data: {
      number: orderNumber(n), userId: user.id, email: user.email,
      customerName: body.shipping.name || user.name || "", customerPhone: body.shipping.phone || user.phone || "", customerCompany: body.shipping.company || body.billing?.company || "",
      paymentMethod: body.paymentMethod, paymentStatus: body.paymentMethod === "RAZORPAY" ? "PENDING" : "UNPAID",
      subtotalPaise: q.subtotalPaise, shippingPaise: fr.paise, freightStatus: fr.pending ? "PENDING" : "FINAL", freightNote: fr.pending ? fr.label : "",
      taxPaise: q.taxPaise, taxAddedPaise: q.taxAddedPaise, totalPaise: total, containsSample: q.anySample, stockMode: "RESERVED",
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
  if (order.stockMode === "DEDUCTED") {
    const txs = await tx.inventoryTransaction.findMany({ where: { orderId: order.id, reason: "ORDER" } });
    for (const t of txs) {
      const v = await tx.productVariant.update({ where: { id: t.variantId }, data: { stock: { increment: -t.delta } } });
      await tx.inventoryTransaction.create({ data: { variantId: t.variantId, delta: -t.delta, stockAfter: v.stock, reason: "CANCEL", orderId: order.id, adminId: adminId ?? null, note: order.number } });
    }
  } else if (!order.stockDeductedAt) {
    for (const r of await reservations(tx, order.id)) {
      await tx.$executeRaw`UPDATE "ProductVariant" SET "reserved" = GREATEST(0, "reserved" - ${r.qty}) WHERE "id" = ${r.variantId}`;
      const v = await tx.productVariant.findUnique({ where: { id: r.variantId } });
      await tx.inventoryTransaction.create({ data: { variantId: r.variantId, delta: 0, stockAfter: v.stock, reason: "UNRESERVE", orderId: order.id, adminId: adminId ?? null, note: `${order.number}: ${r.qty} released` } });
    }
  }
  await tx.order.update({ where: { id: order.id }, data: { stockReleasedAt: new Date() } });
}

/* dispatched: take reserved pieces off the physical stock (exactly once) */
async function deductStock(tx, order, adminId) {
  if (order.stockMode !== "RESERVED" || order.stockDeductedAt) return;
  for (const r of await reservations(tx, order.id)) {
    const n = await tx.$executeRaw`UPDATE "ProductVariant" SET "stock" = "stock" - ${r.qty}, "reserved" = GREATEST(0, "reserved" - ${r.qty}) WHERE "id" = ${r.variantId} AND "stock" >= ${r.qty}`;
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
  const upd = await db.$transaction(async tx => {
    if (status === "CANCELLED") await releaseStock(tx, o, adminId);
    if (status === "SHIPPED") await deductStock(tx, o, adminId);
    await tx.orderStatusHistory.create({ data: { orderId, status, note: note || "", adminId: adminId ?? null } });
    const now = new Date();
    return tx.order.update({ where: { id: orderId }, data: { status,
      ...(status === "SHIPPED" ? { dispatchedAt: dispatch?.dispatchedAt || now } : {}),
      ...(status === "IN_TRANSIT" ? { trackingCarrier: dispatch.carrier, trackingNumber: dispatch.number || "", trackingUrl: dispatch.url || "",
        expectedDeliveryAt: dispatch.expectedDeliveryAt || null, ...(o.dispatchedAt ? {} : { dispatchedAt: now }) } : {}),
      ...(status === "DELIVERED" ? { deliveredAt: now } : {}), ...(status === "CANCELLED" ? { cancelledAt: now } : {}) } });
  });
  const mail = status === "PROCESSING" && o.status !== "PENDING" ? null : await mailStatus(upd, note);
  return { ...upd, emailStatus: mail?.status ?? null };
}
const label = s => ({ PENDING: "awaiting confirmation", CONFIRMED: "confirmed", PROCESSING: "in progress", PACKED: "packed", SHIPPED: "dispatched", IN_TRANSIT: "in transit", DELIVERED: "delivered", CANCELLED: "cancelled" })[s] || s.toLowerCase();

/* net amount received: payments − refunds */
export async function paidOf(tx, orderId) {
  const ps = await tx.payment.findMany({ where: { orderId, status: { in: ["PAID", "REFUNDED"] } } });
  const paid = ps.filter(p => p.kind === "PAYMENT" && p.status === "PAID").reduce((s, p) => s + p.amountPaise, 0);
  const refunded = ps.filter(p => p.kind === "REFUND").reduce((s, p) => s + p.amountPaise, 0);
  return { paid, refunded, net: paid - refunded };
}
async function syncPayStatus(tx, order) {
  const { paid, refunded, net } = await paidOf(tx, order.id);
  const total = order.totalPaise;
  let st = order.paymentStatus;
  if (refunded && net <= 0) st = "REFUNDED";
  else if (net >= total && total > 0) st = "PAID";
  else if (net > 0) st = "PARTIAL";
  else if (paid === 0 && ["PAID", "PARTIAL", "REFUNDED"].includes(st)) st = order.paymentMethod === "RAZORPAY" ? "PENDING" : "UNPAID";
  return tx.order.update({ where: { id: order.id }, data: { paymentStatus: st } });
}

/* manual payment record (cash, bank transfer, UPI received outside the site) */
export async function recordPayment(orderId, { amountPaise, method, reference, note, paidAt }, adminId) {
  return db.$transaction(async tx => {
    const o = await tx.order.findUnique({ where: { id: orderId } }); if (!o) throw new HttpError(404, "Order not found");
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
  return db.$transaction(async tx => {
    const o = await tx.order.findUnique({ where: { id: orderId } }); if (!o) throw new HttpError(404, "Order not found");
    const { net } = await paidOf(tx, orderId);
    if (amountPaise <= 0) throw bad("Enter the refund amount.");
    if (amountPaise > net) throw bad(`Only ${rupees(net)} has been received, so no more than that can be refunded.`);
    if (!note) throw bad("Please give the reason for the refund.");
    await tx.payment.create({ data: { orderId, method: o.paymentMethod, provider: "manual", amountPaise, status: "REFUNDED", kind: "REFUND", reference: reference || "", note, adminId, paidAt: new Date() } });
    await tx.orderAdjustment.create({ data: { orderId, type: "REFUND", amountPaise: -amountPaise, beforePaise: net, afterPaise: net - amountPaise, note, adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Refund of ${rupees(amountPaise)}: ${note}`, adminId } });
    return syncPayStatus(tx, o);
  });
}

/* freight can be set or revised until the order is paid or invoiced. After that, use an adjustment. */
export async function setFreight(orderId, paise, note, adminId) {
  const r = await db.$transaction(async tx => {
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { invoice: true } }); if (!o) throw new HttpError(404, "Order not found");
    if (o.status === "CANCELLED" || o.status === "DELIVERED") throw bad("Freight can't be changed on a closed order.");
    const { net } = await paidOf(tx, orderId);
    if (o.invoice) throw bad("An invoice was issued for this order, so its freight is locked. Record an additional charge or a refund instead.");
    if (net > 0 || o.paymentStatus === "PAID") throw bad("Payment has been received for this order, so its freight is locked. Record an additional charge or a refund instead.");
    const total = o.subtotalPaise - o.discountPaise + paise + o.taxAddedPaise;
    await tx.orderAdjustment.create({ data: { orderId, type: "FREIGHT", amountPaise: paise - o.shippingPaise, beforePaise: o.totalPaise, afterPaise: total, note: note || "", adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Freight set to ${rupees(paise)}${note ? `: ${note}` : ""}`, adminId } });
    return tx.order.update({ where: { id: orderId }, data: { shippingPaise: paise, totalPaise: total, freightStatus: "FINAL", freightNote: note || "" }, include: { items: true } });
  });
  const mail = await sendMail({ to: r.email, kind: "freight", orderId: r.id, subject: `Freight confirmed for order ${r.number} — HAWK`,
    html: layout(`Freight for order ${r.number}`, `<p>The freight (delivery) charge for your order is <b>${rupees(r.shippingPaise)}</b>.</p>${itemsTable(r)}`, { url: `${PUBLIC_URL}/#/account/orders/${r.number}`, label: "View order" }),
    text: `Freight for order ${r.number}: ${rupees(r.shippingPaise)}. New total ${rupees(r.totalPaise)}.` });
  return { order: r, emailStatus: mail.status };
}

/* documented extra charge after payment (e.g. freight revised once the goods were weighed) */
export async function addCharge(orderId, { amountPaise, note }, adminId) {
  const r = await db.$transaction(async tx => {
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { invoice: true } }); if (!o) throw new HttpError(404, "Order not found");
    if (o.invoice) throw bad("An invoice was issued for this order. Raise a separate invoice for the extra charge.");
    if (["CANCELLED", "DELIVERED"].includes(o.status)) throw bad("This order is closed.");
    if (amountPaise <= 0) throw bad("Enter the extra amount.");
    if (!note) throw bad("Please describe the extra charge.");
    await tx.orderAdjustment.create({ data: { orderId, type: "ADDITIONAL_CHARGE", amountPaise, beforePaise: o.totalPaise, afterPaise: o.totalPaise + amountPaise, note, adminId } });
    await tx.orderStatusHistory.create({ data: { orderId, status: o.status, note: `Additional charge ${rupees(amountPaise)}: ${note}`, adminId } });
    const u = await tx.order.update({ where: { id: orderId }, data: { totalPaise: o.totalPaise + amountPaise } });
    return syncPayStatus(tx, u);
  });
  const mail = await sendMail({ to: r.email, kind: "adjustment", orderId: r.id, subject: `Update to order ${r.number} — HAWK`,
    html: layout(`An additional charge was added to order ${r.number}`, `<p>${esc(note)}: <b>${rupees(amountPaise)}</b>.</p><p>New order total: <b>${rupees(r.totalPaise)}</b>.</p>`, { url: `${PUBLIC_URL}/#/account/orders/${r.number}`, label: "View order" }),
    text: `Additional charge on order ${r.number}: ${rupees(amountPaise)} (${note}). New total ${rupees(r.totalPaise)}.` });
  return { order: r, emailStatus: mail.status };
}

/* cancel online-payment orders that were never paid (runs every 15 minutes) */
export async function expireUnpaid() {
  const hrs = (await getSetting("orders"))?.pendingPaymentHoldHours ?? 24;
  const old = await db.order.findMany({ where: { paymentMethod: "RAZORPAY", paymentStatus: { in: ["PENDING", "FAILED"] }, status: "PENDING", placedAt: { lt: new Date(Date.now() - hrs * 36e5) } } });
  for (const o of old) await db.$transaction(async tx => {
    await releaseStock(tx, o, null);
    await tx.orderStatusHistory.create({ data: { orderId: o.id, status: "CANCELLED", note: `Payment not completed within ${hrs} hours` } });
    await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  });
}

const itemsTable = o => `<table style="width:100%;border-collapse:collapse;font-size:14px">${o.items.map(i =>
  `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.productName)} — ${esc(i.sizeLabel)}, ${esc(i.colourName)}${i.custom ? ", with logo" : ""}<br><small>${i.qty.toLocaleString("en-IN")} pcs × ${rupees(i.unitPricePaise)}${i.priceIsSample ? " (SAMPLE price)" : ""}</small></td><td style="text-align:right;border-bottom:1px solid #eee">${rupees(i.lineTotalPaise)}</td></tr>`).join("")}
<tr><td style="padding:6px 0">Products</td><td style="text-align:right">${rupees(o.subtotalPaise)}</td></tr>
${o.discountPaise ? `<tr><td>Discount</td><td style="text-align:right">−${rupees(o.discountPaise)}</td></tr>` : ""}
<tr><td style="padding:6px 0">Freight</td><td style="text-align:right">${o.freightStatus === "PENDING" ? "to be confirmed" : rupees(o.shippingPaise)}</td></tr>
${o.taxAddedPaise ? `<tr><td>GST</td><td style="text-align:right">${rupees(o.taxAddedPaise)}</td></tr>` : ""}
<tr><td style="padding:8px 0"><b>Total</b></td><td style="text-align:right"><b>${rupees(o.totalPaise)}${o.freightStatus === "PENDING" ? " + freight" : ""}</b></td></tr></table>`;

export async function mailOrderPlaced(order, inv = null, pdf = null) {
  const o = order.items ? order : await db.order.findUnique({ where: { id: order.id }, include: { items: true } });
  const note = (await getSetting("orders"))?.shippingNote || "";
  return sendMail({ to: o.email, kind: "order", orderId: o.id, subject: `Order ${o.number} received — HAWK`,
    html: layout(`Thank you — order ${o.number} received`, `<p>We've received your order and will confirm it shortly.${inv ? ` Your invoice <b>${esc(inv.number)}</b> is attached.` : ""}</p>${itemsTable(o)}${o.freightStatus === "PENDING" ? "<p>We will confirm the freight charge with you before you pay.</p>" : ""}<p style="font-size:13px;color:#556">${esc(note)}</p>${o.containsSample ? '<p style="font-size:13px;color:#556">Some prices are SAMPLE prices; we will confirm the final price with you before dispatch.</p>' : ""}`,
      { url: `${PUBLIC_URL}/#/account/orders/${o.number}`, label: "View your order" }),
    text: `Order ${o.number} received. Total ${rupees(o.totalPaise)}. ${PUBLIC_URL}/#/account/orders/${o.number}`,
    attachments: pdf && inv ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] : undefined });
}
/* new order alert to the admins who can handle orders (only when email is set up) */
export async function notifyAdmins(o, inv = null, pdf = null) {
  const { smtpConfigured } = await import("./mail.js");
  if (!smtpConfigured()) return;
  const admins = await db.user.findMany({ where: { role: { in: ["OWNER", "MANAGER", "ORDER_MANAGER"] }, disabled: false } });
  for (const a of admins) await sendMail({ to: a.email, kind: "admin_order", orderId: o.id, subject: `New order ${o.number} — ${rupees(o.totalPaise)}`,
    html: layout(`New order ${o.number}`, `<p>${esc(o.customerName || o.email)} placed an order of ${rupees(o.totalPaise)} (${esc(o.paymentMethod)})${o.freightStatus === "PENDING" ? " (freight to be quoted)" : ""}.</p>`, { url: `${PUBLIC_URL.replace(/\/$/, "")}/admin/orders?q=${o.number}`, label: "Open in admin" }),
    text: `New order ${o.number}: ${rupees(o.totalPaise)}`,
    attachments: pdf && inv ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] : undefined });
}
async function mailStatus(o, note) {
  const l = label(o.status);
  const track = o.status === "IN_TRANSIT" ? `<p>Courier: ${esc(o.trackingCarrier)}${o.trackingNumber ? ` · tracking no. ${esc(o.trackingNumber)}` : ""}${o.trackingUrl ? ` · <a href="${esc(o.trackingUrl)}">track parcel</a>` : ""}${o.expectedDeliveryAt ? `<br>Expected delivery: ${new Date(o.expectedDeliveryAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}</p>` : "";
  return sendMail({ to: o.email, kind: "status", orderId: o.id, subject: `Order ${o.number} is ${l} — HAWK`,
    html: layout(`Your order is ${l}`, `<p>Order <b>${esc(o.number)}</b> is now ${l}.</p>${track}${note ? `<p>${esc(note)}</p>` : ""}`, { url: `${PUBLIC_URL}/#/account/orders/${o.number}`, label: "View order" }),
    text: `Order ${o.number} is ${l}.` });
}

/* customer-facing view of an order (no internal notes) */
export function orderView(o) {
  return { number: o.number, status: o.status, stage: PRIMARY[o.status], paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, placedAt: o.placedAt,
    subtotal: o.subtotalPaise / 100, discount: o.discountPaise / 100, shipping: o.shippingPaise / 100, freightPending: o.freightStatus === "PENDING",
    tax: o.taxPaise / 100, taxAdded: o.taxAddedPaise / 100, total: o.totalPaise / 100, containsSample: o.containsSample,
    shippingAddress: JSON.parse(o.shippingAddress), billingAddress: JSON.parse(o.billingAddress), gstin: o.customerGstin, note: o.customerNote,
    tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl, dispatchedAt: o.dispatchedAt, expectedDeliveryAt: o.expectedDeliveryAt },
    items: (o.items || []).map(i => ({ name: i.productName, slug: i.slug, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty, unit: i.unitPricePaise / 100, total: i.lineTotalPaise / 100, sample: i.priceIsSample })),
    history: (o.history || []).map(h => ({ status: h.status, at: h.createdAt, note: h.note })),
    invoice: o.invoice ? { number: o.invoice.number, issuedAt: o.invoice.issuedAt, emailStatus: o.invoice.emailStatus || "", sentAt: o.invoice.sentAt || null } : null,
    paymentReference: o.paymentReference || "", deliveryEstimate: o.deliveryEstimate || "", customerName: o.customerName, email: o.email };
}
