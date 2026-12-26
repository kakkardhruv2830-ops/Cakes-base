// The shop's timed work. Every job may run twice, or at the same time as another copy, without harm (test/mysql.test.js).
// While the site is awake server.js runs them; cPanel may put it to sleep, so a cron job runs scripts/jobs.js as well.
import { db } from "./core.js";
import { expireCheckouts } from "./checkout.js";
import { autoProgress, expireUnpaid } from "./orders.js";
import { purgeOtps } from "./otp.js";

export const purgeSessions = () => db.session.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 864e5) } } });
export async function runJobs(list = { autoProgress, expireUnpaid, expireCheckouts, purgeOtps, purgeSessions }) {
  const failed = [];
  for (const [name, job] of Object.entries(list)) { try { await job(); } catch (e) { failed.push(name); console.error(name, e.message); } }
  return failed;
}
/* only one copy at a time across all processes; the database frees the lock by itself if a copy dies */
export async function alone(name, work) {
  return db.$transaction(async tx => {
    const [r] = await tx.$queryRaw`SELECT GET_LOCK(${"papyron:" + name}, 0) AS got`;
    if (Number(r.got) !== 1) return { skipped: true };
    try { return { result: await work() }; } finally { await tx.$queryRaw`SELECT RELEASE_LOCK(${"papyron:" + name}) AS done`; }
  }, { timeout: 30 * 6e4, maxWait: 15e3 });
}
