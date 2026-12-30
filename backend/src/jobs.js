// The shop's timed work. Every job may run twice, or at the same time as another copy, without harm (test/mysql.test.js).
// While the site is awake server.js runs them; cPanel may put it to sleep, so a cron job runs scripts/jobs.js as well.
import crypto from "node:crypto";
import { db } from "./core.js";
import { expireCheckouts } from "./checkout.js";
import { tellIndexNow } from "./indexNow.js";
import { lowStock } from "./lowStock.js";
import { autoProgress, expireUnpaid } from "./orders.js";
import { purgeOtps } from "./otp.js";

export const purgeSessions = () => db.session.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 864e5) } } });
export async function runJobs(list = { autoProgress, expireUnpaid, expireCheckouts, purgeOtps, purgeSessions, lowStock, tellIndexNow }) {
  const failed = [];
  for (const [name, job] of Object.entries(list)) { try { await job(); } catch (e) { failed.push(name); console.error(name, e.message); } }
  return failed;
}
/* GET_LOCK names are shared by every database on the server (test shop and live shop on one cPanel MariaDB would block each other's
   cron jobs and nightly backup), so the name carries a short code of this shop's own database. At most 64 characters. */
export const lockName = (name, url = process.env.DATABASE_URL || "") => {
  let at = ""; try { const u = new URL(url); at = u.host + u.pathname; } catch { /* no address: one shared name */ }
  return `papyron:${crypto.createHash("sha1").update(at).digest("hex").slice(0, 12)}:${name}`.slice(0, 64);
};
/* only one copy at a time across all processes; the database frees the lock by itself if a copy dies */
export async function alone(name, work) {
  return db.$transaction(async tx => {
    const [r] = await tx.$queryRaw`SELECT GET_LOCK(${lockName(name)}, 0) AS got`;
    if (Number(r.got) !== 1) return { skipped: true };
    try { return { result: await work() }; } finally { await tx.$queryRaw`SELECT RELEASE_LOCK(${lockName(name)}) AS done`; }
  }, { timeout: 30 * 6e4, maxWait: 15e3 });
}
