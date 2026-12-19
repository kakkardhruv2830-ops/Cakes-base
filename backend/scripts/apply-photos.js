/* Puts the product photos listed in prisma/catalogue-source.json into the database.
   Replaces the built-in photos of those products; photos uploaded in the admin panel are kept.
   Run: npm run photos:apply */
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const { products } = JSON.parse(fs.readFileSync(new URL("../prisma/catalogue-source.json", import.meta.url), "utf8"));
try {
  await db.$transaction(async tx => {
    for (const p of products) {
      const row = await tx.product.findUnique({ where: { slug: p.id }, select: { id: true } });
      if (!row) { console.log("skipped (not in this database):", p.id); continue; }
      await tx.productImage.deleteMany({ where: { productId: row.id, NOT: { url: { startsWith: "/uploads/" } } } });
      const data = [
        ...Object.entries(p.img).map(([colourKey, url], k) => ({ url, colourKey, sortOrder: k })),
        ...(p.more || []).map(([url, caption, fill, colourKey], k) => ({ url, caption, fill: !!fill, colourKey: colourKey || "", sortOrder: 100 + k })),
      ];
      await tx.productImage.createMany({ data: data.map(d => ({ ...d, productId: row.id })) });
      console.log(p.id, data.length, "photos");
    }
  });
} finally { await db.$disconnect(); }
