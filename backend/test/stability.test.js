// The shop must stay up on a small shared server: bounded work, bounded memory, no crash when the database is away for a moment,
// and a clean stop when the host restarts it. (Server stability audit, 30 Dec 2026: docs/STABILITY-AUDIT.md)
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { skip, startSite } from "./helpers/site.js";
const it = (n, f) => test(n, { skip }, f), wait = ms => new Promise(r => setTimeout(r, ms));
const { queue, every, withPoolLimit } = await import("../src/limits.js");

test("heavy work: one at a time, a short line, the rest is asked to come back", async () => {
  const q = queue({ atOnce: 1, waiting: 2 }); let now = 0, most = 0;
  const work = () => q(async () => { most = Math.max(most, ++now); await wait(20); now--; return "done"; });
  const r = await Promise.allSettled([work(), work(), work(), work()]);
  assert.equal(most, 1); assert.deepEqual(r.map(x => x.value || x.reason.status), ["done", "done", "done", 503]);
  await assert.rejects(q(async () => { throw new Error("broken file"); }), /broken file/); assert.equal(await work(), "done", "a failed job frees its place");
});
test("a timed job never runs over itself when the database is slow", async () => {
  let now = 0, most = 0, runs = 0; const stop = every(10, async () => { runs++; most = Math.max(most, ++now); await wait(45); now--; if (runs === 1) throw new Error("x"); }, "test", () => {});
  await wait(200); stop(); assert.equal(most, 1); assert.ok(runs >= 2, "goes on after a failure");
});
test("database connections are limited even when the setting forgets it", () => {
  assert.equal(new URL(withPoolLimit("mysql://u:p%40@h:3306/d")).searchParams.get("connection_limit"), "5");
  assert.equal(withPoolLimit("mysql://u:p%40@h:3306/d?connection_limit=3"), "mysql://u:p%40@h:3306/d?connection_limit=3", "a chosen number stays");
  assert.equal(withPoolLimit(undefined), undefined);
});
test("every question to an outside service has a time limit", () => {
  const src = path.join(import.meta.dirname, "../src"), bad = [];
  for (const f of readdirSync(src, { recursive: true }).filter(f => f.endsWith(".js"))) { const t = readFileSync(path.join(src, f), "utf8");
    for (const m of t.matchAll(/\bfetch\(/g)) if (!/signal/.test(t.slice(m.index, m.index + 420))) bad.push(f); }
  assert.deepEqual(bad, []);
});

it("many logos at once: the shop works through a few and refuses the rest politely", async () => {
  const sharp = (await import("sharp")).default, png = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#fff" } }).composite([{ input: Buffer.from('<svg width="400" height="300"><circle cx="200" cy="150" r="120" fill="#123"/></svg>') }]).png().toBuffer();
  const s = await startSite({ ARTWORK_WAITING: "3" });
  try {
    const r = await Promise.all(Array.from({ length: 14 }, async () => { const f = new FormData(); f.append("file", new Blob([png]), "a.png"); const a = await fetch(s.base + "/api/artwork", { method: "POST", headers: { origin: s.base }, body: f }); return [a.status, a.headers.get("retry-after"), (await a.json()).error]; }));
    const ok = r.filter(x => x[0] === 200), no = r.filter(x => x[0] === 503);
    assert.equal(ok.length + no.length, 14, JSON.stringify(r)); assert.ok(ok.length >= 4 && no.length >= 1, `${ok.length} done, ${no.length} refused`);
    assert.ok(no.every(x => +x[1] > 0 && /try again/i.test(x[2])));
  } finally { await s.stop(); }
});
it("the database is away when the shop starts: it stays up and says so", async () => {
  const u = new URL(process.env.DATABASE_URL); u.port = "9";
  const s = await startSite({ DATABASE_URL: u.href });
  try {
    assert.equal((await s.get("/api/health")).status, 200); const d = await s.get("/api/health/db");
    assert.equal(d.status, 503); assert.deepEqual(d.json(), { ok: false }); assert.ok((await s.get("/api/catalog")).status >= 500);
    assert.equal((await s.get("/api/health")).status, 200, "still running");
  } finally { await s.stop(); }
});
it("the database comes back, or goes away while the shop runs: no restart is needed", async () => {
  const real = new URL(process.env.DATABASE_URL), u = new URL(real), open = new Set(); let on = false;
  const door = net.createServer(c => { if (!on) return c.destroy(); const d = net.connect(+real.port || 3306, real.hostname); for (const x of [c, d]) { open.add(x); x.on("error", () => {}).on("close", () => { open.delete(x); c.destroy(); d.destroy(); }); } c.pipe(d).pipe(c); });
  await new Promise(r => door.listen(0, "127.0.0.1", r)); u.port = door.address().port;
  const s = await startSite({ DATABASE_URL: u.href }), until = async (code, n = 40) => { for (; n; n--) { if ((await s.get("/api/catalog")).status === code) return true; await wait(250); } return false; };
  try {
    assert.ok((await s.get("/api/catalog")).status >= 500); on = true; assert.ok(await until(200), "works once the database answers");
    for (let i = 0; i < 28 && !/answers again/.test(s.log()); i++) await wait(250); assert.match(s.log(), /answers again/);
    on = false; for (const x of open) x.destroy(); assert.ok((await s.get("/api/catalog")).status >= 500); assert.equal((await s.get("/api/health")).status, 200);
    on = true; assert.ok(await until(200), "and again");
  } finally { await s.stop(); for (const x of open) x.destroy(); door.close(); }
});
it("the health answers say nothing about the server, and the database one is not a way to load it", async () => {
  const s = await startSite();
  try { const r = await Promise.all(Array.from({ length: 30 }, () => s.get("/api/health/db"))); assert.ok(r.every(x => x.status === 200 && x.text === '{"ok":true}' && x.headers["cache-control"] === "no-store")); } finally { await s.stop(); }
});
it("the host restarts the shop: what a customer is doing is finished first", async () => {
  const flag = path.join(mkdtempSync(path.join(os.tmpdir(), "papyron-stop-")), "stop");
  const hook = `import{existsSync}from"node:fs";const t=setInterval(()=>{if(existsSync(${JSON.stringify(flag)})){clearInterval(t);process.emit("SIGTERM")}},5);t.unref()`;
  const s = await startSite({ NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(hook).toString("base64")}"` });
  const sharp = (await import("sharp")).default, png = await sharp({ create: { width: 2400, height: 2400, channels: 3, background: "#fff" } }).composite([{ input: Buffer.from('<svg width="1800" height="1800"><circle cx="900" cy="900" r="800" fill="#123"/></svg>') }]).png().toBuffer();
  const f = new FormData(); f.append("file", new Blob([png]), "a.png");
  const going = fetch(s.base + "/api/artwork", { method: "POST", headers: { origin: s.base }, body: f }).then(r => r.status); await wait(60); writeFileSync(flag, "");
  assert.equal(await going, 200);
  let gone = false; for (let i = 0; i < 100 && !gone; i++) { await wait(50); gone = await s.get("/api/health").then(() => false, () => true); }
  assert.ok(gone, "and then it stops"); assert.match(s.log(), /stopping/);
});
it("one address asking without end is slowed down; pictures and payment messages never are", async () => {
  const s = await startSite({ REQUESTS_PER_MINUTE: "20" });
  try {
    const r = []; for (let i = 0; i < 25; i++) r.push((await s.get("/api/site")).status);
    assert.equal(r.filter(x => x === 200).length, 20); assert.equal(r.at(-1), 429);
    assert.equal((await s.get("/")).status, 429, "pages count too"); assert.notEqual((await s.get("/favicon.ico")).status, 429); assert.equal((await s.get("/api/health")).status, 200);
    assert.notEqual((await s.get("/api/payments/webhook/cashfree", {}, "POST", {})).status, 429);
  } finally { await s.stop(); }
});
it("a slow answer leaves one line in the log, without anything private", async () => {
  const s = await startSite({ SLOW_REQUEST_MS: "1" });
  try { await s.get("/api/catalog?email=someone@example.test"); await s.get("/api/artwork/abcdefghijklmnopqrstuvwx/clean.png"); await wait(50);
    assert.match(s.log(), /slow answer \d+ ms: GET \/api\/catalog 200/); assert.doesNotMatch(s.log(), /someone@example|abcdefghijklmnop/); } finally { await s.stop(); }
});
