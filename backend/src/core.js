// Shared helpers: database client, errors, settings, counters, activity log.
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import path from "node:path";
import { changed } from "./cache.js";
import { withPoolLimit } from "./limits.js";

/* the stored invoice PDF is large: it is never read along with an order or a list, only by invoicePdf() */
export const db = new PrismaClient({ ...(process.env.DATABASE_URL ? { datasourceUrl: withPoolLimit(process.env.DATABASE_URL) } : {}), omit: { invoice: { pdf: true } }, log: [{ emit: "event", level: "query" }] });
/* slow questions go to the server log, without any customer data (the values are left out). SLOW_QUERY_MS=0 switches this off. */
const SLOW = +(process.env.SLOW_QUERY_MS ?? 500);
if (SLOW) db.$on("query", e => { if (e.duration >= SLOW) console.warn(`slow query ${e.duration} ms: ${e.query.slice(0, 300)}`); });
/* Every transaction goes through here. READ COMMITTED: each step sees what others have already saved (as on PostgreSQL), and MySQL
   locks less. When two requests block each other MySQL cancels one; that one is simply run again.
   work = async tx => …, or () => [queries] for a plain batch. It may run more than once: no emails or files inside. */
const clash = e => e?.code === "P2034" || ["1213", "1205"].includes(String(e?.meta?.code)) || /deadlock|write conflict/i.test(e?.message || "");
const stock = new WeakSet();
/* call inside a transaction that changes stock: visitors see the new number as soon as it is saved */
export const stockChanged = tx => stock.add(tx);
export async function transact(work, client = db) {
  const o = { isolationLevel: "ReadCommitted" };
  let last;
  for (let i = 0; ; i++) {
    try { const r = await (work.length ? client.$transaction(tx => { last = tx; return work(tx); }, { ...o, timeout: 20e3, maxWait: 15e3 }) : client.$transaction(work(), o)); if (last && stock.has(last)) await changed(); return r; }
    catch (e) { if (i >= 5 || !clash(e)) throw e; await new Promise(r => setTimeout(r, 25 * 2 ** i + Math.random() * 50)); }
  }
}
/* the order's current row, locked until the transaction ends: two admins (or a double click) take turns */
export async function lockOrder(tx, id) {
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
  return tx.order.findUnique({ where: { id } });
}
export const isProd = process.env.NODE_ENV === "production";
export const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "http://127.0.0.1:5173").replace(/\/$/, "");

/* uploaded photos and customer artwork: DATA_DIR = a permanent disk on the host; default = the backend folder */
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(import.meta.dirname, ".."));

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const notFound = (msg = "Not found") => new HttpError(404, msg);

/* wraps async route handlers (Express 5 already forwards rejections; kept for clarity) */
export const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* zod parse → 400 with the first readable message */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw bad(i.message && !/^Invalid input/.test(i.message) ? i.message : `Please check ${i.path.join(".") || "the form"}`, { field: i.path.join(".") });
  }
  return r.data;
}

export const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = () => crypto.randomBytes(32).toString("base64url");

const DEFAULTS = {};
export async function getSetting(key) {
  const s = await db.setting.findUnique({ where: { key } });
  return s ? JSON.parse(s.value) : DEFAULTS[key] ?? null;
}
export async function setSetting(key, value) {
  await db.setting.upsert({ where: { key }, update: { value: JSON.stringify(value) }, create: { key, value: JSON.stringify(value) } });
}

/* sequential numbers (orders, invoices) — call inside a transaction so numbers never repeat or skip */
export async function nextNumber(tx, name) {
  const c = await tx.counter.upsert({ where: { name }, update: { value: { increment: 1 } }, create: { name, value: 1 } });
  return c.value;
}

/* Indian financial year label for a date, e.g. 2026-27 */
export function finYear(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export async function logActivity(req, action, entity = "", entityId = "", details = "") {
  try {
    await db.adminActivityLog.create({ data: { adminId: req.user?.id ?? null, action, entity, entityId: String(entityId), details: typeof details === "string" ? details : JSON.stringify(details), ip: req.ip || "" } });
  } catch (e) { console.error("activity log failed", e.message); }
}

export const rupees = p => (p / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
