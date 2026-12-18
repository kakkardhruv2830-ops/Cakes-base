/* Customer accounts: login with an email and a 6-digit one-time code, saved addresses, PIN-code lookup.
   POST /auth/request       { email }        → emails a code (always answers ok; never says if the email is known)
   POST /auth/verify        { email, code }  → sets the session cookie, returns the customer
   GET  /auth/me (null when logged out) · POST /auth/logout
   PATCH /account           { name, phone }
   GET/POST /account/addresses · PATCH/DELETE /account/addresses/:id · POST /account/addresses/:id/default
   GET  /account/orders
   GET  /pincode/:pin       → { city, state, areas[] } (India Post, cached) */
import crypto from "node:crypto";
import express from "express";
import { HttpError, rateLimit } from "../http.js";

export const COOKIE = "sb_session";
const str = (v, max) => (v == null ? "" : String(v)).trim().slice(0, max);
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const MAX_TRIES = 5, MAX_ADDRESSES = 20;

const readCookie = (req, name) => {
  for (const part of (req.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
};

/* the signed-in customer (or null) for any route */
export function customerOf(db, req) {
  const t = readCookie(req, COOKIE);
  if (!t || t.length > 100) return null;
  const s = db.prepare("SELECT customer_id, expires_at FROM sessions WHERE id = ?").get(sha(t));
  if (!s || s.expires_at < Date.now()) return null;
  return db.prepare("SELECT id, email, name, phone FROM customers WHERE id = ?").get(s.customer_id) || null;
}
export const needCustomer = db => (req, res, next) => {
  req.customer = customerOf(db, req);
  if (!req.customer) return next(new HttpError(401, "Please log in first."));
  next();
};

export function validateAddress(raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  const out = { label: str(a.label, 30) || null, name: str(a.name, 80), phone: str(a.phone, 30), company: str(a.company, 120) || null,
    gstin: str(a.gstin, 15).toUpperCase() || null, line1: str(a.line1, 120), line2: str(a.line2, 120) || null,
    city: str(a.city, 60), state: str(a.state, 60), pin: str(a.pin, 10) };
  const e = [];
  if (!out.name) e.push("Please add the name for this address.");
  if ((out.phone.match(/\d/g) || []).length < 10 || !/^[+\d\s()\-.]+$/.test(out.phone)) e.push("Please add a 10-digit phone number.");
  if (!out.line1) e.push("Please add the house / shop and street.");
  if (!/^[1-9]\d{5}$/.test(out.pin)) e.push("The PIN code should be 6 digits.");
  if (!out.city) e.push("Please add the city.");
  if (!out.state) e.push("Please add the state.");
  if (out.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(out.gstin)) e.push("That GSTIN does not look right (15 characters).");
  if (e.length) throw new HttpError(422, e[0], { errors: e });
  return out;
}
export const addressView = a => ({ id: a.id, label: a.label, name: a.name, phone: a.phone, company: a.company, gstin: a.gstin,
  line1: a.line1, line2: a.line2, city: a.city, state: a.state, pin: a.pin, isDefault: !!a.is_default });

export function accountRoutes({ db, config, notifier, log, fetchImpl = fetch }) {
  const r = express.Router();
  const json = express.json({ limit: "8kb" });
  const auth = needCustomer(db);
  const otpMinutes = config.otpMinutes || 10, sessionDays = config.sessionDays || 30, cookieSecure = config.cookieSecure || "auto";
  const pincodeApi = config.pincodeApi || "https://api.postalpincode.in/pincode/";
  const secure = req => cookieSecure === "auto" ? req.secure : cookieSecure === "1";
  const setCookie = (req, res, value, maxAgeMs) => res.cookie(COOKIE, value, { httpOnly: true, sameSite: "lax", secure: secure(req), path: "/", maxAge: maxAgeMs });
  const me = c => ({ email: c.email, name: c.name || "", phone: c.phone || "" });

  /* ---- login ---- */
  const emailKey = req => "e:" + str(req.body?.email, 200).toLowerCase();
  r.post("/auth/request", json,
    rateLimit({ max: 10, windowMs: 15 * 60e3 }),                                   /* per IP */
    rateLimit({ max: 4, windowMs: 15 * 60e3, key: emailKey, message: "Too many codes for this email. Please wait 15 minutes." }),
    async (req, res) => {
      const email = str(req.body?.email, 200).toLowerCase();
      if (!EMAIL.test(email)) throw new HttpError(422, "Please enter a valid email address.");
      const last = db.prepare("SELECT created_at FROM login_codes WHERE email = ? ORDER BY id DESC LIMIT 1").get(email);
      if (last && Date.now() - last.created_at < 30e3) throw new HttpError(429, "A code was just sent. Please wait 30 seconds before asking again.");
      /* a live site without email must not hand out codes through its log */
      if (!notifier.customerMail && config.production) throw new HttpError(503, "Login is not available right now. Please call us.");
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
      db.prepare("UPDATE login_codes SET used = 1 WHERE email = ? AND used = 0").run(email);   /* only the newest code works */
      db.prepare("INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?)")
        .run(email, sha(`${email}|${code}`), Date.now() + otpMinutes * 60e3, Date.now());
      const sent = await notifier.loginCode?.(email, code, otpMinutes);
      if (!notifier.customerMail) log.info?.(`[login] email is off — code for ${email}: ${code} (local testing only; set SMTP_* to email it)`);
      else if (!sent) throw new HttpError(502, "We could not send the email just now. Please try again in a minute.");
      res.json({ ok: true, minutes: otpMinutes });
    });

  r.post("/auth/verify", json, rateLimit({ max: 30, windowMs: 15 * 60e3 }), (req, res) => {
    const email = str(req.body?.email, 200).toLowerCase(), code = str(req.body?.code, 10).replace(/\s/g, "");
    if (!EMAIL.test(email) || !/^\d{6}$/.test(code)) throw new HttpError(422, "Enter the 6-digit code from the email.");
    const row = db.prepare("SELECT * FROM login_codes WHERE email = ? AND used = 0 ORDER BY id DESC LIMIT 1").get(email);
    if (!row || row.expires_at < Date.now()) throw new HttpError(422, "That code has expired. Please ask for a new one.");
    if (row.attempts >= MAX_TRIES) throw new HttpError(422, "Too many wrong tries. Please ask for a new code.");
    const want = Buffer.from(row.code_hash), got = Buffer.from(sha(`${email}|${code}`));
    const anyCode = config.devAnyOtp && !notifier.customerMail && !config.production;
    if (!anyCode && !crypto.timingSafeEqual(want, got)) {
      db.prepare("UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?").run(row.id);
      const left = MAX_TRIES - row.attempts - 1;
      throw new HttpError(422, left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Please ask for a new code.");
    }
    const token = crypto.randomBytes(32).toString("base64url"), maxAge = sessionDays * 864e5;
    const c = db.transaction(() => {
      db.prepare("UPDATE login_codes SET used = 1 WHERE id = ?").run(row.id);
      db.prepare("INSERT INTO customers (email) VALUES (?) ON CONFLICT(email) DO NOTHING").run(email);
      const c = db.prepare("SELECT * FROM customers WHERE email = ?").get(email);
      db.prepare("UPDATE customers SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(c.id);
      db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
      db.prepare("INSERT INTO sessions (id, customer_id, expires_at) VALUES (?, ?, ?)").run(sha(token), c.id, Date.now() + maxAge);
      return c;
    })();
    setCookie(req, res, token, maxAge);
    res.json(me(c));
  });

  /* null when logged out (a normal answer, not an error) */
  r.get("/auth/me", (req, res) => { const c = customerOf(db, req); res.set("Cache-Control", "no-store").json(c ? me(c) : null); });
  r.post("/auth/logout", (req, res) => {
    const t = readCookie(req, COOKIE);
    if (t) db.prepare("DELETE FROM sessions WHERE id = ?").run(sha(t));
    res.clearCookie(COOKIE, { path: "/" }).json({ ok: true });
  });

  /* ---- profile ---- */
  r.patch("/account", auth, json, (req, res) => {
    const name = str(req.body?.name, 80), phone = str(req.body?.phone, 30);
    if (phone && ((phone.match(/\d/g) || []).length < 10 || !/^[+\d\s()\-.]+$/.test(phone))) throw new HttpError(422, "Please add a 10-digit phone number.");
    db.prepare("UPDATE customers SET name = ?, phone = ? WHERE id = ?").run(name || null, phone || null, req.customer.id);
    res.json(me(db.prepare("SELECT * FROM customers WHERE id = ?").get(req.customer.id)));
  });

  /* ---- addresses ---- */
  const list = id => db.prepare("SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, updated_at DESC").all(id).map(addressView);
  const mine = (req, id) => { const a = db.prepare("SELECT * FROM addresses WHERE id = ? AND customer_id = ?").get(+id || 0, req.customer.id); if (!a) throw new HttpError(404, "Address not found."); return a; };
  const makeDefault = (cid, id) => db.transaction(() => {
    db.prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ?").run(cid);
    db.prepare("UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?").run(id, cid);
  })();

  r.get("/account/addresses", auth, (req, res) => res.set("Cache-Control", "no-store").json({ items: list(req.customer.id) }));
  r.post("/account/addresses", auth, json, (req, res) => {
    const a = validateAddress(req.body), cid = req.customer.id;
    const n = db.prepare("SELECT COUNT(*) n FROM addresses WHERE customer_id = ?").get(cid).n;
    if (n >= MAX_ADDRESSES) throw new HttpError(422, `You can keep up to ${MAX_ADDRESSES} addresses. Delete one first.`);
    const id = db.prepare(`INSERT INTO addresses (customer_id, label, name, phone, company, gstin, line1, line2, city, state, pin)
      VALUES (@cid, @label, @name, @phone, @company, @gstin, @line1, @line2, @city, @state, @pin)`).run({ ...a, cid }).lastInsertRowid;
    if (!n || req.body?.isDefault) makeDefault(cid, id);
    /* first address also fills an empty profile */
    db.prepare("UPDATE customers SET name = COALESCE(name, ?), phone = COALESCE(phone, ?) WHERE id = ?").run(a.name, a.phone, cid);
    res.status(201).json({ id: Number(id), items: list(cid) });
  });
  r.patch("/account/addresses/:id", auth, json, (req, res) => {
    const old = mine(req, req.params.id), a = validateAddress(req.body);
    db.prepare(`UPDATE addresses SET label=@label, name=@name, phone=@phone, company=@company, gstin=@gstin, line1=@line1, line2=@line2,
      city=@city, state=@state, pin=@pin, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=@id`).run({ ...a, id: old.id });
    if (req.body?.isDefault) makeDefault(req.customer.id, old.id);
    res.json({ id: old.id, items: list(req.customer.id) });
  });
  r.post("/account/addresses/:id/default", auth, (req, res) => { const a = mine(req, req.params.id); makeDefault(req.customer.id, a.id); res.json({ items: list(req.customer.id) }); });
  r.delete("/account/addresses/:id", auth, (req, res) => {
    const a = mine(req, req.params.id), cid = req.customer.id;
    db.prepare("DELETE FROM addresses WHERE id = ?").run(a.id);
    if (a.is_default) { const next = db.prepare("SELECT id FROM addresses WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1").get(cid); if (next) makeDefault(cid, next.id); }
    res.json({ items: list(cid) });
  });

  /* ---- the customer's orders ---- */
  r.get("/account/orders", auth, (req, res) => {
    const rows = db.prepare(`SELECT o.ref, o.token, o.status, o.total, o.invoice_no, o.created_at, o.paid_at,
        (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count
      FROM orders o WHERE customer_id = ? ORDER BY id DESC LIMIT 50`).all(req.customer.id);
    res.set("Cache-Control", "no-store").json({ items: rows.map(o => ({ ref: o.ref, token: o.token, status: o.status, total: o.total,
      invoiceNo: o.invoice_no, createdAt: o.created_at, paidAt: o.paid_at, itemCount: o.item_count })) });
  });

  /* ---- PIN code → city, state, areas ---- */
  const pinLimit = rateLimit({ max: 60, windowMs: 10 * 60e3 });
  r.get("/pincode/:pin", pinLimit, async (req, res) => {
    const pin = String(req.params.pin);
    if (!/^[1-9]\d{5}$/.test(pin)) throw new HttpError(422, "A PIN code is 6 digits.");
    const hit = db.prepare("SELECT data, fetched_at FROM pincodes WHERE pin = ?").get(pin);
    const fresh = hit && Date.now() - hit.fetched_at < (JSON.parse(hit.data).state ? 90 : 1) * 864e5;
    let data = fresh ? JSON.parse(hit.data) : null;
    if (!data) {
      try {
        const ctl = AbortSignal.timeout(6000);
        const j = await (await fetchImpl(pincodeApi + pin, { signal: ctl })).json();
        const po = (j?.[0]?.Status === "Success" && Array.isArray(j[0].PostOffice)) ? j[0].PostOffice : [];
        const pick = k => { const n = {}; for (const p of po) if (p[k]) n[p[k]] = (n[p[k]] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || ""; };
        data = po.length ? { city: pick("District"), state: pick("State"), areas: [...new Set(po.map(p => p.Name).filter(Boolean))].slice(0, 30) } : {};
        db.prepare("INSERT INTO pincodes (pin, data, fetched_at) VALUES (?, ?, ?) ON CONFLICT(pin) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at")
          .run(pin, JSON.stringify(data), Date.now());
      } catch (err) {
        log.error?.(`[pincode] ${pin}: ${err.message}`);
        if (hit) data = JSON.parse(hit.data);
        else throw new HttpError(503, "PIN lookup is not available right now. Please type the city and state.");
      }
    }
    if (!data.state) throw new HttpError(404, "We could not find that PIN code. Please check it, or type the city and state.");
    res.set("Cache-Control", "public, max-age=86400").json({ pin, ...data });
  });

  return r;
}
