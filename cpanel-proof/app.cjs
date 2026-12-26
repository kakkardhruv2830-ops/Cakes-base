// Can this hosting run the PAPYRON shop? Set DATABASE_URL and PROOF_KEY (any long random text) in cPanel, start the app and
// open  https://your-address/?key=PROOF_KEY . It makes one table (papyron_proof), removes it again and changes nothing else.
const http = require("node:http"), os = require("node:os"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), { execFileSync } = require("node:child_process");
const KEY = process.env.PROOF_KEY || "", mb = n => Math.round(n / 1048576) + " MB";
const need = (c, m) => { if (!c) throw new Error(m); };
const read = f => { try { return fs.readFileSync(f, "utf8").trim(); } catch { return ""; } };

async function checks(req) {
  const out = []; const t = async (name, fn, must = true) => { const s = Date.now(); try { out.push({ name, ok: true, must, info: String(await fn() ?? ""), ms: Date.now() - s }); } catch (e) { out.push({ name, ok: false, must, info: String(e.message).replace(/mysql:\/\/\S+/g, "(address hidden)").slice(-300), ms: Date.now() - s }); } };
  await t("Node.js 22 or newer", () => { need(+process.versions.node.split(".")[0] >= 22, "found " + process.version); return process.version; });
  await t("System", () => { const g = process.report.getReport().header.glibcVersionRuntime; need(process.platform !== "linux" || (g && g.split(".").map(Number)[1] >= 28), "glibc " + (g || "unknown") + ", 2.28 or newer is needed (CloudLinux / AlmaLinux 8+)"); return `${os.type()} ${os.release()} ${os.arch()} glibc ${g || "-"}`; });
  await t("Memory (tell the developer these numbers)", () => `server ${mb(os.totalmem())}, limit ${read("/sys/fs/cgroup/memory.max") || (read("/proc/self/limits").match(/Max address space\s+(\S+)/) || [])[1] || "unknown"}, this app ${mb(process.memoryUsage().rss)}`, false);
  await t("Web server passes on the visitor's address", () => { const x = req.headers["x-forwarded-for"]; need(x, "x-forwarded-for is missing: all visitors would share one login limit"); return `${x.split(",").length} address(es), https: ${req.headers["x-forwarded-proto"] || "not told"}`; });
  const { PrismaClient } = require("@prisma/client"), db = new PrismaClient();
  try {
    let my = {};
    await t("Database opens", async () => { [my] = await db.$queryRaw`SELECT VERSION() v, @@SESSION.sql_mode m, @@max_allowed_packet p, @@binlog_format b, @@character_set_database c, @@max_user_connections u`; const [, a, b] = my.v.match(/^(\d+)\.(\d+)/).map(Number); need(/maria/i.test(my.v) ? a > 10 || (a === 10 && b >= 6) : a >= 8, `${my.v} is too old (MySQL 8 / MariaDB 10.6 or newer)`); return my.v; });
    await t("Database refuses text that is too long (strict mode)", () => { need(/STRICT_/.test(my.m), "strict mode is off: long text would be cut silently"); });
    await t("Database allows large files", () => { need(Number(my.p) >= 16 * 1048576, "max_allowed_packet is only " + mb(Number(my.p))); return mb(Number(my.p)); });
    await t("Database log format", () => { need(my.b !== "STATEMENT", "binlog_format=STATEMENT blocks the shop's order locking"); return my.b; });
    await t("Connections allowed", () => (Number(my.u) ? my.u + " per user" : "no limit set"), false);
    await t("Tables, Hindi, ₹ and a 3 MB file", async () => {
      await db.$executeRaw`CREATE TABLE IF NOT EXISTS papyron_proof (id INT PRIMARY KEY, note TEXT NOT NULL, data LONGBLOB NOT NULL) CHARACTER SET utf8mb4`;
      const note = "₹ हिन्दी 📦", data = crypto.randomBytes(3e6); await db.papyron_proof.deleteMany(); await db.papyron_proof.create({ data: { id: 1, note, data } });
      const r = await db.papyron_proof.findUnique({ where: { id: 1 } }); need(r.note === note && Buffer.from(r.data).equals(data), "what came back is different");
    });
    await t("Order locking", () => db.$transaction(async tx => { await tx.$queryRaw`SELECT id FROM papyron_proof WHERE id = 1 FOR UPDATE`; await tx.$executeRaw`UPDATE papyron_proof SET note = 'x' WHERE id = 1`; const [l] = await tx.$queryRaw`SELECT GET_LOCK('papyron:proof', 0) AS got`; need(Number(l.got) === 1, "GET_LOCK does not work"); await tx.$queryRaw`SELECT RELEASE_LOCK('papyron:proof') AS done`; }, { isolationLevel: "ReadCommitted" }).then(() => ""));
    await t("Clean up", () => db.$executeRaw`DROP TABLE IF EXISTS papyron_proof`.then(() => "test table removed"));
  } finally { await db.$disconnect().catch(() => {}); }
  await t("Photo processing (12 megapixel)", async () => { const sharp = require("sharp"); sharp.concurrency(1); const jpg = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#d99812" } }).jpeg().toBuffer(); const w = await sharp(jpg).resize(1600).webp().toBuffer(); await sharp(jpg).resize(640).avif().toBuffer(); need(w.length, "empty"); return "WebP and AVIF, app now uses " + mb(process.memoryUsage().rss); });
  await t("Logo drawing", () => { const { createCanvas } = require("@napi-rs/canvas"); const c = createCanvas(600, 300); c.getContext("2d").fillRect(5, 5, 90, 90); need(c.toBuffer("image/png").length > 100, "empty"); });
  for (const [n, u] of [["Cashfree", "https://sandbox.cashfree.com/pg"], ["Gmail", "https://gmail.googleapis.com/"], ["Pincode service", "https://api.postalpincode.in/pincode/110001"]])
    await t("Reaches " + n, async () => "answered " + (await fetch(u, { signal: AbortSignal.timeout(12000) })).status, n !== "Pincode service");
  await t("Can save files", () => { const f = path.join(__dirname, "proof.tmp"); fs.writeFileSync(f, "x"); fs.unlinkSync(f); });
  for (const p of ["mysqldump", "mysql", "tar"]) await t("Backup program " + p, () => execFileSync(p, ["--version"], { encoding: "utf8", windowsHide: true }).split("\n")[0]);
  return out;
}
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`); let busy = false;
http.createServer(async (req, res) => {
  const given = new URL(req.url, "http://x").searchParams.get("key") || "", h = s => crypto.createHash("sha256").update(s).digest();
  res.setHeader("X-Robots-Tag", "noindex"); res.setHeader("Cache-Control", "no-store");
  if (KEY.length < 16 || !crypto.timingSafeEqual(h(given), h(KEY))) { res.statusCode = 404; return res.end("Not found"); }
  if (busy) { res.statusCode = 429; return res.end("A test is already running. Please wait."); }
  busy = true;
  try { const r = await checks(req), bad = r.filter(x => !x.ok && x.must);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Hosting test</title><style>body{font:16px system-ui;max-width:760px;margin:24px auto;padding:0 16px}li{margin:10px 0}small{color:#555;overflow-wrap:anywhere}</style><h1>${bad.length ? `Not ready: ${bad.length} problem(s)` : "This hosting can run the shop"}</h1><ul>${r.map(x => `<li><b>${x.ok ? "✅" : x.must ? "❌" : "⚠️"} ${esc(x.name)}</b><br><small>${esc(x.info)} (${x.ms} ms)</small></li>`).join("")}</ul>`);
  } catch (e) { res.statusCode = 500; res.end("The test itself failed: " + e.message); } finally { busy = false; }
}).listen(process.env.PORT || 4320);
