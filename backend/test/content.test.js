// Texts of the product and category pages: always from the products themselves, right for a new product too.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { categoryContent, esc, homeFaq, productDesc, productFacts } from "../src/content.js";
import { categorySeo, PAGES, seoDescription, seoTitle } from "../src/seo.js";
import { skip, startSite } from "./helpers/site.js";

const names = { gold: "Gold", white: "White", silver: "Silver" };
const P = x => ({ id: 1, slug: "x", name: "X", short: "", description: "", material: "", rangeText: "", sizes: [], colours: [], images: [], tiers: [], qtySteps: "", minQty: 10, priceMode: "TIERED", categoryId: 1, category: { name: "Cats", slug: "cats" }, ...x });
const tiers = (sizes, steps) => sizes.flatMap(s => steps.map(([qty, unitPricePaise]) => ({ sizeLabel: s, qty, unitPricePaise })));
const drum = P({ slug: "cake-drum-board", name: "Cake Drum Board", short: "Thick, sturdy board for tiered cakes.", rangeText: "20 cm – 40 cm", mixedColours: true, category: { name: "Drum Boards", slug: "drum-boards" }, sizes: ["20 cm", "30 cm", "40 cm"].map(label => ({ label, sub: "" })), colours: [{ colourKey: "gold" }, { colourKey: "silver" }], tiers: tiers(["20 cm", "30 cm", "40 cm"], [[5, 900], [10, 800]]) });
const round = P({ slug: "round-cake-base", name: "Round Cake Base", material: "MDF board", logoPrint: true, category: { name: "Cake Bases", slug: "cake-bases" }, sizes: ["6", "8", "10", "12"].map(s => ({ label: s + '"', sub: "" })), colours: [{ colourKey: "gold" }, { colourKey: "white" }], tiers: [...tiers(['6"', '8"', '10"'], [[50, 700], [500, 500]]), ...tiers(['12"'], [[25, 1500], [100, 1200]])] });
const white = P({ slug: "white-paper-container", name: "White Paper Container", material: "White paper", category: { name: "Paper Containers", slug: "paper-containers" }, sizes: ["250 ml", "750 ml"].map(label => ({ label, sub: "" })), colours: [{ colourKey: "white" }], tiers: tiers(["250 ml", "750 ml"], [[50, 500]]) });

test("a title without colours says the sizes, centimetres with inches, as people search for them", () => {
  assert.equal(seoTitle(drum, names), "Cake Drum Board – 20 to 40 cm (8 to 16 inch) | PAPYRON");
  assert.equal(seoTitle(white, names), "White Paper Container – 250 to 750 ml | PAPYRON");
  assert.equal(seoTitle(round, names), "Round Cake Base – Gold, White | PAPYRON", "a title that works stays as it is");
  assert.match(seoDescription(drum, names, 5), /Sizes 20 cm – 40 cm \(about 8 to 16 inch\)/);
});
test("a product page has one table of facts that are not on the page already", () => {
  const r = { ...round, sizes: [...round.sizes, { label: '14"', sub: "36 cm · 3 mm" }] }, f = Object.fromEntries(productFacts(r)); assert.deepEqual(Object.keys(f), ["Best for", "Good to know", "Material", "Thickness", "Logo printing"]);
  assert.equal(f.Thickness, '3 mm for 14"'); assert.match(f["Logo printing"], /one colour/i); assert.ok(!/gold|6"/i.test(f["Best for"] + f.Material), "sizes and colours have their buttons");
  assert.deepEqual(productFacts(P({ usage: "Muffins", specs: '[["Weight","20 g"]]' })), [["Best for", "Muffins"], ["Weight", "20 g"]], "a new product: what the admin filled in"); assert.deepEqual(productFacts(P({})), []); assert.deepEqual(productFacts(P({ specs: "" })), []);
});
test("the home page answers four questions, from the products on sale", () => {
  const all = [drum, { ...round, sizes: [...round.sizes] }, white], q = homeFaq(all); assert.equal(q.length, 4); assert.equal(new Set(q.map(x => x[0])).size, 4);
  const t = q.map(x => x.join(" ")).join("\n"); assert.match(t, /8 inch cake: 10 inch base/); assert.match(t, /9 inch cake: 12 inch base/, "11 inch is not made, so the next one"); assert.ok(!/12 inch cake/.test(t), "no 14 inch base here");
  assert.match(t, /logo/i); assert.match(t, /drum board/i); assert.match(t, /from 5 to 500 pieces/); assert.match(t, /less per piece/);
  assert.ok(!/logo|inch cake|drum/i.test(JSON.stringify(homeFaq([white]))), "nothing about what is not on sale"); assert.deepEqual(homeFaq([]), []);
});
test("a description that only repeats the short line is replaced by a better one; the admin's own text always wins", () => {
  const p = P({ slug: "square-cake-base", short: "Square MDF base.", description: "Square MDF base." }); assert.ok(productDesc(p).length > 80); assert.equal(productDesc({ ...p, description: "" }), productDesc(p));
  assert.equal(productDesc({ ...p, description: "My own words." }), "My own words."); assert.equal(productDesc(P({ short: "A", description: "A" })), "A");
});
test("a category says which product to choose, and has few questions", () => {
  const c = { id: 1, slug: "cake-bases", name: "Cake Bases" }, sq = { ...round, slug: "square-cake-base", name: "Square Cake Base" }, k = categoryContent(c, [round, sq], names), all = JSON.stringify(k.faq), [t, d] = categorySeo(c, [round], names);
  assert.equal(k.rows.length, 2); for (const r of k.rows) assert.ok(r.best && r.know); assert.ok(k.rows.every(r => r.sizes === ""), "the same sizes in every row say nothing"); assert.notEqual(k.rows[0].best, k.rows[1].best);
  assert.match(all, /bulk/i); assert.match(all, /25 to 500 pieces/); assert.match(all, /less per piece/); assert.match(all, /8 inch cake: 10 inch base/); assert.ok(k.faq.length <= 5, all); assert.ok(!/my city|made of/i.test(all));
  assert.match(t, /Wholesale/); for (const w of ['6" to 12"', "25 to 500", "gold and white"]) assert.ok(d.toLowerCase().includes(w), d); assert.ok(d.length <= 160, d.length);
  const bare = JSON.stringify(categoryContent(c, [{ ...round, material: "", tiers: tiers(['6"'], [[50, 700]]), logoPrint: false }], names).faq); assert.ok(!/less per piece|logo/i.test(bare), bare);
  const d1 = { ...drum, categoryId: 2 }, dc = { id: 2, slug: "drum-boards", name: "Drum Boards" }, dr = categoryContent(dc, [d1, round], names); assert.deepEqual(dr.rows.map(r => r.id), ["cake-drum-board", "round-cake-base"], "a drum board is chosen against a cake base"); assert.match(dr.rows[0].sizes, /30 cm \(about 12 inch\)/);
  assert.deepEqual(categoryContent(dc, [d1], names).rows, [], "nothing to choose between, so no table");
  const own = categoryContent({ id: 1, slug: "new", name: "New" }, [P({ slug: "a", name: "A", short: "For pies" }), P({ slug: "b", name: "B", short: "For buns" })], names).rows; assert.ok(own.every(r => r.best.startsWith("For ") && r.know === ""));
});
test("the search texts name what people look for: wholesale drums, container sizes with lids, the factory in Sonipat", () => {
  const [dt, dd] = categorySeo({ id: 1, slug: "drum-boards", name: "Drum Boards" }, [drum], names); assert.match(dt, /Cake Drums.*Wholesale/); assert.match(dd, /tiered/); assert.ok(dt.length <= 60 && dd.length <= 160);
  const box = (slug, ...l) => P({ slug, sizes: l.map(x => ({ label: x + " ml", sub: "" })), tiers: tiers(l.map(x => x + " ml"), [[50, 700]]) }), cd = own => categorySeo({ id: 1, slug: "paper-containers", name: "Paper Containers" }, own, names)[1];
  const d = cd([box("kraft-paper-container", 750, 1250), box("white-paper-container", 250, 500)]); for (const w of ["250 to 1250 ml", "lids", "soups", "salads"]) assert.ok(d.includes(w), d); assert.ok(d.length <= 160);
  assert.ok(!/: ,|undefined/.test(cd([box("x", 750), P({ slug: "y", sizes: [{ label: "L", sub: "" }] })])), "sizes that are not one row of numbers are left out");
  const [pt, pd] = categorySeo({ id: 1, slug: "pastry-bases", name: "Pastry Bases" }, [P({ slug: "round-pastry-base", sizes: [{ label: "One size", sub: "" }], colours: [{ colourKey: "gold" }], tiers: tiers(["One size"], [[2000, 160]]) })], names); assert.match(pt, /Wholesale/); assert.match(pd, /pastry boards/i);
  assert.match(PAGES["/about"][0], /Cake Base.*Manufacturer.*Sonipat/); assert.match(PAGES["/about"][1], /Rai, Sonipat, Haryana/); for (const [u, [a, b]] of Object.entries(PAGES)) assert.ok(a.length <= 65 && b.length <= 170, u);
});

const it = (n, f) => test(n, { skip }, f); let site; before(async () => { if (!skip) site = await startSite({ PHOTO_JOBS: "0" }); }); after(() => site?.stop());
it("the server's product page and the shop's data hold the same facts; the questions are on the home page (owner, 1 Jan 2027)", async () => {
  const cat = (await site.get("/api/catalog")).json();
  for (const p of cat.products) { const h = (await site.get("/products/" + p.id)).text; assert.equal(p.faq, undefined); assert.ok(!h.includes("Questions and answers"), p.id); assert.ok(p.facts.length >= 2, p.id); for (const [k, v] of p.facts) assert.ok(h.includes(`<th>${k}</th><td>${esc(v)}</td>`), p.id + k); assert.ok(!/Pieces per pack|Sizes and packs|href="\/guides\//.test(h), p.id); assert.ok(!/undefined|NaN/.test(h.slice(h.indexOf('class="ssr"')).replace(/<script[\s\S]*?<\/script>/g, "")), p.id); }
  assert.ok(cat.products.length); const home = (await site.get("/")).text; assert.ok(home.includes("<h2>FAQ</h2>")); assert.ok(cat.homeFaq.length >= 3 && cat.homeFaq.length <= 4); for (const [q, a] of cat.homeFaq) assert.ok(home.includes(`<h3>${esc(q)}</h3><p>${esc(a)}</p>`), q);
});
