// Is a backup good?  npm run backup:check [-- <file.papb>]   (no file = the newest one)
// Decrypts and reads all of it without writing anything to the disk. Exit code 1 when it could not be put back.
import path from "node:path";
import { BACKUP_DIR, checkBackup, listBackups } from "../src/backup.js";
import { db } from "../src/core.js";
const file = process.argv[2] || (listBackups()[0] && path.join(BACKUP_DIR, listBackups()[0].name));
if (!file) { console.error("There is no backup yet."); process.exit(1); }
try { const r = await checkBackup(file); console.log(`GOOD: ${path.basename(file)} opens and holds the complete database (${r.tables} tables, ${(r.bytes / 1e6).toFixed(1)} MB).`); }
catch (e) { console.error(`NOT GOOD: ${path.basename(file)}: ${e.message}`); process.exitCode = 1; } finally { await db.$disconnect(); }
