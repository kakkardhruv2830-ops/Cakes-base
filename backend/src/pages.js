// What the server sends for each web address: the shop's page with the right title, description, structured data and a
// readable version of the content. The shop then opens in its place, showing the same things. Also sitemap.xml and robots.txt.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cached } from "./cache.js";
import { publicProduct, shownProducts } from "./catalog.js";
import { categoryContent, esc, homeFaq, productFacts } from "./content.js";
import { db, isProd, PUBLIC_URL } from "./core.js";
import { LEGAL, legalHtml } from "./legalText.js";
import { LOGO_QTY } from "./packs.js";
import { photoMap } from "./photos.js";
import { BRAND, categorySeo, homeSeo, LOGO_PAGE, LOGO_SEO, logoPage, PAGES, photoPaths, RENAMED } from "./seo.js";
import { get, publicSite } from "./settings.js";
import { pickVariant, variantsOf } from "./variants.js";

/* a copy for testing must not be found in search: NO_INDEX=1, and always outside production */
export const hidden = () => process.env.NO_INDEX === "1" || !isProd;
export const DIST = path.resolve(import.meta.dirname, "../../frontend/dist");
const abs = u => (/^https?:/.test(u) ? u : PUBLIC_URL + (u.startsWith("/") ? u : `/assets/${u}.webp`));
const rs = n => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
/* other usual addresses for the same pages */
const ALIAS = { "/shipping-policy": "/legal/shipping", "/return-policy": "/legal/refunds", "/refund-policy": "/legal/refunds", "/privacy-policy": "/legal/privacy", "/terms-and-conditions": "/legal/terms", "/terms": "/legal/terms", "/privacy": "/legal/privacy", "/shop": "/products", "/categories": "/products", "/about-us": "/about", "/contact-us": "/contact" };
/* guides that were on the site until 1 Jan 2027 → the category with the products they were about; "" = all products */
const OLD_GUIDES = { "cake-board-size-guide": "cake-bases", "round-or-square-cake-base": "cake-bases", "logo-printed-cake-bases": "cake-bases", "cake-board-or-drum-board": "drum-boards", "pastry-base-shapes": "pastry-bases", "kraft-or-white-paper-containers": "paper-containers", "buying-bakery-packaging-in-bulk": "" };

/* everything the public pages need, from memory */
const facts = () => cached("pages", async () => {
  const [prods, cats, colours, site, seo] = await Promise.all([shownProducts(), db.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }), db.colour.findMany({ orderBy: { key: "asc" } }), publicSite(), get("seo")]);
  const names = Object.fromEntries(colours.map(c => [c.key, c.name]));
  const photos = await photoMap(prods.flatMap(p => p.images.map(i => i.url)));
  return { names, site, seo, photos, files: photoPaths(prods, names), logo: logoPage(prods), prods: prods.map(p => ({ raw: p, variants: variantsOf(p, names), ...publicProduct(p, names), facts: productFacts(p) })), cats: cats.filter(c => prods.some(p => p.categoryId === c.id)).map(c => ({ ...c, seo: categorySeo(c, prods, names), ...categoryContent(c, prods, names) })) };
});

const crumbs = list => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: list.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(url) })) });
/* the price of the smallest order of one size and colour, as on the product page. Sample prices are not offered to search engines. */
const offer = v => (v.total == null ? undefined : { "@type": "Offer", url: abs(v.url), price: v.total.toFixed(2), priceCurrency: "INR", itemCondition: "https://schema.org/NewCondition",
  availability: `https://schema.org/${v.inStock ? "InStock" : "OutOfStock"}`, eligibleQuantity: { "@type": "QuantitativeValue", value: v.n, unitCode: "C62" },
  /* what the price is for: n pieces, compared per piece (Google's form for unit prices) */
  priceSpecification: { "@type": "UnitPriceSpecification", price: v.total.toFixed(2), priceCurrency: "INR", valueAddedTaxIncluded: true, referenceQuantity: { "@type": "QuantitativeValue", value: v.n, unitCode: "C62", valueReference: { "@type": "QuantitativeValue", value: 1, unitCode: "C62" } } },
  hasMerchantReturnPolicy: RETURNS, seller: { "@type": "Organization", name: "Shree Balaji Agro Industries" } });
/* policy (legalText.js): no returns for a change of mind; damaged, wrong or missing items are replaced or refunded */
const RETURNS = { "@type": "MerchantReturnPolicy", applicableCountry: "IN", returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted", merchantReturnLink: PUBLIC_URL + "/legal/refunds" };
const startOf = p => p.variants.find(v => p.entry && (v.size || "One size") === p.entry.size) || p.variants[0];
function productLd(p, f) {
  const pics = l => [...new Set(l)].map(u => abs(f.files[u] || u)), all = pics(p.raw.images.map(i => i.url)), v = startOf(p), about = { description: p.desc || p.short || undefined, brand: { "@type": "Brand", name: BRAND }, category: p.cat, material: p.material };
  if (p.variants.length < 2) return { "@context": "https://schema.org", "@type": "Product", name: p.name, ...about, image: all, sku: v?.sku || p.raw.sku || undefined, url: abs(`/products/${p.id}`), offers: v && offer(v) };
  const by = [["size", "size"], ["colour", "color"]].filter(([k]) => new Set(p.variants.map(x => x[k])).size > 1).map(x => "https://schema.org/" + x[1]);
  return { "@context": "https://schema.org", "@type": "ProductGroup", name: p.name, ...about, image: all, url: abs(`/products/${p.id}`), productGroupID: p.id, variesBy: by,
    hasVariant: p.variants.map(x => ({ "@type": "Product", name: [p.name, x.size, x.colourName].filter(Boolean).join(" "), description: about.description, image: x.images.length ? pics(x.images) : undefined, sku: x.sku || undefined, size: x.size || undefined, color: x.colourName || undefined, offers: offer(x) })) };
}
const FULL_NAME = `${BRAND} Bakery & Food Packaging Solutions`;
function orgLd(site) {
  const b = site.business, same = Object.values(b.social || {}).filter(Boolean), pin = b.address?.match(/\b\d{6}\b/)?.[0], state = b.address?.match(/Haryana/)?.[0];
  return { "@context": "https://schema.org", "@type": "Organization", "@id": PUBLIC_URL + "/#organization", name: BRAND, alternateName: FULL_NAME, legalName: b.legalName || undefined, brand: { "@type": "Brand", name: BRAND }, url: PUBLIC_URL + "/", logo: abs(site.logoUrl || "/assets/logo.webp"), telephone: b.phone || undefined, email: b.email || undefined,
    address: b.address ? { "@type": "PostalAddress", streetAddress: b.address, addressRegion: state, postalCode: pin, addressCountry: "IN" } : undefined, sameAs: same.length ? same : undefined };
}

/* a real photo with its description, in the same sizes the shop uses */
function img(url, alt, f, sizes = "160px", eager = false) {
  const m = f.photos[url], src = f.files[url] || (url.startsWith("/") || /^https?:/.test(url) ? url : `/assets/${url}.webp`), set = ext => [...m[3].map(w => `/img/${m[2]}-${w}.${ext} ${w}w`), `${src} ${m[0]}w`].join(", "), many = m?.[3].length;
  const tag = `<img src="${esc(src)}"${many ? ` srcset="${esc(set("webp"))}" sizes="${sizes}"` : ""}${m ? ` width="${m[0]}" height="${m[1]}"` : ""} alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
  return many && m[4] ? `<picture><source type="image/avif" srcset="${esc(set("avif"))}" sizes="${sizes}">${tag}</picture>` : tag;
}
const links = l => `<ul>${l.map(([u, t]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join("")}</ul>`;
/* products with their photo */
const prodCards = (l, f) => `<ul class="ssr-c">${l.map(p => { const i = p.raw.images[0]; return `<li>${i ? `<a href="/products/${esc(p.id)}">${img(i.url, p.alt[i.url] || p.name, f)}</a>` : ""}<div><a href="/products/${esc(p.id)}">${esc(p.name)}</a><br>${esc(p.short)}</div></li>`; }).join("")}</ul>`;
const faqHtml = (l, title = "Questions and answers") => (l.length ? `<h2>${title}</h2>${l.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}` : "");
const contact = s => { const b = s.business, phone = b.phone || "+91 98118 64847", mail = b.email || "info@papyron.co.in"; return { tel: `<a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a>`, mail: `<a href="mailto:${esc(mail)}">${esc(mail)}</a>`, ga: !!s.ga, address: esc(b.address), days: s.shipping.days }; };
/* the text of a policy page, for the shop */
export async function contentHtml(kind, id) {
  const f = await facts();
  return kind === "legal" && Object.hasOwn(LEGAL, id) ? legalHtml(id, contact(f.site)) : null;
}
const nav = f => `<nav aria-label="Pages">${links([["/", `${BRAND} Home`], ["/products", "All products"], ...f.cats.map(c => [`/categories/${c.slug}`, c.name]), ["/about", "About Us"], ["/contact", "Contact Us"], ...Object.entries(LEGAL).map(([k, t]) => [`/legal/${k}`, t])])}</nav>`;
function productHtml(p, f, q) {
  const pick = pickVariant(p.variants, q), e0 = p.entry, e = pick?.total != null ? { size: pick.size || "One size", n: pick.n, total: pick.total } : e0, first = pick?.images[0] || p.raw.images[0]?.url, c = f.cats.find(x => x.id === p.raw.categoryId), same = f.prods.filter(x => x.cat === p.cat && x.id !== p.id), row = (t, v) => (v ? `<li><b>${t}:</b> ${esc(v)}</li>` : "");
  return `<p><a href="/">Home</a> › <a href="/categories/${esc(c.slug)}">${esc(p.cat)}</a></p><h1>${esc(p.name)}</h1>${first ? img(first, p.alt[first] || p.name, f, "(min-width:1024px) 520px, 78vw", true) : ""}<p>${esc(p.desc || p.short)}</p>`
    + (e && !p.sample ? `<p>${rs(e.total)} for ${e.n} pieces${e.size === "One size" ? "" : `, size ${esc(e.size)}`}${p.gstIncl ? ", GST included" : p.gstIncl === false ? " + GST" : ""}${pick?.colourName ? `, ${esc(pick.colourName.toLowerCase())}` : ""}. Enter your pincode in the shop for the price delivered to your area.</p>` : "")
    + `<ul>${row("Sizes", p.sizes.filter(s => s[0] !== "One size").map(s => s.filter(Boolean).join(" – ")).join(", "))}${row("Colours", p.mixed ? "supplied in mixed colours" : p.colours.map(k => f.names[k] || k).join(", "))}</ul>${p.facts.length ? `<h2>Details</h2><table><tbody>${p.facts.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}`
    + `<h2>Photos</h2><ul class="ssr-p">${p.raw.images.filter(i => i.url !== first).map(i => `<li>${img(i.url, p.alt[i.url] || p.name, f)}</li>`).join("")}</ul>` + (p.features?.length ? `<ul>${p.features.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "") + (p.logo ? `<p><a href="/design/${esc(p.id)}">Design your logo on the ${esc(p.name)}</a></p>` : "") + (same.length ? `<h2>More ${esc(p.cat)}</h2>${prodCards(same, f)}` : "");
}

/* The first screen of the home and category pages in the shop's own design, sent with the page: the biggest thing on the screen
   (the hero picture, a category's introduction) does not wait for the shop's scripts. Same markup and words as Chrome.jsx,
   HeroShowcase.jsx and Simple.jsx (test/first-screen.test.js compares them); the shop takes over from it in one step. */
const svg = (s, w, d) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const topBar = f => `<header class="hdr"><button class="icon-btn menu-btn" type="button" aria-label="Open menu">${svg(22, 1.8, '<path d="M4 8h16M4 16h16"/>')}</button><a class="brand" href="/" aria-label="PAPYRON home"><img src="${esc(f.site.logoUrl || "/assets/logo-nav.svg?v=2")}" alt="PAPYRON — Bakery &amp; Food Packaging Solutions" width="2760" height="615"${f.site.logoUrl ? ' style="aspect-ratio:2760/615;object-fit:contain;object-position:left center"' : ""}></a><div class="hdr-r"></div></header>`;
export const HERO = `<section class="hz" aria-labelledby="hzH"><div class="wrap hz-in"><div class="hz-copy"><h1 id="hzH"><span class="hz-k">Bakery &amp; Food Packaging Solutions</span> <span class="hz-l1">Crafted for cakes,</span> <span class="it hz-l2">packed for perfection.</span></h1><p class="hz-lead">PAPYRON food-grade paper and board for bakeries and food businesses — cake &amp; pastry bases, drum boards and paper containers.</p><div class="hz-cta"><a class="btn btn-p" href="/#range">Explore Range</a><a class="btn btn-o" href="/#bulk">Bulk Orders</a></div></div>`
  + `<div class="hz-art" style="--ar-d:1600/900;--ar-m:846/1192"><picture><source media="(max-width: 1023px)" srcset="/assets/container-animation/mobile/hero.webp" width="846" height="1192"><img src="/assets/container-animation/desktop/hero.webp" alt="White paper container of vegetable soup and natural kraft container of fresh salad, floating with their transparent lids" width="1600" height="900" fetchpriority="high"></picture></div></div><a class="hz-cue" href="/#containers" aria-label="Scroll to the containers">${svg(22, 2.4, '<path d="m6 6 6 6 6-6"/><path d="m6 12 6 6 6-6"/>')}</a></section>`;
const homeTop = f => `${topBar(f)}<main class="views"><section class="on" id="v-home"><div class="cine cine-first"><div class="cine-scene">${HERO}</div></div></section></main>`;
const catTop = (k, f) => `${topBar(f)}<div class="backbar"><a class="back-btn" href="/">${svg(20, 1.9, '<path d="m15 6-6 6 6 6"/>')}Back</a></div><main class="views"><section class="on" id="v-products"><div class="page wrap" style="padding-bottom:0"><h1 class="pt">${esc(k.h1)}</h1><p class="gd-in">${esc(k.intro)}</p></div></section></main>`;

/* an address → what to show. go = moved permanently; status 404 = no such page */
export async function pageFor(url, query = {}) {
  const slash = url.length > 1 && /\/+$/.test(url), clean = "/" + url.replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");
  if (clean === "/index.html") return { go: "/" };
  if (Object.hasOwn(ALIAS, clean.toLowerCase())) return { go: ALIAS[clean.toLowerCase()] };
  if (slash || clean !== url) return { go: clean };
  const [a = "", b, c] = url.slice(1).split("/"), f = await facts(), none = { status: 404, title: `Page not found | ${BRAND}`, desc: "", private: true, body: "<h1>Page not found</h1><p>This page doesn’t exist or has moved.</p>" + nav(f) };
  const page = (body, x = {}) => ({ title: PAGES[url][0], desc: PAGES[url][1], body: body + nav(f), ...x });
  /* no product photos in this first version of the home page: they would hold up the hero picture (measured) */
  if (url === "/") return page(`${f.cats.map(k => `<h2><a href="/categories/${esc(k.slug)}">${esc(k.name)}</a></h2><p>${esc(k.intro)}</p>${links(f.prods.filter(p => p.cat === k.name).map(p => [`/products/${p.id}`, `${p.name} – ${p.short}`]))}`).join("")}${faqHtml(homeFaq(f.prods.map(p => p.raw)), "FAQ")}`, { title: homeSeo(f.seo)[0], desc: homeSeo(f.seo)[1], home: true, hero: true, top: homeTop(f), ld: [orgLd(f.site), { "@context": "https://schema.org", "@type": "WebSite", "@id": PUBLIC_URL + "/#website", name: BRAND, alternateName: [FULL_NAME, new URL(PUBLIC_URL).host], url: PUBLIC_URL + "/", publisher: { "@id": PUBLIC_URL + "/#organization" } }] });
  if (a === "products" && !b) return page(`<h1>All products</h1><p>${esc(PAGES[url][1])}</p>${prodCards(f.prods, f)}`, { ld: [crumbs([["Home", "/"], ["All products", url]])] });
  if (a === "product" && b && !c) return { go: `/products/${b}` };
  if (["products", "design"].includes(a) && b && !c) {
    const p = f.prods.find(x => x.id === b); if (!p) { const to = await movedTo(b, f); return to ? { go: `/${a}/${to}` } : none; }
    if (url === LOGO_PAGE && f.logo) { const all = f.prods.filter(x => x.logo), k = f.cats.find(x => x.id === p.raw.categoryId), first = p.raw.images[0]?.url;
      return { title: LOGO_SEO[0], desc: LOGO_SEO[1], image: f.files[first] || first, alt: p.alt[first], ld: [crumbs([["Home", "/"], [k.name, `/categories/${k.slug}`], ["Logo printing", url]])],
        body: `<p><a href="/">Home</a> › <a href="/categories/${esc(k.slug)}">${esc(k.name)}</a></p><h1>Print your logo or name on cake bases</h1><p>Choose the base, add your logo or text, and see exactly where it prints. Printing is one colour, in a fixed place.</p><h2>Base</h2>${prodCards(all, f)}<p>Printing colour: black on gold bases, metallic gold on black bases, black or metallic gold on white bases.</p><h2>Your design</h2><p>Upload a logo as PNG, JPG, WebP, SVG, PDF or CorelDRAW (CDR), or add custom text. We remove the background, trim the edges and turn the logo into one print colour.</p><h2>Quantity</h2><p>${LOGO_QTY.toLocaleString("en-IN")} pieces per design.</p>` + nav(f) }; }
    if (a === "design") return p.logo ? { title: `Design Your Logo on the ${p.name} | ${BRAND}`, desc: `Add your bakery’s logo or text to the ${p.name} and see it before you order.`, body: `<h1>Design your logo: ${esc(p.name)}</h1>` + nav(f), noindex: true } : none;
    const k = f.cats.find(x => x.id === p.raw.categoryId);
    return { title: p.seo.title, desc: p.seo.desc, body: productHtml(p, f, query) + nav(f), image: f.files[p.raw.images[0]?.url] || p.raw.images[0]?.url, alt: p.alt[p.raw.images[0]?.url], social: [p.raw.socialTitle, p.raw.socialDescription], type: "product", ld: [productLd(p, f), crumbs([["Home", "/"], [p.cat, `/categories/${k.slug}`], [p.name, url]])] };
  }
  if (a === "categories" && b && !c) {
    const k = f.cats.find(x => x.slug === b); if (!k) return f.cats.some(x => x.slug === b.toLowerCase()) ? { go: `/categories/${b.toLowerCase()}` } : none;
    const own = f.prods.filter(p => p.raw.categoryId === k.id);
    return { title: k.seo[0], desc: k.seo[1], top: catTop(k, f), body: `<p><a href="/">Home</a> › ${esc(k.name)}</p>${prodCards(own, f)}${k.rows.length ? `<h2>Which one to choose</h2><table><thead><tr><th>Product</th><th>Best for</th><th>Good to know</th>${k.rows[0].sizes ? "<th>Sizes</th>" : ""}</tr></thead><tbody>${k.rows.map(r => `<tr><td><a href="/products/${esc(r.id)}">${esc(r.name)}</a></td><td>${esc(r.best)}</td><td>${esc(r.know)}</td>${r.sizes ? `<td>${esc(r.sizes)}</td>` : ""}</tr>`).join("")}</tbody></table>` : ""}${f.logo && k.id === f.prods.find(p => p.id === "round-cake-base").raw.categoryId ? `<p><a href="${LOGO_PAGE}">Print your logo on a cake base</a></p>` : ""}${faqHtml(k.faq)}` + nav(f), image: f.files[own[0]?.raw.images[0]?.url] || own[0]?.raw.images[0]?.url, ld: [crumbs([["Home", "/"], [k.name, url]])] };
  }
  if (url === "/about") return page("<h1>Food-grade paper and board, made in Haryana.</h1><p>Papyron is a manufacturer of food-grade paper and board products for bakeries and food businesses. We work from the HSIDC Industrial Estate Food Park in Rai, Sonipat, Haryana.</p><p>Our range covers five families. Cake bases and pastry bases carry cakes and slices to the counter and into the box. Drum boards hold heavy and tiered cakes. Kraft containers and white paper containers are for packing and delivering food.</p>", { ld: [orgLd(f.site)] });
  if (url === "/contact") { const s = f.site.business; return page(`<h1>Contact &amp; quotes</h1><p>${esc(s.legalName)}<br>${esc(s.address)}</p><p>${s.phone ? `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ""))}">${esc(s.phone)}</a> ` : ""}${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ""}</p>`, { ld: [orgLd(f.site)] }); }
  /* the guides were taken off the site (owner, 1 Jan 2027); search engines and saved links still know their addresses */
  if (a === "guides" && !c && (!b || Object.hasOwn(OLD_GUIDES, b))) { const to = OLD_GUIDES[b]; if (b === "logo-printed-cake-bases" && f.logo) return { go: LOGO_PAGE }; return { go: f.cats.some(k => k.slug === to) ? `/categories/${to}` : "/products" }; }
  if (url === "/legal") return { go: "/legal/terms" };
  if (a === "legal" && Object.hasOwn(LEGAL, b) && !c) return page(`<h1>${esc(LEGAL[b])}</h1>${legalHtml(b, contact(f.site))}`);
  /* personal pages: the shop opens them; search engines are asked to leave them out */
  if ((["cart", "signup", "login", "checkout", "account", "admin"].includes(a))) return { title: BRAND, desc: "", private: true, body: "" };
  return none;
}
async function movedTo(slug, f) {
  const to = RENAMED[slug] || slug.toLowerCase();
  if (to !== slug && f.prods.some(p => p.id === to)) return to;
  const old = await db.oldAddress.findUnique({ where: { slug: slug.slice(0, 191) }, include: { product: { select: { slug: true } } } });
  return old && f.prods.some(p => p.id === old.product.slug) ? old.product.slug : null;
}

let shell = null, stamp = 0;
function html() { const f = path.join(DIST, "index.html"), t = statSync(f).mtimeMs; if (t !== stamp) { shell = readFileSync(f, "utf8").replace(/(src|href)="\.?\/?(static|assets)\//g, '$1="/$2/').replace(/<title>[\s\S]*?<\/title>\s*/, "").replace(/<meta name="description"[^>]*>\s*/, ""); stamp = t; } return shell; }
/* the readable content fades in only when the shop needs longer than a moment to open */
const STYLE = "<style>.ssr img{max-width:100%;height:auto}.ssr-c,.ssr-p{list-style:none;padding:0}.ssr-c li{display:flex;gap:14px;margin:12px 0}.ssr-c img{width:96px}.ssr-p{display:flex;flex-wrap:wrap;gap:10px}.ssr-p img{width:120px}.ssr td,.ssr th{padding:6px 10px;text-align:left;vertical-align:top}.ssr{max-width:1100px;margin:0 auto;padding:24px 18px;font:16px/1.6 'Plus Jakarta Sans',system-ui,sans-serif;color:#15241e;animation:ssr .4s 1.2s both}.ssr a{color:#184735}@keyframes ssr{from{opacity:0}}</style>";
function render(p, url, seo) {
  const noindex = p.private || p.noindex || hidden(), head = [`<title>${esc(p.title)}</title>`];
  if (p.desc) head.push(`<meta name="description" content="${esc(p.desc)}">`);
  if (noindex) head.push(`<meta name="robots" content="noindex${p.private ? "" : ", follow"}"${hidden() ? " data-keep" : ""}>`);
  if (p.home) for (const [n, v] of [["google-site-verification", seo?.google], ["msvalidate.01", seo?.bing]]) if (v) head.push(`<meta name="${n}" content="${esc(v)}">`);
  if (!p.private) {
    head.push(`<link rel="canonical" href="${esc(abs(url))}">`);
    for (const [k, v] of [["og:type", p.type || "website"], ["og:site_name", BRAND], ["og:title", p.social?.[0] || p.title], ["og:description", p.social?.[1] || p.desc], ["og:url", abs(url)], ["og:image", abs(p.image || "/assets/logo.webp")], ["og:image:alt", p.image ? p.alt || p.title : BRAND], ["og:locale", "en_IN"]]) head.push(`<meta property="${k}" content="${esc(v)}">`);
    head.push(`<meta name="twitter:card" content="${p.image ? "summary_large_image" : "summary"}">`);
    for (const x of p.ld || []) head.push(`<script type="application/ld+json" data-ld>${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`);
  }
  /* files asked for early (frontend/vite.config.js): none on personal pages, else the common ones and this page's own */
  const kind = { products: url === "/products" ? "Simple" : "Product", categories: "Simple", about: "Simple", contact: "Simple", legal: "Legal" }[url.split("/")[1]];
  let h = html().replace(/<link rel="(?:modulepreload|preload)"[^>]*data-shop[^>]*>\s*/g, t => { const only = /data-for="([^"]+)"/.exec(t)?.[1].split(" "); return p.private || (only && !only.includes(kind)) ? "" : t; });
  /* with a first screen in the shop's design, its style sheets come before the first picture of the page, not after the scripts */
  if (p.top) h = h.replace(/<link rel="preload" as="style"/g, '<link rel="stylesheet"');
  if (!p.hero) h = h.replace(/<link rel="preload" as="image"[^>]*>\s*/g, "");
  return h.replace("</head>", () => `${head.join("\n")}\n${p.body ? STYLE + "\n" : ""}</head>`).replace('<div id="root"></div>', () => `<div id="root">${p.top || ""}${p.body ? `<div class="ssr">${p.body}</div>` : ""}</div>`);
}
export async function servePage(req, res, next) {
  if (!["GET", "HEAD"].includes(req.method)) return next();
  let url; try { url = decodeURIComponent(req.path); } catch { url = "/404"; }
  if (/\.[a-z0-9]{1,8}$/i.test(url) && url !== "/index.html") return res.status(404).type("txt").set("Cache-Control", "no-store").send("Not found");
  const p = await pageFor(url, req.query);
  if (p.go) return res.set("Cache-Control", "no-cache").redirect(301, encodeURI(p.go) + (req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""));
  if (p.private || p.noindex) res.set("X-Robots-Tag", p.private ? "noindex" : "noindex, follow");
  res.status(p.status || 200).type("html").set("Cache-Control", "no-cache").send(render(p, url, p.home ? await get("seo") : null));
}
/* when the texts in content.js and seo.js last changed for the reader: set it again after a real change, as search engines go by it */
const TEXTS_CHANGED = new Date("2027-01-01T16:15:00+05:30");
export async function sitemap(_req, res) {
  const xml = await cached("sitemap", async () => {
    const f = await facts(), max = l => (l.length ? new Date(Math.max(TEXTS_CHANGED, ...l.map(p => p.raw.updatedAt))) : null), all = max(f.prods);
    const row = (u, at, img) => `<url><loc>${esc(abs(u))}</loc>${at ? `<lastmod>${new Date(at).toISOString()}</lastmod>` : ""}${(img || []).map(i => `<image:image><image:loc>${esc(abs(f.files[i] || i))}</image:loc></image:image>`).join("")}</url>`;
    const urls = [row("/", all), row("/products", all), ...f.cats.map(c => row(`/categories/${c.slug}`, max(f.prods.filter(p => p.raw.categoryId === c.id)))), ...f.prods.map(p => row(`/products/${p.id}`, max([p]), [...new Set(p.raw.images.map(i => i.url))])), ...(f.logo ? [row(LOGO_PAGE, TEXTS_CHANGED)] : []), ...Object.keys(PAGES).filter(u => u !== "/" && u !== "/products").map(u => row(u))];
    return { at: new Date(), count: urls.length, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n` };
  });
  if (res) res.type("application/xml").set("Cache-Control", "no-cache").send(xml.xml);
  return xml;
}
/* a test copy is kept out by "noindex", which a search engine can only read when it may open the page */
export const robots = (_req, res) => res.type("txt").set("Cache-Control", "public, max-age=3600").send(`User-agent: *\nDisallow:\n${hidden() ? "" : `\nSitemap: ${PUBLIC_URL}/sitemap.xml\n`}`);
