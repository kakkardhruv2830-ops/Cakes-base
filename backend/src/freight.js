// Freight (delivery) charges, kept separate from product prices.
// Modes (Admin → Settings → Shipping & Freight):
//   ZONE        per-piece freight add-on by delivery zone, from each product's price list (see zones.js);
//               if any line has no add-on for the zone, the whole freight is quoted by PAPYRON instead
//   FIXED       one charge per order (fixedPaise)
//   FREE        no charge
//   FREE_ABOVE  fixedPaise, free once the product subtotal reaches freeAbovePaise
//   MANUAL      quoted by PAPYRON for each order after it is placed (freight "to be confirmed")
// With manualAbovePaise set, orders whose subtotal reaches it are always quoted manually (bulk orders).
import { shippingSettings } from "./settings.js";
import { deliveryDate } from "./deliveryDate.js";
import { ZONES } from "./zones.js";
import { zoneForAddress } from "./pincode.js";
import { tierFor } from "./catalog.js";

/* q: a quote from quoteItems (lines still carry _p); addr: an address {pincode, state, city}, or {zone} when
   the zone is already known (the pincode the customer gave on the website), or null */
export async function freightFor(q, addr) {
  const subtotalPaise = q.subtotalPaise, state = addr?.state;
  const s = await shippingSettings();
  const locs = (s.locations || []).map(x => x.trim().toLowerCase()).filter(Boolean);
  if (state && locs.length && !locs.includes(String(state).trim().toLowerCase()))
    return { ok: false, error: `We don't deliver to ${state} online yet. Please call us for a quote.`, pending: false, paise: 0, label: "Not available" };
  if (s.manualAbovePaise > 0 && subtotalPaise >= s.manualAbovePaise) return { ok: true, pending: true, paise: 0, label: "To be confirmed (bulk order)", mode: "MANUAL" };
  switch (s.mode) {
    case "ZONE": return zoneFreight(q, addr);
    case "FREE": return { ok: true, pending: false, paise: 0, label: "Free", mode: s.mode };
    case "FIXED": return { ok: true, pending: false, paise: s.fixedPaise, label: "Freight", mode: s.mode };
    case "FREE_ABOVE": return subtotalPaise >= s.freeAbovePaise
      ? { ok: true, pending: false, paise: 0, label: "Free", mode: s.mode }
      : { ok: true, pending: false, paise: s.fixedPaise, label: "Freight", mode: s.mode, freeAbovePaise: s.freeAbovePaise };
    default: return { ok: true, pending: true, paise: 0, label: "To be confirmed", mode: "MANUAL" };
  }
}

/* the delivery zone of an address, or of {zone}; null when it isn't known yet */
export const zoneOfAddr = async addr => ZONES[addr?.zone] ? addr.zone : addr?.state ? zoneForAddress(addr) : null;

/* the delivery date (deliveryDate.js): one date for the whole order. to: an address, {zone}, or null (not known yet: no date) */
export async function deliveryEstimate(to, lines, from = new Date()) {
  const t = deliveryDate(await zoneOfAddr(to), lines.some(l => l.custom), (await shippingSettings()).days, from);
  return t && `By ${t}`;
}

async function zoneFreight(q, addr) {
  const zone = await zoneOfAddr(addr);
  if (!zone) return { ok: true, pending: true, paise: 0, label: "Calculated after address selection", mode: "ZONE" };
  const { name } = ZONES[zone];
  const perLine = q.lines.map(l => l.error ? 0 : lineFreight(l._p, l.size, l.qty, zone, l.custom));
  if (perLine.some(x => x == null)) return { ok: true, pending: true, paise: 0, label: "To be confirmed", mode: "ZONE", zone, zoneName: name };
  return { ok: true, pending: false, paise: perLine.reduce((a, b) => a + b, 0), perLine, label: `Freight · ${name}`, mode: "ZONE", zone, zoneName: name };
}

/* order totals are rounded to the nearest whole rupee (owner, 24 Dec 2026, like the client's own invoice).
   What the customer pays is the rounded total, so the payment, the order and the invoice always agree. */
export const roundTotal = paise => Math.round(paise / 100) * 100;
/* the round-off inside a stored order's (or checkout's) total: 0 when nothing was rounded, and for orders placed before this rule */
export function roundOffOf(o) {
  const sum = o.subtotalPaise - (o.discountPaise || 0) + o.shippingPaise + o.taxAddedPaise;
  return o.totalPaise === sum ? 0 : roundTotal(sum) - sum;
}

/* freight in paise for one product line in a zone, or null when the price list has no add-on for it */
export function lineFreight(p, size, qty, zone, custom = false) {
  const t = p?.priceMode === "TIERED" ? tierFor(p, size, qty, custom) : null;
  const rate = t?.[ZONES[zone]?.field];
  return rate == null ? null : rate * qty;
}

/* the quote as the customer sees it: when the freight is known, each line's share of it is folded into
   the line's price (owner, 21 Dec 2026: prices include delivery). Admin views keep the two apart. */
export function withFreight(q, fr) {
  const inc = !!(fr && fr.ok && !fr.pending && fr.perLine);
  const lines = q.lines.map((l, i) => {
    const f = inc ? fr.perLine[i] || 0 : 0;
    if (l.error || !f) return { ...l, freightPaise: 0 };
    return { ...l, freightPaise: f, unitPaise: Math.round((l.lineTotalPaise + f) / l.qty), lineTotalPaise: l.lineTotalPaise + f };
  });
  return { ...q, lines, subtotalPaise: q.subtotalPaise + (inc ? fr.paise : 0), deliveryIncluded: inc };
}

/* a placed order as the customer sees it in My Orders, emails and the invoice (owner, 24 Dec 2026): the freight sits
   inside the item prices and delivery is free. Each line keeps its own zone freight; freight set by hand in admin is
   shared out by line value. The total never changes. GST is worked out on the full line price, because freight charged
   with the goods is taxed at the goods' rate. Left as it is while the freight is still to be quoted, or when GST is
   added on top of the prices. The saved order, and so everything in admin, keeps freight apart. */
export function foldFreight(o) {
  const items = o.items || [], ship = o.shippingPaise, base = items.reduce((s, i) => s + i.lineTotalPaise, 0);
  const free = o.freightStatus !== "PENDING" && (!ship || (base > 0 && items.every(i => i.pricesIncludeGst !== false)));
  if (!free || !ship) return { ...o, items, deliveryFree: free };
  const own = items.reduce((s, i) => s + (i.freightPaise || 0), 0) === ship;
  let left = ship;
  const share = items.map((i, k) => { const f = own ? i.freightPaise || 0 : k === items.length - 1 ? left : Math.round(ship * i.lineTotalPaise / base); left -= f; return f; });
  const lines = items.map((i, k) => { const t = i.lineTotalPaise + share[k]; return { ...i, lineTotalPaise: t, unitPricePaise: Math.round(t / i.qty) }; });
  const known = lines.every(i => i.gstRatePct != null && i.pricesIncludeGst);
  return { ...o, items: lines, subtotalPaise: o.subtotalPaise + ship, shippingPaise: 0, deliveryFree: true,
    taxPaise: known ? lines.reduce((s, i) => s + i.lineTotalPaise - Math.round(i.lineTotalPaise / (1 + i.gstRatePct / 100)), 0) : o.taxPaise };
}

/* the GST of an order, worked out the same way as on its invoice (freight is taxed at the goods' rate), for admin screens,
   the dashboard and exports. The stored tax is on the goods alone, before delivery was added, so it is lower. */
export const gstPaiseOf = o => foldFreight(o).taxPaise;
