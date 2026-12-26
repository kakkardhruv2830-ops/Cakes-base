// For cron.  Every 5 minutes: npm run jobs      Once a night: npm run jobs -- --backup
// In cPanel use the full command from docs/CPANEL-DEPLOY.md. Prints nothing when all is well, so cron sends no email.
import { existsSync } from "node:fs";
const env = new URL("../.env", import.meta.url); if (existsSync(env)) process.loadEnvFile(env);
const { alone, runJobs } = await import("../src/jobs.js"), { db } = await import("../src/core.js"), { reloadMail } = await import("../src/mail.js");
try {
  await reloadMail();
  if (process.argv.includes("--backup")) await alone("backup", async () => (await import("../src/backup.js")).backupNow("daily"));
  else { const r = await alone("jobs", () => runJobs()); if (r.result?.length) process.exitCode = 1; await (await import("../src/photos.js")).photoWork({ minutes: 4 }); }
} catch (e) { console.error("jobs:", e.message); process.exitCode = 1; }
finally { await db.$disconnect(); }
