// How many pieces of a product can be bought. On its own, so texts and prices can both use it (catalog.js passes it on).
export const ONE_SIZE = "One size";
export const LOGO_QTY = 1000, LOGO_ADD_PAISE = 100;

/* allowed piece counts for a size: tiered → the steps that have a price; flat → fixed steps or null (free count) */
export function stepsFor(p, size, custom = false) {
  if (custom) return [LOGO_QTY];
  if (p.priceMode === "TIERED") return p.tiers.filter(t => t.sizeLabel === size).map(t => t.qty).sort((a, b) => a - b);
  if (p.qtySteps) { try { const s = JSON.parse(p.qtySteps); if (Array.isArray(s) && s.length) return s; } catch { /* ignore */ } }
  return null;
}
