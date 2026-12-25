// Product codes approved by the owner on 25 December 2026. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { productCode } from "../src/productCode.js";

test("codes follow the owner's list", () => {
  for (const [slug, size, colour, code] of [
    ["square-cake-base", '8"', "gold", "CB08SQGG"], ["round-cake-base", '12"', "white", "CB12RDWH"], ["cake-base-with-thumb", '6"', "black", "CB06THBK"],
    ["cake-drum-board", "20 cm", "white", "DB20WHRD"], ["cake-drum-board", "35 cm", "gold", "DB35GDRD"], ["cake-drum-board", "40 cm", "silver", "DB40SLRD"], ["cake-drum-board", "25 cm", "rosegold", "DB25RGRD"], ["cake-drum-board", "30 cm", "mixed", "DB30WHRD"],
    ["square-pastry-base", "One size", "gold", "PBSQGM"], ["round-pastry-base", "One size", "white", "PBRDWH"], ["rectangle-pastry-base", "One size", "black", "PBRTBK"], ["triangle-pastry-base", "One size", "gold", "PBTRGM"],
    ["white-paper-container", "250 ml", "white", "PC250WH"], ["kraft-paper-container", "1250 ml", "kraft", "PC1250KR"],
  ]) assert.equal(productCode(slug, size, colour), code);
});
test("anything outside the list gets no made-up code", () => {
  for (const a of [["new-product", '8"', "gold"], ["round-cake-base", '8"', "silver"], ["round-cake-base", "Large", "gold"], ["round-cake-base", '8.5"', "gold"], ["round-pastry-base", "100 mm", "gold"], ["cake-drum-board", '20"', "white"]]) assert.equal(productCode(...a), "");
});
test("every item in the starting catalogue has its own approved code", () => {
  const { products } = JSON.parse(readFileSync(new URL("../prisma/catalogue-live.json", import.meta.url), "utf8")), all = [];
  for (const p of products) for (const v of p.variants) { if (v.active) assert.equal(v.sku, productCode(p.slug, v.sizeLabel, v.colourKey), `${p.slug} ${v.sizeLabel} ${v.colourKey}`); all.push(v.sku); }
  assert.ok(all.length > 90); assert.equal(new Set(all).size, all.length);
});
