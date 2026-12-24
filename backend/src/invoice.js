// Invoices: sequential numbers per financial year, an immutable snapshot plus the PDF bytes
// stored at issue time (later settings or product edits never change an issued invoice),
// and a preview that renders the same layout without taking a number.
// GST is itemised only when the owner configured a GST rate for every line — never guessed.
import PDFDocument from "pdfkit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { DATA_DIR, db, finYear, getSetting, nextNumber } from "./core.js";
import { foldFreight, roundOffOf } from "./freight.js";
import { get, SELLER_GSTIN } from "./settings.js";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const r2 = n => Math.round(n);   // paise
function taxOf(line, sameState) {
  const gross = line.lineTotalPaise, rate = line.gstRatePct;
  if (rate == null || line.pricesIncludeGst == null) return { taxable: null, cgst: null, sgst: null, igst: null, total: gross, known: false };
  const taxable = line.pricesIncludeGst ? r2(gross / (1 + rate / 100)) : gross;
  const tax = line.pricesIncludeGst ? gross - taxable : r2(gross * rate / 100);
  return sameState ? { taxable, cgst: r2(tax / 2), sgst: tax - r2(tax / 2), igst: 0, total: taxable + tax, known: true }
    : { taxable, cgst: 0, sgst: 0, igst: tax, total: taxable + tax, known: true };
}

/* seller block: invoice settings first, business details as fallback */
async function sellerOf(tx = db) {
  const read = async k => JSON.parse((await tx.setting.findUnique({ where: { key: k } }))?.value || "null");
  const business = { ...(await read("business") || {}) }, inv = { ...(await get("invoice")), ...(await read("invoice") || {}) };
  const orders = await read("orders") || {};
  return {
    seller: { ...business, legalName: inv.legalName || business.legalName || "", address: inv.address || business.address || "", gstin: inv.gstin || business.gstin || SELLER_GSTIN },
    prefix: inv.prefix || orders.invoicePrefix || "INV",
    print: { logoUrl: inv.logoUrl, signatureUrl: inv.signatureUrl, terms: inv.terms, bankDetails: inv.bankDetails, footer: inv.footer },
  };
}

/* freight is inside the line prices and delivery is shown as free (owner, 24 Dec 2026); freightInside keeps the amount on record */
export function buildSnapshot(raw, seller, print, paidPaise = 0) {
  const order = foldFreight(raw);
  const ship = JSON.parse(order.shippingAddress), bill = JSON.parse(order.billingAddress);
  const sameState = !!seller.state && (bill.state || "").trim().toLowerCase() === seller.state.trim().toLowerCase();
  const lines = order.items.map(i => ({ name: i.productName, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty,
    unitPaise: i.unitPricePaise, hsn: i.hsnCode, gstRatePct: i.gstRatePct, sample: i.priceIsSample, ...taxOf(i, sameState) }));
  const allKnown = lines.every(l => l.known);
  const sum = k => lines.reduce((s, l) => s + (l[k] || 0), 0);
  const roundOff = roundOffOf(order);
  const extra = order.totalPaise - (order.subtotalPaise - order.discountPaise + order.shippingPaise + order.taxAddedPaise) - roundOff;
  return {
    seller, print, buyer: { email: order.email, name: order.customerName, phone: order.customerPhone, company: order.customerCompany, gstin: order.customerGstin, billing: bill, shipping: ship },
    orderNumber: order.number, orderDate: order.placedAt, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
    lines, taxItemised: allKnown, sameState, pieces: lines.reduce((s, l) => s + l.qty, 0),
    totals: { products: order.subtotalPaise, discount: order.discountPaise, taxable: allKnown ? sum("taxable") : null, cgst: allKnown ? sum("cgst") : null, sgst: allKnown ? sum("sgst") : null, igst: allKnown ? sum("igst") : null,
      shipping: order.shippingPaise, extra, roundOff, grand: order.totalPaise, paid: paidPaise, due: Math.max(0, order.totalPaise - paidPaise) },
    containsSample: order.containsSample, deliveryFree: order.deliveryFree, freightInside: order.deliveryFree ? raw.shippingPaise : 0,
  };
}

async function paidNet(tx, orderId) {
  const ps = await tx.payment.findMany({ where: { orderId } });
  return ps.filter(p => p.kind === "PAYMENT" && p.status === "PAID").reduce((s, p) => s + p.amountPaise, 0) - ps.filter(p => p.kind === "REFUND").reduce((s, p) => s + p.amountPaise, 0);
}

export async function issueInvoice(orderId) {
  const inv = await db.$transaction(async tx => {
    const ex = await tx.invoice.findUnique({ where: { orderId } });
    if (ex) return ex;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    const { seller, prefix, print } = await sellerOf(tx);
    const fy = finYear();
    const n = await nextNumber(tx, `invoice-${fy}`);
    return tx.invoice.create({ data: { orderId, number: `${prefix}/${fy}/${String(n).padStart(4, "0")}`, snapshot: JSON.stringify(buildSnapshot(order, seller, print, await paidNet(tx, orderId))) } });
  });
  if (!inv.pdf) { const pdf = await renderPdf(inv); return db.invoice.update({ where: { id: inv.id }, data: { pdf } }); }
  return inv;
}

/* the stored PDF (exactly as issued); older invoices without one are rendered from their snapshot and stored */
export async function invoicePdf(invoice) {
  if (invoice.pdf) return Buffer.from(invoice.pdf);
  const pdf = await renderPdf(invoice);
  await db.invoice.update({ where: { id: invoice.id }, data: { pdf } });
  return pdf;
}
export async function previewPdf(orderId) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  const { seller, print } = await sellerOf();
  return renderPdf({ number: "PREVIEW", issuedAt: new Date(), snapshot: JSON.stringify(buildSnapshot(order, seller, print, await paidNet(db, orderId))) }, true);
}

/* ---------- the PDF ----------
   Laid out like the tax invoice the owner already uses (24 Dec 2026): blue ruled boxes, customer details on the left,
   invoice details on the right, item table, totals, amount in words, bank details, terms and a signature box.
   Left out on purpose: the per-piece rate (owner, 19 Dec 2026) and the e-invoice IRN / QR, which only the
   government's e-invoice portal can issue. Bank details, terms and GSTIN come from Admin → Settings, never from here. */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const BLUE = "#0070c0", TINT = "#e8f2fc", INK = "#111111", MUT = "#555555";
const num = p => p == null ? "—" : (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const localFile = url => { if (!url?.startsWith("/uploads/")) return null; const f = path.join(UPLOAD_DIR, path.basename(url)); return existsSync(f) && /\.(png|jpe?g)$/i.test(f) ? f : null; };
const day = d => new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "-");

/* GST state codes (the first two digits of a GSTIN) */
const STATE_CODES = { "jammu and kashmir": "01", "himachal pradesh": "02", punjab: "03", chandigarh: "04", uttarakhand: "05", haryana: "06", delhi: "07", "new delhi": "07", rajasthan: "08", "uttar pradesh": "09",
  bihar: "10", sikkim: "11", "arunachal pradesh": "12", nagaland: "13", manipur: "14", mizoram: "15", tripura: "16", meghalaya: "17", assam: "18", "west bengal": "19", jharkhand: "20", odisha: "21", chhattisgarh: "22",
  "madhya pradesh": "23", gujarat: "24", "dadra and nagar haveli and daman and diu": "26", maharashtra: "27", karnataka: "29", goa: "30", lakshadweep: "31", kerala: "32", "tamil nadu": "33", puducherry: "34",
  "andaman and nicobar islands": "35", telangana: "36", "andhra pradesh": "37", ladakh: "38" };
const placeOfSupply = state => { const c = STATE_CODES[(state || "").trim().toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ")]; return state ? `${state}${c ? ` ( ${c} )` : ""}` : "—"; };

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = n => n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
function inWords(n) {
  if (!n) return "Zero";
  const out = [], crore = Math.floor(n / 1e7), lakh = Math.floor(n / 1e5) % 100, thousand = Math.floor(n / 1000) % 100, hundred = Math.floor(n / 100) % 10, rest = n % 100;
  if (crore) out.push(inWords(crore), "Crore");
  if (lakh) out.push(below100(lakh), "Lakh");
  if (thousand) out.push(below100(thousand), "Thousand");
  if (hundred) out.push(ONES[hundred], "Hundred");
  if (rest) out.push(out.length ? "and" : "", below100(rest));
  return out.filter(Boolean).join(" ");
}
export function rupeesInWords(paise) {
  const r = Math.floor(paise / 100), p = paise % 100;
  return `${inWords(r)} ${r === 1 ? "Rupee" : "Rupees"}${p ? ` and ${below100(p)} Paise` : ""} Only`.toUpperCase();
}

export function renderPdf(invoice, preview = false) {
  const s = JSON.parse(invoice.snapshot), pr = s.print || {}, t = s.totals;
  const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, info: { Title: preview ? "Invoice preview" : `Invoice ${invoice.number}` } });
  const chunks = []; doc.on("data", c => chunks.push(c));
  const done = new Promise((ok, no) => { doc.on("end", () => ok(Buffer.concat(chunks))); doc.on("error", no); });
  doc.registerFont("R", path.join(ASSETS, "inter-400.woff")).registerFont("B", path.join(ASSETS, "inter-600.woff"));

  const L = 31, R = 564, W = R - L, BOTTOM = 802;
  const font = (f, size, colour = INK) => doc.font(f).fontSize(size).fillColor(colour);
  /* text at a fixed place; never starts a new page by itself */
  const put = (str, x, y, w, o = {}) => doc.text(String(str), x, y, { width: w, lineGap: 0.5, ...o });
  const high = (str, w) => doc.heightOfString(String(str), { width: w, lineGap: 0.5 });
  const line = (x1, y1, x2, y2) => doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(1).strokeColor(BLUE).stroke();
  const box = (x, y, w, h) => doc.rect(x, y, w, h).lineWidth(1).strokeColor(BLUE).stroke();
  const tint = (x, y, w, h) => doc.rect(x, y, w, h).fill(TINT);

  /* ----- seller, top left; brand, top right ----- */
  font("B", 17); put((s.seller.legalName || "").toUpperCase(), L, 30, 300);
  let y = doc.y + 4;
  font("R", 8.5); put(s.seller.address || "", L, y, 250); y = doc.y + 3;
  for (const [k, v] of [["Phone", s.seller.phone], ["Email", s.seller.email]]) if (v) {
    font("B", 8); put(k, L, y, 34); font("R", 8.5); put(`: ${v}`, L + 32, y - 0.4, 250); y += 13;
  }
  const own = localFile(pr.logoUrl), mark = path.join(ASSETS, "invoice-logo.png");
  try { doc.image(own || mark, R - 205, 34, { fit: [205, 70], align: "right" }); }
  catch { font("B", 18, BLUE); put("PAPYRON", R - 160, 40, 160, { align: "right" }); }
  y = Math.max(y + 6, 130);

  /* ----- GSTIN / title bar ----- */
  box(L, y, W, 21);
  font("B", 9.5); put("GSTIN :", L + 5, y + 5, 45); font("R", 10); put(s.seller.gstin || SELLER_GSTIN, L + 48, y + 4.6, 150);
  font("B", 13.5, BLUE); put("TAX INVOICE", L + 190, y + 2.6, W - 380, { align: "center" });
  font("B", 7.5); put("ORIGINAL FOR RECIPIENT", R - 175, y + 6.6, 170, { align: "right" });
  y += 21;

  /* ----- customer (left) and invoice details (right) ----- */
  const MID = L + 214, top = y;
  font("B", 7.8); put("Customer Detail", L, y + 4, MID - L, { align: "center" }); line(L, y + 15, MID, y + 15);
  const b = s.buyer.billing, d = s.buyer.shipping;
  const place = a => `${[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}\n${a.city}, ${a.state} - ${a.pincode}`;
  const who = a => a.company ? `${a.company}${a.name && a.name !== a.company ? ` (${a.name})` : ""}` : a.name || s.buyer.name;
  const pairs = (rows, x, y0, kw, vw) => { let yy = y0; for (const [k, v, bold] of rows) {
    font("B", 8); const hk = high(k, kw - 4); put(k, x, yy, kw - 4);
    font(bold ? "B" : "R", 8.2); const hv = high(v || "-", vw); put(v || "-", x + kw, yy, vw); yy += Math.max(hk, hv) + 4; } return yy; };
  const gstin = (s.buyer.gstin || "").toUpperCase();
  /* one customer section (owner, 24 Dec 2026); a different delivery address is an extra row in it */
  const sameAddr = `${who(b)}\n${place(b)}`.toLowerCase() === `${who(d)}\n${place(d)}`.toLowerCase();
  const yl = pairs([["M/S", who(b)], ["Address", place(b)], ["Phone", d.phone || b.phone || s.buyer.phone], ["Email", s.buyer.email],
    ...(gstin ? [["GSTIN", gstin], ["PAN", gstin.slice(2, 12)]] : [["GSTIN", "-"]]), ["Place of Supply", placeOfSupply(b.state)], ...(sameAddr ? [] : [["Deliver To", `${who(d)}\n${place(d)}`]])], L + 5, y + 19, 46, MID - L - 56);
  const x2 = MID + 5, vw = R - x2 - 80;
  const paid = { PAID: "Paid", UNPAID: "Unpaid", PENDING: "Unpaid", REFUNDED: "Refunded" }[s.paymentStatus] || s.paymentStatus;
  const method = { COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer", ONLINE: "Online" }[s.paymentMethod] || String(s.paymentMethod || "").replace(/_/g, " ");
  const yr = pairs([["Invoice No.", preview ? "Preview — not issued" : invoice.number, true], ["Invoice Date", day(invoice.issuedAt)], ["Order No.", s.orderNumber], ["Order Date", day(s.orderDate)],
    ["Payment", [method, paid].filter(Boolean).join(" · ")]], x2, y + 5, 76, vw);
  y = Math.max(yl, yr) + 3;
  box(L, top, W, y - top); line(MID, top, MID, y);
  y += 11;

  /* ----- item table: columns depend on IGST (other state) or CGST + SGST (same state) ----- */
  const same = s.sameState, taxes = same ? [["CGST", "cgst"], ["SGST", "sgst"]] : [["IGST", "igst"]];
  const widths = same ? [22, 0, 50, 56, 60, 28, 48, 28, 48, 62] : [22, 0, 56, 62, 72, 32, 58, 72];
  widths[1] = W - widths.reduce((a, c) => a + c, 0);
  const xs = widths.reduce((a, w) => [...a, a.at(-1) + w], [L]);          /* column edges */
  const last = widths.length - 1, HEAD = 31, TOTAL = 17;
  const edges = xs.slice(1, -1);
  const pct = n => n == null ? "—" : Number(n).toFixed(2);
  const cell = (k, str, yy, align = "right") => put(str, xs[k] + 2, yy, widths[k] - 4, { align });
  const head = yy => {
    tint(L, yy, W, HEAD); font("B", 7.2);
    const mid = (k, str) => put(str, xs[k] + 1, yy + 11, widths[k] - 2, { align: "center" });
    put("Sr.", xs[0], yy + 6.5, widths[0], { align: "center" }); put("No.", xs[0], yy + 15.5, widths[0], { align: "center" }); mid(1, "Name of Product / Service"); mid(2, "HSN / SAC"); mid(3, "Qty"); mid(4, "Taxable Value"); mid(last, "Total");
    taxes.forEach(([name], i) => { const k = 5 + i * 2;
      put(name, xs[k], yy + 3.5, widths[k] + widths[k + 1], { align: "center" }); put("%", xs[k], yy + 19, widths[k], { align: "center" }); put("Amount", xs[k + 1], yy + 19, widths[k + 1], { align: "center" }); });
  };
  /* draw the ruled frame for one page's part of the table */
  const frame = (y0, y1) => {
    box(L, y0, W, y1 - y0); line(L, y0 + HEAD, R, y0 + HEAD);
    const inner = taxes.map((_, i) => xs[6 + i * 2]);                       /* the % | Amount lines start under the tax name */
    edges.forEach(x => line(x, y0 + (inner.includes(x) ? 15.5 : 0), x, y1));
    taxes.forEach((_, i) => line(xs[5 + i * 2], y0 + 15.5, xs[7 + i * 2], y0 + 15.5));
  };
  const rows = s.lines.map(l => {
    const name = `${l.name} — ${l.size && l.size !== "One size" ? `${l.size}, ` : ""}${l.colour}${l.custom ? ", with logo" : ""}${l.sample ? " (SAMPLE price)" : ""}`;
    font("B", 8); const hn = high(name, widths[1] - 6); font("R", 7); return { l, name, hn, h: hn + high(`SKU ${l.sku}`, widths[1] - 6) + 6 };
  });

  /* ----- closing block: measured first, so the table knows where to stop ----- */
  const FM = L + 320, lw = FM - L, rw = R - FM;
  const sums = [...(s.taxItemised ? [["Taxable Amount", t.taxable], ...taxes.map(([n, k]) => [`Add : ${n}`, t[k]]), ["Total Tax", (t.cgst || 0) + (t.sgst || 0) + (t.igst || 0)]] : [["Products", t.products]]),
    ...(t.discount ? [["Discount", -t.discount]] : []), [s.deliveryFree ? "Delivery" : "Freight", s.deliveryFree ? "FREE" : t.shipping], ...(t.extra ? [["Other Charges", t.extra]] : []), ...(t.roundOff ? [["Round off Amount", t.roundOff]] : []),
    [s.taxItemised ? "Total Amount After Tax" : "Total Amount", t.grand, true], ...(t.paid ? [["Amount Paid", t.paid], ["Balance Due", t.due]] : [])];
  const words = rupeesInWords(t.grand);
  /* a line still holding its [placeholder] shows only in the preview, never on an issued invoice */
  const bank = (pr.bankDetails || "").split("\n").map(x => x.trim()).filter(x => x && (preview || !/\[[^\]]*\]/.test(x))).map(x => { const m = x.match(/^([^:]{1,24}):\s*(.+)$/); return m ? [m[1].trim(), m[2]] : ["", x]; });
  const notes = [];
  if (!s.taxItemised) notes.push("GST is not itemised on this invoice because a GST rate has not been configured for every item. Prices marked as including GST are shown as charged.");
  if (s.containsSample) notes.push("Items marked SAMPLE carry sample prices pending confirmation by the seller.");
  const terms = [pr.terms, notes.join("\n")].filter(Boolean).join("\n");
  font("R", 7.8);
  const hWords = high(words, lw - 20) + 14;
  const bankRow = ([k, v]) => Math.max(high(v, k ? lw - 100 : lw - 16), 10) + 4;
  const hBank = bank.length ? bank.reduce((a, r) => a + bankRow(r), 0) + 8 : 0;
  font("R", 7.5); const hTerms = terms ? high(terms, lw - 10) + 8 : 0;
  const BAR = 15, SUM = 15.5, SIGN = 54;
  const hl = BAR + hWords + (hBank ? BAR + hBank : 0) + (hTerms ? BAR + hTerms : 0);
  const hr = sums.length * SUM + 13 + 32 + SIGN + BAR;
  const hEnd = Math.max(hl, hr), GAP = 11;

  /* ----- fill the pages ----- */
  const need = HEAD + 4, fullEnd = BOTTOM, lastEnd = BOTTOM - hEnd - GAP - TOTAL;
  let i = 0;
  for (;;) {
    const y0 = y; let yy = y0 + need, n = i;
    const sumTo = k => rows.slice(i, k).reduce((a, r) => a + r.h, 0);
    const fitsLast = yy + sumTo(rows.length) <= lastEnd;
    if (fitsLast) n = rows.length;
    else { while (n < rows.length && yy + sumTo(n + 1) <= fullEnd - 14) n++; if (n === rows.length && n - i > 1) n--; if (n === i) n = i + 1; }
    const y1 = fitsLast ? lastEnd : fullEnd - 14;
    [4, last].forEach(k => tint(xs[k], y0 + HEAD, widths[k], y1 - y0 - HEAD));
    head(y0);
    for (; i < n; i++) {
      const { l, name, hn, h } = rows[i];
      font("R", 8); cell(0, i + 1, yy, "center"); cell(2, l.hsn || "-", yy, "center"); cell(3, `${l.qty.toLocaleString("en-IN")} PCS`, yy, "center");
      cell(4, l.known ? num(l.taxable) : "—", yy); cell(last, num(l.total), yy);
      taxes.forEach(([, k], j) => { cell(5 + j * 2, l.known ? pct(same ? l.gstRatePct / 2 : l.gstRatePct) : "—", yy, "center"); cell(6 + j * 2, l.known ? num(l[k]) : "—", yy); });
      font("B", 8); put(name, xs[1] + 3, yy, widths[1] - 6); font("R", 7, MUT); put(`SKU ${l.sku}`, xs[1] + 3, yy + hn + 0.5, widths[1] - 6);
      yy += h;
    }
    frame(y0, y1);
    if (fitsLast) { y = y1; break; }
    font("R", 7.5, MUT); put("Continued on the next page", L, fullEnd - 10, W, { align: "right" });
    doc.addPage(); y = 44;
    font("B", 9); put(preview ? "Invoice preview" : `Invoice ${invoice.number}`, L, 28, 300); font("R", 8, MUT); put(`Order ${s.orderNumber}`, R - 200, 28.5, 200, { align: "right" });
  }

  /* total row */
  tint(L, y, W, TOTAL); font("B", 8.2); const ty = y + 4;
  put("Total", L, ty, xs[2] - L - 4, { align: "right" }); cell(3, `${(s.pieces ?? s.lines.reduce((a, l) => a + l.qty, 0)).toLocaleString("en-IN")} PCS`, ty, "center");
  cell(4, s.taxItemised ? num(t.taxable) : "—", ty); taxes.forEach(([, k], j) => cell(6 + j * 2, s.taxItemised ? num(t[k]) : "—", ty));
  cell(last, num(s.lines.reduce((a, l) => a + l.total, 0)), ty);
  box(L, y, W, TOTAL); edges.filter(x => x !== xs[1]).forEach(x => line(x, y, x, y + TOTAL));
  y += TOTAL + GAP;

  /* left: words, bank, terms */
  const e0 = y; let yy = y;
  const bar = title => { font("B", 8.2); put(title, L, yy + 3, lw, { align: "center" }); line(L, yy + BAR, FM, yy + BAR); if (yy > e0) line(L, yy, FM, yy); yy += BAR; };
  bar("Total in words"); font("R", 7.8); put(words, L + 10, yy + 7, lw - 20, { align: "center" }); yy += hWords;
  if (hBank) { bar("Bank Details"); yy += 5; for (const r of bank) { const h = bankRow(r); font("R", 7.8); if (r[0]) { put(r[0], L + 8, yy, 88); put(r[1], L + 92, yy, lw - 100); } else put(r[1], L + 8, yy, lw - 16); yy += h; } yy += 3; }
  if (hTerms) { bar(pr.terms ? "Terms and Conditions" : "Notes"); font("R", 7.5); put(terms, L + 5, yy + 4, lw - 10); yy += hTerms; }
  if (yy < e0 + hEnd - 1 && !hTerms) line(L, yy, FM, yy);

  /* right: totals, certificate, signature */
  let ry = e0;
  sums.forEach(([,, big], j) => { if (j % 2 === 0 || big) tint(FM, e0 + j * SUM, rw, SUM); });
  sums.forEach(([k, v, big]) => { font("B", 7.8); put(k, FM + 5, ry + 3.6, 120); font("B", big ? 10 : 8); put(typeof v === "string" ? v : `${big ? "₹" : ""}${num(v)}`, FM + 100, ry + (big ? 2 : 3.4), rw - 105, { align: "right" }); ry += SUM; line(FM, ry, R, ry); });
  font("B", 7); put("(E & O.E.)", FM, ry + 2.6, rw - 5, { align: "right" }); ry += 13; line(FM, ry, R, ry);
  font("B", 6.2); put("Certified that the particulars given above are true and correct.", FM, ry + 4, rw, { align: "center" });
  font("B", 8.4); put(`For ${(s.seller.legalName || "").toUpperCase()}`, FM + 3, ry + 16, rw - 6, { align: "center" }); ry += 32; line(FM, ry, R, ry);
  const signY = e0 + hEnd - BAR, sig = localFile(pr.signatureUrl);
  if (sig) try { doc.image(sig, FM + 30, ry + 4, { fit: [rw - 60, signY - ry - 8], align: "center", valign: "center" }); } catch { /* unreadable image */ }
  line(FM, signY, R, signY); font("B", 6.8); put("Authorised Signatory", FM, signY + 4, rw, { align: "center" });
  box(L, e0, W, hEnd); line(FM, e0, FM, e0 + hEnd);
  font("R", 7.5, MUT); put(pr.footer || "Thank you for your order.", L, BOTTOM + 8, W, { align: "center" });

  /* watermark and page numbers */
  const { count } = doc.bufferedPageRange();
  for (let p = 0; p < count; p++) {
    doc.switchToPage(p);
    if (preview) { doc.save().rotate(-35, { origin: [297, 421] }).fillOpacity(0.1); font("B", 96, BLUE); doc.text("PREVIEW", 0, 370, { width: 595, align: "center", lineBreak: false }).restore(); }
    if (count > 1) { font("R", 7.5, MUT); put(`Page ${p + 1} of ${count}`, R - 80, BOTTOM + 8, 80, { align: "right" }); }
  }
  doc.end();
  return done;
}

/* Public invoice link: the invoice id plus an HMAC signature, so only the exact link opens that one PDF (nothing to guess, nothing stored) */
import crypto from "node:crypto";
import { PUBLIC_URL } from "./core.js";
const linkKey = () => process.env.OTP_SECRET || process.env.SETTINGS_KEY || "";
const linkSig = id => crypto.createHmac("sha256", linkKey()).update(`invoice:${id}`).digest("hex").slice(0, 32);
export const invoiceLink = invoice => invoice && linkKey() ? `${PUBLIC_URL}/api/invoices/${invoice.id}/${linkSig(invoice.id)}/invoice.pdf` : "";
export const invoiceLinkOk = (id, sig) => { const k = linkSig(id), a = Buffer.from(String(sig)), b = Buffer.from(k); return linkKey() && a.length === b.length && crypto.timingSafeEqual(a, b); };
