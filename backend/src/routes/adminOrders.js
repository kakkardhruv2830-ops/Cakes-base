// Admin: orders (list with expandable detail, status, dispatch, freight, payments, refunds),
// invoices and customers.
import { Router } from "express";
import { z } from "zod";
import { bad, db, h, logActivity, notFound, parse, rupees } from "../core.js";
import { ADMIN_ROLES, dropSessions, requireAdmin } from "../auth.js";
import { addCharge, allowedNext, changeStatus, dueOf, GROUP, isNew, newWhere, paidOf, PRIMARY, PRIMARY_TO, primaryNext, recordPayment, recordRefund, setFreight, STATUSES, designOf } from "../orders.js";
import { supportView } from "../support.js";
import { enquiryView } from "../enquiries.js";
import { artSummaries } from "./customize.js";
import { thumbs } from "../catalog.js";
import { invoiceLink, invoicePdf, issueInvoice, previewPdf } from "../invoice.js";
import { roundOffOf } from "../freight.js";
import { esc, layout, sendMail, smtpConfigured } from "../mail.js";
import { gstPaiseOf } from "../freight.js";
import { id, istKey, istRange, paged, paging, paise, sendRows } from "./adminUtil.js";

export const orders = Router();
const money = p => p / 100;
const SORTS = { date: "placedAt", total: "totalPaise", freight: "shippingPaise", number: "id", customer: "customerName" };

function orderWhere(q, { skipTab } = {}) {
  const w = { AND: [] };
  if (!skipTab && q.tab === "NEW") w.AND.push(newWhere());
  if (!skipTab && q.tab && GROUP[q.tab]) w.AND.push({ status: { in: GROUP[q.tab] } });
  if (q.status && STATUSES.includes(q.status)) w.AND.push({ status: q.status });
  /* payment filter: by how the customer pays (COD, QR), or by payment status */
  if (q.payment) w.AND.push(["COD", "UPI", "BANK_TRANSFER", "RAZORPAY"].includes(String(q.payment)) ? { paymentMethod: String(q.payment) } : { paymentStatus: String(q.payment) });
  if (q.freight === "pending") w.AND.push({ freightStatus: "PENDING" });
  if (q.q) {
    const s = String(q.q).trim(), digits = s.replace(/\D/g, "");
    w.AND.push({ OR: [{ number: { contains: s.toUpperCase() } }, { email: { contains: s.toLowerCase() } }, { customerName: { contains: s } }, { customerCompany: { contains: s } },
      { user: { name: { contains: s } } }, ...(digits.length >= 4 ? [{ customerPhone: { contains: digits.slice(-10) } }, { number: { endsWith: digits.padStart(6, "0") } }] : [])] });
  }
  if (q.range || q.from || q.to) { const r = istRange(q); w.AND.push({ placedAt: { gte: r.from, lte: r.to } }); }
  return w;
}
const row = (o, paid) => ({
  id: o.id, number: o.number, customer: o.customerName || o.user?.name || "", email: o.email, phone: o.customerPhone || o.user?.phone || "", company: o.customerCompany,
  codes: [...new Set(o.items.map(i => i.sku).filter(Boolean))],
  placedAt: o.placedAt, lines: o.items.length, pieces: o.items.reduce((s, i) => s + i.qty, 0), subtotal: money(o.subtotalPaise), discount: money(o.discountPaise),
  /* the stored subtotal holds the printing charge too: shown apart, so subtotal + logo = the stored subtotal (never counted twice) */
  logo: money(o.items.reduce((s, i) => s + (i.logoPaise || 0), 0)), productSubtotal: money(o.subtotalPaise - o.items.reduce((s, i) => s + (i.logoPaise || 0), 0)),
  freight: money(o.shippingPaise), freightPending: o.freightStatus === "PENDING", tax: money(gstPaiseOf(o)), taxAdded: money(o.taxAddedPaise), roundOff: money(roundOffOf(o)), total: money(o.totalPaise),
  paid: money(paid ?? 0), paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, status: o.status, stage: PRIMARY[o.status], isNew: isNew(o), containsSample: o.containsSample,
  invoice: o.invoice ? { id: o.invoice.id, number: o.invoice.number, issuedAt: o.invoice.issuedAt, sentAt: o.invoice.sentAt, sentTo: o.invoice.sentTo, emailStatus: o.invoice.emailStatus, sendCount: o.invoice.sendCount } : null,
});
async function paidMap(ids) {
  const ps = await db.payment.findMany({ where: { orderId: { in: ids }, status: { in: ["PAID", "REFUNDED"] } } });
  const m = {}; for (const i of ids) m[i] = { paid: 0, net: 0 };
  for (const p of ps) if (p.kind === "REFUND") m[p.orderId].net -= p.amountPaise; else if (p.status === "PAID") { m[p.orderId].paid += p.amountPaise; m[p.orderId].net += p.amountPaise; }
  return m;
}

orders.get("/orders", requireAdmin("orders:read"), h(async (req, res) => {
  const size = [10, 25, 50, 100].includes(+req.query.size) ? +req.query.size : 10, page = Math.max(1, +req.query.page || 1);
  const [field, dir] = String(req.query.sort || "date:desc").split(":");
  const where = orderWhere(req.query), base = orderWhere(req.query, { skipTab: true });
  const [total, os, fresh, ...tabs] = await Promise.all([db.order.count({ where }),
    db.order.findMany({ where, include: { user: true, items: { orderBy: { id: "asc" } }, invoice: { select: { id: true, number: true, issuedAt: true, sentAt: true, sentTo: true, emailStatus: true, sendCount: true } } },
      orderBy: [{ [SORTS[field] || "placedAt"]: dir === "asc" ? "asc" : "desc" }, ...(field === "number" ? [] : [{ id: "desc" }])], skip: (page - 1) * size, take: size }),
    db.order.count({ where: { AND: [...base.AND, newWhere()] } }), db.order.count({ where: base }), ...Object.values(GROUP).map(st => db.order.count({ where: { AND: [...base.AND, { status: { in: st } }] } }))]);
  /* totals of every order that matches the filters (all pages), from the stored amounts */
  const [sum, logoSum] = await Promise.all([db.order.aggregate({ where, _sum: { subtotalPaise: true, shippingPaise: true, totalPaise: true } }),
    db.orderItem.aggregate({ where: { order: where }, _sum: { logoPaise: true } })]);
  const sub = sum._sum.subtotalPaise || 0, logo = logoSum._sum.logoPaise || 0;
  const totals = { count: total, subtotal: money(sub - logo), freight: money(sum._sum.shippingPaise || 0), logo: money(logo), total: money(sum._sum.totalPaise || 0) };
  const pm = await paidMap(os.map(o => o.id));
  res.json({ orders: os.map(o => row(o, pm[o.id].net)), totals, total, page, size, pages: Math.max(1, Math.ceil(total / size)),
    tabs: { ALL: tabs[0], NEW: fresh, ...Object.fromEntries(Object.keys(GROUP).map((k, i) => [k, tabs[i + 1]])) } });
}));

orders.get(["/orders/export.csv", "/orders/export.xlsx"], requireAdmin("orders:read"), h(async (req, res) => {
  const os = await db.order.findMany({ where: orderWhere(req.query), include: { user: true, items: { orderBy: { id: "asc" } }, invoice: true }, orderBy: [{ placedAt: "desc" }, { id: "desc" }] });
  const pm = await paidMap(os.map(o => o.id));
  await logActivity(req, "orders.export", "order", "", `${os.length} orders`);
  const r2 = p => (p / 100).toFixed(2);
  await sendRows(req, res, `papyron-orders-${istKey(new Date())}`, [["order", "placed_at_ist", "customer", "company", "email", "phone", "status", "stage", "payment_method", "payment_status", "lines", "pieces",
    "products_inr", "discount_inr", "freight_inr", "freight_pending", "gst_inr", "total_inr", "paid_inr", "outstanding_inr", "sample_prices", "invoice", "courier", "tracking", "ship_city", "ship_state", "ship_pincode", "invoice_link", "product_codes"],
    ...os.map(o => { const a = JSON.parse(o.shippingAddress), { net: paid } = pm[o.id]; return [o.number, new Date(o.placedAt.getTime() + 330 * 6e4).toISOString().replace("T", " ").slice(0, 16), o.customerName || o.user.name, o.customerCompany, o.email, o.customerPhone,
      o.status, PRIMARY[o.status], o.paymentMethod, o.paymentStatus, o.items.length, o.items.reduce((s, i) => s + i.qty, 0), r2(o.subtotalPaise), r2(o.discountPaise), r2(o.shippingPaise), o.freightStatus === "PENDING" ? 1 : 0,
      r2(gstPaiseOf(o)), r2(o.totalPaise), r2(paid), r2(dueOf(o.totalPaise, pm[o.id])), o.containsSample ? 1 : 0, o.invoice?.number || "", o.trackingCarrier, o.trackingNumber, a.city, a.state, a.pincode, invoiceLink(o.invoice), o.items.map(i => `${i.sku || i.productName} x ${i.qty}`).join("; ")]; })]);
}));

orders.get("/orders/:id", requireAdmin("orders:read"), h(async (req, res) => {
  const o = await db.order.findUnique({ where: { id: id(req) }, include: { user: true, items: { orderBy: { id: "asc" } }, history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, notes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] }, supportRequests: { orderBy: { id: "desc" } }, payments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, invoice: true, adjustments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } });
  if (!o) throw notFound("Order not found");
  const admins = Object.fromEntries((await db.user.findMany({ where: { role: { in: ADMIN_ROLES } } })).map(u => [u.id, u.name || u.email]));
  const img = await thumbs(o.items), { paid, refunded, net } = await paidOf(db, o.id);
  /* product facts for the item rows (shape, material, thickness as the catalogue lists them) and the artwork of printed lines */
  const prods = Object.fromEntries((await db.product.findMany({ where: { slug: { in: [...new Set(o.items.map(i => i.slug))] } }, select: { slug: true, shape: true, material: true, specs: true } })).map(p => [p.slug, p]));
  const facts = slug => { const p = prods[slug]; if (!p) return {}; let sp = []; try { sp = JSON.parse(p.specs || "[]"); } catch { /* none */ }
    const th = Array.isArray(sp) ? sp.find(x => Array.isArray(x) && /thick/i.test(String(x[0]))) : null;
    return { shape: p.shape || "", material: p.material || "", thickness: th ? String(th[1]) : "" }; };
  const arts = await artSummaries(o.items.map(i => i.customId).filter(Boolean));
  const { invoice, ...rest } = o;
  res.json({ order: { ...row(rest, net), invoice: invoice ? row({ ...rest, invoice, items: [] }).invoice : null, customerId: o.userId, paidGross: money(paid), refunded: money(refunded), outstanding: money(dueOf(o.totalPaise, { paid, net })),
    shippingAddress: JSON.parse(o.shippingAddress), billingAddress: JSON.parse(o.billingAddress), gstin: o.customerGstin, note: o.customerNote, freightNote: o.freightNote, deliveryEstimate: o.deliveryEstimate || "",
    tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl, dispatchedAt: o.dispatchedAt, expectedDeliveryAt: o.expectedDeliveryAt },
    deliveredAt: o.deliveredAt, cancelledAt: o.cancelledAt, next: allowedNext(o.status), nextStages: primaryNext(o.status),
    freightLocked: !!invoice || (net > 0 && o.freightStatus !== "PENDING"), canIssueInvoice: o.status !== "CANCELLED" && o.freightStatus !== "PENDING",
    items: o.items.map(i => ({ id: i.id, name: i.productName, slug: i.slug, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, ...designOf(i), ...facts(i.slug), art: i.customId ? arts[i.customId] || null : null, logo: money(i.logoPaise || 0), qty: i.qty, unit: money(i.unitPricePaise), total: money(i.lineTotalPaise), freight: money(i.freightPaise), sample: i.priceIsSample, hsn: i.hsnCode, gst: i.gstRatePct, image: img(i) })),
    timeline: o.history.map(x => ({ status: x.status, stage: PRIMARY[x.status], note: x.note, at: x.createdAt, by: x.adminId ? admins[x.adminId] : x.note === "Order placed" ? "Customer" : null })),
    notes: o.notes.map(n => ({ id: n.id, body: n.body, at: n.createdAt, by: admins[n.adminId] })),
    support: o.supportRequests.map(supportView),
    adjustments: o.adjustments.map(a => ({ type: a.type, amount: money(a.amountPaise), before: money(a.beforePaise), after: money(a.afterPaise), note: a.note, at: a.createdAt, by: admins[a.adminId] })),
    payments: o.payments.map(p => ({ id: p.id, kind: p.kind, method: p.method, provider: p.provider, reference: p.reference || p.providerPaymentId, amount: money(p.amountPaise), status: p.status, note: p.note, at: p.paidAt || p.createdAt, by: admins[p.adminId] })) } });
}));

const dateish = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.").optional().or(z.literal("")).transform(v => v ? new Date(v + "T12:00:00+05:30") : undefined);
const dispatchSchema = z.object({ carrier: z.string().trim().min(2, "Enter the courier company.").max(60), number: z.string().trim().max(80).default(""),
  url: z.string().trim().max(300).refine(v => !v || /^https?:\/\//.test(v), "Tracking link must start with https://").default(""), dispatchedAt: dateish, expectedDeliveryAt: dateish });
const mailNote = s => s === "SENDING" ? "the customer email is being sent" : s === "SENT" ? "customer emailed" : s === "NOT_CONFIGURED" ? "no email sent (SMTP not set up)" : s === "FAILED" ? "the customer email failed" : s === "OFF" ? "no email sent (this email is switched off in Settings)" : "";

orders.post("/orders/:id/support/:rid/resolve", requireAdmin("orders:write"), h(async (req, res) => {
  const r = await db.supportRequest.findFirst({ where: { id: Number(req.params.rid), orderId: id(req) } }); if (!r) throw notFound("Request not found");
  await db.supportRequest.update({ where: { id: r.id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
  await logActivity(req, "order.support_resolved", "order", r.orderId, { request: r.id });
  res.json({ ok: true });
}));

orders.post("/orders/:id/stage", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ stage: z.enum(Object.keys(PRIMARY_TO)), note: z.string().trim().max(500).optional(), dispatch: dispatchSchema.optional() }), req.body);
  const o = await db.order.findUnique({ where: { id: id(req) } }); if (!o) throw notFound("Order not found");
  const target = PRIMARY_TO[b.stage];
  const r = await changeStatus(o.id, target, b.note, req.user.id, b.dispatch);
  await logActivity(req, "order.status", "order", o.id, { from: o.status, to: target, dispatch: b.dispatch ? { carrier: b.dispatch.carrier, number: b.dispatch.number } : undefined });
  res.json({ ok: true, status: r.status, stage: PRIMARY[r.status], emailStatus: r.emailStatus, message: `Order ${o.number} is now ${b.stage.replace("_", " ").toLowerCase()}${r.emailStatus ? ` — ${mailNote(r.emailStatus)}` : ""}.` });
}));
orders.post("/orders/:id/status", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ status: z.enum(STATUSES), note: z.string().trim().max(500).optional(), dispatch: dispatchSchema.optional() }), req.body);
  const r = await changeStatus(id(req), b.status, b.note, req.user.id, b.dispatch);
  await logActivity(req, "order.status", "order", id(req), { to: b.status }); res.json({ ok: true, status: r.status, emailStatus: r.emailStatus });
}));
orders.put("/orders/:id/tracking", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(dispatchSchema, req.body);
  const o = await db.order.findUnique({ where: { id: id(req) } }); if (!o) throw notFound("Order not found");
  await db.order.update({ where: { id: o.id }, data: { trackingCarrier: b.carrier, trackingNumber: b.number, trackingUrl: b.url, ...(b.dispatchedAt ? { dispatchedAt: b.dispatchedAt } : {}), expectedDeliveryAt: b.expectedDeliveryAt ?? null } });
  await logActivity(req, "order.tracking", "order", o.id, b); res.json({ ok: true });
}));
const amount = z.coerce.number({ message: "Enter an amount." }).min(0).max(1e8);
orders.put("/orders/:id/freight", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ amount, note: z.string().trim().max(300).optional() }), req.body);
  const r = await setFreight(id(req), paise(b.amount), b.note, req.user.id);
  await logActivity(req, "order.freight", "order", r.order.id, { freight: b.amount, note: b.note });
  res.json({ ok: true, total: money(r.order.totalPaise), emailStatus: r.emailStatus, message: `Freight set to ${rupees(r.order.shippingPaise)}. New total ${rupees(r.order.totalPaise)}${r.invoice ? `, invoice ${r.invoice.number} issued` : ""} — ${mailNote(r.emailStatus)}.` });
}));
orders.post("/orders/:id/charges", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ amount, note: z.string().trim().max(300) }), req.body);
  const r = await addCharge(id(req), { amountPaise: paise(b.amount), note: b.note }, req.user.id);
  await logActivity(req, "order.charge", "order", r.order.id, b); res.json({ ok: true, emailStatus: r.emailStatus });
}));
orders.post("/orders/:id/payments", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ amount, method: z.enum(["COD", "BANK_TRANSFER", "UPI", "CASH", "CHEQUE", "RAZORPAY"]).optional(), reference: z.string().trim().max(80).optional(), note: z.string().trim().max(300).optional(), paidAt: dateish }), req.body);
  const o = await recordPayment(id(req), { amountPaise: paise(b.amount), method: b.method, reference: b.reference, note: b.note, paidAt: b.paidAt }, req.user.id);
  await logActivity(req, "order.payment", "order", o.id, { amount: b.amount, method: b.method, reference: b.reference }); res.json({ ok: true, paymentStatus: o.paymentStatus });
}));
orders.post("/orders/:id/refunds", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ amount, reference: z.string().trim().max(80).optional(), note: z.string().trim().min(3, "Please give the reason for the refund.").max(300) }), req.body);
  const o = await recordRefund(id(req), { amountPaise: paise(b.amount), reference: b.reference, note: b.note }, req.user.id);
  await logActivity(req, "order.refund", "order", o.id, b); res.json({ ok: true, paymentStatus: o.paymentStatus, emailStatus: o.emailStatus, message: `Refund of ${rupees(paise(b.amount))} recorded — ${mailNote(o.emailStatus)}.` });
}));
orders.post("/orders/:id/notes", requireAdmin("orders:write"), h(async (req, res) => {
  const b = parse(z.object({ body: z.string().trim().min(1, "Write a note first.").max(2000) }), req.body);
  if (!(await db.order.findUnique({ where: { id: id(req) } }))) throw notFound("Order not found");
  const n = await db.orderNote.create({ data: { orderId: id(req), adminId: req.user.id, body: b.body } });
  await logActivity(req, "order.note", "order", id(req)); res.status(201).json({ note: n });
}));

// ---------- invoices ----------
orders.get("/orders/:id/invoice/preview", requireAdmin("invoices:read"), h(async (req, res) => {
  if (!(await db.order.findUnique({ where: { id: id(req) } }))) throw notFound("Order not found");
  res.type("application/pdf").set("Content-Disposition", `inline; filename="invoice-preview.pdf"`).send(await previewPdf(id(req)));
}));
orders.post("/orders/:id/invoice", requireAdmin("invoices:write"), h(async (req, res) => {
  const o = await db.order.findUnique({ where: { id: id(req) }, include: { invoice: true } }); if (!o) throw notFound("Order not found");
  if (o.invoice) return res.json({ invoice: { id: o.invoice.id, number: o.invoice.number }, existed: true });
  if (o.status === "CANCELLED") throw bad("Cancelled orders don't get an invoice.");
  if (o.freightStatus === "PENDING") throw bad("Set the freight charge before issuing the invoice.");
  const inv = await issueInvoice(o.id); await logActivity(req, "invoice.issue", "invoice", inv.id, inv.number);
  res.status(201).json({ invoice: { id: inv.id, number: inv.number } });
}));
orders.get("/invoices", requireAdmin("invoices:read"), h(async (req, res) => {
  const w = {}; if (req.query.range || req.query.from || req.query.to) { const r = istRange(req.query); w.issuedAt = { gte: r.from, lte: r.to }; }
  const q = String(req.query.q || "").trim(), p = paging(req.query);
  if (q) w.OR = [{ number: { contains: q } }, { order: { OR: [{ number: { contains: q } }, { email: { contains: q.toLowerCase() } }] } }];
  const [total, inv] = await Promise.all([db.invoice.count({ where: w }), db.invoice.findMany({ where: w, omit: { snapshot: true }, include: { order: { select: { number: true, email: true, totalPaise: true } } }, orderBy: { id: "desc" }, skip: p.skip, take: p.take })]);
  res.json({ ...paged(p, total), invoices: inv.map(i => ({ id: i.id, number: i.number, orderId: i.orderId, order: i.order.number, email: i.order.email, total: money(i.order.totalPaise), issuedAt: i.issuedAt, sentAt: i.sentAt, sentTo: i.sentTo, emailStatus: i.emailStatus, sendCount: i.sendCount })) });
}));
orders.get("/invoices/:id/pdf", requireAdmin("invoices:read"), h(async (req, res) => {
  const inv = await db.invoice.findUnique({ where: { id: id(req) } }); if (!inv) throw notFound("Invoice not found");
  res.type("application/pdf").set("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="${inv.number.replace(/\//g, "-")}.pdf"`).send(await invoicePdf(inv));
}));
orders.post("/invoices/:id/send", requireAdmin("invoices:write"), h(async (req, res) => {
  const b = parse(z.object({ to: z.string().trim().toLowerCase().email("Please enter a valid email address.") }), req.body);
  const inv = await db.invoice.findUnique({ where: { id: id(req) }, include: { order: true } }); if (!inv) throw notFound("Invoice not found");
  if (!smtpConfigured()) throw bad("Email isn't set up yet. Add your SMTP details in Settings → Email / SMTP, then try again.", { notConfigured: true });
  const pdf = await invoicePdf(inv);
  const r = await sendMail({ to: b.to, kind: "invoice", orderId: inv.orderId, invoiceId: inv.id, subject: `Invoice ${inv.number} for order ${inv.order.number} — PAPYRON`,
    html: layout(`Invoice ${inv.number}`, `<p>Please find attached the invoice for your order <b>${esc(inv.order.number)}</b> (total ${rupees(inv.order.totalPaise)}).</p>`), text: `Invoice ${inv.number} for order ${inv.order.number} is attached.`,
    attachments: [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf }] });
  await db.invoice.update({ where: { id: inv.id }, data: { emailStatus: r.status, sendCount: { increment: 1 }, lastError: r.error || "", ...(r.status === "SENT" ? { sentAt: new Date(), sentTo: b.to } : {}) } });
  await logActivity(req, inv.sentAt ? "invoice.resend" : "invoice.send", "invoice", inv.id, { to: b.to, status: r.status });
  if (r.status !== "SENT") return res.status(502).json({ error: `The invoice was not sent: ${r.error || "the mail server did not accept it"}.`, status: r.status });
  res.json({ status: r.status, sentAt: new Date(), to: b.to });
}));

// ---------- bulk enquiries ----------
orders.get("/enquiries", requireAdmin("orders:read"), h(async (req, res) => {
  const status = req.query.status === "DONE" ? "DONE" : "OPEN";
  /* problems customers report about an order are listed here too (they are also on the order's own page) */
  const sup = { OPEN: { status: "OPEN" }, DONE: { status: { not: "OPEN" } } };
  const [list, problems, ...n] = await Promise.all([db.enquiry.findMany({ where: { status }, orderBy: { id: "desc" }, take: 300 }),
    db.supportRequest.findMany({ where: sup[status], orderBy: { id: "desc" }, take: 300, include: { order: { select: { id: true, number: true, customerName: true, email: true } } } }),
    db.enquiry.count({ where: { status: "OPEN" } }), db.supportRequest.count({ where: sup.OPEN }), db.enquiry.count({ where: { status: "DONE" } }), db.supportRequest.count({ where: sup.DONE })]);
  res.json({ status, enquiries: list.map(enquiryView), problems: problems.map(r => ({ ...supportView(r), orderId: r.order.id, order: r.order.number, customer: r.order.customerName || r.order.email })), open: n[0] + n[1], done: n[2] + n[3] });
}));
orders.post("/enquiries/:id", requireAdmin("orders:write"), h(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["OPEN", "DONE"]) }), req.body);
  const r = await db.enquiry.findUnique({ where: { id: id(req) } }); if (!r) throw notFound("Enquiry not found");
  await db.enquiry.update({ where: { id: r.id }, data: { status, resolvedAt: status === "DONE" ? new Date() : null } });
  await logActivity(req, "enquiry.update", "enquiry", r.id, { status }); res.json({ ok: true });
}));

// ---------- customers ----------
orders.get("/customers", requireAdmin("customers:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = { role: "CUSTOMER", ...(q ? { OR: [{ email: { contains: q.toLowerCase() } }, { name: { contains: q } }, { phone: { contains: q } }] } : {}) }, p = paging(req.query);
  /* a link to one customer opens on the page that customer is on */
  const one = !req.query.page && +req.query.open ? await db.user.findFirst({ where: { AND: [where, { id: +req.query.open }] }, select: { id: true, createdAt: true } }) : null;
  if (one) { p.page = Math.floor(await db.user.count({ where: { AND: [where, { OR: [{ createdAt: { gt: one.createdAt } }, { createdAt: one.createdAt, id: { gt: one.id } }] }] } }) / p.size) + 1; p.skip = (p.page - 1) * p.size; }
  const total = await db.user.count({ where });
  const us = await db.user.findMany({ where, omit: { passwordHash: true },
    include: { orders: { select: { id: true, number: true, placedAt: true, totalPaise: true, status: true, freightStatus: true, customerName: true, customerPhone: true, customerCompany: true, invoice: { select: { id: true, number: true } } }, orderBy: [{ placedAt: "desc" }, { id: "desc" }] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: p.skip, take: p.take });
  res.json({ ...paged(p, total), customers: us.map(u => ({ id: u.id, name: u.name || u.orders[0]?.customerName || "", email: u.email, phone: u.phone || u.orders[0]?.customerPhone || "", company: u.company || u.orders[0]?.customerCompany || "",
    verified: !!u.emailVerifiedAt, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, orders: u.orders.length, lastOrderAt: u.orders[0]?.placedAt || null,
    invoiceOrders: u.orders.map(o => ({ id: o.id, number: o.number, placedAt: o.placedAt, stage: PRIMARY[o.status], freightPending: o.freightStatus === "PENDING", invoice: o.invoice })),
    spent: u.orders.filter(o => o.status !== "CANCELLED").reduce((s, o) => s + o.totalPaise, 0) / 100 })) });
}));
orders.get("/customers/:id", requireAdmin("customers:read"), h(async (req, res) => {
  const u = await db.user.findFirst({ where: { id: id(req), role: "CUSTOMER" }, include: { addresses: { orderBy: [{ isDefault: "desc" }, { id: "asc" }] }, orders: { orderBy: [{ placedAt: "desc" }, { id: "desc" }], include: { invoice: true, items: { orderBy: { id: "asc" } } } } } });
  if (!u) throw notFound("Customer not found");
  const pm = await paidMap(u.orders.map(o => o.id)), img = await thumbs(u.orders.flatMap(o => o.items));
  res.json({ customer: { id: u.id, name: u.name, email: u.email, phone: u.phone, verified: !!u.emailVerifiedAt, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    addresses: u.addresses, orders: u.orders.map(o => ({ ...row({ ...o, user: u }, pm[o.id].net), tracking: { carrier: o.trackingCarrier, number: o.trackingNumber, url: o.trackingUrl },
      items: o.items.map(i => ({ id: i.id, name: i.productName, sku: i.sku, size: i.sizeLabel, colour: i.colourName, qty: i.qty, unit: money(i.unitPricePaise), total: money(i.lineTotalPaise), sample: i.priceIsSample, image: img(i) })) })) } });
}));
orders.post("/customers/:id", requireAdmin("customers:write"), h(async (req, res) => {
  const b = parse(z.object({ disabled: z.boolean().optional(), verified: z.boolean().optional() }), req.body);
  const u = await db.user.findFirst({ where: { id: id(req), role: "CUSTOMER" } }); if (!u) throw notFound("Customer not found");
  await db.user.update({ where: { id: u.id }, data: { ...(b.disabled != null ? { disabled: b.disabled } : {}), ...(b.verified != null ? { emailVerifiedAt: b.verified ? u.emailVerifiedAt || new Date() : null } : {}) } });
  if (b.disabled) await dropSessions(u.id);
  await logActivity(req, "customer.update", "user", u.id, b); res.json({ ok: true });
}));
