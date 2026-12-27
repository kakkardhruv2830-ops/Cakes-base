// Bulk enquiries from the website forms (footer and Contact page), owner 26 Dec 2026.
// Saved first, then emailed to the order team; the customer is told "received" only once it is saved.
// Admin → Enquiries lists them, so an email that fails or lands in spam loses nothing.
import { db, HttpError } from "./core.js";
import { esc, layout, sendMail, smtpConfigured } from "./mail.js";

const PUBLIC_URL = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "http://127.0.0.1:5173";
export const enquiryView = r => ({ id: r.id, name: r.name, phone: r.phone, product: r.product, message: r.message, source: r.source, status: r.status, at: r.createdAt, resolvedAt: r.resolvedAt });

export async function createEnquiry({ name, phone, product, message, source }) {
  const since = ms => ({ gt: new Date(Date.now() - ms) });
  /* the same enquiry sent twice (double tap, or a retry after a lost reply) is kept once */
  const same = await db.enquiry.findFirst({ where: { name, phone, product, message, createdAt: since(10 * 6e4) } });
  if (same) return same;
  if (await db.enquiry.count({ where: { phone, createdAt: since(864e5) } }) >= 5) throw new HttpError(429, "You've already sent several enquiries today. Our team will contact you soon.");
  const r = await db.enquiry.create({ data: { name, phone, product, message, source } });
  notifyTeam(r).catch(e => console.error("enquiry mail", e.message));
  return r;
}

async function notifyTeam(r) {
  if (!smtpConfigured()) return;
  const team = await db.user.findMany({ where: { role: { in: ["OWNER", "MANAGER", "ORDER_MANAGER"] }, disabled: false } });
  for (const a of team) await sendMail({ to: a.email, kind: "admin_enquiry", subject: `Bulk enquiry from ${r.name.replace(/[\r\n]+/g, " ")}`,
    html: layout("New bulk enquiry", `<p><b>${esc(r.name)}</b> sent an enquiry from the website.</p>
<p><b>Phone:</b> ${esc(r.phone)}<br><b>Product:</b> ${esc(r.product || "Not given")}</p>${r.message ? `<p style="white-space:pre-wrap">${esc(r.message)}</p>` : ""}`,
      { url: `${PUBLIC_URL.replace(/\/$/, "")}/admin/enquiries`, label: "Open enquiries" }),
    text: `Bulk enquiry from ${r.name}, ${r.phone}. Product: ${r.product || "Not given"}. ${r.message}` });
}
