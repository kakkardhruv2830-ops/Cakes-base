// Seeds the catalogue from prisma/catalogue-source.json (extracted unchanged from the
// storefront's frontend/src/data.js on 18 Dec 2026) and creates the first admin from env vars.
// Safe to re-run: existing products are left alone (admin edits are never overwritten).
//
// Not invented, left empty for the owner to fill in (admin → Products / Settings):
//   HSN codes, GST rates, whether sample prices include GST, stock levels (tracking is off),
//   SKUs follow a simple slug-size-colour pattern, business GSTIN, bank details, invoice prefix.
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { productCode } from "../src/productCode.js";

const db = new PrismaClient();
const src = JSON.parse(readFileSync(new URL("./catalogue-source.json", import.meta.url), "utf8"));
const paise = r => Math.round(r * 100);
const slugify = s => s.toLowerCase().replace(/[″"]/g, "in").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function main() {
  for (const [key, c] of Object.entries(src.colours))
    await db.colour.upsert({ where: { key }, update: {}, create: { key, name: c.n, swatch: c.c, note: c.note || "" } });

  const cats = {};
  for (const [i, name] of src.cats.entries())
    cats[name] = await db.category.upsert({ where: { name }, update: {}, create: { name, slug: slugify(name), label: src.catLabels[name] || name, sortOrder: i } });

  for (const [i, p] of src.products.entries()) {
    if (await db.product.findUnique({ where: { slug: p.id } })) continue;
    const table = src.price[p.id];          // owner's real price list (cake bases)
    const steps = !table && src.moq[p.cat] ? JSON.stringify(src.moq[p.cat]) : "";
    const colours = p.mixed ? ["mixed"] : p.colours;
    await db.product.create({ data: {
      slug: p.id, name: p.name, categoryId: cats[p.cat].id, short: p.short, description: p.desc, rangeText: p.range,
      material: p.material || "", shape: p.shape || "", logoPrint: !!p.logo, mixedColours: !!p.mixed, status: "PUBLISHED",
      priceMode: table ? "TIERED" : "FLAT", priceIsSample: !table, flatPricePaise: table ? null : paise(p.from),
      qtySteps: steps, minQty: table ? 50 : steps ? JSON.parse(steps)[0] : 2,
      pricesIncludeGst: table ? true : null,   // the owner: cake base prices include GST; not stated for sample prices
      gstRatePct: null, hsnCode: "", sortOrder: i,
      sizes: { create: p.sizes.map(([label, sub], k) => ({ label, sub, sortOrder: k })) },
      colours: { create: p.colours.map((colourKey, k) => ({ colourKey, sortOrder: k })) },
      images: { create: [
        ...Object.entries(p.img).map(([colourKey, url], k) => ({ url, colourKey, sortOrder: k })),
        ...(p.more || []).map(([url, caption, fill, colourKey], k) => ({ url, caption, fill: !!fill, colourKey: colourKey || "", sortOrder: 100 + k })),
      ] },
      variants: { create: p.sizes.flatMap(([size]) => colours.map(c => ({ sizeLabel: size, colourKey: c, sku: productCode(p.id, size, c) || `${p.id}-${slugify(size)}-${c}`.toUpperCase() }))) },
      tiers: table ? { create: Object.entries(table.r).flatMap(([size, row]) => row.map((u, k) => u == null ? null : { sizeLabel: size, qty: table.q[k], unitPricePaise: paise(u) }).filter(Boolean)) } : undefined,
    } });
    console.log("product", p.id);
  }

  const defaults = {
    business: { legalName: "Shree Balaji Agro Industries", brand: "PAPYRON Bakery & Food Packaging Solutions",
      address: "Plot No. 452, Industrial Estate, HSIDC, Phase-1, Sec-38, Food Park, Rai, Dist. Sonipat – 131029, Haryana (India)",
      phone: "+91 98118 64847", email: "balajiagroinds@gmail.com", gstin: "", state: "Haryana", stateCode: "" },
    payments: { COD: { enabled: false, label: "Pay on delivery" }, BANK_TRANSFER: { enabled: false, label: "Bank transfer (NEFT / RTGS / IMPS)", details: "" },
      RAZORPAY: { enabled: false, label: "UPI, cards & net banking (Razorpay)" } },
    orders: { requireVerifiedEmail: true, shippingNote: "Delivery cost depends on your city and order size. We confirm it with you before dispatch.",
      pendingPaymentHoldHours: 24, invoicePrefix: "PAP" },
  };
  for (const [key, v] of Object.entries(defaults))
    await db.setting.upsert({ where: { key }, update: {}, create: { key, value: JSON.stringify(v) } });

  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD || "";
  if (!(await db.user.findFirst({ where: { role: "OWNER" } }))) {
    if (!email || pw.length < 8) console.warn("ADMIN_EMAIL / ADMIN_PASSWORD (8+ characters) not set: no admin created");
    else {
      const ex = await db.user.findUnique({ where: { email } });
      const data = { role: "OWNER", passwordHash: await bcrypt.hash(pw, 12), mustChangePassword: true, emailVerifiedAt: new Date(), name: "Owner" };
      if (ex) await db.user.update({ where: { email }, data }); else await db.user.create({ data: { email, ...data } });
      console.log("admin created:", email, "(must change password at first login)");
    }
  }
}
main().then(() => db.$disconnect()).catch(e => { console.error(e); process.exit(1); });
