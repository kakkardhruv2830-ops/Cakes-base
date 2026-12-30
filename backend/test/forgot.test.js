// Admin "Forgot password": a temporary password by email, used once, then a new password of the admin's own.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import { mailbox } from "./helpers/mailbox.js";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), OLD = "old-Password-1", NEW = "my-New-Password-2";
let db, box, sites = [], auth;
const admin = async (role = "MANAGER", extra = {}) => db.user.create({ data: { email: `f-${crypto.randomBytes(5).toString("hex")}@example.test`, name: "Forgot Test", role, passwordHash: await auth.hashPassword(OLD), emailVerifiedAt: new Date(), ...extra } });
/* every test gets its own site: the limits on asking and signing in are counted per site */
const open = async (env = box.env) => { const s = await startSite(env); sites.push(s); return s; };
const post = async (s, url, body, cookie) => { const r = await s.get("/api/admin" + url, cookie ? { cookie } : {}, "POST", body); return { status: r.status, body: JSON.parse(r.text), cookie: String(r.headers["set-cookie"] || "").split(";")[0] }; };
const login = (s, u, password) => post(s, "/auth/login", { email: u.email, password });
const tempIn = m => m.replace(/=\r?\n/g, "").match(/temporary password ([A-Za-z0-9]{14})\b/)?.[1];
const settle = () => new Promise(r => setTimeout(r, 400));
before(async () => { if (skip) return; ({ db } = await import("../src/core.js")); auth = await import("../src/auth.js"); box = await mailbox(); });
after(async () => { if (skip) return; await Promise.all(sites.map(s => s.stop())); box.stop(); await db.$disconnect(); });

it("the emailed password signs in once and has to be replaced by the admin's own", async () => {
  const s = await open(), u = await admin();
  assert.equal((await post(s, "/auth/forgot", { email: u.email.toUpperCase() })).status, 200);
  const temp = tempIn((await box.wait(u.email))[0]); assert.ok(temp);
  assert.ok(!JSON.stringify([await db.authToken.findMany({ where: { userId: u.id } }), await db.adminActivityLog.findMany({ where: { adminId: u.id } }), await db.emailLog.findMany({ where: { to: u.email } })]).includes(temp), "never stored readable");
  const before = await login(s, u, OLD); assert.equal(before.status, 200); assert.equal(before.body.user.mustChangePassword, false);   // the old one still works
  const r = await login(s, u, temp); assert.equal(r.status, 200); assert.equal(r.body.user.mustChangePassword, true);
  assert.equal((await s.get("/api/admin/logs", { cookie: r.cookie })).status, 403);   // nothing else until it is changed
  assert.equal(JSON.parse((await s.get("/api/admin/auth/me", { cookie: before.cookie })).text).user, null);   // older sign-ins are ended
  const c = await post(s, "/auth/password", { current: temp, password: NEW }, r.cookie); assert.equal(c.status, 200); assert.equal(c.body.user.mustChangePassword, false);
  assert.deepEqual([(await login(s, u, temp)).status, (await login(s, u, OLD)).status, (await login(s, u, NEW)).status], [401, 401, 200]);
});
it("unknown, customer and disabled emails get the same answer and no email", async () => {
  const s = await open(), c = await db.user.create({ data: { email: `c-${crypto.randomBytes(5).toString("hex")}@example.test` } }), d = await admin("MANAGER", { disabled: true }), n = box.mails.length;
  const answers = []; for (const email of ["nobody@example.test", c.email, d.email]) answers.push(await post(s, "/auth/forgot", { email }));
  assert.ok(answers.every(a => a.status === 200 && JSON.stringify(a.body) === JSON.stringify(answers[0].body)));
  await settle(); assert.equal(box.mails.length, n);
});
it("an expired one, one of another admin and one made before a password change are refused", async () => {
  const s = await open(), [a, b, c] = await Promise.all([admin(), admin(), admin()]);
  const ta = await auth.newForgot(a.id), tc = await auth.newForgot(c.id);
  assert.equal((await login(s, b, ta)).status, 401);
  await db.authToken.updateMany({ where: { userId: a.id }, data: { expiresAt: new Date(Date.now() - 1000) } }); assert.equal((await login(s, a, ta)).status, 401);
  const r = await login(s, c, OLD); await post(s, "/auth/password", { current: OLD, password: NEW }, r.cookie); assert.equal((await login(s, c, tc)).status, 401);
});
it("it also opens an account locked after wrong passwords", async () => {
  const s = await open(), u = await admin("MANAGER", { failedLogins: 8, lockedUntil: new Date(Date.now() + 9e5) });
  assert.equal((await login(s, u, OLD)).status, 429); assert.equal((await login(s, u, await auth.newForgot(u.id))).status, 200);
});
it("one admin gets at most 3 emails an hour, and two uses at once count as one", async () => {
  const u = await admin(), all = []; for (let i = 0; i < 4; i++) all.push(await auth.newForgot(u.id));
  assert.ok(all[2]); assert.equal(all[3], null);
  const s = await open(), r = await Promise.all([login(s, u, all[0]), login(s, u, all[0])]);
  assert.ok(r.some(x => x.status === 200)); assert.equal(await db.authToken.count({ where: { userId: u.id, usedAt: { not: null } } }), 1); assert.equal((await login(s, u, all[1])).status, 401);
});
it("a test site cannot reach a real mail server, even with one filled in", async () => {
  const s = await open({ MAIL_OFF: "", GMAIL_CLIENT_ID: "", SMTP_HOST: "203.0.113.9" }), o = await sessionFor(db), t0 = Date.now();
  const r = await s.get("/api/admin/settings-smtp/test", o.headers, "POST", { host: "203.0.113.9", port: 587, encryption: "STARTTLS", user: "", pass: "", fromEmail: "a@example.test", enabled: true });
  assert.ok(Date.now() - t0 < 5000); assert.match(r.text, /blocked/);
});
it("while the shop can't send email, it says so instead of pretending", async () => {
  const s = await open({}), u = await admin(), r = await post(s, "/auth/forgot", { email: u.email });
  assert.equal(r.status, 503); assert.match(r.body.error, /can't send email/); assert.equal(await db.authToken.count({ where: { userId: u.id } }), 0);
});
