// Customer artwork for cake-base printing (owner, 21 Dec 2026): file checks, PDF / CDR conversion,
// automatic background removal, the one-colour print mask, the fixed print placement on each base
// and the server-made product preview.
//
// Files live in backend/private/artwork/<id>/ (never served as static files):
//   original.<ext>   the customer's file, kept as uploaded for production
//   render.png       the raster made from it (PDF page / CDR / SVG), before background removal
//   clean.png        background removed, original colours, transparent margins trimmed
//   mask.png         the one-colour print mask (black + alpha), same crop as clean.png
// and backend/private/custom/<customizationId>.png, the product preview of a saved design.
import sharp from "sharp";
import crypto from "node:crypto";
import path from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { DATA_DIR, getSetting } from "./core.js";
import { queue } from "./limits.js";

export const PRIVATE_DIR = path.join(DATA_DIR, "private");
export const ART_DIR = path.join(PRIVATE_DIR, "artwork");
export const CUSTOM_DIR = path.join(PRIVATE_DIR, "custom");
mkdirSync(ART_DIR, { recursive: true }); mkdirSync(CUSTOM_DIR, { recursive: true });
sharp.cache(false);

export const newArtId = () => crypto.randomBytes(15).toString("base64url");     /* 20 chars, unguessable */
export const artPath = (id, file) => path.join(ART_DIR, id.replace(/[^\w-]/g, ""), file);

/* ---------- settings (Admin → Settings → Custom printing) ---------- */
export const CUSTOM_DEFAULTS = {
  maxUploadMb: 25,
  printWmm: 44.45, printHmm: 25.4,      /* the fixed maximum print area, 1.75 × 1 in, on every size */
  edgeMarginMm: 8,                       /* clear space between the print area and the edge of the board */
  thumbMaxWmm: null, thumbMaxHmm: null,  /* optional cap for the thumb; blank = what fits on the thumb */
  minTextMm: 1.6,                        /* below this capital height, text is too small to print reliably */
  manualApproval: false,                 /* true: every design waits for the admin's artwork approval */
};
export async function customSettings() { return { ...CUSTOM_DEFAULTS, ...((await getSetting("customize")) || {}) }; }

/* ---------- which bases can be printed, and where ---------- */
/* Owner, 21 Dec 2026: only these three. Ink: gold boards black only, white boards black or gold,
   black boards gold only. */
export const CUSTOM_PRODUCTS = ["round-cake-base", "square-cake-base", "cake-base-with-thumb"];
export const INKS = { gold: ["BLACK"], white: ["BLACK", "GOLD"], black: ["GOLD"] };
export const INK_NAME = { BLACK: "Black", GOLD: "Metallic gold" };
export const METHOD_NAME = { LOGO: "Uploaded logo", TEXT: "Custom text" };

/* Measured on the product photos (21 Dec 2026). quad: the board's corners (round boards: the square
   around the circle) as fractions of the photo; thumb: the usable print rectangle on the thumb,
   centre, angle and size as fractions of the photo width; dia: the board's width in the photo
   (fraction), used for the physical scale. */
const sq = (x0, y0, x1, y1) => ({ tl: [x0, y0], tr: [x1, y0], br: [x1, y1], bl: [x0, y1] });
export const PHOTO_GEO = {
  "round-cake-base": {
    gold: { photo: "hw-round-gold-foil", quad: sq(.074, .019, .925, .978) },
    white: { photo: "hw-round-white", quad: sq(.028, .025, .974, .972) },
    black: { photo: "hw-round-black-flat", quad: sq(.019, .019, .977, .977) },
  },
  "square-cake-base": {
    gold: { photo: "hw-square-gold-foil", quad: { tl: [.1432, .0596], tr: [.9594, .0646], br: [.8961, .929], bl: [.0279, .8619] } },
    white: { photo: "hw-square-white", quad: sq(.019, .043, .978, .952) },
    black: { photo: "hw-square-black", quad: sq(.019, .026, .978, .971) },
  },
  "cake-base-with-thumb": {
    gold: { photo: "hw-handle-gold", dia: .9346, thumb: { cx: .846, cy: .857, ang: -43.3, w: .19, h: .066 } },
    white: { photo: "hw-handle-white", dia: .9332, thumb: { cx: .846, cy: .857, ang: -43.3, w: .19, h: .066 } },
    black: { photo: "hw-handle-black", dia: .926, thumb: { cx: .824, cy: .853, ang: -40, w: .18, h: .06 } },
  },
};
export const POSITION = { "round-cake-base": "Bottom centre", "square-cake-base": "Bottom-right corner", "cake-base-with-thumb": "Centred on the thumb" };
export const inchesOf = label => { const m = /^(\d+(?:\.\d+)?)\s*"/.exec(String(label)); return m ? Number(m[1]) : null; };

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/* a point on the board, given in fractions of its width/height from the top-left, mapped onto the photo */
const onQuad = (q, u, v) => lerp(lerp(q.tl, q.tr, u), lerp(q.bl, q.br, u), v);

/* Where the print area sits on the photo for a base, colour and size: centre (cx, cy) and box (bw, bh)
   as fractions of the photo, rotation in degrees, and the physical maximum print size in mm.
   The physical size never grows with the board: 1.75 × 1 in on every size, smaller only where the
   thumb is smaller. */
export function placement(cfg, slug, colour, sizeLabel) {
  const g = PHOTO_GEO[slug]?.[colour], S = inchesOf(sizeLabel);
  if (!g || !S) return null;
  const IN = 25.4, W = cfg.printWmm / IN, H = cfg.printHmm / IN, m = cfg.edgeMarginMm / IN;
  if (g.thumb) {
    const t = g.thumb, perIn = g.dia / S;                         /* photo widths per inch at this size */
    let maxW = Math.min(W, t.w / perIn), maxH = Math.min(H, t.h / perIn);
    if (cfg.thumbMaxWmm) maxW = Math.min(maxW, cfg.thumbMaxWmm / IN);
    if (cfg.thumbMaxHmm) maxH = Math.min(maxH, cfg.thumbMaxHmm / IN);
    return { photo: g.photo, cx: t.cx, cy: t.cy, bw: maxW * perIn, bh: maxH * perIn, rot: t.ang, maxWmm: +(maxW * IN).toFixed(2), maxHmm: +(maxH * IN).toFixed(2), position: POSITION[slug], reduced: maxW < W - 1e-6 || maxH < H - 1e-6 };
  }
  /* centre of the print area in inches from the board's centre (+x right, +y down) */
  let x = 0, y;
  if (slug === "round-cake-base") { const R = S / 2 - m; y = Math.sqrt(Math.max(0, R * R - (W / 2) ** 2)) - H / 2; }
  else { x = S / 2 - m - W / 2; y = S / 2 - m - H / 2; }
  const at = (dx, dy) => onQuad(g.quad, (x + dx) / S + .5, (y + dy) / S + .5);
  const c = at(0, 0), r = at(W / 2, 0), l = at(-W / 2, 0), b = at(0, H / 2), t = at(0, -H / 2);
  return { photo: g.photo, cx: c[0], cy: c[1], bw: Math.hypot(r[0] - l[0], r[1] - l[1]), bh: Math.hypot(b[0] - t[0], b[1] - t[1]),
    rot: Math.atan2(r[1] - l[1], r[0] - l[0]) * 180 / Math.PI, maxWmm: cfg.printWmm, maxHmm: cfg.printHmm, position: POSITION[slug], reduced: false };
}
/* the artwork fitted into the print area, proportions kept (never stretched) */
export function fitted(pl, ar) {
  if (!ar) return { wMm: pl.maxWmm, hMm: pl.maxHmm, bw: pl.bw, bh: pl.bh };
  const k = Math.min(pl.maxWmm / ar, pl.maxHmm);
  return { wMm: +(k * ar).toFixed(1), hMm: +k.toFixed(1), bw: pl.bw * (k * ar) / pl.maxWmm, bh: pl.bh * k / pl.maxHmm };
}

/* ---------- file checks ---------- */
export const EXT_OK = ["png", "jpg", "webp", "svg", "pdf", "cdr"];
/* the file's real type from its first bytes (the name and the browser's type are not trusted) */
export function sniff(buf) {
  const s = (a, b) => buf.subarray(a, b).toString("latin1");
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && s(1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "webp";
  if (s(0, 4) === "RIFF" && /^cdr/i.test(s(8, 11))) return "cdr";
  if (s(0, 5) === "%PDF-") return "pdf";
  if (s(0, 4) === "PK\x03\x04") return "zip";              /* CorelDRAW X4+ (.cdr) files are zip packages */
  const head = buf.subarray(0, 4096).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "svg";
  return null;
}
/* the extension the customer's file name claims, normalised */
export const extOf = name => { const e = String(name).toLowerCase().split(".").pop(); return e === "jpeg" ? "jpg" : e; };

/* SVG made safe before rendering: no scripts, event handlers, foreign HTML, entities or links to
   anything outside the file (local files or web addresses); only embedded raster images stay */
export function sanitizeSvg(text) {
  let s = String(text);
  if (/<!ENTITY/i.test(s)) throw new Error("This SVG file uses features we can't accept. Please export it again as plain SVG or PNG.");
  s = s.replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<script[^>]*\/>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/<(iframe|embed|object|audio|video|canvas|animate\w*|set)\b[\s\S]*?(<\/\1\s*>|\/>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*')/gi, (all, v) => {
      const u = v.slice(1, -1).trim();
      return u.startsWith("#") || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u) ? all : "";
    })
    .replace(/url\(\s*(['"]?)(?!#|data:image\/)[^)]*\)/gi, "none")
    .replace(/@import[^;]*;/gi, "");
  if (!/<svg[\s>]/i.test(s)) throw new Error("This SVG file couldn't be read.");
  return s;
}

/* ---------- conversion to a raster ---------- */
const MAX_SIDE = 2400;
const PDFJS_DIR = path.resolve(import.meta.dirname, "../node_modules/pdfjs-dist");
let pdfjs = null;
async function pdfLib() { pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs"); return pdfjs; }
async function openPdf(buf) {
  const lib = await pdfLib();
  return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, enableXfa: false, disableFontFace: true, useSystemFonts: false,
    standardFontDataUrl: path.join(PDFJS_DIR, "standard_fonts") + path.sep, cMapUrl: path.join(PDFJS_DIR, "cmaps") + path.sep, cMapPacked: true }).promise;
}
export async function pdfPages(buf) { const d = await openPdf(buf); try { return d.numPages; } finally { await d.destroy(); } }
/* one PDF page drawn on a transparent canvas (no white page fill), longest side about 2400 px */
export async function renderPdfPage(buf, pageNo) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const d = await openPdf(buf);
  try {
    const page = await d.getPage(pageNo), v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(8, MAX_SIDE / Math.max(v1.width, v1.height)), vp = page.getViewport({ scale });
    const cv = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
    await page.render({ canvasContext: cv.getContext("2d"), viewport: vp, background: "rgba(0,0,0,0)" }).promise;
    return cv.toBuffer("image/png");
  } finally { await d.destroy(); }
}

/* CorelDRAW through Inkscape (installed 21 Dec 2026). Path from INKSCAPE_PATH, else the usual install place. */
export function inkscapePath() {
  const c = [process.env.INKSCAPE_PATH, "C:/Program Files/Inkscape/bin/inkscape.com", "C:/Program Files/Inkscape/bin/inkscape.exe", "/usr/bin/inkscape", "/usr/local/bin/inkscape", "/Applications/Inkscape.app/Contents/MacOS/inkscape"];
  return c.find(p => p && existsSync(p)) || null;
}
export function renderCdr(srcFile, outFile) {
  const exe = inkscapePath();
  if (!exe) return Promise.reject(new Error("no converter"));
  return new Promise((ok, fail) => execFile(exe, [srcFile, "--export-type=png", `--export-filename=${outFile}`, "--export-area-drawing", "--export-dpi=300", "--export-background-opacity=0"],
    { timeout: 90e3, windowsHide: true }, err => (err || !existsSync(outFile) ? fail(err || new Error("no output")) : ok(readFileSync(outFile)))));
}

/* ---------- background removal → clean logo + one-colour mask ---------- */
/* 1. A file with real transparency keeps it.  2. Otherwise the background colour is read from the
   border; every pixel near that colour becomes transparent (inner holes of letters too), with a soft
   edge.  3. A busy border (a photo) falls back to separating dark and light by Otsu's threshold.
   Then the transparent margins are trimmed. Nothing is stretched. */
export async function extract(rasterBuf) {
  const { data, info } = await sharp(rasterBuf, { limitInputPixels: 1e8 }).rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H, A = new Uint8ClampedArray(N);
  let clear = 0; for (let i = 0; i < N; i++) if (data[i * 4 + 3] < 16) clear++;
  let note = "", how;
  if (clear > N * .02) {
    /* white shapes inside a transparent logo are the paper showing through (the hole of an "O" drawn
       in white): they drop out too, unless the whole logo is white (a logo made for dark boards) */
    how = "alpha"; let solid = 0, white = 0;
    const isWhite = k => data[k] > 228 && data[k + 1] > 228 && data[k + 2] > 228;
    for (let i = 0; i < N; i++) if (data[i * 4 + 3] > 128) { solid++; if (isWhite(i * 4)) white++; }
    const dropWhite = white < solid * .85;
    for (let i = 0; i < N; i++) A[i] = dropWhite && isWhite(i * 4) ? 0 : data[i * 4 + 3];
  }
  else {
    const bd = []; const add = (x, y) => { const k = (y * W + x) * 4; bd.push([data[k], data[k + 1], data[k + 2]]); };
    for (let x = 0; x < W; x++) { add(x, 0); add(x, 1); add(x, H - 1); add(x, H - 2); }
    for (let y = 2; y < H - 2; y++) { add(0, y); add(1, y); add(W - 1, y); add(W - 2, y); }
    const med = c => { const v = bd.map(p => p[c]).sort((a, b) => a - b); return v[v.length >> 1]; };
    const bg = [med(0), med(1), med(2)];
    const near = bd.filter(p => Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2]) < 40).length / bd.length;
    if (near > .6) {
      how = "colour";
      const t1 = 28, t2 = 75;
      for (let i = 0; i < N; i++) {
        const k = i * 4, d = Math.hypot(data[k] - bg[0], data[k + 1] - bg[1], data[k + 2] - bg[2]);
        A[i] = Math.round(Math.max(0, Math.min(1, (d - t1) / (t2 - t1))) * data[k + 3]);
      }
    } else {
      how = "otsu"; note = "The background of this file is busy, so it was separated by light and dark. Please check the result carefully.";
      const L = new Uint8Array(N), hist = new Array(256).fill(0);
      for (let i = 0; i < N; i++) { const k = i * 4; L[i] = Math.round(.299 * data[k] + .587 * data[k + 1] + .114 * data[k + 2]); hist[L[i]]++; }
      let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
      let wB = 0, sB = 0, best = 0, th = 128;
      for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = N - wB; if (!wF) break; sB += t * hist[t];
        const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
      const bl = bg[0] * .299 + bg[1] * .587 + bg[2] * .114, inkDark = bl > th;
      for (let i = 0; i < N; i++) { const d = inkDark ? th - L[i] : L[i] - th; A[i] = Math.round(Math.max(0, Math.min(1, (d + 12) / 24)) * data[i * 4 + 3]); }
    }
  }
  /* trim transparent margins */
  let x0 = W, y0 = H, x1 = -1, y1 = -1, ink = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x] > 24) { ink++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || ink < 40) throw new Error("We couldn't find a logo in this file. Please upload a clearer file with the logo on a plain background.");
  const w = x1 - x0 + 1, h = y1 - y0 + 1, clean = Buffer.alloc(w * h * 4), mask = Buffer.alloc(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y + y0) * W + x + x0, k = s * 4, o = y * w + x, a = A[s];
    clean[o * 4] = data[k]; clean[o * 4 + 1] = data[k + 1]; clean[o * 4 + 2] = data[k + 2]; clean[o * 4 + 3] = a;
    mask[o * 2] = 0; mask[o * 2 + 1] = a;
  }
  return {
    clean: await sharp(clean, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(),
    mask: await sharp(mask, { raw: { width: w, height: h, channels: 2 } }).png().toBuffer(),
    width: w, height: h, how, note,
  };
}

/* ---------- inks ---------- */
const INK_RGB = { BLACK: [24, 22, 20], GOLD: [176, 141, 72] };
/* the print file: the mask in solid ink, 600 dpi at the printed size */
export async function printFile(maskBuf, ink, wMm) {
  const px = Math.max(64, Math.round(wMm / 25.4 * 600)), [r, g, b] = INK_RGB[ink];
  const m = await sharp(maskBuf).resize({ width: px }).extractChannel(3).toBuffer();
  const meta = await sharp(m).metadata();
  return sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: { r, g, b } } }).joinChannel(m).png().withMetadata({ density: 600 }).toBuffer();
}
/* metallic gold for previews: a soft brushed gradient, not flat yellow */
function goldTexture(w, h, deg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" gradientTransform="rotate(${deg % 360} .5 .5)">
    <stop offset="0" stop-color="#8a6a2f"/><stop offset=".28" stop-color="#c9a65a"/><stop offset=".5" stop-color="#e6cd8c"/><stop offset=".7" stop-color="#b8924a"/><stop offset="1" stop-color="#7d5f28"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
/* the ink layer: the mask filled with ink (gold with its sheen), at w × h px */
async function inkLayer(maskBuf, ink, w, h) {
  const a = await sharp(maskBuf).resize(w, h, { fit: "fill" }).extractChannel(3).raw().toBuffer();
  const fill = ink === "GOLD" ? await sharp(await goldTexture(w, h, 35)).removeAlpha().raw().toBuffer()
    : await sharp({ create: { width: w, height: h, channels: 3, background: { r: 24, g: 22, b: 20 } } }).raw().toBuffer();
  const out = Buffer.alloc(w * h * 4), op = ink === "GOLD" ? 1 : .92;
  for (let i = 0; i < w * h; i++) { out[i * 4] = fill[i * 3]; out[i * 4 + 1] = fill[i * 3 + 1]; out[i * 4 + 2] = fill[i * 3 + 2]; out[i * 4 + 3] = Math.round(a[i] * op); }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/* the product photo with the design printed in its fixed place. No mask (artwork awaiting manual
   review): the photo with the print area outlined, never an invented logo. */
const PHOTO_DIRS = [path.resolve(import.meta.dirname, "../../frontend/dist/assets"), path.resolve(import.meta.dirname, "../../frontend/public/assets")];
export async function previewImage(pl, maskBuf, ink, ar, size = 900) {
  const file = PHOTO_DIRS.map(d => path.join(d, pl.photo + ".webp")).find(existsSync);
  if (!file) throw new Error("Product photo missing");
  const base = await sharp(file).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const f = fitted(pl, ar), w = Math.max(2, Math.round(f.bw * size)), h = Math.max(2, Math.round(f.bh * size));
  let layer;
  if (maskBuf) layer = await inkLayer(maskBuf, ink, w, h);
  else {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="3" fill="none" stroke="${ink === "GOLD" ? "#b08d48" : "#333"}" stroke-width="2" stroke-dasharray="6 4"/></svg>`;
    layer = await sharp(Buffer.from(svg)).png().toBuffer();
  }
  const rot = await sharp(layer).rotate(pl.rot, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const m = await sharp(rot).metadata();
  return sharp(base).composite([{ input: rot, left: Math.round(pl.cx * size - m.width / 2), top: Math.round(pl.cy * size - m.height / 2) }]).png({ compressionLevel: 8 }).toBuffer();
}

/* ---------- the whole upload: keep the original, make a raster, extract the logo ---------- */
/* One logo needs a lot of memory for a moment and a processor for itself, so logos are prepared one after the other. */
const inLine = queue({ atOnce: 1, waiting: +(process.env.ARTWORK_WAITING || 8) });
/* returns { status, note, pages, page, width, height } and writes the files */
export const processArtwork = (...a) => inLine(() => prepare(...a));
async function prepare(id, buf, ext, page = 1) {
  const dir = path.join(ART_DIR, id); mkdirSync(dir, { recursive: true });
  /* an SVG is cleaned before anything is kept, so even the production download holds no scripts or links */
  if (ext === "svg") buf = Buffer.from(sanitizeSvg(buf.toString("utf8")), "utf8");
  const orig = path.join(dir, `original.${ext}`);
  if (!existsSync(orig)) writeFileSync(orig, buf);
  let raster, pages = 1, note = "";
  if (ext === "pdf") {
    try { pages = await pdfPages(buf); } catch { return { status: "FAILED", note: "This PDF couldn't be opened. Please check the file or export it again.", pages: 1, page: 1 }; }
    page = Math.min(Math.max(1, page), pages);
    try { raster = await renderPdfPage(buf, page); } catch { return { status: "FAILED", note: "This PDF page couldn't be drawn. Please export the logo again as PDF or PNG.", pages, page }; }
  } else if (ext === "cdr") {
    try { raster = await renderCdr(orig, path.join(dir, "render.png")); }
    catch { return { status: "MANUAL", note: "We've kept your CorelDRAW file. It couldn't be converted automatically, so our team will check the artwork before printing. For an instant preview, upload a PDF export of the logo.", pages: 1, page: 1 }; }
  } else if (ext === "svg") {
    raster = await sharp(buf, { density: 300, limitInputPixels: 1e8 }).resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: false }).png().toBuffer();
  } else raster = buf;
  writeFileSync(path.join(dir, "render.png"), await sharp(raster, { limitInputPixels: 1e8 }).png().toBuffer());
  const r = await extract(raster);
  writeFileSync(path.join(dir, "clean.png"), r.clean); writeFileSync(path.join(dir, "mask.png"), r.mask);
  return { status: "READY", note: r.note || note, pages, page, width: r.width, height: r.height };
}

/* ---------- production downloads for the admin ---------- */
/* A light logo (white or near white where it is solid) needs a dark background to be seen at all:
   the preview puts it on black, and a white-on-black proof PDF is offered. The production files stay transparent. */
export async function isLightArt(cleanBuf) {
  const { data, info } = await sharp(cleanBuf).resize({ width: 96, height: 96, fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let w = 0, l = 0;
  for (let i = 0; i < info.width * info.height; i++) { const a = data[i * 4 + 3] / 255; if (a < .5) continue; w += a; l += a * (.299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2]); }
  return w > 0 && l / w > 215;
}
const MM_PT = 72 / 25.4;
/* a PDF page exactly the printed size, holding the artwork (transparent PNG, 600 dpi) and nothing else:
   no product photo, border or watermark. proof: white artwork on a black page with a 4 mm margin, for checking only. */
export async function printPdf(maskBuf, ink, wMm, hMm, { proof = false, title = "PAPYRON print file" } = {}) {
  const { default: PDFDocument } = await import("pdfkit");
  const png = proof ? await printFileRgb(maskBuf, [255, 255, 255], wMm) : await printFile(maskBuf, ink, wMm);
  const m = proof ? 4 : 0, W = (wMm + 2 * m) * MM_PT, H = (hMm + 2 * m) * MM_PT;
  const doc = new PDFDocument({ size: [W, H], margin: 0, info: { Title: title, Producer: "PAPYRON" } }), out = [];
  doc.on("data", b => out.push(b));
  const done = new Promise(ok => doc.on("end", ok));
  if (proof) doc.rect(0, 0, W, H).fill("#000000");
  doc.image(png, m * MM_PT, m * MM_PT, { width: wMm * MM_PT, height: hMm * MM_PT });
  doc.end(); await done;
  return Buffer.concat(out);
}
async function printFileRgb(maskBuf, [r, g, b], wMm) {
  const px = Math.max(64, Math.round(wMm / 25.4 * 600));
  const m = await sharp(maskBuf).resize({ width: px }).extractChannel(3).toBuffer();
  const meta = await sharp(m).metadata();
  return sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: { r, g, b } } }).joinChannel(m).png().toBuffer();
}
