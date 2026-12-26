// The price list of 26 Dec 2026: the catalogue file for a new online shop has the same prices, and every price step
// has freight for all three zones, so no product says "Delivery quoted separately".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLAN, tierData } from "../scripts/apply-price-list-2026-12-26.js";

const cat = JSON.parse(readFileSync(new URL("../prisma/catalogue-live.json", import.meta.url), "utf8"));

test("catalogue-live.json matches the price list", () => {
  for (const [slug, sizes] of Object.entries(PLAN)) {
    const p = cat.products.find(x => x.slug === slug);
    assert.equal(p.tiers.length, Object.values(sizes).flat().length, slug);
    for (const [size, rows] of Object.entries(sizes)) for (const r of rows) {
      const { unitPricePaise, freightNcrPaise, freightNorthPaise, freightRestPaise } = p.tiers.find(t => t.sizeLabel === size && t.qty === r[0]);
      assert.deepEqual({ unitPricePaise, freightNcrPaise, freightNorthPaise, freightRestPaise }, tierData(r), `${slug} ${size} ${r[0]}`);
    }
  }
});
test("every price step has a price and freight for all zones", () => {
  for (const [slug, sizes] of Object.entries(PLAN)) for (const [size, rows] of Object.entries(sizes)) for (const r of rows)
    assert.ok(r.length === 5 && Object.values(tierData(r)).every(v => Number.isInteger(v) && v > 0), `${slug} ${size} ${r[0]}`);
});
