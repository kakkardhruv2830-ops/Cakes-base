/* The owner's inbox: list, read and update enquiries, download logos, export CSV.
   Every route needs Authorization: Bearer <ADMIN_TOKEN>. */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { HttpError } from "../http.js";
import { loadProfile, pricingTable, saveHsn, savePricing, saveProfile } from "../pricing.js";
import { DEFAULT_PROFILE } from "../invoice.js";
import { markPaid, nextInvoiceInfo, ORDER_STATUSES, orderView, sendInvoice } from "./orders.js";

export const STATUSES = ["new", "contacted", "quoted", "won", "lost", "spam"];

const csvCell = v => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;              /* stop spreadsheet formula injection */
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function adminRoutes({ db, config, notifier = {} }) {
  const r = express.Router();
  r.use(express.json({ limit: "16kb" }));
  const byRef = db.prepare("SELECT * FROM enquiries WHERE ref = ?");
  const itemsOf = db.prepare("SELECT * FROM enquiry_items WHERE enquiry_id = ? ORDER BY id");
  const activityOf = db.prepare("SELECT status_from, status_to, note, created_at FROM activity WHERE enquiry_id = ? ORDER BY id");
  const find = ref => { const e = byRef.get(ref); if (!e) throw new HttpError(404, "No enquiry with that reference."); return e; };
  const shape = e => { const { ip_hash, user_agent, ...rest } = e; return rest; };

  r.get("/stats", (req, res) => {
    const rows = db.prepare("SELECT status, COUNT(*) n FROM enquiries GROUP BY status").all();
    res.json({ statuses: STATUSES, counts: Object.fromEntries(STATUSES.map(s => [s, rows.find(x => x.status === s)?.n || 0])) });
  });

  const filter = q => {
    const where = [], args = {};
    if (q.status && STATUSES.includes(q.status)) { where.push("status = @status"); args.status = q.status; }
    else if (q.status === "open") where.push("status IN ('new','contacted','quoted')");
    const term = String(q.q || "").trim().slice(0, 80);
    if (term) { where.push("(ref LIKE @t OR name LIKE @t OR phone LIKE @t OR email LIKE @t OR product LIKE @t OR message LIKE @t)"); args.t = `%${term}%`; }
    return { sql: where.length ? "WHERE " + where.join(" AND ") : "", args };
  };

  r.get("/enquiries", (req, res) => {
    const { sql, args } = filter(req.query);
    const limit = Math.min(100, Math.max(1, +req.query.limit || 30)), offset = Math.max(0, +req.query.offset || 0);
    const total = db.prepare(`SELECT COUNT(*) n FROM enquiries ${sql}`).get(args).n;
    const rows = db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM enquiry_items i WHERE i.enquiry_id = e.id) AS item_count,
        (SELECT COUNT(*) FROM enquiry_items i WHERE i.enquiry_id = e.id AND i.custom = 1) AS custom_count
      FROM enquiries e ${sql} ORDER BY e.id DESC LIMIT @limit OFFSET @offset`).all({ ...args, limit, offset });
    res.json({ total, limit, offset, items: rows.map(shape) });
  });

  r.get("/enquiries/:ref", (req, res) => {
    const e = find(req.params.ref);
    res.json({ ...shape(e), items: itemsOf.all(e.id), activity: activityOf.all(e.id) });
  });

  r.patch("/enquiries/:ref", (req, res) => {
    const e = find(req.params.ref);
    const status = req.body?.status, note = String(req.body?.note ?? "").trim().slice(0, 2000);
    if (status != null && !STATUSES.includes(status)) throw new HttpError(422, `status must be one of: ${STATUSES.join(", ")}`);
    const moved = status != null && status !== e.status;
    if (!moved && !note) throw new HttpError(422, "Nothing to change: send a new status or a note.");
    db.transaction(() => {
      if (moved) db.prepare("UPDATE enquiries SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(status, e.id);
      else db.prepare("UPDATE enquiries SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(e.id);
      db.prepare("INSERT INTO activity (enquiry_id, status_from, status_to, note) VALUES (?, ?, ?, ?)")
        .run(e.id, moved ? e.status : null, moved ? status : null, note || null);
    })();
    const n = byRef.get(e.ref);
    res.json({ ...shape(n), items: itemsOf.all(n.id), activity: activityOf.all(n.id) });
  });

  /* ---- price list ---- */
  r.get("/pricing", (req, res) => res.json(pricingTable(db)));
  r.put("/pricing", (req, res) => { db.transaction(() => { savePricing(db, req.body); saveHsn(db, req.body?.hsn); })(); res.json(pricingTable(db)); });

  /* seller details on the tax invoice, and the invoice number series */
  const profileView = () => { const n = nextInvoiceInfo(db); return { ...DEFAULT_PROFILE, ...loadProfile(db), fy: n.fy, nextNo: n.next, example: `${n.prefix}/${n.fy}/${n.next}` }; };
  r.get("/invoice-settings", (req, res) => res.json(profileView()));
  r.put("/invoice-settings", (req, res) => { const n = nextInvoiceInfo(db); saveProfile(db, req.body, { fy: n.fy, nextNo: n.next }); res.json(profileView()); });

  /* ---- orders ---- */
  const orderByRef = ref => { const o = db.prepare("SELECT * FROM orders WHERE ref = ?").get(String(ref)); if (!o) throw new HttpError(404, "No order with that reference."); return o; };
  r.get("/orders", (req, res) => {
    const where = [], args = {};
    if (ORDER_STATUSES.includes(req.query.status)) { where.push("status = @status"); args.status = req.query.status; }
    else if (req.query.status === "open") where.push("status IN ('pending_payment','paid','processing','shipped')");
    const term = String(req.query.q || "").trim().slice(0, 80);
    if (term) { where.push("(ref LIKE @t OR invoice_no LIKE @t OR name LIKE @t OR phone LIKE @t OR email LIKE @t OR company LIKE @t)"); args.t = `%${term}%`; }
    const sql = where.length ? "WHERE " + where.join(" AND ") : "";
    const limit = Math.min(100, Math.max(1, +req.query.limit || 30)), offset = Math.max(0, +req.query.offset || 0);
    const total = db.prepare(`SELECT COUNT(*) n FROM orders ${sql}`).get(args).n;
    const rows = db.prepare(`SELECT o.ref, o.status, o.name, o.company, o.phone, o.total, o.invoice_no, o.created_at, o.paid_at, o.payment_claim,
        (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count,
        (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.custom = 1) AS custom_count
      FROM orders o ${sql} ORDER BY o.id DESC LIMIT @limit OFFSET @offset`).all({ ...args, limit, offset });
    const counts = Object.fromEntries(ORDER_STATUSES.map(s => [s, 0]));
    for (const c of db.prepare("SELECT status, COUNT(*) n FROM orders GROUP BY status").all()) counts[c.status] = c.n;
    res.json({ total, limit, offset, items: rows, counts, statuses: ORDER_STATUSES });
  });
  r.get("/orders/:ref", (req, res) => res.json(orderView(db, orderByRef(req.params.ref), { admin: true })));
  r.post("/orders/:ref/send-invoice", async (req, res) => {
    const o = orderByRef(req.params.ref);
    if (!o.invoice_no) throw new HttpError(422, "The invoice is issued when the order is marked paid.");
    if (!notifier.customerMail) throw new HttpError(503, "Email is off on the server (set SMTP_*), so the invoice cannot be sent.");
    if (!(await sendInvoice(db, notifier, o.ref))) throw new HttpError(502, "The email could not be sent. Please try again.");
    res.json(orderView(db, orderByRef(o.ref), { admin: true }));
  });
  r.patch("/orders/:ref", async (req, res) => {
    const o = orderByRef(req.params.ref);
    const status = req.body?.status, note = String(req.body?.note ?? "").trim().slice(0, 2000);
    /* awaiting payment → paid (owner records the payment) → processing → shipped → delivered; cancel any time before delivery */
    const allowed = { pending_payment: ["paid", "cancelled"], paid: ["processing", "shipped", "delivered", "cancelled"],
      processing: ["shipped", "delivered", "cancelled"], shipped: ["delivered", "cancelled"], delivered: [], cancelled: [] }[o.status] || [];
    if (status != null && status !== o.status && !allowed.includes(status)) {
      throw new HttpError(422, o.status === "pending_payment" ? "Mark this order as paid first." : allowed.length ? `From here the status can be: ${allowed.join(", ")}` : "This order is closed.");
    }
    if (status === "paid" && o.status !== "paid") {
      markPaid(db, o, String(req.body?.paymentRef ?? "").trim().slice(0, 120), note);
      await sendInvoice(db, notifier, o.ref);          /* order confirmed: invoice to the customer's login email */
      return res.json(orderView(db, orderByRef(o.ref), { admin: true }));
    }
    /* e-invoice details from the GST portal / billing software, printed on the invoice */
    const ei = req.body?.einvoice;
    if (ei && typeof ei === "object") {
      const v = k => String(ei[k] ?? "").trim().slice(0, k === "irn" ? 80 : 40) || null;
      if (v("irn") && !/^[a-f0-9]{64}$/i.test(v("irn"))) throw new HttpError(422, "An IRN is 64 letters and digits.");
      db.prepare("UPDATE orders SET irn = ?, ack_no = ?, ack_date = ?, vehicle_no = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?")
        .run(v("irn"), v("ackNo"), v("ackDate"), v("vehicleNo") && v("vehicleNo").toUpperCase(), o.id);
      if (status == null && !note) return res.json(orderView(db, orderByRef(o.ref), { admin: true }));
    }
    const moved = status != null && status !== o.status;
    if (!moved && !note) throw new HttpError(422, "Nothing to change: send a new status or a note.");
    db.transaction(() => {
      db.prepare(`UPDATE orders SET ${moved ? "status = @status," : ""} updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = @id`).run(moved ? { status, id: o.id } : { id: o.id });
      db.prepare("INSERT INTO order_activity (order_id, status_from, status_to, note) VALUES (?, ?, ?, ?)").run(o.id, moved ? o.status : null, moved ? status : null, note || null);
    })();
    res.json(orderView(db, orderByRef(o.ref), { admin: true }));
  });

  /* the customer's original logo file; always a download, never shown inline (SVG can hold scripts) */
  r.get("/logos/:id", (req, res) => {
    const l = db.prepare("SELECT * FROM logos WHERE id = ?").get(String(req.params.id));
    const file = l && path.join(config.dataDir, "uploads", l.file);
    if (!l || !fs.existsSync(file)) throw new HttpError(404, "Logo not found.");
    res.set({ "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store" });
    res.attachment(l.orig_name || l.file).type(l.mime).sendFile(file);
  });

  r.get("/export.csv", (req, res) => {
    const { sql, args } = filter(req.query);
    const rows = db.prepare(`SELECT e.ref, e.created_at, e.kind, e.status, e.name, e.phone, e.email, e.product, e.message, e.estimate,
        (SELECT group_concat(i.name || ' ' || i.size || ' ' || i.colour || ' x' || i.qty || CASE WHEN i.custom THEN ' +logo' ELSE '' END, '; ')
           FROM enquiry_items i WHERE i.enquiry_id = e.id) AS items
      FROM enquiries e ${sql} ORDER BY e.id DESC`).all(args);
    const head = ["ref", "created_at", "kind", "status", "name", "phone", "email", "product", "message", "sample_estimate_inr", "items"];
    const body = rows.map(r => [r.ref, r.created_at, r.kind, r.status, r.name, r.phone, r.email, r.product, r.message, r.estimate, r.items].map(csvCell).join(","));
    res.attachment(`enquiries-${new Date().toISOString().slice(0, 10)}.csv`).type("text/csv; charset=utf-8")
      .send("\uFEFF" + [head.join(","), ...body].join("\r\n"));
  });

  return r;
}
