/* The catalogue is not copied here: it is read from the website's own data file, so the
   server checks every enquiry against exactly the sizes, colours, quantity steps and
   SAMPLE prices the customer saw. */
import { COLOURS, P, MOQ, byId, tiersOf, unitPaise, priceLines, rupees, SELLER } from "../../frontend/src/catalogue.js";

export { COLOURS, P, MOQ, byId, tiersOf, unitPaise, priceLines, rupees, SELLER };

export const MAX_PIECES = 1_000_000;

/* the public view of the catalogue: what a client needs to build a valid enquiry */
export const publicCatalogue = () => P.map(p => ({
  id: p.id, name: p.name, category: p.cat,
  sizes: p.sizes.map(([size, alt]) => ({ size, alt: alt || null })),
  colours: p.mixed ? [...p.colours, "mixed"] : p.colours,
  logoPrinting: !!p.logo,
  quantitySteps: tiersOf(p),
  minQuantity: tiersOf(p) ? tiersOf(p)[0] : 2,
  samplePriceFrom: p.from,
}));

/* check one cart line; returns { item } or { error }. Prices come from the owner's pricing
   (unit and line in paise); enquiries also keep rupee figures for their SAMPLE estimate. */
export function checkItem(raw, i, pricing) {
  const at = `items[${i}]`;
  if (!raw || typeof raw !== "object") return { error: `${at} is not an object` };
  const p = byId(raw.id);
  if (!p) return { error: `${at}: unknown product "${raw.id}"` };
  if (!p.sizes.some(([s]) => s === raw.size)) return { error: `${at}: ${p.name} has no size "${raw.size}"` };
  const colours = p.mixed ? [...p.colours, "mixed"] : p.colours;
  if (!colours.includes(raw.colour)) return { error: `${at}: ${p.name} does not come in "${raw.colour}"` };
  const qty = Number(raw.qty);
  const steps = tiersOf(p);
  if (!Number.isInteger(qty)) return { error: `${at}: quantity must be a whole number` };
  if (steps && !steps.includes(qty)) return { error: `${at}: ${p.name} is ordered in steps of ${steps.join(", ")} pieces` };
  if (!steps && (qty < 2 || qty > MAX_PIECES)) return { error: `${at}: quantity must be 2 – ${MAX_PIECES.toLocaleString("en-IN")} pieces` };
  const custom = !!raw.custom;
  if (custom && !p.logo) return { error: `${at}: logo printing is not offered on ${p.name}` };
  const text = raw.text == null ? null : String(raw.text).trim().slice(0, 30) || null;
  const logoId = raw.logoId == null || raw.logoId === "" ? null : String(raw.logoId);
  if (!custom && (text || logoId)) return { error: `${at}: logo or text given on an item without printing` };
  const unit = unitPaise(pricing, p.id, raw.size, custom);
  return { item: { product_id: p.id, name: p.name, size: raw.size, colour: raw.colour, qty, custom: custom ? 1 : 0,
    logo_id: logoId, print_text: text, unit, line: unit * qty, unit_price: unit / 100, line_total: unit * qty / 100 } };
}
