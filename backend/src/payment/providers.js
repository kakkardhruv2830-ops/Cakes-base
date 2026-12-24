// Payment providers behind one interface, so a real UPI / bank provider can be added later
// without touching checkout, orders or the customer pages.
//
// A provider object:
//   id, label, testMode
//   createSession({ reference, amountPaise, currency, expiresAt, description, customer, returnUrl })
//       → { providerRef, qrPayload, upiIntent, pageToken?, expiresAt? }
//         (qrPayload "" = no QR; pageToken = the customer pays on the provider's own page; expiresAt = the provider's own time limit)
//   fetchStatus(session) → { status: "PENDING"|"PAID"|"FAILED"|"EXPIRED", providerPaymentId?, amountPaise?, currency? } | null
//   verifyWebhook(rawBody: Buffer, headers) → { ok, events: [{ eventId, reference, type, amountPaise, currency, providerPaymentId, payload }] }
//   cancelSession(session) → void
//
// Which provider is active:
//   PAYMENT_PROVIDER=test   isolated test provider (development only; refused when NODE_ENV=production)
//   PAYMENT_PROVIDER=cashfree   Cashfree UPI (see cashfree.js for the .env keys)
//   anything else / unset   none: "Payment service is not configured yet". Nothing can be paid or confirmed.
//
// To add a live provider later: implement the interface above in its own file, register it in
// PROVIDERS, set PAYMENT_PROVIDER and its credentials in .env, and point the provider's webhook at
// POST /api/payments/webhook/<id>. Orders are confirmed only from verified webhook events or a
// server-side fetchStatus() call, never from anything the browser says.
import crypto from "node:crypto";
import { isProd } from "../core.js";
import { cashfreeConfigured, cashfreeProvider, cashfreeSandbox } from "./cashfree.js";

/* ---------- test provider (development only) ---------- */
/* Simulates a provider that signs its webhooks. The simulate endpoint builds an event, signs it with
   the test secret and passes it through the same verify → confirm path a live provider would use. */
const TEST_SECRET = process.env.PAYMENT_TEST_SECRET || crypto.randomBytes(32).toString("hex");
const sign = body => crypto.createHmac("sha256", TEST_SECRET).update(body).digest("hex");
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const testProvider = {
  id: "TEST", label: "Test Mode (no real money)", testMode: true,
  async createSession({ reference }) {
    /* visibly labelled, non-payable placeholder: never a real UPI address or amount request */
    return { providerRef: `test_${reference}`, qrPayload: `PAPYRON-TEST-MODE NOT-PAYABLE ${reference}`, upiIntent: "" };
  },
  async fetchStatus() { return null; },      /* the test provider only reports through its webhook */
  verifyWebhook(raw, headers) {
    const sig = String(headers["x-papyron-test-signature"] || "");
    if (!sig || !safeEq(sign(raw), sig)) return { ok: false, events: [] };
    const e = JSON.parse(raw.toString("utf8"));
    return { ok: true, events: [{ eventId: e.id, reference: e.reference, type: e.type, amountPaise: e.amount, currency: e.currency, providerPaymentId: e.paymentId, payload: e }] };
  },
  async cancelSession() {},
  /* development helper: the signed notification a provider would send */
  simulated(session, outcome) {
    const body = Buffer.from(JSON.stringify({ id: `evt_${crypto.randomBytes(9).toString("hex")}`, type: outcome === "fail" ? "FAILED" : "PAID",
      reference: session.reference, amount: session.amountPaise, currency: session.currency, paymentId: `testpay_${crypto.randomBytes(6).toString("hex")}` }));
    return { body, headers: { "x-papyron-test-signature": sign(body) } };
  },
};

const PROVIDERS = { test: testProvider, cashfree: cashfreeProvider };

/* the active provider, or null when payments are not configured */
/* `user`: the customer who wants to pay. CASHFREE_TEST_EMAILS (comma separated) names the accounts that may pay
   with the Cashfree test keys on the live shop */
const testAccount = user => {
  const e = String(user?.email || "").trim().toLowerCase();
  return !!e && String(process.env.CASHFREE_TEST_EMAILS || "").toLowerCase().split(",").some(x => x.trim() === e);
};
export function activeProvider(user) {
  const id = String(process.env.PAYMENT_PROVIDER || "").trim().toLowerCase();
  if (id === "test") {
    if (isProd) { warnOnce("PAYMENT_PROVIDER=test is ignored in production."); return null; }
    return testProvider;
  }
  if (id === "cashfree" && !cashfreeConfigured()) { warnOnce("PAYMENT_PROVIDER=cashfree but CASHFREE_APP_ID / CASHFREE_SECRET_KEY are not set: payments stay off."); return null; }
  /* sandbox payments are not real money: on the live shop they would become paid orders */
  if (id === "cashfree" && isProd && cashfreeSandbox() && !testAccount(user)) { warnOnce("CASHFREE_ENV=sandbox is ignored in production: payments stay off. Set CASHFREE_ENV=production with the live keys."); return null; }
  return PROVIDERS[id] && !PROVIDERS[id].testMode ? PROVIDERS[id] : null;
}
export const providerById = id => Object.values(PROVIDERS).find(p => p.id === id && (!p.testMode || !isProd)) || null;
export const testModeOn = () => activeProvider()?.testMode === true;

let warned = false;
function warnOnce(m) { if (!warned) { warned = true; console.warn(m); } }
