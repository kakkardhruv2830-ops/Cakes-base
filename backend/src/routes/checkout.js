// Customer checkout API (three stages) and payment-provider webhooks.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db, h, HttpError, isProd, notFound, parse } from "../core.js";
import { MAX_QTY } from "../catalog.js";
import { loadCustomer, requireCustomer } from "../auth.js";
import { cancelOpenPayments, cancelPayment, checkoutView, chooseAddress, createCheckout, handleWebhook, myCheckout, paymentStatus, placeCod, startPayment } from "../checkout.js";
import { activeProvider, providerById } from "../payment/providers.js";

export const checkout = Router();
const item = z.object({ id: z.string().max(100), size: z.string().max(40), colour: z.string().max(40), qty: z.coerce.number().int().min(1).max(MAX_QTY), custom: z.boolean().optional(), customId: z.string().max(40).optional() });
const tooMany = { error: "Too many requests. Please wait a moment." };
/* the payment page asks for the status every 3 seconds (200 times in 10 minutes), so that has its own, higher limit */
const isPoll = req => req.method === "GET" && /^\/payment\/[^/]+$/.test(req.path);
const limit = rateLimit({ windowMs: 10 * 6e4, limit: 120, standardHeaders: true, legacyHeaders: false, message: tooMany, skip: isPoll });
const pollLimit = rateLimit({ windowMs: 10 * 6e4, limit: 600, standardHeaders: true, legacyHeaders: false, message: tooMany, skip: req => !isPoll(req) });

checkout.use("/checkout", loadCustomer, requireCustomer, limit, pollLimit);

/* start: the whole cart, or one "Buy now" item (the cart is left as it is) */
checkout.post("/checkout", h(async (req, res) => {
  const b = parse(z.object({ source: z.enum(["CART", "BUY_NOW"]), items: z.array(item).min(1, "Your cart is empty.").max(100) }), req.body);
  if (b.source === "BUY_NOW" && b.items.length !== 1) throw new HttpError(400, "Buy now is for one product.");
  const cs = await createCheckout(req.user, b.source, b.items);
  res.status(201).json({ checkout: await checkoutView(req.user, cs) });
}));
checkout.get("/checkout/:id", h(async (req, res) => res.json({ checkout: await checkoutView(req.user, await myCheckout(req.user, req.params.id), { addressId: req.query.addressId, zone: req.query.zone }) })));
checkout.post("/checkout/:id/address", h(async (req, res) => {
  const b = parse(z.object({ addressId: z.number().int().positive("Please choose a delivery address."), billingAddressId: z.number().int().positive().nullable().optional(),
    gstin: z.string().trim().toUpperCase().max(15).optional() }), req.body);
  const cs = await chooseAddress(req.user, await myCheckout(req.user, req.params.id), b);
  res.json({ checkout: await checkoutView(req.user, cs) });
}));
/* back to stage 1 (closes any open payment request so it can't be paid for an old amount) */
checkout.post("/checkout/:id/back", h(async (req, res) => {
  const cs = await myCheckout(req.user, req.params.id);
  if (cs.stage === "PAYMENT") {
    await cancelOpenPayments(cs.id);
    await db.checkoutSession.update({ where: { id: cs.id }, data: { stage: "ADDRESS" } });
  }
  res.json({ checkout: await checkoutView(req.user, await myCheckout(req.user, req.params.id)) });
}));
checkout.post("/checkout/:id/payment", h(async (req, res) => {
  const cs = await myCheckout(req.user, req.params.id);
  const r = await startPayment(req.user, cs, req.get("origin") || undefined);     // the Origin was checked in server.js: come back to the same address
  res.json({ ...r, checkout: await checkoutView(req.user, await myCheckout(req.user, req.params.id)) });
}));
checkout.post("/checkout/:id/cod", h(async (req, res) => {
  const cs = await myCheckout(req.user, req.params.id);
  if (cs.stage !== "PAYMENT" && !cs.orderId) throw new HttpError(409, "Please choose the delivery address first.", { stage: cs.stage });
  const r = await placeCod(req.user, cs);
  res.status(r.repeated ? 200 : 201).json({ number: r.order.number, emailStatus: r.emailStatus });
}));
checkout.get("/checkout/payment/:ref", h(async (req, res) => { res.set("Cache-Control", "no-store"); res.json({ payment: await paymentStatus(req.user, req.params.ref) }); }));
checkout.post("/checkout/payment/:ref/cancel", h(async (req, res) => res.json(await cancelPayment(req.user, req.params.ref))));

/* ---------- provider webhooks (raw body; mounted before express.json in server.js) ---------- */
export async function paymentWebhook(req, res) {
  const prov = providerById(String(req.params.provider || "").toUpperCase());
  if (!prov) return res.status(404).json({ error: "Unknown payment provider" });
  try { res.json({ ok: true, results: await handleWebhook(prov, req.body, req.headers) }); }
  catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "Webhook failed" }); if (!e.status) console.error("webhook", e); }
}

/* ---------- development only: the isolated test provider ----------
   Exists only when PAYMENT_PROVIDER=test and NODE_ENV is not production. It produces a signed
   notification and sends it through the same webhook verification as a real provider would. */
checkout.post("/payments/test/:ref/simulate", loadCustomer, requireCustomer, h(async (req, res) => {
  const prov = activeProvider();
  if (isProd || !prov?.testMode) throw notFound("Not found");
  const outcome = parse(z.object({ outcome: z.enum(["success", "fail"]) }), req.body).outcome;
  const p = await db.paymentSession.findUnique({ where: { reference: req.params.ref }, include: { checkout: true } });
  if (!p || p.checkout.userId !== req.user.id || p.provider !== prov.id) throw notFound("Payment not found");
  const ev = prov.simulated(p, outcome);
  const results = await handleWebhook(prov, ev.body, ev.headers);
  res.json({ ok: true, results });
}));
