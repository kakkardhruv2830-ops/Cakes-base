// Settings → Logs (owner, 29 Dec 2026): one list of everything that happens in the shop, newest first.
// Nothing extra is written: the page reads the records the shop already keeps for orders, stock, customers,
// enquiries and admin actions, so older events are listed too and an event can't be left out.
import { db } from "./core.js";
import { ISSUES } from "./support.js";

const STAGE = { SHIPPED: "Dispatched", DELIVERED: "Delivered", CANCELLED: "Cancelled" }, stage = s => STAGE[s] || "In Progress";
const REASON = { INITIAL: "Opening stock", RESTOCK: "Stock added", REMOVE: "Stock removed", DAMAGED: "Damaged stock removed", CORRECTION: "Stock corrected", IMPORT: "Stock set from a file", ORDER: "Stock used for an order", DISPATCH: "Stock sent out with an order", CANCEL: "Stock returned from a cancelled order", RESERVE: "Stock reserved for an order", UNRESERVE: "Reserved stock released", RELEASE: "Reserved stock released" };
/* a payment, refund, freight or extra charge is written with the status the order had: its own title says what happened */
const MONEY = [[/Order placed/, "New order received"], [/^Refund of /, "Refund recorded"], [/^Payment of .* recorded/, "Payment recorded"], [/^Freight set to /, "Freight set"], [/^Additional charge /, "Extra charge added"]];
const orderTitle = r => MONEY.find(([re]) => re.test(r.note))?.[1] || `Order ${stage(r.status)}`;
const stockTitle = t => REASON[t.reason] || (t.delta > 0 ? "Stock added" : t.delta < 0 ? "Stock reduced" : "Stock checked");
/* these admin actions already show as an order or stock entry */
const TWICE = { OR: [{ action: { in: ["order.status", "order.payment", "order.refund", "order.freight", "order.charge"] } },
  { action: "inventory.adjust", details: { contains: '"mode":' } }, { action: "inventory.bulk", details: { contains: '"action":"add"' } }] };
const byTime = [{ createdAt: "desc" }, { id: "desc" }];

/* kind: [permission, table, search, extra to read, one line of the list] */
const SOURCES = [
  { kind: "orders", perm: "orders:read", table: "orderStatusHistory",
    find: q => ({ OR: [{ note: { contains: q } }, { order: { OR: [{ number: { contains: q } }, { customerName: { contains: q } }, { email: { contains: q } }] } }] }),
    include: { order: { select: { number: true, customerName: true, email: true } } },
    out: r => ({ title: orderTitle(r), item: r.order.number, text: [r.order.customerName || r.order.email, r.note].filter(Boolean).join(" · "), link: `/orders/${r.orderId}` }) },
  { kind: "stock", perm: "inventory:read", table: "inventoryTransaction",
    find: q => ({ OR: [{ note: { contains: q } }, { variant: { OR: [{ sku: { contains: q } }, { product: { name: { contains: q } } }] } }] }),
    include: { variant: { select: { sku: true, sizeLabel: true, product: { select: { name: true } } } } },
    out: r => ({ title: stockTitle(r), item: `${r.variant.product.name} ${r.variant.sizeLabel} (${r.variant.sku})`, change: r.delta, stock: r.stockAfter, text: r.note }) },
  { kind: "customers", perm: "customers:read", table: "user", where: { role: "CUSTOMER" },
    find: q => ({ OR: [{ name: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }] }),
    out: r => ({ title: "New customer", item: r.name || r.email, text: r.name ? r.email : "", link: `/customers?open=${r.id}` }) },
  { kind: "enquiries", perm: "orders:read", table: "enquiry",
    find: q => ({ OR: [{ name: { contains: q } }, { phone: { contains: q } }, { product: { contains: q } }, { message: { contains: q } }] }),
    out: r => ({ title: "New enquiry", item: r.name, text: [r.phone, r.product, r.message].filter(Boolean).join(" · ") }) },
  { kind: "enquiries", perm: "orders:read", table: "supportRequest",
    find: q => ({ OR: [{ message: { contains: q } }, { itemLabel: { contains: q } }, { order: { number: { contains: q } } }] }),
    include: { order: { select: { number: true } } },
    out: r => ({ title: "Problem reported by a customer", item: r.order.number, text: [ISSUES[r.issue] || r.issue, r.itemLabel, r.message].filter(Boolean).join(" · "), link: `/orders/${r.orderId}` }) },
  { kind: "admin", perm: "activity:read", table: "adminActivityLog", where: { NOT: TWICE },
    find: q => ({ OR: [{ action: { contains: q } }, { entity: { contains: q } }, { details: { contains: q } }, { admin: { OR: [{ name: { contains: q } }, { email: { contains: q } }] } }] }),
    out: r => ({ action: r.action, item: [r.entity, r.entityId.length > 60 ? "" : r.entityId].filter(Boolean).join(" "), text: r.details, ip: r.ip }) },
];

/* one page of the list; `may` says what this admin is allowed to see */
export async function shopLogs({ kind = "", q = "", page = 1, size = 50, may = () => true }) {
  const allowed = SOURCES.filter(s => may(s.perm)), kinds = [...new Set(allowed.map(s => s.kind))];
  const from = allowed.filter(s => !kind || s.kind === kind);
  const where = s => ({ AND: [s.where || {}, q ? s.find(q) : {}] });
  const total = (await Promise.all(from.map(s => db[s.table].count({ where: where(s) })))).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / size)), at = Math.min(Math.max(1, page), pages), end = at * size;
  /* the newest `end` rows of every table are enough to know the newest `end` rows of them all */
  const rows = (await Promise.all(from.map(async s => (await db[s.table].findMany({ where: where(s), orderBy: byTime, take: end, ...(s.include ? { include: s.include } : {}) })).map(r => ({ s, r })))))
    .flat().sort((a, b) => b.r.createdAt - a.r.createdAt || b.r.id - a.r.id).slice(end - size, end);
  const ids = [...new Set(rows.map(x => x.r.adminId).filter(Boolean))];
  const who = new Map((ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : []).map(u => [u.id, u.name || u.email]));
  return { total, page: at, pages, size, kinds, logs: rows.map(({ s, r }) => ({ id: `${s.table}-${r.id}`, at: r.createdAt, kind: s.kind, by: who.get(r.adminId) || "", ...s.out(r) })) };
}
