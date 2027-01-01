// Customer-facing API: catalogue, prices, auth, cart, wishlist, account, checkout, orders.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { bad, db, getSetting, h, HttpError, notFound, parse, transact } from "../core.js";
import { cached, sendPublic } from "../cache.js";
import { catalogJson, MAX_QTY, priceLine, productInclude, quoteItems, shownProducts, stripPrivate } from "../catalog.js";
import { deliveryDate } from "../deliveryDate.js";
import { ADMIN_ROLES, endSession, loadCustomer, publicUser, requireCustomer, startSession } from "../auth.js";
import { checkOtp, requestOtp } from "../otp.js";
import { smtpConfigured } from "../mail.js";
import { orderView, placeOrder, changeStatus } from "../orders.js";
import { createSupport, ISSUES, supportView } from "../support.js";
import { createEnquiry } from "../enquiries.js";
import { invoiceLinkOk, invoicePdf } from "../invoice.js";
import { razorpayConfigured } from "../payments.js";
import { activeProvider } from "../payment/providers.js";
import { deliveryEstimate, freightFor, lineFreight, roundTotal, withFreight } from "../freight.js";
import { checkPincode, pincodeZone } from "../pincode.js";
import { ZONES, zoneOf } from "../zones.js";
import { shippingSettings } from "../settings.js";
import { contentHtml } from "../pages.js";
import { publicSite } from "../settings.js";

export const shop = Router();
/* the same for everybody, so answered before the customer is looked up */
shop.get("/catalog", h(async (_req, res) => { sendPublic(res, await catalogJson()); }));
/* public business details, theme and shipping rules (no secrets) */
/* the text of a policy page */
shop.get("/content/:kind/:id", h(async (req, res) => { const c = await contentHtml(req.params.kind, req.params.id); if (!c) throw new HttpError(404, "Not found"); sendPublic(res, JSON.stringify({ html: c })); }));
shop.get("/site", h(async (_req, res) => { sendPublic(res, await cached("site", async () => JSON.stringify(await publicSite()))); }));
shop.use(loadCustomer);


const email = z.string().trim().toLowerCase().email("Please enter a valid email address.").max(200);
const item = z.object({ id: z.string().max(100), size: z.string().max(40), colour: z.string().max(40), qty: z.coerce.number().int().min(1).max(MAX_QTY), custom: z.boolean().optional(), customId: z.string().max(40).optional() });
const items = z.array(item).max(100);

// ---------- catalogue ----------
/* cost of one size + quantity — the only way the site learns a price */
shop.get("/price", h(async (req, res) => {
  const slug = String(req.query.id || ""), p = (await shownProducts()).find(x => x.slug === slug) || await db.product.findUnique({ where: { slug }, include: productInclude });
  try {
    const l = priceLine(p, String(req.query.size || ""), String(req.query.colour || (p?.mixedColours ? "mixed" : p?.colours[0]?.colourKey) || ""), Number(req.query.qty), req.query.custom === "1");
    /* with the customer's delivery zone (from their pincode) the price includes delivery (owner, 21 Dec 2026) */
    const zone = String(req.query.zone || ""), byZone = ZONES[zone] && (await cached("shipping", shippingSettings)).mode === "ZONE";
    const f = byZone ? lineFreight(p, l.variant.sizeLabel, l.qty, zone, req.query.custom === "1") : null;
    const total = l.lineTotalPaise + (f || 0);
    res.json({ unit: Math.round(total / l.qty) / 100, total: total / 100, sample: p.priceIsSample, gstIncl: p.pricesIncludeGst,
      delivery: !byZone ? undefined : f == null ? "quote" : "incl" });
  } catch (e) { throw bad(e.message); }
}));

/* pincode → state, place and delivery zone (asked once when a customer first opens the website) */
const pinLimit = rateLimit({ windowMs: 15 * 6e4, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: "Too many pincode checks. Please wait a few minutes and try again." } });
shop.get("/pincode/:pin", pinLimit, h(async (req, res) => {
  const pin = String(req.params.pin || "").trim();
  if (!/^[1-9][0-9]{5}$/.test(pin)) throw bad("Please enter a valid 6-digit pincode.");
  let v;
  try { v = await pincodeZone(pin); } catch { throw new HttpError(503, "We couldn't check that pincode right now. Please choose your state instead.", { lookupDown: true }); }
  if (!v) throw bad("We couldn't find that pincode. Please check it and try again.");
  res.json(v);
}));
/* when the pincode service is down: the zone of a state (Delhi NCR cities can't be told apart without a pincode) */
shop.get("/zone", h(async (req, res) => {
  const st = String(req.query.state || "");
  if (!IN_STATES.includes(st)) throw bad("Please choose your state.");
  const zone = zoneOf({ state: st }, (await shippingSettings()).ncrCities);
  res.json({ state: st, zone, zoneName: ZONES[zone].name });
}));

/* the delivery dates for a zone if ordered today: {plain, logo}. Never kept: they change at midnight in India */
shop.get("/delivery", h(async (req, res) => {
  const zone = String(req.query.zone || "");
  if (!ZONES[zone]) throw bad("Please enter your pincode.");
  const { days } = await cached("shipping", shippingSettings);
  res.json({ plain: deliveryDate(zone, false, days), logo: deliveryDate(zone, true, days) });
}));

shop.post("/cart/quote", h(async (req, res) => {
  const b = parse(z.object({ items, zone: z.string().max(10).optional(), state: z.string().trim().max(80).optional(), city: z.string().trim().max(80).optional() }), req.body);
  const q = await quoteItems(b.items);
  const to = ZONES[b.zone] ? { zone: b.zone } : b.state ? { state: b.state, city: b.city } : null, fr = await freightFor(q, to);
  /* prices include delivery when it is known for the customer's zone */
  const out = stripPrivate(withFreight(q, fr));
  const sum = q.subtotalPaise + fr.paise + q.taxAddedPaise, total = roundTotal(sum);
  res.json({ ...out, deliveryEstimate: fr.ok ? await deliveryEstimate(to, b.items) : "", freight: { ok: fr.ok, error: fr.error, pending: fr.pending, amount: fr.paise / 100, label: fr.label, zone: fr.zoneName, freeAbove: fr.freeAbovePaise ? fr.freeAbovePaise / 100 : undefined },
    tax: q.taxPaise / 100, taxAdded: q.taxAddedPaise / 100, taxKnown: q.taxKnown, roundOff: (total - sum) / 100, total: total / 100, deliveryIncluded: out.deliveryIncluded });
}));

// ---------- auth ----------
/* Customers sign in with a one-time code sent to their email (no passwords). The login form answers
   {exists:false} for an email with no account (the page then offers "create account") and the signup
   form answers {exists:true} for one that has an account. Both are rate-limited per IP. */
const otpIpLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many codes requested from this connection. Please wait 15 minutes and try again." } });
const otpVerifyLimit = rateLimit({ windowMs: 15 * 6e4, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please wait a few minutes and try again." } });
const otpCode = z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit code.");
const challenge = z.string().min(20).max(100);

shop.post("/auth/otp/login", otpIpLimit, h(async (req, res) => {
  const b = parse(z.object({ email }), req.body);
  /* owner's request (Dec 2026): an administrator's email on the shop login asks for the admin password
     instead of a code. The password itself is checked by POST /api/admin/auth/login (lockout, rate limit, log). */
  const staff = await db.user.findUnique({ where: { email: b.email }, select: { role: true, disabled: true } });
  if (staff && ADMIN_ROLES.includes(staff.role) && !staff.disabled) return res.json({ password: true });
  const r = await requestOtp({ email: b.email, purpose: "LOGIN", ip: req.ip });
  res.json({ ...r, emailConfigured: smtpConfigured() });
}));
shop.post("/auth/otp/signup", otpIpLimit, h(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2, "Please enter your full name.").max(100), email,
    acceptTerms: z.literal(true, { message: "Please accept the Terms and Privacy Policy." }) }), req.body);
  const r = await requestOtp({ email: b.email, purpose: "SIGNUP", name: b.name, ip: req.ip });
  res.json({ ...r, emailConfigured: smtpConfigured() });
}));
shop.post("/auth/otp/login/verify", otpVerifyLimit, h(async (req, res) => {
  const b = parse(z.object({ challenge, code: otpCode }), req.body);
  const c = await checkOtp(b.challenge, b.code, "LOGIN");
  const u = await db.user.findUnique({ where: { email: c.email } });
  if (!u || u.role !== "CUSTOMER" || u.disabled) throw bad("That code isn't right or has expired. Please check it or ask for a new one.", { expired: true });
  const user = await db.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date(), emailVerifiedAt: u.emailVerifiedAt || new Date() } });
  await startSession(req, res, user, "customer");
  res.json({ user: publicUser(user) });
}));
/* the account is created only now, after the email is proven, and the customer is logged in straight away */
shop.post("/auth/otp/signup/verify", otpVerifyLimit, h(async (req, res) => {
  const b = parse(z.object({ challenge, code: otpCode }), req.body);
  const c = await checkOtp(b.challenge, b.code, "SIGNUP");
  let user;
  try {
    user = await db.user.create({ data: { email: c.email, name: c.name, emailVerifiedAt: new Date(), termsAcceptedAt: new Date(), lastLoginAt: new Date() } });
  } catch (e) {
    if (e.code === "P2002") throw new HttpError(409, "An account with this email already exists. Please log in.");
    throw e;
  }
  await startSession(req, res, user, "customer");
  res.status(201).json({ created: true, email: c.email, user: publicUser(user) });
}));
shop.post("/auth/logout", h(async (req, res) => { await endSession(req, res, "customer"); res.json({ ok: true }); }));
/* the profile's mobile number is the one saved with the customer's Home address (owner, 19 Dec 2026).
   Orders are separate: each keeps the number of the address it was delivered to. No Home address → the typed number stays. */
async function withHomePhone(u) {
  if (!u) return u;
  const home = await db.address.findFirst({ where: { userId: u.id, type: "HOME" }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  return home && home.phone !== u.phone ? db.user.update({ where: { id: u.id }, data: { phone: home.phone } }) : u;
}
shop.get("/auth/me", h(async (req, res) => res.json({ user: publicUser(await withHomePhone(req.user)) })));

// ---------- account ----------
const acct = Router();
acct.use(requireCustomer);
/* the 28 states and 8 union territories; an Indian address must use one of these names */
export const IN_STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
const PIN = /^[1-9][0-9]{5}$/, GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/* Indian mobile: 10 digits starting 6–9, optionally written with +91 / 0 and spaces or dashes */
export const IN_MOBILE = v => /^(?:\+?91|0)?[6-9]\d{9}$/.test(String(v).replace(/[\s()-]/g, ""));
acct.patch("/profile", h(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1, "Please enter your name.").max(100),
    phone: z.string().trim().max(20).refine(v => !v || IN_MOBILE(v), "Please enter a valid 10-digit Indian mobile number.").optional(),
    company: z.string().trim().max(120).optional(),
    gstin: z.string().trim().toUpperCase().refine(v => !v || GSTIN.test(v), "That GSTIN doesn't look right.").optional() }), req.body);
  const u = await db.user.update({ where: { id: req.user.id }, data: { name: b.name, phone: b.phone ?? req.user.phone, company: b.company ?? req.user.company, gstin: b.gstin ?? req.user.gstin } });
  res.json({ user: publicUser(await withHomePhone(u)) });
}));
/* change the account's email: a code goes to the NEW address; the change happens only when it is entered */
const emailChangeLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please wait a few minutes and try again." } });
acct.post("/email/request", emailChangeLimit, h(async (req, res) => {
  const b = parse(z.object({ email }), req.body);
  if (b.email === req.user.email) throw bad("That is already your email address.", { field: "email" });
  const r = await requestOtp({ email: b.email, purpose: "EMAIL_CHANGE", name: req.user.name, ip: req.ip, userId: req.user.id });
  res.json({ ...r, emailConfigured: smtpConfigured() });
}));
acct.post("/email/verify", emailChangeLimit, h(async (req, res) => {
  const b = parse(z.object({ challenge, code: otpCode }), req.body);
  const c = await checkOtp(b.challenge, b.code, "EMAIL_CHANGE");
  if (c.userId !== req.user.id) throw bad("That code isn't right or has expired. Please check it or ask for a new one.", { expired: true });
  let u;
  try { u = await db.user.update({ where: { id: req.user.id }, data: { email: c.email, emailVerifiedAt: new Date() } }); }
  catch (e) { if (e.code === "P2002") throw new HttpError(409, "That email address is already used by another account."); throw e; }
  res.json({ user: publicUser(u) });
}));
const phoneRule = z.string().trim().regex(/^[+0-9 ()-]{8,20}$/, "Please enter a valid phone number.");
export const addressSchema = z.object({
  label: z.string().trim().max(40).optional().default(""), name: z.string().trim().min(1, "Please enter the name.").max(100),
  company: z.string().trim().max(120).optional().default(""),
  type: z.enum(["HOME", "OFFICE", "WAREHOUSE", "OTHER"]).optional().default("OTHER"),
  phone: phoneRule, altPhone: z.union([z.literal(""), phoneRule]).optional().default(""),
  landmark: z.string().trim().max(120).optional().default(""),
  country: z.string().trim().min(2).max(60).optional().default("India"),
  line1: z.string().trim().min(3, "Please enter the address.").max(200), line2: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().min(2, "Please enter the city.").max(80), state: z.string().trim().min(2, "Please enter the state.").max(80),
  pincode: z.string().trim().regex(PIN, "Please enter a valid 6-digit PIN code."),
  gstin: z.string().trim().toUpperCase().refine(v => !v || GSTIN.test(v), "That GSTIN doesn't look right.").optional().default(""),
  isDefault: z.boolean().optional(),
}).superRefine((a, ctx) => {
  /* Indian mobile numbers when the address is in India */
  if (a.country.toLowerCase() !== "india") return;
  if (!IN_STATES.includes(a.state)) ctx.addIssue({ code: "custom", path: ["state"], message: "Please choose the state or union territory from the list." });
  if (!IN_MOBILE(a.phone)) ctx.addIssue({ code: "custom", path: ["phone"], message: "Please enter a valid 10-digit Indian mobile number." });
  if (a.altPhone && !IN_MOBILE(a.altPhone)) ctx.addIssue({ code: "custom", path: ["altPhone"], message: "Please enter a valid 10-digit Indian mobile number." });
});
const addrOut = a => ({ id: a.id, label: a.label, type: a.type, name: a.name, company: a.company, phone: a.phone, altPhone: a.altPhone, line1: a.line1, line2: a.line2, landmark: a.landmark,
  city: a.city, state: a.state, pincode: a.pincode, country: a.country, gstin: a.gstin, isDefault: a.isDefault });
acct.get("/addresses", h(async (req, res) => res.json({ addresses: (await db.address.findMany({ where: { userId: req.user.id }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] })).map(addrOut) })));
acct.post("/addresses", h(async (req, res) => {
  const b = parse(addressSchema, req.body);
  await checkPincode(b);
  const count = await db.address.count({ where: { userId: req.user.id } });
  if (count >= 20) throw bad("You can save up to 20 addresses.");
  const isDefault = b.isDefault || count === 0;
  if (isDefault) await db.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } });
  const a = await db.address.create({ data: { ...b, isDefault, userId: req.user.id } });
  await withHomePhone(req.user);
  res.status(201).json({ address: addrOut(a) });
}));
acct.put("/addresses/:id", h(async (req, res) => {
  const a0 = await db.address.findFirst({ where: { id: +req.params.id, userId: req.user.id } }); if (!a0) throw notFound("Address not found");
  const b = parse(addressSchema, req.body);
  await checkPincode(b);
  if (b.isDefault) await db.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } });
  const a = await db.address.update({ where: { id: a0.id }, data: { ...b, isDefault: b.isDefault ?? a0.isDefault } });
  await withHomePhone(req.user);
  res.json({ address: addrOut(a) });
}));
acct.post("/addresses/:id/default", h(async (req, res) => {
  const a0 = await db.address.findFirst({ where: { id: +req.params.id, userId: req.user.id } }); if (!a0) throw notFound("Address not found");
  await transact(() => [db.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } }), db.address.update({ where: { id: a0.id }, data: { isDefault: true } })]);
  await withHomePhone(req.user);
  res.json({ ok: true });
}));
acct.delete("/addresses/:id", h(async (req, res) => {
  const a0 = await db.address.findFirst({ where: { id: +req.params.id, userId: req.user.id } }); if (!a0) throw notFound("Address not found");
  await db.address.delete({ where: { id: a0.id } });
  if (a0.isDefault) { const n = await db.address.findFirst({ where: { userId: req.user.id } }); if (n) await db.address.update({ where: { id: n.id }, data: { isDefault: true } }); }
  await withHomePhone(req.user);
  res.json({ ok: true });
}));
shop.use("/account", acct);

// ---------- cart & wishlist (server copy for signed-in customers) ----------
const cartOut = c => (c?.items || []).map(i => ({ id: i.slug, size: i.sizeLabel, colour: i.colourKey, qty: i.qty, custom: i.custom, ...(i.customId ? { customId: i.customId } : {}) }));
/* each printed design is its own line, even on the same base */
const keyOf = i => [i.id, i.size, i.colour, !!i.custom, i.custom ? i.customId || "" : ""].join("|");
async function saveCart(userId, list) {
  const cart = await db.cart.upsert({ where: { userId }, update: {}, create: { userId } });
  const uniq = Object.values(Object.fromEntries(list.map(i => [keyOf(i), i])));
  await transact(() => [db.cartItem.deleteMany({ where: { cartId: cart.id } }),
    ...uniq.map(i => db.cartItem.create({ data: { cartId: cart.id, slug: i.id, sizeLabel: i.size, colourKey: i.colour, custom: !!i.custom, customId: i.custom ? i.customId || "" : "", qty: i.qty } }))]);
  return db.cart.findUnique({ where: { userId }, include: { items: { orderBy: { id: "asc" } } } });
}
shop.get("/cart", requireCustomer, h(async (req, res) => res.json({ items: cartOut(await db.cart.findUnique({ where: { userId: req.user.id }, include: { items: { orderBy: { id: "asc" } } } })) })));
shop.put("/cart", requireCustomer, h(async (req, res) => res.json({ items: cartOut(await saveCart(req.user.id, parse(z.object({ items }), req.body).items)) })));
/* after login: guest cart + saved cart. Same line in both → the guest's (latest) choice wins. */
shop.post("/cart/merge", requireCustomer, h(async (req, res) => {
  const guest = parse(z.object({ items }), req.body).items;
  const saved = cartOut(await db.cart.findUnique({ where: { userId: req.user.id }, include: { items: { orderBy: { id: "asc" } } } }));
  const m = new Map(saved.map(i => [keyOf(i), i])); guest.forEach(i => m.set(keyOf(i), i));
  res.json({ items: cartOut(await saveCart(req.user.id, [...m.values()])) });
}));
const wishOut = async userId => (await db.wishlistItem.findMany({ where: { userId }, include: { product: true }, orderBy: { id: "asc" } })).filter(w => w.product.status === "PUBLISHED").map(w => w.product.slug);
async function saveWish(userId, slugs) {
  const prods = (await db.product.findMany({ where: { slug: { in: slugs } } })).sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));   // the order they were saved in
  await transact(() => [db.wishlistItem.deleteMany({ where: { userId } }), ...prods.map(p => db.wishlistItem.create({ data: { userId, productId: p.id } }))]);
  return wishOut(userId);
}
const ids = z.object({ ids: z.array(z.string().max(100)).max(200) });
shop.get("/wishlist", requireCustomer, h(async (req, res) => res.json({ ids: await wishOut(req.user.id) })));
shop.put("/wishlist", requireCustomer, h(async (req, res) => res.json({ ids: await saveWish(req.user.id, parse(ids, req.body).ids) })));
shop.post("/wishlist/merge", requireCustomer, h(async (req, res) => res.json({ ids: await saveWish(req.user.id, [...new Set([...(await wishOut(req.user.id)), ...parse(ids, req.body).ids])]) })));

// ---------- checkout & orders ----------
shop.get("/checkout/options", h(async (_req, res) => {
  const pay = await getSetting("payments") || {}, o = await getSetting("orders") || {};
  const methods = Object.entries(pay).filter(([k, v]) => v.enabled && (k !== "RAZORPAY" || razorpayConfigured()))
    .map(([k, v]) => ({ id: k, label: v.label, details: k === "BANK_TRANSFER" ? v.details || "" : undefined }));
  const ship = await publicSite();
  res.json({ online: !!activeProvider(), methods, shippingNote: ship.shipping.note || o.shippingNote || "", shipping: ship.shipping, requireVerifiedEmail: !!o.requireVerifiedEmail, razorpayKey: razorpayConfigured() ? process.env.RAZORPAY_KEY_ID : null });
}));
const orderLimit = rateLimit({ windowMs: 10 * 6e4, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: "Too many orders in a short time. Please wait a few minutes." } });
shop.post("/orders", orderLimit, requireCustomer, h(async (req, res) => {
  const b = parse(z.object({
    items: items.min(1, "Your cart is empty."), shipping: addressSchema, billing: addressSchema.optional(),
    gstin: z.string().trim().toUpperCase().refine(v => !v || GSTIN.test(v), "That GSTIN doesn't look right.").optional(),
    note: z.string().trim().max(500).optional(), paymentMethod: z.enum(["COD", "BANK_TRANSFER", "RAZORPAY"], { message: "Please choose how you'll pay." }),
    idempotencyKey: z.string().min(16).max(80),
  }), req.body);
  const r = await placeOrder(req.user, b);
  res.status(r.repeated ? 200 : 201).json({ number: r.order.number, repeated: r.repeated, emailStatus: r.emailStatus, paymentMethod: r.order.paymentMethod });
}));
const orderInc = { items: { orderBy: { id: "asc" } }, history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, invoice: true };
shop.get("/orders", requireCustomer, h(async (req, res) => {
  const os = await db.order.findMany({ where: { userId: req.user.id }, include: orderInc, orderBy: [{ placedAt: "desc" }, { id: "desc" }] });
  res.json({ orders: os.map(orderView) });
}));
async function myOrder(req) {
  const o = await db.order.findFirst({ where: { number: req.params.number, userId: req.user.id }, include: orderInc });
  if (!o) throw notFound("Order not found"); return o;
}
shop.get("/orders/:number", requireCustomer, h(async (req, res) => {
  const o = await myOrder(req);
  const mail = await db.emailLog.findFirst({ where: { orderId: o.id, kind: "order_confirmed" }, orderBy: { id: "desc" }, select: { status: true, to: true, createdAt: true } });
  res.json({ order: { ...orderView(o), confirmationEmail: mail ? { status: mail.status, to: mail.to, at: mail.createdAt } : null } });
}));
/* bulk enquiry forms (footer, Contact page): open to visitors without an account */
const enquiryLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many enquiries from this connection. Please try again in a few minutes." } });
shop.post("/enquiries", enquiryLimit, h(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1, "Please enter your name.").max(100),
    phone: z.string().trim().max(25).refine(v => /^\+?[\d\s()-]+$/.test(v) && /^\d{10,14}$/.test(v.replace(/\D/g, "")), "Please enter a valid phone number."),
    product: z.string().trim().max(200).default(""), message: z.string().trim().max(2000).default(""), source: z.enum(["FOOTER", "CONTACT"]) }), req.body);
  await createEnquiry(b);
  res.status(201).json({ ok: true });
}));
/* Contact Support on an order: the customer's own requests, and a new one */
shop.get("/orders/:number/support", requireCustomer, h(async (req, res) => {
  const o = await myOrder(req);
  const rs = await db.supportRequest.findMany({ where: { orderId: o.id, userId: req.user.id }, orderBy: { id: "desc" } });
  res.json({ issues: ISSUES, requests: rs.map(supportView) });
}));
const supportLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please try again in a few minutes." } });
shop.post("/orders/:number/support", supportLimit, requireCustomer, h(async (req, res) => {
  const b = parse(z.object({ issue: z.enum(Object.keys(ISSUES), { message: "Please choose what the problem is." }), itemId: z.coerce.number().int().positive().optional().nullable(),
    message: z.string().trim().min(10, "Please describe the problem (at least 10 characters).").max(2000),
    phone: z.string().trim().max(20).regex(/^[0-9+\- ]*$/, "Enter a valid phone number.").optional() }), req.body);
  const o = await myOrder(req);
  const r = await createSupport(req.user, o, b);
  res.status(201).json({ request: supportView(r) });
}));
shop.post("/orders/:number/cancel", requireCustomer, h(async (req, res) => {
  const o = await myOrder(req);
  if (await db.orderItem.count({ where: { orderId: o.id, custom: true } })) throw bad("Orders with logo or text printing can't be cancelled.");   // owner, 23 Dec 2026
  if (o.status !== "PENDING" || o.paymentStatus === "PAID") throw bad("This order can no longer be cancelled online. Please call us.");
  await changeStatus(o.id, "CANCELLED", "Cancelled by the customer", null);
  res.json({ order: orderView(await myOrder(req)) });
}));
/* public invoice link (used in the admin Excel/CSV export): the signature in the link is the only check */
shop.get("/invoices/:id/:sig/invoice.pdf", h(async (req, res) => {
  const iid = Number(req.params.id);
  if (!Number.isInteger(iid) || !invoiceLinkOk(iid, req.params.sig)) throw notFound("Invoice not found.");
  const inv = await db.invoice.findUnique({ where: { id: iid } });
  if (!inv) throw notFound("Invoice not found.");
  res.type("application/pdf").set("Content-Disposition", `inline; filename="${inv.number.replace(/\//g, "-")}.pdf"`).send(await invoicePdf(inv));
}));
shop.get("/orders/:number/invoice.pdf", requireCustomer, h(async (req, res) => {
  const o = await myOrder(req);
  if (!o.invoice) throw notFound("No invoice has been issued for this order yet.");
  const pdf = await invoicePdf(o.invoice);
  res.type("application/pdf").set("Content-Disposition", `inline; filename="${o.invoice.number.replace(/\//g, "-")}.pdf"`).send(pdf);
}));
