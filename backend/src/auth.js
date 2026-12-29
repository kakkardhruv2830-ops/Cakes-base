// Sessions (random token in an HTTP-only cookie, only its SHA-256 stored), password hashing,
// role-based access control. Customer and admin sessions use separate cookies.
import bcrypt from "bcryptjs";
import { db, HttpError, isProd, randomToken, sha256 } from "./core.js";

export const COOKIE = { customer: "sb_sid", admin: "sb_aid" };
const TTL = { customer: 30 * 864e5, admin: 12 * 36e5 };   // 30 days / 12 hours
const cookieOpts = (kind, maxAge) => ({ httpOnly: true, sameSite: "lax", secure: isProd, path: kind === "admin" ? "/api/admin" : "/api", maxAge });

export const hashPassword = pw => bcrypt.hash(pw, 12);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);

export async function startSession(req, res, user, kind) {
  const token = randomToken();
  await db.session.create({ data: { tokenHash: sha256(token), userId: user.id, kind, expiresAt: new Date(Date.now() + TTL[kind]), ip: req.ip || "", userAgent: (req.get("user-agent") || "").slice(0, 200) } });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null } });
  res.cookie(COOKIE[kind], token, cookieOpts(kind, TTL[kind]));
}
export async function endSession(req, res, kind) {
  const t = req.cookies?.[COOKIE[kind]];
  if (t) await db.session.deleteMany({ where: { tokenHash: sha256(t) } });
  res.clearCookie(COOKIE[kind], cookieOpts(kind));
}
/* after a password change/reset: sign out every other session */
export const dropSessions = (userId, exceptToken) =>
  db.session.deleteMany({ where: { userId, ...(exceptToken ? { NOT: { tokenHash: sha256(exceptToken) } } : {}) } });

async function userFrom(req, kind) {
  const t = req.cookies?.[COOKIE[kind]];
  if (!t) return null;
  const s = await db.session.findUnique({ where: { tokenHash: sha256(t) }, include: { user: true } });
  if (!s || s.kind !== kind || s.expiresAt < new Date() || s.user.disabled) return null;
  return s.user;
}

/* ---------- forgot password (admins; owner, 29 Dec 2026) ----------
   A temporary password is emailed. It works once, for 30 minutes, and only its hash is stored. The current
   password keeps working until the temporary one is used, so a stranger asking for one can't lock an admin out. */
export const FORGOT_MINUTES = 30;
const FORGOT = "RESET_PASSWORD", forgotHash = (userId, temp) => sha256(`${userId}:${temp}`);
export const tempPassword = () => randomToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 12) + "7a";
export const dropForgot = userId => db.authToken.deleteMany({ where: { userId, type: FORGOT, usedAt: null } });
/* the temporary password, or null when this admin already got 3 in the last hour */
export async function newForgot(userId) {
  if (await db.authToken.count({ where: { userId, type: FORGOT, createdAt: { gt: new Date(Date.now() - 36e5) } } }) >= 3) return null;
  const temp = tempPassword();
  await db.authToken.create({ data: { userId, type: FORGOT, tokenHash: forgotHash(userId, temp), expiresAt: new Date(Date.now() + FORGOT_MINUTES * 6e4) } });
  return temp;
}
/* true once per temporary password: it becomes the password and has to be changed straight away */
async function useForgot(user, password) {
  const now = new Date();
  const n = await db.authToken.updateMany({ where: { userId: user.id, type: FORGOT, tokenHash: forgotHash(user.id, password), usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
  if (!n.count) return null;
  const u = await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
  await dropForgot(user.id); await dropSessions(user.id);
  return u;
}

const DUMMY = bcrypt.hashSync("timing-equaliser", 12);   // same work for unknown emails
/* failed-login lockout: 8 wrong passwords lock the account for 15 minutes */
export async function verifyLogin(email, password) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  const generic = new HttpError(401, "That email and password don't match.");
  /* unknown email, or a customer (customers have no password: they use email codes) */
  if (!user || !user.passwordHash) { await bcrypt.compare(password, DUMMY); throw generic; }
  /* also for an account locked after wrong passwords: that is when people ask for a new one */
  if (!user.disabled) { const u = await useForgot(user, password.trim()); if (u) return u; }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(429, "Too many wrong passwords. Try again in 15 minutes.");
  if (!(await checkPassword(password, user.passwordHash))) {
    const n = user.failedLogins + 1;
    await db.user.update({ where: { id: user.id }, data: { failedLogins: n, lockedUntil: n >= 8 ? new Date(Date.now() + 15 * 6e4) : null } });
    throw generic;
  }
  if (user.disabled) throw new HttpError(403, "This account is disabled. Please contact us.");
  return user;
}

export const ADMIN_ROLES = ["OWNER", "MANAGER", "INVENTORY_MANAGER", "ORDER_MANAGER"];
export const ROLE_LABEL = { OWNER: "Owner", MANAGER: "Manager", INVENTORY_MANAGER: "Inventory Manager", ORDER_MANAGER: "Order Manager" };
/* every permission the owner can hand out (Owner has all of them) */
export const ALL_PERMS = ["dashboard", "products:read", "products:write", "inventory:read", "inventory:write", "orders:read", "orders:write",
  "invoices:read", "invoices:write", "customers:read", "customers:write", "reports", "settings:read", "settings:write", "settings:smtp", "emails:read", "activity:read", "users:manage"];
export const PERMS = {
  OWNER: ["*"],
  MANAGER: ["dashboard", "products:read", "products:write", "inventory:read", "inventory:write", "orders:read", "orders:write",
    "customers:read", "customers:write", "invoices:read", "invoices:write", "reports", "settings:read", "emails:read"],
  INVENTORY_MANAGER: ["dashboard", "products:read", "products:write", "inventory:read", "inventory:write"],
  ORDER_MANAGER: ["dashboard", "orders:read", "orders:write", "invoices:read", "invoices:write", "customers:read", "products:read", "inventory:read", "emails:read"],
};
const extra = u => { try { const x = JSON.parse(u.permissions || "[]"); return Array.isArray(x) ? x.filter(p => ALL_PERMS.includes(p)) : []; } catch { return []; } };
export const permsOf = user => [...new Set([...(PERMS[user.role] || []), ...extra(user)])];
export const can = (user, perm) => !!user && permsOf(user).some(p => p === "*" || p === perm);

export const loadCustomer = async (req, _res, next) => { req.user = await userFrom(req, "customer"); next(); };
export const requireCustomer = (req, _res, next) => next(req.user ? undefined : new HttpError(401, "Please log in."));

export const loadAdmin = async (req, _res, next) => {
  const u = await userFrom(req, "admin");
  req.user = u && ADMIN_ROLES.includes(u.role) ? u : null; req.perms = req.user ? permsOf(req.user) : []; next();
};
/* requireAdmin("orders:write"). Until the first-login password change is done, only that is allowed. */
export const requireAdmin = perm => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, "Please sign in."));
  if (req.user.mustChangePassword) return next(new HttpError(403, "Please change your password first.", { mustChangePassword: true }));
  if (perm && !can(req.user, perm)) return next(new HttpError(403, "Your role doesn't allow this."));
  next();
};

export const PASSWORD_RULE = "Use at least 8 characters.";
export const okPassword = pw => typeof pw === "string" && pw.length >= 8 && pw.length <= 200;
export const publicUser = u => u && ({ id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, roleLabel: ROLE_LABEL[u.role], emailVerified: !!u.emailVerifiedAt, mustChangePassword: u.mustChangePassword,
  company: u.company || "", gstin: u.gstin || "", createdAt: u.createdAt });
