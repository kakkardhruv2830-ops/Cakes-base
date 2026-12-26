// What a brand-new database starts with (prisma/catalogue-live.json) must follow the owner's standing decisions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const { settings } = JSON.parse(readFileSync("prisma/catalogue-live.json", "utf8"));
test("cash on delivery is off in a new shop (owner, 24 Dec 2026)", () => { for (const [k, m] of Object.entries(settings.payments)) assert.equal(m.enabled, false, k); });
test("the brand line is the owner's", () => assert.ok(JSON.stringify(settings.business).includes("Bakery & Food Packaging Solutions")));
