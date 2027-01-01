// Catalogue serialisation and the single source of truth for prices and quantity rules.
// The frontend never receives a price list: it gets quantity steps and asks /api/price for
// the cost of the size and quantity the customer picked.
import { db } from "./core.js";
import { cached } from "./cache.js";
import { categoryContent, homeFaq, productDesc, productFacts } from "./content.js";
import { LOGO_ADD_PAISE, LOGO_QTY, ONE_SIZE, stepsFor } from "./packs.js";
import { photoMap } from "./photos.js";
import { categorySeo, homeSeo, LOGO_PAGE, LOGO_SEO, logoPage, PAGES, photoAlt, photoPaths, seoDescription, seoTitle } from "./seo.js";
import { get } from "./settings.js";

export const productInclude = {
  category: true,
  sizes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  colours: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  variants: { orderBy: { id: "asc" } },
  tiers: { orderBy: { id: "asc" } },
};
/* products without a size choice keep one hidden size with this name (see frontend/src/size.js) */
export const spSize = s => (s && s !== ONE_SIZE ? ` ${s}` : "");
export const MAX_QTY = 100000;
/* logo / text printed cake bases (owner, 26 Dec 2026): 1000 pieces only, at the price and freight of the size's largest
   price step plus ₹1 per piece. Customers only see the final price, never the ₹1 as a line of its own. */
export { LOGO_ADD_PAISE, LOGO_QTY, ONE_SIZE, stepsFor };
/* the price step an order line is charged at */
export const tierFor = (p, size, qty, custom = false) => {
  const ts = p.tiers.filter(t => t.sizeLabel === size);
  return custom ? ts.sort((a, b) => b.qty - a.qty)[0] : ts.find(t => t.qty === qty);
};

/* price one line. Throws a readable message when the choice isn't sold. */
export function priceLine(p, size, colour, qty, custom = false) {
  if (!p || p.status !== "PUBLISHED") throw new Error("This product is no longer available.");
  if (!p.available) throw new Error(`${p.name} is temporarily unavailable.`);
  if (!p.sizes.some(s => s.label === size)) throw new Error(`Size ${size} isn't available for ${p.name}.`);
  const colourKey = p.mixedColours ? "mixed" : colour;
  if (!p.mixedColours && !p.colours.some(c => c.colourKey === colour)) throw new Error(`That colour isn't available for ${p.name}.`);
  const v = p.variants.find(x => x.sizeLabel === size && x.colourKey === colourKey);
  if (!v || !v.active) throw new Error(`${p.name}${spSize(size)} isn't available right now.`);
  qty = Number(qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new Error("Please choose a valid quantity.");
  const steps = stepsFor(p, size, custom);
  const min = v.minQty ?? p.minQty, max = v.maxQty ?? p.maxQty, inc = Math.max(1, p.qtyIncrement || 1);
  if (steps && !steps.includes(qty)) throw new Error(`${p.name}${spSize(size)}${custom ? " with your logo or text" : ""} is sold in ${steps.join(", ")} pieces.`);
  if (!steps && qty < min) throw new Error(`The minimum for ${p.name}${spSize(size)} is ${min} pieces.`);
  if (!steps && inc > 1 && (qty - min) % inc) throw new Error(`${p.name} is sold in steps of ${inc} pieces (from ${min}).`);
  if (max && qty > max) throw new Error(`The most you can order online for ${p.name}${spSize(size)} is ${max} pieces. Please call us for larger orders.`);
  let unit, base;
  const t = p.priceMode === "TIERED" ? tierFor(p, size, qty, custom) : null;
  unit = base = p.priceMode === "TIERED" ? t?.unitPricePaise : v.pricePaise ?? p.flatPricePaise;
  /* printed: the owner's own logo-order price for the size when set in admin, else the normal price + ₹1 */
  if (custom && base != null) unit = t?.logoPricePaise ?? base + LOGO_ADD_PAISE;
  if (unit == null) throw new Error(`${p.name}${spSize(size)} has no price yet — please ask us for a quote.`);
  if (v.trackStock && v.stock - v.reserved < qty) throw new Error(v.stock - v.reserved > 0 ? `Only ${v.stock - v.reserved} pieces of ${p.name}${spSize(size)} are in stock.` : `${p.name}${spSize(size)} is out of stock.`);
  /* the printing charge inside the line: logo price minus the plain price, for the whole quantity */
  const logoPaise = custom && base != null ? Math.max(0, unit - base) * qty : 0;
  return { variant: v, unitPaise: unit, qty, lineTotalPaise: unit * qty, logoPaise, colourKey };
}

/* default choice shown on cards: first size for real price lists, else the 4th size of long ranges (as before) */
const defaultSize = p => (p.priceMode === "TIERED" || p.sizes.length <= 4 ? p.sizes[0] : p.sizes[3])?.label;
/* cake bases start on 8", the common cake size, or 10" when 8" can't be bought (owner, 24 Dec 2026) */
const START_SIZES = { "Cake Bases": ['8"', '10"'] };
const startSizes = p => [...(START_SIZES[p.category.name] || []).filter(l => p.sizes.some(s => s.label === l)), defaultSize(p)];

export function publicProduct(p, names = {}) {
  const steps = {};
  for (const s of p.sizes) steps[s.label] = stepsFor(p, s.label);
  let entry = null;
  for (const size of startSizes(p)) {
    const firstN = steps[size]?.[0] ?? p.minQty;
    try { const l = priceLine(p, size, p.mixedColours ? "mixed" : p.colours[0]?.colourKey, firstN); entry = { size, n: firstN, u: l.unitPaise / 100, total: l.lineTotalPaise / 100 }; break; }
    catch { /* no price at this size: try the next */ }
  }
  const img = {}, more = [], bySize = {}, labels = new Set(p.sizes.map(s => s.label));
  /* the first photo of a colour is its main photo; its other photos go in the gallery as [url, caption, fill, colour];
     photos of one size are shown while that size is chosen, ahead of the shared ones */
  for (const i of p.images) {
    const sized = labels.has(i.sizeLabel), first = i.colourKey && !img[i.colourKey], row = [i.url, i.caption, i.fill ? 1 : 0, i.colourKey];
    if (first) img[i.colourKey] = i.url;
    if (sized) (bySize[i.sizeLabel] ??= []).push(row); else if (!first) more.push(row);
  }
  return {
    id: p.slug, cat: p.category.name, name: p.name, short: p.short, desc: productDesc(p), range: p.rangeText,
    sizes: p.sizes.map(s => [s.label, s.sub]), colours: p.colours.map(c => c.colourKey), mixed: p.mixedColours || undefined,
    logo: p.logoPrint, logoQty: p.logoPrint ? LOGO_QTY : undefined, shape: p.shape || undefined, material: p.material || undefined, img, more, bySize: Object.keys(bySize).length ? bySize : undefined,
    tiered: p.priceMode === "TIERED", sample: p.priceIsSample, gstIncl: p.pricesIncludeGst,
    from: entry?.u ?? (p.priceMode === "FLAT" && p.flatPricePaise != null ? p.flatPricePaise / 100 : null),
    steps, minQty: p.minQty, maxQty: p.maxQty || undefined, inc: p.qtyIncrement > 1 ? p.qtyIncrement : undefined, entry,
    vp: p.priceMode === "FLAT" && p.variants.some(v => v.active && v.pricePaise != null) || undefined,
    available: p.available, featured: p.featured || undefined, best: p.bestSeller || undefined,
    specs: p.specs ? JSON.parse(p.specs) : undefined, features: p.features ? JSON.parse(p.features) : undefined, usage: p.usage || undefined,
    seo: { title: seoTitle(p, names), desc: seoDescription(p, names, Math.min(...Object.values(steps).map(s => s?.[0] ?? p.minQty), Infinity)) },
    alt: Object.fromEntries(p.images.map(i => [i.url, photoAlt(p, i, names)])),
    off: p.variants.filter(v => !v.active).map(v => `${v.sizeLabel}|${v.colourKey}`),
    stock: Object.fromEntries(p.variants.filter(v => v.trackStock).map(v => [`${v.sizeLabel}|${v.colourKey}`, Math.max(0, v.stock - v.reserved)])),
  };
}

export async function publishedProducts() {
  return db.product.findMany({ where: { status: "PUBLISHED", category: { active: true } }, include: productInclude, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
}
/* the same, from memory: for showing only. Carts and orders are always checked against the database (quoteItems). */
export const shownProducts = () => cached("products", publishedProducts);
/* everything the shop needs to start, as ready-made JSON */
export const catalogJson = () => cached("catalog", async () => {
  const [seo, old, prods, cats, colours] = await Promise.all([get("seo"), db.oldAddress.findMany({ select: { slug: true, product: { select: { slug: true } } } }), publishedProducts(), db.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }), db.colour.findMany({ orderBy: { key: "asc" } })]);
  const photos = await photoMap(prods.flatMap(p => [...p.images.map(i => i.url), ...p.variants.map(v => v.imageUrl)]).filter(Boolean));
  const names = Object.fromEntries(colours.map(c => [c.key, c.name])), shown = cats.filter(c => prods.some(p => p.categoryId === c.id));
  const pages = { ...PAGES, ...(logoPage(prods) ? { [LOGO_PAGE]: LOGO_SEO } : {}), "/": homeSeo(seo), ...Object.fromEntries(shown.map(c => [`/categories/${c.slug}`, categorySeo(c, prods, names)])) };
  return JSON.stringify({ products: prods.map(p => ({ ...publicProduct(p, names), facts: productFacts(p) })), homeFaq: homeFaq(prods), photos, files: photoPaths(prods, names), pages, moved: Object.fromEntries(old.map(o => [o.slug, o.product.slug])), categories: shown.map(c => ({ name: c.name, label: c.label, slug: c.slug, ...categoryContent(c, prods, names), print: logoPage(prods.filter(p => p.categoryId === c.id)) ? LOGO_PAGE : undefined })),
    colours: Object.fromEntries(colours.map(c => [c.key, { n: c.name, c: c.swatch, ...(c.note ? { note: c.note } : {}) }])) });
});

/* price a list of {id(slug), size, colour, qty, custom} — used by the cart and by checkout.
   Returns lines (with error per line) and totals in paise. */
export async function quoteItems(items) {
  const slugs = [...new Set(items.map(i => String(i.id)))];
  const prods = await db.product.findMany({ where: { slug: { in: slugs } }, include: productInclude });
  const by = Object.fromEntries(prods.map(p => [p.slug, p]));
  const colours = Object.fromEntries((await db.colour.findMany({ orderBy: { key: "asc" } })).map(c => [c.key, c]));
  const cids = [...new Set(items.filter(i => i.custom && i.customId).map(i => String(i.customId)))];
  const designs = Object.fromEntries((cids.length ? await db.customization.findMany({ where: { id: { in: cids } } }) : []).map(c => [c.id, c]));
  let subtotal = 0, anySample = false, ok = true;
  const lines = items.map(i => {
    const p = by[i.id];
    const base = { id: String(i.id), size: String(i.size), colour: String(i.colour), qty: Number(i.qty), custom: !!i.custom, customId: i.custom ? String(i.customId || "") : "", name: p?.name || "Unavailable product" };
    try {
      /* a printed line needs its saved design, made for this very product, size and colour */
      if (base.custom) {
        const c = designs[base.customId];
        if (!c || c.productSlug !== base.id || c.sizeLabel !== base.size || c.colourKey !== base.colour) throw new Error(`Please add your logo or text to the ${p?.name || "cake base"} again.`);
        if (!p?.logoPrint) throw new Error(`Printing isn't offered on ${p?.name || "this product"}.`);
      }
      const l = priceLine(p, base.size, base.colour, base.qty, base.custom);
      subtotal += l.lineTotalPaise; anySample ||= p.priceIsSample;
      return { ...base, _p: p, _l: l, colourName: colours[l.colourKey]?.name || l.colourKey, sku: l.variant.sku, unitPaise: l.unitPaise, lineTotalPaise: l.lineTotalPaise, sample: p.priceIsSample, gstIncl: p.pricesIncludeGst };
    } catch (e) { ok = false; return { ...base, error: e.message }; }
  });
  const tax = taxOf(lines.filter(l => !l.error));
  return { lines, subtotalPaise: subtotal, anySample, ok, ...tax };
}

/* GST contained in (prices include GST) or added to (prices exclude GST) the lines. Only lines whose
   GST rate and inclusion are configured by the owner count; nothing is guessed. */
export function taxOf(lines) {
  let taxPaise = 0, taxAddedPaise = 0, known = lines.length > 0;
  for (const l of lines) {
    const rate = l._p.gstRatePct, incl = l._p.pricesIncludeGst;
    if (rate == null || incl == null) { known = false; continue; }
    if (incl) taxPaise += l.lineTotalPaise - Math.round(l.lineTotalPaise / (1 + rate / 100));
    else { const t = Math.round(l.lineTotalPaise * rate / 100); taxPaise += t; taxAddedPaise += t; }
  }
  return { taxPaise, taxAddedPaise, taxKnown: known };
}
export const stripPrivate = q => ({ ...q, lines: q.lines.map(({ _p, _l, ...rest }) => rest) });

/* photo for each order line: the variant's own, else the first of its size, else the first in its colour, else the product's first */
export const thumbs = async items => {
  const ids = [...new Set(items.map(i => i.productId).filter(Boolean))], vids = [...new Set(items.map(i => i.variantId).filter(Boolean))];
  const [ps, vs] = await Promise.all([db.product.findMany({ where: { id: { in: ids } }, include: { images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } }), db.productVariant.findMany({ where: { id: { in: vids } } })]);
  const P = Object.fromEntries(ps.map(p => [p.id, p])), V = Object.fromEntries(vs.map(v => [v.id, v]));
  return i => { const v = V[i.variantId], p = P[i.productId]; return v?.imageUrl || p?.images.find(x => v && x.sizeLabel === v.sizeLabel && (!x.colourKey || x.colourKey === v.colourKey))?.url || p?.images.find(x => x.colourKey && x.colourKey === v?.colourKey)?.url || p?.images.find(x => x.colourKey)?.url || p?.images[0]?.url || ""; };
};
