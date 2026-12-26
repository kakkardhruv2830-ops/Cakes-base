// The owner's updated "Price List with Freight.xlsx" (26 Dec 2026): base price per piece and the freight add-on per
// piece for each zone. Runs from load-catalogue.js at every start of the online shop, but changes prices only once per
// database (setting DONE, which also keeps the old prices), so later price changes made in admin are never undone.
// Not in the sheet, answered by the owner on 26 Dec 2026: 10" to Delhi NCR = 3 / 3 / 2.3 (same as 9"), and
// 1250 ml kraft containers are no longer sold in 300 pcs.
// By hand: node --env-file=.env scripts/apply-price-list-2026-12-26.js
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

export const DONE = "price-list-2026-12-26";
const P = r => Math.round(r * 100);

/* size: [[pieces, base price, Delhi NCR, Haryana…J&K, Rest of India], …] in rupees per piece */
const cake = {
  '6"': [[50, 4, 2, 4, 5.25], [100, 4, 2, 4, 5.25], [500, 3.85, 1.75, 3.5, 5]],
  '7"': [[50, 5.5, 2, 4, 5.25], [100, 5.5, 2, 4, 5.25], [500, 5.25, 1.75, 3.5, 5]],
  '8"': [[50, 7, 2, 4, 5.25], [100, 7, 2, 4, 5.25], [500, 6.8, 1.75, 3.5, 5]],
  '9"': [[50, 9.5, 3, 5, 7], [100, 9.5, 3, 5, 7], [500, 9.25, 2.3, 4.6, 6.5]],
  '10"': [[50, 11, 3, 5, 7], [100, 11, 3, 5, 7], [500, 10.8, 2.3, 4.6, 6.5]],
  '12"': [[50, 16, 5.5, 10, 14], [100, 16, 5.5, 10, 14], [250, 15.6, 3.5, 7, 10]],
  '14"': [[50, 27.5, 7, 12.7, 17.25], [100, 27.5, 7, 12.7, 17.25], [150, 26.5, 5.75, 11.5, 16]],
  '16"': [[25, 31, 12, 22, 29.5], [50, 31, 12, 22, 29.5], [100, 29.5, 10, 20, 28]],
};
const pastry = { "One size": [[2000, 1.6, 0.5, 0.8, 1.1]] };
export const PLAN = {
  "round-cake-base": cake, "square-cake-base": cake, "cake-base-with-thumb": cake,
  "triangle-pastry-base": pastry, "rectangle-pastry-base": pastry, "square-pastry-base": pastry,
  "round-pastry-base": { "One size": [[1500, 1.75, 0.6, 1.1, 1.4]] },
  "white-paper-container": {
    "250 ml": [[50, 5, 1, 1.25, 1.75], [100, 5, 1, 1.25, 1.75], [1000, 4.75, 0.5, 0.7, 1]],
    "350 ml": [[50, 5.5, 1, 1.25, 1.75], [100, 5.5, 1, 1.25, 1.75], [1000, 5.25, 0.5, 0.7, 1]],
    "500 ml": [[50, 6.1, 1.5, 2.5, 3.5], [100, 6.1, 1.5, 2.5, 3.5]],
    "750 ml": [[50, 7.6, 2, 3.8, 5.2], [100, 7.6, 2, 3.8, 5.2]],
  },
  "cake-drum-board": {
    "20 cm": [[5, 48, 7, 13, 17], [10, 47, 6, 13, 9]],
    "25 cm": [[5, 65, 7, 13, 17], [10, 63, 5, 12.5, 10]],
    "30 cm": [[5, 85, 7, 13, 17], [10, 83, 7, 9.5, 13]],
    "35 cm": [[5, 115, 10, 17, 22], [10, 112, 9, 13, 18]],
    "40 cm": [[5, 135, 12, 19, 25], [10, 132, 12, 19, 25]],
  },
  "kraft-paper-container": {
    "750 ml": [[50, 11, 1.2, 2.2, 3], [100, 11, 1.2, 2.2, 3], [450, 10.8, 0.75, 1.5, 2]],
    "1250 ml": [[50, 12.5, 1.2, 2.2, 3], [100, 12.5, 1.2, 2.2, 3]],
  },
};
export const tierData = ([, base, ncr, north, rest]) => ({ unitPricePaise: P(base), freightNcrPaise: P(ncr), freightNorthPaise: P(north), freightRestPaise: P(rest) });

/* all or nothing; only the price steps change (logo-order prices stay). Returns the lines that changed, or null if already done */
export async function applyPriceList(db) {
  return db.$transaction(async tx => {
    if (await tx.setting.findUnique({ where: { key: DONE } })) return null;
    const products = await tx.product.findMany({ where: { slug: { in: Object.keys(PLAN) } }, include: { sizes: true, tiers: true } });
    const missing = Object.entries(PLAN).flatMap(([slug, sizes]) => { const p = products.find(x => x.slug === slug); return p ? Object.keys(sizes).filter(s => !p.sizes.some(x => x.label === s)).map(s => `${slug} ${s}`) : [slug]; });
    if (missing.length) throw new Error("not in the shop: " + missing.join(", "));
    const log = [], before = products.map(p => ({ slug: p.slug, tiers: p.tiers.map(({ id: _i, productId: _p, ...t }) => t) }));
    for (const p of products) for (const [size, rows] of Object.entries(PLAN[p.slug])) {
      const old = p.tiers.filter(t => t.sizeLabel === size);
      for (const r of rows) {
        const data = tierData(r), t = old.find(x => x.qty === r[0]);
        if (t && Object.entries(data).every(([k, v]) => t[k] === v)) continue;
        await tx.priceTier.upsert({ where: { productId_sizeLabel_qty: { productId: p.id, sizeLabel: size, qty: r[0] } }, update: data, create: { productId: p.id, sizeLabel: size, qty: r[0], ...data } });
        log.push(`${p.slug} ${size} ${r[0]} pcs`);
      }
      const gone = old.filter(t => !rows.some(r => r[0] === t.qty));
      if (gone.length) { await tx.priceTier.deleteMany({ where: { id: { in: gone.map(t => t.id) } } }); log.push(...gone.map(t => `${p.slug} ${size} ${t.qty} pcs removed`)); }
    }
    await tx.setting.create({ data: { key: DONE, value: JSON.stringify({ at: new Date().toISOString(), before }) } });
    return log;
  }, { timeout: 60e3, maxWait: 20e3 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = new PrismaClient();
  try { const r = await applyPriceList(db); console.log(r ? `${r.length} price steps changed:\n${r.join("\n")}` : "already applied to this database; nothing changed"); }
  finally { await db.$disconnect(); }
}
