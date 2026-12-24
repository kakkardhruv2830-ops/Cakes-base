// The brand logo at the top of the emails. No database or mail server needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inlineLogo, layout, withLogo } from "../src/mail.js";

test("emails with the shared layout carry the logo inside the message", () => {
  const m = withLogo({ html: layout("Hello", "<p>Text</p>"), attachments: [{ filename: "a.pdf" }] });
  assert.match(m.html, /<img src="cid:logo@papyron"[^>]*alt="PAPYRON/);
  assert.equal(m.attachments.length, 2); assert.equal(m.attachments[0].filename, "a.pdf");
  const logo = m.attachments[1];
  assert.equal(logo.cid, "logo@papyron"); assert.equal(logo.contentDisposition, "inline"); assert.equal(logo.content.subarray(1, 4).toString(), "PNG");
});
test("an email without the logo is left as it is", () => {
  const m = withLogo({ html: "<p>Code 123456</p>" });
  assert.equal(m.attachments, undefined);
});
test("the admin preview shows the logo without an attachment", () => {
  const html = inlineLogo(layout("Hello", ""));
  assert.match(html, /<img src="data:image\/png;base64,/); assert.doesNotMatch(html, /cid:/);
});
