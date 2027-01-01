/* A new Analytics property ignores the settings in "config" (Google starts its script by itself), so the clean address and
   "no page views of your own" must be set before it. Otherwise Google counts pages twice, with the full address. */
import test from "node:test";
import assert from "node:assert/strict";

test("Google gets the clean address and no page views of its own, before it starts", async () => {
  const el = () => ({ setAttribute() {}, addEventListener() {}, remove() {} }), loaded = [];
  globalThis.window = {};
  globalThis.location = { origin: "https://shop.test", pathname: "/checkout/confirmation/PAP-123", search: "?email=a@b.in" };
  globalThis.localStorage = { getItem: k => (k === "sb-ga" ? "yes" : null), setItem() {} };
  globalThis.document = { title: "Order PAP-123", referrer: "", addEventListener() {}, createElement: el, querySelector: () => null, head: { append: s => loaded.push(s.src) }, body: { append() {} } };
  const { trackPage } = await import("../../frontend/src/analytics.js");
  trackPage("G-TEST12345X");
  const layer = window.dataLayer.map(a => [...a]), config = layer.findIndex(a => a[0] === "config"), before = Object.assign({}, ...layer.slice(0, config).filter(a => a[0] === "set").map(a => a[1]));
  assert.equal(before.send_page_view, false);
  assert.equal(before.page_location, "https://shop.test/checkout/confirmation");
  assert.equal(before.page_title, "/checkout/confirmation");
  assert.equal(layer.filter(a => a[1] === "page_view").length, 1);
  assert.ok(!JSON.stringify(layer).includes("PAP-123") && !JSON.stringify(layer).includes("a@b.in"));
  assert.equal(loaded.length, 1);
});
