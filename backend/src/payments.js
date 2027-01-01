// Razorpay (UPI, cards, net banking). Only active when RAZORPAY_KEY_ID/SECRET are set.
// A payment is marked PAID only after its signature is verified with the merchant secret
// (checkout callback) or a signed webhook arrives — never on the browser's word alone.
// NOTE: written against Razorpay's documented Orders API; it could not be tested end to end
// without merchant keys (see README).
import crypto from "node:crypto";
import { Router } from "express";
import { bad, db, h, HttpError, notFound, transact } from "./core.js";
import { requireCustomer, loadCustomer } from "./auth.js";
import { mailOrderPlaced } from "./orders.js";

export const razorpayConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
const auth = () => "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const payments = Router();

payments.post("/razorpay/order", loadCustomer, requireCustomer, h(async (req, res) => {
  if (!razorpayConfigured()) throw bad("Online payment isn't set up yet.");
  const o = await db.order.findFirst({ where: { number: String(req.body?.number || ""), userId: req.user.id } });
  if (!o) throw notFound("Order not found");
  if (o.paymentMethod !== "RAZORPAY" || o.paymentStatus === "PAID" || o.status === "CANCELLED") throw bad("This order can't be paid online.");
  if (o.freightStatus === "PENDING") throw bad("We are still confirming the freight for this order. You can pay once it is confirmed.");
  let p = await db.payment.findFirst({ where: { orderId: o.id, provider: "razorpay", status: "CREATED" } });
  if (!p) {
    const r = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", signal: AbortSignal.timeout(12000), headers: { Authorization: auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount: o.totalPaise, currency: "INR", receipt: o.number }) });
    const j = await r.json();
    if (!r.ok) throw new HttpError(502, "The payment service didn't respond. Please try again.", { detail: j?.error?.description });
    p = await db.payment.create({ data: { orderId: o.id, method: "RAZORPAY", provider: "razorpay", providerOrderId: j.id, amountPaise: o.totalPaise, status: "CREATED", raw: JSON.stringify(j) } });
  }
  res.json({ key: process.env.RAZORPAY_KEY_ID, razorpayOrderId: p.providerOrderId, amount: p.amountPaise, currency: "INR", name: "PAPYRON", description: `Order ${o.number}`, email: req.user.email });
}));

async function markPaid(providerOrderId, paymentId, raw) {
  const p = await db.payment.findFirst({ where: { providerOrderId }, include: { order: true } });
  if (!p) return null;
  if (p.status === "PAID") return p.order;
  await transact(() => [
    db.payment.update({ where: { id: p.id }, data: { status: "PAID", kind: "PAYMENT", paidAt: new Date(), providerPaymentId: paymentId, raw: JSON.stringify(raw) } }),
    db.order.update({ where: { id: p.orderId }, data: { paymentStatus: "PAID" } }),
    db.orderStatusHistory.create({ data: { orderId: p.orderId, status: p.order.status, note: `Payment received online (${paymentId})` } }),
  ]);
  await mailOrderPlaced(p.order);
  return p.order;
}

payments.post("/razorpay/verify", loadCustomer, requireCustomer, h(async (req, res) => {
  if (!razorpayConfigured()) throw bad("Online payment isn't set up yet.");
  const { razorpay_order_id: oid = "", razorpay_payment_id: pid = "", razorpay_signature: sig = "" } = req.body || {};
  const expect = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET).update(`${oid}|${pid}`).digest("hex");
  if (!safeEq(expect, String(sig))) {
    await db.payment.updateMany({ where: { providerOrderId: String(oid), status: "CREATED" }, data: { status: "FAILED" } });
    throw bad("We couldn't confirm this payment. If money was taken, it will be matched automatically or refunded — please contact us.");
  }
  const o = await markPaid(oid, pid, req.body);
  if (!o || o.userId !== req.user.id) throw notFound("Order not found");
  res.json({ ok: true, number: o.number });
}));

/* raw body needed for the signature; mounted before express.json in server.js */
export async function razorpayWebhook(req, res) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: "Webhook not configured" });
  const sig = req.get("x-razorpay-signature") || "";
  const expect = crypto.createHmac("sha256", secret).update(req.body).digest("hex");
  if (!safeEq(expect, sig)) return res.status(400).json({ error: "Bad signature" });
  const ev = JSON.parse(req.body.toString("utf8"));
  const pay = ev?.payload?.payment?.entity;
  if (ev.event === "payment.captured" && pay) await markPaid(pay.order_id, pay.id, ev);
  if (ev.event === "payment.failed" && pay) {
    const p = await db.payment.findFirst({ where: { providerOrderId: pay.order_id } });
    if (p && p.status !== "PAID") await transact(() => [db.payment.update({ where: { id: p.id }, data: { status: "FAILED" } }), db.order.update({ where: { id: p.orderId }, data: { paymentStatus: "FAILED" } })]);
  }
  res.json({ ok: true });
}
