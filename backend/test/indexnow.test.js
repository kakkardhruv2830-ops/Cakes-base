// IndexNow: Bing and others are told by the shop itself which public pages changed. Nothing here talks to the real service.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), URL_ = "https://papyron.example";
let db, m, fake, sent = [], answer = 200, saved, env;
const clean = () => db.setting.deleteMany({ where: { key: "indexnow" } });
const xml = o => Object.entries(o).map(([u, at]) => `<url><loc>${URL_}${u}</loc>${at ? `<lastmod>${at}</lastmod>` : ""}</url>`).join("");
const run = (o, at) => m.tellIndexNow({ map: async () => ({ xml: xml(o) }), base: URL_, on: true, now: at });
const T = Date.UTC(2027, 0, 1), H = 36e5;
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js")); saved = await db.setting.findUnique({ where: { key: "indexnow" } });
  fake = http.createServer((q, r) => { let b = ""; q.on("data", d => { b += d; }).on("end", () => { sent.push(JSON.parse(b)); r.statusCode = answer; r.end(); }); });
  await new Promise(r => fake.listen(0, "127.0.0.1", r));
  env = process.env.INDEXNOW_URL; process.env.INDEXNOW_URL = `http://127.0.0.1:${fake.address().port}/indexnow`;
  m = await import("../src/indexNow.js"); await clean();
});
after(async () => {
  if (skip) return;
  await clean(); if (saved) await db.setting.create({ data: saved });
  if (env == null) delete process.env.INDEXNOW_URL; else process.env.INDEXNOW_URL = env;
  fake.close(); await db.$disconnect();
});

it("first every page, then only what is new, changed or gone, never the same twice", async () => {
  await run({ "/": "a", "/products/x": "a", "/guides": "" }, T);
  assert.equal(sent.length, 1); const [s] = sent; assert.equal(s.host, "papyron.example"); assert.match(s.key, /^[a-f0-9]{32}$/); assert.equal(s.keyLocation, `${URL_}/${s.key}.txt`);
  assert.deepEqual(s.urlList.sort(), ["/", "/guides", "/products/x"].map(u => URL_ + u));
  await run({ "/": "a", "/products/x": "a", "/guides": "" }, T + H); assert.equal(sent.length, 1, "nothing changed");
  await run({ "/": "a", "/products/y": "a", "/guides": "b" }, T + 2 * H); assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].urlList.sort(), ["/guides", "/products/x", "/products/y"].map(u => URL_ + u)); assert.equal(sent[1].key, s.key, "the key stays");
});
it("several changes shortly after each other go out together", async () => {
  await clean(); sent = []; await run({ "/": "1" }, T); await run({ "/": "2" }, T + 60e3); await run({ "/": "3" }, T + 120e3); assert.equal(sent.length, 1);
  await run({ "/": "3" }, T + 11 * 60e3); assert.equal(sent.length, 2);
});
it("a refusal is remembered, tried again after an hour, and nothing is lost", async () => {
  await clean(); sent = []; answer = 429; await run({ "/": "1" }, T); assert.equal((await m.indexNowStatus()).lastStatus, 429); assert.equal((await m.indexNowStatus()).lastOk, null);
  await run({ "/": "1" }, T + 30 * 60e3); assert.equal(sent.length, 1); answer = 202; await run({ "/": "1" }, T + 61 * 60e3);
  assert.equal(sent.length, 2); assert.deepEqual(sent[1].urlList, [URL_ + "/"]); assert.equal((await m.indexNowStatus()).count, 1); answer = 200;
});
it("two copies at the same moment tell it once", async () => { await clean(); sent = []; await Promise.all([1, 2, 3, 4].map(() => run({ "/": "1" }, T))); assert.equal(sent.length, 1); });
it("off means silent, and only the real shop's own address counts", async () => {
  await clean(); sent = []; await m.tellIndexNow({ map: async () => ({ xml: xml({ "/": "1" }) }), base: URL_, on: false, now: T }); assert.equal(sent.length, 0);
  assert.equal(m.realShop("https://papyron.co.in", false), true); assert.equal(m.realShop("https://papyron.co.in", true), false, "a test copy");
  for (const u of ["http://papyron.co.in", "http://127.0.0.1:4000", "https://localhost"]) assert.equal(m.realShop(u, false), false, u);
});
it("the key file is served, any other key is not, and the admin sees the state", async () => {
  await clean(); const site = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production" });
  try {
    const key = await m.indexNowKey(), r = await site.get(`/${key}.txt`); assert.equal(r.status, 200); assert.equal(r.text, key); assert.match(r.headers["content-type"], /text\/plain/);
    assert.equal((await site.get(`/${"0".repeat(32)}.txt`)).status, 404); assert.match((await site.get("/robots.txt")).text, /Sitemap:/);
    const s = (await site.get("/api/admin/search-status", (await sessionFor(db)).headers)).json(); assert.equal(s.indexNow.on, true); assert.equal(s.indexNow.lastOk, null); assert.equal(JSON.stringify(s.indexNow).includes("sent"), false);
  } finally { await site.stop(); }
});
