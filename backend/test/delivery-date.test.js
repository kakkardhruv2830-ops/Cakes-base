// A real delivery date for every customer (owner, 1 Jan 2027): Delhi NCR 3, nearby states 4, rest of India 7 working days from the
// day of the order, 2 more with logo printing. Sundays don't count. One date for the whole order.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { sessionFor, skip, startSite } from "./helpers/site.js";
import { dateKey, dayText, deliveryDays } from "../src/deliveryDate.js";

const it = (n, f) => test(n, { skip }, f), D = { NCR: 3, NORTH: 4, REST: 7, LOGO: 2 };
const on = (when, zone, logo) => dateKey(new Date(when), deliveryDays(zone, logo, D));
test("3, 4 and 7 working days from the day of the order, 2 more with a logo", () => {
  const fri = "2027-01-01T06:00:00Z";      // Friday 1 January, 11:30 am in India
  assert.deepEqual(["NCR", "NORTH", "REST"].map(z => on(fri, z)), ["2027-01-05", "2027-01-06", "2027-01-09"]);
  assert.deepEqual(["NCR", "NORTH", "REST"].map(z => on(fri, z, true)), ["2027-01-07", "2027-01-08", "2027-01-12"]);
});
test("never a Sunday, whatever day the order is placed", () => {
  for (let d = 0; d < 400; d++) for (const z of ["NCR", "NORTH", "REST"]) for (const logo of [false, true]) assert.notEqual(new Date(on(Date.UTC(2027, 0, 1 + d, 6), z, logo) + "T00:00:00Z").getUTCDay(), 0);
  assert.equal(on("2027-01-03T06:00:00Z", "NCR"), "2027-01-06", "ordered on a Sunday: counting starts on Monday"); assert.equal(on("2027-01-02T06:00:00Z", "NCR"), "2027-01-06", "ordered on a Saturday");
});
test("the day is India's, also late at night and on a server in another country", () => {
  assert.equal(on("2027-01-01T18:29:00Z", "NCR"), "2027-01-05", "11:59 pm on Friday in India"); assert.equal(on("2027-01-01T18:31:00Z", "NCR"), "2027-01-06", "12:01 am on Saturday in India");
});
test("month and year ends, and how the date is written", () => {
  assert.equal(on("2026-12-31T06:00:00Z", "REST"), "2027-01-08"); assert.equal(on("2028-02-26T06:00:00Z", "NCR"), "2028-03-01", "leap year");
  assert.equal(dayText("2027-01-05"), "Tue, 5 Jan 2027");
});
test("no zone, no date", () => { assert.equal(deliveryDays(null, false, D), null); assert.equal(deliveryDays("X", false, D), null); });

const PINS = { 600001: ["Tamil Nadu", "Chennai"], 110001: ["Delhi", "New Delhi"], 131029: ["Haryana", "Sonipat"] };
const stub = `const P=${JSON.stringify(PINS)},f0=globalThis.fetch;globalThis.fetch=(u,o)=>{const m=String(u?.url||u).match(/postalpincode\\.in\\/pincode\\/(\\d+)/);if(!m)return f0(u,o);const l=P[m[1]];return Promise.resolve(new Response(JSON.stringify([l?{Status:"Success",Message:"ok",PostOffice:[{State:l[0],District:l[1],Block:"NA",Name:l[1]}]}:{Status:"Error",Message:"No records found",PostOffice:null}])))};`;
let db, site, buyer, owner;
const J = r => ({ status: r.status, ...JSON.parse(r.text) }), call = async (url, method = "GET", body, who = buyer) => J(await site.get("/api/" + url, who.headers, method, body));
const by = (zone, logo, now = new Date()) => `By ${dayText(dateKey(now, deliveryDays(zone, logo, D)))}`;
before(async () => { if (skip) return; ({ db } = await import("../src/core.js")); buyer = await sessionFor(db, "CUSTOMER"); owner = await sessionFor(db);
  site = await startSite({ PAYMENT_PROVIDER: "test", NODE_OPTIONS: `--import "data:text/javascript;base64,${Buffer.from(stub).toString("base64")}"` }); });
after(async () => { if (skip) return; await site?.stop(); await db.$disconnect(); });
const entry = async () => { const p = (await call("catalog")).products.find(x => x.id === "round-cake-base"); return { p, line: { id: p.id, size: p.entry.size, colour: p.colours[0], qty: p.entry.n } }; };

it("the product pages get both dates for the customer's area, and no one else's cached answer", async () => {
  for (const z of ["NCR", "NORTH", "REST"]) { const r = await site.get(`/api/delivery?zone=${z}`); assert.equal(r.headers["cache-control"], "no-store"); const d = J(r); assert.equal("By " + d.plain, by(z)); assert.equal("By " + d.logo, by(z, true)); }
  assert.equal((await call("delivery?zone=MARS")).status, 400);
});
it("cart: one date for everything, the later one as soon as one product has a logo", async () => {
  const { p, line } = await entry(), logo = { ...line, qty: p.logoQty, custom: true };
  const q = async (zone, items) => (await call("cart/quote", "POST", { zone, items }));
  assert.equal((await q("NCR", [line])).deliveryEstimate, by("NCR")); assert.equal((await q("REST", [line])).deliveryEstimate, by("REST"));
  const mixed = await q("NCR", [line, logo]); assert.equal(mixed.deliveryEstimate, by("NCR", true));
  assert.equal((await q(undefined, [line])).deliveryEstimate, "", "no area yet: no date");
});
it("checkout uses the pincode of the address, and the order gets the date of the day it is placed", async () => {
  const { line } = await entry(), id = (await call("checkout", "POST", { source: "BUY_NOW", items: [line] })).checkout.id;
  for (const [pincode, zone] of [["600001", "REST"], ["131029", "NORTH"], ["110001", "NCR"]]) {
    const a = await call("account/addresses", "POST", { name: "Test Buyer", phone: "9000000000", line1: "1 Test Road", line2: "Area", city: PINS[pincode][1], state: PINS[pincode][0], pincode }); assert.equal(a.status, 201, a.error);
    const r = await call(`checkout/${id}/address`, "POST", { addressId: a.address?.id ?? a.id }); assert.equal(r.status, 200, r.error); assert.equal(r.checkout.delivery, by(zone), pincode);
  }
  /* the address was chosen long ago: the text kept with the checkout is old, the days are not */
  await db.checkoutSession.update({ where: { publicId: id }, data: { deliveryEstimate: "By Mon, 1 Jan 2001" } });
  const pay = await call(`checkout/${id}/payment`, "POST", {}); assert.equal(pay.status, 200, pay.error); const { confirmPaid } = await import("../src/checkout.js");
  const s = await db.paymentSession.findFirst({ where: { checkout: { publicId: id } }, orderBy: { id: "desc" } }), { order } = await confirmPaid(s.id, "test-" + Date.now());
  assert.equal(order.deliveryEstimate, by("NCR"));
  assert.equal((await call(`admin/orders/${order.id}`, "GET", undefined, owner)).order.deliveryEstimate, by("NCR"), "the team sees what was promised");
});
it("the Shipping Policy says the same days as the settings", async () => {
  const t = (await site.get("/legal/shipping")).text; for (const n of [3, 4, 7]) assert.match(t, new RegExp(`<b>${n} working days</b>`)); assert.match(t, /2 more working days/); assert.doesNotMatch(t, /7–10/);
});
it("the team can change the days, only to sensible whole numbers", async () => {
  const s = (await call("admin/settings", "GET", undefined, owner)).settings.shipping, save = days => call("admin/settings/shipping", "PUT", { ...s, days }, owner);
  assert.deepEqual(s.days, D); for (const bad of [{ NCR: 0 }, { REST: 2.5 }, { NORTH: "" }, { LOGO: -1 }, { REST: 90 }]) assert.equal((await save({ ...D, ...bad })).status, 400, JSON.stringify(bad));
  const ok = await save(D); assert.equal(ok.status, 200, ok.error); assert.deepEqual((await call("admin/settings", "GET", undefined, owner)).settings.shipping.days, D);
});
