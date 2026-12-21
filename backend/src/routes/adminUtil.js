// Helpers shared by the admin route files.
import multer from "multer";
import sharp from "sharp";
import crypto from "node:crypto";
import path from "node:path";
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { bad, notFound } from "../core.js";

export const UPLOAD_DIR = path.resolve(import.meta.dirname, "../../uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });

const csvCell = v => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
export const csv = rows => rows.map(r => r.map(csvCell).join(",")).join("\r\n");
export const sendCsv = (res, name, rows) => res.type("text/csv").set("Content-Disposition", `attachment; filename="${name}"`).send("﻿" + csv(rows));
export const id = req => { const n = Number(req.params.id); if (!Number.isInteger(n)) throw notFound(); return n; };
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
export async function saveImage(buf, kind = "photo") {
  let img;
  try { img = sharp(buf, { failOn: "error" }); const m = await img.metadata(); if (!m.width || !m.height) throw new Error(); } catch { throw bad("That file isn't a readable image."); }
  let out, ext;
  if (kind === "photo") { out = await img.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); ext = ".webp"; }
  else if (kind === "favicon") { out = await img.resize(64, 64, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(); ext = ".png"; }
  else { out = await img.rotate().resize({ width: kind === "logo" ? 800 : 600, height: 400, fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer(); ext = ".png"; }
  const file = name(ext);
  writeFileSync(path.join(UPLOAD_DIR, file), out);
  return "/uploads/" + file;
}
export const removeUpload = url => { if (url?.startsWith("/uploads/")) { try { unlinkSync(path.join(UPLOAD_DIR, path.basename(url))); } catch { /* gone */ } } };
