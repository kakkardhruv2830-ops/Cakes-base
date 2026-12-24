// Logos and signatures uploaded in Admin → Settings survive a server restart that wipes the disk. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { forgetImage, keepImage, restoreImages } from "../src/settingImages.js";

/* the few Setting calls the code makes, kept in memory */
function store() {
  const rows = new Map();
  return { rows, setting: {
    upsert: async ({ where, update, create }) => { rows.set(where.key, rows.has(where.key) ? update.value : create.value); },
    deleteMany: async ({ where }) => { rows.delete(where.key); },
    findMany: async ({ where }) => [...rows].filter(([k]) => k.startsWith(where.key.startsWith)).map(([key, value]) => ({ key, value })),
  } };
}
const dir = t => { const d = mkdtempSync(path.join(os.tmpdir(), "img-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("an uploaded logo comes back after the disk was wiped", async t => {
  const d = dir(t), db = store(), bytes = Buffer.from([137, 80, 78, 71, 0, 255]);
  writeFileSync(path.join(d, "abc.png"), bytes);
  await keepImage("/uploads/abc.png", db, d);
  rmSync(path.join(d, "abc.png"));
  assert.equal(await restoreImages(db, d), 1);
  assert.deepEqual(readFileSync(path.join(d, "abc.png")), bytes);
});
test("a replaced or removed logo does not come back", async t => {
  const d = dir(t), db = store();
  writeFileSync(path.join(d, "old.png"), "x");
  await keepImage("/uploads/old.png", db, d);
  await forgetImage("/uploads/old.png", db);
  rmSync(path.join(d, "old.png"));
  assert.equal(await restoreImages(db, d), 0);
  assert.equal(existsSync(path.join(d, "old.png")), false);
});
test("nothing to forget when the default logo was in use", async () => {
  const db = store(); await forgetImage("", db); assert.equal(db.rows.size, 0);
});
