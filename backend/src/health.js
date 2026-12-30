// Admin → Settings → Website Health: what is really known about the shop right now. It is worked out only when the page is opened.
import { listBackups } from "./backup.js";
import { cacheStats, changed } from "./cache.js";
import { shownProducts } from "./catalog.js";
import { db, PUBLIC_URL } from "./core.js";
import { feedItems } from "./feed.js";
import { indexNowStatus } from "./indexNow.js";
import { hidden, sitemap } from "./pages.js";
import { photosSoon, photoStatus } from "./photos.js";
import { homeSeo, seoTips, seoTitle } from "./seo.js";
import { get } from "./settings.js";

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
/* Admin → Settings → Search & Google: only what the shop itself knows. Google's own numbers are not here, because the shop is not connected to it. */
export async function searchStatus() {
  const [prods, colours, map, photos, seo, fd, old] = await Promise.all([shownProducts(), db.colour.findMany({ orderBy: { key: "asc" } }), sitemap(), photoStatus(), get("seo"), feedItems(), db.oldAddress.findMany({ select: { slug: true, product: { select: { slug: true, name: true } } } })]);
  const names = Object.fromEntries(colours.map(c => [c.key, c.name])), titles = {}, live = new Set(prods.map(p => p.slug)), pics = prods.flatMap(p => p.images);
  for (const p of prods) (titles[seoTitle(p, names)] ??= []).push(p.name);
  const issues = prods.flatMap(p => seoTips(p, names, prods).problems.map(text => ({ id: p.id, name: p.name, text }))), dead = old.filter(o => !live.has(o.product.slug) && !live.has(o.slug));
  const u = new URL(PUBLIC_URL), site = u.protocol !== "https:" ? "The website address does not start with https." : /localhost|127\.0\.0\.1|onrender\.com/.test(u.host) ? "The website address is not the shop's own domain." : "";
  return { url: PUBLIC_URL, site, hidden: hidden(), home: homeSeo({}), products: prods.length, complete: prods.length - new Set(issues.map(i => i.id)).size, noDescription: prods.filter(p => !p.seoDescription && !p.short && !p.description).length, noAlt: pics.filter(i => !i.alt.trim() && !i.caption.trim()).length, photos: pics.length,
    twins: Object.values(titles).filter(l => l.length > 1), dead: dead.map(o => o.slug), issues, sitemap: { at: map.at, count: map.count }, images: { ready: photos.ready, waiting: photos.waiting, failed: photos.failed.length },
    feed: { on: seo.feed, items: fd.items.length, left: fd.left.slice(0, 50), leftCount: fd.left.length }, indexNow: await indexNowStatus() };
}
export const healthActions = {
  cache: changed,
  sitemap: async () => { await changed(); await sitemap(); },
  photos: async () => { await db.photo.deleteMany({ where: { status: "FAILED" } }); photosSoon(); },
};
