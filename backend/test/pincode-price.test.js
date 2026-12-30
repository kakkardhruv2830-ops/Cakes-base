// The shop asks every visitor for a pincode before prices for their area are shown (owner, 30 Dec 2026: the popup cannot be closed or skipped).
// The public content needs no pincode, and checkout works out the price for the address by itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";

const it = (n, f) => test(n, { skip }, f), URL_ = "https://shop.example";
const PINS = { 600001: ["Tamil Nadu", "Chennai"], 110001: ["Delhi", "New Delhi"], 131029: ["Haryana", "Sonipat"] };
/* a stand-in for India Post */
const stub = `const P=${JSON.stringify(PINS)},f0=globalThis.fetch;globalThis.fetch=(u,o)=>{const m=String(u?.url||u).match(/postalpincode\\.in\\/pincode\\/(\\d+)/);if(!m)return f0(u,o);console.log("ASKED INDIA POST");const l=P[m[1]];return Promise.resolve(new Response(JSON.stringify([l?{Status:"Success",Message:"ok",PostOffice:[{State:l[0],District:l[1],Block:"NA",Name:l[1]}]}:{Status:"Error",Message:"No records found",PostOffice:null}])))}`;
let db, site, buyer;
const J = r => ({ status: r.status, ...JSON.parse(r.text) });
const call = async (url, method = "GET", body) => J(await site.get("/api/" + url, buyer.headers, method, body));
const price = async (id, size, qty, zone) => J(await site.get(`/api/price?id=${id}&size=${encodeURIComponent(size)}&qty=${qty}&zone=${zone}`));
before(async () => {
  if (skip) return;
  ({ db } = await import("../src/core.js")); buyer = await sessionFor(db, "CUSTOMER");
  site = await startSite({ PUBLIC_URL: URL_, NODE_ENV: "production", PHOTO_JOBS: "0", PAYMENT_PROVIDER: "", PUBLIC_CACHE_SECONDS: "0", NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(stub).toString("base64")}"` });
});
after(async () => {
  if (skip) return;
  await site?.stop();
  await db.user.delete({ where: { id: buyer.user.id } }); await db.$disconnect();
});

it("every visitor's page holds the full product content, without a pincode, without asking the pincode service, and the same for Google", async () => {
  const cat = J(await site.get("/api/catalog")), real = JSON.parse(readFileSync("prisma/catalogue-live.json", "utf8")).products.map(p => p.slug), text = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " "), flat = s => String(s).replace(/\s+/g, " ").trim();
  cat.products = cat.products.filter(p => real.includes(p.id));   /* not the products other tests make at the same moment */
  assert.equal(cat.products.length, real.length); assert.ok(cat.categories.length > 0);
  for (const url of ["/", "/products", ...cat.categories.map(c => "/categories/" + c.slug), ...cat.products.map(p => "/products/" + p.id)]) {
    const h = (await site.get(url)).text, bot = (await site.get(url, { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" })).text;
    assert.equal(bot, h, url + ": Google gets the same page as everyone"); assert.doesNotMatch(h, /Rest of India|Estimated price/, url + ": no price for a made-up region");
    assert.match(h, /<title>[^<]{10,}/); assert.match(h, /<meta name="description" content="[^"]{40,}/);
    for (const c of cat.categories) assert.ok(h.includes(`href="/categories/${c.slug}"`), `${url} links to ${c.slug}`);
  }
  for (const p of cat.products) {
    const h = (await site.get("/products/" + p.id)).text, t = text(h), ld = [...h.matchAll(/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(x => /^Product/.test(x["@type"]));
    for (const w of [p.name, p.desc || p.description || p.short, ...p.sizes.map(x => [x].flat()[0]).filter(x => x !== "One size")]) assert.ok(t.includes(flat(w)), `${p.id}: "${flat(w).slice(0, 60)}" is in the page`);
    assert.match(h, /<img [^>]*src="[^"]+"[^>]*alt="[^"]+"/, p.id + ": a photo with a description");
    /* no region: the plain price of the shop's own price list, and no word about delivery cost */
    for (const v of ld.hasVariant || [ld]) if (v.offers) { assert.equal(v.offers.shippingDetails, undefined); const a = J(await site.get(`/api/price?id=${p.id}&size=${encodeURIComponent(v.size || "One size")}&qty=${v.offers.eligibleQuantity.value}`)); assert.equal(a.total.toFixed(2), v.offers.price, `${p.id} ${v.size}`); }
  }
  assert.doesNotMatch(site.log(), /ASKED INDIA POST/, "no page waited for the pincode service");
});
it("checkout needs an address with a real pincode, and its own prices decide, whatever the browser sends", async () => {
  const cat = J(await site.get("/api/catalog")), p = cat.products.find(x => x.id === "round-cake-base"), { size, n } = p.entry, line = { id: p.id, size, colour: p.mixed ? "mixed" : p.colours[0], qty: n };
  /* made-up prices, totals and zones in the request change nothing */
  const q = J(await site.get("/api/cart/quote", buyer.headers, "POST", { zone: "REST", total: 1, items: [{ ...line, unit: 0.01, price: 1, lineTotalPaise: 1 }] })); assert.equal(q.subtotalPaise / 100, (await price(p.id, size, n, "REST")).total); assert.equal(q.deliveryIncluded, true);
  assert.equal((await call("cart", "PUT", { items: [line] })).status, 200);
  const ck = (await call("checkout", "POST", { source: "CART", items: [line] })); assert.ok(ck.status < 300, ck.error); const id = ck.checkout.id;
  assert.equal((await call(`checkout/${id}/address`, "POST", {})).status, 400, "no address");
  const early = await call(`checkout/${id}/payment`, "POST", {}); assert.equal(early.status, 409); assert.match(early.error, /address first/);
  const addr = o => ({ name: "Test Buyer", phone: "9000000000", line1: "1 Test Road", line2: "Test Area", city: "Chennai", state: "Tamil Nadu", pincode: "600001", ...o });
  assert.equal((await call("account/addresses", "POST", addr({ pincode: "999999" }))).field, "pincode");
  for (const [o, zone] of [[{}, "REST"], [{ pincode: "110001", city: "Delhi", state: "Delhi" }, "NCR"], [{ pincode: "131029", city: "Sonipat", state: "Haryana" }, "NORTH"]]) {
    const a = await call("account/addresses", "POST", addr(o)); assert.equal(a.status, 201, a.error);
    const r = await call(`checkout/${id}/address?zone=REST`, "POST", { addressId: a.address?.id ?? a.id, zone: "NCR", total: 1 }); assert.equal(r.status, 200, r.error);
    assert.equal(r.checkout.total, Math.round((await price(p.id, size, n, zone)).total), `${zone}: the pincode's price in whole rupees`); assert.equal(r.checkout.freight.included, true); assert.equal(r.checkout.freight.amount, 0);
  }
});
