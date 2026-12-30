// IndexNow (indexnow.org): tells Bing and the other search engines taking part which public pages are new, changed or gone.
// Google does not take part; it reads the sitemap. Only addresses are sent, nothing about customers or prices.
// What was told before is kept in one Setting row, so each change is told once, whichever copy of the shop runs the job.
import crypto from "node:crypto";
import { db, PUBLIC_URL } from "./core.js";
import { hidden, sitemap } from "./pages.js";
import { get } from "./settings.js";

const KEY = "indexnow", TOGETHER = 10 * 6e4 /* changes within ten minutes go out together */, AGAIN = 60 * 6e4 /* after a refusal */;
const good = s => s === 200 || s === 202;
/* only the real shop: not a test copy, not this computer, not a made-up name */
export const realShop = (base = PUBLIC_URL, test = hidden()) => { const u = new URL(base); return !test && u.protocol === "https:" && !/^(localhost|[\d.]+|\[.*)$|\.(localhost|test|example|invalid)$/.test(u.hostname); };
async function row() {
  const find = () => db.setting.findUnique({ where: { key: KEY } }), r = await find(); if (r) return r;
  const value = JSON.stringify({ key: crypto.randomBytes(16).toString("hex"), told: {}, lastTry: 0, lastOk: null, lastStatus: null, count: 0 });
  try { return await db.setting.create({ data: { key: KEY, value } }); } catch (e) { const other = await find(); if (other) return other; throw e; }   // another copy was first
}
export const indexNowKey = async () => JSON.parse((await row()).value).key;
export async function indexNowStatus() {
  const s = JSON.parse((await row()).value);
  return { on: !!(await get("seo")).indexNow, real: realShop(), lastOk: s.lastOk, lastStatus: s.lastStatus, count: s.count };
}
/* the key as a text file proves that the message comes from this shop */
export async function keyFile(req, res, next) { const k = await indexNowKey(); if (req.params[0] !== k) return next(); res.type("txt").set("Cache-Control", "no-cache").send(k); }

export async function tellIndexNow({ map = sitemap, base = PUBLIC_URL, on, now = Date.now() } = {}) {
  if (!(on ?? (realShop(base) && (await get("seo")).indexNow))) return;
  const r = await row(), s = JSON.parse(r.value); if (now - s.lastTry < (good(s.lastStatus) ? TOGETHER : AGAIN) && s.lastTry) return;
  const list = Object.fromEntries([...(await map()).xml.matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g)].map(([, u, at]) => [u.replace(/&amp;/g, "&"), at || ""]));
  const urlList = [...Object.keys(list).filter(u => s.told[u] !== list[u]), ...Object.keys(s.told).filter(u => !(u in list))]; if (!urlList.length) return;
  /* whoever changes the row first sends; the others find it changed and stop */
  const mine = JSON.stringify({ ...s, lastTry: now, lastStatus: null });
  if ((await db.setting.updateMany({ where: { key: KEY, value: r.value }, data: { value: mine } })).count !== 1) return;
  let lastStatus = 0;
  try {
    const a = await fetch(process.env.INDEXNOW_URL || "https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, signal: AbortSignal.timeout(1e4),
      body: JSON.stringify({ host: new URL(base).host, key: s.key, keyLocation: `${base}/${s.key}.txt`, urlList: urlList.slice(0, 1e4) }) });
    lastStatus = a.status;
  } catch (e) { console.error("indexnow", e.message); }
  const done = good(lastStatus) ? { told: list, lastOk: now, count: urlList.length } : {};
  await db.setting.updateMany({ where: { key: KEY, value: mine }, data: { value: JSON.stringify({ ...s, ...done, lastTry: now, lastStatus }) } });
}
