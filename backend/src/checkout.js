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
import { bad, db, getSetting, HttpError, nextNumber, notFound, PUBLIC_URL, rupees, stockChanged, transact } from "./core.js";
import { quoteItems, spSize } from "./catalog.js";
import { freightFor, roundOffOf, roundTotal, withFreight } from "./freight.js";
import { ZONES } from "./zones.js";
import { shippingSettings } from "./settings.js";
import { smtpConfigured } from "./mail.js";
import { sendOrderMail } from "./orderMails.js";
import { checkPincode } from "./pincode.js";
import { invoicePdf, issueInvoice } from "./invoice.js";
import { mailOrderPlaced, notifyAdmins, orderNumber } from "./orders.js";
import { activeProvider, providerById } from "./payment/providers.js";
import { cashfreeSandbox } from "./payment/cashfree.js";

const CHECKOUT_TTL = 6 * 36e5;           // an unpaid checkout lasts 6 hours
const PAYMENT_TTL = 15 * 6e4;            // one QR / payment request lasts 15 minutes, or less if the provider says so
const PAYMENT_GRACE = 15e3;              // keep checking a little after that, for a payment made in the last seconds
const keyOf = i => [i.id, i.size, i.colour, !!i.custom, i.custom ? i.customId || "" : ""].join("|");
const json = s => { try { return JSON.parse(s || "null"); } catch { return null; } };
/* what was printed, kept with the order line (the design itself stays in the Customization table) */
export const designSnapshot = c => ({ id: c.id, method: c.method, ink: c.ink, text1: c.text1, text2: c.text2, font: c.font, bold: c.bold, textCase: c.textCase,
  printWmm: c.printWmm, printHmm: c.printHmm, position: c.position, artworkId: c.artworkId, artworkName: c.artwork?.originalName || "", artworkExt: c.artwork?.ext || "",
  artworkStatus: c.artwork?.status || "", savedAt: c.createdAt });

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
const cleanItems = items => Object.values(Object.fromEntries(items.map(i => [keyOf(i), { id: String(i.id), size: String(i.size), colour: String(i.colour), qty: Number(i.qty), custom: !!i.custom, ...(i.custom && i.customId ? { customId: String(i.customId) } : {}) }])));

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
  const fr = address ? await freightFor(q, address) : null;
  const est = await deliveryEstimate();
  const sum = q.subtotalPaise + (fr && fr.ok ? fr.paise : 0) + q.taxAddedPaise, total = roundTotal(sum);
  return { q, fr, est, total, roundOff: total - sum };
}

export function addressSnapshot(a) {
  return { label: a.label, type: a.type, name: a.name, company: a.company, phone: a.phone, altPhone: a.altPhone, line1: a.line1, line2: a.line2, landmark: a.landmark,
    city: a.city, state: a.state, pincode: a.pincode, country: a.country, gstin: a.gstin };
}

/* view for the customer's checkout pages */
export async function checkoutView(user, cs, hint = {}) {
  /* On the address step the page may ask what the order costs for another address of the customer's (addressId), or for the delivery zone
     of the pincode they gave on the website (zone) when there is no address yet. Read-only: nothing is saved. Once the address is chosen
     (payment step) the chosen address always decides. */
  const ask = cs.stage === "ADDRESS" ? hint : {};
  const askId = Number.isInteger(+ask.addressId) && +ask.addressId > 0 ? +ask.addressId : null;
  const addr = (askId || cs.addressId) ? await db.address.findFirst({ where: { id: askId || cs.addressId, userId: user.id } }) : null;
  const zoneOnly = !addr && !json(cs.shipping) && ZONES[ask.zone] ? { zone: String(ask.zone) } : null;
  const { q: raw, fr, est, total, roundOff } = await priceCheckout(cs, addr || json(cs.shipping) || zoneOnly);
  /* customers see prices with delivery folded in (owner, 21 Dec 2026); the order keeps the two apart */
  const q = withFreight(raw, fr), inc = q.deliveryIncluded;
  const pay = await db.paymentSession.findFirst({ where: { checkoutId: cs.id }, orderBy: { id: "desc" } });
  const prov = activeProvider(user);
  return {
    id: cs.publicId, source: cs.source, stage: cs.stage, expiresAt: cs.expiresAt,
    order: cs.order ? { number: cs.order.number } : null,
    addressId: addr?.id ?? null, shipping: json(cs.shipping), billing: json(cs.billing), gstin: cs.gstin,
    lines: publicLines(q.lines).map(l => ({ id: l.id, size: l.size, colour: l.colour, colourName: l.colourName, custom: l.custom, customId: l.customId || undefined, qty: l.qty, name: l.name, sku: l.sku,
      unit: l.unitPaise != null ? l.unitPaise / 100 : null, total: l.lineTotalPaise != null ? l.lineTotalPaise / 100 : null, sample: l.sample, gstIncl: l.gstIncl, error: l.error })),
    ok: q.ok,
    pieces: q.lines.reduce((s, l) => s + (l.qty || 0), 0),
    subtotal: q.subtotalPaise / 100, discount: 0,
    freight: fr ? { ok: fr.ok, error: fr.error, pending: fr.pending, amount: inc ? 0 : fr.paise / 100, included: inc, label: fr.label, zone: fr.zoneName } : null,
    tax: q.taxPaise / 100, taxAdded: q.taxAddedPaise / 100, taxKnown: q.taxKnown, taxIncluded: q.taxPaise > 0 && q.taxAddedPaise === 0,
    roundOff: roundOff / 100, total: total / 100, anySample: q.anySample,
    delivery: est.text,
    /* what was fixed when the payment request was made (the amount being collected) */
    locked: cs.stage === "PAYMENT" ? { subtotal: (cs.subtotalPaise + (inc ? cs.shippingPaise : 0)) / 100, freight: inc ? 0 : cs.shippingPaise / 100, tax: cs.taxPaise / 100, taxAdded: cs.taxAddedPaise / 100, roundOff: roundOffOf(cs) / 100, total: cs.totalPaise / 100 } : null,
    payment: pay ? paymentView(pay) : null,
    provider: prov ? { id: prov.id, label: prov.label, testMode: !!prov.testMode } : null,
  };
}
export const paymentView = p => ({ reference: p.reference, status: p.status, amount: p.amountPaise / 100, currency: p.currency, expiresAt: p.expiresAt,
  qr: p.qrPayload || "", upiIntent: p.upiIntent || "", failureReason: p.failureReason || "",
  /* paid on the provider's own page: what the browser needs to open it */
  page: p.pageToken && p.status === "PENDING" ? { token: p.pageToken, sandbox: cashfreeSandbox() } : null, byPage: !!p.pageToken, testMode: providerById(p.provider)?.testMode === true });

/* stage 1 → 2: address chosen; delivery eligibility, freight, prices, stock and total checked again */
export async function chooseAddress(user, cs, { addressId, billingAddressId, gstin }) {
  if (cs.orderId || cs.stage === "COMPLETED") throw new HttpError(409, "This checkout is already complete.", { order: cs.order?.number });
  if (!["ADDRESS", "PAYMENT"].includes(cs.stage)) throw new HttpError(410, "This checkout has expired. Please start again from your cart.", { expired: true });
  const addr = await db.address.findFirst({ where: { id: addressId, userId: user.id } });
  if (!addr) throw bad("Please choose a delivery address.");
  await checkPincode(addr);   /* addresses saved before this check */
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

export async function cancelOpenPayments(checkoutId) {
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
  /* printed lines keep a snapshot of their design with the order */
  const designs = Object.fromEntries((await db.customization.findMany({ where: { id: { in: q.lines.map(l => l.customId).filter(Boolean) } }, include: { artwork: true } })).map(c => [c.id, designSnapshot(c)]));
  const priced = q.lines.map((l, i) => ({ customId: l.customId || undefined, design: designs[l.customId] || undefined, freightPaise: !fr.pending && fr.perLine ? fr.perLine[i] || 0 : 0, id: l.id, size: l.size, colour: l.colour, qty: l.qty, custom: l.custom, name: l._p.name, sku: l.sku, colourName: l.colourName,
    unitPaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise, logoPaise: l._l.logoPaise || 0, sample: !!l._p.priceIsSample, productId: l._p.id, variantId: l._l.variant.id, trackStock: !!l._l.variant.trackStock,
    incl: l._p.pricesIncludeGst, rate: l._p.gstRatePct, hsn: l._p.hsnCode || "" }));
  cs = await db.checkoutSession.update({ where: { id: cs.id }, data: { items: JSON.stringify(priced), subtotalPaise: q.subtotalPaise, shippingPaise: fr.paise,
    taxPaise: q.taxPaise, taxAddedPaise: q.taxAddedPaise, totalPaise: total } });
  return { cs, total, changed, pending: !!fr.pending };
}

export async function startPayment(user, cs, site = PUBLIC_URL) {
  /* a payment that came through while the customer was away (or after they cancelled) settles this checkout: never ask twice */
  const prev = cs.orderId ? null : await db.paymentSession.findFirst({ where: { checkoutId: cs.id, status: { in: ["PENDING", "FAILED", "EXPIRED", "CANCELLED"] } }, orderBy: { id: "desc" } });
  if (prev && await askProvider(prev)) cs = await db.checkoutSession.findUnique({ where: { id: cs.id }, include: { order: true } });
  const lk = await lockPrices(cs);
  cs = lk.cs; const { total, changed } = lk;

  const prov = activeProvider(user);
  if (!prov) return { configured: false, changed };
  let p = await db.paymentSession.findFirst({ where: { checkoutId: cs.id, status: "PENDING", provider: prov.id }, orderBy: { id: "desc" } });
  if (p && (p.expiresAt < new Date() || p.amountPaise !== total)) { await cancelOpenPayments(cs.id); p = null; }
  if (!p) {
    const reference = "PAPP" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + PAYMENT_TTL);
    const r = await prov.createSession({ reference, amountPaise: total, currency: "INR", expiresAt, description: "PAPYRON order", customer: { email: user.email, name: user.name, phone: json(cs.shipping)?.phone || user.phone || "" },
      returnUrl: `${site}/checkout/payment?ck=${encodeURIComponent(cs.publicId)}` });
    p = await db.paymentSession.create({ data: { reference, checkoutId: cs.id, provider: prov.id, amountPaise: total, currency: "INR", providerRef: r.providerRef || "",
      qrPayload: r.qrPayload || "", upiIntent: r.upiIntent || "", pageToken: r.pageToken || "", expiresAt: r.expiresAt || expiresAt } });     // the provider may have its own limit
  }
  return { configured: true, changed, payment: paymentView(p) };
}

/* Pay on delivery: the order is created now, unpaid; the owner marks it paid when the cash is collected */
export async function placeCod(user, cs) {
  try { return await createCodOrder(user, cs); }
  catch (e) {
    /* a repeated tap that lost the race (e.g. the first one took the last stock): the order exists, so show it */
    const done = await db.checkoutSession.findUnique({ where: { id: cs.id }, include: { order: true } });
    if (done?.order) return { order: done.order, repeated: true };
    throw e;
  }
}
async function createCodOrder(user, cs) {
  if (cs.orderId) return { order: await db.order.findUnique({ where: { id: cs.orderId } }), repeated: true };
  if (!((await getSetting("payments")) || {}).COD?.enabled) throw bad("Pay on delivery isn't available right now.");
  const lk = await lockPrices(cs, true);     // pay on delivery may go ahead while the delivery charge is still to be confirmed
  cs = lk.cs;
  const items = json(cs.items) || [], ship = json(cs.shipping), bill = json(cs.billing) || ship;
  await cancelOpenPayments(cs.id);          // no QR may stay payable once the customer chose pay on delivery
  let repeated = false;
  const order = await transact(async tx => {
    await tx.$queryRaw`SELECT id FROM CheckoutSession WHERE id = ${cs.id} FOR UPDATE`;   // repeated taps wait here, then find the first one's order
    const fresh = await tx.checkoutSession.findUnique({ where: { id: cs.id } });
    if (fresh.orderId) { repeated = true; return tx.order.findUnique({ where: { id: fresh.orderId } }); }
    const short = [];
    for (const l of items) {
      if (!l.trackStock || !l.variantId) continue;
      stockChanged(tx);
      const n = await tx.$executeRaw`UPDATE ProductVariant SET reserved = reserved + ${l.qty} WHERE id = ${l.variantId} AND trackStock = true AND stock - reserved >= ${l.qty}`;
      if (!n) short.push(`${l.name}${spSize(l.size)}`); l._reserved = !!n;
    }
    if (short.length) throw new HttpError(409, `Sorry, not enough stock for: ${short.join(", ")}. Please reduce the quantity.`);
    const o = await tx.order.create({ data: {
      number: orderNumber(await nextNumber(tx, "order-seq")), userId: user.id, email: user.email, customerName: ship.name || user.name || "", customerPhone: ship.phone || user.phone || "",
      customerCompany: ship.company || bill.company || user.company || "", status: "PENDING", paymentMethod: "COD", paymentStatus: "UNPAID",
      subtotalPaise: cs.subtotalPaise, shippingPaise: cs.shippingPaise, taxPaise: cs.taxPaise, taxAddedPaise: cs.taxAddedPaise, totalPaise: cs.totalPaise,
      freightStatus: lk.pending ? "PENDING" : "FINAL", containsSample: items.some(l => l.sample), stockMode: "RESERVED", shippingAddress: JSON.stringify(ship), billingAddress: JSON.stringify(bill),
      customerGstin: cs.gstin || "", idempotencyKey: `cod:${cs.publicId}`, deliveryEstimate: cs.deliveryEstimate || "",
      items: { create: items.map(l => ({ productId: l.productId ?? null, variantId: l.variantId ?? null, productName: l.name || l.id, slug: l.id, sku: l.sku || "",
        sizeLabel: l.size, colourName: l.colourName || l.colour, custom: !!l.custom, qty: l.qty, unitPricePaise: l.unitPaise ?? 0, lineTotalPaise: l.lineTotalPaise ?? 0, logoPaise: l.logoPaise || 0, freightPaise: l.freightPaise || 0,
        priceIsSample: !!l.sample, pricesIncludeGst: l.incl ?? null, gstRatePct: l.rate ?? null, hsnCode: l.hsn || "", customId: l.custom ? l.customId || null : null, customization: l.custom && l.design ? JSON.stringify(l.design) : null })) },
      history: { create: [{ status: "PENDING", note: "Order placed online — pay on delivery" }] },
    } });
    for (const l of items.filter(x => x._reserved)) {
      const nv = await tx.productVariant.findUnique({ where: { id: l.variantId } });
      await tx.inventoryTransaction.create({ data: { variantId: nv.id, delta: 0, stockAfter: nv.stock, reason: "RESERVE", orderId: o.id, note: `${o.number}: ${l.qty} reserved` } });
    }
    await tx.checkoutSession.update({ where: { id: cs.id }, data: { stage: "COMPLETED", orderId: o.id } });
    if (cs.source === "CART") {
      const cart = await tx.cart.findUnique({ where: { userId: user.id }, include: { items: { orderBy: { id: "asc" } } } });
      const bought = new Set(items.map(keyOf));
      const del = (cart?.items || []).filter(i => bought.has(keyOf({ id: i.slug, size: i.sizeLabel, colour: i.colourKey, custom: i.custom, customId: i.customId }))).map(i => i.id);
      if (del.length) await tx.cartItem.deleteMany({ where: { id: { in: del } } });
    }
    return o;
  });
  if (repeated) return { order, repeated };
  /* the invoice is issued as soon as the order is placed and emailed to the customer and to the admins.
     While the freight is still to be quoted the total isn't final (and an invoice locks the freight),
     so then it is issued when the admin sets the freight (setFreight in orders.js). */
  let inv = null, pdf = null;
  if (!lk.pending) try { inv = await issueInvoice(order.id); pdf = await invoicePdf(inv); } catch (e) { console.error("invoice at order", e.message); }
  const mail = await mailOrderPlaced(order, inv, pdf).catch(e => ({ status: "FAILED", error: e.message }));
  if (inv) await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: mail.status, sendCount: { increment: ["NOT_CONFIGURED", "OFF"].includes(mail.status) ? 0 : 1 }, lastError: mail.error || "",
    ...(mail.status === "SENT" ? { sentAt: new Date(), sentTo: order.email } : {}) } }).catch(() => {});
  notifyAdmins(order, inv, pdf).catch(() => {});
  return { order, emailStatus: mail?.status };
}

/* ask the provider directly (backup for a lost webhook); true when it had a final answer */
async function askProvider(p) {
  const prov = providerById(p.provider);
  const s = prov ? await prov.fetchStatus(p).catch(() => null) : null;
  if (!s || s.status === "PENDING") return false;
  await handleEvent(prov, { eventId: `poll_${p.reference}_${s.status}`, reference: p.reference, type: s.status === "PAID" ? "PAID" : "FAILED",
    amountPaise: s.amountPaise, currency: s.currency, providerPaymentId: s.providerPaymentId || "", payload: s });
  return true;
}

/* the customer's page polls this; it never marks anything paid by itself */
export async function paymentStatus(user, reference) {
  let p = await db.paymentSession.findUnique({ where: { reference: String(reference || "") }, include: { checkout: { include: { order: true } } } });
  if (!p || p.checkout.userId !== user.id) throw notFound("Payment not found");
  if (p.status === "PENDING") {
    if (await askProvider(p)) { /* settled */ }
    else if (p.expiresAt.getTime() + PAYMENT_GRACE < Date.now()) {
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
    if (e.code !== "P2002") throw e;
    /* same notification again. Without a result the first handling was cut off (server stopped, database busy): finish it now (confirmPaid never makes a second order) */
    row = await db.paymentEvent.findUnique({ where: { provider_eventId: { provider: prov.id, eventId: String(ev.eventId) } } });
    if (row.result) return { result: "ALREADY_PROCESSED" };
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
    res = await transact(async tx => {
      /* everything about one checkout happens one at a time: a repeated message or a second payment waits here, then sees the first one's order */
      await tx.$queryRaw`SELECT c.id FROM CheckoutSession c JOIN PaymentSession p ON p.checkoutId = c.id WHERE p.id = ${paymentSessionId} FOR UPDATE`;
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
        stockChanged(tx);
        const n = await tx.$executeRaw`UPDATE ProductVariant SET reserved = reserved + ${l.qty} WHERE id = ${l.variantId} AND trackStock = true AND stock - reserved >= ${l.qty}`;
        if (!n) short.push(`${l.name}${spSize(l.size)}`); l._reserved = !!n;
      }
      const simulated = providerById(p.provider)?.testMode || (p.provider === "CASHFREE" && cashfreeSandbox());
      const num = orderNumber(await nextNumber(tx, "order-seq"));
      const order = await tx.order.create({ data: {
        number: num, userId: user.id, email: user.email, customerName: ship.name || user.name || "", customerPhone: ship.phone || user.phone || "", customerCompany: ship.company || bill.company || user.company || "",
        status: short.length ? "PENDING" : "CONFIRMED", paymentMethod: "UPI", paymentStatus: "PAID", paymentReference: p.reference,
        subtotalPaise: cs.subtotalPaise, shippingPaise: cs.shippingPaise, taxPaise: cs.taxPaise, taxAddedPaise: cs.taxAddedPaise, totalPaise: p.amountPaise,
        freightStatus: "FINAL", containsSample: items.some(l => l.sample), stockMode: "RESERVED",
        shippingAddress: JSON.stringify(ship), billingAddress: JSON.stringify(bill), customerGstin: cs.gstin || "", idempotencyKey: `pay:${p.reference}`,
        deliveryEstimate: cs.deliveryEstimate || "",
        items: { create: items.map(l => ({ productId: l.productId ?? null, variantId: l.variantId ?? null, productName: l.name || l.id, slug: l.id, sku: l.sku || "",
          sizeLabel: l.size, colourName: l.colourName || l.colour, custom: !!l.custom, qty: l.qty, unitPricePaise: l.unitPaise ?? 0, lineTotalPaise: l.lineTotalPaise ?? 0, logoPaise: l.logoPaise || 0, freightPaise: l.freightPaise || 0,
          priceIsSample: !!l.sample, pricesIncludeGst: l.incl ?? null, gstRatePct: l.rate ?? null, hsnCode: l.hsn || "", customId: l.custom ? l.customId || null : null, customization: l.custom && l.design ? JSON.stringify(l.design) : null })) },
        history: { create: [
          { status: "PENDING", note: `${simulated ? "TEST PAYMENT, no money received. Do not dispatch. " : ""}Order placed online — payment ${p.reference} verified${late}` },
          ...(short.length ? [{ status: "PENDING", note: `Stock check needed: ${short.join(", ")} sold out while the customer was paying. Payment received; contact the customer.` }] : [{ status: "CONFIRMED", note: "Confirmed automatically after verified payment" }]),
        ] },
        payments: { create: { method: "UPI", provider: p.provider.toLowerCase(), providerOrderId: p.providerRef, providerPaymentId, amountPaise: p.amountPaise, status: "PAID", kind: "PAYMENT",
          reference: p.reference, note: simulated ? "TEST MODE — simulated payment, no money received" : "", paidAt: new Date() } },
      } });
      for (const l of items.filter(x => x._reserved)) {
        const nv = await tx.productVariant.findUnique({ where: { id: l.variantId } });
        await tx.inventoryTransaction.create({ data: { variantId: nv.id, delta: 0, stockAfter: nv.stock, reason: "RESERVE", orderId: order.id, note: `${order.number}: ${l.qty} reserved` } });
      }
      await tx.paymentSession.update({ where: { id: p.id }, data: { status: "PAID", paidAt: new Date(), providerPaymentId, orderId: order.id } });
      await tx.checkoutSession.update({ where: { id: cs.id }, data: { stage: "COMPLETED", orderId: order.id } });
      /* a cart checkout removes exactly the lines that were bought; Buy now leaves the cart alone */
      if (cs.source === "CART") {
        const cart = await tx.cart.findUnique({ where: { userId: user.id }, include: { items: { orderBy: { id: "asc" } } } });
        const bought = new Set(items.map(keyOf));
        const del = (cart?.items || []).filter(i => bought.has(keyOf({ id: i.slug, size: i.sizeLabel, colour: i.colourKey, custom: i.custom, customId: i.customId }))).map(i => i.id);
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

/* invoice, the confirmation email and the new-order alert to the admins — once per order */
async function afterConfirmed(orderId) {
  let inv = null;
  try { inv = await issueInvoice(orderId); } catch (e) { console.error("auto invoice", e.message); }
  const o = await db.order.findUnique({ where: { id: orderId }, include: { items: { orderBy: { id: "asc" } } } });
  const sent = await db.emailLog.findFirst({ where: { orderId, kind: "order_confirmed", status: "SENT" } });
  if (sent) return;
  const pdf = inv ? await invoicePdf(inv).catch(() => null) : null;
  /* sent alongside the customer's email, so neither can hold up or stop the other */
  notifyAdmins(o, inv, pdf).catch(e => console.error("new-order alert", e.message));
  const r = await sendOrderMail("order_confirmed", o, { inv, pdf });
  if (inv) await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: r.status, sendCount: { increment: ["NOT_CONFIGURED", "OFF"].includes(r.status) ? 0 : 1 }, lastError: r.error || "",
    ...(r.status === "SENT" ? { sentAt: new Date(), sentTo: o.email } : {}) } });
}

/* housekeeping: close unpaid checkouts and payment requests that ran out (they were never orders) */
export async function expireCheckouts() {
  const now = new Date();
  await db.paymentSession.updateMany({ where: { status: "PENDING", expiresAt: { lt: new Date(now.getTime() - PAYMENT_GRACE) } }, data: { status: "EXPIRED" } });
  await db.checkoutSession.updateMany({ where: { stage: { in: ["ADDRESS", "PAYMENT"] }, orderId: null, expiresAt: { lt: now } }, data: { stage: "EXPIRED" } });
}
export const emailReady = smtpConfigured;
