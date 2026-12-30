// Product list for Google Merchant Center: /feeds/google.xml. Off until the owner switches it on (Admin → Settings → Search & Google).
// One entry per size and colour, at the price of the smallest order (Google's rule for goods sold in minimum quantities).
import { cached } from "./cache.js";
import { shownProducts } from "./catalog.js";
import { db, PUBLIC_URL } from "./core.js";
import { hidden } from "./pages.js";
import { BRAND } from "./seo.js";
import { get } from "./settings.js";
import { variantsOf } from "./variants.js";

const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = u => (/^https?:/.test(u) ? u : PUBLIC_URL + (u.startsWith("/") ? u : `/assets/${u}.webp`)), inr = n => `${n.toFixed(2)} INR`;
/* what goes in, and what is left out with the reason (nothing is filled in by guessing) */
export const feedItems = () => cached("feed", async () => {
  const [prods, colours] = await Promise.all([shownProducts(), db.colour.findMany({ orderBy: { key: "asc" } })]), names = Object.fromEntries(colours.map(c => [c.key, c.name])), items = [], left = [];
  for (const p of prods) for (const v of variantsOf(p, names)) {
    const name = [p.name, v.size, v.colourName].filter(Boolean).join(" "), why = p.priceIsSample ? "the price is only a sample" : v.total == null ? "no price" : !v.images.length ? "no photo of this colour" : v.freight == null ? "no delivery rate" : !v.sku ? "no product code" : !(p.description || p.short) ? "no description" : "";
    if (why) { left.push({ id: p.id, name, why }); continue; }
    items.push({ id: v.sku, group: p.slug, title: `${name} – Pack of ${v.n}`.slice(0, 150), description: (p.description || p.short).slice(0, 5000), link: abs(v.url), images: v.images.slice(0, 11).map(abs), inStock: v.inStock, price: v.total, n: v.n, freight: v.freight, colour: v.colourName, size: v.size, material: p.material, type: p.category.name });
  }
  return { items, left, at: new Date() };
});
export async function feed(_req, res) {
  if (hidden() || !(await get("seo")).feed) return res.status(404).type("txt").set("Cache-Control", "no-store").send("Not found");
  const { items } = await feedItems(), t = (k, v) => (v || v === 0 ? `<g:${k}>${x(v)}</g:${k}>` : "");
  const row = i => `<item>${t("id", i.id)}${t("title", i.title)}${t("description", i.description)}${t("link", i.link)}${t("image_link", i.images[0])}${i.images.slice(1).map(u => t("additional_image_link", u)).join("")}${t("availability", i.inStock ? "in_stock" : "out_of_stock")}${t("price", inr(i.price))}${t("brand", BRAND)}${t("mpn", i.id)}${t("condition", "new")}${t("item_group_id", i.group)}${t("color", i.colour)}${t("size", i.size)}${t("material", i.material)}${t("product_type", i.type)}`
    + `${t("unit_pricing_measure", `${i.n} ct`)}${t("unit_pricing_base_measure", "1 ct")}<g:shipping>${t("country", "IN")}${t("price", inr(i.freight))}</g:shipping></item>`;
  res.type("application/xml").set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }).send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${BRAND}</title><link>${x(PUBLIC_URL)}/</link><description>${BRAND} products</description>\n${items.map(row).join("\n")}\n</channel></rss>\n`);
}
