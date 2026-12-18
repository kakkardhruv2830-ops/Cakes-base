/* Small HTTP helpers: errors with a status, a per-IP rate limit, CORS and security headers. */
import crypto from "node:crypto";

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

/* fixed-window limit per client IP, kept in memory (enough for one server process) */
export function rateLimit({ max, windowMs, key = req => req.ip, message = "Too many requests. Please wait a few minutes or call us." }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.until < now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now(), k = key(req);
    let h = hits.get(k);
    if (!h || h.until < now) { h = { n: 0, until: now + windowMs }; hits.set(k, h); }
    if (++h.n > max) {
      res.set("Retry-After", String(Math.ceil((h.until - now) / 1000)));
      return next(new HttpError(429, message));
    }
    next();
  };
}

export function cors(origins) {
  return (req, res, next) => {
    const o = req.get("origin");
    if (o && origins.includes(o)) {
      res.set({ "Access-Control-Allow-Origin": o, Vary: "Origin",
        "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Max-Age": "600" });
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  };
}

/* refuse writes that another website makes the customer's browser send (on top of SameSite cookies) */
export function sameSite(origins) {
  return (req, res, next) => {
    if (!/^(GET|HEAD|OPTIONS)$/.test(req.method) && req.get("sec-fetch-site") === "cross-site" && !origins.includes(req.get("origin")))
      return next(new HttpError(403, "This request was blocked."));
    next();
  };
}

export function securityHeaders(req, res, next) {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "SAMEORIGIN" });
  next();
}

/* Authorization: Bearer <ADMIN_TOKEN>, compared in constant time */
export function adminAuth(token) {
  const want = Buffer.from(token || "");
  return (req, res, next) => {
    if (want.length < 16) return next(new HttpError(503, "The inbox is switched off: set ADMIN_TOKEN (16+ characters) on the server."));
    const got = Buffer.from((req.get("authorization") || "").replace(/^Bearer\s+/i, ""));
    const ok = got.length === want.length && crypto.timingSafeEqual(got, want);
    if (!ok) return next(new HttpError(401, "Wrong or missing admin token."));
    next();
  };
}
