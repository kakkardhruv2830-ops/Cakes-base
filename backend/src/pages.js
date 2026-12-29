// What the server sends for each web address: the shop's page with the right title, description, structured data and a
// readable version of the content. The shop then opens in its place, showing the same things. Also sitemap.xml and robots.txt.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cached } from "./cache.js";
import { publicProduct, shownProducts } from "./catalog.js";
import { db, isProd, PUBLIC_URL } from "./core.js";
import { BRAND, categorySeo, PAGES, RENAMED } from "./seo.js";
import { publicSite } from "./settings.js";

/* a copy for testing must not be found in search: NO_INDEX=1, and always outside production */
export const hidden = () => process.env.NO_INDEX === "1" || !isProd;
export const DIST = path.resolve(import.meta.dirname, "../../frontend/dist");
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = u => (/^https?:/.test(u) ? u : PUBLIC_URL + (u.startsWith("/") ? u : `/assets/${u}.webp`));
const rs = n => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const LEGAL = { terms: "Terms & Conditions", privacy: "Privacy Policy", refunds: "Refund & Cancellation Policy", shipping: "Shipping & Delivery Policy" };

/* everything the public pages need, from memory */
const facts = () => cached("pages", async () => {
  const [prods, cats, colours, site] = await Promise.all([shownProducts(), db.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }), db.colour.findMany({ orderBy: { key: "asc" } }), publicSite()]);
  const names = Object.fromEntries(colours.map(c => [c.key, c.name]));
  return { names, site, prods: prods.map(p => ({ raw: p, ...publicProduct(p, names) })), cats: cats.filter(c => prods.some(p => p.categoryId === c.id)).map(c => ({ ...c, seo: categorySeo(c, prods, names) })) };
});

const crumbs = list => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: list.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(url) })) });
/* the price for the smallest order, as on the product page. Sample prices are not offered to search engines. */
function offer(p) {
  const e = p.entry; if (!e || p.sample) return undefined;
  const add = p.gstIncl === false ? (p.raw.gstRatePct == null ? null : 1 + p.raw.gstRatePct / 100) : 1; if (add == null) return undefined;
  const v = p.raw.variants.find(x => x.sizeLabel === e.size && x.active);
  return { "@type": "Offer", url: abs(`/products/${p.id}`), price: (e.total * add).toFixed(2), priceCurrency: "INR", itemCondition: "https://schema.org/NewCondition",
    availability: `https://schema.org/${p.available && (!v?.trackStock || v.stock - v.reserved >= e.n) ? "InStock" : "OutOfStock"}`,
    eligibleQuantity: { "@type": "QuantitativeValue", value: e.n, unitCode: "C62" },
    priceSpecification: { "@type": "UnitPriceSpecification", price: (e.u * add).toFixed(2), priceCurrency: "INR", valueAddedTaxIncluded: p.gstIncl === null ? undefined : true, referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "C62" } },
    seller: { "@type": "Organization", name: "Shree Balaji Agro Industries" } };
}
const productLd = p => { const e = p.entry, v = e && p.raw.variants.find(x => x.sizeLabel === e.size && x.active);
  return { "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.desc || p.short || undefined, image: [...new Set(p.raw.images.map(i => abs(i.url)))], sku: v?.sku || p.raw.sku || undefined, brand: { "@type": "Brand", name: BRAND },
    category: p.cat, material: p.material, url: abs(`/products/${p.id}`), offers: offer(p) }; };
function orgLd(site) {
  const b = site.business, same = Object.values(b.social || {}).filter(Boolean);
  return { "@context": "https://schema.org", "@type": "Organization", name: b.legalName || BRAND, alternateName: BRAND, url: PUBLIC_URL + "/", logo: abs(site.logoUrl || "/assets/logo.webp"), telephone: b.phone || undefined, email: b.email || undefined, address: b.address || undefined, sameAs: same.length ? same : undefined };
}

const links = l => `<ul>${l.map(([u, t]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join("")}</ul>`;
const prodLinks = l => links(l.map(p => [`/products/${p.id}`, p.name + (p.short ? ` – ${p.short}` : "")]));
const nav = f => `<nav aria-label="Pages">${links([["/", "Home"], ["/products", "All products"], ...f.cats.map(c => [`/categories/${c.slug}`, c.name]), ["/about", "About Us"], ["/contact", "Contact Us"]])}</nav>`;
function productHtml(p, f) {
  const e = p.entry, c = f.cats.find(x => x.id === p.raw.categoryId), same = f.prods.filter(x => x.cat === p.cat && x.id !== p.id), row = (t, v) => (v ? `<li><b>${t}:</b> ${esc(v)}</li>` : "");
  return `<p><a href="/">Home</a> › <a href="/categories/${esc(c.slug)}">${esc(p.cat)}</a></p><h1>${esc(p.name)}</h1><p>${esc(p.desc || p.short)}</p>`
    + (e && !p.sample ? `<p>${rs(e.total)} for ${e.n} pieces${e.size === "One size" ? "" : `, size ${esc(e.size)}`}${p.gstIncl ? ", GST included" : p.gstIncl === false ? " + GST" : ""}</p>` : "")
    + `<ul>${row("Sizes", p.sizes.filter(s => s[0] !== "One size").map(s => s.filter(Boolean).join(" – ")).join(", "))}${row("Colours", p.mixed ? "supplied in mixed colours" : p.colours.map(k => f.names[k] || k).join(", "))}${row("Material", p.material)}${row("Use", p.usage)}${(p.specs || []).map(([k, v]) => row(esc(k), v)).join("")}</ul>`
    + (p.features?.length ? `<ul>${p.features.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "") + (p.logo ? `<p><a href="/design/${esc(p.id)}">Design your logo on the ${esc(p.name)}</a></p>` : "") + (same.length ? `<h2>More ${esc(p.cat)}</h2>${prodLinks(same)}` : "");
}

/* an address → what to show. go = moved permanently; status 404 = no such page */
export async function pageFor(url) {
  const slash = url.length > 1 && /\/+$/.test(url), clean = "/" + url.replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");
  if (clean === "/index.html") return { go: "/" };
  if (slash || clean !== url) return { go: clean };
  const [a = "", b, c] = url.slice(1).split("/"), f = await facts(), none = { status: 404, title: `Page not found | ${BRAND}`, desc: "", private: true, body: "<h1>Page not found</h1><p>This page doesn’t exist or has moved.</p>" + nav(f) };
  const page = (body, x = {}) => ({ title: PAGES[url][0], desc: PAGES[url][1], body: body + nav(f), ...x });
  if (url === "/") return page(`<h1>Cake bases, drum boards &amp; paper containers</h1><p>${esc(PAGES["/"][1])}</p>${f.cats.map(k => `<h2><a href="/categories/${esc(k.slug)}">${esc(k.name)}</a></h2>${prodLinks(f.prods.filter(p => p.cat === k.name))}`).join("")}`, { hero: true, ld: [orgLd(f.site), { "@context": "https://schema.org", "@type": "WebSite", name: BRAND, url: PUBLIC_URL + "/" }] });
  if (a === "products" && !b) return page(`<h1>All products</h1><p>${esc(PAGES[url][1])}</p>${prodLinks(f.prods)}`, { ld: [crumbs([["Home", "/"], ["All products", url]])] });
  if (a === "product" && b && !c) return { go: `/products/${b}` };
  if (["products", "design"].includes(a) && b && !c) {
    const p = f.prods.find(x => x.id === b); if (!p) { const to = await movedTo(b, f); return to ? { go: `/${a}/${to}` } : none; }
    if (a === "design") return p.logo ? { title: `Design Your Logo on the ${p.name} | ${BRAND}`, desc: `Add your bakery’s logo or text to the ${p.name} and see it before you order.`, body: `<h1>Design your logo: ${esc(p.name)}</h1>` + nav(f), noindex: true } : none;
    const k = f.cats.find(x => x.id === p.raw.categoryId);
    return { title: p.seo.title, desc: p.seo.desc, body: productHtml(p, f) + nav(f), image: p.raw.images[0]?.url, type: "product", ld: [productLd(p), crumbs([["Home", "/"], [p.cat, `/categories/${k.slug}`], [p.name, url]])] };
  }
  if (a === "categories" && b && !c) {
    const k = f.cats.find(x => x.slug === b); if (!k) return f.cats.some(x => x.slug === b.toLowerCase()) ? { go: `/categories/${b.toLowerCase()}` } : none;
    const own = f.prods.filter(p => p.raw.categoryId === k.id);
    return { title: k.seo[0], desc: k.seo[1], body: `<h1>${esc(k.name)}</h1><p>${esc(k.seo[1])}</p>${prodLinks(own)}` + nav(f), image: own[0]?.raw.images[0]?.url, ld: [crumbs([["Home", "/"], [k.name, url]])] };
  }
  if (url === "/about") return page("<h1>Food-grade paper and board, made in Haryana.</h1><p>Papyron makes food-grade paper and board products for bakeries and food businesses. We work from the HSIDC Industrial Estate Food Park in Rai, Sonipat, Haryana.</p><p>Our range covers five families. Cake bases and pastry bases carry cakes and slices to the counter and into the box. Drum boards hold heavy and tiered cakes. Kraft containers and white paper containers are for packing and delivering food.</p>", { ld: [orgLd(f.site)] });
  if (url === "/contact") { const s = f.site.business; return page(`<h1>Contact &amp; quotes</h1><p>${esc(s.legalName)}<br>${esc(s.address)}</p><p>${s.phone ? `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ""))}">${esc(s.phone)}</a> ` : ""}${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ""}</p>`, { ld: [orgLd(f.site)] }); }
  if (url === "/legal") return { go: "/legal/terms" };
  if (a === "legal" && Object.hasOwn(LEGAL, b) && !c) return page(`<h1>${esc(LEGAL[b])}</h1><p>${esc(PAGES[url][1])}</p>`);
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
const STYLE = "<style>.ssr{max-width:1100px;margin:0 auto;padding:24px 18px;font:16px/1.6 'Plus Jakarta Sans',system-ui,sans-serif;color:#15241e;animation:ssr .4s 1.2s both}.ssr a{color:#184735}@keyframes ssr{from{opacity:0}}</style>";
function render(p, url) {
  const noindex = p.private || p.noindex || hidden(), head = [`<title>${esc(p.title)}</title>`];
  if (p.desc) head.push(`<meta name="description" content="${esc(p.desc)}">`);
  if (noindex) head.push(`<meta name="robots" content="noindex${p.private ? "" : ", follow"}"${hidden() ? " data-keep" : ""}>`);
  if (!p.private) {
    head.push(`<link rel="canonical" href="${esc(abs(url))}">`);
    for (const [k, v] of [["og:type", p.type || "website"], ["og:site_name", BRAND], ["og:title", p.title], ["og:description", p.desc], ["og:url", abs(url)], ["og:image", abs(p.image || "/assets/logo.webp")], ["og:locale", "en_IN"]]) head.push(`<meta property="${k}" content="${esc(v)}">`);
    head.push(`<meta name="twitter:card" content="${p.image ? "summary_large_image" : "summary"}">`);
    for (const x of p.ld || []) head.push(`<script type="application/ld+json" data-ld>${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`);
  }
  let h = html(); if (!p.hero) h = h.replace(/<link rel="preload" as="image"[^>]*>\s*/g, "");
  return h.replace("</head>", () => `${head.join("\n")}\n${p.body ? STYLE + "\n" : ""}</head>`).replace('<div id="root"></div>', () => `<div id="root">${p.body ? `<div class="ssr">${p.body}</div>` : ""}</div>`);
}
export async function servePage(req, res, next) {
  if (!["GET", "HEAD"].includes(req.method)) return next();
  let url; try { url = decodeURIComponent(req.path); } catch { url = "/404"; }
  if (/\.[a-z0-9]{1,8}$/i.test(url) && url !== "/index.html") return res.status(404).type("txt").set("Cache-Control", "no-store").send("Not found");
  const p = await pageFor(url);
  if (p.go) return res.set("Cache-Control", "no-cache").redirect(301, encodeURI(p.go) + (req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""));
  if (p.private || p.noindex) res.set("X-Robots-Tag", p.private ? "noindex" : "noindex, follow");
  res.status(p.status || 200).type("html").set("Cache-Control", "no-cache").send(render(p, url));
}
export async function sitemap(_req, res) {
  const xml = await cached("sitemap", async () => {
    const f = await facts(), max = l => (l.length ? new Date(Math.max(...l.map(p => p.raw.updatedAt))) : null), all = max(f.prods);
    const row = (u, at, img) => `<url><loc>${esc(abs(u))}</loc>${at ? `<lastmod>${new Date(at).toISOString()}</lastmod>` : ""}${(img || []).map(i => `<image:image><image:loc>${esc(abs(i))}</image:loc></image:image>`).join("")}</url>`;
    const urls = [row("/", all), row("/products", all), ...f.cats.map(c => row(`/categories/${c.slug}`, max(f.prods.filter(p => p.raw.categoryId === c.id)))), ...f.prods.map(p => row(`/products/${p.id}`, p.raw.updatedAt, [...new Set(p.raw.images.map(i => i.url))])), ...Object.keys(PAGES).filter(u => u !== "/" && u !== "/products").map(u => row(u))];
    return { at: new Date(), count: urls.length, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n` };
  });
  if (res) res.type("application/xml").set("Cache-Control", "no-cache").send(xml.xml);
  return xml;
}
/* a test copy is kept out by "noindex", which a search engine can only read when it may open the page */
export const robots = (_req, res) => res.type("txt").set("Cache-Control", "public, max-age=3600").send(`User-agent: *\nDisallow:\n${hidden() ? "" : `\nSitemap: ${PUBLIC_URL}/sitemap.xml\n`}`);
