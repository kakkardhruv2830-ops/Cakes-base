// The delivery log in admin must never show a customer's one-time code.
import test from "node:test";
import assert from "node:assert/strict";
import { logSubject } from "../src/mail.js";

test("one-time codes are hidden in the email log", () => {
  assert.equal(logSubject("otp_login", "Your PAPYRON login code is 482913"), "Your PAPYRON login code is ••••••");
  assert.equal(logSubject("otp_signup", "Your PAPYRON verification code is 001234"), "Your PAPYRON verification code is ••••••");
  assert.equal(logSubject("otp_email_change", "Your PAPYRON verification code is 555555"), "Your PAPYRON verification code is ••••••");
});

test("other subjects stay as they are", () => {
  assert.equal(logSubject("order_confirmed", "Order PAP-000002 confirmed — PAPYRON"), "Order PAP-000002 confirmed — PAPYRON");
  assert.equal(logSubject("admin_order", "New order PAP-000002 — ₹3,650.00"), "New order PAP-000002 — ₹3,650.00");
});
