// Sending through the Gmail API: ordinary HTTPS, for hosts that block the SMTP ports (Render's free plan).
// Needs GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN (`npm run gmail:connect` gets the last one).
// The access only allows sending: it cannot read the mailbox.
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media";

export function gmailFromEnv(env = process.env) {
  const c = { clientId: env.GMAIL_CLIENT_ID, clientSecret: env.GMAIL_CLIENT_SECRET, refreshToken: env.GMAIL_REFRESH_TOKEN };
  return c.clientId && c.clientSecret && c.refreshToken ? c : null;
}

/* a nodemailer transport: nodemailer still builds the message, only the delivery is different */
export function gmailTransport(creds, { tokenUrl = GOOGLE_TOKEN_URL, sendUrl = SEND_URL } = {}) {
  let access = null;
  async function token() {
    if (access && access.until > Date.now()) return access.value;
    const r = await fetch(tokenUrl, { method: "POST", signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ grant_type: "refresh_token", client_id: creds.clientId, client_secret: creds.clientSecret, refresh_token: creds.refreshToken }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error === "invalid_grant" ? "Google access has expired or was withdrawn. Connect Gmail again (npm run gmail:connect)." : `Google sign-in failed: ${j.error_description || j.error || r.status}`);
    access = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1e3 };
    return access.value;
  }
  async function deliver(message) {
    const [raw, bearer] = await Promise.all([message.build(), token()]);
    const r = await fetch(sendUrl, { method: "POST", signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "message/rfc822" }, body: raw });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(`Gmail did not accept the message: ${j.error?.message || r.status}`); }
    const envelope = message.getEnvelope();
    return { envelope, messageId: message.messageId(), accepted: envelope.to, rejected: [] };
  }
  return { name: "gmail-api", version: "1.0.0",
    send: (mail, cb) => { deliver(mail.message).then(i => cb(null, i), cb); },
    verify: async () => { await token(); return true; } };
}

/* ---- used by scripts/gmail-connect.js ---- */
export function signInUrl({ clientId, redirect, state, challenge }) {
  return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: GMAIL_SCOPE,
    access_type: "offline", prompt: "consent", state, code_challenge: challenge, code_challenge_method: "S256" });
}
export function setEnvLine(text, key, value) {
  const re = new RegExp(`^${key}=.*$`, "m"), line = `${key}=${value}`;
  return re.test(text) ? text.replace(re, () => line) : `${text}${!text || text.endsWith("\n") ? "" : "\n"}${line}\n`;
}
