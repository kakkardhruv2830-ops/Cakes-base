// Admin API (/api/admin). Every route checks the signed-in admin's permissions on the server
// (RBAC in auth.js) and every change is written to the admin activity log.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import { z } from "zod";
import { bad, db, getSetting, h, HttpError, logActivity, notFound, parse, PUBLIC_URL, setSetting } from "../core.js";
import { ADMIN_ROLES, ALL_PERMS, can, checkPassword, COOKIE, dropForgot, dropSessions, endSession, FORGOT_MINUTES, hashPassword, loadAdmin, newForgot, okPassword, PASSWORD_RULE, PERMS, permsOf, publicUser, requireAdmin, ROLE_LABEL, startSession, tempPassword, verifyLogin } from "../auth.js";
import { esc, currentLogo, inlineLogo, layout, logSubject, connectionToTest, mailSource, reloadMail, sendMail, infoReady, smtpConfigured } from "../mail.js";
import { razorpayConfigured } from "../payments.js";
import { activeProvider } from "../payment/providers.js";
import { shopLogs } from "../logs.js";
import { healthActions, searchStatus, websiteHealth } from "../health.js";
import { DEFAULT_THEME, DEFAULTS, get, open, seal, themeProblems } from "../settings.js";
import { orderMail, sampleOrder, TEMPLATES } from "../orderMails.js";
import { backupNow, listBackups } from "../backup.js";
import { dashboard } from "./adminDashboard.js";
import { orders } from "./adminOrders.js";
import { catalog } from "./adminCatalog.js";
import { forgetImage, keepImage } from "../settingImages.js";
import { id, isOpaque, memUpload, paged, paging, paise, removeUpload, saveImage, UPLOAD_DIR } from "./adminUtil.js";

export { UPLOAD_DIR };
export const admin = Router();
admin.use(loadAdmin);

const loginLimit = rateLimit({ windowMs: 15 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many sign-in attempts. Please wait 15 minutes." } });
const forgotLimit = rateLimit({ windowMs: 15 * 6e4, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests for a new password. Please wait 15 minutes." } });
const testLimit = rateLimit({ windowMs: 10 * 6e4, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many email tests. Please wait a few minutes." } });
const me = u => ({ user: publicUser(u), perms: permsOf(u) });

// ---------- auth ----------
admin.post("/auth/login", loginLimit, h(async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email("Please enter a valid email address."), password: z.string().min(1, "Please enter your password.") }), req.body);
  let user;
  try { user = await verifyLogin(b.email, b.password); } catch (e) { await logActivity(req, "admin.login_failed", "user", "", b.email); throw e; }
  if (!ADMIN_ROLES.includes(user.role)) { await logActivity(req, "admin.login_denied", "user", user.id); throw new HttpError(401, "That email and password don't match."); }
  await startSession(req, res, user, "admin");
  req.user = user; await logActivity(req, "admin.login", "user", user.id);
  res.json(me(user));
}));
admin.post("/auth/logout", h(async (req, res) => { if (req.user) await logActivity(req, "admin.logout", "user", req.user.id); await endSession(req, res, "admin"); res.json({ ok: true }); }));
admin.get("/auth/me", h(async (req, res) => res.json(req.user ? me(req.user) : { user: null, perms: [] })));
admin.post("/auth/password", loginLimit, h(async (req, res) => {
  if (!req.user) throw new HttpError(401, "Please sign in.");
  const b = parse(z.object({ current: z.string().min(1, "Please enter your current password."), password: z.string().refine(okPassword, PASSWORD_RULE) }), req.body);
  if (!(await checkPassword(b.current, req.user.passwordHash))) throw bad("Your current password is not right.", { field: "current" });
  if (b.current === b.password) throw bad("Choose a new password that's different from the current one.");
  const u = await db.user.update({ where: { id: req.user.id }, data: { passwordHash: await hashPassword(b.password), mustChangePassword: false } });
  await dropSessions(u.id, req.cookies[COOKIE.admin]); await dropForgot(u.id);
  await logActivity(req, "admin.password_changed", "user", u.id);
  res.json(me(u));
}));
/* Forgot password: emails a temporary password (see auth.js). The answer is the same for every email address. */
admin.post("/auth/forgot", forgotLimit, h(async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email("Please enter a valid email address.") }), req.body);
  if (!smtpConfigured()) throw new HttpError(503, "The shop can't send email yet, so no temporary password was sent. Please ask another owner to reset your access.");
  const u = await db.user.findFirst({ where: { email: b.email, role: { in: ADMIN_ROLES }, disabled: false } });
  res.json({ ok: true, minutes: FORGOT_MINUTES });
  if (!u) return;
  try {
    const temp = await newForgot(u.id);
    const r = temp ? await mailForgot(u, temp, req.ip) : { status: "TOO_MANY" };
    await logActivity(req, "admin.password_forgot", "user", u.id, { email: u.email, emailed: r.status });
  } catch (e) { console.error("forgot password failed", e.message); }
}));
admin.patch("/auth/profile", requireAdmin(), h(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1, "Please enter your name.").max(80), phone: z.string().trim().max(20).optional() }), req.body);
  const u = await db.user.update({ where: { id: req.user.id }, data: { name: b.name, ...(b.phone != null ? { phone: b.phone } : {}) } });
  await logActivity(req, "admin.profile", "user", u.id); res.json(me(u));
}));

admin.use(dashboard);
admin.use(orders);
admin.use(catalog);

// ---------- global search ----------
admin.get("/search", requireAdmin(), h(async (req, res) => {
  const q = String(req.query.q || "").trim(); if (q.length < 2) return res.json({ results: [] });
  const has = p => req.perms.includes("*") || req.perms.includes(p), out = [];
  if (has("orders:read")) for (const o of await db.order.findMany({ where: { OR: [{ number: { contains: q.toUpperCase() } }, { email: { contains: q.toLowerCase() } }, { customerName: { contains: q } }, { customerPhone: { contains: q } }] }, take: 6, orderBy: [{ placedAt: "desc" }, { id: "desc" }] }))
    out.push({ kind: "Order", title: o.number, sub: `${o.customerName || o.email} · ₹${(o.totalPaise / 100).toLocaleString("en-IN")}`, link: `/orders?q=${encodeURIComponent(o.number)}&open=${o.id}` });
  if (has("products:read")) for (const p of await db.product.findMany({ where: { status: { not: "ARCHIVED" }, OR: [{ name: { contains: q } }, { sku: { contains: q.toUpperCase() } }, { variants: { some: { sku: { contains: q.toUpperCase() } } } }] }, take: 6 }))
    out.push({ kind: "Product", title: p.name, sub: p.status.toLowerCase(), link: `/inventory/products/${p.id}` });
  if (has("customers:read")) for (const u of await db.user.findMany({ where: { role: "CUSTOMER", OR: [{ email: { contains: q.toLowerCase() } }, { name: { contains: q } }, { phone: { contains: q } }] }, take: 5 }))
    out.push({ kind: "Customer", title: u.name || u.email, sub: u.email, link: `/customers?open=${u.id}` });
  res.json({ results: out });
}));

// ---------- settings ----------
const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #184735.").transform(s => s.toLowerCase());
const days = min => z.coerce.number({ error: "Enter the delivery days as a whole number." }).int("Enter the delivery days as a whole number.").min(min, "Delivery time: at least 1 day.").max(60, "Delivery time: at most 60 days.");
const url = z.string().trim().max(200).refine(v => !v || /^https:\/\/[^\s<>"]+$/.test(v), "Links must start with https://").default("");
const phone = z.string().trim().max(40).refine(v => !v || /^[+0-9 ()-]{6,40}$/.test(v), "Please enter a valid phone number.").default("");
const emailOpt = z.string().trim().toLowerCase().max(120).refine(v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), "Please enter a valid email address.").default("");
const GSTIN = v => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v);
/* the code from Search Console or Bing: alone, or inside the whole tag they show */
const code = z.string().trim().max(400).transform(v => v.match(/content=["']([^"']*)["']/)?.[1] ?? v).refine(v => /^[\w-]{0,120}$/.test(v), "Paste only the verification code or the whole tag.").default("");
/* the measurement ID of Google Analytics: alone, or inside the whole code Google shows */
const gaId = z.string().trim().max(2000).transform(v => v.match(/\bG-[A-Z0-9]{6,14}\b/)?.[0] ?? v).refine(v => !v || /^G-[A-Z0-9]{6,14}$/.test(v), "The measurement ID looks like G-XXXXXXXXXX.").default("");
const SCHEMAS = {
  business: z.object({ legalName: z.string().trim().min(2, "Please enter the business name.").max(120), brand: z.string().trim().max(120).default(""), address: z.string().trim().max(400).default(""),
    phone, email: emailOpt, whatsapp: phone, supportEmail: emailOpt, supportPhone: phone, supportHours: z.string().trim().max(120).default(""),
    gstin: z.string().trim().toUpperCase().refine(GSTIN, "That GSTIN doesn't look right.").default(""), state: z.string().trim().max(60).default(""), stateCode: z.string().trim().max(4).default(""),
    social: z.object({ instagram: url, facebook: url, youtube: url, linkedin: url, x: url }).default({}) }),
  theme: z.object({ primary: hex, primaryDark: hex, secondary: hex, accent: hex, background: hex, surface: hex, text: hex, buttonText: hex,
    headingFont: z.enum(["serif", "sans"]), buttonStyle: z.enum(["rounded", "soft", "square"]) }),
  shipping: z.object({ mode: z.enum(["ZONE", "FIXED", "FREE", "FREE_ABOVE", "MANUAL"]), fixed: z.coerce.number().min(0).max(1e6).default(0), freeAbove: z.coerce.number().min(0).max(1e8).default(0),
    manualAbove: z.coerce.number().min(0).max(1e8).default(0), locations: z.array(z.string().trim().min(2).max(60)).max(40).default([]), ncrCities: z.array(z.string().trim().min(2).max(60)).max(60).optional(),
    couriers: z.array(z.object({ name: z.string().trim().min(1).max(60), trackingUrl: url })).max(20).default([]), days: z.object({ NCR: days(1), NORTH: days(1), REST: days(1), LOGO: days(0) }).optional(), note: z.string().trim().max(500).default("") }),
  seo: z.object({ homeTitle: z.string().trim().max(70, "Home page title: up to 70 characters.").default(""), homeDescription: z.string().trim().max(170, "Home page description: up to 170 characters.").default(""), google: code, bing: code, ga: gaId, feed: z.boolean().default(false), indexNow: z.boolean().default(true) }),
  invoice: z.object({ legalName: z.string().trim().max(120).default(""), address: z.string().trim().max(400).default(""), gstin: z.string().trim().toUpperCase().refine(GSTIN, "That GSTIN doesn't look right.").default(""),
    prefix: z.string().trim().regex(/^([A-Z0-9-]{1,12})?$/, "Invoice prefix: up to 12 capital letters, digits or dashes.").default(""), terms: z.string().trim().max(1500).default(""),
    bankDetails: z.string().trim().max(800).default(""), footer: z.string().trim().max(200).default("") }),
  payments: z.object({ COD: z.object({ enabled: z.boolean(), label: z.string().max(80) }), BANK_TRANSFER: z.object({ enabled: z.boolean(), label: z.string().max(80), details: z.string().max(1000) }),
    RAZORPAY: z.object({ enabled: z.boolean(), label: z.string().max(80) }) }),
  orders: z.object({ requireVerifiedEmail: z.boolean(), shippingNote: z.string().max(500).default(""), pendingPaymentHoldHours: z.coerce.number().int().min(1).max(168), invoicePrefix: z.string().trim().regex(/^[A-Z0-9-]{1,12}$/, "Invoice prefix: up to 12 capital letters, digits or dashes.").default("PAPYRON") }),
};
SCHEMAS.emails = z.object(Object.fromEntries(Object.keys(DEFAULTS.emails).map(k => [k, z.boolean()])));
const smtpOut = s => ({ enabled: s.enabled, host: s.host, port: s.port, encryption: s.encryption, user: s.user, hasPassword: !!s.pass, fromName: s.fromName, fromEmail: s.fromEmail, replyTo: s.replyTo,
  infoEmail: s.infoEmail, hasInfoPassword: !!s.infoPass, teamEmail: s.teamEmail, lastTestAt: s.lastTestAt, lastTestOk: s.lastTestOk, lastTestError: s.lastTestError, lastSuccessAt: s.lastSuccessAt });
async function allSettings() {
  const [business, theme, brand, shipping, invoice, smtp, emails, seo, payments, ordersCfg] = await Promise.all(["business", "theme", "brand", "shipping", "invoice", "smtp", "emails", "seo"].map(get).concat([getSetting("payments"), getSetting("orders")]));
  return { business, theme, brand, invoice: { ...invoice, prefix: invoice.prefix || ordersCfg?.invoicePrefix || "" }, payments, orders: ordersCfg, smtp: smtpOut(smtp), emails, seo,
    shipping: { ...shipping, fixed: shipping.fixedPaise / 100, freeAbove: shipping.freeAbovePaise / 100, manualAbove: shipping.manualAbovePaise / 100, note: shipping.note || ordersCfg?.shippingNote || "" } };
}
admin.get("/website-health", requireAdmin("settings:read"), h(async (_req, res) => { res.json(await websiteHealth()); }));
admin.get("/search-status", requireAdmin("settings:read"), h(async (_req, res) => { res.json(await searchStatus()); }));
admin.post("/website-health/:action", requireAdmin("settings:write"), h(async (req, res) => {
  const a = String(req.params.action); if (!Object.hasOwn(healthActions, a)) throw notFound("Not found");
  await healthActions[a](); await logActivity(req, `website.${a}`, "website", a); res.json({ ok: true });
}));
admin.get("/settings", requireAdmin("settings:read"), h(async (_req, res) => {
  res.json({ settings: await allSettings(), defaults: { theme: DEFAULT_THEME }, roles: Object.keys(PERMS).map(r => ({ id: r, label: ROLE_LABEL[r], perms: PERMS[r] })), allPerms: ALL_PERMS,
    env: { payment: (p => ({ on: !!p, label: p?.label || "", testMode: !!p?.testMode, wanted: String(process.env.PAYMENT_PROVIDER || "").trim().toLowerCase() }))(activeProvider()), smtp: smtpConfigured(), mailSource: mailSource(), razorpay: razorpayConfigured(), razorpayWebhook: !!process.env.RAZORPAY_WEBHOOK_SECRET, publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "", settingsKey: !!process.env.SETTINGS_KEY } });
}));
admin.put("/settings/:key", requireAdmin("settings:write"), h(async (req, res) => {
  const k = req.params.key, s = SCHEMAS[k]; if (!s) throw notFound("Unknown setting");
  let v = parse(s, req.body);
  if (k === "payments" && v.BANK_TRANSFER.enabled && !v.BANK_TRANSFER.details.trim()) throw bad("Add the bank account details customers should pay to, or keep bank transfer switched off.");
  if (k === "payments" && v.RAZORPAY.enabled && !razorpayConfigured()) throw bad("Razorpay keys are not set on the server (.env). It can't be switched on yet.");
  if (k === "theme") { const pr = themeProblems(v); if (pr.length && !req.query.force) throw bad(`These colours are hard to read: ${pr.join("; ")}.`, { problems: pr }); }
  if (k === "shipping") {
    if (v.mode === "FIXED" && !v.fixed) throw bad("Enter the fixed freight charge.");
    if (v.mode === "FREE_ABOVE" && !(v.fixed && v.freeAbove)) throw bad("Enter the freight charge and the order value above which shipping is free.");
    v = { mode: v.mode, fixedPaise: paise(v.fixed), freeAbovePaise: paise(v.freeAbove), manualAbovePaise: paise(v.manualAbove), locations: v.locations, ncrCities: v.ncrCities ?? (await get("shipping")).ncrCities, couriers: v.couriers, days: v.days ?? (await get("shipping")).days, note: v.note };
  }
  if (k === "invoice") v = { ...(await get("invoice")), ...v };   /* keep the uploaded logo / signature */
  if (k === "business") v = { ...(await get("business")), ...v };
  await setSetting(k, v); await logActivity(req, "settings.update", "setting", k);
  res.json({ ok: true, settings: await allSettings() });
}));
/* brand and invoice images */
const IMG = { logo: ["brand", "logoUrl", "logo"], favicon: ["brand", "faviconUrl", "favicon"], "invoice-logo": ["invoice", "logoUrl", "logo"], signature: ["invoice", "signatureUrl", "signature"] };
admin.post("/settings/images/:kind", requireAdmin("settings:write"), memUpload(1).single("file"), h(async (req, res) => {
  const t = IMG[req.params.kind]; if (!t) throw notFound();
  if (!req.file) throw bad("Choose an image first.");
  const url = await saveImage(req.file.buffer, t[2]);
  await keepImage(url);
  const cur = await get(t[0]); removeUpload(cur[t[1]]); await forgetImage(cur[t[1]]);
  await setSetting(t[0], { ...cur, [t[1]]: url, ...(req.params.kind === "logo" ? { logoOpaque: await isOpaque(req.file.buffer) } : {}) }); await logActivity(req, "settings.image", "setting", req.params.kind);
  res.json({ ok: true, url, settings: await allSettings() });
}));
admin.delete("/settings/images/:kind", requireAdmin("settings:write"), h(async (req, res) => {
  const t = IMG[req.params.kind]; if (!t) throw notFound();
  const cur = await get(t[0]); removeUpload(cur[t[1]]); await forgetImage(cur[t[1]]);
  await setSetting(t[0], { ...cur, [t[1]]: "" }); await logActivity(req, "settings.image_remove", "setting", req.params.kind);
  res.json({ ok: true, settings: await allSettings() });
}));

// ---------- email / SMTP ----------
const smtpSchema = z.object({ enabled: z.boolean(), host: z.string().trim().max(200).refine(v => !v || /^[a-z0-9.-]+$/i.test(v), "Enter a host name like smtp.gmail.com."),
  port: z.coerce.number().int().min(1).max(65535), encryption: z.enum(["NONE", "SSL", "STARTTLS"]), user: z.string().trim().max(200).default(""),
  password: z.string().max(300).optional(), clearPassword: z.boolean().optional(), fromName: z.string().trim().max(80).default(""), fromEmail: emailOpt, replyTo: emailOpt,
  infoEmail: emailOpt.unwrap().optional(), infoPassword: z.string().max(300).optional(), teamEmail: emailOpt.unwrap().optional() });
/* the second mailbox: form values over the saved ones; a page from before it existed leaves it alone */
const infoFromBody = (b, saved) => { const infoEmail = b.infoEmail ?? saved.infoEmail;
  return { infoEmail, infoPass: !infoEmail ? "" : b.infoPassword ? seal(b.infoPassword) : infoEmail === saved.infoEmail ? saved.infoPass : "" }; };
async function smtpFromBody(b, saved) {
  return { host: b.host, port: b.port, encryption: b.encryption, user: b.user, pass: b.password ? b.password : b.clearPassword ? "" : open(saved.pass) };
}
admin.put("/settings-smtp", requireAdmin("settings:smtp"), h(async (req, res) => {
  const b = parse(smtpSchema, req.body), saved = await get("smtp");
  if (b.enabled && (!b.host || !b.fromEmail)) throw bad("Enter the SMTP host and the sender email before switching email on.");
  const info = infoFromBody(b, saved);
  if (info.infoEmail && !info.infoPass) throw bad(`Enter the password of ${info.infoEmail}, or leave the second mailbox empty.`);
  const pass = b.password ? seal(b.password) : b.clearPassword ? "" : saved.pass;
  const changed = b.host !== saved.host || b.port !== saved.port || b.user !== saved.user || b.encryption !== saved.encryption || !!b.password || info.infoPass !== saved.infoPass;
  await setSetting("smtp", { ...saved, enabled: b.enabled, host: b.host, port: b.port, encryption: b.encryption, user: b.user, pass, fromName: b.fromName, fromEmail: b.fromEmail, replyTo: b.replyTo, ...info, teamEmail: b.teamEmail ?? saved.teamEmail,
    ...(changed ? { lastTestAt: null, lastTestOk: null, lastTestError: "" } : {}) });
  await reloadMail();
  await logActivity(req, "settings.smtp", "setting", "smtp", { host: b.host, port: b.port, user: b.user, enabled: b.enabled, passwordChanged: !!b.password || !!b.clearPassword, infoEmail: info.infoEmail, infoPasswordChanged: !!b.infoPassword, teamEmail: b.teamEmail ?? saved.teamEmail });
  res.json({ ok: true, settings: await allSettings(), active: smtpConfigured() });
}));
/* Test Connection: logs in to the SMTP server with the form's values (or the saved ones). Reports exactly what the server said. */
admin.post("/settings-smtp/test", requireAdmin("settings:smtp"), testLimit, h(async (req, res) => {
  const b = parse(smtpSchema.partial({ enabled: true }), req.body), saved = await get("smtp");
  if (!b.host) throw bad("Enter the SMTP host first.");
  const first = await smtpFromBody(b, saved), info = infoFromBody(b, saved);
  if (info.infoEmail && !info.infoPass) throw bad(`Enter the password of ${info.infoEmail}, or leave the second mailbox empty.`);
  let ok = true, error = "";
  for (const c of [first, ...(info.infoEmail && mailSource() !== "gmail-api" ? [{ ...first, user: info.infoEmail, pass: open(info.infoPass) }] : [])]) {
    const t = connectionToTest(c);
    try { await t.verify(); } catch (e) { ok = false; error = [error, `${c.user || c.host}: ${e.message}`].filter(Boolean).join(" | "); } finally { t.close(); }
  }
  const isSaved = b.host === saved.host && +b.port === +saved.port && b.user === saved.user && b.encryption === saved.encryption && !b.password && info.infoPass === saved.infoPass;
  if (isSaved) await setSetting("smtp", { ...saved, lastTestAt: new Date(), lastTestOk: ok, lastTestError: error.slice(0, 300), ...(ok ? { lastSuccessAt: new Date() } : {}) });
  await logActivity(req, "settings.smtp_test", "setting", "smtp", { ok, error: error.slice(0, 200) });
  res.status(ok ? 200 : 502).json(ok ? { ok, message: mailSource() === "gmail-api" ? "Connected: Google accepted the Gmail API sign-in." : info.infoEmail ? `Connected: the mail server accepted both ${first.user} and ${info.infoEmail}.` : "Connected: the SMTP server accepted the sign-in.", settings: await allSettings() } : { ok, error: `Connection failed: ${error || "no answer from the server"}`, settings: await allSettings() });
}));
admin.post("/settings-smtp/test-email", requireAdmin("settings:smtp"), testLimit, h(async (req, res) => {
  const b = parse(z.object({ to: z.string().trim().toLowerCase().email("Please enter a valid email address.") }), req.body);
  if (!smtpConfigured()) throw bad("Save and switch on the SMTP settings first.");
  const one = kind => sendMail({ to: b.to, kind, subject: "PAPYRON test email", html: layout("Test email", `<p>This test email was sent from the PAPYRON admin panel by ${esc(req.user.email)}. Email sending works.</p>`), text: "Test email from the PAPYRON admin panel. Email sending works." });
  const all = [await one("smtp_test"), ...(infoReady() ? [await one("smtp_test_info")] : [])], r = all.find(x => x.status !== "SENT") || all[0];
  const saved = await get("smtp");
  await setSetting("smtp", { ...saved, lastTestAt: new Date(), lastTestOk: r.status === "SENT", lastTestError: r.error.slice(0, 300), ...(r.status === "SENT" ? { lastSuccessAt: new Date() } : {}) });
  await logActivity(req, "settings.smtp_test_email", "setting", "smtp", { to: b.to, status: r.status });
  if (r.status !== "SENT") return res.status(502).json({ error: `Not sent: ${r.error || "the mail server did not accept the message"}`, settings: await allSettings() });
  res.json({ ok: true, message: `${all.length > 1 ? "Two test emails (one from each mailbox)" : "Test email"} accepted by the mail server for ${b.to}.`, settings: await allSettings() });
}));

/* order email templates: preview with made-up details, and a test copy to any address */
const template = req => { const t = req.params.type; if (!Object.hasOwn(TEMPLATES, t)) throw notFound("Unknown email template"); return t; };
admin.get("/settings-emails/:type/preview", requireAdmin("settings:read"), h(async (req, res) => {
  const { subject, html } = await orderMail(template(req), await sampleOrder(), { inline: true });
  res.json({ subject, html: inlineLogo(html, await currentLogo()) });
}));
admin.post("/settings-emails/:type/test", requireAdmin("settings:smtp"), testLimit, h(async (req, res) => {
  const t = template(req), b = parse(z.object({ to: z.string().trim().toLowerCase().email("Please enter a valid email address.") }), req.body);
  if (!smtpConfigured()) throw bad("Save and switch on the SMTP settings first.");
  const m = await orderMail(t, await sampleOrder()), r = await sendMail({ ...m, to: b.to, kind: "template_test", subject: `[TEST] ${m.subject}` });
  await logActivity(req, "settings.email_test", "setting", t, { to: b.to, status: r.status });
  if (r.status !== "SENT") return res.status(502).json({ error: `Not sent: ${r.error || "the mail server did not accept the message"}` });
  res.json({ ok: true, message: `Test email accepted by the mail server for ${b.to}.` });
}));

// ---------- logs ----------
admin.get("/emails", requireAdmin("emails:read"), h(async (req, res) => {
  const st = String(req.query.status || "");
  const where = st ? { status: st } : {}, p = paging(req.query);
  const [total, emails] = await Promise.all([db.emailLog.count({ where }), db.emailLog.findMany({ where, orderBy: { id: "desc" }, skip: p.skip, take: p.take })]);
  /* rows from before 25 Dec 2026 still hold the code in the subject */
  res.json({ ...paged(p, total), smtp: smtpConfigured(), emails: emails.map(e => ({ ...e, subject: logSubject(e.kind, e.subject) })) });
}));
admin.get("/activity", requireAdmin("activity:read"), h(async (req, res) => {
  const q = String(req.query.q || "").trim(), page = Math.max(1, +req.query.page || 1);
  const where = q ? { OR: [{ action: { contains: q } }, { entity: { contains: q } }, { details: { contains: q } }, { admin: { email: { contains: q.toLowerCase() } } }] } : {};
  const [total, rows] = await Promise.all([db.adminActivityLog.count({ where }), db.adminActivityLog.findMany({ where, orderBy: { id: "desc" }, skip: (page - 1) * 50, take: 50, include: { admin: { select: { email: true, name: true } } } })]);
  res.json({ total, page, pages: Math.max(1, Math.ceil(total / 50)), activity: rows.map(r => ({ id: r.id, at: r.createdAt, by: r.admin?.name || r.admin?.email || "", email: r.admin?.email || "", action: r.action, entity: r.entity, entityId: r.entityId, details: r.details, ip: r.ip })) });
}));
/* Settings → Logs: orders, stock, new customers, enquiries and admin actions in one list */
admin.get("/logs", requireAdmin("activity:read"), h(async (req, res) => {
  res.json(await shopLogs({ kind: String(req.query.kind || ""), q: String(req.query.q || "").trim().slice(0, 100), page: Math.trunc(+req.query.page) || 1, may: p => can(req.user, p) }));
}));

// ---------- admin users ----------
const userOut = (u, sessions) => ({ ...publicUser(u), disabled: u.disabled, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, perms: permsOf(u), extraPerms: JSON.parse(u.permissions || "[]"), sessions: sessions ?? 0, lockedUntil: u.lockedUntil });
async function activeOwners(exceptId) { return db.user.count({ where: { role: "OWNER", disabled: false, ...(exceptId ? { NOT: { id: exceptId } } : {}) } }); }
const mailForgot = (u, temp, ip) => sendMail({ to: u.email, kind: "admin_forgot", subject: "Your temporary PAPYRON admin password",
  html: layout("Your temporary password", `<p>Hello${u.name ? " " + esc(u.name) : ""},</p><p>A new password was asked for on the PAPYRON admin login.</p><p>Sign in with this email address and this temporary password:</p><p style="font-family:monospace;font-size:20px;font-weight:bold">${esc(temp)}</p><p>It works once, for ${FORGOT_MINUTES} minutes. You'll then choose your own new password.</p><p>If you did not ask for this, ignore this email: your current password still works.</p>`, { url: `${PUBLIC_URL}/#/login/ADMIN`, label: "Sign in" }),
  text: `A new password was asked for on the PAPYRON admin login.\n\nSign in at ${PUBLIC_URL}/#/login/ADMIN with this email address and the temporary password ${temp}\n\nIt works once, for ${FORGOT_MINUTES} minutes. You'll then choose your own new password.\n\nIf you did not ask for this, ignore this email: your current password still works.` });
async function mailAccess(u, temp, reset, by) {
  if (!smtpConfigured()) return "NOT_CONFIGURED";
  const r = await sendMail({ to: u.email, kind: reset ? "admin_reset" : "admin_invite", subject: reset ? "Your PAPYRON admin access was reset" : "You have been added to the PAPYRON admin panel",
    html: layout(reset ? "Your admin access was reset" : "Welcome to the PAPYRON admin panel", `<p>${esc(by)} ${reset ? "reset your access" : `added you as <b>${esc(ROLE_LABEL[u.role])}</b>`}.</p><p>Sign in with this email address and the temporary password <b style="font-family:monospace">${esc(temp)}</b>. You'll be asked to choose your own password straight away.</p>`, { url: `${PUBLIC_URL}/#/login/ADMIN`, label: "Sign in" }),
    text: `Sign in at ${PUBLIC_URL}/#/login/ADMIN with temporary password ${temp}. You must change it at first sign-in.` });
  return r.status;
}
admin.get("/users", requireAdmin("users:manage"), h(async (_req, res) => {
  const us = await db.user.findMany({ where: { role: { in: ADMIN_ROLES } }, orderBy: { id: "asc" } });
  const ss = await db.session.groupBy({ by: ["userId"], where: { kind: "admin", expiresAt: { gt: new Date() } }, _count: true });
  const sm = Object.fromEntries(ss.map(s => [s.userId, s._count]));
  res.json({ users: us.map(u => userOut(u, sm[u.id])), roles: Object.keys(PERMS).map(r => ({ id: r, label: ROLE_LABEL[r], perms: PERMS[r] })), allPerms: ALL_PERMS });
}));
const permsSchema = z.array(z.enum(ALL_PERMS)).max(ALL_PERMS.length).optional();
/* no public registration: only the owner adds admins. A temporary password is shown once (and emailed when SMTP works); it must be changed at first sign-in. */
admin.post("/users", requireAdmin("users:manage"), h(async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email("Please enter a valid email address."), name: z.string().trim().min(1, "Please enter the name.").max(80), role: z.enum(ADMIN_ROLES), perms: permsSchema }), req.body);
  if (await db.user.findUnique({ where: { email: b.email } })) throw bad("An account with this email already exists.");
  const temp = tempPassword();
  const u = await db.user.create({ data: { email: b.email, name: b.name, role: b.role, permissions: JSON.stringify(b.perms || []), passwordHash: await hashPassword(temp), mustChangePassword: true, emailVerifiedAt: new Date(), invitedById: req.user.id } });
  const mail = await mailAccess(u, temp, false, req.user.name || req.user.email);
  await logActivity(req, "admin_user.create", "user", u.id, { email: b.email, role: b.role, emailed: mail });
  res.status(201).json({ user: userOut(u), tempPassword: temp, emailStatus: mail });
}));
admin.put("/users/:id", requireAdmin("users:manage"), h(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1).max(80).optional(), role: z.enum(ADMIN_ROLES).optional(), perms: permsSchema, disabled: z.boolean().optional() }), req.body);
  const u = await db.user.findFirst({ where: { id: id(req), role: { in: ADMIN_ROLES } } }); if (!u) throw notFound("Admin user not found");
  const self = u.id === req.user.id;
  if (self && (b.role && b.role !== u.role || b.disabled)) throw bad("You can't change your own role or disable your own account.");
  const losingOwner = u.role === "OWNER" && ((b.role && b.role !== "OWNER") || b.disabled);
  if (losingOwner && !(await activeOwners(u.id))) throw bad("This is the last active owner. Add another owner first.");
  const nu = await db.user.update({ where: { id: u.id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.role ? { role: b.role } : {}), ...(b.perms ? { permissions: JSON.stringify(b.perms) } : {}), ...(b.disabled != null ? { disabled: b.disabled } : {}) } });
  if (b.disabled) await dropSessions(u.id);
  await logActivity(req, "admin_user.update", "user", u.id, b); res.json({ user: userOut(nu) });
}));
admin.post("/users/:id/reset", requireAdmin("users:manage"), h(async (req, res) => {
  const u = await db.user.findFirst({ where: { id: id(req), role: { in: ADMIN_ROLES } } }); if (!u) throw notFound("Admin user not found");
  if (u.id === req.user.id) throw bad("Use Change password for your own account.");
  const temp = tempPassword();
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(temp), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
  await dropSessions(u.id); await dropForgot(u.id);
  const mail = await mailAccess(u, temp, true, req.user.name || req.user.email);
  await logActivity(req, "admin_user.reset", "user", u.id, { emailed: mail }); res.json({ tempPassword: temp, emailStatus: mail });
}));
admin.post("/users/:id/revoke", requireAdmin("users:manage"), h(async (req, res) => {
  const u = await db.user.findFirst({ where: { id: id(req), role: { in: ADMIN_ROLES } } }); if (!u) throw notFound("Admin user not found");
  const keep = u.id === req.user.id ? req.cookies[COOKIE.admin] : undefined;
  const r = await dropSessions(u.id, keep);
  await logActivity(req, "admin_user.revoke_sessions", "user", u.id, { count: r.count }); res.json({ ok: true, revoked: r.count });
}));

// ---------- backups ----------
admin.get("/backups", requireAdmin("users:manage"), h(async (_req, res) => res.json({ backups: listBackups() })));
admin.post("/backups", requireAdmin("users:manage"), h(async (req, res) => { const b = await backupNow("manual"); await logActivity(req, "backup.create", "backup", b.name); res.json({ backup: b, backups: listBackups() }); }));

