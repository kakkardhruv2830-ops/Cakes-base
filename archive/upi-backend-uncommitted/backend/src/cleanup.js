/* Deletes uploaded logos that were never used in an enquiry once they are LOGO_KEEP_DAYS old
   (customers who tried the designer but never sent a request). Logos in enquiries are kept. */
import fs from "node:fs";
import path from "node:path";

export function cleanupLogos(db, config) {
  const old = db.prepare(`SELECT id, file FROM logos WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now', ?)
    AND id NOT IN (SELECT logo_id FROM enquiry_items WHERE logo_id IS NOT NULL)`).all(`-${config.logoKeepDays} days`);
  for (const l of old) {
    try { fs.rmSync(path.join(config.dataDir, "uploads", l.file), { force: true }); } catch { /* retry next run */ continue; }
    db.prepare("DELETE FROM logos WHERE id = ?").run(l.id);
  }
  return old.length;
}
