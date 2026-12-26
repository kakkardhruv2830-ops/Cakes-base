// Customer email OTP: six-digit codes for login and signup.
// - codes come from crypto.randomInt and are stored only as an HMAC (secret OTP_SECRET + challenge id)
// - valid 5 minutes, 5 tries per challenge, single use; a new request voids the older ones
// - owner's request (Dec 2026): like other shops, the login form says when an email has no account (so the
//   customer can create one) and the signup form says when it already has one; abuse is held back by the
//   per-IP and per-email limits. The email is sent before answering, so a failed send is reported honestly.
import crypto from "node:crypto";
import { db, HttpError, isProd, transact } from "./core.js";
import { mailOtp } from "./mail.js";

export const OTP_TTL_MS = 5 * 60e3;
export const OTP_MAX_TRIES = 5;
export const OTP_RESEND_S = 60;
const PER_EMAIL_HOUR = 5;      // codes per email address per hour (each purpose)

const SECRET = process.env.OTP_SECRET || (isProd ? null : crypto.randomBytes(32).toString("hex"));
if (!SECRET) throw new Error("OTP_SECRET must be set in production (a long random string).");
if (!process.env.OTP_SECRET) console.warn("OTP_SECRET is not set: using a temporary secret (codes stop working after a restart).");

const hmac = (publicId, code) => crypto.createHmac("sha256", SECRET).update(`${publicId}:${code}`).digest("hex");
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const maskEmail = e => {
  const [u, d = ""] = e.split("@");
  const keep = u.length <= 2 ? u.slice(0, 1) : u.slice(0, 2);
  return `${keep}${"•".repeat(Math.max(2, Math.min(6, u.length - keep.length)))}@${d}`;
};
const GENERIC = "That code isn't right or has expired. Please check it or ask for a new one.";

/* purpose LOGIN | SIGNUP; for SIGNUP, name is kept on the challenge until the code is confirmed */
export async function requestOtp({ email, purpose, name = "", ip = "", userId = null }) {
  const now = Date.now();
  const user = await db.user.findUnique({ where: { email } });
  /* LOGIN needs an active customer account; SIGNUP and EMAIL_CHANGE need an address nobody uses yet */
  if (purpose === "LOGIN") {
    if (!user) return { exists: false };
    if (user.role !== "CUSTOMER") throw new HttpError(403, "Please use the staff sign-in for this email address.");
    if (user.disabled) throw new HttpError(403, "This account is disabled. Please contact us.");
  } else if (user) {
    if (purpose === "SIGNUP") return { exists: true };
    throw new HttpError(409, "That email address is already used by another account.", { field: "email" });
  }
  const recent = await db.otpChallenge.findMany({ where: { email, purpose, createdAt: { gte: new Date(now - 36e5) } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (recent[0]) {
    const wait = Math.ceil((recent[0].createdAt.getTime() + OTP_RESEND_S * 1e3 - now) / 1e3);
    if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for a new code.`, { retryAfter: wait });
  }
  if (recent.length >= PER_EMAIL_HOUR) throw new HttpError(429, "Too many codes requested for this email address. Please try again in an hour.");

  const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
  const publicId = crypto.randomBytes(24).toString("base64url");
  await transact(() => [
    db.otpChallenge.updateMany({ where: { email, purpose, consumedAt: null, invalidatedAt: null }, data: { invalidatedAt: new Date() } }),
    db.otpChallenge.create({ data: { publicId, email, purpose, codeHash: hmac(publicId, code), name, deliverable: true, userId, expiresAt: new Date(now + OTP_TTL_MS), ip } }),
  ]);
  /* NOT_CONFIGURED (no SMTP yet) is not an error here: the route reports emailConfigured:false and, outside
     production, the code is printed in the server console for local testing */
  const sent = await mailOtp(email, code, purpose, name || user?.name);
  if (sent.status === "FAILED") {
    await db.otpChallenge.update({ where: { publicId }, data: { invalidatedAt: new Date() } });
    throw new HttpError(502, "We couldn't send the email just now. Please check the address and try again in a minute.");
  }
  return { challenge: publicId, email: maskEmail(email), expiresIn: OTP_TTL_MS / 1e3, resendIn: OTP_RESEND_S };
}

/* returns the confirmed challenge, or throws one generic message (with tries left) */
export async function checkOtp(publicId, code, purpose) {
  const c = await db.otpChallenge.findUnique({ where: { publicId: String(publicId || "") } });
  if (!c || c.purpose !== purpose || c.consumedAt || c.invalidatedAt || c.expiresAt < new Date()) throw new HttpError(400, GENERIC, { expired: true });
  if (c.attempts >= OTP_MAX_TRIES) throw new HttpError(400, "Too many wrong attempts. Please ask for a new code.", { expired: true });
  /* count the try first (atomically), then compare */
  const used = await db.otpChallenge.updateMany({ where: { id: c.id, attempts: { lt: OTP_MAX_TRIES }, consumedAt: null }, data: { attempts: { increment: 1 } } });
  if (!used.count) throw new HttpError(400, "Too many wrong attempts. Please ask for a new code.", { expired: true });
  const ok = /^\d{6}$/.test(String(code)) && sameHash(hmac(c.publicId, String(code)), c.codeHash) && c.deliverable;
  if (!ok) {
    const left = OTP_MAX_TRIES - (c.attempts + 1);
    if (left <= 0) throw new HttpError(400, "Too many wrong attempts. Please ask for a new code.", { expired: true });
    throw new HttpError(400, `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`, { triesLeft: left });
  }
  const done = await db.otpChallenge.updateMany({ where: { id: c.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (!done.count) throw new HttpError(400, GENERIC, { expired: true });
  return c;
}

/* housekeeping: drop challenges older than a day */
export const purgeOtps = () => db.otpChallenge.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 864e5) } } });
