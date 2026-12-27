// Logo / text printed cake bases (owner, 26 Dec 2026): 1000 pieces only, ₹1 per piece above the normal price of the
// size's largest step, with that step's freight. Normal orders are unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { priceLine, publicProduct } from "../src/catalog.js";
import { lineFreight } from "../src/freight.js";

const cat = JSON.parse(readFileSync(new URL("../prisma/catalogue-live.json", import.meta.url), "utf8"));
const load = slug => { const p = cat.products.find(x => x.slug === slug); return { ...p, category: { name: "Cake Bases" }, tiers: p.tiers.map(t => ({ ...t })), variants: p.variants.map(v => ({ stock: 0, reserved: 0, trackStock: false, ...v, trackStock: false })) }; };
const LOGO = cat.products.filter(p => p.logoPrint).map(p => p.slug);

test("only the three cake bases are printed", () => assert.deepEqual([...LOGO].sort(), ["cake-base-with-thumb", "round-cake-base", "square-cake-base"]));
test("every size and colour: 1000 pieces at the largest step's price + ₹1, with its freight", () => {
  for (const slug of LOGO) { const p = load(slug);
    for (const { label } of p.sizes) for (const { colourKey } of p.colours) {
      const top = p.tiers.filter(t => t.sizeLabel === label).sort((a, b) => b.qty - a.qty)[0], l = priceLine(p, label, colourKey, 1000, true);
      assert.equal(l.unitPaise, top.unitPricePaise + 100); assert.equal(l.lineTotalPaise, (top.unitPricePaise + 100) * 1000); assert.equal(l.logoPaise, 100000);
      assert.equal(lineFreight(p, label, 1000, "NCR", true), top.freightNcrPaise * 1000);
      assert.equal(lineFreight(p, label, 1000, "REST", true), top.freightRestPaise * 1000);
    } }
});
test("printed bases are refused in any other quantity; plain ones still follow the price list", () => {
  const p = load("round-cake-base");
  for (const n of [25, 50, 100, 500, 999, 1001, 2000]) assert.throws(() => priceLine(p, '8"', "gold", n, true), /with your logo or text is sold in 1000 pieces/);
  assert.throws(() => priceLine(p, '8"', "gold", 1000), /50, 100, 500/);
  assert.equal(priceLine(p, '8"', "gold", 500).unitPaise, 680); assert.equal(priceLine(p, '8"', "gold", 500).logoPaise, 0);
});
test("the owner's own logo price for a size wins", () => {
  const p = load("round-cake-base"); p.tiers.find(t => t.sizeLabel === '8"' && t.qty === 500).logoPricePaise = 900;
  assert.equal(priceLine(p, '8"', "gold", 1000, true).unitPaise, 900);
});
test("the site is told the quantity, not the ₹1", () => {
  const j = publicProduct(load("round-cake-base")); assert.equal(j.logoQty, 1000); assert.ok(!/logoAdd|logoPrice/i.test(JSON.stringify(j)));
});
