// Texts of the category pages and the guides, for the shop and for search engines alike. Sizes, colours and pack sizes always come
// from the products in the database, so they stay true when a product changes. Never write here what the owner has not confirmed.
import { LOGO_QTY, ONE_SIZE, stepsFor } from "./packs.js";
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const list = (a, and = "and") => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${and} ${a.at(-1)}`);
const num = n => n.toLocaleString("en-IN");
const sizesOf = p => p.sizes.filter(s => s.label !== ONE_SIZE), coloursOf = (p, names) => p.colours.map(c => (names[c.colourKey] || c.colourKey).toLowerCase());
const packsOf = p => [...new Set(p.sizes.flatMap(s => stepsFor(p, s.label) || []))].sort((a, b) => a - b), smallest = p => packsOf(p)[0] ?? p.minQty;
const thick = p => sizesOf(p).filter(s => /\d\s*mm/.test(s.sub));

/* what each known category is called and explained as; a new category gets its page from its products alone */
const CATS = {
  "cake-bases": { h1: "Cake Bases & Cake Boards", title: "Cake Bases & Cake Boards Online | PAPYRON",
    intro: "A cake base, also called a cake board, is the flat board a cake stands on from the kitchen to the table. Ours are MDF board: firm enough to carry a full cake and light enough to box. Choose round, square, or round with a side thumb for lifting.",
    guides: ["cake-board-size-guide", "round-or-square-cake-base", "logo-printed-cake-bases"],
    faq: ({ own }) => [["Is a cake base the same as a cake board?", "Yes. Bakers use both names for the board under a cake. A cake drum is different: it is a thicker board for heavy and tiered cakes."],
      own.some(p => p.logoPrint) && ["Can you print our bakery’s logo?", `Yes, on ${list(own.filter(p => p.logoPrint).map(p => p.name.toLowerCase() + "s"))}. Printing is in one colour: black on gold bases, black or metallic gold on white, and metallic gold on black. Printed bases are made in ${num(LOGO_QTY)} pieces per design.`],
      own.some(p => thick(p).length) && ["How thick are the bases?", `The ${list([...new Set(own.flatMap(p => thick(p).map(s => s.label)))])} bases are ${thick(own.find(p => thick(p).length))[0].sub.match(/[\d.]+\s*mm/)[0]}. Please ask us about the other sizes.`]] },
  "pastry-bases": { h1: "Pastry Bases & Mini Cake Boards", title: "Pastry Bases & Mini Cake Boards | PAPYRON",
    intro: "Pastry bases are small boards for single portions, so slices, tarts and mini cakes can be lifted, displayed and packed without touching the food. Pick the shape that matches the dessert.",
    guides: ["pastry-base-shapes", "buying-bakery-packaging-in-bulk"],
    faq: () => [["Which shape do I need?", "Rectangle for slices, bars and éclairs, triangle for cake slices and cheesecake, round for tarts and mini cakes, and square for mousse cakes and entremets."],
      ["Can pastry bases be printed with a logo?", "No. Logo printing is offered on cake bases only."]] },
  "drum-boards": { h1: "Cake Drum Boards", title: "Cake Drum Boards for Tiered Cakes | PAPYRON",
    intro: "Cake drums are thick, sturdy boards for heavy, tall and tiered cakes. The foil top wraps over the edge, so the board looks finished from the side as well.",
    guides: ["cake-board-or-drum-board", "cake-board-size-guide"],
    faq: ({ own, names }) => [["What is the difference between a cake base and a drum board?", "A cake base is a thin, firm board for everyday cakes. A drum board is thicker and is made for heavy, tall and tiered cakes."],
      own.some(p => p.mixedColours) && ["Can I choose the colour?", `Drum boards are supplied as a mix of ${list(coloursOf(own.find(p => p.mixedColours), names))}. Colours are not chosen per order.`]] },
  "paper-containers": { h1: "Paper Food Containers with Lids", title: "Paper Containers with Lids – Kraft & White | PAPYRON",
    intro: "Paper containers with transparent lids for takeaway and delivery. Kraft containers suit salads, rice bowls, noodles and curries. White containers suit dips, sides, dal, raita, curries, biryani and desserts.",
    guides: ["kraft-or-white-paper-containers", "buying-bakery-packaging-in-bulk"],
    faq: () => [["Do the containers have lids?", "Yes, both the kraft and the white containers have a transparent lid, so the food can be seen without opening it."],
      ["Can the containers be printed with a logo?", "No. Logo printing is offered on cake bases only."]] },
};
/* everything a category page shows besides its products */
export function categoryContent(c, prods, names = {}) {
  const own = prods.filter(p => p.categoryId === c.id), k = CATS[c.slug] || {};
  const rows = own.map(p => ({ id: p.slug, name: p.name, sizes: sizesOf(p).map(s => s.label).join(", ") || "One size", colours: p.mixedColours ? "Mixed: " + coloursOf(p, names).join(", ") : list(coloursOf(p, names)), packs: list(packsOf(p).map(num), "or") || `from ${num(p.minQty)}` }));
  const min = own.length ? Math.min(...own.map(smallest)) : 0;
  return { h1: k.h1 || c.name, intro: k.intro || `${c.name} from PAPYRON: ${list(own.map(p => p.name))}.`, rows, guides: k.guides || [],
    faq: [...(k.faq?.({ own, names }) || []), min > 1 && ["What is the smallest order?", `The smallest pack in this range is ${num(min)} pieces. Pack sizes differ by product and size, and are listed above.`],
      ["Do you deliver to my city?", "We deliver all over India. Enter your pincode in the shop to see the price delivered to your area. Orders are normally delivered within 7–10 working days after they are confirmed."]].filter(Boolean) };
}
export const categoryTitle = c => CATS[c.slug]?.title;

/* ---------- guides ----------
   body(h): h.a(slug, text) links to a product while it is on sale, h.sizes(slug) and h.packs(slug) are its real sizes and packs */
const DATE = "2026-12-30";
export const GUIDES = {
  "cake-board-size-guide": { title: "What Size Cake Board Do I Need?", desc: "How to choose a cake board size: measure the finished cake, leave a border and check the box. With the sizes PAPYRON makes.", photo: "hw-square-gold-cake", of: "square-cake-base",
    body: h => `<p>Choose the board from the finished cake, not from the tin. Cream, fondant and piped borders all add width.</p>
<h2>Three steps</h2><ol><li><b>Measure the finished cake</b> at its widest point, including the icing.</li><li><b>Add a border.</b> Many bakers leave about an inch all round, so an 8″ cake sits on a 10″ board. Leave more if you pipe a border or write on the board, and less if the box is tight.</li><li><b>Check the box.</b> The board, not the cake, has to fit inside it.</li></ol>
<h2>Sizes we make</h2><ul><li>${h.a("round-cake-base", "Round cake bases")}: ${h.sizes("round-cake-base")}</li><li>${h.a("square-cake-base", "Square cake bases")}: ${h.sizes("square-cake-base")}</li><li>${h.a("cake-drum-board", "Cake drum boards")}: ${h.sizes("cake-drum-board")}</li></ul>
<h2>Inches or centimetres?</h2><p>One inch is 2.54 cm. A 10″ board is about 25 cm and a 12″ board about 30 cm. Our cake bases are sold in inches and our drum boards in centimetres, so check the unit when you order both.</p>
<h2>Tall and tiered cakes</h2><p>Size is only half of the choice when the cake is heavy. See <a href="/guides/cake-board-or-drum-board">cake board or drum board</a>.</p>` },
  "round-or-square-cake-base": { title: "Round or Square Cake Base?", desc: "When to use a round cake base, a square one or a round base with a thumb, and how shape affects size and boxing.", photo: "hw-round-trio", of: "round-cake-base",
    body: h => `<p>The simple rule is to match the board to the cake. There are good reasons to break it.</p>
<h2>Round bases</h2><p>A ${h.a("round-cake-base", "round cake base")} leaves an even border around a round cake. It is the usual choice for celebration cakes.</p>
<h2>Square bases</h2><p>A ${h.a("square-cake-base", "square cake base")} suits square and loaf-shaped cakes. Under a round cake, its corners leave space for a message, a topper or your printed logo. In a square box it also keeps the cake from sliding.</p>
<h2>Round with a thumb</h2><p>The ${h.a("cake-base-with-thumb", "cake base with thumb")} has a side tab. It gives you something to hold when you lift the cake or slide it into a box. Allow for the tab when you choose the box.</p>
<h2>Check the diagonal</h2><p>A 10″ square board is about 14″ from corner to corner. That matters for turntables and round boxes.</p>
<h2>Sizes and colours</h2><p>All three shapes come in ${h.sizes("round-cake-base")}, in ${h.colours("round-cake-base")}. All three can be <a href="/guides/logo-printed-cake-bases">printed with your logo</a>.</p>` },
  "cake-board-or-drum-board": { title: "Cake Board or Cake Drum: Which One?", desc: "The difference between a cake board and a cake drum board, and which one to use for light, heavy and tiered cakes.", photo: "hw-drum-colours", of: "cake-drum-board",
    body: h => `<p>Both go under a cake. They differ in thickness, and so in the weight they are meant for.</p>
<table><thead><tr><th></th><th>Cake base</th><th>Drum board</th></tr></thead><tbody><tr><th>Build</th><td>Thin, firm MDF board</td><td>Thick, sturdy board</td></tr><tr><th>Finish</th><td>Gold, white or black top</td><td>Foil top that wraps over the edge</td></tr><tr><th>Use</th><td>Everyday cakes that go into a box</td><td>Heavy, tall and tiered cakes</td></tr><tr><th>Sizes</th><td>${h.sizes("round-cake-base")}</td><td>${h.sizes("cake-drum-board")}</td></tr><tr><th>Logo printing</th><td>Yes</td><td>No</td></tr></tbody></table>
<h2>Use a cake base when</h2><p>the cake has one tier, is boxed soon after finishing and is carried a short way. See our ${h.cat("cake-bases", "cake bases")}.</p>
<h2>Use a drum board when</h2><p>the cake is heavy, tall or tiered, or the board stays on show at the event. See the ${h.a("cake-drum-board", "cake drum board")}, sold in mixed colours.</p>
<h2>Using both</h2><p>Tiered cakes often use both: a thin board under each upper tier, so it can be lifted, and a drum board under the whole cake. Upper tiers need dowels or other supports, because a board alone does not hold them up.</p>` },
  "pastry-base-shapes": { title: "Pastry Base Shapes: Which Dessert Goes on Which?", desc: "Match rectangle, square, round and triangle pastry bases to slices, tarts, mousse cakes and cheesecake.", photo: "hw-pround-gold-photo-1", of: "round-pastry-base",
    body: h => `<p>A pastry base lets staff move a portion from tray to counter to box without touching it. The right shape supports the whole portion.</p>
<ul><li><b>${h.a("rectangle-pastry-base", "Rectangle")}</b>: slices, bars and éclairs</li><li><b>${h.a("triangle-pastry-base", "Triangle")}</b>: cake slices and cheesecake</li><li><b>${h.a("round-pastry-base", "Round")}</b>: tarts and mini cakes</li><li><b>${h.a("square-pastry-base", "Square")}</b>: mousse cakes and entremets</li></ul>
<h2>The short thumb</h2><p>The rectangle, round and triangle bases have a short thumb, so the portion can be lifted cleanly.</p>
<h2>Colour</h2><p>All four shapes come in ${h.colours("round-pastry-base")}. Pale mousse and cheesecake stand out on black, and dark chocolate on white or gold.</p>
<h2>Before you order</h2><p>Pastry bases are sold in large packs: ${h.packs("round-pastry-base")} pieces for round and ${h.packs("rectangle-pastry-base")} for rectangle. Measure your portion first and <a href="/contact">ask us</a> if you are not sure about the fit.</p>` },
  "logo-printed-cake-bases": { title: "Cake Boards with Your Logo: How It Works", desc: "How to order cake bases printed with your bakery’s logo: which bases, colours, print size, artwork files and quantity.", photo: "hw-handle-black", of: "cake-base-with-thumb",
    body: h => `<p>A printed base keeps your bakery’s name in view after the box is opened. You can place your logo in our online designer and see it before you order.</p>
<h2>Which bases</h2><p>Printing is offered on the ${h.a("round-cake-base", "round cake base")}, the ${h.a("square-cake-base", "square cake base")} and the ${h.a("cake-base-with-thumb", "cake base with thumb")}. Pastry bases, drum boards and containers are not printed.</p>
<h2>Print colours</h2><ul><li>Gold base: black</li><li>White base: black or metallic gold</li><li>Black base: metallic gold</li></ul><p>Every print is in one colour, so a logo with shades or gradients needs a plain one-colour version.</p>
<h2>Size and place</h2><p>The print area is up to 1.75 × 1 inch on every size. It is at the bottom of a round base, in the bottom-right corner of a square one, and on the thumb where there is one. Simple marks and short names read best at this size.</p>
<h2>Artwork</h2><p>You can upload PNG, JPG, WebP, SVG, PDF or CDR files. A vector file (SVG, PDF or CDR) gives the sharpest edges. Use only artwork you own or may use.</p>
<h2>Quantity and changes</h2><p>Printed bases are made in ${num(LOGO_QTY)} pieces per design. Check the preview carefully: printed orders cannot be cancelled once they are placed.</p><p><a href="/design/round-cake-base">Open the logo designer</a></p>` },
  "kraft-or-white-paper-containers": { title: "Kraft or White Paper Containers?", desc: "Compare kraft and white paper food containers by size, dish and look, to choose for salads, curries, sides and desserts.", photo: "hw-kraft-open", of: "kraft-paper-container",
    body: h => `<p>Both types have a transparent lid. The choice comes down to portion size and how you want the food to look.</p>
<table><thead><tr><th></th><th>Kraft</th><th>White</th></tr></thead><tbody><tr><th>Sizes</th><td>${h.sizes("kraft-paper-container")}</td><td>${h.sizes("white-paper-container")}</td></tr><tr><th>Good for</th><td>Salads, rice bowls, noodles, curries</td><td>Dips, sides, dal, raita, curries, biryani, desserts</td></tr><tr><th>Look</th><td>Natural brown</td><td>Clean white</td></tr></tbody></table>
<h2>Choosing the size</h2><p>Weigh or measure a real portion and leave some room under the lid, so sauces do not touch it. Small white sizes suit dips and sides. The large ${h.a("kraft-paper-container", "kraft container")} suits a full bowl meal.</p>
<h2>Using both</h2><p>Many kitchens pack the main dish in kraft and the sides in ${h.a("white-paper-container", "white containers")}. Test one full order in your delivery bag before you buy a large quantity.</p>` },
  "buying-bakery-packaging-in-bulk": { title: "How to Buy Bakery Packaging in Bulk", desc: "A short checklist for bulk orders of cake bases, pastry bases and containers: usage, pack sizes, GST, delivery and storage.", photo: "hw-white-range", of: "white-paper-container",
    body: h => `<p>Larger packs cost less per piece, but only if you use them. This checklist helps you order the right amount.</p>
<h2>1. Count what you use</h2><p>Look at a normal month and list your cakes by size. Two or three sizes usually cover most orders. Buy those in larger packs and the rest in small ones.</p>
<h2>2. Compare pack sizes</h2><ul><li>${h.a("round-cake-base", "Round cake bases")}: ${h.packs("round-cake-base")} pieces, depending on size</li><li>${h.a("cake-drum-board", "Cake drum boards")}: ${h.packs("cake-drum-board")} pieces</li><li>${h.a("white-paper-container", "White paper containers")}: ${h.packs("white-paper-container")} pieces, depending on size</li></ul>
<h2>3. Compare the full price</h2><p>Ask every supplier whether GST and delivery are included. Our prices include GST. After you enter your pincode, a price marked “Free delivery” is the full price for your area.</p>
<h2>4. Allow time</h2><p>Orders are normally delivered within 7–10 working days after they are confirmed. Order before festival weeks, not during them.</p>
<h2>5. Store it well</h2><p>Keep boards and paper flat, dry and in their packing until you use them.</p>
<h2>Need more?</h2><p>For quantities above the largest pack, <a href="/contact">send us a bulk enquiry</a>.</p>` },
};
const SITE_ORDER = Object.keys(GUIDES);
export const guideDate = DATE;
/* the guides whose product is on sale, for lists and links */
export const guideList = prods => SITE_ORDER.filter(s => prods.some(p => p.slug === GUIDES[s].of)).map(s => ({ slug: s, title: GUIDES[s].title, desc: GUIDES[s].desc, photo: GUIDES[s].photo, of: GUIDES[s].of }));
export function guideHtml(slug, prods, cats, names = {}) {
  const by = s => prods.find(p => p.slug === s), g = GUIDES[slug];
  return g.body({ a: (s, t) => (by(s) ? `<a href="/products/${s}">${esc(t)}</a>` : esc(t)), cat: (s, t) => (cats.some(c => c.slug === s) ? `<a href="/categories/${s}">${esc(t)}</a>` : esc(t)),
    sizes: s => (by(s) ? esc(sizesOf(by(s)).map(x => x.label).join(", ")) : "please ask us"), colours: s => (by(s) ? esc(list(coloursOf(by(s), names))) : "several colours"), packs: s => (by(s) ? esc(list(packsOf(by(s)).map(num), "or")) : "different numbers of") });
}
