// Database backups. SQLite (local/dev): a consistent copy with VACUUM INTO, daily at start-up and
// every 24 h, plus on demand from Admin → Settings. The newest 14 are kept in backend/backups/.
// For PostgreSQL in production use the host's managed backups or pg_dump (see README).
import path from "node:path";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { db } from "./core.js";

export const BACKUP_DIR = path.resolve(import.meta.dirname, "../backups");
const sqlite = () => (process.env.DATABASE_URL || "").startsWith("file:");
export function listBackups() {
  if (!existsSync(BACKUP_DIR)) return [];
  return readdirSync(BACKUP_DIR).filter(f => f.endsWith(".db")).map(f => { const s = statSync(path.join(BACKUP_DIR, f)); return { name: f, size: s.size, at: s.mtime }; }).sort((a, b) => b.at - a.at);
}
export async function backupNow(tag = "auto") {
  if (!sqlite()) throw new Error("Automatic backups here cover SQLite only. Use your PostgreSQL host's backups.");
  mkdirSync(BACKUP_DIR, { recursive: true });
  const name = `papyron-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}-${tag}.db`;
  await db.$executeRawUnsafe(`VACUUM INTO '${path.join(BACKUP_DIR, name).replace(/\\/g, "/").replace(/'/g, "''")}'`);
  for (const old of listBackups().slice(14)) { try { unlinkSync(path.join(BACKUP_DIR, old.name)); } catch { /* ignore */ } }
  return listBackups().find(b => b.name === name);
}
export function scheduleBackups() {
  if (!sqlite()) return;
  const last = listBackups()[0];
  if (!last || Date.now() - new Date(last.at) > 20 * 36e5) backupNow("daily").catch(e => console.error("backup failed", e.message));
  setInterval(() => backupNow("daily").catch(e => console.error("backup failed", e.message)), 24 * 36e5).unref();
}
