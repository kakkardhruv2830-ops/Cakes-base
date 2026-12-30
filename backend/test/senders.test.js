// Two mailboxes (owner, 29 Dec 2026): orders@ sends order emails, info@ sends codes, admin access and form alerts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromInfo, infoConfig, mailConfig } from "../src/mail.js";
import { seal } from "../src/settings.js";

const s = (x = {}) => ({ enabled: true, host: "mail.example.test", port: 465, encryption: "SSL", user: "orders@example.test", pass: seal("one"), fromName: "PAPYRON", fromEmail: "orders@example.test", replyTo: "info@example.test",
  infoEmail: "info@example.test", infoPass: seal("two"), teamEmail: "", ...x });
test("each kind of email has the right sender", () => {
  for (const k of ["otp_login", "otp_signup", "otp_email_change", "signup_exists", "admin_forgot", "admin_reset", "admin_invite", "admin_enquiry", "admin_support", "admin_low_stock"]) assert.equal(fromInfo(k), true, k);
  for (const k of ["order_confirmed", "order", "order_in_progress", "order_out_for_delivery", "order_delivered", "status", "refund", "freight", "adjustment", "invoice", "admin_order", "smtp_test", ""]) assert.equal(fromInfo(k), false, k);
});
test("the second mailbox signs in as itself on the same server", () => {
  const main = mailConfig(s(), {}), i = infoConfig(s(), main);
  assert.deepEqual([main.user, main.pass, main.from], ["orders@example.test", "one", '"PAPYRON" <orders@example.test>']);
  assert.deepEqual([i.host, i.port, i.user, i.pass, i.from, i.replyTo], ["mail.example.test", 465, "info@example.test", "two", '"PAPYRON" <info@example.test>', ""]);
});
test("without a complete second mailbox, or with email off, there is no second sender", () => {
  for (const x of [{ infoEmail: "" }, { infoPass: "" }, { infoPass: "v1:broken" }]) assert.equal(infoConfig(s(x), mailConfig(s(x), {})), null);
  assert.equal(infoConfig(s({ enabled: false }), mailConfig(s({ enabled: false }), {})), null);
});
