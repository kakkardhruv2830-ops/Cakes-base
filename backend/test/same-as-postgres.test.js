// Places where MySQL answers differently from PostgreSQL unless the code says exactly what it wants. Found by running both versions side by side.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f); let db, site;
before(async () => { if (skip) return; ({ db } = await import("../src/core.js")); site = await startSite({ PHOTO_JOBS: "0" }); });
after(async () => { if (skip) return; await site.stop(); await db.$disconnect(); });

it("saved items stay in the order the customer saved them", async () => {
  const { headers } = await sessionFor(db, "CUSTOMER"), slugs = (await db.product.findMany({ where: { status: "PUBLISHED" }, orderBy: { id: "asc" }, take: 6 })).map(p => p.slug);
  const want = [slugs[4], slugs[0], slugs[5], slugs[2]], put = await site.get("/api/wishlist", headers, "PUT", { ids: want }); assert.equal(put.status, 200, put.text); assert.deepEqual(put.json().ids, want);
  const more = await site.get("/api/wishlist/merge", headers, "POST", { ids: [slugs[1], slugs[0]] }); assert.deepEqual(more.json().ids, [...want, slugs[1]]);
});

it("every list the server reads has one fixed order, so equal rows can't swap places between pages", async () => {
  const { readdirSync, readFileSync } = await import("node:fs"), bad = [];
  for (const f of readdirSync("src", { recursive: true }).filter(f => f.endsWith(".js"))) readFileSync("src/" + f, "utf8").split("\n").forEach((l, i) => {
    for (const m of l.matchAll(/orderBy: \{ (sortOrder|placedAt|createdAt|updatedAt): "\w+" \}/g)) if (!/otp\.js|photos\.js/.test(f)) bad.push(`${f}:${i + 1} ${m[0]}`);
    for (const m of l.matchAll(/\b(variants|tiers|items|images|addresses|sizes|colours): true/g)) if (!/select: \{[^}]*$/.test(l.slice(0, m.index)) && !/_count/.test(l)) bad.push(`${f}:${i + 1} ${m[0]}`);
  }); assert.deepEqual(bad, []);
});
it("orders with the same total keep the newest first, page after page", async () => {
  const { headers } = await sessionFor(db); const ids = []; for (let p = 1; p <= 4; p++) { const r = await site.get(`/api/admin/orders?sort=total:desc&page=${p}&size=10`, headers); assert.equal(r.status, 200); ids.push(...r.json().orders.map(o => [o.total, o.id])); }
  assert.equal(new Set(ids.map(x => x[1])).size, ids.length); for (let i = 1; i < ids.length; i++) if (ids[i][0] === ids[i - 1][0]) assert.ok(ids[i][1] < ids[i - 1][1], JSON.stringify(ids.slice(i - 1, i + 1)));
});
it("sizes, prices and variants come back as they were entered, not in alphabetical order", async () => {
  const { headers } = await sessionFor(db); for (const slug of ["round-cake-base", "kraft-paper-container"]) { const p = await db.product.findUnique({ where: { slug } }); if (!p) continue; const r = (await site.get(`/api/admin/products/${p.id}`, headers)).json().product; const v = r.variants.map(v => v.id); assert.deepEqual(v, [...v].sort((a, b) => a - b));
    const t = await db.priceTier.findMany({ where: { productId: p.id }, orderBy: { id: "asc" } }); assert.deepEqual(r.tiers.map(x => x.size + x.qty), t.map(x => x.sizeLabel + x.qty)); }
});
