// Texts of the category and product pages, for the shop and for search engines alike. Sizes, colours and pack sizes always come
// from the products in the database, so they stay true when a product changes. Never write here what the owner has not confirmed.
import { LOGO_QTY, ONE_SIZE, stepsFor } from "./packs.js";
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const list = (a, and = "and") => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${and} ${a.at(-1)}`);
const num = n => n.toLocaleString("en-IN");
const sizesOf = p => p.sizes.filter(s => s.label !== ONE_SIZE), coloursOf = (p, names) => p.colours.map(c => (names[c.colourKey] || c.colourKey).toLowerCase());
const packsOf = p => [...new Set(p.sizes.flatMap(s => stepsFor(p, s.label) || []))].sort((a, b) => a - b), smallest = p => packsOf(p)[0] ?? p.minQty;
/* 30 cm → 12: cake boards are searched for in inches; "about", as the board itself is made in centimetres */
const inch = label => { const c = /^(\d+(?:\.\d+)?)\s*cm$/i.exec(label); return c ? Math.round(c[1] / 2.54) : 0; }, withInch = label => (inch(label) ? `${label} (about ${inch(label)} inch)` : label);
/* '250 to 750 ml', '6" to 16"', '20 to 40 cm (8 to 16 inch)'; "" when the sizes are not one row of numbers */
export function sizeSpan(p, about = "") {
  const m = sizesOf(p).map(s => /^(\d+(?:\.\d+)?)\s*(ml|cm|mm|"|″)$/i.exec(s.label)); if (m.length < 2 || m.some(x => !x || x[2] !== m[0][2])) return "";
  const n = m.map(x => +x[1]), [lo, hi] = [Math.min(...n), Math.max(...n)], u = m[0][2];
  return /["″]/.test(u) ? `${lo}" to ${hi}"` : `${lo} to ${hi} ${u}${u === "cm" ? ` (${about}${inch(lo + " cm")} to ${inch(hi + " cm")} inch)` : ""}`;
}
/* true when a bigger pack of the same size really costs less per piece */
const cheaperInBulk = p => p.priceMode === "TIERED" && sizesOf(p).some(s => { const t = (p.tiers || []).filter(x => x.sizeLabel === s.label).sort((a, b) => a.qty - b.qty); return t.length > 1 && t.at(-1).unitPricePaise < t[0].unitPricePaise; });
const packSpan = own => { const n = own.flatMap(packsOf); return n.length ? [Math.min(...n), Math.max(...n)] : null; };
/* "6 inch cake: 8 inch base; …": the smallest base on sale that leaves about an inch all round; "" when there is none */
const chart = p => { const have = sizesOf(p).map(s => Number(/^(\d+(?:\.\d+)?)\s*["″]$/.exec(s.label)?.[1])).filter(Boolean).sort((a, b) => a - b); return [6, 7, 8, 9, 10, 12, 14].map(n => [n, have.find(b => b >= n + 2)]).filter(r => r[1]).map(([n, b]) => `${n} inch cake: ${b} inch base`).join("\n"); };
const sizeQ = p => { const t = p && chart(p); return t && ["Which size do I need for my cake?", `Measure the finished cake with its icing and leave about an inch of board all round. Check that the base fits your box.\n${t}`]; };
const thick = p => sizesOf(p).filter(s => /\d\s*mm/.test(s.sub));

const TIERS = ["What do I need for a tiered cake?", "A drum board under the whole cake, and a thin cake base under each upper tier so it can be lifted. Upper tiers also need dowels or other supports, because a board alone does not hold them up."];
const PACK = ["How do I pack soups, curries and salads?", "Fill liquid dishes lower than dry ones, press the lid down all the way round and keep the container upright. For salads, put heavy items at the bottom and leaves on top, and pack the dressing separately."];

const logoQ = own => own.some(p => p.logoPrint) && ["Can you print our bakery’s logo?", `Yes, on the ${list(own.filter(p => p.logoPrint).map(p => p.name))}. Printing is in one colour: black on gold bases, black or metallic gold on white, and metallic gold on black. Printed bases are made in ${num(LOGO_QTY)} pieces per design. You can upload PNG, JPG, WebP, SVG, PDF or CDR files and see your logo on the base before you order.`];
const bulkQ = own => { const [min, top] = packSpan(own) || [], more = own.some(cheaperInBulk); return top > 1 && ["Can I order in bulk?", `Yes. ${min === top ? `Packs are ${num(top)} pieces` : `Packs run from ${num(min)} to ${num(top)} pieces`}${more ? ", and larger packs cost less per piece" : ""}. For more, send us a bulk enquiry from the contact page.`]; };
/* the home page: four questions customers have before they choose a product */
export const homeFaq = prods => [sizeQ(prods.find(p => chart(p))), logoQ(prods),
  prods.some(p => p.slug === "cake-drum-board") && prods.some(p => p.slug === "round-cake-base") && ["What is the difference between a cake base and a drum board?", "A cake base is a thin, firm board for everyday cakes. A drum board is thicker and is made for heavy, tall and tiered cakes."],
  bulkQ(prods)].filter(Boolean);

/* what each known category is called and explained as; a new category gets its page from its products alone */
const CATS = {
  "cake-bases": { h1: "Cake Bases & Cake Boards", title: "Cake Bases & Cake Boards – Wholesale Packs | PAPYRON",
    desc: ({ span, cols, packs, logo }) => `Round and square MDF cake boards, with or without a thumb: ${span}, ${cols}. Packs of ${packs}${logo ? ", logo printing" : ""}, delivery across India.`,
    intro: "A cake base, also called a cake board, is the flat board a cake stands on from the kitchen to the table. Ours are MDF board: firm enough to carry a full cake and light enough to box. Choose round, square, or round with a side thumb for lifting, with a golden, white or black top.",
    faq: ({ own }) => [["Is a cake base the same as a cake board?", "Yes. Bakers use both names for the board under a cake. A cake drum is different: it is a thicker board for heavy and tiered cakes."],
      sizeQ(own[0]),
      logoQ(own),
      own.some(p => thick(p).length) && ["How thick are the bases?", `The ${list([...new Set(own.flatMap(p => thick(p).map(s => s.label)))])} bases are ${thick(own.find(p => thick(p).length))[0].sub.match(/[\d.]+\s*mm/)[0]}. Please ask us about the other sizes.`]] },
  "pastry-bases": { h1: "Pastry Bases & Mini Cake Boards", title: "Pastry Bases & Mini Cake Boards – Wholesale | PAPYRON",
    desc: ({ cols, packs }) => `Pastry bases (pastry boards) in ${cols}: rectangle, square, round and triangle. Wholesale packs of ${packs}, delivered across India.`,
    intro: "Pastry bases are small boards for single portions, so slices, tarts and mini cakes can be lifted, displayed and packed without touching the food. Pick the shape that matches the dessert, with a golden, white or black top.",
    faq: () => [["Which colour suits my dessert?", "Choose a contrast. Pale mousse and cheesecake stand out on black, dark chocolate on white or gold."],
      ["Can pastry bases be printed with a logo?", "No. Logo printing is offered on cake bases only."]] },
  "drum-boards": { with: "round-cake-base", h1: "Cake Drum Boards", title: "Cake Drum Boards & Cake Drums – Wholesale | PAPYRON",
    desc: ({ span, packs }) => `Thick, foil-topped cake drum boards for heavy and tiered cakes: ${span}. Mixed colours, packs of ${packs}. Delivery across India.`,
    intro: "Cake drums are thick, sturdy boards for heavy, tall and tiered cakes. The foil top wraps over the edge, so the board looks finished from the side as well.",
    faq: ({ own, names }) => [TIERS,
      own.some(p => p.mixedColours) && ["Can I choose the colour?", `Drum boards are supplied as a mix of ${list(coloursOf(own.find(p => p.mixedColours), names))}. Colours are not chosen per order.`]] },
  "paper-containers": { h1: "Paper Food Containers with Lids", title: "Paper Containers with Lids – Kraft & White | PAPYRON",
    desc: ({ span, packs }) => `Kraft and white paper containers with transparent lids${span ? `, ${span}` : ""}, for soups, salads, rice bowls and curries. Packs of ${packs}, delivered across India.`,
    intro: "Disposable paper containers with transparent lids for takeaway and delivery. Kraft containers suit salads, rice bowls, noodles and curries. White containers suit dips, sides, dal, raita, curries, biryani and desserts.",
    faq: () => [["How do I choose the size?", "Measure one real portion and leave some room under the lid, so sauces do not touch it. Small sizes suit dips and sides, large ones a full bowl meal."], PACK,
      ["Can the containers be printed with a logo?", "No. Logo printing is offered on cake bases only."]] },
};
/* everything a category page shows besides its products */
export function categoryContent(c, prods, names = {}) {
  const own = prods.filter(p => p.categoryId === c.id), k = CATS[c.slug] || {};
  /* which one to choose; a category with one product is compared with the product most often confused with it */
  const pick = own.length > 1 ? own : [...own, ...prods.filter(p => p.slug === k.with)], rows = pick.length < 2 ? [] : pick.map(p => ({ id: p.slug, name: p.name, best: bestFor(p) || p.short, know: PRODUCTS[p.slug]?.know || "", sizes: sizesOf(p).map(s => withInch(s.label)).join(", ") || "One size" }));
  if (rows.every(r => r.sizes === rows[0].sizes)) for (const r of rows) r.sizes = "";   /* the same in every row: no column */
  return { h1: k.h1 || c.name, intro: k.intro || `${c.name} from PAPYRON: ${list(own.map(p => p.name))}.`, rows,
    faq: [...(k.faq?.({ own, names }) || []),
      bulkQ(own)].filter(Boolean) };
}
export const categoryTitle = c => CATS[c.slug]?.title;
/* the search description of a known category, with the sizes, colours and packs on sale; "" when something for it is missing */
export function categoryDesc(c, prods, names = {}) {
  const own = prods.filter(p => p.categoryId === c.id), f = CATS[c.slug]?.desc, ps = packSpan(own); if (!f || !own.length || !ps) return "";
  const text = f({ span: sizeSpan({ sizes: own.flatMap(p => p.sizes) }, "about "), cols: list([...new Set(own.flatMap(p => coloursOf(p, names)))]), packs: ps[0] === ps[1] ? num(ps[0]) : `${num(ps[0])} to ${num(ps[1])}`, logo: own.some(p => p.logoPrint) });
  return /: \.|, ,| in \./.test(text) ? "" : text;
}

/* ---------- product pages ----------
   title: [name, name for search results]. best, know: for the table of the product and of its category. desc: shown while the admin's description is empty or only repeats
   the short line. No questions here: they are on the home page (owner, 1 Jan 2027). Nothing the owner has not confirmed. */
const PRODUCTS = {
  "round-cake-base": { title: ["Round Cake Base", "Round Cake Base & Cake Board"], best: "Everyday round cakes that go into a box", know: "This cake board leaves an even border around a round cake" },
  "square-cake-base": { title: ["Square Cake Base", "Square Cake Base & Cake Board"], best: "Square and loaf-shaped cakes, or a round cake with a message beside it", know: "A 10 inch square is about 14 inches from corner to corner, so check round boxes and turntables",
    desc: "A firm MDF cake board with softly rounded corners, for square and loaf-shaped cakes. Under a round cake, the corners leave space for a message, a topper or your printed logo." },
  "cake-base-with-thumb": { best: "Cakes that are lifted often or slid into a box", know: "The thumb stands out from the round base, so allow for it when you choose the box",
    desc: "A round MDF cake board with a thumb at the side. Hold the thumb to lift the cake or slide it into a box without touching the icing." },
  "rectangle-pastry-base": { best: "Pastry slices, bars and éclairs", know: "The short thumb lifts the piece cleanly", desc: "A long MDF base for pastry slices, bars and éclairs. The short thumb lets you move each piece from tray to counter to box without touching it." },
  "square-pastry-base": { best: "Mousse cakes and entremets", know: "The flat sides suit desserts with straight edges", desc: "A square MDF base for single mousse cakes and entremets. It carries the whole portion from tray to counter to box." },
  "round-pastry-base": { best: "Tarts and mini cakes", know: "The short thumb lifts the piece cleanly", desc: "A round MDF base for tarts and mini cakes. The short thumb lets you move each piece from tray to counter to box without touching it." },
  "triangle-pastry-base": { best: "Cake slices and cheesecake", know: "The short thumb lifts the slice cleanly", desc: "A triangular MDF base in the shape of a cake slice, for cakes and cheesecake. The short thumb lets you move each slice from tray to counter to box without touching it." },
  "cake-drum-board": { best: "Heavy, tall and tiered cakes, or a board that stays on show", know: "The foil top wraps over the edge, so the side looks finished too" },
  "kraft-paper-container": { title: ["Kraft Paper Container", "Kraft Paper Bowl & Container"], best: "Salads, rice bowls, noodles and curries", know: "A paper bowl with a transparent lid, so the food can be seen without opening it" },
  "white-paper-container": { title: ["White Paper Container", "White Paper Container with Lid"], best: "Soups, dips, sides, dal, raita, curries, biryani and desserts", know: "Small sizes for dips and sides, larger ones for a main dish" },
};
/* the name for search results, with the other word people use; only while the product still has the name it was written for */
export const searchName = p => { const t = PRODUCTS[p.slug]?.title; return t && t[0] === p.name ? t[1] : ""; };
const bestFor = p => p.usage || PRODUCTS[p.slug]?.best || "";
export const productDesc = p => { const own = (p.description || "").trim(); return own && own !== (p.short || "").trim() ? p.description : PRODUCTS[p.slug]?.desc || p.description; };
/* the table on a product page. Sizes, colours and packs are not in it: they have their own buttons. */
export function productFacts(p) {
  const t = thick(p), mm = t[0]?.sub.match(/[\d.]+\s*mm/)[0], specs = p.specs ? JSON.parse(p.specs) : [];
  return [["Best for", bestFor(p)], ["Good to know", PRODUCTS[p.slug]?.know], ["Material", p.material], ["Thickness", t.length && `${mm} for ${list(t.map(s => s.label))}`],
    ["Logo printing", p.logoPrint && `One colour, from ${num(LOGO_QTY)} pieces`], ...specs].filter(r => r[1]);
}
