/* Orders and the price list the site shows. The customer logs in (email + code), picks saved
   addresses and places the order; it waits for payment (UPI QR). When the owner confirms the money
   in the bank and marks it paid, the invoice is numbered and emailed to the login email.
   POST /orders              → logged in: cart + address ids; prices it on the server and saves it
   GET  /orders/:ref?t=…     → order data for the customer's private link
   GET  /orders/:ref/invoice?t=… → the GST tax invoice as a printable page (once paid)
   GET  /orders/:ref/upi?t=… → UPI QR with the order's exact amount (when UPI_ID is set)
   POST /orders/:ref/claim   → the customer's UTR, a hint for the owner; it never marks the order paid */
import crypto from "node:crypto";
import express from "express";
import { checkItem } from "../catalogue.js";
import { HttpError, rateLimit } from "../http.js";
import { getSetting, loadHsn, loadPricing, loadProfile, setSetting } from "../pricing.js";
import { DEFAULT_PROFILE, financialYear, taxInvoiceHtml } from "../invoice.js";
import { needCustomer } from "./account.js";

const str = (v, max) => (v == null ? "" : String(v)).trim().slice(0, max);
const MAX_ITEMS = 50;
const yy = () => String(new Date().getUTCFullYear()).slice(2);

function address(raw, what, errors) {
  const a = raw && typeof raw === "object" ? raw : {};
  const out = { name: str(a.name, 80) || undefined, phone: str(a.phone, 30) || undefined,
    line1: str(a.line1, 120), line2: str(a.line2, 120), city: str(a.city, 60), state: str(a.state, 60), pin: str(a.pin, 10) };
  if (!out.line1) errors.push(`Please add the ${what} address.`);
  if (!out.city) errors.push(`Please add the ${what} city.`);
  if (!out.state) errors.push(`Please add the ${what} state.`);
  if (!/^\d{6}$/.test(out.pin)) errors.push(`The ${what} PIN code should be 6 digits.`);
  return out;
}

export function validateOrder(body, pricing) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Send the order as JSON.");
  const errors = [];
  const name = str(body.name, 80), phone = str(body.phone, 30), email = str(body.email, 120);
  const company = str(body.company, 120), gstin = str(body.gstin, 15).toUpperCase();
  if (!name) errors.push("Please add your name.");
  if ((phone.match(/\d/g) || []).length < 10 || !/^[+\d\s()\-.]+$/.test(phone)) errors.push("Please add a 10-digit phone number.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Please add an email address for the invoice.");
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin)) errors.push("That GSTIN does not look right (15 characters).");
  const billing = address(body.billing, "billing", errors);
  const shipping = body.sameAddress === false ? address(body.shipping, "delivery", errors) : billing;
  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length) errors.push("Your cart is empty.");
  if (raw.length > MAX_ITEMS) errors.push(`At most ${MAX_ITEMS} items per order.`);
  const items = [];
  if (raw.length <= MAX_ITEMS) raw.forEach((r, i) => { const c = checkItem(r, i, pricing); c.error ? errors.push(c.error) : items.push(c.item); });
  if (errors.length) throw new HttpError(422, errors[0], { errors });
  const subtotal = items.reduce((s, i) => s + i.line, 0);
  /* same rule as the cart and the tax invoice: tax per line, total rounded to the rupee */
  const gstRate = pricing.gstRate || 0, gst = items.reduce((t, i) => t + Math.round(i.line * gstRate / 100), 0);
  const total = Math.round((subtotal + gst) / 100) * 100;
  return { name, phone, email, company: company || null, gstin: gstin || null, billing, shipping,
    note: str(body.note, 1000) || null, items, subtotal, gst_rate: gstRate, gst, total };
}

export const ORDER_STATUSES = ["pending_payment", "paid", "processing", "shipped", "delivered", "cancelled"];

/* order + items + activity in the shape the website and the inbox use */
export function orderView(db, o, { admin = false } = {}) {
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id").all(o.id);
  const v = { ref: o.ref, status: o.status, name: o.name, phone: o.phone, email: o.email, company: o.company, gstin: o.gstin,
    billing: JSON.parse(o.billing), shipping: JSON.parse(o.shipping), note: o.note,
    subtotal: o.subtotal, gstRate: o.gst_rate, gst: o.gst, roundOff: o.total - o.subtotal - o.gst, total: o.total, currency: o.currency, samplePrices: !!o.sample_prices,
    paidAt: o.paid_at, invoiceSentAt: o.invoice_sent_at, irn: o.irn, ackNo: o.ack_no, ackDate: o.ack_date, vehicleNo: o.vehicle_no, paymentRef: o.payment_ref, paymentClaim: o.payment_claim, claimAt: o.claim_at, invoiceNo: o.invoice_no, invoiceAt: o.invoice_at, createdAt: o.created_at,
    items: items.map(i => ({ id: i.id, productId: i.product_id, name: i.name, size: i.size, colour: i.colour, qty: i.qty,
      custom: !!i.custom, logoId: admin ? i.logo_id : undefined, hasLogo: !!i.logo_id, text: i.print_text, unit: i.unit, line: i.line })) };
  if (admin) {
    v.token = o.token; v.updatedAt = o.updated_at;
    v.activity = db.prepare("SELECT status_from, status_to, note, created_at FROM order_activity WHERE order_id = ? ORDER BY id").all(o.id);
  }
  return v;
}

/* the next tax invoice number, one sequence per prefix and financial year: SBAI/WEB/2026-27/1 */
export const invoicePrefix = db => loadProfile(db).prefix || DEFAULT_PROFILE.prefix;
export const nextInvoiceInfo = db => { const fy = financialYear(), prefix = invoicePrefix(db); return { fy, prefix, next: getSetting(db, `invseq|${prefix}|${fy}`, 0) + 1 }; };
function nextInvoiceNo(db) {
  const { fy, prefix, next } = nextInvoiceInfo(db);
  setSetting(db, `invseq|${prefix}|${fy}`, next);
  return `${prefix}/${fy}/${next}`;
}
export const invoiceHtmlFor = (db, o, opts) => taxInvoiceHtml(orderView(db, o, { admin: true }), loadProfile(db), loadHsn(db), opts);

/* the owner records a payment (reference optional: UTR, cheque no., "cash"); the invoice gets its number now,
   so abandoned orders leave no gaps in the invoice sequence */
export function markPaid(db, o, reference, note) {
  return db.transaction(() => {
    db.prepare(`UPDATE orders SET status = 'paid', payment_ref = ?, paid_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      invoice_no = COALESCE(invoice_no, ?), invoice_at = COALESCE(invoice_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).run(reference || null, o.invoice_no ? null : nextInvoiceNo(db), o.id);
    db.prepare("INSERT INTO order_activity (order_id, status_from, status_to, note) VALUES (?, ?, 'paid', ?)")
      .run(o.id, o.status, [reference && `Payment ref. ${reference}`, note].filter(Boolean).join(" · ") || null);
  })();
}

/* emails the invoice to the order's (login) email; remembers when it went */
export async function sendInvoice(db, notifier, ref) {
  const o = db.prepare("SELECT * FROM orders WHERE ref = ?").get(ref);
  if (!o?.invoice_no || !notifier.invoice) return false;
  const ok = await notifier.invoice(orderView(db, o, { admin: true }), invoiceHtmlFor(db, o));
  if (ok) {
    db.prepare("UPDATE orders SET invoice_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(o.id);
    db.prepare("INSERT INTO order_activity (order_id, note) VALUES (?, ?)").run(o.id, `Invoice ${o.invoice_no} emailed to ${o.email}`);
  }
  return ok;
}

export function orderRoutes({ db, config, notifier, upi, log }) {
  const r = express.Router();
  const ipHash = req => crypto.createHash("sha256").update(String(req.ip)).digest("hex").slice(0, 16);
  const byRef = db.prepare("SELECT * FROM orders WHERE ref = ?");
  const tokenOk = (o, t) => typeof t === "string" && t.length === o.token.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(o.token));
  const findWithToken = (ref, t) => { const o = byRef.get(String(ref)); if (!o || !tokenOk(o, t)) throw new HttpError(404, "Order not found."); return o; };

  r.get("/pricing", (req, res) => res.json({ ...loadPricing(db), orders: true, upi: upi.enabled }));

  const insertOrder = db.prepare(`INSERT INTO orders (ref, token, customer_id, name, phone, email, company, gstin, billing, shipping, note,
      subtotal, gst_rate, gst, total, sample_prices, ip_hash)
    VALUES (@ref, @token, @customer_id, @name, @phone, @email, @company, @gstin, @billing, @shipping, @note,
      @subtotal, @gst_rate, @gst, @total, @sample_prices, @ip_hash)`);
  const insertItem = db.prepare(`INSERT INTO order_items (order_id, product_id, name, size, colour, qty, custom, logo_id, print_text, unit, line)
    VALUES (@order_id, @product_id, @name, @size, @colour, @qty, @custom, @logo_id, @print_text, @unit, @line)`);

  const addressOf = (cid, id, what) => {
    const a = db.prepare("SELECT * FROM addresses WHERE id = ? AND customer_id = ?").get(+id || 0, cid);
    if (!a) throw new HttpError(422, `Please choose a ${what} address.`);
    return a;
  };
  r.post("/orders", rateLimit({ max: config.orderLimit, windowMs: 10 * 60e3 }), needCustomer(db), express.json({ limit: "64kb" }), (req, res) => {
    const b = req.body || {}, c = req.customer;
    if (b.website) throw new HttpError(400, "Could not place the order.");   /* honeypot */
    const ship = addressOf(c.id, b.addressId, "delivery"), bill = b.billingAddressId ? addressOf(c.id, b.billingAddressId, "billing") : ship;
    const plain = a => ({ name: a.name, phone: a.phone, line1: a.line1, line2: a.line2, city: a.city, state: a.state, pin: a.pin });
    const pricing = loadPricing(db);
    const o = validateOrder({ name: ship.name, phone: ship.phone, email: c.email, company: bill.company, gstin: bill.gstin,
      billing: plain(bill), shipping: plain(ship), sameAddress: bill.id === ship.id, note: b.note, items: b.items }, pricing);
    for (const it of o.items) {
      if (it.logo_id && !db.prepare("SELECT 1 FROM logos WHERE id = ?").get(it.logo_id)) throw new HttpError(422, "The uploaded logo has expired. Please upload it again in the designer.");
    }
    if (o.total < 100) throw new HttpError(422, "The order total must be at least ₹1.");
    const token = crypto.randomBytes(18).toString("base64url");
    const ref = db.transaction(() => {
      const id = insertOrder.run({ ...o, ref: "tmp-" + token, token, billing: JSON.stringify(o.billing), shipping: JSON.stringify(o.shipping),
        sample_prices: pricing.sample ? 1 : 0, customer_id: c.id, ip_hash: ipHash(req) }).lastInsertRowid;
      const ref = `SO-${yy()}-${String(id).padStart(4, "0")}`;
      db.prepare("UPDATE orders SET ref = ? WHERE id = ?").run(ref, id);
      for (const it of o.items) insertItem.run({ ...it, order_id: id });
      db.prepare("INSERT INTO order_activity (order_id, status_to, note) VALUES (?, 'pending_payment', 'Placed on the website; waiting for payment')").run(id);
      return ref;
    })();
    const saved = byRef.get(ref);
    log.info?.(`[order] ${ref} placed · ₹${o.total / 100}`);
    notifier.order?.(orderView(db, saved, { admin: true }));
    res.status(201).json({ ref, token, total: o.total });
  });

  r.get("/orders/:ref", (req, res) => res.json(orderView(db, findWithToken(req.params.ref, req.query.t))));

  /* the tax invoice as its own page: print it or save it as PDF */
  r.get("/orders/:ref/invoice", (req, res) => {
    const o = findWithToken(req.params.ref, req.query.t);
    if (!o.invoice_no) throw new HttpError(404, "The invoice is issued once the payment is confirmed.");
    const nonce = crypto.randomBytes(12).toString("base64");
    res.set({ "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src data:; base-uri 'none'; form-action 'none'`,
      "Cache-Control": "private, no-store" }).type("html").send(invoiceHtmlFor(db, o, { page: true, nonce }));
  });

  r.get("/orders/:ref/upi", async (req, res) => {
    const o = findWithToken(req.params.ref, req.query.t);
    if (!upi.enabled) throw new HttpError(404, "UPI payment is not set up.");
    if (o.status !== "pending_payment") throw new HttpError(409, o.status === "cancelled" ? "This order is cancelled." : "This order is already paid.");
    const uri = upi.uri(o);
    res.set("Cache-Control", "no-store").json({ uri, svg: await upi.qrSvg(uri), amount: o.total, vpa: upi.vpa, name: upi.name, ref: o.ref });
  });

  r.post("/orders/:ref/claim", rateLimit({ max: config.orderLimit, windowMs: 10 * 60e3 }), express.json({ limit: "4kb" }), (req, res) => {
    const o = findWithToken(req.params.ref, req.body?.token);
    const utr = str(req.body?.utr, 40).replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(utr)) throw new HttpError(422, "Please enter the UPI reference / UTR number from your payment app (letters and numbers).");
    if (o.status !== "pending_payment") throw new HttpError(409, "This order is not waiting for payment.");
    db.transaction(() => {
      db.prepare("UPDATE orders SET payment_claim = ?, claim_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(utr, o.id);
      db.prepare("INSERT INTO order_activity (order_id, note) VALUES (?, ?)").run(o.id, `Customer says paid by UPI, UTR ${utr} — check the bank account before marking paid`);
    })();
    const saved = byRef.get(o.ref);
    notifier.claim?.(orderView(db, saved, { admin: true }));
    res.json(orderView(db, saved));
  });

  return r;
}
