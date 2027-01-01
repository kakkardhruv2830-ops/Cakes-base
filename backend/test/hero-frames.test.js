// The home page animation: about 500 pictures on a computer, 250 on a phone. Only the start is fetched with the page; the rest
// waits for the first sign of a visitor (move, touch, key, scroll), so the page itself, and a search engine reading it, stay light.
import assert from "node:assert/strict";
import { test } from "node:test";

let asked = [];
globalThis.window = globalThis; globalThis.devicePixelRatio = 1;
globalThis.createImageBitmap = async () => ({ close() {} });
globalThis.fetch = async u => { asked.push(u); return { ok: true, blob: async () => ({}) }; };
const { FrameSequence, onFirstUse } = await import("../../frontend/src/home/cinematic/FrameSequence.js");
const cx = new Proxy({}, { get: (_t, k) => (k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
const canvas = () => ({ getContext: () => cx, getBoundingClientRect: () => ({ width: 1200, height: 700 }) });
const man = { frames: Array.from({ length: 200 }, (_, i) => `f${i}`), poster: "poster", cache: 48, maxCanvas: 2000 };
const rest = () => new Promise(r => setTimeout(r, 60)), frames = () => new Set(asked.filter(u => u[0] === "f")).size;

test("without a visitor only the first pictures are fetched", async () => {
  asked = []; const s = new FrameSequence(canvas(), man); await rest();
  assert.ok(s.ready, "the scene stands"); assert.ok(frames() >= 10 && frames() <= 16, String(frames()));
  s.start(); s.start(); await rest(); assert.equal(frames(), 200, "then all of them"); assert.equal(asked.filter(u => u[0] === "f").length, 200, "each one once"); s.destroy();
});
test("started before the first picture is there: still everything", async () => { asked = []; const s = new FrameSequence(canvas(), man); s.start(); await rest(); assert.equal(frames(), 200); s.destroy(); });
test("a jump down the page fetches what it needs at once", async () => { asked = []; const s = new FrameSequence(canvas(), man); s.render({ f: 120, rect: { x: 0, y: 0, w: 1, h: 1 } }); await rest(); assert.ok(asked.includes("f120") && asked.includes("f134")); s.destroy(); });
test("the first sign of a visitor counts once, and can be called off", () => {
  for (const ev of ["pointermove", "pointerdown", "touchstart", "wheel", "keydown", "scroll"]) { let n = 0; const t = new EventTarget(); onFirstUse(() => n++, t); t.dispatchEvent(new Event(ev)); t.dispatchEvent(new Event(ev)); t.dispatchEvent(new Event("keydown")); assert.equal(n, 1, ev); }
  let n = 0; const t = new EventTarget(); onFirstUse(() => n++, t)(); t.dispatchEvent(new Event("scroll")); assert.equal(n, 0);
});
test("leaving the page stops downloads that are still on their way", async () => {
  const real = globalThis.fetch, signals = []; globalThis.fetch = (u, o) => { signals.push(o?.signal); return new Promise((_ok, no) => o?.signal?.addEventListener("abort", () => no(o.signal.reason))); };
  try { const s = new FrameSequence(canvas(), man); s.start(); await rest(); assert.ok(signals.length > 5); s.destroy(); await rest(); assert.ok(signals.every(x => x?.aborted)); } finally { globalThis.fetch = real; }
});
