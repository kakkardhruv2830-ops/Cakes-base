// Memory for public, unchanging answers (catalogue, prices, public settings, sitemap, page texts). Never for anything about a customer.
// One row in the database holds a version number. Every public request reads that one number; every change by an admin or
// to the stock raises it. So a change is visible on the next request, in every server process, and without any extra service.
//   PUBLIC_CACHE_SECONDS  how long an answer is kept at most, as a safety net (default 60; 0 = no memory)
import { db } from "./core.js";

const NAME = "public", TTL = 1000 * Math.max(0, +(process.env.PUBLIC_CACHE_SECONDS ?? 60) || 0), MAX = 200;
const kept = new Map(), n = { hits: 0, loads: 0 };

export async function version() { return (await db.cacheState.findUnique({ where: { name: NAME } }))?.version ?? 0; }
/* call after the change is saved. A failure is only logged: the change itself is done, and the time limit catches up. */
export async function changed() {
  try { await db.$executeRaw`INSERT INTO CacheState (name, version, updatedAt) VALUES (${NAME}, 1, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE version = version + 1, updatedAt = UTC_TIMESTAMP(3)`; }
  catch (e) { console.error("cache version", e.message); }
  kept.clear();
}
/* the version is read BEFORE the data, so an answer made during a change is replaced by the next request */
export async function cached(key, load) {
  if (!TTL) return load();
  const v = await version(), c = kept.get(key);
  if (c && c.v >= v && c.until > Date.now()) { n.hits++; return c.value; }
  n.loads++;
  const row = { v, until: Date.now() + TTL, value: load() };
  kept.delete(key); kept.set(key, row);
  while (kept.size > MAX) kept.delete(kept.keys().next().value);          // oldest first
  row.value.catch(() => { if (kept.get(key) === row) kept.delete(key); });
  return row.value;
}
export const cacheStats = () => ({ entries: kept.size, ...n, seconds: TTL / 1000 });

/* express: a public JSON answer. Browsers and a CDN may keep it but must ask each time whether it is still the same (then: 304, no body). */
export const sendPublic = (res, json) => res.set("Cache-Control", "public, no-cache").type("json").send(json);
/* express: every successful change made in the admin panel is visible before the admin gets the answer */
export function changesShow(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || req.path.startsWith("/auth") || req.path === "/seo/suggest") return next();
  const json = res.json.bind(res);
  res.json = body => { if (res.statusCode < 400) changed().finally(() => json(body)); else json(body); return res; };
  next();
}
