// Copies the whole shop from PostgreSQL to an EMPTY MySQL / MariaDB database, then compares every row on both sides.
//   SOURCE_DATABASE_URL  the old PostgreSQL database (only read, inside one read-only snapshot)
//   DATABASE_URL         the new MySQL database, after `npx prisma migrate deploy` (must hold no rows)
// Run:   npm run mysql:copy            copy + compare
//        npm run mysql:copy -- --check compare only (for a second look; nothing is written)
// All or nothing: if anything fails, the new database stays empty. The report (migration-reports/) has counts, totals and
// ids only, never names, emails or other customer data. Exit code 0 = everything is identical.
import crypto from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient as MySql } from "@prisma/client";

const checkOnly = process.argv.includes("--check");
const src = process.env.SOURCE_DATABASE_URL || "", dst = process.env.DATABASE_URL || "";
const stop = m => { console.error("STOPPED: " + m); process.exit(2); };
if (!/^postgres(ql)?:/.test(src)) stop("SOURCE_DATABASE_URL must be the PostgreSQL address.");
if (!/^mysql:/.test(dst)) stop("DATABASE_URL must be the MySQL address.");
const { PrismaClient: Postgres } = await import("../prisma/postgres/client/index.js").catch(() => stop("Run `npm run mysql:prepare` first."));
const pg = new Postgres(), my = new MySql();

/* parents before children, so every link exists when its row is written */
const models = [], left = [...Prisma.dmmf.datamodel.models];
while (left.length) {
  const i = left.findIndex(m => m.fields.every(f => !f.relationFromFields?.length || f.type === m.name || models.some(x => x.name === f.type)));
  if (i < 0) stop("Tables depend on each other in a circle.");
  models.push(...left.splice(i, 1));
}
const api = m => m.name[0].toLowerCase() + m.name.slice(1);
const cols = m => m.fields.filter(f => f.kind !== "object");
const idOf = m => m.fields.find(f => f.isId);
const batchOf = m => cols(m).some(f => f.type === "Bytes") || m.name === "Setting" ? 10 : 300;

const plain = v => v == null ? null : v instanceof Date ? v.toISOString() : v instanceof Uint8Array ? "bytes:" + crypto.createHash("sha256").update(v).digest("hex") : v;
const hash = v => crypto.createHash("sha256").update(JSON.stringify(plain(v))).digest("base64").slice(0, 16);
async function* pages(client, m) {
  const id = idOf(m).name; let cursor;
  for (;;) {
    const rows = await client[api(m)].findMany({ take: batchOf(m), orderBy: { [id]: "asc" }, ...(cursor === undefined ? {} : { where: { [id]: { gt: cursor } } }) });
    if (!rows.length) return;
    yield rows; cursor = rows.at(-1)[id];
  }
}
/* text ids sort differently in the two databases, so they are read in one go */
async function* read(client, m) { if (idOf(m).type === "Int") yield* pages(client, m); else { const rows = await client[api(m)].findMany(); for (let i = 0; i < rows.length; i += batchOf(m)) yield rows.slice(i, i + batchOf(m)); } }
const sums = {};
function note(side, m, rows, map) {
  const id = idOf(m).name;
  for (const r of rows) map.set(String(r[id]), Object.fromEntries(cols(m).map(f => [f.name, hash(r[f.name])])));
  const s = ((sums[side] ??= {})[m.name] ??= {});
  for (const f of cols(m)) if (f.type === "Int" && (/Paise$/.test(f.name) || ["stock", "reserved", "qty", "value"].includes(f.name))) for (const r of rows) s[f.name] = (s[f.name] || 0) + (r[f.name] || 0);
}

const T = { timeout: 30 * 6e4, maxWait: 3e4 }, seen = {}, seqs = {}, t0 = Date.now(), result = [];
let failed = 0;
try {
  const filled = []; for (const m of models) if (await my[api(m)].count()) filled.push(m.name);
  if (!checkOnly && filled.length) stop(`the MySQL database already has rows (${filled.join(", ")}). Use a new, empty database.`);
  /* a server that is not strict cuts long text short without saying so */
  const [{ mode }] = await my.$queryRaw`SELECT @@SESSION.sql_mode AS mode`;
  if (!/STRICT_(TRANS|ALL)_TABLES/.test(mode)) stop("this MySQL server is not in strict mode (sql_mode needs STRICT_TRANS_TABLES).");

  await pg.$transaction(async from => {
    await from.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const each = async to => { for (const m of models) {
      seen[m.name] = new Map();
      for await (const rows of read(from, m)) { note("postgres", m, rows, seen[m.name]); if (to) await to[api(m)].createMany({ data: rows }); }
      if (idOf(m).default?.name === "autoincrement") { const [q] = await from.$queryRawUnsafe(`SELECT last_value::int AS n, is_called AS used FROM "${m.name}_id_seq"`); seqs[m.name] = q.n + (q.used ? 1 : 0); }
      if (to) console.log(`copied ${m.name}: ${seen[m.name].size}`);
    } };
    if (checkOnly) await each(null); else await my.$transaction(each, T);
  }, { ...T, isolationLevel: "RepeatableRead" });

  /* numbers used before (also by deleted rows) are never used again */
  if (!checkOnly) for (const [name, n] of Object.entries(seqs)) await my.$executeRawUnsafe(`ALTER TABLE \`${name}\` AUTO_INCREMENT = ${Number(n)}`);

  for (const m of models) {
    const a = seen[m.name], b = new Map(), wrong = [];
    for await (const rows of read(my, m)) note("mysql", m, rows, b);
    for (const [id, r] of a) { const o = b.get(id); if (!o) wrong.push(`${id}: missing`); else { const f = Object.keys(r).filter(k => r[k] !== o[k]); if (f.length) wrong.push(`${id}: ${f.join(", ")}`); } }
    for (const id of b.keys()) if (!a.has(id)) wrong.push(`${id}: extra`);
    const x = sums.postgres?.[m.name] || {}, y = sums.mysql?.[m.name] || {};
    failed += wrong.length;
    result.push({ table: m.name, postgres: a.size, mysql: b.size, columns: cols(m).length, totals: Object.fromEntries(Object.keys(x).map(k => [k, x[k] === y[k] ? x[k] : { postgres: x[k], mysql: y[k] }])), different: wrong.length, examples: wrong.slice(0, 20) });
  }
  /* files are not in the database: say which ones must be copied over and are not there yet */
  const DATA = path.resolve(process.env.DATA_DIR || path.join(import.meta.dirname, "..")), files = new Set();
  for (const i of await my.productImage.findMany({ select: { url: true } })) files.add(i.url);
  for (const v of await my.productVariant.findMany({ select: { imageUrl: true } })) files.add(v.imageUrl);
  const uploads = [...files].filter(u => u.startsWith("/uploads/")), missing = uploads.filter(u => !existsSync(path.join(DATA, u)));
  const arts = await my.artwork.findMany({ select: { id: true } }), noArt = arts.filter(a => !existsSync(path.join(DATA, "private", "artwork", a.id)));

  const ok = !failed, when = new Date().toISOString();
  const report = { when, ok, mode: checkOnly ? "check" : "copy", seconds: Math.round((Date.now() - t0) / 1000), rows: result.reduce((s, r) => s + r.postgres, 0), tables: result, files: { uploads: uploads.length, missingUploads: missing, artwork: arts.length, missingArtwork: noArt.length } };
  const dir = path.join(import.meta.dirname, "../migration-reports"); mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `copy-${when.replace(/[:.]/g, "-")}`);
  writeFileSync(file + ".json", JSON.stringify(report, null, 1));
  writeFileSync(file + ".md", `# PostgreSQL to MySQL: ${ok ? "IDENTICAL" : "DIFFERENT, DO NOT GO LIVE"}\n\n${when}, ${report.rows} rows in ${result.length} tables, ${report.seconds} s. Every column of every row was compared.\n\n| Table | PostgreSQL | MySQL | Different | Totals |\n|---|---|---|---|---|\n`
    + result.map(r => `| ${r.table} | ${r.postgres} | ${r.mysql} | ${r.different} | ${Object.entries(r.totals).map(([k, v]) => `${k} ${typeof v === "object" ? `${v.postgres} / ${v.mysql}` : v}`).join(", ")} |`).join("\n")
    + `\n\nFiles: ${uploads.length} uploaded photos (${missing.length} not in the new folder yet), ${arts.length} customer artworks (${noArt.length} not in the new folder yet).\n` + (failed ? "\n## Differences\n\n" + result.filter(r => r.different).map(r => `- ${r.table}: ${r.examples.join("; ")}`).join("\n") + "\n" : ""));
  console.log(`\n${ok ? "IDENTICAL" : "DIFFERENT"}: ${report.rows} rows, ${failed} differences, ${report.seconds} s\nFiles still to copy: ${missing.length} photos, ${noArt.length} artworks\nReport: ${file}.md`);
  process.exitCode = ok ? 0 : 1;
} finally { await pg.$disconnect(); await my.$disconnect(); }
