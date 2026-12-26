// Linux servers treat Order and order as different tables; Windows does not, so a wrong capital would only show up online.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
test("table names in hand-written SQL are spelled exactly as in the schema", () => {
  const models = new Set([...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm)].map(m => m[1])); let n = 0;
  for (const f of readdirSync("src", { recursive: true }).filter(f => f.endsWith(".js"))) for (const [, q] of readFileSync(`src/${f}`, "utf8").matchAll(/\$(?:query|execute)Raw`((?:[^`\\]|\\.)*)`/g))
    for (const [, t] of q.matchAll(/(?<!KEY )\b(?:FROM|UPDATE|JOIN|INTO)\s+(?:\\`)?(\w+)/g)) if (t !== "information_schema") { n++; assert.ok(models.has(t), `${f}: ${t}`); }
  assert.ok(n >= 8);
});
