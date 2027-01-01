// PAPYRON storefront API server.
import express from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import path from "node:path";
import { existsSync } from "node:fs";
import { db, HttpError, isProd, PUBLIC_URL } from "./core.js";
import { shop } from "./routes/shop.js";
import { admin, UPLOAD_DIR } from "./routes/admin.js";
import { payments, razorpayWebhook } from "./payments.js";
import { autoProgress, expireUnpaid } from "./orders.js";
import { purgeOtps } from "./otp.js";
import { reloadMail } from "./mail.js";
import { restoreImages } from "./settingImages.js";
import { listenOn, trustProxy } from "./hosting.js";
import { purgeSessions, runJobs } from "./jobs.js";
import { keyFile, tellIndexNow } from "./indexNow.js";
import { lowStock } from "./lowStock.js";
import { changesShow } from "./cache.js";
import { every, requestLimit } from "./limits.js";
import { dbHealth, memoryMb, slowAnswers, watchMemory } from "./watch.js";
import { IMG_DIR, photoFile, photosSoon } from "./photos.js";
import { DIST as dist, hidden, robots, servePage, sitemap } from "./pages.js";
import { feed } from "./feed.js";
import { checkout, paymentWebhook } from "./routes/checkout.js";
import { customize, customizeAdmin } from "./routes/customize.js";
import { expireCheckouts } from "./checkout.js";
import { activeProvider } from "./payment/providers.js";

const app = express();
app.set("trust proxy", trustProxy());
app.disable("x-powered-by");
/* Content security policy. CSP_MODE=enforce blocks what is not listed; anything else only reports it (default), so a missed address can't break
   the shop. Reports arrive at /api/csp-report and show in the server log. Cashfree's script and payment pages are the only outside addresses. */
/* Google Analytics is loaded by the shop only with the visitor's consent (frontend/src/analytics.js) */
const GA = ["https://www.googletagmanager.com", "https://*.google-analytics.com", "https://*.analytics.google.com"];
const CASHFREE = ["https://sdk.cashfree.com", "https://*.cashfree.com"];
app.use(helmet({
  crossOriginResourcePolicy: { policy: "same-site" },
  contentSecurityPolicy: { reportOnly: process.env.CSP_MODE !== "enforce", useDefaults: false, directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", ...CASHFREE, GA[0]], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:", "blob:", "https:"], fontSrc: ["'self'", "data:"],
    mediaSrc: ["'self'", "blob:"], connectSrc: ["'self'", ...CASHFREE, ...GA], frameSrc: CASHFREE, objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'", ...CASHFREE],
    frameAncestors: ["'self'"], reportUri: ["/api/csp-report"] } },
}));
/* one address for the shop: www.… moves to the real one (the other way round when PUBLIC_URL itself has www) */
const home = new URL(PUBLIC_URL), twin = home.host.startsWith("www.") ? home.host.slice(4) : "www." + home.host;
if (isProd) app.use((req, res, next) => (["GET", "HEAD"].includes(req.method) && req.get("host")?.toLowerCase() === twin ? res.set("Cache-Control", "public, max-age=3600").redirect(301, home.origin + (req.originalUrl.startsWith("/") ? req.originalUrl : "/")) : next()));
app.use(slowAnswers);
app.use(compression());                 // Brotli or gzip for text; photos and videos are compressed already
/* answers of the API are private unless a route says otherwise */
app.use("/api", (_req, res, next) => { res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }); next(); });
/* a test copy stays out of search altogether */
if (hidden()) app.use((_req, res, next) => { res.set("X-Robots-Tag", "noindex"); next(); });

/* what the browser reports about the policy: one short line each in the log, nothing stored */
app.post("/api/csp-report", rateLimit({ windowMs: 15 * 6e4, limit: 30, standardHeaders: false, legacyHeaders: false, handler: (_q, r) => r.status(204).end() }),
  express.json({ type: ["application/csp-report", "application/reports+json", "application/json"], limit: "8kb" }), (req, res) => {
    const r = req.body?.["csp-report"] || (Array.isArray(req.body) ? req.body[0]?.body : null) || {}, short = v => String(v || "").replace(/[?#].*$/, "").slice(0, 120);
    console.warn(`csp: ${short(r["violated-directive"] || r.effectiveDirective)} blocked ${short(r["blocked-uri"] || r.blockedURL)} on ${short(r["document-uri"] || r.documentURL)}`);
    res.status(204).end();
  });
app.post("/api/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "1mb" }), razorpayWebhook);
/* payment-provider notifications: raw body for signature checks, no session, no Origin check */
app.post("/api/payments/webhook/:provider", express.raw({ type: "*/*", limit: "1mb" }), paymentWebhook);
/* health checks and payment messages come before the general limit; files are not counted at all */
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/health/db", dbHealth);
const perMinute = requestLimit();
app.use("/api", perMinute);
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

app.use("/api/admin", changesShow);
app.use("/api/admin", customizeAdmin);
app.use("/api/admin", admin);
app.use("/api/payments", payments);
app.use("/api", customize);
app.use("/api", shop);
app.use("/api", checkout);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true, fallthrough: false, setHeaders: r => r.set("X-Content-Type-Options", "nosniff") }));
app.get(/^\/photo\/([\w-]+)\/[\w-]+\.webp$/, photoFile);
/* smaller copies of the photos: the name changes with the picture, so they can be kept for good */
app.use("/img", express.static(IMG_DIR, { maxAge: "1y", immutable: true, fallthrough: false, index: false }));

/* production: serve the built site; /admin/* gets the same app (it switches to the admin panel) */
if (existsSync(dist)) {
  /* files in static/ carry a fingerprint in their name, so they never change; the others are asked about again after a day */
  app.use(["/static", "/admin/static"], express.static(path.join(dist, "static"), { index: false, immutable: true, maxAge: "1y", fallthrough: false }));
  /* redirect: false, or /admin would be sent to /admin/ here and back again by pages.js */
  const files = { index: false, redirect: false, setHeaders: (res, f) => res.set("Cache-Control", /\.html$/.test(f) ? "no-cache" : /container-animation[\\/]/.test(f) ? "public, max-age=604800, stale-while-revalidate=2592000" /* the hero animation: many files that hardly ever change */ : "public, max-age=86400, stale-while-revalidate=604800") };
  app.get("/robots.txt", robots);
  app.get(/^\/([a-f0-9]{32})\.txt$/, keyFile);
  app.get("/sitemap.xml", sitemap);
  app.get("/feeds/google.xml", feed);
  /* index.html itself is never sent as a file: every page gets its own title and content (pages.js) */
  const file = express.static(dist, files);
  for (const at of ["/", "/admin"]) app.use(at, (req, res, next) => (req.path === "/index.html" ? next() : file(req, res, next)));
  app.use(perMinute, servePage);
}

// errors → JSON with a readable message
app.use((err, req, res, _next) => {
  if (err?.code === "LIMIT_FILE_SIZE") err = new HttpError(400, "That file is over 8 MB.");
  if (err?.code === "LIMIT_FILE_COUNT" || err?.code === "LIMIT_UNEXPECTED_FILE") err = new HttpError(400, "Too many files at once (up to 10).");
  if (err?.type === "entity.parse.failed") err = new HttpError(400, "The request could not be read.");
  const status = err.status || 500; res.set("Cache-Control", "no-store");
  if (err.retryAfter) { res.set("Retry-After", String(err.retryAfter)); err = new HttpError(status, err.message); console.warn("busy:", req.method, req.path); }
  else if (status >= 500) console.error(req.method, req.originalUrl, err);
  res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? "Something went wrong on our side. Please try again." : err.message, ...(err.extra || {}) });
});

/* The database may be away for a moment (a restart of the server). The shop starts all the same and tries again: if it stopped here,
   the host would start a new copy for every visitor, which keeps a struggling server busy. */
const prepare = async () => { await reloadMail(); await restoreImages().catch(e => console.error("restoreImages", e.message)); };
await prepare().catch(e => {
  console.error("The database does not answer yet:", e.message.trim().split("\n").pop());
  const stopTrying = every(5000, async () => { await prepare(); stopTrying(); console.log("The database answers again."); }, "start", () => {});
});
const at = listenOn();
const server = app.listen(...at, () => {
  console.log(`PAPYRON API on ${at.length > 1 ? `http://${at[1]}:${at[0]}` : at[0]} (${isProd ? "production" : "development"}), process ${process.pid}, memory ${memoryMb()} MB`);
  const p = activeProvider();
  console.log(p ? `Payments: ${p.label}${p.testMode ? " — TEST MODE, simulated payments only" : ""}` : "Payments: not configured (customers see \"Payment service is not configured yet\")");
});
every(1e4, autoProgress, "autoProgress");
every(6e4, lowStock, "lowStock");
/* old photos without copies, and copies lost with the disk. PHOTO_JOBS=0 leaves this to the cron job. */
if (process.env.PHOTO_JOBS !== "0") { setTimeout(() => photosSoon(), 15e3).unref(); setInterval(() => photosSoon(), 15 * 6e4).unref(); }
every(15 * 6e4, () => runJobs({ expireUnpaid, expireCheckouts, purgeOtps, purgeSessions, tellIndexNow }), "jobs");
watchMemory();

/* The host stops the shop (restart, update, no visitors): no new visitors, but what is under way is finished first, for 10 seconds at most. */
let stopping = false;
async function stop(signal) {
  if (stopping) return; stopping = true;
  console.log(`stopping (${signal}), process ${process.pid}, memory ${memoryMb()} MB, up ${Math.round(process.uptime() / 60)} min`);
  setTimeout(() => process.exit(0), 1e4).unref();
  await new Promise(done => { server.close(done); server.closeIdleConnections(); });
  await db.$disconnect().catch(() => {}); process.exit(0);
}
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => stop(s));
