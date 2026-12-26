// Opens an encrypted backup:  npm run backup:restore -- <file.papb> <new empty folder> [--database]
// --database also loads it into RESTORE_DATABASE_URL, which must be an EMPTY database (never the live one).
import { restoreBackup } from "../src/backup.js";
const [file, folder] = process.argv.slice(2).filter(a => !a.startsWith("--")), load = process.argv.includes("--database");
if (!file || !folder || (load && !process.env.RESTORE_DATABASE_URL)) { console.error("Use: npm run backup:restore -- <file.papb> <new folder> [--database]  (--database needs RESTORE_DATABASE_URL)"); process.exit(2); }
try { await restoreBackup(file, { folder, url: load ? process.env.RESTORE_DATABASE_URL : undefined }); console.log(`Restored into ${folder}${load ? " and the database" : ""}.`); }
catch (e) { console.error(e.message); process.exit(1); }
