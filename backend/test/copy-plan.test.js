// The copy from PostgreSQL must keep working after MySQL got tables and columns that the old database never had.
import assert from "node:assert/strict";
import { test } from "node:test";
import { copyPlan } from "../scripts/copy-plan.js";

const f = (name, type = "String", x = {}) => ({ name, type, kind: "scalar", ...x }), rel = (name, type, from) => ({ name, type, kind: "object", ...(from ? { relationFromFields: [from] } : {}) });
const old = [{ name: "Item", fields: [f("id", "Int", { isId: true }), f("orderId", "Int"), rel("order", "Order", "orderId")] }, { name: "Order", fields: [f("id", "Int", { isId: true }), f("n"), rel("items", "Item")] }];

test("parents come first; new tables and columns are left out and named", () => {
  const now = [...old.slice(0, 1), { name: "Order", fields: [...old[1].fields, f("extra")] }, { name: "Fresh", fields: [f("name", "String", { isId: true })] }];
  const p = copyPlan(now, old);
  assert.deepEqual(p.models.map(m => m.name), ["Order", "Item"]); assert.deepEqual(p.models[0].cols.map(c => c.name), ["id", "n"]); assert.deepEqual(p.added, ["Fresh", "Order.extra"]);
});
test("a table or column that the new database lacks stops the copy: nothing may be lost", () => {
  assert.throws(() => copyPlan(old.slice(1), old), /Item/); assert.throws(() => copyPlan([old[0], { name: "Order", fields: [f("id", "Int", { isId: true })] }], old), /Order\.n/);
});
