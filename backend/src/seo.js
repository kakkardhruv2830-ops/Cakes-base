import { categoryDesc, categoryTitle, searchName, sizeSpan } from "./content.js";
import { LOGO_QTY } from "./packs.js";
// Search texts made from the real product data. An owner's own text always wins; nothing that is not in the product is ever added.
export const BRAND = "PAPYRON";
const list = a => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const dot = s => (s && !/[.!?]$/.test(s) ? s + "." : s);
/* whole sentences only, as many as fit */
const fit = (parts, max) => { let s = ""; for (const p of parts.map(clean).filter(Boolean)) { const n = s ? `${s} ${p}` : p; if (n.length <= max) s = n; } return s; };
const cut = (s, max) => (s.length <= max ? s : s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[,;:–-]$/, "") + "…");
const has = (text, word) => clean(text).toLowerCase().includes(clean(word).toLowerCase());

/* names of the colours: p.colours are keys, names = { key: "Gold" } */
const colourNames = (p, names) => (p.mixedColours ? [] : p.colours.map(c => names[c.colourKey] || c.colourKey));
/* 8" and One size → what is worth saying about the sizes */
const sizeText = p => clean(p.rangeText) || (p.sizes.length === 1 && p.sizes[0].label !== "One size" ? p.sizes[0].label : p.sizes.length > 1 ? `${p.sizes[0].label} to ${p.sizes.at(-1).label}` : "");

export function seoTitle(p, names = {}) {
  if (clean(p.seoTitle)) return clean(p.seoTitle);
  const cols = colourNames(p, names), end = ` | ${BRAND}`, room = 60 - end.length;
  const more = [cols.length > 1 && cols.length <= 4 ? cols.join(", ") : "", cols.length === 1 && !has(p.name, cols[0]) ? cols[0] : "", p.material && !has(p.name, p.material) ? clean(p.material) : "", !has(p.name, p.category?.name?.replace(/s$/, "")) ? p.category?.name : "", sizeSpan(p)].filter(Boolean);
  for (const name of [searchName(p), p.name]) { const x = name && more.find(m => name.length + 3 + m.length <= room); if (x) return `${name} – ${x}${end}`; }
  return cut(p.name, room) + end;
}
export function seoDescription(p, names = {}, minQty) {
  if (clean(p.seoDescription)) return clean(p.seoDescription);
  const cols = colourNames(p, names).map(c => c.toLowerCase()), size = sizeText(p);
  const about = /cm/.test(size) && !/inch|["″]/.test(size) ? sizeSpan(p, "about ").match(/ \(.*\)$/)?.[0] || "" : "";
  const facts = [size && `Sizes ${size}${about}`, p.mixedColours ? "supplied in mixed colours" : cols.length ? `in ${list(cols)}` : ""].filter(Boolean).join(size && !p.mixedColours ? " " : ", ");
  let first = dot(clean(p.short)) || cut(dot(clean(p.description)), 110);
  if (/^for /i.test(first)) first = `${p.name} f${first.slice(1)}`;                  /* "For tarts" → "Round Pastry Base for tarts" */
  return fit([first || dot(p.name), facts && dot(size || p.mixedColours ? facts[0].toUpperCase() + facts.slice(1) : `Available ${facts}`), p.logoPrint ? "Logo printing available." : "", minQty > 1 ? `Order from ${minQty} pieces.` : "", has(first, p.name) ? "" : `${p.name} by ${BRAND}.`], 160) || cut(first, 160);
}
/* catalogue pictures that only have a number or the product's name: what they really show (looked at on 1 Jan 2027) */
const SHOWS = { "hw-kraft-closed": "Kraft paper bowl with its transparent lid on", "hw-ptri-gold-photo-1": "Gold triangle pastry base with a tab to lift it, seen at an angle", "hw-ptri-gold-photo-2": "Gold triangle pastry base with a tab to lift it",
  "hw-pround-gold-photo-1": "Gold round pastry base with a tab to lift it", "hw-pround-gold-photo-2": "Gold round pastry base with a tab to lift it, seen from above", "hw-prect-white-photo-1": "White rectangle pastry base with a tab to lift it, upright", "hw-prect-white-photo-2": "White rectangle pastry base with a tab to lift it" };
/* what a photo shows, for people who can't see it and for image search */
export function photoAlt(p, i, names = {}) { const t = altText(p, i, names); return (t === p.name || /, photo \d+$/.test(t)) && SHOWS[i.url] || t; }
function altText(p, i, names) {
  if (clean(i.alt) && clean(i.alt) !== clean(p.name)) return clean(i.alt);          // the bare name was filled in by the upload form before
  if (clean(i.caption)) return has(i.caption, p.name) ? clean(i.caption) : `${p.name}: ${clean(i.caption)}`;
  const c = i.colourKey ? names[i.colourKey] || i.colourKey : "", what = [p.name, i.sizeLabel && i.sizeLabel !== "One size" ? i.sizeLabel : ""].filter(Boolean).join(" ");
  return c && !has(p.name, c) ? `${what} in ${c.toLowerCase()}` : what;
}

/* the address of a catalogue picture, with what it shows as its file name (an uploaded one has such a name already); the server finds the picture by the part before (photos.js) */
export function photoPath(url, alt) {
  const ok = /^[\w-]+$/.test(url), words = clean(alt).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return ok && words ? `/photo/${url}/${words}.webp` : undefined;
}
export const photoPaths = (prods, names) => Object.fromEntries(prods.toReversed().flatMap(p => p.images.map(i => [i.url, photoPath(i.url, photoAlt(p, i, names))])).filter(x => x[1]));

/* what is missing for a good search result (only real gaps), and phrases from the product's own data */
export function seoTips(p, names = {}, all = []) {
  const problems = [], title = seoTitle(p, names), desc = seoDescription(p, names), others = all.filter(x => x.id !== p.id);
  if (!clean(p.name)) return { problems: ["Give the product a name."], phrases: [] };
  if (!clean(p.short)) problems.push("Add a short description: it starts the text in search results.");
  if (clean(p.description).length < 80) problems.push("The full description is missing or very short. Say what it is made of and what it is used for.");
  if (!p.images?.length) problems.push("Add at least one photo.");
  if (!clean(p.material)) problems.push("Add the material.");
  if (title.length > 65) problems.push("The search title is long and may be cut off. Up to 60 characters is best.");
  const t = others.find(x => seoTitle(x, names) === title), d = others.find(x => seoDescription(x, names) === desc);
  if (t) problems.push(`“${t.name}” has the same search title. Each product needs its own.`);
  if (d && d !== t) problems.push(`“${d.name}” has the same search description. Each product needs its own.`);
  const n = clean(p.name).toLowerCase(), size = p.sizes?.map(s => s.label.match(/^(\d+(?:\.\d+)?)\s*["″]$/)?.[1]).filter(Boolean) || [];
  const said = [title, desc, p.short, p.description].join(" ").toLowerCase();
  const phrases = [...new Set([...colourNames({ ...p, colours: p.colours || [] }, names).slice(0, 3).filter(c => !has(n, c)).map(c => `${c.toLowerCase()} ${n}`), ...size.slice(0, 3).map(s => `${s} inch ${n}`), p.material && !has(n, p.material) ? `${clean(p.material).toLowerCase()} ${n}` : ""].filter(Boolean))];
  return { problems, phrases: phrases.map(text => ({ text, used: text.split(" ").every(w => said.includes(w)) })) };
}

/* the pages that are always there: title and description */
export const PAGES = {
  "/": ["PAPYRON | Bakery & Food Packaging Solutions India", "PAPYRON cake bases, drum boards, pastry bases and paper containers for bakeries and food businesses. Bulk packs, logo printing on cake bases, delivery across India."],
  "/products": ["All Products — Cake Bases, Drum Boards & Containers | PAPYRON", "See every PAPYRON product: cake bases, pastry bases, cake drum boards and paper containers, with sizes, colours and prices."],
  "/about": ["Cake Base & Paper Container Manufacturer, Sonipat | PAPYRON", "Papyron makes cake bases, pastry bases, drum boards and paper containers for bakeries and food businesses at the HSIDC Food Park in Rai, Sonipat, Haryana."],
  "/contact": ["Contact & Bulk Orders – Cake Bases, Containers | PAPYRON", "Call or email Shree Balaji Agro Industries for bulk orders of cake bases, drum boards and paper containers. Factory in Rai, Sonipat, Haryana."],
  "/legal/terms": ["Terms & Conditions | PAPYRON", "The terms for ordering from PAPYRON, a brand of Shree Balaji Agro Industries."],
  "/legal/privacy": ["Privacy Policy | PAPYRON", "What personal information PAPYRON collects when you order, how it is used and how to contact us about it."],
  "/legal/refunds": ["Refund & Cancellation Policy | PAPYRON", "How to cancel a PAPYRON order, report a damaged delivery and how refunds are paid."],
  "/legal/shipping": ["Shipping & Delivery Policy | PAPYRON", "How PAPYRON orders are packed, sent and delivered."],
};
/* the logo designer: one page for search, as the other shapes are the same tool. There only while the round base can be printed. */
export const LOGO_PAGE = "/design/round-cake-base", LOGO_SEO = [`Cake Base Logo Printing – Customized Cake Boards | ${BRAND}`, `Print your bakery’s logo or name on round, square or thumb cake bases in gold, white or black. Upload it, see the preview, order ${LOGO_QTY.toLocaleString("en-IN")} pieces online.`];
export const logoPage = prods => prods.some(p => p.slug === "round-cake-base" && p.logoPrint);
export const categorySeo = (c, prods, names = {}) => {
  const own = prods.filter(p => p.categoryId === c.id), cols = [...new Set(own.flatMap(p => colourNames(p, names)))].map(x => x.toLowerCase());
  return [categoryTitle(c) || (`${c.name} for Bakeries & Food Businesses | ${BRAND}`.length <= 65 ? `${c.name} for Bakeries & Food Businesses | ${BRAND}` : `${c.name} | ${BRAND}`),
    categoryDesc(c, prods, names) || cut(fit([`${c.name} from ${BRAND}: ${list(own.map(p => p.name))}.`, cols.length ? `Available in ${list(cols)}.` : "", "Made in Sonipat, Haryana."], 170) || `${c.name} from ${BRAND}, made in Sonipat, Haryana.`, 170)];
};
/* an old name of a page → its name now */
export const RENAMED = { "cake-base-with-handle": "cake-base-with-thumb" };
/* the home page: the owner's own words from Admin → Settings → Search & Google, else the texts above */
export const homeSeo = s => [clean(s?.homeTitle) || PAGES["/"][0], clean(s?.homeDescription) || PAGES["/"][1]];
