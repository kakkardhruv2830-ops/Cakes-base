// Keeps the shop small on a shared server: how much heavy work at once, how many database connections, how timed jobs run,
// and how many requests one address may make. No imports from the shop itself, so every file can use it.
import { rateLimit } from "express-rate-limit";

/* Heavy work waits in a short line. When the line is full the visitor is asked to try again, so memory can't run out. */
export function queue({ atOnce = 1, waiting = 8 } = {}) {
  let busy = 0; const line = [];
  return async work => {
    if (busy >= atOnce) {
      if (line.length >= waiting) throw Object.assign(new Error("Many files are being prepared right now. Please try again in a minute."), { status: 503, retryAfter: 30 });
      await new Promise(go => line.push(go));      // the place is handed over, so busy stays as it is
    } else busy++;
    try { return await work(); } finally { const go = line.shift(); if (go) go(); else busy--; }
  };
}

/* setInterval that skips a turn while the last one is still running (a slow database would otherwise pile them up). Returns a way to stop. */
export function every(ms, job, name, log = (n, e) => console.error(n, e.message)) {
  let running = false;
  const t = setInterval(async () => { if (running) return; running = true; try { await job(); } catch (e) { log(name, e); } finally { running = false; } }, ms);
  return () => clearInterval(t);
}

/* Without a number Prisma opens 2 connections per processor core + 1, for every copy of the shop. On a large shared server that is
   far more than one account may use. A number written in DATABASE_URL always wins. */
export function withPoolLimit(url, n = 5) {
  if (!url || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=${n}`;
}

/* One address asking without end (a script, a copying robot). Far above what a person or a search engine does, because many phones
   can share one address. Only pages and answers the shop has to work out are counted, not files. REQUESTS_PER_MINUTE=0 switches it off. */
export function requestLimit(max = +(process.env.REQUESTS_PER_MINUTE ?? 1200)) {
  if (!max) return (_req, _res, next) => next();
  const own = rateLimit({ windowMs: 6e4, limit: max, standardHeaders: false, legacyHeaders: false, message: { error: "Too many requests from this connection. Please wait a minute and try again." } });
  return (req, res, next) => (req.ip ? own(req, res, next) : next());
}
