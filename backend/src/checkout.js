// Three-stage checkout: Address → Payment → Order confirmed.
//
// A CheckoutSession holds what is being bought (the cart, or one "Buy now" item) and the amounts the
// server calculated. It is NOT an order: unpaid or abandoned checkouts never reach the admin Orders
// page or the revenue figures. A PaymentSession asks the active payment provider for one exact amount.
// The Order is created only when a VERIFIED payment notification arrives (provider webhook, or the
// server asking the provider), inside one transaction, exactly once:
//   - PaymentEvent (provider, eventId) is unique → the same notification is processed once;
//   - Order.idempotencyKey = "pay:<reference>" → one payment reference can make one order;
//   - CheckoutSession.orderId is unique → one checkout can make one order; a second paid session for
//     the same checkout is marked DUPLICATE and flagged on the order for a refund.
// Prices, stock and freight are recalculated on the server at every stage; the browser only sends
// product ids, sizes, colours and quantities.
import crypto from "node:crypto";
import { bad, db, getSetting, HttpError, nextNumber, notFound, PUBLIC_URL, rupees } from "./core.js";
import { quoteItems } from "./catalog.js";
import { freightFor } from "./freight.js";
import { shippingSettings } from "./settings.js";
import { esc, layout, sendMail, smtpConfigured } from "./mail.js";
import { invoicePdf, issueInvoice } from "./invoice.js";
import { mailOrderPlaced, notifyAdmins, orderNumber } from "./orders.js";
import { activeProvider, providerById } from "./payment/providers.js";

const CHECKOUT_TTL = 6 * 36e5;           // an unpaid checkout lasts 6 hours
const PAYMENT_TTL = 15 * 6e4;            // one QR / payment request lasts 15 minutes
const keyOf = i => [i.id, i.size, i.colour, !!i.custom].join("|");
const json = s => { try { return JSON.parse(s || "null"); } catch { return null; } };

/* ---------- delivery estimate (only from the owner's shipping settings; never guessed) ---------- */
function addWorkingDays(d, n) {
  const x = new Date(d);
  while (n > 0) { x.setDate(x.getDate() + 1); if (x.getDay() !== 0) n--; }   // Sundays don't count
  return x;
}
const fmtDay = d => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
export async function deliveryEstimate(from = new Date()) {
  const s = await shippingSettings();
  const lo = +s.minDays || 0, hi = +s.maxDays || 0;
  if (lo > 0 && hi >= lo) return { text: `${fmtDay(addWorkingDays(from, lo))} – ${fmtDay(addWorkingDays(from, hi))}`, latest: addWorkingDays(from, hi) };
  if (s.estimate) return { text: s.estimate, latest: null };
  return { text: "", latest: null };      // the customer sees "confirmed after order processing"
}

/* ---------- sessions ---------- */
const cleanItems = items => Object.values(Object.fromEntries(items.map(i => [keyOf(i), { id: String(i.id), size: String(i.size), colour: String(i.colour), qty: Number(i.qty), custom: !!i.custom }])));

export async function createCheckout(user, source, items) {
  const list = cleanItems(items);
  if (!list.length) throw bad("Your cart is empty.");
  const q = await quoteItems(list);
  if (!q.ok) throw new HttpError(409, "Some items need attention before checkout.", { lines: publicLines(q.lines) });
  /* one open checkout per customer and source: older unpaid ones are closed */
  await db.checkoutSession.updateMany({ where: { userId: user.id, stage: { in: ["ADDRESS", "PAYMENT"] }, orderId: null }, data: { stage: "CANCELLED" } });
  const def = await db.address.findFirst({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  const cs = await db.checkoutSession.create({ data: { publicId: crypto.randomBytes(12).toString("base64url"), userId: user.id, source,
    items: JSON.stringify(list), addressId: def?.id ?? null, subtotalPaise: q.subtotalPaise, totalPaise: q.subtotalPaise, expiresAt: new Date(Date.now() + CHECKOUT_TTL) } });
  return cs;
}

export async function myCheckout(user, publicId) {
  const cs = await db.checkoutSession.findUnique({ where: { publicId: String(publicId || "") }, include: { order: true } });
  if (!cs || cs.userId !== user.id) throw notFound("This checkout was not found. Please start again from your cart.");
  if (!cs.orderId && ["ADDRESS", "PAYMENT"].includes(cs.stage) && cs.expiresAt < new Date()) {
    return db.checkoutSession.update({ where: { id: cs.id }, data: { stage: "EXPIRED" }, include: { order: true } });
  }
  return cs;
}
const publicLines = lines => lines.map(({ _p, _l, ...r }) => r);

/* fresh server quote for the checkout's items, plus freight for the chosen address */
async function priceCheckout(cs, address) {
  const items = json(cs.items) || [];
  const q = await quoteItems(items);
  const fr = address ? await freightFor(q.subtotalPaise, address.state) : null;
  const est = await deliveryEstimate();
  return { q, fr, est, total: q.subtotalPaise + (fr && fr.ok ? fr.paise : 0) + q.taxAddedPaise };
}

export function addressSnapshot(a) {
  return { label: a.label, type: a.type, name: a.name, company: a.company, phone: a.phone, altPhone: a.altPhone, line1: a.line1, line2: a.line2, landmark: a.landmark,
    city: a.city, state: a.state, pincode: a.pincode, country: a.country, gstin: a.gstin };
}

/* view for the customer's checkout pages */
export async function checkoutView(user, cs) {
  const addr = cs.addressId ? await db.address.findFirst({ where: { id: cs.addressId, userId: user.id } }) : null;
  const { q, fr, est, total } = await priceCheckout(cs, addr || json(cs.shipping));
  const pay = await db.paymentSession.findFirst({ where: { checkoutId: cs.id }, orderBy: { id: "desc" } });
  const prov = activeProvider();
  return {
    id: cs.publicId, source: cs.source, stage: cs.stage, expiresAt: cs.expiresAt,
    order: cs.order ? { number: cs.order.number } : null,
    addressId: addr?.id ?? null, shipping: json(cs.shipping), billing: json(cs.billing), gstin: cs.gstin,
    lines: publicLines(q.lines).map(l => ({ id: l.id, size: l.size, colour: l.colour, colourName: l.colourName, custom: l.custom, qty: l.qty, name: l.name, sku: l.sku,
      unit: l.unitPaise != null ? l.unitPaise / 100 : null, total: l.lineTotalPaise != null ? l.lineTotalPaise / 100 : null, sample: l.sample, gstIncl: l.gstIncl, error: l.error })),
    ok: q.ok,
    pieces: q.lines.reduce((s, l) => s + (l.qty || 0), 0),
    subtotal: q.subtotalPaise / 100, discount: 0,
    freight: fr ? { ok: fr.ok, error: fr.error, pending: fr.pending, amount: fr.paise / 100, label: fr.label } : null,
    tax: q.taxPaise / 100, taxAdded: q.taxAddedPaise / 100, taxKnown: q.taxKnown, taxIncluded: q.taxPaise > 0 && q.taxAddedPaise === 0,
    total: total / 100, anySample: q.anySample,
    delivery: est.text,
    /* what was fixed when the payment request was made (the amount being collected) */
    locked: cs.stage === "PAYMENT" ? { subtotal: cs.subtotalPaise / 100, freight: cs.shippingPaise / 100, tax: cs.taxPaise / 100, taxAdded: cs.taxAddedPaise / 100, total: cs.totalPaise / 100 } : null,
    payment: pay ? paymentView(pay) : null,
    provider: prov ? { id: prov.id, label: prov.label, testMode: !!prov.testMode } : null,
  };
}
export const paymentView = p => ({ reference: p.reference, status: p.status, amount: p.amountPaise / 100, currency: p.currency, expiresAt: p.expiresAt,
  qr: p.qrPayload || "", upiIntent: p.upiIntent || "", failureReason: p.failureReason || "", testMode: providerById(p.provider)?.testMode === true });

/* stage 1 → 2: address chosen; delivery eligibility, freight, prices, stock and total checked again */
export async function chooseAddress(user, cs, { addressId, billingAddressId, gstin }) {
  if (cs.orderId || cs.stage === "COMPLETED") throw new HttpError(409, "This checkout is already complete.", { order: cs.order?.number });
  if (!["ADDRESS", "PAYMENT"].includes(cs.stage)) throw new HttpError(410, "This checkout has expired. Please start again from your cart.", { expired: true });
  const addr = await db.address.findFirst({ where: { id: addressId, userId: user.id } });
  if (!addr) throw bad("Please choose a delivery address.");
  const bill = billingAddressId ? await db.address.findFirst({ where: { id: billingAddressId, userId: user.id } }) : addr;
  if (!bill) throw bad("Please choose a billing address.");
  const { q, fr, est, total } = await priceCheckout(cs, addr);
  if (!q.ok) throw new HttpError(409, "Some items in your order need attention.", { lines: publicLines(q.lines) });
  if (!fr.ok) throw bad(fr.error);
  /* any open payment request is for the old amount: close it */
  await cancelOpenPayments(cs.id);
  return db.checkoutSession.update({ where: { id: cs.id }, data: {
    stage: "PAYMENT", addressId: addr.id, shipping: JSON.stringify(addressSnapshot(addr)), billing: JSON.stringify(addressSnapshot(bill)),
    gstin: (gstin || bill.gstin || addr.gstin || "").toUpperCase(),
    subtotalPaise: q.subtotalPaise, shippingPaise: fr.paise, taxPaise: q.taxPaise, taxAddedPaise: q.taxAddedPaise, totalPaise: total, freightPending: !!fr.pending,
    deliveryEstimate: est.text, expiresAt: new Date(Date.now() + CHECKOUT_TTL),
  }, include: { order: true } });
}

async function cancelOpenPayments(checkoutId) {
  const open = await db.paymentSession.findMany({ where: { checkoutId, status: "PENDING" } });
  for (const p of open) {
    await db.paymentSession.update({ where: { id: p.id }, data: { status: "CANCELLED" } });
    try { await providerById(p.provider)?.cancelSession(p); } catch (e) { console.error("cancel payment", e.message); }
  }
}

/* stage 2: create (or reuse) the payment request for the exact amount */
/* re-price on the server and keep the priced lines with the checkout (shared by UPI and pay-on-delivery) */
async function lockPrices(cs, allowPendingFreight = false) {
  if (cs.orderId) throw new HttpError(409, "This order is already paid.", { order: cs.order?.number });
  if (cs.stage !== "PAYMENT") throw new HttpError(409, cs.stage === "ADDRESS" ? "Please choose the delivery address first." : "This checkout has expired. Please start again from your cart.", { stage: cs.stage });
  const addr = json(cs.shipping);
  const { q, fr, total } = await priceCheckout(cs, addr);
  if (!q.ok) throw new HttpError(409, "Some items in your order need attention.", { lines: publicLines(q.lines) });
  if (!fr.ok) throw bad(fr.error);
  if (fr.pending && !allowPendingFreight) throw new HttpError(409, "Delivery charges for this order are quoted by our team, so it can't be paid online yet. Please call us or send a bulk enquiry.", { freightPending: true });
  const changed = total !== cs.totalPaise;
  /* the line prices being paid for, kept with the checkout so the order records exactly what was paid */
  const priced = q.lines.map(l => ({ id: l.id, size: l.size, colour: l.colour, qty: l.qty, custom: l.custom, name: l._p.name, sku: l.sku, colourName: l.colourName,
    unitPaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise, sample: !!l._p.priceIsSample, productId: l._p.id, variantId: l._l.variant.id, trackStock: !!l._l.variant.trackStock,
    incl: l._p.pricesIncludeGst, rate: l._p.gstRatePct, hsn: l._p.hsnCode || "" }));
  cs = await db.checkoutSession.update({ where: { id: cs.id }, data: { items: JSON.stringify(priced), subtotalPaise: q.subtotalPaise, shippingPaise: fr.paise,
    taxPaise: q.taxPaise, taxAddedPaise: q.taxAddedPaise, totalPaise: total } });
  return { cs, total, changed, pending: !!fr.pending };
}

export async function startPayment(user, cs) {
  const lk = await lockPrices(cs);
  cs = lk.cs; const { total, changed } = lk;

  const prov = activeProvider();
  if (!prov) return { configured: false, changed };
  let p = await db.paymentSession.findFirst({ where: { checkoutId: cs.id, status: "PENDING", provider: prov.id }, orderBy: { id: "desc" } });
  if (p && (p.expiresAt < new Date() || p.amountPaise !== total)) { await cancelOpenPayments(cs.id); p = null; }
  if (!p) {
    const reference = "HWKP" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + PAYMENT_TTL);
    const r = await prov.createSession({ reference, amountPaise: total, currency: "INR", expiresAt, description: "HAWK order", customer: { email: user.email, name: user.name } });
    p = await db.paymentSession.create({ data: { reference, checkoutId: cs.id, provider: prov.id, amountPaise: total, currency: "INR", providerRef: r.providerRef || "",
      qrPayload: r.qrPayload || "", upiIntent: r.upiIntent || "", expiresAt } });
  }
  return { configured: true, changed, payment: paymentView(p) };
}

/* Pay on delivery: the order is created now, unpaid; the owner marks it paid when the cash is collected */
export async function placeCod(user, cs) {
  if (cs.orderId) return { order: await db.order.findUnique({ where: { id: cs.orderId } }), repeated: true };
  if (!((await getSetting("payments")) || {}).COD?.enabled) throw bad("Pay on delivery isn't available right now.");
  const lk = await lockPrices(cs, true);     // pay on delivery may go ahead while the delivery charge is still to be confirmed
  cs = lk.cs;
  const items = json(cs.items) || [], ship = json(cs.shipping), bill = json(cs.billing) || ship;
  await cancelOpenPayments(cs.id);          // no QR may stay payable once the customer chose pay on delivery
  const order = await db.$transaction(async tx => {
    const fresh = await tx.checkoutSession.findUnique({ where: { id: cs.id } });
    if (fresh.orderId) return tx.order.findUnique({ where: { id: fresh.orderId } });
    const short = [];
    for (const l of items) {
      if (!l.trackStock || !l.variantId) continue;
      const n = await tx.$executeRaw`UPDATE "ProductVariant" SET "reserved" = "reserved" + ${l.qty} WHERE "id" = ${l.variantId} AND "trackStock" = true AND "stock" - "reserved" >= ${l.qty}`;
      if (!n) short.push(`${l.name} ${l.size}`); else l._reserved = true;
    }
    if (short.length) throw new HttpError(409, `Sorry, not enough stock for: ${short.join(", ")}. Please reduce the quantity.`);
    const o = await tx.order.create({ data: {
      number: orderNumber(await nextNumber(tx, "order-seq")), userId: user.id, email: user.email, customerName: ship.name || user.name || "", customerPhone: ship.phone || user.phone || "",
      customerCompany: ship.company || bill.company || user.company || "", status: "PENDING", paymentMethod: "COD", paymentStatus: "UNPAID",
      subtotalPaise: cs.subtotalPaise, shippingPaise: cs.shippingPaise, taxPaise: cs.taxPaise, taxAddedPaise: cs.taxAddedPaise, totalPaise: cs.totalPaise,
      freightStatus: lk.pending ? "PENDING" : "FINAL", containsSample: items.some(l => l.sample), stockMode: "RESERVED", shippingAddress: JSON.stringify(ship), billingAddress: JSON.stringify(bill),
      customerGstin: cs.gstin || "", idempotencyKey: `cod:${cs.publicId}`, deliveryEstimate: cs.deliveryEstimate || "",
      items: { create: items.map(l => ({ productId: l.productId ?? null, variantId: l.variantId ?? null, productName: l.name || l.id, slug: l.id, sku: l.sku || "",
        sizeLabel: l.size, colourName: l.colourName || l.colour, custom: !!l.custom, qty: l.qty, unitPricePaise: l.unitPaise ?? 0, lineTotalPaise: l.lineTotalPaise ?? 0,
        priceIsSample: !!l.sample, pricesIncludeGst: l.incl ?? null, gstRatePct: l.rate ?? null, hsnCode: l.hsn || "" })) },
      history: { create: [{ status: "PENDING", note: "Order placed online — pay on delivery" }] },
    } });
    for (const l of items.filter(x => x._reserved)) {
      const nv = await tx.productVariant.findUnique({ where: { id: l.variantId } });
      await tx.inventoryTransaction.create({ data: { variantId: nv.id, delta: 0, stockAfter: nv.stock, reason: "RESERVE", orderId: o.id, note: `${o.number}: ${l.qty} reserved` } });
    }
    await tx.checkoutSession.update({ where: { id: cs.id }, data: { stage: "COMPLETED", orderId: o.id } });
    if (cs.source === "CART") {
      const cart = await tx.cart.findUnique({ where: { userId: user.id }, include: { items: true } });
      const bought = new Set(items.map(keyOf));
      const del = (cart?.items || []).filter(i => bought.has(keyOf({ id: i.slug, size: i.sizeLabel, colour: i.colourKey, custom: i.custom }))).map(i => i.id);
      if (del.length) await tx.cartItem.deleteMany({ where: { id: { in: del } } });
    }
    return o;
  });
  /* the invoice is issued as soon as the order is placed and emailed to the customer and to the admins */
  let inv = null, pdf = null;
  try { inv = await issueInvoice(order.id); pdf = await invoicePdf(inv); } catch (e) { console.error("invoice at order", e.message); }
  const mail = await mailOrderPlaced(order, inv, pdf).catch(e => ({ status: "FAILED", error: e.message }));
  if (inv) await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: mail.status, sendCount: { increment: mail.status === "NOT_CONFIGURED" ? 0 : 1 }, lastError: mail.error || "",
    ...(mail.status === "SENT" ? { sentAt: new Date(), sentTo: order.email } : {}) } }).catch(() => {});
  notifyAdmins(order, inv, pdf).catch(() => {});
  return { order, emailStatus: mail?.status };
}

/* the customer's page polls this; it never marks anything paid by itself */
export async function paymentStatus(user, reference) {
  let p = await db.paymentSession.findUnique({ where: { reference: String(reference || "") }, include: { checkout: { include: { order: true } } } });
  if (!p || p.checkout.userId !== user.id) throw notFound("Payment not found");
  if (p.status === "PENDING") {
    const prov = providerById(p.provider);
    const s = prov ? await prov.fetchStatus(p).catch(() => null) : null;
    if (s && s.status !== "PENDING") {
      await handleEvent(prov, { eventId: `poll_${p.reference}_${s.status}`, reference: p.reference, type: s.status === "PAID" ? "PAID" : "FAILED",
        amountPaise: s.amountPaise, currency: s.currency, providerPaymentId: s.providerPaymentId || "", payload: s });
    } else if (p.expiresAt < new Date()) {
      await db.paymentSession.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "EXPIRED" } });
    }
    p = await db.paymentSession.findUnique({ where: { id: p.id }, include: { checkout: { include: { order: true } } } });
  }
  return { ...paymentView(p), order: p.checkout.order && p.status === "PAID" ? p.checkout.order.number : null };
}

export async function cancelPayment(user, reference) {
  const p = await db.paymentSession.findUnique({ where: { reference: String(reference || "") }, include: { checkout: true } });
  if (!p || p.checkout.userId !== user.id) throw notFound("Payment not found");
  if (p.status === "PENDING") {
    await db.paymentSession.update({ where: { id: p.id }, data: { status: "CANCELLED" } });
    try { await providerById(p.provider)?.cancelSession(p); } catch { /* best effort */ }
  }
  /* a payment that arrives after this is still verified and honoured (handleEvent), never lost */
  return { ok: true };
}

/* ---------- provider notifications ---------- */
export async function handleWebhook(prov, raw, headers) {
  const v = prov.verifyWebhook(raw, headers);
  if (!v.ok) {
    await db.paymentEvent.create({ data: { provider: prov.id, eventId: `rejected_${crypto.randomBytes(8).toString("hex")}`, type: "UNKNOWN", verified: false, payload: raw.toString("utf8").slice(0, 4000), result: "REJECTED: bad signature" } });
    throw new HttpError(400, "Bad signature");
  }
  const out = [];
  for (const ev of v.events) out.push(await handleEvent(prov, ev));
  return out;
}

export async function handleEvent(prov, ev) {
  let row;
  try {
    row = await db.paymentEvent.create({ data: { provider: prov.id, eventId: String(ev.eventId), type: String(ev.type), verified: true, amountPaise: ev.amountPaise ?? null,
      currency: ev.currency || "", payload: JSON.stringify(ev.payload ?? {}).slice(0, 8000) } });
  } catch (e) {
    if (e.code === "P2002") return { result: "ALREADY_PROCESSED" };          // same notification again
    throw e;
  }
  const done = result => db.paymentEvent.update({ where: { id: row.id }, data: { result } }).then(() => ({ result }));
  const p = await db.paymentSession.findUnique({ where: { reference: String(ev.reference || "") } });
  if (!p || p.provider !== prov.id) return done("IGNORED: unknown payment reference");
  await db.paymentEvent.update({ where: { id: row.id }, data: { paymentSessionId: p.id } });

  if (ev.type === "FAILED") {
    await db.paymentSession.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", failureReason: String(ev.payload?.reason || "The payment was not completed.").slice(0, 200) } });
    return done("FAILED");
  }
  if (ev.type !== "PAID") return done(`IGNORED: ${ev.type}`);
  /* the money must match exactly what was asked for */
  if (ev.amountPaise !== p.amountPaise || (ev.currency || "INR") !== p.currency) {
    await db.paymentSession.update({ where: { id: p.id }, data: { failureReason: `Amount mismatch: received ${ev.amountPaise} ${ev.currency}, expected ${p.amountPaise} ${p.currency}` } });
    return done("REJECTED: amount or currency mismatch (needs manual review)");
  }
  const r = await confirmPaid(p.id, ev.providerPaymentId || "");
  return done(r.duplicate ? `DUPLICATE: checkout already paid by order ${r.order.number}` : r.repeated ? `ALREADY_CONFIRMED ${r.order.number}` : `CONFIRMED ${r.order.number}`);
}

/* exactly-once: payment verified → order */
export async function confirmPaid(paymentSessionId, providerPaymentId) {
  let res;
  try {
    res = await db.$transaction(async tx => {
      const p = await tx.paymentSession.findUnique({ where: { id: paymentSessionId }, include: { checkout: true } });
      if (p.status === "PAID" && p.orderId) return { order: await tx.order.findUnique({ where: { id: p.orderId } }), repeated: true };
      const cs = p.checkout;
      const late = p.status !== "PENDING" ? ` (received after the payment request was ${p.status.toLowerCase()})` : "";
      if (cs.orderId) {
        /* this checkout was already paid by another payment request: keep the money visible for a refund */
        await tx.paymentSession.update({ where: { id: p.id }, data: { status: "DUPLICATE", paidAt: new Date(), providerPaymentId, orderId: cs.orderId } });
        await tx.orderStatusHistory.create({ data: { orderId: cs.orderId, status: (await tx.order.findUnique({ where: { id: cs.orderId } })).status,
          note: `Second payment ${p.reference} of ${rupees(p.amountPaise)} received for the same checkout — please refund it (provider ref ${providerPaymentId || "n/a"}).` } });
        return { order: await tx.order.findUnique({ where: { id: cs.orderId } }), duplicate: true };
      }
      const user = await tx.user.findUnique({ where: { id: cs.userId } });
      const items = json(cs.items) || [];      // the lines exactly as priced when the payment was requested
      const ship = json(cs.shipping), bill = json(cs.billing) || ship;
      /* reserve stock; if something sold out while the customer was paying, the paid order still stands
         and is held for the team to resolve (never lost, never double-counted) */
      const short = [];
      for (const l of items) {
        if (!l.trackStock || !l.variantId) continue;
        const n = await tx.$executeRaw`UPDATE "ProductVariant" SET "reserved" = "reserved" + ${l.qty} WHERE "id" = ${l.variantId} AND "trackStock" = true AND "stock" - "reserved" >= ${l.qty}`;
        if (!n) short.push(`${l.name} ${l.size}`); else l._reserved = true;
      }
      const num = orderNumber(await nextNumber(tx, "order-seq"));
      const order = await tx.order.create({ data: {
        number: num, userId: user.id, email: user.email, customerName: ship.name || user.name || "", customerPhone: ship.phone || user.phone || "", customerCompany: ship.company || bill.company || user.company || "",
        status: short.length ? "PENDING" : "CONFIRMED", paymentMethod: "UPI", paymentStatus: "PAID", paymentReference: p.reference,
        subtotalPaise: cs.subtotalPaise, shippingPaise: cs.shippingPaise, taxPaise: cs.taxPaise, taxAddedPaise: cs.taxAddedPaise, totalPaise: p.amountPaise,
        freightStatus: "FINAL", containsSample: items.some(l => l.sample), stockMode: "RESERVED",
        shippingAddress: JSON.stringify(ship), billingAddress: JSON.stringify(bill), customerGstin: cs.gstin || "", idempotencyKey: `pay:${p.reference}`,
        deliveryEstimate: cs.deliveryEstimate || "",
        items: { create: items.map(l => ({ productId: l.productId ?? null, variantId: l.variantId ?? null, productName: l.name || l.id, slug: l.id, sku: l.sku || "",
          sizeLabel: l.size, colourName: l.colourName || l.colour, custom: !!l.custom, qty: l.qty, unitPricePaise: l.unitPaise ?? 0, lineTotalPaise: l.lineTotalPaise ?? 0,
          priceIsSample: !!l.sample, pricesIncludeGst: l.incl ?? null, gstRatePct: l.rate ?? null, hsnCode: l.hsn || "" })) },
        history: { create: [
          { status: "PENDING", note: `Order placed online — payment ${p.reference} verified${late}` },
          ...(short.length ? [{ status: "PENDING", note: `Stock check needed: ${short.join(", ")} sold out while the customer was paying. Payment received; contact the customer.` }] : [{ status: "CONFIRMED", note: "Confirmed automatically after verified payment" }]),
        ] },
        payments: { create: { method: "UPI", provider: p.provider.toLowerCase(), providerOrderId: p.providerRef, providerPaymentId, amountPaise: p.amountPaise, status: "PAID", kind: "PAYMENT",
          reference: p.reference, note: providerById(p.provider)?.testMode ? "TEST MODE — simulated payment, no money received" : "", paidAt: new Date() } },
      } });
      for (const l of items.filter(x => x._reserved)) {
        const nv = await tx.productVariant.findUnique({ where: { id: l.variantId } });
        await tx.inventoryTransaction.create({ data: { variantId: nv.id, delta: 0, stockAfter: nv.stock, reason: "RESERVE", orderId: order.id, note: `${order.number}: ${l.qty} reserved` } });
      }
      await tx.paymentSession.update({ where: { id: p.id }, data: { status: "PAID", paidAt: new Date(), providerPaymentId, orderId: order.id } });
      await tx.checkoutSession.update({ where: { id: cs.id }, data: { stage: "COMPLETED", orderId: order.id } });
      /* a cart checkout removes exactly the lines that were bought; Buy now leaves the cart alone */
      if (cs.source === "CART") {
        const cart = await tx.cart.findUnique({ where: { userId: user.id }, include: { items: true } });
        const bought = new Set(items.map(keyOf));
        const del = (cart?.items || []).filter(i => bought.has(keyOf({ id: i.slug, size: i.sizeLabel, colour: i.colourKey, custom: i.custom }))).map(i => i.id);
        if (del.length) await tx.cartItem.deleteMany({ where: { id: { in: del } } });
      }
      return { order, fresh: true };
    });
  } catch (e) {
    /* the same payment confirmed at the same moment by another request: return that order */
    if (e.code === "P2002") {
      const p = await db.paymentSession.findUnique({ where: { id: paymentSessionId } });
      const o = await db.order.findFirst({ where: { OR: [{ idempotencyKey: `pay:${p.reference}` }, ...(p.orderId ? [{ id: p.orderId }] : [])] } });
      if (o) return { order: o, repeated: true };
    }
    throw e;
  }
  if (res.fresh) await afterConfirmed(res.order.id).catch(e => console.error("after order", e.message));
  return res;
}

/* invoice (when the seller's GSTIN is set) and the confirmation email — once per order */
async function afterConfirmed(orderId) {
  let inv = null;
  const business = await getSetting("business") || {}, invCfg = await getSetting("invoice") || {};
  if ((invCfg.gstin || business.gstin || "").trim()) {
    try { inv = await issueInvoice(orderId); } catch (e) { console.error("auto invoice", e.message); }
  }
  const o = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  const sent = await db.emailLog.findFirst({ where: { orderId, kind: "order_confirmed", status: "SENT" } });
  if (sent) return;
  const pdf = inv ? await invoicePdf(inv).catch(() => null) : null;
  const r = await mailConfirmed(o, inv, pdf);
  if (inv) await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: r.status, sendCount: { increment: r.status === "NOT_CONFIGURED" ? 0 : 1 }, lastError: r.error || "",
    ...(r.status === "SENT" ? { sentAt: new Date(), sentTo: o.email } : {}) } });
}

function mailConfirmed(o, inv, pdf) {
  const s = JSON.parse(o.shippingAddress);
  const rows = o.items.map(i => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${esc(i.productName)}<br><small style="color:#667">${esc(i.sizeLabel)} · ${esc(i.colourName)}${i.custom ? " · with logo" : ""} · ${i.qty.toLocaleString("en-IN")} pcs × ${rupees(i.unitPricePaise)}${i.priceIsSample ? " (SAMPLE price)" : ""}</small></td><td style="text-align:right;border-bottom:1px solid #eee;white-space:nowrap">${rupees(i.lineTotalPaise)}</td></tr>`).join("");
  const tot = `<tr><td style="padding:6px 0">Items</td><td style="text-align:right">${rupees(o.subtotalPaise)}</td></tr>
<tr><td style="padding:6px 0">Delivery</td><td style="text-align:right">${o.shippingPaise ? rupees(o.shippingPaise) : "Free"}</td></tr>
${o.taxAddedPaise ? `<tr><td style="padding:6px 0">GST</td><td style="text-align:right">${rupees(o.taxAddedPaise)}</td></tr>` : ""}
<tr><td style="padding:10px 0;font-size:16px"><b>Total paid</b></td><td style="text-align:right;font-size:16px"><b>${rupees(o.totalPaise)}</b></td></tr>`;
  const addr = [s.name, s.company, s.line1, s.line2, s.landmark, `${s.city}, ${s.state} ${s.pincode}`, s.phone].filter(Boolean).map(esc).join("<br>");
  const url = `${PUBLIC_URL}/#/account/orders/${encodeURIComponent(o.number)}/track`;
  return sendMail({ to: o.email, kind: "order_confirmed", orderId: o.id, invoiceId: inv?.id, subject: `Order ${o.number} confirmed — HAWK`,
    html: layout(`Thank you, ${o.customerName || "and welcome"} — your order is confirmed`, `<p>We've received your payment and your order <b>${esc(o.number)}</b> has been placed successfully.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}${tot}</table>
<h3 style="font-size:15px;margin:20px 0 6px">Delivery address</h3><p style="margin:0;font-size:14px;line-height:1.5">${addr}</p>
<p style="font-size:14px">Estimated delivery: <b>${esc(o.deliveryEstimate || "confirmed after order processing")}</b></p>
${inv ? `<p style="font-size:14px">Your invoice ${esc(inv.number)} is attached.</p>` : `<p style="font-size:13px;color:#556">Your invoice will be shared once it is issued.</p>`}
${o.containsSample ? '<p style="font-size:13px;color:#556">Some prices are SAMPLE prices; we will confirm the final price with you before dispatch.</p>' : ""}`, { url, label: "Track your order" }),
    text: `Order ${o.number} confirmed. Total paid ${rupees(o.totalPaise)}. Track it: ${url}`,
    attachments: pdf ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] : undefined });
}

/* housekeeping: close unpaid checkouts and payment requests that ran out (they were never orders) */
export async function expireCheckouts() {
  const now = new Date();
  await db.paymentSession.updateMany({ where: { status: "PENDING", expiresAt: { lt: now } }, data: { status: "EXPIRED" } });
  await db.checkoutSession.updateMany({ where: { stage: { in: ["ADDRESS", "PAYMENT"] }, orderId: null, expiresAt: { lt: now } }, data: { stage: "EXPIRED" } });
}
export const emailReady = smtpConfigured;
