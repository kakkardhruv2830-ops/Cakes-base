// Low stock email (owner, 30 Dec 2026). Every size and colour has its own limit (Admin → Inventory → Update stock; 0 = no limit).
// When the pieces left to sell drop below it, the team gets one email from info@. The next one for that product comes only after
// it was back at its limit or above. It reads the stock itself, so every way stock changes (orders, admin, file import) is covered.
import { PUBLIC_URL, db } from "./core.js";
import { spSize } from "./catalog.js";
import { esc, layout, sendMail, smtpConfigured, teamTo } from "./mail.js";

const KIND = "admin_low_stock", RETRY_MS = 15 * 6e4;
const left = v => v.stock - v.reserved, pcs = n => `${n.toLocaleString("en-IN")} ${n === 1 ? "piece" : "pieces"}`;

export async function lowStock() {
  if (!smtpConfigured()) return;
  const vs = await db.productVariant.findMany({ where: { OR: [{ lowStockMailedAt: { not: null } }, { trackStock: true, active: true, lowStockAt: { gt: 0 }, product: { status: { not: "ARCHIVED" } } }] },
    include: { product: { select: { name: true, status: true } } }, orderBy: [{ productId: "asc" }, { id: "asc" }] });
  /* back at the limit: ready for the next warning */
  const back = vs.filter(v => v.lowStockMailedAt && left(v) >= v.lowStockAt).map(v => v.id);
  if (back.length) await db.productVariant.updateMany({ where: { id: { in: back } }, data: { lowStockMailedAt: null } });
  const low = vs.filter(v => !v.lowStockMailedAt && left(v) < v.lowStockAt);
  if (!low.length) return;
  /* the mail server refused the last one: wait a little instead of trying every minute */
  if (await db.emailLog.count({ where: { kind: KIND, status: "FAILED", createdAt: { gt: new Date(Date.now() - RETRY_MS) } } })) return;
  /* the website and the cron job may look at the same moment: only the one that marks a product writes about it */
  const mine = [];
  for (const v of low) if ((await db.productVariant.updateMany({ where: { id: v.id, lowStockMailedAt: null }, data: { lowStockMailedAt: new Date() } })).count) mine.push(v);
  if (!mine.length) return;
  let sent = false;
  try {
    const names = Object.fromEntries((await db.colour.findMany()).map(c => [c.key, c.name]));
    const m = lowStockMail(mine.map(v => ({ name: `${v.product.name}${spSize(v.sizeLabel)}, ${names[v.colourKey] || (v.colourKey === "mixed" ? "Mixed colours" : v.colourKey)}`, sku: v.sku, left: left(v), limit: v.lowStockAt, stock: v.stock, reserved: v.reserved })));
    for (const to of await teamTo()) if ((await sendMail({ ...m, to, kind: KIND })).status === "SENT") sent = true;
  } finally {
    if (!sent) await db.productVariant.updateMany({ where: { id: { in: mine.map(v => v.id) } }, data: { lowStockMailedAt: null } });
  }
}

/* one product: its details. Several at once: one email with a list */
export function lowStockMail(items) {
  const admin = `${PUBLIC_URL.replace(/\/$/, "")}/admin/inventory`, one = items.length === 1 && items[0];
  const td = 'style="padding:8px 0;border-bottom:1px solid #eee;vertical-align:top"', num = 'style="padding:8px 0 8px 12px;border-bottom:1px solid #eee;text-align:right;vertical-align:top;white-space:nowrap"';
  if (one) {
    const rows = [["Current quantity left", pcs(one.left)], ["Your limit", pcs(one.limit)], ["Total in inventory", pcs(one.stock)], ["Kept for open orders", pcs(one.reserved)], ["Product code", one.sku]];
    return { subject: `Low stock: ${one.name} (${pcs(one.left)} left)`,
      html: layout("Low stock", `<p>The quantity of <b>${esc(one.name)}</b> is now less than the limit you set.</p>
<table style="width:100%;border-collapse:collapse;font-size:15px">${rows.map(([k, v], i) => `<tr><td ${td}>${k}</td><td ${num}>${i ? esc(v) : `<b>${esc(v)}</b>`}</td></tr>`).join("")}</table>
<p>Please restock it. You will get the next email for this product only after it has been restocked and runs low again.</p>`, { url: `${admin}?q=${encodeURIComponent(one.sku)}`, label: "Open inventory" }),
      text: [`The quantity of ${one.name} is now less than the limit you set.`, ...rows.map(r => r.join(": ")), "Please restock it.", `Open inventory: ${admin}?q=${encodeURIComponent(one.sku)}`].join("\n") };
  }
  return { subject: `Low stock: ${items.length} products are below their limit`,
    html: layout("Low stock", `<p>The quantity of these <b>${items.length} products</b> is now less than the limit you set.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px"><tr><td ${td}><b>Product</b></td><td ${num}><b>Left</b></td><td ${num}><b>Limit</b></td></tr>${items.map(i =>
  `<tr><td ${td}>${esc(i.name)}<br><small style="color:#667">${esc(i.sku)}</small></td><td ${num}><b>${i.left.toLocaleString("en-IN")}</b></td><td ${num}>${i.limit.toLocaleString("en-IN")}</td></tr>`).join("")}</table>
<p>Left means pieces that are not kept for open orders. Please restock them.</p>`, { url: admin, label: "Open inventory" }),
    text: [`The quantity of these ${items.length} products is now less than the limit you set.`, ...items.map(i => `${i.name} (${i.sku}): ${pcs(i.left)} left, limit ${pcs(i.limit)}`), "Please restock them.", `Open inventory: ${admin}`].join("\n") };
}
