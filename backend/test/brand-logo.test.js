// A logo uploaded in Admin → Settings → Brand is used in emails and invoices. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { brandLogo, layout, withLogo } from "../src/mail.js";
import { printOf } from "../src/invoice.js";
import { isOpaque } from "../src/routes/adminUtil.js";

const red = (w, h, alpha = 1) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 255, g: 0, b: 0, alpha } } }).png().toBuffer();

test("emails carry the uploaded logo, fitted into the usual logo space", async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "logo-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, "own.png"), await red(300, 300));
  const logo = await brandLogo("/uploads/own.png", dir), m = await sharp(logo).metadata();
  assert.deepEqual([m.width, m.height], [900, 201], "a square logo must not make the email header tall");
  const px = await sharp(logo).ensureAlpha().raw().toBuffer();
  assert.deepEqual([...px.subarray((100 * 900 + 50) * 4, (100 * 900 + 50) * 4 + 4)], [255, 0, 0, 255], "the uploaded picture, at the left");
  assert.equal(withLogo({ html: layout("Hi", "") }, logo).attachments[0].content, logo);
});
test("emails use the PAPYRON logo when nothing is uploaded or the file is gone", async () => {
  const std = withLogo({ html: layout("Hi", "") }).attachments[0].content;
  assert.equal(await brandLogo(""), std); assert.equal(await brandLogo("/uploads/missing.png", os.tmpdir()), std);
});
test("invoices use the invoice logo, then the brand logo, then the built-in one", () => {
  assert.equal(printOf({ logoUrl: "/uploads/i.png" }, { logoUrl: "/uploads/b.png" }).logoUrl, "/uploads/i.png");
  assert.equal(printOf({ logoUrl: "" }, { logoUrl: "/uploads/b.png" }).logoUrl, "/uploads/b.png");
  assert.equal(printOf({ logoUrl: "" }, null).logoUrl, "");
});
test("a logo with its own background is told apart from a transparent one", async () => {
  assert.equal(await isOpaque(await red(20, 20)), true); assert.equal(await isOpaque(await red(20, 20, 0.3)), false);
});
