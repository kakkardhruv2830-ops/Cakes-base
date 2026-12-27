// First start of an online copy: loads prisma/catalogue-live.json into an EMPTY database and creates the owner's
// admin login from ADMIN_EMAIL / ADMIN_PASSWORD. Safe on every start: existing products, settings and admins are left alone.
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { addKraft300, applyPriceList } from "./apply-price-list-2026-12-26.js";

const db = new PrismaClient();
const src = JSON.parse(readFileSync(new URL("../prisma/catalogue-live.json", import.meta.url), "utf8"));
try {
  if (!(await db.product.count())) {
    await db.$transaction(async tx => {
      for (const c of src.colours) await tx.colour.upsert({ where: { key: c.key }, update: {}, create: c });
      const cats = {};
      for (const c of src.categories) cats[c.slug] = (await tx.category.upsert({ where: { slug: c.slug }, update: {}, create: c })).id;
      for (const { category, sizes, colours, images, variants, tiers, ...p } of src.products)
        await tx.product.create({ data: { ...p, categoryId: cats[category], sizes: { create: sizes }, colours: { create: colours }, images: { create: images }, variants: { create: variants }, tiers: { create: tiers } } });
      for (const [key, v] of Object.entries(src.settings)) await tx.setting.upsert({ where: { key }, update: {}, create: { key, value: JSON.stringify(v) } });
    }, { timeout: 120e3, maxWait: 20e3 });
    console.log(`catalogue loaded: ${src.products.length} products`);
  }
  /* the owner's price list of 26 Dec 2026, once per database; a problem here must not stop the shop from starting */
  try { const r = await applyPriceList(db); if (r) console.log(`price list of 26 Dec 2026: ${r.length} price steps changed`); }
  catch (e) { console.error("price list of 26 Dec 2026 NOT applied:", e.message); }
  try { if (await addKraft300(db)) console.log("1250 ml kraft containers: 300 pcs added"); }
  catch (e) { console.error("1250 ml kraft, 300 pcs NOT added:", e.message); }
  if (!(await db.user.findFirst({ where: { role: "OWNER" } }))) {
    const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD || "";
    if (!email || pw.length < 12) console.warn("No admin created: set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).");
    else {
      const data = { role: "OWNER", passwordHash: await bcrypt.hash(pw, 12), mustChangePassword: true, emailVerifiedAt: new Date(), name: "Owner" };
      await db.user.upsert({ where: { email }, update: data, create: { email, ...data } });
      console.log("admin created (must change the password at first login)");
    }
  }
} finally { await db.$disconnect(); }
