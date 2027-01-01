// What the server log needs to explain a bad moment: slow answers, much memory, start and stop. No customer data is written.
//   SLOW_REQUEST_MS   answers slower than this get one line (default 3000; 0 = off)
//   MEMORY_WARN_MB    one line, at most every 15 minutes, while the shop uses more memory than this (default 400; 0 = off)
import { db } from "./core.js";
import { every } from "./limits.js";

const SLOW = +(process.env.SLOW_REQUEST_MS ?? 3000), MEMORY = +(process.env.MEMORY_WARN_MB ?? 400);
export const memoryMb = () => Math.round(process.memoryUsage.rss() / 1048576);
/* the address without its question part, and without long codes (designs, payments) */
const shown = req => req.originalUrl.split("?")[0].split("/").map(s => (s.length >= 16 && !/^[a-z]+(-[a-z0-9]+)*$/.test(s) || /^[a-z0-9]{24,}$/.test(s) ? "…" : s)).join("/").slice(0, 160);
export function slowAnswers(req, res, next) {
  if (!SLOW) return next();
  const at = performance.now();
  res.once("close", () => { const ms = Math.round(performance.now() - at); if (ms >= SLOW) console.warn(`slow answer ${ms} ms: ${req.method} ${shown(req)} ${res.writableFinished ? res.statusCode : "left early"} (memory ${memoryMb()} MB)`); });
  next();
}
let told = 0;
export const watchMemory = () => every(6e4, () => { const mb = memoryMb(); if (MEMORY && mb > MEMORY && Date.now() - told > 15 * 6e4) { told = Date.now(); console.warn(`memory ${mb} MB (process ${process.pid})`); } }, "memory");

/* GET /api/health/db: does the database answer? Asked at most every 5 seconds, however often the address is opened. */
let last = { at: 0, ok: null };
export function dbHealth(_req, res) {
  if (Date.now() - last.at > 5000) {
    let t; const late = new Promise((_ok, no) => { t = setTimeout(() => no(new Error("no answer in 3 seconds")), 3000); });
    last = { at: Date.now(), ok: Promise.race([db.$queryRaw`SELECT 1`, late]).then(() => true, e => { console.error("database health:", e.message.trim().split("\n").pop()); return false; }).finally(() => clearTimeout(t)) };
  }
  last.ok.then(ok => res.status(ok ? 200 : 503).json({ ok }));
}
