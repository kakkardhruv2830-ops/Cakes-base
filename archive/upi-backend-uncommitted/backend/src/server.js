/* Entry point: npm start (or npm run dev to restart on changes). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* load backend/.env if present, before the settings are read */
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const { config } = await import("./config.js");
const { openDb } = await import("./db.js");
const { makeNotifier } = await import("./notify.js");
const { createApp } = await import("./app.js");
const { cleanupLogos } = await import("./cleanup.js");

const db = openDb(config.dataDir);
const notifier = makeNotifier(config);
const { makeUpi } = await import("./upi.js");
const upi = makeUpi(config.upi);
const app = createApp({ db, config, notifier, upi });

cleanupLogos(db, config);
setInterval(() => cleanupLogos(db, config), 24 * 3600e3).unref();

const server = app.listen(config.port, config.host, () => {
  console.log(`API on http://${config.host}:${config.port}/api`);
  console.log(`  email notifications: ${notifier.enabled ? "on → " + config.notifyTo.join(", ") : "off (set SMTP_* and NOTIFY_TO)"}`);
  console.log(`  UPI QR payment:      ${upi.enabled ? `on → ${upi.vpa}` : config.upi.vpa ? `off (UPI_ID "${config.upi.vpa}" does not look like a UPI ID)` : "off (set UPI_ID)"}`);
  console.log(`  customer login:      ${notifier.customerMail ? "codes sent by email" : "TEST MODE — codes are printed here, not emailed (set SMTP_*)"}`);
  if (config.devAnyOtp && !notifier.customerMail && !config.production) console.log("  WARNING:             DEV_ANY_OTP=1 — ANY 6-digit code logs in. Local testing only.");
  console.log(`  owner inbox API:     ${config.adminToken.length >= 16 ? "on" : "off (set ADMIN_TOKEN, 16+ characters)"}`);
  if (config.serveFrontend) console.log(`  website:             ${fs.existsSync(path.join(config.frontendDist, "index.html")) ? "serving " + config.frontendDist : "not built yet (npm run build in ../frontend)"}`);
});
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
