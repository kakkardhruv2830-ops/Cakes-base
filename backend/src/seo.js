import { categoryTitle, GUIDES } from "./content.js";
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
  const more = [cols.length > 1 && cols.length <= 4 ? cols.join(", ") : "", cols.length === 1 && !has(p.name, cols[0]) ? cols[0] : "", p.material && !has(p.name, p.material) ? clean(p.material) : "", !has(p.name, p.category?.name?.replace(/s$/, "")) ? p.category?.name : ""].filter(Boolean);
  const x = more.find(m => p.name.length + 3 + m.length <= room);
  return (x ? `${p.name} – ${x}` : cut(p.name, room)) + end;
}
export function seoDescription(p, names = {}, minQty) {
  if (clean(p.seoDescription)) return clean(p.seoDescription);
  const cols = colourNames(p, names).map(c => c.toLowerCase()), size = sizeText(p);
  const facts = [size && `Sizes ${size}`, p.mixedColours ? "supplied in mixed colours" : cols.length ? `in ${list(cols)}` : ""].filter(Boolean).join(size && !p.mixedColours ? " " : ", ");
  let first = dot(clean(p.short)) || cut(dot(clean(p.description)), 110);
  if (/^for /i.test(first)) first = `${p.name} f${first.slice(1)}`;                  /* "For tarts" → "Round Pastry Base for tarts" */
  return fit([first || dot(p.name), facts && dot(size || p.mixedColours ? facts[0].toUpperCase() + facts.slice(1) : `Available ${facts}`), p.logoPrint ? "Logo printing available." : "", minQty > 1 ? `Order from ${minQty} pieces.` : "", has(first, p.name) ? "" : `${p.name} by ${BRAND}.`], 160) || cut(first, 160);
}
/* what a photo shows, for people who can't see it and for image search */
export function photoAlt(p, i, names = {}) {
  if (clean(i.alt) && clean(i.alt) !== clean(p.name)) return clean(i.alt);          // the bare name was filled in by the upload form before
  if (clean(i.caption)) return has(i.caption, p.name) ? clean(i.caption) : `${p.name}: ${clean(i.caption)}`;
  const c = i.colourKey ? names[i.colourKey] || i.colourKey : "", what = [p.name, i.sizeLabel && i.sizeLabel !== "One size" ? i.sizeLabel : ""].filter(Boolean).join(" ");
  return c && !has(p.name, c) ? `${what} in ${c.toLowerCase()}` : what;
}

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
  "/about": ["About Us — Food-Grade Paper and Board | PAPYRON", "Papyron makes food-grade paper and board products for bakeries and food businesses at the HSIDC Food Park in Rai, Sonipat, Haryana."],
  "/contact": ["Contact & Bulk Quotes | PAPYRON", "Call or email Shree Balaji Agro Industries for bulk orders of cake bases, drum boards and paper containers. Factory in Rai, Sonipat, Haryana."],
  "/guides": ["Bakery Packaging Guides | PAPYRON", "Short, practical guides to cake board sizes, drum boards, pastry bases, logo printing and paper food containers."],
  ...Object.fromEntries(Object.entries(GUIDES).map(([s, g]) => [`/guides/${s}`, [`${g.title} | PAPYRON`, g.desc]])),
  "/legal/terms": ["Terms & Conditions | PAPYRON", "The terms for ordering from PAPYRON, a brand of Shree Balaji Agro Industries."],
  "/legal/privacy": ["Privacy Policy | PAPYRON", "What personal information PAPYRON collects when you order, how it is used and how to contact us about it."],
  "/legal/refunds": ["Refund & Cancellation Policy | PAPYRON", "How to cancel a PAPYRON order, report a damaged delivery and how refunds are paid."],
  "/legal/shipping": ["Shipping & Delivery Policy | PAPYRON", "How PAPYRON orders are packed, sent and delivered."],
};
export const categorySeo = (c, prods, names = {}) => {
  const own = prods.filter(p => p.categoryId === c.id), cols = [...new Set(own.flatMap(p => colourNames(p, names)))].map(x => x.toLowerCase());
  return [categoryTitle(c) || (`${c.name} for Bakeries & Food Businesses | ${BRAND}`.length <= 65 ? `${c.name} for Bakeries & Food Businesses | ${BRAND}` : `${c.name} | ${BRAND}`),
    cut(fit([`${c.name} from ${BRAND}: ${list(own.map(p => p.name))}.`, cols.length ? `Available in ${list(cols)}.` : "", "Made in Sonipat, Haryana."], 170) || `${c.name} from ${BRAND}, made in Sonipat, Haryana.`, 170)];
};
/* an old name of a page → its name now */
export const RENAMED = { "cake-base-with-handle": "cake-base-with-thumb" };
/* the home page: the owner's own words from Admin → Settings → Search & Google, else the texts above */
export const homeSeo = s => [clean(s?.homeTitle) || PAGES["/"][0], clean(s?.homeDescription) || PAGES["/"][1]];
