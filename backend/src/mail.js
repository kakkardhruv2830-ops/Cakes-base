// Transactional email over SMTP. The configuration comes from Admin → Settings → Email / SMTP
// (password stored encrypted), or from SMTP_* in .env when nothing is saved there. When the GMAIL_* values
// are set, the Gmail API (gmailApi.js) delivers instead of SMTP; the sender name and address stay the same.
// Nothing is ever faked: without a working SMTP server the attempt is logged as
// NOT_CONFIGURED or FAILED, and "SENT" is recorded only after the server accepted the message.
import nodemailer from "nodemailer";
import sharp from "sharp";
import path from "node:path";
import { readFileSync } from "node:fs";
import { DATA_DIR, db, isProd, PUBLIC_URL } from "./core.js";
import { get, open } from "./settings.js";
import { gmailFromEnv, gmailTransport } from "./gmailApi.js";

let cfg = null;          /* resolved config, refreshed by reloadMail() */
let infoCfg = null;      /* the second mailbox (info@), null = everything goes out from the first */
let transport = null, infoTransport = null, team = "";

function fromEnv(env) {
  if (!env.SMTP_HOST) return null;
  return { source: "env", host: env.SMTP_HOST, port: +(env.SMTP_PORT || 587), encryption: env.SMTP_SECURE === "true" ? "SSL" : "STARTTLS",
    user: env.SMTP_USER || "", pass: env.SMTP_PASS || "", from: env.MAIL_FROM || env.SMTP_USER, replyTo: "" };
}
/* s = the saved Admin → Settings → Email values; null = email is off or not set up */
export function mailConfig(s, env = process.env) {
  if (env.MAIL_OFF === "1") return null;   /* tests and test copies: whatever is saved, nothing is sent */
  const gmail = gmailFromEnv(env);
  let c;
  if (s.enabled && s.host) {
    const from = s.fromEmail ? (s.fromName ? `"${s.fromName.replace(/"/g, "")}" <${s.fromEmail}>` : s.fromEmail) : s.user;
    c = { source: "settings", host: s.host, port: s.port, encryption: s.encryption, user: s.user, pass: gmail ? "" : open(s.pass), from, replyTo: s.replyTo };
  } else if (s.enabled === false && s.host) return null;
  else c = fromEnv(env);
  if (!gmail) return c;
  return { source: "gmail-api", host: "gmail.googleapis.com", gmail, from: c?.from || env.MAIL_FROM, replyTo: c?.replyTo || "" };
}
/* Two senders (owner, 29 Dec 2026): order emails come from the first mailbox (orders@); login codes, admin access
   and the website's forms from the second (info@). Without a second mailbox the first one sends everything. */
const INFO_KINDS = new Set(["signup_exists", "admin_forgot", "admin_reset", "admin_invite", "admin_enquiry", "admin_support", "admin_low_stock", "smtp_test_info"]);
export const fromInfo = kind => kind.startsWith("otp_") || INFO_KINDS.has(kind);
export function infoConfig(s, main) {
  const pass = main?.source === "settings" && s.infoEmail && s.infoPass ? open(s.infoPass) : "";
  return pass ? { ...main, user: s.infoEmail, pass, from: s.fromName ? `"${s.fromName.replace(/"/g, "")}" <${s.infoEmail}>` : s.infoEmail, replyTo: "" } : null;
}
export async function reloadMail() {
  const s = await get("smtp");
  transport?.close?.(); infoTransport?.close?.(); transport = infoTransport = null;
  cfg = mailConfig(s); infoCfg = infoConfig(s, cfg); team = s.teamEmail || "";
  return cfg;
}
export const smtpConfigured = () => !!cfg?.host;
export const infoReady = () => !!infoCfg;
/* who gets new-order, enquiry and support alerts: the team address from the settings, else every admin who handles orders */
export const teamTo = async () => team ? [team] : (await db.user.findMany({ where: { role: { in: ["OWNER", "MANAGER", "ORDER_MANAGER"] }, disabled: false } })).map(a => a.email);
export const mailSource = () => cfg?.source || null;

export function makeTransport(c) {
  if (c.gmail) return nodemailer.createTransport(gmailTransport(c.gmail));
  return nodemailer.createTransport({
    host: c.host, port: +c.port, secure: c.encryption === "SSL", requireTLS: c.encryption === "STARTTLS", ignoreTLS: c.encryption === "NONE",
    auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 20000,
  });
}
/* what Admin → Test Connection checks: the Gmail API when it is in use, else the SMTP values given */
export const connectionToTest = (smtp, env = process.env) => { const gmail = gmailFromEnv(env); return makeTransport(gmail ? { gmail } : smtp); };
const tx = info => info ? (infoTransport ||= makeTransport(infoCfg)) : (transport ||= makeTransport(cfg));

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/* the logo travels inside the email (inline attachment), so it shows even while the website is asleep */
const LOGO = readFileSync(path.join(import.meta.dirname, "..", "assets", "invoice-logo.png")), LOGO_CID = "logo@papyron";
/* the logo uploaded in Admin → Settings → Brand, fitted into the same space, or the built-in one */
export async function brandLogo(url, dir = path.join(DATA_DIR, "uploads")) {
  if (!url?.startsWith("/uploads/")) return LOGO;
  try { return await sharp(readFileSync(path.join(dir, path.basename(url)))).resize(900, 201, { fit: "contain", position: "left", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(); } catch { return LOGO; }
}
export const currentLogo = async () => brandLogo((await get("brand")).logoUrl);
export const withLogo = (m, logo = LOGO) => m.html?.includes(`cid:${LOGO_CID}`)
  ? { ...m, attachments: [...(m.attachments || []), { filename: "papyron-logo.png", content: logo, cid: LOGO_CID, contentType: "image/png", contentDisposition: "inline" }] } : m;
/* for the preview in the admin, where attachments do not exist */
export const inlineLogo = (html, logo = LOGO) => html.replace(`cid:${LOGO_CID}`, `data:image/png;base64,${logo.toString("base64")}`);
/* branded HTML wrapper: the logo on white */
export function layout(title, bodyHtml, cta) {
  return `<!doctype html><html><body style="margin:0;background:#f7f4ec;font-family:Inter,Arial,sans-serif;color:#15241e">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:#fff;padding:20px 24px 16px;border-bottom:1px solid #e3e7e6"><img src="cid:${LOGO_CID}" width="215" height="48" alt="PAPYRON — Bakery &amp; Food Packaging Solutions" style="display:block;width:215px;height:auto;border:0;color:#162540;font-weight:700"></div>
<div style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}
${cta ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:#184735;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p><p style="font-size:12px;color:#667">Or open: ${esc(cta.url)}</p>` : ""}
</div><div style="padding:16px 24px;font-size:12px;color:#667;border-top:1px solid #eee">Shree Balaji Agro Industries · HSIDC Food Park, Rai, Sonipat, Haryana</div></div></body></html>`;
}

/* email kind → its on/off switch in settings. Kinds that are not listed are always sent. */
const SWITCH = { order_confirmed: "order_confirmed", order: "order_confirmed", order_in_progress: "order_in_progress", order_out_for_delivery: "order_out_for_delivery", order_delivered: "order_delivered",
  status: "order_updates", admin_order: "admin_orders" };
/* the subject as the delivery log keeps and shows it: a one-time code is never readable there */
export const logSubject = (kind, subject) => kind.startsWith("otp_") ? subject.replace(/\d{4,}/g, "••••••") : subject;
/* returns { status: "SENT" | "NOT_CONFIGURED" | "FAILED" | "OFF", error?, messageId? } */
export async function sendMail({ to, subject, html, text, kind = "", attachments, headers, orderId, invoiceId }) {
  let status = "SENT", error = "", messageId = "";
  const sw = SWITCH[kind];
  if (sw && (await get("emails"))[sw] === false) return { status: "OFF", error, messageId };   /* switched off by the owner */
  if (!smtpConfigured()) {
    status = "NOT_CONFIGURED";
    if (!isProd) console.log(`[mail not sent: SMTP not configured] to=${to} subject="${subject}"\n${text || ""}`);
  } else {
    try {
      const second = !!infoCfg && fromInfo(kind), c = second ? infoCfg : cfg;
      const info = await tx(second).sendMail({ from: c.from, replyTo: c.replyTo || undefined, to, subject, text, headers, ...withLogo({ html, attachments }, await currentLogo()) });
      messageId = info.messageId || "";
      if (!info.accepted?.length || info.rejected?.length) { status = "FAILED"; error = `Rejected by the mail server: ${(info.rejected || []).join(", ") || "no recipient accepted"}`; }
    } catch (e) { status = "FAILED"; error = e.message; console.error("mail failed", e.message); }
  }
  await db.emailLog.create({ data: { to, subject: logSubject(kind, subject), kind, status, error: error.slice(0, 500), messageId, orderId: orderId ?? null, invoiceId: invoiceId ?? null } });
  return { status, error, messageId };
}

/* one-time code: never logged in production (sendMail only prints bodies outside production) */
/* Kept plain on purpose: spam filters distrust code emails that are heavy on design and warnings or that
   do not say who sent them and why. The HTML and the text version say the same thing, and there are no links. */
export const mailOtp = (to, code, purpose, name) => {
  const signup = purpose === "SIGNUP", change = purpose === "EMAIL_CHANGE";
  const why = signup ? "create your PAPYRON account" : change ? "change the email address of your PAPYRON account" : "log in to your PAPYRON account";
  const hi = name ? `Hi ${name},` : "Hello,";
  const lines = [`Use this code to ${why}:`, "It works once and expires in 5 minutes.",
    `You are receiving this email because this address was entered on the PAPYRON website to ${why}. If that was not you, no action is needed.`];
  const sender = ["Shree Balaji Agro Industries (PAPYRON)", "Plot No. 452, HSIDC Food Park, Rai, Sonipat, Haryana 131029"];
  const P = 'style="margin:0 0 16px"';
  return sendMail({ to, kind: signup ? "otp_signup" : change ? "otp_email_change" : "otp_login", subject: `Your PAPYRON ${signup || change ? "verification" : "login"} code is ${code}`,
    headers: { "Auto-Submitted": "auto-generated" },
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Your PAPYRON code</title></head>
<body style="margin:0;padding:24px;background:#fff;font:16px/1.5 Arial,sans-serif;color:#15241e"><div style="max-width:520px">
<p ${P}>${esc(hi)}</p><p ${P}>${lines[0]}</p><p style="margin:0 0 16px;font-size:28px;font-weight:bold">${code}</p><p ${P}>${lines[1]}</p><p ${P}>${lines[2]}</p>
<p style="margin:24px 0 0;font-size:13px;color:#556">${sender.join("<br>")}</p></div></body></html>`,
    text: [hi, lines[0], code, lines[1], lines[2], sender.join("\n")].join("\n\n") });
};
/* someone tried to register an email that already has an account: tell the owner of the address, not the browser */
export const mailSignupExists = to => sendMail({ to, kind: "signup_exists", subject: "You already have a PAPYRON account",
  html: layout("You already have an account", `<p>Someone (hopefully you) tried to create a PAPYRON account with this email address, but an account already exists.</p><p>Just log in with your email address — we'll send you a one-time code.</p>`, { url: `${PUBLIC_URL}/login`, label: "Log in" }),
  text: `An account already exists for this email address. Log in here: ${PUBLIC_URL}/login` });
export { esc };
