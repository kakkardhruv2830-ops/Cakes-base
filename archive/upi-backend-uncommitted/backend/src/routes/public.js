/* Public API used by the website: catalogue, logo upload and enquiries (quote requests).
   Paid orders are in orders.js. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { checkItem, publicCatalogue } from "../catalogue.js";
import { HttpError, rateLimit } from "../http.js";
import { loadPricing } from "../pricing.js";

const MAX_ITEMS = 50;
const str = (v, max) => (v == null ? "" : String(v)).trim().slice(0, max);

/* what the file really is, from its first bytes; the browser's claimed type is not trusted */
function sniff(buf) {
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return { mime: "image/png", ext: ".png" };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: ".jpg" };
  const head = buf.subarray(0, 4096).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return { mime: "image/svg+xml", ext: ".svg" };
  return null;
}

export function validateEnquiry(body, pricing) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Send the enquiry as JSON.");
  const kind = body.kind === "bulk" ? "bulk" : body.kind === "quote" ? "quote" : null;
  if (!kind) throw new HttpError(400, 'kind must be "bulk" or "quote".');
  const name = str(body.name, 80), phone = str(body.phone, 30), email = str(body.email, 120);
  const errors = [];
  if (!name) errors.push("Please add your name.");
  if ((phone.match(/\d/g) || []).length < 7 || !/^[+\d\s()\-.]+$/.test(phone)) errors.push("Please add a phone number we can call.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("That email address does not look right.");
  const rawItems = body.items == null ? [] : body.items;
  if (!Array.isArray(rawItems)) errors.push("items must be a list.");
  else if (rawItems.length > MAX_ITEMS) errors.push(`At most ${MAX_ITEMS} items per enquiry.`);
  const items = [];
  if (Array.isArray(rawItems) && rawItems.length <= MAX_ITEMS) {
    rawItems.forEach((r, i) => { const c = checkItem(r, i, pricing); c.error ? errors.push(c.error) : items.push(c.item); });
  }
  if (errors.length) throw new HttpError(422, errors[0], { errors });
  return { kind, name, phone, email: email || null, product: str(body.product, 120) || null,
    message: str(body.message, 4000) || null, items };
}

export function publicRoutes({ db, config, notifier, log }) {
  const r = express.Router();
  const uploads = path.join(config.dataDir, "uploads");
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.logoMaxBytes, files: 1, fields: 5 } });
  const ipHash = req => crypto.createHash("sha256").update(String(req.ip)).digest("hex").slice(0, 16);

  r.get("/health", (req, res) => res.json({ ok: true, email: notifier.enabled }));
  r.get("/catalogue", (req, res) => res.json({ samplePrices: true, products: publicCatalogue() }));

  /* designer: the customer's original logo file, kept for printing. Returns an id the cart stores. */
  r.post("/logos", rateLimit({ max: config.uploadLimit, windowMs: 10 * 60e3 }), (req, res, next) => {
    upload.single("logo")(req, res, err => {
      if (err) return next(new HttpError(err.code === "LIMIT_FILE_SIZE" ? 413 : 400, err.code === "LIMIT_FILE_SIZE" ? "That file is over 5 MB." : "Upload one file in the \"logo\" field."));
      if (!req.file) return next(new HttpError(400, 'Upload one file in the "logo" field.'));
      const kind = sniff(req.file.buffer);
      if (!kind) return next(new HttpError(415, "Please use a PNG, JPG or SVG file."));
      const id = crypto.randomBytes(12).toString("hex");
      const file = id + kind.ext;
      fs.writeFileSync(path.join(uploads, file), req.file.buffer);
      const orig = str(req.file.originalname, 120).replace(/[^\w .()\-]+/g, "_") || null;
      db.prepare("INSERT INTO logos (id, file, mime, bytes, orig_name) VALUES (?, ?, ?, ?, ?)").run(id, file, kind.mime, req.file.size, orig);
      res.status(201).json({ id, type: kind.mime, bytes: req.file.size });
    });
  });

  const insertEnquiry = db.prepare(`INSERT INTO enquiries (ref, kind, name, phone, email, product, message, estimate, ip_hash, user_agent)
    VALUES (@ref, @kind, @name, @phone, @email, @product, @message, @estimate, @ip_hash, @user_agent)`);
  const insertItem = db.prepare(`INSERT INTO enquiry_items (enquiry_id, product_id, name, size, colour, qty, custom, logo_id, print_text, unit_price, line_total)
    VALUES (@enquiry_id, @product_id, @name, @size, @colour, @qty, @custom, @logo_id, @print_text, @unit_price, @line_total)`);
  const getLogo = db.prepare("SELECT * FROM logos WHERE id = ?");
  const save = db.transaction(e => {
    const tmp = "tmp-" + crypto.randomBytes(8).toString("hex");
    const id = insertEnquiry.run({ ...e, ref: tmp }).lastInsertRowid;
    /* reference the customer can quote on the phone: SB-<yy>-<4+ digit number> */
    const ref = `SB-${String(new Date().getUTCFullYear()).slice(2)}-${String(id).padStart(4, "0")}`;
    db.prepare("UPDATE enquiries SET ref = ? WHERE id = ?").run(ref, id);
    for (const it of e.items) insertItem.run({ ...it, enquiry_id: id });
    db.prepare("INSERT INTO activity (enquiry_id, status_to, note) VALUES (?, 'new', 'Received from the website')").run(id);
    return { id, ref };
  });

  r.post("/enquiries", rateLimit({ max: config.enquiryLimit, windowMs: 10 * 60e3 }), express.json({ limit: "64kb" }), async (req, res) => {
    /* bots fill the hidden "website" field; they get a normal-looking answer and nothing is stored */
    if (req.body && str(req.body.website, 200)) return res.status(201).json({ ref: "SB-00-0000", received: true });
    const e = validateEnquiry(req.body, loadPricing(db));
    for (const it of e.items) {
      if (it.logo_id && !getLogo.get(it.logo_id)) throw new HttpError(422, "The uploaded logo has expired. Please upload it again in the designer.");
    }
    e.estimate = e.items.reduce((s, it) => s + it.line_total, 0);
    const { ref } = save({ ...e, ip_hash: ipHash(req), user_agent: str(req.get("user-agent"), 200) || null });
    log.info?.(`[enquiry] ${ref} ${e.kind} · ${e.items.length} item(s)`);
    const logos = [...new Set(e.items.map(i => i.logo_id).filter(Boolean))].map(id => {
      const l = getLogo.get(id); return { ...l, path: path.join(uploads, l.file) };
    });
    notifier.enquiry({ ...e, ref }, e.items, logos);   /* not awaited: the customer is not kept waiting on email */
    res.status(201).json({ ref, received: true, estimate: e.estimate, samplePrices: true });
  });

  return r;
}
