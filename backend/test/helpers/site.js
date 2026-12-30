// Starts the real server on a free local port against the local MySQL test database, for tests over real web requests.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const u = new URL(process.env.DATABASE_URL || "mysql://x/none");
export const skip = u.protocol === "mysql:" && ["127.0.0.1", "localhost"].includes(u.hostname) && /test|shop_mysql/.test(u.pathname) ? false : "needs a local MySQL test database";
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

/* PHOTO_JOBS: a test site that lives longer than 15 seconds must not start on the photos while photos.test.js works on them. */
/* Test sites never send real email: mail is off whatever .env or the database says, unless the test brings the local mailbox
   (mailbox.js). As a second lock, a test site cannot open a connection to any mail server outside this computer. */
const GUARD = `import net from "node:net";const c=net.Socket.prototype.connect;net.Socket.prototype.connect=function(...a){const o=[a[0]].flat()[0]||{},p=+(o.port??o),h=String(o.host||"localhost");if([25,465,587,2525].includes(p)&&!/^(localhost|127\\.|::1)/.test(h)){process.nextTick(()=>this.destroy(new Error("test site: real mail servers are blocked")));return this}return c.apply(this,a)}`;
const guard = `--import "data:text/javascript;base64,${Buffer.from(GUARD).toString("base64")}"`;
export async function startSite(env = {}) {
  const port = await freePort(), DATA_DIR = env.DATA_DIR || mkdtempSync(path.join(os.tmpdir(), "papyron-site-")), base = `http://127.0.0.1:${port}`;
  const p = spawn(process.execPath, ["app.cjs"], { cwd: path.join(import.meta.dirname, "../.."), env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", ALLOWED_ORIGINS: base, DATA_DIR, MAIL_OFF: "1", PHOTO_JOBS: "0", INDEXNOW_URL: "http://127.0.0.1:9/", ...env, NODE_OPTIONS: `${guard} ${env.NODE_OPTIONS || ""}`.trim() }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; for (const s of [p.stdout, p.stderr]) s.on("data", d => { log += d; });
  for (let i = 0; !log.includes("PAPYRON API on"); i++) { if (p.exitCode != null || i > 300) throw new Error("the server did not start: " + log.slice(-800)); await new Promise(r => setTimeout(r, 50)); }
  /* raw request: nothing is unpacked or followed */
  const get = (url, headers = {}, method = "GET", body) => new Promise((ok, no) => { const q = http.request(base + url, { method, headers: { ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(JSON.stringify(body)), origin: base } : {}), ...headers }, agent: false }, r => { const b = []; r.on("data", d => b.push(d)).on("end", () => { const buf = Buffer.concat(b); ok({ status: r.statusCode, headers: r.headers, buf, text: buf.toString(), json: () => JSON.parse(buf.toString()) }); }); }); q.on("error", no); q.end(body ? JSON.stringify(body) : undefined); });
  return { base, port, DATA_DIR, get, log: () => log, stop: () => new Promise(r => { p.once("exit", r); p.kill(); }) };
}
/* a signed-in admin (or customer) without passwords: the session is written straight into the test database */
export async function sessionFor(db, role = "OWNER") {
  const token = crypto.randomBytes(32).toString("base64url"), user = await db.user.create({ data: { email: `s-${crypto.randomBytes(5).toString("hex")}@example.test`, name: "Session Test", role, emailVerifiedAt: new Date() } });
  const kind = role === "CUSTOMER" ? "customer" : "admin"; const { COOKIE } = await import("../../src/auth.js");
  await db.session.create({ data: { tokenHash: crypto.createHash("sha256").update(token).digest("hex"), userId: user.id, kind, expiresAt: new Date(Date.now() + 36e5) } });
  return { user, headers: { cookie: `${COOKIE[kind]}=${token}` } };
}
