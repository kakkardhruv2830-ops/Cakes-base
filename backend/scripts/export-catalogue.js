// Writes the current shop catalogue to prisma/catalogue-live.json, which a new online copy loads on its first
// start (scripts/load-catalogue.js). Only products, prices, photos and shop settings: never customers, orders,
// admins, the email password or bank details. Run after price or product changes: npm run catalogue:export
import { writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const drop = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !["id", "productId", "createdAt", "updatedAt", ...keys].includes(k)));
const child = { orderBy: { id: "asc" } };
const products = await db.product.findMany({ orderBy: { id: "asc" }, include: { category: true, sizes: child, colours: child, images: child, variants: child, tiers: child } });
const settings = Object.fromEntries((await db.setting.findMany({ where: { key: { in: ["business", "payments", "orders", "shipping"] } } })).map(s => [s.key, JSON.parse(s.value)]));
if (settings.payments?.BANK_TRANSFER) Object.assign(settings.payments.BANK_TRANSFER, { enabled: false, details: "" });
const uploads = products.flatMap(p => [...p.images.map(i => i.url), ...p.variants.map(v => v.imageUrl)]).filter(u => u.startsWith("/uploads/"));
if (uploads.length) console.warn(`${uploads.length} photo(s) were uploaded in admin and are not part of the code; upload them again online.`);
const out = {
  categories: (await db.category.findMany({ orderBy: { id: "asc" } })).map(c => drop(c)),
  colours: await db.colour.findMany({ orderBy: { key: "asc" } }),
  products: products.map(p => ({ ...drop(p, "categoryId", "category"), category: p.category.slug,
    sizes: p.sizes.map(x => drop(x)), colours: p.colours.map(x => drop(x)), images: p.images.map(x => drop(x)),
    variants: p.variants.map(x => drop(x, "reserved")), tiers: p.tiers.map(x => drop(x)) })),
  settings,
};
writeFileSync(new URL("../prisma/catalogue-live.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(`exported ${out.products.length} products, ${Object.keys(settings).length} settings`);
await db.$disconnect();
