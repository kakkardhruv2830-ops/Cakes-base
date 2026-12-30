// Every size and colour that can be bought, with the price of its smallest order: for search engines and the Google product feed.
import { ONE_SIZE, stepsFor } from "./packs.js";
/* 8" → 8-inch, 250 ml → 250-ml. The product page reads the same words (frontend/src/size.js) */
export const sizeKey = s => String(s).toLowerCase().replace(/["″]/g, " inch").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
export function variantsOf(p, names = {}) {
  const gst = p.pricesIncludeGst === false ? (p.gstRatePct == null ? null : 1 + p.gstRatePct / 100) : 1, colours = p.mixedColours ? ["mixed"] : p.colours.map(c => c.colourKey), out = [];
  for (const { label } of p.sizes) for (const colour of colours) {
    const v = p.variants.find(x => x.sizeLabel === label && x.colourKey === colour); if (!v?.active) continue;
    const n = stepsFor(p, label)?.[0] ?? v.minQty ?? p.minQty, t = p.priceMode === "TIERED" ? p.tiers.find(x => x.sizeLabel === label && x.qty === n) : null;
    const unit = p.priceMode === "TIERED" ? t?.unitPricePaise : v.pricePaise ?? p.flatPricePaise, freight = t ? [t.freightNcrPaise, t.freightNorthPaise, t.freightRestPaise] : [null];
    const size = label === ONE_SIZE ? "" : label, col = p.mixedColours ? "" : colour, q = new URLSearchParams();
    if (size && p.sizes.length > 1) q.set("size", sizeKey(size)); if (col && colours.length > 1) q.set("colour", col);
    /* a photo of this very colour, the one for this size first; never another colour's */
    const pics = p.images.filter(i => p.mixedColours || i.colourKey === colour || (colours.length === 1 && !i.colourKey)), own = pics.filter(i => i.sizeLabel === label), shared = pics.filter(i => !i.sizeLabel);
    out.push({ size, colour: col, colourName: col ? names[col] || col : "", sku: v.sku || "", n, url: `/products/${p.slug}${[...q].length ? "?" + q : ""}`,
      total: unit == null || gst == null || p.priceIsSample ? null : Math.round(unit * n * gst) / 100, unit: unit == null || gst == null ? null : unit * gst / 100,
      freight: freight.some(f => f == null) ? null : Math.max(...freight) * n / 100, inStock: p.available && (!v.trackStock || v.stock - v.reserved >= n), images: [...new Set([...own, ...shared].map(i => i.url))] });
  }
  return out;
}
/* the size and colour asked for in the address (?size=8-inch&colour=gold), or undefined */
export const pickVariant = (list, q = {}) => (q.size || q.colour ? list.find(v => (!q.size || sizeKey(v.size) === q.size) && (!q.colour || v.colour === q.colour)) : undefined);
