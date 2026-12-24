// On the live shop, Cashfree test keys work only for the accounts named in CASHFREE_TEST_EMAILS.
import test from "node:test";
import assert from "node:assert/strict";

Object.assign(process.env, { NODE_ENV: "production", PAYMENT_PROVIDER: "cashfree", CASHFREE_ENV: "sandbox", CASHFREE_APP_ID: "TEST_id", CASHFREE_SECRET_KEY: "test_secret" });
process.env.CASHFREE_TEST_EMAILS = "";
const { activeProvider } = await import("../src/payment/providers.js");
const id = email => activeProvider(email === undefined ? undefined : { email })?.id ?? null;
const set = (list, env = "sandbox") => { process.env.CASHFREE_TEST_EMAILS = list; process.env.CASHFREE_ENV = env; };

test("test keys are off for everyone when no account is named", () => { set(""); assert.equal(id("tester@example.test"), null); assert.equal(id(""), null); assert.equal(id(undefined), null); });
test("a named account can pay with the test keys, whatever the capitals or spaces", () => { set(" Tester@Example.test , second@example.test"); assert.equal(id("tester@example.TEST"), "CASHFREE"); assert.equal(id("second@example.test"), "CASHFREE"); });
test("other customers and guests still can't", () => { set("tester@example.test"); for (const e of ["other@example.test", "tester@example.test.evil.test", "xtester@example.test", "", undefined]) assert.equal(id(e), null, String(e)); });
test("with the live keys everyone can pay", () => { set("tester@example.test", "production"); assert.equal(id("other@example.test"), "CASHFREE"); assert.equal(id(undefined), "CASHFREE"); });
