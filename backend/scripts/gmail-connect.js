// `npm run gmail:connect`: one-time Google sign-in that lets the shop send email from your Gmail.
// It asks for the client ID and secret (Google Cloud > OAuth client, type "Desktop app") when .env does not have them.
// Everything is saved in .env; the secret and the access it receives are never shown.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import readline from "node:readline";
import { Writable } from "node:stream";
import { GMAIL_SCOPE, GOOGLE_TOKEN_URL, setEnvLine, signInUrl } from "../src/gmailApi.js";

const ENV_FILE = path.join(import.meta.dirname, "..", ".env");
const save = (key, value) => fs.writeFileSync(ENV_FILE, setEnvLine(fs.readFileSync(ENV_FILE, "utf8"), key, value));
let { GMAIL_CLIENT_ID: clientId, GMAIL_CLIENT_SECRET: clientSecret } = process.env;
if (!clientId || !clientSecret) {
  let hide = false;
  const output = new Writable({ write(c, _e, cb) { if (!hide) process.stdout.write(c); cb(); } });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q, secret) => { process.stdout.write(q); hide = secret; const { value = "" } = await lines.next(); if (secret) console.log(); hide = false; return value.trim(); };
  clientId = await ask("Paste the Client ID and press Enter: ", false);
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) { console.log("That is not a Client ID: it ends with .apps.googleusercontent.com. Nothing was saved. Run this again."); process.exit(1); }
  clientSecret = await ask("Paste the Client secret and press Enter (it stays hidden): ", true);
  if (!/^[\w-]{10,}$/.test(clientSecret)) { console.log("That does not look like a Client secret. Nothing was saved. Run this again."); process.exit(1); }
  rl.close();
  save("GMAIL_CLIENT_ID", clientId); save("GMAIL_CLIENT_SECRET", clientSecret);
  console.log("Saved in backend/.env.\n");
}
const verifier = crypto.randomBytes(48).toString("base64url"), state = crypto.randomBytes(16).toString("hex");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

const srv = http.createServer(async (req, res) => {
  const q = new URL(req.url, "http://127.0.0.1").searchParams;
  if (q.get("state") !== state) return res.writeHead(404).end();
  const finish = (ok, msg) => {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" }).end(`${msg}\nYou can close this tab.`);
    console.log(msg); process.exitCode = ok ? 0 : 1; srv.close();
  };
  if (!q.get("code")) return finish(false, `Google did not give access: ${q.get("error") || "unknown reason"}`);
  try {
    const r = await fetch(GOOGLE_TOKEN_URL, { method: "POST", signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ grant_type: "authorization_code", code: q.get("code"), client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, code_verifier: verifier }) });
    const j = await r.json();
    if (!r.ok) return finish(false, `Google sign-in failed: ${j.error_description || j.error}`);
    if (!j.refresh_token || !String(j.scope).split(" ").includes(GMAIL_SCOPE)) return finish(false, "The permission to send email was not ticked. Run this again and allow it.");
    save("GMAIL_REFRESH_TOKEN", j.refresh_token);
    finish(true, "Gmail is connected. The access is saved in backend/.env as GMAIL_REFRESH_TOKEN.");
  } catch (e) { finish(false, `Could not finish: ${e.message}`); }
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const redirect = `http://127.0.0.1:${srv.address().port}`;
console.log(`Open this address in your browser and sign in with the Gmail account that should send the emails:\n\n${signInUrl({ clientId, redirect, state, challenge })}\n\nWaiting for you to finish...`);
