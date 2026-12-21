// Applies the owner's "Price List with Freight.xlsx" (21 Dec 2026): ex-factory per-piece prices,
// quantity steps and sizes. Freight add-ons by zone are NOT applied here (freight stays in
// Admin → Settings → Shipping & Freight). Backs up the old prices first.
// Run: node --env-file=.env scripts/apply-price-list-2026-12-21.js
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const rs = r => Math.round(r * 100);

const cakeBase = {
  sizes: [['6"', "15 cm"], ['7"', "18 cm"], ['8"', "20 cm"], ['9"', "23 cm"], ['10"', "25 cm"], ['12"', "30 cm"], ['14"', "36 cm · 3 mm"], ['16"', "41 cm · 3 mm"]],
  range: '6" – 16" (15–41 cm)',
  tiers: {
    '6"': [[50, 4], [100, 4], [500, 3.85]],
    '7"': [[50, 5.5], [100, 5.5], [500, 5.25]],
    '8"': [[50, 7], [100, 7], [500, 6.8]],
    '9"': [[50, 9.5], [100, 9.5], [500, 9.25]],
    '10"': [[50, 11], [100, 11], [500, 10.8]],
    '12"': [[50, 16], [100, 16], [250, 15.6]],
    '14"': [[50, 27.5], [100, 27.5], [150, 26.5]],
    '16"': [[25, 31], [50, 31], [100, 29.5]],
  },
};
const PLAN = {
  "round-cake-base": cakeBase, "square-cake-base": cakeBase, "cake-base-with-thumb": cakeBase,
  "triangle-pastry-base": { tiers: { "One size": [[2000, 1.6]] } },
  "rectangle-pastry-base": { tiers: { "One size": [[2000, 1.6]] } },
  "square-pastry-base": { tiers: { "One size": [[2000, 1.6]] } },
  "round-pastry-base": { tiers: { "One size": [[1500, 1.75]] } },
  "cake-drum-board": { tiers: {
    "20 cm": [[5, 55], [10, 53]], "25 cm": [[5, 72], [10, 69]], "30 cm": [[5, 90], [10, 85]],
    "35 cm": [[5, 130], [10, 125]], "40 cm": [[5, 150], [10, 145]] } },
  "white-paper-container": { tiers: {
    "250 ml": [[50, 5], [100, 5], [1000, 4.75]], "350 ml": [[50, 5.5], [100, 5.5], [1000, 5.25]],
    "500 ml": [[50, 6.1], [100, 6.1]], "750 ml": [[50, 7.6], [100, 7.6]] } },
  "kraft-paper-container": { tiers: {
    "750 ml": [[50, 11], [100, 11], [450, 10.8]], "1250 ml": [[50, 12.5], [100, 12.5], [300, 12.25]] } },
};

const slugify = s => s.toLowerCase().replace(/[″"]/g, "in").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const all = await db.product.findMany({ where: { slug: { in: Object.keys(PLAN) } }, include: { sizes: true, tiers: true, variants: true, colours: true } });
if (all.length !== Object.keys(PLAN).length) throw new Error("missing products: " + Object.keys(PLAN).filter(s => !all.some(p => p.slug === s)));
const dir = new URL("../../../backups/prices-2026-12-21/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL("before.json", dir), JSON.stringify(all, null, 1));
console.log("backup written to backups/prices-2026-12-21/before.json");

await db.$transaction(async tx => {
  for (const p of all) {
    const plan = PLAN[p.slug];
    const sizeLabels = Object.keys(plan.tiers);
    for (const s of sizeLabels) if (!plan.sizes && !p.sizes.some(x => x.label === s)) throw new Error(`${p.slug}: size ${s} not on the site`);
    if (plan.sizes) {
      const keep = plan.sizes.map(s => s[0]);
      const gone = p.sizes.filter(s => !keep.includes(s.label)).map(s => s.label);
      if (gone.length) {
        await tx.productSize.deleteMany({ where: { productId: p.id, label: { in: gone } } });
        await tx.productVariant.deleteMany({ where: { productId: p.id, sizeLabel: { in: gone } } });
        await tx.cartItem.deleteMany({ where: { slug: p.slug, sizeLabel: { in: gone } } });
        console.log(p.slug, "removed sizes", gone.join(", "));
      }
      for (const [k, [label, sub]] of plan.sizes.entries()) {
        const ex = p.sizes.find(s => s.label === label);
        if (ex) await tx.productSize.update({ where: { id: ex.id }, data: { sortOrder: k, sub } });
        else {
          await tx.productSize.create({ data: { productId: p.id, label, sub, sortOrder: k } });
          for (const c of p.mixedColours ? ["mixed"] : p.colours.map(c => c.colourKey))
            await tx.productVariant.create({ data: { productId: p.id, sizeLabel: label, colourKey: c, sku: `${p.slug}-${slugify(label)}-${c}`.toUpperCase() } });
          console.log(p.slug, "added size", label);
        }
      }
    }
    await tx.priceTier.deleteMany({ where: { productId: p.id } });
    await tx.priceTier.createMany({ data: Object.entries(plan.tiers).flatMap(([sizeLabel, rows]) => rows.map(([qty, u]) => ({ productId: p.id, sizeLabel, qty, unitPricePaise: rs(u) }))) });
    const minQty = Math.min(...Object.values(plan.tiers).flat().map(r => r[0]));
    await tx.product.update({ where: { id: p.id }, data: {
      priceMode: "TIERED", priceIsSample: false, flatPricePaise: null, qtySteps: "", minQty, maxQty: null, qtyIncrement: 1,
      ...(plan.range ? { rangeText: plan.range } : {}),
    } });
    /* per-variant prices would override nothing in TIERED mode, but clear them so the admin panel isn't confusing */
    await tx.productVariant.updateMany({ where: { productId: p.id }, data: { pricePaise: null, minQty: null, maxQty: null } });
    console.log(p.slug, "priced:", Object.entries(plan.tiers).map(([s, r]) => `${s} ${r.map(x => x.join("@")).join(" ")}`).join(" | "));
  }
});
await db.$disconnect();
console.log("done");
