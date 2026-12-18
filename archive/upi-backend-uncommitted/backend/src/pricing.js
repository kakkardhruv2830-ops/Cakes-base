/* The owner's price list: per-size prices, a logo-print charge per piece and a GST rate.
   Read by the website (GET /api/pricing) and used for every enquiry, order and invoice. */
import { byId, P } from "./catalogue.js";
import { HttpError } from "./http.js";

const getSetting = (db, key, dflt) => { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(key); return r ? JSON.parse(r.value) : dflt; };
const setSetting = (db, key, v) => db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(v));
export { getSetting, setSetting };

export function loadPricing(db) {
  const prices = {};
  for (const r of db.prepare("SELECT product_id, size, paise FROM prices").all()) (prices[r.product_id] ||= {})[r.size] = r.paise;
  return { prices, logoCharge: getSetting(db, "logo_charge", 0), gstRate: getSetting(db, "gst_rate", 0),
    sample: getSetting(db, "sample_prices", true) };
}

/* body: { prices?: { [productId]: { [size]: paise | null } }, logoCharge?, gstRate?, sample? } —
   null clears a size back to the product's SAMPLE "from" price */
export function savePricing(db, body) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Send the prices as JSON.");
  const money = (v, what) => { if (!Number.isInteger(v) || v < 0 || v > 1e9) throw new HttpError(422, `${what} must be a whole number of paise.`); return v; };
  const ops = [];
  for (const [id, sizes] of Object.entries(body.prices || {})) {
    const p = byId(id); if (!p) throw new HttpError(422, `Unknown product "${id}".`);
    for (const [size, v] of Object.entries(sizes || {})) {
      if (!p.sizes.some(([s]) => s === size)) throw new HttpError(422, `${p.name} has no size "${size}".`);
      if (v === null) ops.push(["del", id, size]);
      else { money(v, `${p.name} ${size}`); if (v === 0) throw new HttpError(422, `${p.name} ${size}: price must be above zero.`); ops.push(["set", id, size, v]); }
    }
  }
  if (body.logoCharge !== undefined) money(body.logoCharge, "Logo-print charge");
  if (body.gstRate !== undefined && !(typeof body.gstRate === "number" && body.gstRate >= 0 && body.gstRate <= 28)) throw new HttpError(422, "GST rate must be between 0 and 28 %.");
  db.transaction(() => {
    for (const [op, id, size, v] of ops) {
      if (op === "del") db.prepare("DELETE FROM prices WHERE product_id = ? AND size = ?").run(id, size);
      else db.prepare("INSERT INTO prices (product_id, size, paise) VALUES (?, ?, ?) ON CONFLICT(product_id, size) DO UPDATE SET paise = excluded.paise").run(id, size, v);
    }
    if (body.logoCharge !== undefined) setSetting(db, "logo_charge", body.logoCharge);
    if (body.gstRate !== undefined) setSetting(db, "gst_rate", body.gstRate);
    if (body.sample !== undefined) setSetting(db, "sample_prices", !!body.sample);
  })();
  return loadPricing(db);
}

/* the full table for the inbox editor: every product and size with its current price, and its HSN code */
export const pricingTable = db => {
  const pr = loadPricing(db), hsn = loadHsn(db);
  return { ...pr, products: P.map(p => ({ id: p.id, name: p.name, from: p.from * 100, hsn: hsn[p.id] || "",
    sizes: p.sizes.map(([size]) => ({ size, paise: pr.prices[p.id]?.[size] ?? null })) })) };
};

/* HSN code per product, set by the owner (printed on the tax invoice) */
export const loadHsn = db => getSetting(db, "hsn", {});
export function saveHsn(db, map) {
  if (!map || typeof map !== "object") return;
  const cur = loadHsn(db);
  for (const [id, v] of Object.entries(map)) {
    if (!byId(id)) throw new HttpError(422, `Unknown product "${id}".`);
    const code = String(v ?? "").trim();
    if (code && !/^\d{4,8}$/.test(code)) throw new HttpError(422, `${byId(id).name}: an HSN code is 4 to 8 digits.`);
    if (code) cur[id] = code; else delete cur[id];
  }
  setSetting(db, "hsn", cur);
}

/* the seller details printed on the tax invoice: owner-editable, kept in the database (not in the code) */
export const PROFILE_FIELDS = { legalName: 120, address: 400, contactName: 80, phone: 40, email: 120, gstin: 15,
  bankName: 80, bankBranch: 120, bankAccount: 20, bankIfsc: 11, terms: 1000, prefix: 20 };
export const loadProfile = db => getSetting(db, "invoice_profile", {});
export function saveProfile(db, body, { fy, nextNo } = {}) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Send the invoice details as JSON.");
  const p = { ...loadProfile(db) };
  for (const [k, max] of Object.entries(PROFILE_FIELDS)) if (body[k] !== undefined) p[k] = String(body[k] ?? "").trim().slice(0, max);
  if (p.gstin) p.gstin = p.gstin.toUpperCase();
  if (p.bankIfsc) p.bankIfsc = p.bankIfsc.toUpperCase();
  if (p.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(p.gstin)) throw new HttpError(422, "That GSTIN does not look right (15 characters).");
  if (p.bankIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(p.bankIfsc)) throw new HttpError(422, "An IFSC code is 11 characters, like HDFC0004400.");
  if (p.bankAccount && !/^\d{6,20}$/.test(p.bankAccount)) throw new HttpError(422, "The account number should be digits only.");
  if (p.prefix !== undefined && p.prefix !== "" && !/^[A-Za-z0-9]+(?:[/-][A-Za-z0-9]+)*$/.test(p.prefix)) throw new HttpError(422, "Invoice prefix: letters and numbers, separated by / or -, e.g. SBAI/WEB.");
  db.transaction(() => {
    setSetting(db, "invoice_profile", p);
    if (body.nextNo !== undefined && fy) {
      const n = Number(body.nextNo), key = `invseq|${p.prefix || "SBAI/WEB"}|${fy}`, used = getSetting(db, key, 0);
      if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new HttpError(422, "The next invoice number must be a whole number.");
      if (n <= used) throw new HttpError(422, `Invoice numbers up to ${used} are already used this year; the next can be ${used + 1} or more.`);
      if (n !== nextNo) setSetting(db, key, n - 1);
    }
  })();
  return p;
}
