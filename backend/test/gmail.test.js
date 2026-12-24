// `npm test`: sending through the Gmail API. A small local server stands in for Google; no real email is sent.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import nodemailer from "nodemailer";
import { gmailFromEnv, gmailTransport, setEnvLine, signInUrl } from "../src/gmailApi.js";
import { connectionToTest, mailConfig } from "../src/mail.js";

const CREDS = { clientId: "id-1", clientSecret: "secret-1", refreshToken: "refresh-1" };
const ENV = { GMAIL_CLIENT_ID: "id-1", GMAIL_CLIENT_SECRET: "secret-1", GMAIL_REFRESH_TOKEN: "refresh-1" };

async function fakeGoogle(t, { token = [200, { access_token: "at-1", expires_in: 3600 }], send = [200, { id: "gm-1" }] } = {}) {
  const calls = { token: [], send: [] };
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const kind = req.url.startsWith("/token") ? "token" : "send";
    calls[kind].push({ headers: req.headers, body });
    const [status, json] = kind === "token" ? token : send;
    res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const at = `http://127.0.0.1:${srv.address().port}`;
  return { calls, mailer: nodemailer.createTransport(gmailTransport(CREDS, { tokenUrl: `${at}/token`, sendUrl: `${at}/send` })) };
}
const MAIL = { from: '"PAPYRON" <shop@example.com>', to: "customer@example.com", subject: "Your code", text: "123456" };

test("sends the whole message to Gmail with a fresh access token", async t => {
  const { calls, mailer } = await fakeGoogle(t);
  const info = await mailer.sendMail({ ...MAIL, attachments: [{ filename: "invoice.pdf", content: Buffer.from("PDFDATA") }] });
  const asked = new URLSearchParams(calls.token[0].body);
  assert.equal(asked.get("grant_type"), "refresh_token");
  assert.equal(asked.get("refresh_token"), "refresh-1");
  const m = calls.send[0];
  assert.equal(m.headers.authorization, "Bearer at-1");
  assert.equal(m.headers["content-type"], "message/rfc822");
  assert.match(m.body, /^To: customer@example\.com/m);
  assert.match(m.body, /^Subject: Your code/m);
  assert.ok(m.body.includes(Buffer.from("PDFDATA").toString("base64")));
  assert.deepEqual(info.accepted, ["customer@example.com"]);
  assert.ok(info.messageId);
});
test("uses one access token for several emails", async t => {
  const { calls, mailer } = await fakeGoogle(t);
  await mailer.sendMail(MAIL); await mailer.sendMail(MAIL);
  assert.equal(calls.send.length, 2);
  assert.equal(calls.token.length, 1);
});
test("a message Gmail refuses is an error with Google's reason", async t => {
  const { mailer } = await fakeGoogle(t, { send: [403, { error: { message: "Gmail API has not been used in project 1" } }] });
  await assert.rejects(mailer.sendMail(MAIL), /Gmail API has not been used/);
});
test("verify passes when Google accepts the saved access", async t => {
  const { calls, mailer } = await fakeGoogle(t);
  assert.equal(await mailer.verify(), true);
  assert.equal(calls.send.length, 0);
});
test("expired or withdrawn access says to connect Gmail again", async t => {
  const { mailer } = await fakeGoogle(t, { token: [400, { error: "invalid_grant", error_description: "Token has been expired or revoked." }] });
  await assert.rejects(mailer.verify(), /connect Gmail again/i);
});
test("the Gmail API is off until all three values are set", () => {
  assert.deepEqual(gmailFromEnv(ENV), CREDS);
  for (const k of Object.keys(ENV)) assert.equal(gmailFromEnv({ ...ENV, [k]: "" }), null);
});

const SAVED = { enabled: true, host: "smtp.gmail.com", port: 587, encryption: "STARTTLS", user: "shop@example.com", pass: "", fromName: "PAPYRON", fromEmail: "shop@example.com", replyTo: "help@example.com" };
test("the Gmail API is used instead of the saved SMTP server, with the saved sender", () => {
  const c = mailConfig(SAVED, ENV);
  assert.equal(c.source, "gmail-api");
  assert.deepEqual(c.gmail, CREDS);
  assert.equal(c.from, '"PAPYRON" <shop@example.com>');
  assert.equal(c.replyTo, "help@example.com");
});
test("with nothing saved in admin, the Gmail API sends as MAIL_FROM", () => {
  assert.equal(mailConfig({ enabled: false, host: "" }, { ...ENV, MAIL_FROM: "PAPYRON <a@example.com>" }).from, "PAPYRON <a@example.com>");
});
test("switching email off in admin also stops the Gmail API", () => {
  assert.equal(mailConfig({ ...SAVED, enabled: false }, ENV), null);
});
test("without Gmail API values, SMTP works as before", () => {
  const c = mailConfig(SAVED, {});
  assert.equal(c.source, "settings"); assert.equal(c.host, "smtp.gmail.com"); assert.equal(c.gmail, undefined);
  assert.equal(mailConfig({ enabled: false, host: "" }, { SMTP_HOST: "smtp.example.com", SMTP_USER: "u" }).source, "env");
  assert.equal(mailConfig({ enabled: false, host: "" }, {}), null);
});

test("Test Connection checks the Gmail API when it is in use, otherwise the typed SMTP server", () => {
  const typed = { host: "smtp.example.com", port: 587, encryption: "STARTTLS", user: "", pass: "" };
  assert.equal(connectionToTest(typed, ENV).transporter.name, "gmail-api");
  assert.equal(connectionToTest(typed, {}).options.host, "smtp.example.com");
});
test("the connect script saves the new access in .env and keeps every other line", () => {
  assert.equal(setEnvLine("A=1\nGMAIL_REFRESH_TOKEN=old\nB=2\n", "GMAIL_REFRESH_TOKEN", "new$&"), "A=1\nGMAIL_REFRESH_TOKEN=new$&\nB=2\n");
  assert.equal(setEnvLine("A=1", "GMAIL_REFRESH_TOKEN", "new"), "A=1\nGMAIL_REFRESH_TOKEN=new\n");
});
test("the Google sign-in page asks only for permission to send, and for lasting access", () => {
  const q = new URL(signInUrl({ clientId: "id-1", redirect: "http://127.0.0.1:5000", state: "s", challenge: "c" })).searchParams;
  assert.equal(q.get("scope"), "https://www.googleapis.com/auth/gmail.send");
  assert.equal(q.get("access_type"), "offline");
  assert.equal(q.get("prompt"), "consent");
  assert.equal(q.get("code_challenge_method"), "S256");
});
