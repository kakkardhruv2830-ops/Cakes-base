// Transactional email over SMTP. The configuration comes from Admin → Settings → Email / SMTP
// (password stored encrypted), or from SMTP_* in .env when nothing is saved there.
// Nothing is ever faked: without a working SMTP server the attempt is logged as
// NOT_CONFIGURED or FAILED, and "SENT" is recorded only after the server accepted the message.
import nodemailer from "nodemailer";
import { db, isProd, PUBLIC_URL } from "./core.js";
import { get, open } from "./settings.js";

let cfg = null;          /* resolved config, refreshed by reloadMail() */
let transport = null;

function fromEnv() {
  if (!process.env.SMTP_HOST) return null;
  return { source: "env", host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), encryption: process.env.SMTP_SECURE === "true" ? "SSL" : "STARTTLS",
    user: process.env.SMTP_USER || "", pass: process.env.SMTP_PASS || "", from: process.env.MAIL_FROM || process.env.SMTP_USER, replyTo: "" };
}
export async function reloadMail() {
  const s = await get("smtp");
  transport?.close?.(); transport = null;
  if (s.enabled && s.host) {
    const from = s.fromEmail ? (s.fromName ? `"${s.fromName.replace(/"/g, "")}" <${s.fromEmail}>` : s.fromEmail) : s.user;
    cfg = { source: "settings", host: s.host, port: s.port, encryption: s.encryption, user: s.user, pass: open(s.pass), from, replyTo: s.replyTo };
  } else cfg = s.enabled === false && s.host ? null : fromEnv();
  return cfg;
}
export const smtpConfigured = () => !!cfg?.host;
export const mailSource = () => cfg?.source || null;

export function makeTransport(c) {
  return nodemailer.createTransport({
    host: c.host, port: +c.port, secure: c.encryption === "SSL", requireTLS: c.encryption === "STARTTLS", ignoreTLS: c.encryption === "NONE",
    auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 20000,
  });
}
const tx = () => (transport ||= makeTransport(cfg));

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/* branded HTML wrapper (forest green header) */
export function layout(title, bodyHtml, cta) {
  return `<!doctype html><html><body style="margin:0;background:#f7f4ec;font-family:Inter,Arial,sans-serif;color:#15241e">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:#184735;color:#fff;padding:18px 24px;font-weight:700;letter-spacing:.08em">HAWK</div>
<div style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}
${cta ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:#184735;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p><p style="font-size:12px;color:#667">Or open: ${esc(cta.url)}</p>` : ""}
</div><div style="padding:16px 24px;font-size:12px;color:#667;border-top:1px solid #eee">Shree Balaji Agro Industries · HSIDC Food Park, Rai, Sonipat, Haryana</div></div></body></html>`;
}

/* returns { status: "SENT" | "NOT_CONFIGURED" | "FAILED", error?, messageId? } */
export async function sendMail({ to, subject, html, text, kind = "", attachments, orderId, invoiceId }) {
  let status = "SENT", error = "", messageId = "";
  if (!smtpConfigured()) {
    status = "NOT_CONFIGURED";
    if (!isProd) console.log(`[mail not sent: SMTP not configured] to=${to} subject="${subject}"\n${text || ""}`);
  } else {
    try {
      const info = await tx().sendMail({ from: cfg.from, replyTo: cfg.replyTo || undefined, to, subject, html, text, attachments });
      messageId = info.messageId || "";
      if (!info.accepted?.length || info.rejected?.length) { status = "FAILED"; error = `Rejected by the mail server: ${(info.rejected || []).join(", ") || "no recipient accepted"}`; }
    } catch (e) { status = "FAILED"; error = e.message; console.error("mail failed", e.message); }
  }
  await db.emailLog.create({ data: { to, subject, kind, status, error: error.slice(0, 500), messageId, orderId: orderId ?? null, invoiceId: invoiceId ?? null } });
  return { status, error, messageId };
}

/* one-time code: never logged in production (sendMail only prints bodies outside production) */
export const mailOtp = (to, code, purpose, name) => {
  const signup = purpose === "SIGNUP", change = purpose === "EMAIL_CHANGE";
  const title = signup ? "Confirm your email address" : change ? "Confirm your new email address" : "Your HAWK login code";
  return sendMail({ to, kind: signup ? "otp_signup" : change ? "otp_email_change" : "otp_login", subject: `${code} is your HAWK ${signup || change ? "verification" : "login"} code`,
    html: layout(title, `<p>Hi ${esc(name || "there")},</p><p>${signup ? "Use this code to confirm your email address and create your HAWK account:" : change ? "Use this code to make this the email address of your HAWK account:" : "Use this code to log in to your HAWK account:"}</p>
<p style="font-size:30px;font-weight:800;letter-spacing:.3em;margin:18px 0;color:#15241e">${code}</p>
<p>The code works once and expires in 5 minutes. Never share it with anyone — HAWK staff will never ask for it.</p>
<p style="color:#667">If you didn't ask for this code, you can ignore this email.</p>`),
    text: `${title}\n\nYour code: ${code}\nIt works once and expires in 5 minutes. Never share it.\nIf you didn't ask for this code, ignore this email.` });
};
/* someone tried to register an email that already has an account: tell the owner of the address, not the browser */
export const mailSignupExists = to => sendMail({ to, kind: "signup_exists", subject: "You already have a HAWK account",
  html: layout("You already have an account", `<p>Someone (hopefully you) tried to create a HAWK account with this email address, but an account already exists.</p><p>Just log in with your email address — we'll send you a one-time code.</p>`, { url: `${PUBLIC_URL}/#/login`, label: "Log in" }),
  text: `An account already exists for this email address. Log in here: ${PUBLIC_URL}/#/login` });
export { esc };
