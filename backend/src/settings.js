// Store settings kept in the Setting table, their defaults, and the secret-box used for the
// SMTP password. Nothing here is invented business data: empty values stay empty until the
// owner fills them in (GSTIN, bank details, social links, ...).
import crypto from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { db, getSetting, isProd, setSetting } from "./core.js";
import { DEFAULT_DAYS } from "./deliveryDate.js";
import { DEFAULT_NCR_CITIES } from "./zones.js";

/* ---------- secret box (AES-256-GCM, key from SETTINGS_KEY) ---------- */
function keyBytes() {
  let k = process.env.SETTINGS_KEY || "";
  if (!k) {
    if (isProd) throw new Error("SETTINGS_KEY is not set on the server");
    /* development: create one once and keep it in the git-ignored .env so stored secrets survive restarts */
    k = crypto.randomBytes(32).toString("hex");
    const env = path.resolve(import.meta.dirname, "../.env");
    try { if (!/^SETTINGS_KEY=/m.test(readFileSync(env, "utf8"))) appendFileSync(env, `\n# Encrypts secrets stored in the database (SMTP password). Keep it safe; changing it voids saved secrets.\nSETTINGS_KEY=${k}\n`); } catch { /* no .env: key lives for this run only */ }
    process.env.SETTINGS_KEY = k;
  }
  return crypto.createHash("sha256").update(k).digest();
}
export function seal(plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyBytes(), iv);
  const enc = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}
export function open(box) {
  if (!box) return "";
  try {
    const [, iv, tag, enc] = box.split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", keyBytes(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
  } catch { return ""; }   /* key changed: treat as not set */
}

/* ---------- defaults ---------- */
export const DEFAULT_THEME = {
  primary: "#184735", primaryDark: "#0f3326", secondary: "#cfe6dc", accent: "#c9a24a",
  background: "#ffffff", surface: "#f6fafc", text: "#15241e", buttonText: "#ffffff",
  headingFont: "serif", buttonStyle: "rounded",
};
/* the company's GSTIN (owner, 24 Dec 2026): on every invoice, unless Admin → Settings holds another one */
export const SELLER_GSTIN = "06ABSFS9754Q1ZU";
export const DEFAULTS = {
  business: { legalName: "", brand: "", address: "", phone: "", email: "", gstin: "", state: "", stateCode: "",
    whatsapp: "", supportEmail: "", supportPhone: "", supportHours: "", social: { instagram: "", facebook: "", youtube: "", linkedin: "", x: "" } },
  theme: DEFAULT_THEME,
  brand: { logoUrl: "", faviconUrl: "" },
  shipping: { mode: "MANUAL", fixedPaise: 0, freeAbovePaise: 0, manualAbovePaise: 0, locations: [], ncrCities: DEFAULT_NCR_CITIES, couriers: [], days: DEFAULT_DAYS, note: "" },
  invoice: { logoUrl: "", legalName: "", address: "", gstin: "", prefix: "", terms: "", bankDetails: "Name: [Bank name]\nBranch: [Branch]\nAcc. Number: [Account number]\nIFSC: [IFSC code]", footer: "", signatureUrl: "" },
  smtp: { enabled: false, host: "", port: 587, encryption: "STARTTLS", user: "", pass: "", fromName: "", fromEmail: "", replyTo: "",
    infoEmail: "", infoPass: "", teamEmail: "",   /* second mailbox on the same server, and where the shop's own alerts go */
    lastTestAt: null, lastTestOk: null, lastTestError: "", lastSuccessAt: null },
  /* which emails go out (Admin → Settings → Email & SMTP). Login codes and messages an admin sends by hand are always on. */
  /* Admin → Settings → Search & Google. feed: the Google product list, off until the owner decides on it. indexNow: tell Bing about changed pages (indexNow.js) */
  seo: { homeTitle: "", homeDescription: "", google: "", bing: "", ga: "", feed: false, indexNow: true },
  emails: { order_confirmed: true, order_in_progress: true, order_out_for_delivery: true, order_delivered: true, order_updates: true, admin_orders: true },
};
export async function get(key) {
  const v = await getSetting(key);
  const d = DEFAULTS[key];
  if (!d) return v;
  return { ...d, ...(v || {}), ...(d.social ? { social: { ...d.social, ...(v?.social || {}) } } : {}) };
}
export const put = setSetting;

/* shipping: shipping note used to live under "orders" — keep it readable */
export async function shippingSettings() {
  const s = await get("shipping");
  if (!s.note) s.note = (await getSetting("orders"))?.shippingNote || "";
  return s;
}

/* WCAG contrast ratio between two #rrggbb colours */
const lum = hex => {
  const n = hex.replace("#", ""), c = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
};
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
export function themeProblems(t) {
  const out = [];
  const chk = (fg, bg, what, min = 4.5) => { const r = contrast(fg, bg); if (r < min) out.push(`${what}: contrast ${r.toFixed(2)}:1 (needs ${min}:1)`); };
  chk(t.buttonText, t.primary, "Button text on the primary colour");
  chk(t.text, t.background, "Body text on the background");
  chk(t.text, t.surface, "Body text on the light surface colour");
  chk(t.primary, t.background, "Primary colour links on the background", 3);
  return out;
}

/* public site information (no secrets, no internal settings) */
export async function publicSite() {
  const [b, theme, brand, ship, seo] = await Promise.all([get("business"), get("theme"), get("brand"), shippingSettings(), get("seo")]);
  return {
    business: { name: b.brand || b.legalName, legalName: b.legalName, phone: b.phone, email: b.email, address: b.address, whatsapp: b.whatsapp,
      supportEmail: b.supportEmail, supportPhone: b.supportPhone, supportHours: b.supportHours, social: b.social },
    ga: process.env.NO_INDEX === "1" || !isProd ? "" : seo.ga || "",   // a test copy never counts visits
    theme, logoUrl: brand.logoUrl, faviconUrl: brand.faviconUrl, logoOpaque: brand.logoOpaque,
    shipping: { mode: ship.mode, fixed: ship.fixedPaise / 100, freeAbove: ship.freeAbovePaise / 100, manualAbove: ship.manualAbovePaise / 100,
      locations: ship.locations, days: ship.days, note: ship.note, couriers: (ship.couriers || []).map(c => ({ name: c.name, trackingUrl: c.trackingUrl })) },
  };
}
export { db };
