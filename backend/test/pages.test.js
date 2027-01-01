// Real page addresses for people and search engines: what the server sends for each address, sitemap, robots, structured data.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), rnd = () => crypto.randomBytes(4).toString("hex"), URL_ = "https://shop.example";
let db, site, cat, a, draft;
const tag = (h, re) => h.match(re)?.[1], title = h => tag(h, /<title>([^<]*)<\/title>/), desc = h => tag(h, /<meta name="description" content="([^"]*)"/), canon = h => tag(h, /<link rel="canonical" href="([^"]*)"/);
const ld = h => [...h.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])), type = (h, t) => ld(h).find(x => x["@type"] === t);
const make = (name, extra = {}) => db.product.create({ data: { slug: "pg-" + rnd(), name, categoryId: cat.id, short: "Firm test board.", description: "A firm board <b>for</b> tests.", material: "MDF board", status: "PUBLISHED", priceIsSample: false, pricesIncludeGst: true, gstRatePct: 18, flatPricePaise: 750, minQty: 20,
  sizes: { create: { label: '8"', sub: "20 cm" } }, colours: { create: { colourKey: "gold" } }, variants: { create: { sizeLabel: '8"', colourKey: "gold", sku: "PG-" + rnd() } }, images: { create: { url: "hw-round-gold", colourKey: "gold" } }, ...extra } });
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js"));
  cat = await db.category.create({ data: { slug: "pages-" + rnd(), name: "Pages " + rnd(), label: "Pages" } });
  a = await make('Page "Board" & Co'); draft = await make("Secret Draft", { status: "DRAFT" });
  site = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", PHOTO_JOBS: "0" });
});
after(async () => { if (skip) return; await db.product.updateMany({ where: { categoryId: cat.id }, data: { status: "ARCHIVED" } }); await site.stop(); await db.$disconnect(); });

it("a product page arrives with its own title, description, address, text and links, before any script runs", async () => {
  const r = await site.get("/products/" + a.slug), h = r.text; assert.equal(r.status, 200); assert.match(r.headers["content-type"], /html/); assert.equal(r.headers["cache-control"], "no-cache");
  assert.match(title(h), /^Page &quot;Board&quot; &amp; Co/); assert.ok(desc(h).includes("Firm test board.")); assert.equal(canon(h), `${URL_}/products/${a.slug}`);
  assert.match(h, /<h1[^>]*>Page &quot;Board&quot; &amp; Co<\/h1>/); assert.ok(h.includes("A firm board &lt;b&gt;for&lt;/b&gt; tests.")); assert.ok(h.includes(`href="/categories/${cat.slug}"`));
  assert.match(h, /property="og:title"/); assert.ok(h.includes(`property="og:image" content="${URL_}/photo/hw-round-gold/page-board-co-in-gold.webp"`)); assert.ok(!/noindex/.test(h)); assert.equal(r.headers["x-robots-tag"], undefined);
});
it("structured data shows the price a customer pays, GST included, and the smallest order; nothing is made up", async () => {
  const h = (await site.get("/products/" + a.slug)).text, p = type(h, "Product"), o = p.offers;
  assert.equal(p.name, a.name); assert.equal(p.brand.name, "PAPYRON"); assert.ok(p.sku.startsWith("PG-")); assert.deepEqual(p.image, [`${URL_}/photo/hw-round-gold/page-board-co-in-gold.webp`]);
  assert.equal(o.price, "150.00"); assert.equal(o.priceCurrency, "INR"); assert.equal(o.availability, "https://schema.org/InStock"); assert.equal(o.eligibleQuantity.value, 20); assert.equal(o.priceSpecification.valueAddedTaxIncluded, true); assert.equal(o.priceSpecification.price, "150.00"); assert.equal(o.priceSpecification.referenceQuantity.value, 20); assert.equal(o.priceSpecification.referenceQuantity.valueReference.value, 1);
  assert.ok(!JSON.stringify(ld(h)).match(/aggregateRating|review/i)); assert.deepEqual(type(h, "BreadcrumbList").itemListElement.map(x => x.name), ["Home", cat.name, a.name]);
  const home = (await site.get("/")).text; assert.ok(type(home, "Organization").name); assert.equal(type(home, "WebSite").url, URL_ + "/");
});
it("every public page links to the home page by the brand's name, in the shop's header and footer too", async () => {
  for (const u of ["/", "/categories/" + cat.slug, "/products/" + a.slug, "/about"]) assert.match((await site.get(u)).text, /<a href="\/">PAPYRON Home<\/a>/, u);
  assert.match((await site.get("/")).text, /<a class="brand" href="\/" aria-label="PAPYRON home">/);
  const jsx = (await import("node:fs")).readFileSync(new URL("../../frontend/src/components/Chrome.jsx", import.meta.url), "utf8");
  assert.ok(jsx.includes('<a className="brand" href="/" aria-label="PAPYRON home">')); assert.match(jsx, /className="fbot"><span>© 2026 <a href="\/">PAPYRON<\/a> Bakery/);
});
it("a search for the brand finds the home page: name, title, address, logo and icon", async () => {
  const r = await site.get("/"), h = r.text, w = type(h, "WebSite"), o = type(h, "Organization");
  assert.equal(w.name, "PAPYRON"); assert.deepEqual(w.publisher, { "@id": o["@id"] }); assert.equal(o.name, "PAPYRON"); assert.ok(o.logo.startsWith(URL_ + "/"));
  assert.match(h, /<p class="hz-lead">PAPYRON /); assert.ok(h.includes(`<link rel="canonical" href="${URL_}/">`)); assert.ok(!/noindex/.test(h)); assert.equal(r.headers["x-robots-tag"], undefined); assert.ok(!h.includes("®"));
  assert.ok((await site.get("/sitemap.xml")).text.includes(`<loc>${URL_}/</loc>`));
  for (const u of ["/favicon.ico", h.match(/rel="icon"[^>]*href="([^"]+)"/)[1], o.logo.slice(URL_.length)]) assert.equal((await site.get(u)).status, 200, u);
});
it("GST is added when the price is without it; no offer for sample prices; sold out is said", async () => {
  const x = await make("Plus GST", { pricesIncludeGst: false }), s = await make("Sample", { priceIsSample: true }), off = await make("Paused", { available: false }), n = await make("No Price", { flatPricePaise: null });
  const s2 = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", PHOTO_JOBS: "0" }); try {
    const of = async p => type((await s2.get("/products/" + p.slug)).text, "Product")?.offers;
    assert.equal((await of(x)).price, "177.00"); assert.equal(await of(s), undefined); assert.equal(await of(n), undefined); const o = await of(off); assert.ok(!o || o.availability === "https://schema.org/OutOfStock");
  } finally { await s2.stop(); }
});
it("every public page has its own title, description and one main heading", async () => {
  const seen = new Set(), d = new Set(); for (const u of ["/", "/products", "/categories/" + cat.slug, "/products/" + a.slug, "/about", "/contact", "/legal/terms", "/legal/privacy", "/legal/refunds", "/legal/shipping"]) {
    const r = await site.get(u), h = r.text; assert.equal(r.status, 200, u); assert.equal(canon(h), URL_ + u); assert.ok(title(h) && !seen.has(title(h)), u + title(h)); seen.add(title(h)); assert.ok(desc(h) && !d.has(desc(h)), u); d.add(desc(h)); assert.equal((h.match(/<h1/g) || []).length, 1, u); assert.ok(!h.includes('src="./') && !h.includes('href="./'), u); }
});
it("unknown pages, drafts and unknown files answer 404; private pages stay out of search", async () => {
  for (const u of ["/nothing-here", "/products/none", "/products/" + draft.slug, "/categories/none", "/legal/none", "/products/a/b", "/design/none"]) { const r = await site.get(u); assert.equal(r.status, 404, u); assert.match(r.text, /noindex/, u); assert.ok(!r.text.includes("Secret Draft")); }
  assert.equal((await site.get("/missing.js")).status, 404); assert.ok((await site.get("/missing.js")).text.length < 300);
  for (const u of ["/cart", "/login", "/signup", "/login/checkout", "/checkout/address", "/account/orders/PAP-000001/track", "/admin/dashboard"]) { const r = await site.get(u); assert.equal(r.status, 200, u); assert.match(r.headers["x-robots-tag"], /noindex/, u); assert.match(r.text, /<meta name="robots" content="noindex/); assert.equal(canon(r.text), undefined); }
  assert.match((await site.get("/api/catalog")).headers["x-robots-tag"], /noindex/);
});
it("pictures, fonts and icons are still served as files", async () => {
  for (const u of ["/assets/logo-nav.svg?v=2", "/assets/hw-round-gold.webp", "/assets/fonts/jakarta-latin.woff2", "/admin/assets/favicon.png"]) { const r = await site.get(u); assert.equal(r.status, 200, u); assert.ok(r.buf.length > 500 && !/html/.test(r.headers["content-type"]), u); assert.equal(r.headers["x-robots-tag"], undefined); }
});
it("one address per page: old names, slashes and index.html move permanently", async () => {
  for (const [u, to] of [["/products/", "/products"], ["/index.html", "/"], ["/products/cake-base-with-handle", "/products/cake-base-with-thumb"], ["/design/cake-base-with-handle", "/design/cake-base-with-thumb"], ["/product/" + a.slug, "/products/" + a.slug], ["/legal", "/legal/terms"], ["/products/?x=1", "/products?x=1"], ["/products/" + a.slug.toUpperCase(), "/products/" + a.slug]]) { const r = await site.get(u); assert.equal(r.status, 301, u); assert.equal(r.headers.location, to); }
  const evil = await site.get("//evil.example/"); assert.ok(!/^\/\//.test(evil.headers.location || "")); 
});
it("the sitemap lists what is published, with true dates, and follows changes at once", async () => {
  const owner = (await sessionFor(db)).headers, r = await site.get("/sitemap.xml"); assert.equal(r.status, 200); assert.match(r.headers["content-type"], /xml/);
  const at = x => r.text.match(new RegExp(`<loc>${URL_}${x}</loc>(?:<lastmod>([^<]+)</lastmod>)?`)); for (const u of ["/", "/products", "/categories/" + cat.slug, "/products/" + a.slug, "/about", "/contact", "/legal/terms"]) assert.ok(at(u), u);
  assert.equal(at("/products/" + a.slug)[1], a.updatedAt.toISOString()); assert.ok(!/cart|login|account|admin|checkout/.test(r.text));
  for (const u of r.text.match(/<loc>[^<]*\/design\/[^<]*/g) || []) { assert.ok(u.endsWith("/design/round-cake-base"), u); const d = await site.get("/design/round-cake-base"); assert.ok(!/noindex/.test(d.text)); assert.equal(d.headers["x-robots-tag"], undefined); }
   assert.ok(!r.text.includes(draft.slug));
  const st = await site.get(`/api/admin/products/${a.id}/status`, owner, "POST", { status: "ARCHIVED" }); assert.equal(st.status, 200, st.text); assert.ok(!(await site.get("/sitemap.xml")).text.includes(a.slug)); assert.equal((await site.get("/products/" + a.slug)).status, 404);
});
it("robots.txt names the sitemap; a test copy keeps every page out of search", async () => {
  const r = await site.get("/robots.txt"); assert.match(r.text, new RegExp(`Sitemap: ${URL_}/sitemap.xml`)); assert.ok(!/admin|\/api/.test(r.text));
  const t = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", NO_INDEX: "1", PHOTO_JOBS: "0" }); try { const h = await t.get("/"); assert.match(h.headers["x-robots-tag"], /noindex/); assert.match(h.text, /content="noindex/); assert.ok(!/Sitemap/.test((await t.get("/robots.txt")).text)); } finally { await t.stop(); }
});
it("the shop gets the same titles, so they stay right while clicking around", async () => {
  const c = (await site.get("/api/catalog")).json(); for (const u of ["/", "/products", "/about", "/legal/terms", "/categories/cake-bases"]) { if (!c.pages[u]) continue; const h = (await site.get(u)).text; assert.equal(c.pages[u][0].replace(/&/g, "&amp;"), title(h)); }
  assert.ok(c.pages["/"] && c.categories.every(x => x.slug) && c.products.every(x => x.seo?.title && x.seo?.desc));
});

test("the names of the navigation functions are used for nothing else, and never without importing them (a page would call itself or stay where it is)", async () => {
  const { readdirSync, readFileSync } = await import("node:fs"), bad = [], dir = new URL("../../frontend/src/", import.meta.url), names = ["go", "swap", "quiet", "goUp", "skipCheckout"];
  for (const f of readdirSync(dir, { recursive: true }).map(f => f.replaceAll("\\", "/")).filter(f => /\.jsx?$/.test(f) && !/^(nav|admin\/ctx)\.js$/.test(f))) {
    const s = readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), got = [...s.matchAll(/import \{([^}]*)\} from "[^"]*(?:nav|ctx)\.js"/g)].flatMap(m => m[1].split(",").map(x => x.trim().split(" as ").at(-1)));
    for (const n of names) {
      if (new RegExp("(?:const|let|function)\\s+" + n + "\\b|\\b" + n + "\\s*=>").test(s)) bad.push(f + ": has its own " + n);
      if (new RegExp("(?<![.\\w\"'-])" + n + "\\(").test(s) && !got.includes(n)) bad.push(f + ": uses " + n + "() without importing it");
    }
  }
  assert.deepEqual(bad, []);
});
it("/admin opens in one step, never in a circle, and folders of the site are not addresses", async () => {
  let at = "/admin", r; const seen = [];
  do { assert.ok(!seen.includes(at), "goes round in a circle: " + [...seen, at].join(" > ")); seen.push(at); r = await site.get(at); at = r.headers.location; } while (r.status === 301);
  assert.equal(r.status, 200); assert.ok(seen.length <= 2); assert.equal((await site.get("/admin/")).headers.location, "/admin");
  assert.equal((await site.get("/assets")).status, 404);
});
