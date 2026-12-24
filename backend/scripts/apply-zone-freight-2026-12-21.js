// Loads the freight add-ons per piece by zone from the owner's "Price List with Freight.xlsx"
// (21 Dec 2026) and switches Shipping & Freight to "Freight by zone".
// Cells the sheet leaves empty stay blank: those orders get the freight quoted by PAPYRON.
// Not in the sheet: 10" cake bases to Delhi NCR, drum boards, kraft containers.
// Run: node --env-file=.env scripts/apply-zone-freight-2026-12-21.js
import { PrismaClient } from "@prisma/client";
import { get, put } from "../src/settings.js";

const db = new PrismaClient();
const P = r => r == null ? null : Math.round(r * 100);

/* [ncr, north, rest] per quantity step, same order as the price list's quantities */
const small = { ncr: [2, 2, 1.75], north: [4, 4, 3.5], rest: [5.25, 5.25, 5] };
const cake = {
  '6"': small, '7"': small, '8"': small,
  '9"': { ncr: [3, 3, 2.3], north: [5, 5, 4.6], rest: [7, 7, 6.5] },
  '10"': { ncr: [null, null, null], north: [5, 5, 4.6], rest: [7, 7, 6.5] },
  '12"': { ncr: [5.5, 5.5, 3.5], north: [10, 10, 7], rest: [14, 14, 10] },
  '14"': { ncr: [7, 7, 5.75], north: [12.7, 12.7, 11.5], rest: [17.25, 17.25, 16] },
  '16"': { ncr: [12, 12, 10], north: [22, 22, 20], rest: [29.5, 29.5, 28] },
};
const pastry = { "One size": { ncr: [0.5], north: [0.8], rest: [1.1] } };
const PLAN = {
  "round-cake-base": cake, "square-cake-base": cake, "cake-base-with-thumb": cake,
  "triangle-pastry-base": pastry, "rectangle-pastry-base": pastry, "square-pastry-base": pastry,
  "round-pastry-base": { "One size": { ncr: [0.6], north: [1.1], rest: [1.4] } },
  "white-paper-container": {
    "250 ml": { ncr: [1, 1, 0.5], north: [1.25, 1.25, 0.7], rest: [1.75, 1.75, 1] },
    "350 ml": { ncr: [1, 1, 0.5], north: [1.25, 1.25, 0.7], rest: [1.75, 1.75, 1] },
    "500 ml": { ncr: [1.5, 1.5], north: [2.5, 2.5], rest: [3.5, 3.5] },
    "750 ml": { ncr: [2, 2], north: [3.8, 3.8], rest: [5.2, 5.2] },
  },
};

await db.$transaction(async tx => {
  for (const [slug, sizes] of Object.entries(PLAN)) {
    const p = await tx.product.findUnique({ where: { slug }, include: { tiers: true } });
    for (const [size, z] of Object.entries(sizes)) {
      const tiers = p.tiers.filter(t => t.sizeLabel === size).sort((a, b) => a.qty - b.qty);
      if (tiers.length !== z.ncr.length) throw new Error(`${slug} ${size}: ${tiers.length} price steps, ${z.ncr.length} freight steps`);
      for (const [k, t] of tiers.entries())
        await tx.priceTier.update({ where: { id: t.id }, data: { freightNcrPaise: P(z.ncr[k]), freightNorthPaise: P(z.north[k]), freightRestPaise: P(z.rest[k]) } });
    }
    console.log(slug, "freight set for", Object.keys(sizes).join(", "));
  }
});
await put("shipping", { ...(await get("shipping")), mode: "ZONE" });
console.log("Shipping & Freight mode: ZONE");
await db.$disconnect();
process.exit(0);
