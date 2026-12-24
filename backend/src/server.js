// PAPYRON storefront API server.
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { db, HttpError, isProd, PUBLIC_URL } from "./core.js";
import { shop } from "./routes/shop.js";
import { admin, UPLOAD_DIR } from "./routes/admin.js";
import { payments, razorpayWebhook } from "./payments.js";
import { autoProgress, expireUnpaid } from "./orders.js";
import { purgeOtps } from "./otp.js";
import { reloadMail } from "./mail.js";
import { restoreImages } from "./settingImages.js";
import { scheduleBackups } from "./backup.js";
import { checkout, paymentWebhook } from "./routes/checkout.js";
import { customize, customizeAdmin } from "./routes/customize.js";
import { expireCheckouts } from "./checkout.js";
import { activeProvider } from "./payment/providers.js";

const app = express();
/* who may tell us the visitor's address: the Vite dev proxy on this machine; on Render, its private network and Cloudflare in front of it */
const CLOUDFLARE = "173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32".split(" ");
app.set("trust proxy", process.env.RENDER ? ["loopback", "linklocal", "uniquelocal", ...CLOUDFLARE] : "loopback");
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "same-site" } }));

app.post("/api/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "1mb" }), razorpayWebhook);
/* payment-provider notifications: raw body for signature checks, no session, no Origin check */
app.post("/api/payments/webhook/:provider", express.raw({ type: "*/*", limit: "1mb" }), paymentWebhook);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

/* CSRF defence: state-changing API calls must come from our own site (Origin check) and,
   with SameSite=Lax cookies, can't be sent by other sites' forms with credentials. */
const allowed = new Set([PUBLIC_URL, "http://127.0.0.1:5173", "http://localhost:5173", ...(process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean)]);
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  const self = `${req.protocol}://${req.get("host")}`;
  if (origin && !allowed.has(origin) && origin !== self) return res.status(403).json({ error: "Request blocked (unknown origin)." });
  if (!origin && !req.is("application/json") && !req.is("multipart/form-data")) return res.status(403).json({ error: "Request blocked." });
  next();
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/admin", customizeAdmin);
app.use("/api/admin", admin);
app.use("/api/payments", payments);
app.use("/api", customize);
app.use("/api", shop);
app.use("/api", checkout);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true, fallthrough: false, setHeaders: r => r.set("X-Content-Type-Options", "nosniff") }));

/* production: serve the built site; /admin/* gets the same app (it switches to the admin panel) */
const dist = path.resolve(import.meta.dirname, "../../frontend/dist");
if (existsSync(dist)) {
  app.use(express.static(dist, { index: "index.html" }));
  app.use("/admin", express.static(dist, { index: false }));
  /* the page's own files have relative addresses ("./static/…"): point them at the site root, or /admin/settings/email would look in /admin/settings/static/ */
  app.get(/^\/admin(\/.*)?$/, (_req, res) => res.type("html").set("Cache-Control", "no-cache").send(readFileSync(path.join(dist, "index.html"), "utf8").replace(/(src|href)="(?:\.\/)?(static|assets)\//g, '$1="/$2/')));
}

// errors → JSON with a readable message
app.use((err, req, res, _next) => {
  if (err?.code === "LIMIT_FILE_SIZE") err = new HttpError(400, "That file is over 8 MB.");
  if (err?.code === "LIMIT_FILE_COUNT" || err?.code === "LIMIT_UNEXPECTED_FILE") err = new HttpError(400, "Too many files at once (up to 10).");
  if (err?.type === "entity.parse.failed") err = new HttpError(400, "The request could not be read.");
  const status = err.status || 500;
  if (status >= 500) console.error(req.method, req.originalUrl, err);
  res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? "Something went wrong on our side. Please try again." : err.message, ...(err.extra || {}) });
});

await reloadMail();
await restoreImages().catch(e => console.error("restoreImages", e.message));
scheduleBackups();
const port = +(process.env.PORT || 4310);
const host = process.env.HOST || "127.0.0.1";   // 0.0.0.0 on a hosting service
app.listen(port, host, () => {
  console.log(`PAPYRON API on http://${host}:${port} (${isProd ? "production" : "development"})`);
  const p = activeProvider();
  console.log(p ? `Payments: ${p.label}${p.testMode ? " — TEST MODE, simulated payments only" : ""}` : "Payments: not configured (customers see \"Payment service is not configured yet\")");
});
setInterval(() => { autoProgress().catch(e => console.error("autoProgress", e.message)); }, 1e4);
setInterval(() => { expireUnpaid().catch(e => console.error("expireUnpaid", e.message)); purgeOtps().catch(() => {}); expireCheckouts().catch(() => {}); }, 15 * 6e4);
process.on("SIGINT", async () => { await db.$disconnect(); process.exit(0); });
