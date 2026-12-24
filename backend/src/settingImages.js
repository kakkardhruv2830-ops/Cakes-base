// Images uploaded in Admin → Settings (logos, favicon, signature). A free Render server loses its disk at every
// restart, so a copy is kept in the database (Setting rows "image:<file name>") and written back when the server starts.
import path from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { db as realDb } from "./core.js";
import { UPLOAD_DIR } from "./invoice.js";

const PRE = "image:";
export async function keepImage(url, db = realDb, dir = UPLOAD_DIR) {
  const file = path.basename(url), key = PRE + file, value = JSON.stringify(readFileSync(path.join(dir, file)).toString("base64"));
  await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}
export async function forgetImage(url, db = realDb) {
  if (url) await db.setting.deleteMany({ where: { key: PRE + path.basename(url) } });
}
/* returns how many missing files were written back */
export async function restoreImages(db = realDb, dir = UPLOAD_DIR) {
  let n = 0;
  mkdirSync(dir, { recursive: true });
  for (const { key, value } of await db.setting.findMany({ where: { key: { startsWith: PRE } } })) {
    const f = path.join(dir, path.basename(key.slice(PRE.length)));
    if (!existsSync(f)) { writeFileSync(f, Buffer.from(JSON.parse(value), "base64")); n++; }
  }
  return n;
}
