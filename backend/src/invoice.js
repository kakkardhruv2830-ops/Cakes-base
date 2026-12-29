// Invoices: sequential numbers per financial year, an immutable snapshot plus the PDF bytes
// stored at issue time (later settings or product edits never change an issued invoice),
// and a preview that renders the same layout without taking a number.
// GST is itemised only when the owner configured a GST rate for every line — never guessed.
import PDFDocument from "pdfkit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { DATA_DIR, db, finYear, getSetting, nextNumber, lockOrder, transact } from "./core.js";
import { foldFreight, roundOffOf } from "./freight.js";
import { DEFAULTS, SELLER_GSTIN } from "./settings.js";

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

/* what is printed besides the figures; logo: the invoice's own, else the brand logo, else (blank) the built-in one */
export const printOf = (inv, brand) => ({ logoUrl: inv.logoUrl || brand?.logoUrl || "", signatureUrl: inv.signatureUrl, terms: inv.terms, bankDetails: inv.bankDetails, footer: inv.footer });

/* seller block: invoice settings first, business details as fallback */
async function sellerOf(tx = db) {
  const read = async k => JSON.parse((await tx.setting.findUnique({ where: { key: k } }))?.value || "null");
  const business = { ...(await read("business") || {}) }, inv = { ...DEFAULTS.invoice, ...(await read("invoice") || {}) };
  const orders = await read("orders") || {};
  return {
    seller: { ...business, legalName: inv.legalName || business.legalName || "", address: inv.address || business.address || "", gstin: inv.gstin || business.gstin || SELLER_GSTIN },
    prefix: inv.prefix || orders.invoicePrefix || "INV",
    print: printOf(inv, await read("brand")),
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
  const inv = await transact(async tx => {
    await lockOrder(tx, orderId);          // one invoice per order, and no gaps in the numbers
    const ex = await tx.invoice.findUnique({ where: { orderId } });
    if (ex) return ex;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: { orderBy: { id: "asc" } } } });
    const { seller, prefix, print } = await sellerOf(tx);
    const fy = finYear();
    const n = await nextNumber(tx, `invoice-${fy}`);
    return tx.invoice.create({ data: { orderId, number: `${prefix}/${fy}/${String(n).padStart(4, "0")}`, snapshot: JSON.stringify(buildSnapshot(order, seller, print, await paidNet(tx, orderId))) } });
  });
  await invoicePdf(inv);
  return inv;
}

/* the stored PDF (exactly as issued); older invoices without one are rendered from their snapshot and stored */
export async function invoicePdf(invoice) {
  const kept = await db.invoice.findUnique({ where: { id: invoice.id }, select: { pdf: true } });
  if (kept?.pdf) return Buffer.from(kept.pdf);
  const pdf = await renderPdf(invoice);
  await db.invoice.update({ where: { id: invoice.id }, data: { pdf } });
  return pdf;
}
export async function previewPdf(orderId) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: { orderBy: { id: "asc" } } } });
  const { seller, print } = await sellerOf();
  return renderPdf({ number: "PREVIEW", issuedAt: new Date(), snapshot: JSON.stringify(buildSnapshot(order, seller, print, await paidNet(db, orderId))) }, true);
}

/* ---------- the PDF ----------
   The owner's template 2, "Classic Black Ledger" (25 Dec 2026): black ruled boxes inside a double border, seller and brand on top,
   customer on the left, six invoice details on the right, item table, amount in words, bank details, terms, totals and a signature box.
   Left out on purpose: the per-piece rate (owner, 19 Dec 2026) and the e-invoice IRN / QR, which only the
   government's e-invoice portal can issue. Bank details, terms and GSTIN come from Admin → Settings, never from here. */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const RULE = "#111111", TINT = "#efefef", INK = "#1a1a1a", MUT = "#5f6670", FOOT = "#8a8f96";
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

  const L = 38, R = 557, W = R - L, TOP = 52, END = 806;
  const font = (f, size, colour = INK) => doc.font(f).fontSize(size).fillColor(colour);
  /* text at a fixed place; never starts a new page by itself; returns the y under it */
  const put = (str, x, y, w, o = {}) => { doc.text(String(str), x, y, { width: w, lineGap: 1, ...o }); return doc.y; };
  const high = (str, w) => doc.heightOfString(String(str), { width: w, lineGap: 1 });
  /* one line only: the size goes down a little when a long amount would not fit */
  const fit = (f, size, str, x, y, w, align, colour) => { font(f, size, colour); const k = Math.min(1, w / doc.widthOfString(String(str))); if (k < 1) font(f, size * k * 0.99, colour); put(str, x, y + (size - size * k) / 2, w, { align, lineBreak: false }); };
  const rule = (x1, y1, x2, y2) => doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.7).strokeColor(RULE).stroke();
  const tint = (x, y, w, h) => doc.rect(x, y, w, h).fill(TINT);
  const outline = (y0, y1) => { doc.rect(L, y0, W, y1 - y0).lineWidth(0.9).strokeColor(RULE).stroke(); doc.rect(L - 3, y0 - 3, W + 6, y1 - y0 + 6).lineWidth(0.5).strokeColor(RULE).stroke(); };
  const label = (str, x, y, w = 150) => { font("R", 7.4, MUT); put(str, x, y, w); };
  /* bold label, then its value; returns the y under the last row */
  const pairs = (rows, x, y, kw, vw, gap, colon = "") => { for (const [k, v] of rows) { font("B", 8.2); const a = put(k, x, y, kw - 4); font("R", 8.2); y = Math.max(a, put(`${colon}${v || "-"}`, x + kw, y, vw)) + gap; } return y; };

  /* ----- title, then the seller on the left and the brand on the right ----- */
  font("B", 13); put("TAX INVOICE", L, 28, W, { align: "center" });
  font("R", 7.6); put("ORIGINAL FOR RECIPIENT", R - 160, 33, 160, { align: "right" });
  const MID = L + W * 0.54, name = (s.seller.legalName || "").toUpperCase();
  font("B", 12); let y = put(name, L + 8, TOP + 9, MID - L - 14) + 1;
  font("R", 8.2); y = put(s.seller.address || "", L + 8, y, MID - L - 16) + 4;
  y = pairs([["GSTIN", s.seller.gstin || SELLER_GSTIN], ["Phone", s.seller.phone], ["Email", s.seller.email]].filter(r => r[1]), L + 8, y, 42, MID - L - 58, 2, ": ");
  const y1 = Math.max(TOP + 100, y + 6);
  const own = localFile(pr.logoUrl), mark = path.join(ASSETS, "invoice-logo.png");
  try { doc.image(own || mark, MID + 18, TOP + (y1 - TOP - 60) / 2 - 4, { fit: [R - MID - 36, 60], align: "center", valign: "center" }); }
  catch { font("B", 18); put("PAPYRON", MID, TOP + 38, R - MID, { align: "center" }); }
  rule(L, y1, R, y1);

  /* ----- customer on the left, six invoice details on the right ----- */
  const b = s.buyer.billing, d = s.buyer.shipping;
  const place = a => `${[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}\n${a.city}, ${a.state} - ${a.pincode}`;
  const who = a => a.company ? `${a.company}${a.name && a.name !== a.company ? ` (${a.name})` : ""}` : a.name || s.buyer.name;
  const gstin = (s.buyer.gstin || "").toUpperCase();
  /* one customer section (owner, 24 Dec 2026); a different delivery address is an extra row in it */
  const sameAddr = `${who(b)}\n${place(b)}`.toLowerCase() === `${who(d)}\n${place(d)}`.toLowerCase();
  label("Customer Detail", L + 8, y1 + 6);
  font("B", 10); y = put(who(b) || "-", L + 8, y1 + 18, MID - L - 16) + 3;
  y = pairs([["Address", place(b)], ["Phone", d.phone || b.phone || s.buyer.phone], ["Email", s.buyer.email], ...(gstin ? [["GSTIN", gstin], ["PAN", gstin.slice(2, 12)]] : [["GSTIN", "-"]]),
    ["Place of Supply", placeOfSupply(b.state)], ...(sameAddr ? [] : [["Deliver To", `${who(d)}\n${place(d)}`]])], L + 8, y, 52, MID - L - 68, 2.5);
  const y2 = Math.max(y1 + 128, y + 4);
  const paid = { PAID: "Paid", UNPAID: "Unpaid", PENDING: "Unpaid", PARTIALLY_REFUNDED: "Partly refunded", REFUNDED: "Refunded" }[s.paymentStatus] || s.paymentStatus;
  const method = { COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer", ONLINE: "Online" }[s.paymentMethod] || String(s.paymentMethod || "").replace(/_/g, " ");
  const cw = (R - MID) / 2, ch = (y2 - y1) / 3;
  [["Invoice No.", preview ? "Not issued yet" : invoice.number], ["Invoice Date", day(invoice.issuedAt)], ["Order No.", s.orderNumber], ["Order Date", day(s.orderDate)],
    ["Payment", [method, paid].filter(Boolean).join(" · ")], ["Place of Supply", placeOfSupply(b.state)]].forEach(([k, v], i) => {
    const x = MID + (i % 2) * cw, yy = y1 + Math.floor(i / 2) * ch;
    label(k, x + 7, yy + 7, cw - 12); font("B", 8.4); put(v, x + 7, yy + 19, cw - 12);
    if (i && i % 2 === 0) rule(MID, yy, R, yy);
  });
  rule(MID + cw, y1, MID + cw, y2); rule(MID, TOP, MID, y2);
  y = y2;

  /* ----- item table: IGST for another state, CGST and SGST for the same state ----- */
  const same = s.sameState, taxes = same ? [["CGST", "cgst"], ["SGST", "sgst"]] : [["IGST", "igst"]];
  const widths = same ? [22, 0, 54, 46, 47, 52, 23, 43, 23, 43, 52] : [0.05, 0, 0.112, 0.105, 0.1, 0.125, 0.05, 0.1, 0.11].map(k => k * W);
  widths[1] = W - widths.reduce((a, c) => a + c, 0);
  const xs = widths.reduce((a, w) => [...a, a.at(-1) + w], [L]), last = widths.length - 1, HEAD = 26, TOTAL = 20;
  const cell = (f, size, k, str, yy, align = "right") => fit(f, size, str, xs[k] + (same ? 3 : 4), yy, widths[k] - (same ? 6 : 8), align);
  const pct = n => n == null ? "—" : String(Number(n));
  const nameW = widths[1] - 8;
  const head = yy => {
    tint(L, yy, W, HEAD);
    [["Sr.", "center"], ["Name of Product / Service", "left"], ["Product Code", "center"], ["HSN / SAC", "center"], ["Qty", "center"], ["Taxable Value", "right"], ...taxes.flatMap(([n]) => [["%", "center"], [n, "right"]]), ["Total", "right"]]
      .forEach(([h, align], k) => cell("B", 7.4, k, h, yy + 8.5, align));
  };
  /* orders placed before the 25 Dec 2026 codes carry a long one: it goes under the name, where it can wrap */
  const longCode = l => (l.sku || "").length > 12 ? `Code: ${l.sku}` : "";
  const rows = s.lines.map(l => {
    const title = `${l.name} — ${l.size && l.size !== "One size" ? `${l.size}, ` : ""}${l.colour}${l.custom ? ", with logo" : ""}${l.sample ? " (SAMPLE price)" : ""}`;
    font("B", 8.3); const hn = high(title, nameW); font("R", 6.8); return { l, title, hn, h: hn + (longCode(l) ? high(longCode(l), nameW) : 0) + 14 };
  });

  /* ----- closing block: measured first, so the table knows where to stop ----- */
  const FM = L + W * 0.58, lw = FM - L, rw = R - FM, SUM = 17, BIG = 25;
  const sums = [...(s.taxItemised ? [["Taxable Amount", t.taxable], ...taxes.map(([n, k]) => [`Add : ${n}`, t[k]]), ["Total Tax", (t.cgst || 0) + (t.sgst || 0) + (t.igst || 0)]] : [["Products", t.products]]),
    ...(t.discount ? [["Discount", -t.discount]] : []), [s.deliveryFree ? "Delivery" : "Freight", s.deliveryFree ? "FREE" : t.shipping], ...(t.extra ? [["Other Charges", t.extra]] : []), ...(t.roundOff ? [["Round off Amount", t.roundOff]] : [])];
  const after = t.paid ? [["Amount Paid", t.paid], ["Balance Due", t.due]] : [];
  const words = rupeesInWords(t.grand);
  /* a line still holding its [placeholder] shows only in the preview, never on an issued invoice */
  const bank = (pr.bankDetails || "").split("\n").map(x => x.trim()).filter(x => x && (preview || !/\[[^\]]*\]/.test(x))).map(x => { const m = x.match(/^([^:]{1,24}):\s*(.+)$/); return m ? [m[1].trim(), m[2]] : ["", x]; });
  const notes = [];
  if (!s.taxItemised) notes.push("GST is not itemised on this invoice because a GST rate has not been configured for every item. Prices marked as including GST are shown as charged.");
  if (s.containsSample) notes.push("Items marked SAMPLE carry sample prices pending confirmation by the seller.");
  const terms = [pr.terms, notes.join("\n")].filter(Boolean).join("\n");
  font("B", 8); const hWords = Math.max(40, 17 + high(words, lw - 16) + 8);
  font("R", 8.2); const bankH = ([k, v]) => high(k ? `: ${v}` : v, k ? lw - 90 : lw - 16) + 2.5;
  const hBank = bank.length ? 18 + bank.reduce((a, r) => a + bankH(r), 0) + 3 : 0;
  font("R", 7.8); const hTerms = terms ? 18 + high(terms, lw - 14) + 6 : 0;
  /* the signature box takes 110 pt when there is room, 80 when that keeps the invoice on one page */
  const closing = sign => Math.max(sign === 110 ? 234 : 0, hWords + hBank + hTerms, (sums.length + after.length) * SUM + BIG + sign);

  /* ----- fill the pages ----- */
  let i = 0, top = TOP;
  for (;;) {
    const y0 = y, first = y0 + HEAD;
    const sumTo = n => rows.slice(i, n).reduce((a, r) => a + r.h, 0);
    const stop = [110, 80].map(k => END - closing(k) - TOTAL).find(e => first + sumTo(rows.length) <= e), closes = stop !== undefined;
    let n = rows.length;
    /* the last page always keeps at least one item with the totals */
    if (!closes) { n = i; while (n < rows.length - 1 && first + sumTo(n + 1) <= END) n++; n = Math.max(n, Math.min(i + 1, rows.length - 1)); }
    const yEnd = closes ? stop : END;
    head(y0);
    for (let yy = first; i < n; i++) {
      const { l, title, hn, h } = rows[i];
      cell("R", 8.2, 0, i + 1, yy + 8, "center"); cell("R", 8.2, 2, longCode(l) ? "-" : l.sku || "-", yy + 8, "center"); cell("R", 8.2, 3, l.hsn || "-", yy + 8, "center"); cell("R", 8.2, 4, `${l.qty.toLocaleString("en-IN")} PCS`, yy + 8, "center");
      cell("R", 8.2, 5, l.known ? num(l.taxable) : "—", yy + 8); cell("R", 8.2, last, num(l.total), yy + 8);
      taxes.forEach(([, k], j) => { cell("R", 8.2, 6 + j * 2, l.known ? pct(same ? l.gstRatePct / 2 : l.gstRatePct) : "—", yy + 8, "center"); cell("R", 8.2, 7 + j * 2, l.known ? num(l[k]) : "—", yy + 8); });
      font("B", 8.3); put(title, xs[1] + 4, yy + 7, nameW); if (longCode(l)) { font("R", 6.8, MUT); put(longCode(l), xs[1] + 4, yy + 8 + hn, nameW); }
      yy += h;
    }
    if (closes) {
      tint(L, yEnd, W, TOTAL); const ty = yEnd + 5.5;
      cell("B", 8.2, 1, "Total", ty, "left"); cell("B", 8.2, 4, `${(s.pieces ?? s.lines.reduce((a, l) => a + l.qty, 0)).toLocaleString("en-IN")} PCS`, ty, "center"); cell("B", 8.2, 5, s.taxItemised ? num(t.taxable) : "—", ty);
      taxes.forEach(([, k], j) => cell("B", 8.2, 7 + j * 2, s.taxItemised ? num(t[k]) : "—", ty)); cell("B", 8.2, last, num(s.lines.reduce((a, l) => a + l.total, 0)), ty);
      rule(L, yEnd, R, yEnd); rule(L, yEnd + TOTAL, R, yEnd + TOTAL);
    }
    rule(L, y0, R, y0); rule(L, y0 + HEAD, R, y0 + HEAD); xs.slice(1, -1).forEach(x => rule(x, y0, x, yEnd + (closes ? TOTAL : 0)));
    outline(top, END);
    if (closes) { y = yEnd + TOTAL; break; }
    font("R", 7, FOOT); put("Continued on the next page", L, 823, 200);
    doc.addPage(); y = top = TOP;
    font("B", 9); put(preview ? "Invoice preview" : `Invoice ${invoice.number}`, L, 32, 300); font("R", 8, MUT); put(`Order ${s.orderNumber}`, R - 200, 33, 200, { align: "right" });
  }

  /* left: amount in words, bank details, terms */
  let yy = y;
  label("Total in words", L + 8, yy + 6); font("B", 8); put(words, L + 8, yy + 17, lw - 16); yy += hWords;
  if (hBank) {
    rule(L, yy, FM, yy); label("Bank Details", L + 8, yy + 6); let ry = yy + 18;
    for (const r of bank) { const h = bankH(r); if (r[0]) { font("B", 8.2); put(r[0], L + 8, ry, 70); } font("R", 8.2); put(r[0] ? `: ${r[1]}` : r[1], L + (r[0] ? 80 : 8), ry, r[0] ? lw - 90 : lw - 16); ry += h; }
    yy += hBank;
  }
  if (hTerms || hBank) rule(L, yy, FM, yy);
  if (hTerms) { label(pr.terms ? "Terms and Conditions" : "Notes", L + 8, yy + 6); font("R", 7.8); put(terms, L + 8, yy + 18, lw - 14); }

  /* right: totals, certificate, signature */
  let ry = y;
  const sumRow = ([k, v]) => { font("B", 8.2); put(k, FM + 8, ry + 4.5, rw * 0.6); fit("R", 8.4, typeof v === "string" ? v : num(v), FM + rw * 0.45, ry + 4.5, rw * 0.55 - 8, "right"); ry += SUM; rule(FM, ry, R, ry); };
  sums.forEach(sumRow);
  tint(FM + 0.35, ry + 0.35, rw - 0.35, BIG - 0.35); font("B", 8.8); put(s.taxItemised ? "Total Amount After Tax" : "Total Amount", FM + 8, ry + BIG / 2 - 5, rw * 0.52);
  fit("B", 12.5, `₹${num(t.grand)}`, FM + rw * 0.53, ry + BIG / 2 - 7.5, rw * 0.47 - 8, "right"); ry += BIG; rule(FM, ry, R, ry);
  after.forEach(sumRow);
  font("R", 6.7); put("(E & O.E.)", FM + 8, ry + 4, rw - 16, { align: "right" }); put("Certified that the particulars given above are true and correct.", FM + 4, ry + 16, rw - 8, { align: "center" });
  font("B", 8.3); const sy = put(`For ${name}`, FM + 4, ry + 28, rw - 8, { align: "center" }), signY = END - 17, sig = localFile(pr.signatureUrl);
  if (sig) try { doc.image(sig, FM + 30, sy + 3, { fit: [rw - 60, signY - sy - 6], align: "center", valign: "center" }); } catch { /* unreadable image */ }
  rule(FM, signY, R, signY); font("B", 7.8); put("Authorised Signatory", FM, END - 12.5, rw, { align: "center" });
  rule(FM, y, FM, END); outline(top, END);
  font("R", 7, FOOT); put(pr.footer || "Thank you for your order.", L + 85, 823, W - 170, { align: "center" });

  /* watermark and page numbers */
  const { count } = doc.bufferedPageRange();
  for (let p = 0; p < count; p++) {
    doc.switchToPage(p);
    if (preview) { doc.save().rotate(-35, { origin: [297, 421] }).fillOpacity(0.05); font("B", 96, "#000000"); doc.text("PREVIEW", 0, 370, { width: 595, align: "center", lineBreak: false }).restore(); }
    if (count > 1) { font("R", 7, FOOT); put(`Page ${p + 1} of ${count}`, R - 80, 823, 80, { align: "right" }); }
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
