// Cashfree Payments provider: UPI payments, confirmed by a signed webhook.
//
// Two ways to pay (CASHFREE_FLOW):
//   checkout (default) → Cashfree's own payment page. POST /pg/orders gives a payment_session_id; the shop opens it
//                        with Cashfree.js, the customer pays there and comes back to the payment step. Needs no
//                        S2S permission. In production the website must be whitelisted in the Cashfree dashboard.
//   qr                 → our own page shows a dynamic UPI QR (POST /pg/orders/sessions, channel "qrcode").
//                        Needs the S2S / seamless flag, which Cashfree gives only to larger businesses.
//
//   verifyWebhook  → x-webhook-signature = base64(HMAC-SHA256(secret, x-webhook-timestamp + rawBody))
//                    (checked in constant time; anything else is rejected and logged).
//   fetchStatus    → GET /pg/orders/{id}/payments: backup for a lost webhook (the page polls it).
//
// Needed in .env:  PAYMENT_PROVIDER=cashfree  CASHFREE_APP_ID  CASHFREE_SECRET_KEY
//   optional:      CASHFREE_ENV=sandbox|production (default sandbox)  CASHFREE_API_VERSION (default 2025-01-01)
// Account setup (Cashfree dashboard): add the webhook URL  <PUBLIC_URL>/api/payments/webhook/cashfree  (payment events).
import crypto from "node:crypto";
import { PUBLIC_URL } from "../core.js";

const env = () => (String(process.env.CASHFREE_ENV || "sandbox").toLowerCase() === "production" ? "production" : "sandbox");
const base = () => process.env.CASHFREE_BASE_URL || (env() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");
const version = () => process.env.CASHFREE_API_VERSION || "2025-01-01";
const secret = () => process.env.CASHFREE_SECRET_KEY || "";
const hosted = () => String(process.env.CASHFREE_FLOW || "checkout").toLowerCase() !== "qr";
export const cashfreeSandbox = () => env() === "sandbox";
export const cashfreeConfigured = () => !!(process.env.CASHFREE_APP_ID && secret());

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const paise = v => Math.round(Number(v) * 100);

async function call(method, path, { body, extra = {} } = {}) {
  let r, j;
  try {
    r = await fetch(base() + path, { method, signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", Accept: "application/json", "x-api-version": version(), "x-client-id": process.env.CASHFREE_APP_ID, "x-client-secret": secret(), ...extra },
      body: body ? JSON.stringify(body) : undefined });
    j = await r.json().catch(() => ({}));
  } catch (e) { throw new Error(`Cashfree did not respond (${e.name === "TimeoutError" ? "timed out" : e.message})`); }
  if (!r.ok) throw new Error(`Cashfree ${method} ${path} failed: ${r.status} ${j?.message || j?.error?.message || j?.code || ""}`.trim());
  return j;
}

/* the QR image as a data URI, whichever way Cashfree spells the field */
function qrImage(resp) {
  const p = resp?.data?.payload;
  const v = typeof p === "string" ? p : p?.qrcode || p?.qr_code || p?.qrCode || resp?.data?.qrcode || "";
  if (!v) return "";
  if (/^data:image\//.test(v)) return v;
  if (/^[A-Za-z0-9+/=\s]{200,}$/.test(v)) return "data:image/png;base64," + v.replace(/\s/g, "");
  return "";
}

/* The longest QR life this Cashfree account accepts, learned from its answer (the docs say 5 minutes to 5 days,
   the sandbox allows 1 to 3 minutes). 0 = not limited so far. */
let qrMaxMs = 0;
const PAGE_TTL = 30 * 6e4;    /* time to pay on Cashfree's own page */

const lastCheck = new Map();   /* the page polls every 3 s; Cashfree is asked at most every 5 s per payment */

export const cashfreeProvider = {
  id: "CASHFREE", label: "Cashfree (UPI)", testMode: false,

  async createSession({ reference, amountPaise, currency, expiresAt, description, customer, returnUrl }) {
    const phone = String(customer?.phone || "").replace(/\D/g, "").slice(-10);
    if (phone.length !== 10) throw new Error("A 10-digit mobile number is needed for the payment.");
    const who = "c" + crypto.createHash("sha1").update(String(customer?.email || customer?.name || reference)).digest("hex").slice(0, 20);
    const notify = `${PUBLIC_URL}/api/payments/webhook/cashfree`;
    /* Cashfree wants an order to live at least ~15 minutes; the QR itself expires at our own time (below) */
    const page = hosted(), pageUntil = new Date(Date.now() + PAGE_TTL);
    const orderExpiry = page ? pageUntil : new Date(Math.max(expiresAt.getTime(), Date.now() + 20 * 6e4) + 5 * 6e4);
    const order = await call("POST", "/orders", { body: {
      order_id: reference, order_amount: Number((amountPaise / 100).toFixed(2)), order_currency: currency || "INR",
      customer_details: { customer_id: who, customer_phone: phone, ...(customer?.name ? { customer_name: String(customer.name).slice(0, 100) } : {}), ...(customer?.email ? { customer_email: customer.email } : {}) },
      order_expiry_time: orderExpiry.toISOString(), order_note: String(description || "PAPYRON order").slice(0, 100),
      order_meta: { ...(notify.startsWith("https://") ? { notify_url: notify } : {}), ...(page ? { payment_methods: "upi", ...(returnUrl ? { return_url: returnUrl } : {}) } : {}) } } });
    if (page) {
      if (!order.payment_session_id) throw new Error("Cashfree did not return a payment session.");
      return { providerRef: String(order.cf_order_id || reference), qrPayload: "", upiIntent: "", pageToken: order.payment_session_id, expiresAt: pageUntil };
    }
    const askQr = until => call("POST", "/orders/sessions", { extra: { "x-client-device": "desktop", "x-client-os": "others", "x-client-browser": "others" }, body: {
      payment_session_id: order.payment_session_id, payment_method: { upi: { channel: "qrcode" } }, transaction_expiry_time: until.toISOString() } });
    const allowed = () => (qrMaxMs ? new Date(Math.min(expiresAt.getTime(), Date.now() + qrMaxMs)) : expiresAt);
    let until = allowed(), pay;
    try { pay = await askQr(until); }
    catch (e) {
      const max = /transaction expiry time must be between .* and (\d+) minutes?/i.exec(e.message);
      if (!max) throw e;
      qrMaxMs = Number(max[1]) * 6e4 - 1e4;      /* 10 s less, so a small clock difference is not refused */
      until = allowed(); pay = await askQr(until);
    }
    const qr = qrImage(pay);
    if (!qr) throw new Error("Cashfree did not return a QR code. Check that the seamless (S2S) Order Pay API is enabled on the account.");
    return { providerRef: String(order.cf_order_id || reference), qrPayload: qr, upiIntent: "", expiresAt: until };
  },

  async fetchStatus(session) {
    const last = lastCheck.get(session.reference) || 0;
    if (Date.now() - last < 5000) return null;
    lastCheck.set(session.reference, Date.now());
    if (lastCheck.size > 500) for (const k of [...lastCheck.keys()].slice(0, 250)) lastCheck.delete(k);
    const list = await call("GET", `/orders/${encodeURIComponent(session.reference)}/payments`);
    const ok = (Array.isArray(list) ? list : []).find(x => x.payment_status === "SUCCESS");
    return ok ? { status: "PAID", providerPaymentId: String(ok.cf_payment_id), amountPaise: paise(ok.payment_amount), currency: ok.payment_currency || "INR" } : null;
  },

  verifyWebhook(raw, headers) {
    const sig = String(headers["x-webhook-signature"] || ""), ts = String(headers["x-webhook-timestamp"] || "");
    if (!secret() || !sig || !ts) return { ok: false, events: [] };
    const expect = crypto.createHmac("sha256", secret()).update(ts + raw.toString("utf8")).digest("base64");
    if (!safeEq(expect, sig)) return { ok: false, events: [] };
    let e; try { e = JSON.parse(raw.toString("utf8")); } catch { return { ok: false, events: [] }; }
    const order = e?.data?.order, pay = e?.data?.payment;
    if (!order?.order_id || !pay) return { ok: true, events: [] };           /* dashboard "test webhook" pings and other event kinds */
    const st = String(pay.payment_status || "").toUpperCase();
    /* on Cashfree's page the customer can try again after a failed attempt, so that doesn't end the payment request */
    const type = st === "SUCCESS" ? "PAID" : hosted() ? "IGNORED" : ["FAILED", "USER_DROPPED", "CANCELLED", "VOID"].includes(st) ? "FAILED" : "IGNORED";
    return { ok: true, events: [{ eventId: `${order.order_id}:${pay.cf_payment_id}:${st}`, reference: String(order.order_id), type, amountPaise: paise(pay.payment_amount ?? order.order_amount),
      currency: pay.payment_currency || order.order_currency || "INR", providerPaymentId: String(pay.cf_payment_id || ""), payload: { ...e, reason: pay.payment_message || "" } }] };
  },

  async cancelSession(session) {
    await call("PATCH", `/orders/${encodeURIComponent(session.reference)}`, { body: { order_status: "TERMINATED" } }).catch(() => {});
  },
};
