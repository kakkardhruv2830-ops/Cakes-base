// Helpers shared by the admin route files.
import multer from "multer";
import sharp from "sharp";
import crypto from "node:crypto";
import ExcelJS from "exceljs";
import path from "node:path";
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { bad, DATA_DIR, notFound } from "../core.js";
import { keepOriginal } from "../photos.js";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });

const csvCell = v => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
export const csv = rows => rows.map(r => r.map(csvCell).join(",")).join("\r\n");
export const sendCsv = (res, name, rows) => res.type("text/csv").set("Content-Disposition", `attachment; filename="${name}"`).send("﻿" + csv(rows));
/* sends the rows as Excel (.xlsx) when the request path ends in .xlsx, otherwise as CSV; "_inr" columns become real numbers */
export const sendRows = async (req, res, name, rows) => {
  if (!req.path.endsWith(".xlsx")) return sendCsv(res, name + ".csv", rows);
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Export"), [head, ...body] = rows;
  ws.addRow(head).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }];
  const money = head.map(x => /_inr$/.test(x));
  const link = head.map(x => /_link$/.test(x));
  for (const r of body) ws.addRow(r.map((v, i) => money[i] && v !== "" && v != null && !isNaN(v) ? Number(v) : link[i] && /^https?:\/\//.test(v) ? { text: "Open invoice", hyperlink: v } : v));
  head.forEach((x, i) => { const c = ws.getColumn(i + 1); if (money[i]) c.numFmt = "#,##0.00"; c.width = Math.min(40, Math.max(12, String(x).length + 3)); if (/_link$/.test(x)) c.font = { color: { argb: "FF0563C1" }, underline: true }; });
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").set("Content-Disposition", `attachment; filename="${name}.xlsx"`).send(Buffer.from(await wb.xlsx.writeBuffer()));
};
export const id = req => { const n = Number(req.params.id); if (!Number.isInteger(n)) throw notFound(); return n; };
/* ?page=&size= → what the database must skip and take */
export const paging = (q, def = 25) => { const size = [10, 20, 25, 50, 100].includes(+q.size) ? +q.size : def, page = Math.max(1, Math.trunc(+q.page) || 1); return { page, size, skip: (page - 1) * size, take: size }; };
export const paged = (p, total) => ({ total, page: p.page, size: p.size, pages: Math.max(1, Math.ceil(total / p.size)) });
export const paise = r => Math.round(Number(r) * 100);

/* ---------- Asia/Kolkata calendar (fixed +05:30, no daylight saving) ---------- */
const IST = 330 * 6e4;
export const istKey = d => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 10);
export const istDayStart = key => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d) - IST); };
export const istMonthStart = (d = new Date(), offset = 0) => { const x = new Date(d.getTime() + IST); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + offset, 1) - IST); };
export const todayKey = () => istKey(new Date());
const addDays = (key, n) => istKey(new Date(istDayStart(key).getTime() + n * 864e5 + 1));
/* range from ?range=today|7d|30d|month|lastmonth|custom (&from&to as YYYY-MM-DD, Indian dates) */
export function istRange(q, fallback = "30d") {
  const r = String(q.range || (q.from || q.to ? "custom" : fallback)), today = todayKey();
  let from, to, label;
  if (r === "today") { from = today; to = today; label = "Today"; }
  else if (r === "yesterday") { from = addDays(today, -1); to = from; label = "Yesterday"; }
  else if (r === "week") { const dow = (new Date(istDayStart(today).getTime() + 330 * 6e4).getUTCDay() + 6) % 7; from = addDays(today, -dow); to = today; label = "This week"; } /* Monday to today, IST */
  else if (r === "7d") { from = addDays(today, -6); to = today; label = "Last 7 days"; }
  else if (r === "month") { from = istKey(istMonthStart()); to = today; label = "This month"; }
  else if (r === "lastmonth") { from = istKey(istMonthStart(new Date(), -1)); to = istKey(new Date(istMonthStart().getTime() - 1)); label = "Last month"; }
  else if (r === "custom") {
    const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
    from = ok(q.from) ? q.from : addDays(today, -29); to = ok(q.to) ? q.to : today; label = "Custom range";
    if (from > to) throw bad("Please pick a valid date range.");
  } else { from = addDays(today, -29); to = today; label = "Last 30 days"; }
  return { key: r, label, fromKey: from, toKey: to, from: istDayStart(from), to: new Date(istDayStart(to).getTime() + 864e5 - 1) };
}
export function daysOf(r) { const out = []; for (let k = r.fromKey; k <= r.toKey && out.length < 400; k = addDays(k, 1)) out.push(k); return out; }

/* ---------- uploads: real images only, re-encoded (strips metadata, resizes for the web) ---------- */
export const memUpload = (files = 10) => multer({ storage: multer.memoryStorage(), limits: { fileSize: 8e6, files },
  fileFilter: (_r, f, cb) => cb(/^image\/(webp|png|jpeg)$/.test(f.mimetype) ? null : bad("Please upload WEBP, PNG or JPG images (max 8 MB)."), true) });
const name = ext => crypto.randomBytes(12).toString("hex") + ext;
/* kind: photo (webp ≤1600px) | logo (png ≤800px, keeps transparency; PDF-friendly) | favicon (png 64px square) | signature (png ≤600px) */
export async function saveImage(buf, kind = "photo", label = "") {
  let img, format;
  try { img = sharp(buf, { failOn: "error" }); const m = await img.metadata(); if (!m.width || !m.height) throw new Error(); format = m.format; } catch { throw bad("That file isn't a readable image."); }
  let out, ext;
  if (kind === "photo") { out = await img.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); ext = ".webp"; }
  else if (kind === "favicon") { out = await img.resize(64, 64, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(); ext = ".png"; }
  else { out = await img.rotate().resize({ width: kind === "logo" ? 800 : 600, height: 400, fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer(); ext = ".png"; }
  const file = label ? `${label.slice(0, 80)}-${name(ext).slice(-(ext.length + 8))}` : name(ext);   // image search reads the file name
  writeFileSync(path.join(UPLOAD_DIR, file), out);
  if (kind === "photo") keepOriginal("/uploads/" + file, buf, format === "jpeg" ? "jpg" : format);
  return "/uploads/" + file;
}
/* true = the picture has its own background (no see-through parts) */
export const isOpaque = async buf => (await sharp(buf).stats()).isOpaque;
export const removeUpload = url => { if (url?.startsWith("/uploads/")) { try { unlinkSync(path.join(UPLOAD_DIR, path.basename(url))); } catch { /* gone */ } } };
