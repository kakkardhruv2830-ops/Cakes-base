// Catalogue serialisation and the single source of truth for prices and quantity rules.
// The frontend never receives a price list: it gets quantity steps and asks /api/price for
// the cost of the size and quantity the customer picked.
import { db } from "./core.js";

export const productInclude = {
  category: true,
  sizes: { orderBy: { sortOrder: "asc" } },
  colours: { orderBy: { sortOrder: "asc" } },
  images: { orderBy: { sortOrder: "asc" } },
  variants: true,
  tiers: true,
};
export const MAX_QTY = 100000;

/* allowed piece counts for a size: tiered → the steps that have a price; flat → fixed steps or null (free count) */
export function stepsFor(p, size) {
  if (p.priceMode === "TIERED") return p.tiers.filter(t => t.sizeLabel === size).map(t => t.qty).sort((a, b) => a - b);
  if (p.qtySteps) { try { const s = JSON.parse(p.qtySteps); if (Array.isArray(s) && s.length) return s; } catch { /* ignore */ } }
  return null;
}

/* price one line. Throws a readable message when the choice isn't sold. */
export function priceLine(p, size, colour, qty) {
  if (!p || p.status !== "PUBLISHED") throw new Error("This product is no longer available.");
  if (!p.sizes.some(s => s.label === size)) throw new Error(`Size ${size} isn't available for ${p.name}.`);
  const colourKey = p.mixedColours ? "mixed" : colour;
  if (!p.mixedColours && !p.colours.some(c => c.colourKey === colour)) throw new Error(`That colour isn't available for ${p.name}.`);
  const v = p.variants.find(x => x.sizeLabel === size && x.colourKey === colourKey);
  if (!v || !v.active) throw new Error(`${p.name} ${size} isn't available right now.`);
  qty = Number(qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new Error("Please choose a valid quantity.");
  const steps = stepsFor(p, size);
  if (steps && !steps.includes(qty)) throw new Error(`${p.name} ${size} is sold in ${steps.join(", ")} pieces.`);
  if (!steps && qty < p.minQty) throw new Error(`The minimum for ${p.name} is ${p.minQty} pieces.`);
  let unit;
  if (p.priceMode === "TIERED") unit = p.tiers.find(t => t.sizeLabel === size && t.qty === qty)?.unitPricePaise;
  else unit = p.flatPricePaise;
  if (unit == null) throw new Error(`${p.name} ${size} has no price yet — please ask us for a quote.`);
  if (v.trackStock && v.stock - v.reserved < qty) throw new Error(v.stock - v.reserved > 0 ? `Only ${v.stock - v.reserved} pieces of ${p.name} ${size} are in stock.` : `${p.name} ${size} is out of stock.`);
  return { variant: v, unitPaise: unit, qty, lineTotalPaise: unit * qty, colourKey };
}

/* default choice shown on cards: first size for real price lists, else the 4th size of long ranges (as before) */
const defaultSize = p => (p.priceMode === "TIERED" || p.sizes.length <= 4 ? p.sizes[0] : p.sizes[3])?.label;

export function publicProduct(p) {
  const size = defaultSize(p);
  const steps = {};
  for (const s of p.sizes) steps[s.label] = stepsFor(p, s.label);
  const firstN = steps[size]?.[0] ?? p.minQty;
  let entry = null;
  try { const l = priceLine(p, size, p.mixedColours ? "mixed" : p.colours[0]?.colourKey, firstN); entry = { size, n: firstN, u: l.unitPaise / 100, total: l.lineTotalPaise / 100 }; }
  catch { /* no price at the entry point */ }
  const img = {}, more = [];
  for (const i of p.images) { if (i.colourKey) img[i.colourKey] ??= i.url; else more.push(i.fill ? [i.url, i.caption, 1] : [i.url, i.caption]); }
  return {
    id: p.slug, cat: p.category.name, name: p.name, short: p.short, desc: p.description, range: p.rangeText,
    sizes: p.sizes.map(s => [s.label, s.sub]), colours: p.colours.map(c => c.colourKey), mixed: p.mixedColours || undefined,
    logo: p.logoPrint, shape: p.shape || undefined, material: p.material || undefined, img, more,
    tiered: p.priceMode === "TIERED", sample: p.priceIsSample, gstIncl: p.pricesIncludeGst,
    from: p.priceMode === "FLAT" && p.flatPricePaise != null ? p.flatPricePaise / 100 : entry?.u ?? null,
    steps, minQty: p.minQty, entry,
    stock: Object.fromEntries(p.variants.filter(v => v.trackStock).map(v => [`${v.sizeLabel}|${v.colourKey}`, Math.max(0, v.stock - v.reserved)])),
  };
}

export async function publishedProducts() {
  return db.product.findMany({ where: { status: "PUBLISHED", category: { active: true } }, include: productInclude, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
}

/* price a list of {id(slug), size, colour, qty, custom} — used by the cart and by checkout.
   Returns lines (with error per line) and totals in paise. */
export async function quoteItems(items) {
  const slugs = [...new Set(items.map(i => String(i.id)))];
  const prods = await db.product.findMany({ where: { slug: { in: slugs } }, include: productInclude });
  const by = Object.fromEntries(prods.map(p => [p.slug, p]));
  const colours = Object.fromEntries((await db.colour.findMany()).map(c => [c.key, c]));
  let subtotal = 0, anySample = false, ok = true;
  const lines = items.map(i => {
    const p = by[i.id];
    const base = { id: String(i.id), size: String(i.size), colour: String(i.colour), qty: Number(i.qty), custom: !!i.custom, name: p?.name || "Unavailable product" };
    try {
      const l = priceLine(p, base.size, base.colour, base.qty);
      subtotal += l.lineTotalPaise; anySample ||= p.priceIsSample;
      return { ...base, _p: p, _l: l, colourName: colours[l.colourKey]?.name || l.colourKey, sku: l.variant.sku, unitPaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise, sample: p.priceIsSample, gstIncl: p.pricesIncludeGst };
    } catch (e) { ok = false; return { ...base, error: e.message }; }
  });
  return { lines, subtotalPaise: subtotal, anySample, ok };
}
export const stripPrivate = q => ({ ...q, lines: q.lines.map(({ _p, _l, ...rest }) => rest) });
