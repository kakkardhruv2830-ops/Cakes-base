// `npm run mail:check [recipient]` : checks the SMTP_* settings in .env by logging in to the mail server,
// and (when a recipient is given) sends one test message. Prints what is wrong in plain words.
import nodemailer from "nodemailer";

const e = process.env;
if (!e.SMTP_HOST) { console.log("SMTP_HOST is empty in .env, so no email will be sent.\nFill in SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and MAIL_FROM, then run this again."); process.exit(1); }
const missing = ["SMTP_USER", "SMTP_PASS"].filter(k => !e[k]);
if (missing.length) { console.log(`Missing in .env: ${missing.join(", ")}`); process.exit(1); }
const port = +(e.SMTP_PORT || 587), ssl = e.SMTP_SECURE === "true";
const t = nodemailer.createTransport({ host: e.SMTP_HOST, port, secure: ssl, requireTLS: !ssl, auth: { user: e.SMTP_USER, pass: e.SMTP_PASS }, connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 20000 });
console.log(`Connecting to ${e.SMTP_HOST}:${port} (${ssl ? "SSL" : "STARTTLS"}) as ${e.SMTP_USER} ...`);
try {
  await t.verify();
  console.log("OK: the mail server accepted the login.");
  const to = process.argv[2];
  if (to) {
    const r = await t.sendMail({ from: e.MAIL_FROM || e.SMTP_USER, to, subject: "Test email from the shop", text: "If you can read this, email sending works." });
    console.log(r.accepted?.length ? `Test email sent to ${to}. Check the inbox (and spam).` : `The server did not accept ${to}: ${(r.rejected || []).join(", ")}`);
  } else console.log("Tip: run `npm run mail:check you@example.com` to also send a test email.");
} catch (x) {
  console.log("FAILED: " + x.message);
  if (/535|Invalid login|Username and Password|Application-specific/i.test(x.message)) console.log("Gmail needs an App Password (not your normal password), and 2-Step Verification must be on.");
  process.exit(1);
}
