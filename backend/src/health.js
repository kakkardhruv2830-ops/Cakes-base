// Admin → Settings → Website Health: what is really known about the shop right now. It is worked out only when the page is opened.
import { listBackups } from "./backup.js";
import { cacheStats, changed } from "./cache.js";
import { shownProducts } from "./catalog.js";
import { db } from "./core.js";
import { hidden, sitemap } from "./pages.js";
import { photosSoon, photoStatus } from "./photos.js";
import { seoTips } from "./seo.js";

const started = new Date();
export async function websiteHealth() {
  const t = performance.now(); await db.$queryRaw`SELECT 1`; const database = Math.round(performance.now() - t);
  const [prods, colours, map, photos, state] = await Promise.all([shownProducts(), db.colour.findMany({ orderBy: { key: "asc" } }), sitemap(), photoStatus(), db.cacheState.findUnique({ where: { name: "public" } })]);
  const names = Object.fromEntries(colours.map(c => [c.key, c.name])), pics = prods.flatMap(p => p.images.map(i => ({ ...i, own: i.alt.trim() && i.alt.trim() !== p.name })));
  const warnings = prods.map(p => ({ id: p.id, name: p.name, problems: seoTips(p, names, prods).problems })).filter(p => p.problems.length);
  const b = listBackups();
  return { products: { published: prods.length, ownText: prods.filter(p => p.seoTitle && p.seoDescription).length, warnings }, alt: { photos: pics.length, automatic: pics.filter(i => !i.own).length },
    sitemap: { at: map.at, count: map.count }, photos, cache: { ...cacheStats(), version: state?.version ?? 0, changedAt: state?.updatedAt ?? null }, backup: { last: b[0] ? { at: b[0].at, size: b[0].size } : null, count: b.length },
    app: { ok: true, since: started, memory: Math.round(process.memoryUsage().rss / 1048576), database }, hidden: hidden() };
}
export const healthActions = {
  cache: changed,
  sitemap: async () => { await changed(); await sitemap(); },
  photos: async () => { await db.photo.deleteMany({ where: { status: "FAILED" } }); photosSoon(); },
};
