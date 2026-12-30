// Runs alone, after the other tests (npm run test:alone): they change the same records at the same moment.
// A backup is worth something only if it can be put back: make one, restore it into another database, compare.
// Needs a local MySQL test database, RESTORE_TEST_URL (a second, empty one) and the mysqldump / mysql programs.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const local = u => { try { const x = new URL(u); return x.protocol === "mysql:" && x.hostname === "127.0.0.1" && /test|shop_mysql/.test(x.pathname); } catch { return false; } };
const skip = local(process.env.DATABASE_URL) && local(process.env.RESTORE_TEST_URL) ? false : "needs two local MySQL test databases";

test("backup and restore bring back every table and file; a wrong key or a changed file is refused", { skip }, async () => {
  const data = mkdtempSync(path.join(os.tmpdir(), "papyron-bk-")); process.env.DATA_DIR = data; process.env.BACKUP_KEY = "k".repeat(40);
  mkdirSync(path.join(data, "uploads")); writeFileSync(path.join(data, "uploads", "a.webp"), "photo");
  mkdirSync(path.join(data, "private/artwork/x"), { recursive: true }); writeFileSync(path.join(data, "private/artwork/x/logo.png"), "logo");
  const { backupNow, checkBackup, listBackups, restoreBackup, BACKUP_DIR } = await import("../../src/backup.js"); const { db } = await import("../../src/core.js");
  const { PrismaClient } = await import("@prisma/client"); const to = new PrismaClient({ datasourceUrl: process.env.RESTORE_TEST_URL });
  try {
    const b = await backupNow("test"), file = path.join(BACKUP_DIR, b.name), raw = readFileSync(file);
    assert.equal(listBackups().length, 1); assert.ok(b.size > 5000);
    assert.ok(!raw.includes("CREATE TABLE") && !raw.includes("logo.png"), "the file must be unreadable without the key");
    assert.deepEqual(readdirSync(BACKUP_DIR), [b.name], "no unencrypted leftovers");
    const bad = path.join(data, "bad.papb"), broken = Buffer.from(raw); broken[broken.length >> 1] ^= 1; writeFileSync(bad, broken);
    const good = await checkBackup(file); assert.ok(good.tables >= 34); await assert.rejects(checkBackup(bad), /damaged|key/); await assert.rejects(checkBackup(file, "wrong".repeat(8)), /damaged|key/);
    assert.deepEqual(readdirSync(data).sort(), ["backups", "bad.papb", "private", "uploads"], "checking leaves nothing behind");
    await assert.rejects(restoreBackup(bad, { folder: path.join(data, "r1") }), /damaged|key/);
    await assert.rejects(restoreBackup(file, { folder: path.join(data, "r2"), key: "wrong".repeat(8) }), /damaged|key/);
    const out = path.join(data, "restored"); await restoreBackup(file, { folder: out, url: process.env.RESTORE_TEST_URL });
    assert.equal(readFileSync(path.join(out, "uploads/a.webp"), "utf8"), "photo"); assert.equal(readFileSync(path.join(out, "private/artwork/x/logo.png"), "utf8"), "logo");
    const names = (await db.$queryRaw`SELECT TABLE_NAME AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`).map(r => r.n); assert.ok(names.length >= 34);
    for (const n of names) { const [[a], [c]] = await Promise.all([db, to].map(d => d.$queryRawUnsafe(`CHECKSUM TABLE \`${n}\``))); assert.equal(String(Object.values(c)[1]), String(Object.values(a)[1]), n); }
    await assert.rejects(restoreBackup(file, { folder: path.join(data, "r3"), url: process.env.RESTORE_TEST_URL }), /not empty/);
  } finally { await db.$disconnect(); await to.$disconnect(); }
});
