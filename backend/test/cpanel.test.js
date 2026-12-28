// Things that matter on shared cPanel hosting: job locks shared by a whole database server, the content security policy, the payment-on flag.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { skip, startSite } from "./helpers/site.js";

const { lockName } = await import("../src/jobs.js");

test("job locks differ per database, so a test shop and the live shop on one server never block each other", () => {
  const a = lockName("backup", "mysql://u:p@localhost:3306/cp_live"), b = lockName("backup", "mysql://u:p@localhost:3306/cp_test");
  assert.notEqual(a, b);
  assert.equal(a, lockName("backup", "mysql://other:secret@localhost:3306/cp_live?connection_limit=2"));   // the login and options don't matter
  assert.notEqual(lockName("jobs", "mysql://u:p@localhost/x"), lockName("backup", "mysql://u:p@localhost/x"));
  assert.ok(lockName("photos", "mysql://u:p@h/" + "d".repeat(200)).length <= 64);                           // MySQL allows 64 characters
  assert.match(lockName("jobs", ""), /^papyron:/);                                                          // no address: still a usable name
  assert.ok(!a.includes("secret") && !a.includes("cp_live"));                                               // nothing readable about the database
});

let site, enforced;
before(async () => { if (skip) return; site = await startSite({ PUBLIC_URL: "https://shop.example", NODE_ENV: "production", PHOTO_JOBS: "0", PAYMENT_PROVIDER: "" }); enforced = await startSite({ CSP_MODE: "enforce", PHOTO_JOBS: "0" }); });
after(async () => { if (skip) return; await site.stop(); await enforced.stop(); });
const it = (n, f) => test(n, { skip }, f);

it("the content security policy only reports by default, and names Cashfree as the only outside address", async () => {
  const r = await site.get("/api/health"), h = r.headers["content-security-policy-report-only"];
  assert.ok(h, "report-only header"); assert.equal(r.headers["content-security-policy"], undefined);
  assert.match(h, /default-src 'self'/); assert.match(h, /script-src 'self' https:\/\/sdk\.cashfree\.com/); assert.match(h, /object-src 'none'/); assert.match(h, /frame-ancestors 'self'/); assert.match(h, /report-uri \/api\/csp-report/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(h) && !/script-src[^;]*\*[^.]/.test(h), "no inline scripts, no wildcard scripts");
});
it("CSP_MODE=enforce turns the same policy on", async () => {
  const r = await enforced.get("/api/health"); assert.match(r.headers["content-security-policy"], /default-src 'self'/); assert.equal(r.headers["content-security-policy-report-only"], undefined);
});
it("the page and the shop's own files are not blocked by their own policy", async () => {
  const h = (await site.get("/")).headers["content-security-policy-report-only"]; assert.ok(h);
  const page = (await site.get("/")).text;
  assert.ok(!/<script(?![^>]*type="(?:module|application\/ld\+json)")[^>]*>[^<]/.test(page), "no inline script in the page");   // inline scripts would be blocked
});
it("a policy report is answered quietly, and cannot be made large", async () => {
  const ok = await site.get("/api/csp-report", { "content-type": "application/csp-report" }, "POST", { "csp-report": { "violated-directive": "img-src", "blocked-uri": "https://x.example/p.png?secret=1", "document-uri": "https://shop.example/cart" } });
  assert.equal(ok.status, 204); assert.ok(!site.log().includes("secret=1"), "query strings are not logged"); assert.match(site.log(), /csp: img-src blocked https:\/\/x\.example\/p\.png on https:\/\/shop\.example\/cart/);
  const big = await site.get("/api/csp-report", { "content-type": "application/csp-report" }, "POST", { "csp-report": { "blocked-uri": "x".repeat(20000) } }); assert.ok([204, 413].includes(big.status));
});
it("checkout options say whether online payment is on, and nothing more about it", async () => {
  const j = (await site.get("/api/checkout/options")).json(); assert.equal(j.online, false);
  assert.ok(!JSON.stringify(j).includes("CASHFREE"));
});
