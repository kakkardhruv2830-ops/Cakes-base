// Transactional email over SMTP. When SMTP isn't configured nothing is faked: the attempt is
// logged with status NOT_CONFIGURED and callers report that honestly to the user/admin.
import nodemailer from "nodemailer";
import { db, isProd, PUBLIC_URL } from "./core.js";

export const smtpConfigured = () => !!process.env.SMTP_HOST;
let transport = null;
function tx() {
  if (!transport) transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/* simple branded HTML wrapper (navy header, teal button) */
export function layout(title, bodyHtml, cta) {
  return `<!doctype html><html><body style="margin:0;background:#f8f7f3;font-family:Inter,Arial,sans-serif;color:#162540">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:#162540;color:#fff;padding:18px 24px;font-weight:700;letter-spacing:.08em">HAWK</div>
<div style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}
${cta ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:#4c7974;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p><p style="font-size:12px;color:#667">Or open: ${esc(cta.url)}</p>` : ""}
</div><div style="padding:16px 24px;font-size:12px;color:#667;border-top:1px solid #eee">Shree Balaji Agro Industries · HSIDC Food Park, Rai, Sonipat, Haryana</div></div></body></html>`;
}

/* returns { status: "SENT" | "NOT_CONFIGURED" | "FAILED", error? } */
export async function sendMail({ to, subject, html, text, kind = "", attachments }) {
  let status = "SENT", error = "";
  if (!smtpConfigured()) {
    status = "NOT_CONFIGURED";
    if (!isProd) console.log(`[mail not sent: SMTP not configured] to=${to} subject="${subject}"\n${text || ""}`);
  } else {
    try { await tx().sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, html, text, attachments }); }
    catch (e) { status = "FAILED"; error = e.message; console.error("mail failed", e.message); }
  }
  await db.emailLog.create({ data: { to, subject, kind, status, error } });
  return { status, error };
}

/* one-time code: never logged in production (sendMail only prints bodies outside production) */
export const mailOtp = (to, code, purpose, name) => {
  const signup = purpose === "SIGNUP";
  const title = signup ? "Confirm your email address" : "Your HAWK login code";
  return sendMail({ to, kind: signup ? "otp_signup" : "otp_login", subject: `${code} is your HAWK ${signup ? "verification" : "login"} code`,
    html: layout(title, `<p>Hi ${esc(name || "there")},</p><p>${signup ? "Use this code to confirm your email address and create your HAWK account:" : "Use this code to log in to your HAWK account:"}</p>
<p style="font-size:30px;font-weight:800;letter-spacing:.3em;margin:18px 0;color:#162540">${code}</p>
<p>The code works once and expires in 5 minutes. Never share it with anyone — HAWK staff will never ask for it.</p>
<p style="color:#667">If you didn't ask for this code, you can ignore this email.</p>`),
    text: `${title}\n\nYour code: ${code}\nIt works once and expires in 5 minutes. Never share it.\nIf you didn't ask for this code, ignore this email.` });
};
/* someone tried to register an email that already has an account: tell the owner of the address, not the browser */
export const mailSignupExists = to => sendMail({ to, kind: "signup_exists", subject: "You already have a HAWK account",
  html: layout("You already have an account", `<p>Someone (hopefully you) tried to create a HAWK account with this email address, but an account already exists.</p><p>Just log in with your email address — we'll send you a one-time code.</p>`, { url: `${PUBLIC_URL}/#/login`, label: "Log in" }),
  text: `An account already exists for this email address. Log in here: ${PUBLIC_URL}/#/login` });
export { esc };
