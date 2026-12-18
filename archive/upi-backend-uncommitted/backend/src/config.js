/* Settings come from environment variables (see ../.env.example). A local .env file is loaded
   by server.js through Node's --env-file flag when it exists. */
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
const list = v => (v || "").split(",").map(s => s.trim()).filter(Boolean);

export const config = {
  root: ROOT,
  port: +env.PORT || 8787,
  host: env.HOST || "127.0.0.1",
  dataDir: path.resolve(ROOT, env.DATA_DIR || "data"),
  /* the owner's inbox; admin API is switched off until a token of 16+ characters is set */
  adminToken: env.ADMIN_TOKEN || "",
  /* browsers allowed to call the API from another origin (the Vite dev server by default) */
  corsOrigins: list(env.CORS_ORIGINS || "http://127.0.0.1:5173,http://localhost:5173"),
  /* serve the built website (../frontend/dist) from this server too */
  serveFrontend: env.SERVE_FRONTEND === "1",
  frontendDist: path.resolve(ROOT, env.FRONTEND_DIST || "../frontend/dist"),
  trustProxy: env.TRUST_PROXY || "",
  /* link to the inbox used in notification emails, e.g. https://example.com/#/admin */
  adminUrl: env.ADMIN_URL || "",
  smtp: {
    host: env.SMTP_HOST || "",
    port: +env.SMTP_PORT || 587,
    secure: env.SMTP_SECURE === "1",
    user: env.SMTP_USER || "",
    pass: env.SMTP_PASS || "",
    from: env.MAIL_FROM || env.SMTP_USER || "",
  },
  notifyTo: list(env.NOTIFY_TO),
  /* UPI payment by QR (free; no gateway). Off until UPI_ID is set. The owner confirms each payment
     in the bank account and marks the order paid in the inbox; scanning alone proves nothing. */
  upi: {
    vpa: env.UPI_ID || "",
    name: env.UPI_NAME || "Shree Balaji Agro Industries",
    /* some UPI apps refuse a transaction reference (tr) on a personal, non-merchant UPI ID: set UPI_SEND_REF=0 then */
    sendRef: env.UPI_SEND_REF !== "0",
  },
  /* customer login: a 6-digit code by email. Without SMTP the code is only written to the server log
     (for local testing; nobody can log in on a live site until SMTP is set). */
  otpMinutes: +env.OTP_MINUTES || 10,
  sessionDays: +env.SESSION_DAYS || 30,
  /* cookies need HTTPS in production; "auto" follows the request (behind a proxy set TRUST_PROXY) */
  cookieSecure: env.COOKIE_SECURE || "auto",
  production: env.NODE_ENV === "production",
    /* TEMPORARY, local testing only: any 6 digits log in. Ignored once email works or in production. */
    devAnyOtp: env.DEV_ANY_OTP === "1",
  /* PIN code → city/state lookup (India Post's public API), called by the server and cached */
  pincodeApi: env.PINCODE_API || "https://api.postalpincode.in/pincode/",
  /* public site address, used for invoice links in emails, e.g. https://example.com/ */
  siteUrl: env.SITE_URL || "",
  orderLimit: +env.ORDER_LIMIT || 20,
  /* per client IP, per 10 minutes */
  enquiryLimit: +env.ENQUIRY_LIMIT || 10,
  uploadLimit: +env.UPLOAD_LIMIT || 30,
  logoMaxBytes: 5e6,
  /* logos never used in an enquiry are deleted after this many days */
  logoKeepDays: +env.LOGO_KEEP_DAYS || 30,
};
