// Search and Google: a new product appears everywhere by itself and stays right, plus guides, policies, other addresses, the product list and the settings.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { pickVariant, sizeKey, variantsOf } from "../src/variants.js";
import { sizeKey as shopKey } from "../../frontend/src/size.js";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(4).toString("hex"), URL_ = "https://papyron.example";
let db, site, cat, owner, saved;
const ld = h => [...h.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])), type = (h, t) => ld(h).find(x => x["@type"] === t);
const title = h => h.match(/<title>([^<]*)<\/title>/)?.[1], canon = h => h.match(/<link rel="canonical" href="([^"]*)"/)?.[1], page = async u => (await site.get(u)).text;
const api = async (method, url, body) => { const r = await site.get("/api/admin" + url, owner, method, body); assert.ok([200, 201].includes(r.status), `${method} ${url} ${r.text}`); return r.json(); };
const setSeo = b => api("PUT", "/settings/seo", { homeTitle: "", homeDescription: "", google: "", bing: "", feed: false, ...b });
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js")); saved = await db.setting.findUnique({ where: { key: "seo" } });
  cat = await db.category.create({ data: { slug: "growth-" + rnd(), name: "Growth " + rnd(), label: "Growth" } });
  site = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", PHOTO_JOBS: "0" }); owner = (await sessionFor(db)).headers;
});
after(async () => {
  if (skip) return;
  await db.product.updateMany({ where: { categoryId: cat.id }, data: { status: "ARCHIVED" } });
  if (saved) await db.setting.update({ where: { key: "seo" }, data: { value: saved.value } }); else await db.setting.deleteMany({ where: { key: "seo" } });
  await site.stop(); await db.$disconnect();
});

test("a size is written the same way in links made by the server and read by the shop", () => {
  for (const [s, k] of [['8"', "8-inch"], ["8″", "8-inch"], ["250 ml", "250-ml"], ["20 cm", "20-cm"], ["One size", "one-size"]]) { assert.equal(sizeKey(s), k); assert.equal(shopKey(s), k); }
});
test("variants: only what can be bought, at the price of the smallest order, and never another colour's photo", () => {
  const p = { slug: "x", available: true, pricesIncludeGst: true, priceIsSample: false, priceMode: "TIERED", mixedColours: false, sizes: [{ label: '8"' }, { label: '10"' }], colours: [{ colourKey: "gold" }, { colourKey: "black" }],
    tiers: [{ sizeLabel: '8"', qty: 500, unitPricePaise: 600 }, { sizeLabel: '8"', qty: 50, unitPricePaise: 700, freightNcrPaise: 200, freightNorthPaise: 300, freightRestPaise: 525 }],
    variants: [{ sizeLabel: '8"', colourKey: "gold", active: true, sku: "A", trackStock: true, stock: 60, reserved: 20 }, { sizeLabel: '8"', colourKey: "black", active: true, sku: "B" }, { sizeLabel: '10"', colourKey: "gold", active: false }],
    images: [{ url: "g", colourKey: "gold" }] };
  const v = variantsOf(p, { gold: "Gold", black: "Black" }); assert.equal(v.length, 2);
  assert.equal(v[0].total, 350); assert.equal(v[0].n, 50); assert.equal(v[0].freight, 262.5); assert.equal(v[0].inStock, false, "40 left is less than the smallest order"); assert.deepEqual(v[1].images, []); assert.equal(v[1].inStock, true);
  assert.equal(pickVariant(v, { size: "8-inch", colour: "black" }).sku, "B"); assert.equal(pickVariant(v, { size: ["8-inch"] , colour: "pink" }), undefined); assert.equal(pickVariant(v, {}), undefined);
  assert.equal(variantsOf({ ...p, priceIsSample: true })[0].total, null);
});

it("a new product: draft, published, changed, sold out, renamed and taken off, without any work for search", async () => {
  const name = "Growth Board " + rnd(), slug = "growth-board-" + rnd(), B = { name, slug, categoryId: cat.id, short: "Firm round board for cakes.", description: "A firm board that carries a full cake from the kitchen to the counter.", material: "MDF board", priceMode: "TIERED", priceIsSample: false, pricesIncludeGst: true, gstRatePct: 18,
    sizes: [{ label: '8"', sub: "20 cm" }, { label: '10"', sub: "25 cm" }], colours: ["gold", "white"], tiers: ['8"', '10"'].flatMap(size => [{ size, qty: 50, price: 7, logo: "", ncr: 2, north: 3, rest: 5 }, { size, qty: 100, price: 6, logo: "", ncr: 2, north: 3, rest: 5 }]) };
  await setSeo({ feed: true });
  const made = await api("POST", "/products", B), id = made.id ?? made.product.id, u = "/products/" + slug;
  const everywhere = async () => ({ page: (await site.get(u)).status, map: (await page("/sitemap.xml")).includes(u + "<"), cat: (await page("/categories/" + cat.slug)).includes(u), list: (await page("/products")).includes(u), feed: (await page("/feeds/google.xml")).includes(u + "?") });
  assert.deepEqual(await everywhere(), { page: 404, map: false, cat: false, list: false, feed: false }, "a draft is nowhere");
  const form = new FormData(); form.set("photos", new Blob([await sharp({ create: { width: 600, height: 600, channels: 3, background: "#c90" } }).jpeg().toBuffer()], { type: "image/jpeg" }), "IMG_1.jpg"); form.set("colourKey", "gold");
  const up = await fetch(`${site.base}/api/admin/products/${id}/images`, { method: "POST", body: form, headers: { ...owner, origin: site.base } }); assert.ok(up.ok, await up.clone().text());
  const img = (await up.json()).images[0].url; assert.match(img, new RegExp(`/uploads/${name.toLowerCase().replace(/ /g, "-")}.*-[0-9a-f]{8}\\.webp$`), "the file name says what it is"); assert.equal((await site.get(img)).status, 200);
  await api("POST", `/products/${id}/status`, { status: "PUBLISHED" });
  assert.deepEqual(await everywhere(), { page: 200, map: true, cat: true, list: true, feed: true });
  let h = await page(u); assert.ok(title(h).startsWith(name)); assert.equal(canon(h), URL_ + u); assert.equal((h.match(/<h1/g) || []).length, 1); assert.ok(h.includes(`src="${img}"`)); assert.match(h, /alt="[^"]*Gold[^"]*"/i);
  assert.ok((await page("/sitemap.xml")).includes(`<image:loc>${URL_}${img}`));
  const g = type(h, "ProductGroup"); assert.equal(g.productGroupID, slug); assert.deepEqual(g.variesBy, ["https://schema.org/size", "https://schema.org/color"]); assert.equal(g.hasVariant.length, 4); assert.equal(new Set(g.hasVariant.map(v => v.sku)).size, 4);
  assert.equal(new Set(g.hasVariant.map(v => v.offers.url)).size, 4); assert.ok(g.hasVariant.every(v => v.offers.price === "350.00")); assert.equal(g.hasVariant.find(v => v.color === "White").image, undefined, "no photo of white, so none is claimed");
  h = await page(u + "?size=10-inch&colour=white"); assert.equal(canon(h), URL_ + u); assert.match(h, /₹350 for 50 pieces, size 10&quot;, GST included, white/);
  const feed = await page("/feeds/google.xml"), item = feed.match(new RegExp(`<item>(?:(?!</item>)[\\s\\S])*${slug}\\?[\\s\\S]*?</item>`))[0]; assert.ok(item.includes("<g:price>350.00 INR</g:price>")); assert.ok(item.includes("<g:shipping><g:country>IN</g:country><g:price>250.00 INR</g:price></g:shipping>")); assert.ok(item.includes("<g:brand>PAPYRON</g:brand>"));
  /* price */
  const full = async () => { const { product: p } = await api("GET", `/products/${id}`); return { ...B, variants: p.variants.map(v => ({ id: v.id, size: v.size, colour: v.colour, sku: v.sku, active: v.active })) }; };
  await api("PUT", `/products/${id}`, { ...(await full()), tiers: B.tiers.map(t => ({ ...t, price: t.price + 1 })) });
  assert.ok(type(await page(u), "ProductGroup").hasVariant.every(v => v.offers.price === "400.00")); assert.match(await page("/feeds/google.xml"), new RegExp(`${slug}\\?[\\s\\S]*?400\\.00 INR`));
  /* own texts win, and stay when other things change */
  await api("PUT", `/products/${id}`, { ...(await full()), seoTitle: "My own title", socialTitle: "Look at this board", socialDescription: "For sharing" }); h = await page(u); assert.equal(title(h), "My own title"); assert.ok(h.includes('property="og:title" content="Look at this board"')); assert.ok(h.includes('property="og:description" content="For sharing"'));
  /* stock */
  const v = await db.productVariant.findMany({ where: { productId: id } }), one = v.find(x => x.sizeLabel === '8"' && x.colourKey === "gold"); await api("POST", `/inventory/${one.id}/adjust`, { mode: "add", qty: 60, trackStock: true });
  const stock = async () => type(await page(u), "ProductGroup").hasVariant.find(x => x.sku === one.sku).offers.availability.split("/").pop(); assert.equal(await stock(), "InStock");
  await api("POST", `/inventory/${one.id}/adjust`, { mode: "set", qty: 10, note: "Counted" }); assert.equal(await stock(), "OutOfStock");
  /* a new address keeps the old one working */
  await api("PUT", `/products/${id}`, { ...(await full()), slug: slug + "-new" }); const moved = await site.get(u); assert.equal(moved.status, 301); assert.equal(moved.headers.location, u + "-new"); assert.ok(!(await page("/sitemap.xml")).includes(u + "<")); assert.ok((await page("/sitemap.xml")).includes(u + "-new<"));
  await api("PUT", `/products/${id}`, await full()); assert.equal((await site.get(u)).status, 200);
  await api("POST", `/products/${id}/status`, { status: "ARCHIVED" }); assert.deepEqual(await everywhere(), { page: 404, map: false, cat: false, list: false, feed: false });
  await setSeo({});
});

it("other usual addresses and www lead to the one real address", async () => {
  for (const [u, to] of [["/shipping-policy", "/legal/shipping"], ["/return-policy", "/legal/refunds"], ["/privacy-policy", "/legal/privacy"], ["/terms-and-conditions", "/legal/terms"], ["/Shipping-Policy/", "/legal/shipping"], ["/shop", "/products"]]) { const r = await site.get(u); assert.equal(r.status, 301, u); assert.equal(r.headers.location, to); assert.equal((await site.get(to)).status, 200); }
  const w = await site.get("/products/x?size=8-inch", { host: "www.papyron.example" }); assert.equal(w.status, 301); assert.equal(w.headers.location, URL_ + "/products/x?size=8-inch");
  assert.equal((await site.get("//evil.example/a", { host: "www.papyron.example" })).headers.location, URL_ + "//evil.example/a"); assert.equal((await site.get("/", { host: "papyron.example" })).status, 200); assert.equal((await site.get("/api/site", { host: "www.other.example" })).status, 200);
});
it("policies: the server page and the shop show the same full text", async () => {
  for (const id of ["terms", "privacy", "refunds", "shipping"]) { const { html } = (await site.get("/api/content/legal/" + id)).json(); assert.ok(html.length > 1500, id); assert.ok((await page("/legal/" + id)).includes(html)); }
  for (const u of ["/api/content/legal/none", "/api/content/legal/__proto__", "/api/content/guides/cake-board-size-guide", "/api/content/x/terms", "/guides/none", "/guides/a/b"]) assert.equal((await site.get(u)).status, 404, u);
});
it("there are no guide pages (owner, 1 Jan 2027): nothing names them, and their old addresses lead to the matching products", async () => {
  const cat = (await site.get("/api/catalog")).json(), live = c => (cat.categories.some(x => x.slug === c) ? "/categories/" + c : "/products");
  for (const [u, to] of [["/guides", "/products"], ["/guides/", "/products"], ["/guides/cake-board-size-guide", live("cake-bases")], ["/guides/logo-printed-cake-bases", "/design/round-cake-base"], ["/guides/round-or-square-cake-base", live("cake-bases")], ["/guides/cake-board-or-drum-board", live("drum-boards")], ["/guides/pastry-base-shapes", live("pastry-bases")], ["/guides/kraft-or-white-paper-containers", live("paper-containers")], ["/guides/buying-bakery-packaging-in-bulk", "/products"]]) {
    const r = await site.get(u); assert.equal(r.status, 301, u); const at = r.headers.location; if (at !== "/guides") assert.equal(at, to, u); assert.ok(at === "/guides" || (await site.get(at)).status === 200, at); }
  for (const u of ["/", "/products", "/sitemap.xml", "/api/catalog", ...cat.categories.map(c => "/categories/" + c.slug), ...cat.products.map(p => "/products/" + p.id)]) assert.ok(!/\/guides|>Guides</.test((await site.get(u)).text), u);
});
it("every link on the public pages works", async () => {
  const seen = new Set(["/"]), todo = ["/"]; for (const u of todo) { const r = await site.get(u); assert.equal(r.status, 200, u); const body = r.text.slice(r.text.indexOf('<div class="ssr">')); for (const [, to] of body.matchAll(/href="(\/[^"#?]*)"/g)) if (!seen.has(to)) { seen.add(to); todo.push(to); } }
  assert.ok(seen.size > 8);
});
it("settings: own home texts, verification codes and the product list switch; only for those who may", async () => {
  await setSeo({});
  assert.equal((await site.get("/feeds/google.xml")).status, 404, "off at first");
  await setSeo({ homeTitle: "Own <home>", google: '<meta name="google-site-verification" content="abc_DEF-123" />', bing: "0123ABC" }); const h = await page("/");
  assert.equal(title(h), "Own &lt;home&gt;"); assert.ok(h.includes('<meta name="google-site-verification" content="abc_DEF-123">')); assert.ok(h.includes('<meta name="msvalidate.01" content="0123ABC">')); assert.ok(!(await page("/about")).includes("google-site-verification")); assert.equal((await site.get("/api/catalog")).json().pages["/"][0], "Own <home>");
  assert.equal((await site.get("/api/admin/settings/seo", owner, "PUT", { google: '"><script>' })).status, 400);
  const s = await api("GET", "/search-status"); assert.equal(s.url, URL_); assert.equal(s.site, ""); assert.ok(s.products >= s.complete); assert.equal(s.feed.on, false); assert.ok(s.sitemap.count > 5);
  assert.equal((await site.get("/api/admin/search-status")).status, 401); const cust = (await sessionFor(db, "CUSTOMER")).headers; assert.ok([401, 403].includes((await site.get("/api/admin/search-status", cust)).status)); assert.ok([401, 403].includes((await site.get("/api/admin/settings/seo", cust, "PUT", {})).status));
  await setSeo({}); assert.notEqual(title(await page("/")), "Own &lt;home&gt;");
});
it("a test copy gives Google no product list", async () => { await setSeo({ feed: true }); const t = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", NO_INDEX: "1", PHOTO_JOBS: "0" }); try { assert.equal((await t.get("/feeds/google.xml")).status, 404); } finally { await t.stop(); await setSeo({}); } });
