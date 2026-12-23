// Customer support requests about an order (Track Order → Contact Support, owner 21 Dec 2026).
// Saved with the order, shown on the admin order page, and emailed to the order team.
import { bad, db, HttpError } from "./core.js";
import { esc, layout, sendMail, smtpConfigured } from "./mail.js";

export const ISSUES = { DAMAGED: "Damaged product", WRONG_ITEM: "Wrong product received", MISSING: "Missing or short quantity", QUALITY: "Quality problem",
  DELIVERY: "Delivery problem", INVOICE: "Invoice or payment question", OTHER: "Something else" };
const PUBLIC_URL = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "http://127.0.0.1:5173";

export const supportView = r => ({ id: r.id, issue: r.issue, issueLabel: ISSUES[r.issue] || r.issue, item: r.itemLabel || "Whole order", message: r.message,
  phone: r.phone, status: r.status, at: r.createdAt, resolvedAt: r.resolvedAt });

export async function createSupport(user, o, { issue, itemId, message, phone }) {
  if (!ISSUES[issue]) throw bad("Please choose what the problem is.");
  const item = itemId ? o.items.find(i => i.id === itemId) : null;
  if (itemId && !item) throw bad("Please choose a product from this order.");
  /* a few per order per day is plenty: this stops repeated taps from flooding the team */
  const recent = await db.supportRequest.count({ where: { orderId: o.id, createdAt: { gt: new Date(Date.now() - 864e5) } } });
  if (recent >= 5) throw new HttpError(429, "You've already sent several requests for this order today. Our team will contact you soon.");
  const r = await db.supportRequest.create({ data: { orderId: o.id, userId: user.id, itemId: item?.id ?? null,
    itemLabel: item ? [item.productName, item.sizeLabel !== "One size" && item.sizeLabel, item.colourName].filter(Boolean).join(" — ") : "",
    issue, message, phone: phone || "" } });
  notifyTeam(o, r).catch(e => console.error("support mail", e.message));
  return r;
}

async function notifyTeam(o, r) {
  if (!smtpConfigured()) return;
  const team = await db.user.findMany({ where: { role: { in: ["OWNER", "MANAGER", "ORDER_MANAGER"] }, disabled: false } });
  const v = supportView(r);
  for (const a of team) await sendMail({ to: a.email, kind: "admin_support", orderId: o.id, subject: `Support request on order ${o.number}: ${v.issueLabel}`,
    html: layout(`Support request · ${o.number}`, `<p><b>${esc(o.customerName || o.email)}</b> (${esc(o.email)}${v.phone ? `, ${esc(v.phone)}` : ""}) reported a problem.</p>
<p><b>Problem:</b> ${esc(v.issueLabel)}<br><b>About:</b> ${esc(v.item)}</p><p style="white-space:pre-wrap">${esc(v.message)}</p>`,
      { url: `${PUBLIC_URL.replace(/\/$/, "")}/admin/orders?q=${encodeURIComponent(o.number)}`, label: "Open the order" }),
    text: `Support request on ${o.number} from ${o.customerName || o.email}: ${v.issueLabel} (${v.item}). ${v.message}` });
}
