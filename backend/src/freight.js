// Freight (delivery) charges, kept separate from product prices.
// Modes (Admin → Settings → Shipping & Freight):
//   FIXED       one charge per order (fixedPaise)
//   FREE        no charge
//   FREE_ABOVE  fixedPaise, free once the product subtotal reaches freeAbovePaise
//   MANUAL      quoted by HAWK for each order after it is placed (freight "to be confirmed")
// With manualAbovePaise set, orders whose subtotal reaches it are always quoted manually (bulk orders).
import { shippingSettings } from "./settings.js";

export async function freightFor(subtotalPaise, state) {
  const s = await shippingSettings();
  const locs = (s.locations || []).map(x => x.trim().toLowerCase()).filter(Boolean);
  if (state && locs.length && !locs.includes(String(state).trim().toLowerCase()))
    return { ok: false, error: `We don't deliver to ${state} online yet. Please call us for a quote.`, pending: false, paise: 0, label: "Not available" };
  if (s.manualAbovePaise > 0 && subtotalPaise >= s.manualAbovePaise) return { ok: true, pending: true, paise: 0, label: "To be confirmed (bulk order)", mode: "MANUAL" };
  switch (s.mode) {
    case "FREE": return { ok: true, pending: false, paise: 0, label: "Free", mode: s.mode };
    case "FIXED": return { ok: true, pending: false, paise: s.fixedPaise, label: "Freight", mode: s.mode };
    case "FREE_ABOVE": return subtotalPaise >= s.freeAbovePaise
      ? { ok: true, pending: false, paise: 0, label: "Free", mode: s.mode }
      : { ok: true, pending: false, paise: s.fixedPaise, label: "Freight", mode: s.mode, freeAbovePaise: s.freeAbovePaise };
    default: return { ok: true, pending: true, paise: 0, label: "To be confirmed", mode: "MANUAL" };
  }
}
