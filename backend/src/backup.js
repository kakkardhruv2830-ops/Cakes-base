// Backups: the MySQL database, uploaded photos and private customer files in one encrypted file in DATA_DIR/backups.
// Made by the daily cron job (`npm run jobs -- --backup`) or Admin → Settings → Activity & Backups. The newest BACKUP_KEEP (14) stay.
// BACKUP_KEY encrypts them (AES-256-GCM): keep a copy of it away from the server, without it no backup can be opened.
// Put one back with `npm run backup:restore`. Needs mysqldump / mysql (MYSQL_BIN = their folder when they are not on the PATH).
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DATA_DIR, HttpError } from "./core.js";

export const BACKUP_DIR = path.join(DATA_DIR, "backups");
const MAGIC = Buffer.from("PAPB1"), HEAD = MAGIC.length + 16 + 12, EXT = ".papb";
const keyOf = (secret, salt) => crypto.scryptSync(secret, salt, 32);
const bin = n => (process.env.MYSQL_BIN ? path.join(process.env.MYSQL_BIN, n) : n);

export function listBackups() {
  if (!existsSync(BACKUP_DIR)) return [];
  return readdirSync(BACKUP_DIR).filter(f => f.endsWith(EXT)).map(f => { const s = statSync(path.join(BACKUP_DIR, f)); return { name: f, size: s.size, at: s.mtime }; }).sort((a, b) => b.at - a.at || b.name.localeCompare(a.name));
}

/* runs a program; its output may be streamed on, its input may come from a file */
function run(cmd, args, { cwd, out, input } = {}) {
  const p = spawn(cmd, args, { cwd, stdio: [input ? "pipe" : "ignore", out ? "pipe" : "ignore", "pipe"], windowsHide: true });
  let err = ""; p.stderr.on("data", d => { if (err.length < 2000) err += d; });
  const end = new Promise((ok, no) => { p.on("error", e => no(new Error(e.code === "ENOENT" ? `${path.basename(cmd)} was not found on this server` : e.message))); p.on("close", c => (c ? no(new Error(`${path.basename(cmd)} failed: ${err.trim().slice(0, 300)}`)) : ok())); });
  const jobs = [end]; if (out) jobs.push(pipeline(p.stdout, ...out)); if (input) jobs.push(pipeline(createReadStream(input), p.stdin));
  return Promise.all(jobs);
}
/* the password goes in a private file, never on the command line (other users of a shared server can see those) */
function login(dir, url) {
  const u = new URL(url), f = path.join(dir, "login.cnf"), q = s => `"${decodeURIComponent(s).replace(/(["\\])/g, "\\$1")}"`;
  const socket = u.searchParams.get("socket");
  writeFileSync(f, `[client]\nuser=${q(u.username)}\npassword=${q(u.password)}\n${socket ? `socket=${q(socket)}` : `host=${u.hostname}\nport=${u.port || 3306}`}\n`, { mode: 0o600 });
  return [`--defaults-extra-file=${f}`, decodeURIComponent(u.pathname.slice(1))];
}

export async function backupNow(tag = "auto") {
  const secret = process.env.BACKUP_KEY || "";
  if (secret.length < 32) throw new HttpError(400, "Backups are not set up on this server yet: BACKUP_KEY is missing.");
  mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const tmp = mkdtempSync(path.join(BACKUP_DIR, ".tmp-")), name = `papyron-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}-${tag}${EXT}`;
  try {
    const [auth, database] = login(tmp, process.env.DATABASE_URL);
    /* one consistent moment, without locking the shop */
    await run(bin("mysqldump"), [auth, "--single-transaction", "--skip-lock-tables", "--no-tablespaces", "--hex-blob", "--default-character-set=utf8mb4", database], { out: [createWriteStream(path.join(tmp, "db.sql"), { mode: 0o600 })] });
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyOf(secret, salt), iv), part = path.join(tmp, "part");
    const head = Buffer.concat([MAGIC, salt, iv]); let started = false;
    const wrap = new Transform({ transform(d, _e, cb) { if (!started) { started = true; this.push(head); } cb(null, d); }, flush(cb) { cb(null, c.getAuthTag()); } });
    const folders = ["uploads", "private"].filter(d => existsSync(path.join(DATA_DIR, d)));
    await run("tar", ["-czf", "-", "-C", tmp, "db.sql", ...(folders.length ? ["-C", DATA_DIR, ...folders] : [])], { out: [c, wrap, createWriteStream(part, { mode: 0o600 })] });
    renameSync(part, path.join(BACKUP_DIR, name));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  for (const old of listBackups().slice(Math.max(1, +(process.env.BACKUP_KEEP || 14)))) { try { unlinkSync(path.join(BACKUP_DIR, old.name)); } catch { /* ignore */ } }
  return listBackups().find(b => b.name === name);
}

/* the opened parts of a backup: how to decrypt it and where its content ends */
function opened(file, key) {
  const size = statSync(file).size, head = Buffer.alloc(HEAD), tag = Buffer.alloc(16), fd = openSync(file, "r");
  readSync(fd, head, 0, HEAD, 0); readSync(fd, tag, 0, 16, size - 16); closeSync(fd);
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("This is not a PAPYRON backup file.");
  const d = crypto.createDecipheriv("aes-256-gcm", keyOf(key, head.subarray(MAGIC.length, MAGIC.length + 16)), head.subarray(HEAD - 12)); d.setAuthTag(tag);
  return { d, end: size - 17 };
}
/* is this backup good? Decrypts all of it (every byte is checked), and reads the database inside: it must be complete and hold every
   table of the present database. Writes nothing to the disk, so no customer data is left lying about. */
export async function checkBackup(file, key = process.env.BACKUP_KEY || "") {
  const { d, end } = opened(file, key), p = spawn("tar", ["-xzOf", "-", "db.sql"], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }), tables = new Set(); let rest = "", tail = "", bytes = 0;
  const read = (async () => { for await (const b of p.stdout) { bytes += b.length; const s = rest + b.toString("latin1"), l = s.split("\n"); rest = l.pop().slice(0, 200); for (const x of l) { const m = /^CREATE TABLE `([^`]+)`/.exec(x); if (m) tables.add(m[1]); } tail = (tail + b.toString("latin1").slice(-300)).slice(-300); } })();
  const done = new Promise((ok, no) => { p.on("error", no); p.on("close", c => (c ? no(new Error("tar")) : ok())); });
  try { await Promise.all([pipeline(createReadStream(file, { start: HEAD, end }), d, p.stdin), read, done]); }
  catch { throw new Error("This backup is damaged or the BACKUP_KEY is wrong."); }
  if (!/-- Dump completed/.test(tail)) throw new Error("The database in this backup is not complete.");
  const { db } = await import("./core.js"), missing = (await db.$queryRaw`SELECT TABLE_NAME AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`).map(r => r.n).filter(n => !tables.has(n));
  if (missing.length) throw new Error(`These tables are not in the backup: ${missing.join(", ")}`);
  return { tables: tables.size, bytes };
}

/* opens a backup into a new folder and, with url, loads its database into that EMPTY database */
export async function restoreBackup(file, { folder, url, key = process.env.BACKUP_KEY || "" }) {
  if (existsSync(folder) && readdirSync(folder).length) throw new Error("The restore folder is not empty.");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const { d, end } = opened(file, key);
  const tar = path.join(folder, "backup.tar.gz");
  /* checked in full before anything is unpacked */
  try { await pipeline(createReadStream(file, { start: HEAD, end }), d, createWriteStream(tar, { mode: 0o600 })); }
  catch { rmSync(tar, { force: true }); throw new Error("This backup is damaged or the BACKUP_KEY is wrong."); }
  await run("tar", ["-xzf", "backup.tar.gz"], { cwd: folder }); rmSync(tar);
  if (!url) return;
  const { PrismaClient } = await import("@prisma/client"), db = new PrismaClient({ datasourceUrl: url });
  try { if (Number((await db.$queryRaw`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`)[0].n)) throw new Error("That database is not empty. Restore into a new one."); } finally { await db.$disconnect(); }
  const tmp = mkdtempSync(path.join(folder, ".tmp-"));
  try { const [auth, database] = login(tmp, url); await run(bin("mysql"), [auth, "--default-character-set=utf8mb4", database], { input: path.join(folder, "db.sql") }); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
