// The first screen of the home page is sent by the server (pages.js) and drawn again by the shop (HeroShowcase.jsx): both must be the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HERO } from "../src/pages.js";

const jsx = readFileSync(new URL("../../frontend/src/home/HeroShowcase.jsx", import.meta.url), "utf8"), flat = s => s.replace(/\s+/g, " ").replace(/> </g, "><").trim();
const copy = s => flat(s.match(/<h1[\s\S]*?<\/h1>\s*<p class(?:Name)?="hz-lead">[\s\S]*?<\/p>/)[0].replace(/className=/g, "class="));
test("the server's hero has the same words as the shop's", () => assert.equal(copy(HERO), copy(jsx)));
test("and the same pictures, sizes and description", () => {
  const art = jsx.match(/HERO_ART = \{[\s\S]*?\n\};/)[0], alt = art.match(/alt: "([^"]+)"/)[1]; assert.ok(HERO.includes(`alt="${alt}"`));
  for (const k of ["desktop", "mobile"]) { const [, src, w, h] = art.match(new RegExp(`${k}: \\{ src: CA \\+ "([^"]+)", w: (\\d+), h: (\\d+)`)); assert.ok(HERO.includes(`/assets/container-animation/${src}" ` ) || HERO.includes(`/assets/container-animation/${src}"`)); assert.ok(HERO.includes(`width="${w}" height="${h}"`)); }
  for (const c of ["wrap hz-in", "hz-copy", "hz-cta", "hz-art"]) { assert.ok(HERO.includes(c)); assert.ok(jsx.includes(c)); }
});
