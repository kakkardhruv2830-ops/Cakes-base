// Invoices: sequential numbers per financial year, an immutable snapshot plus the PDF bytes
// stored at issue time (later settings or product edits never change an issued invoice),
// and a preview that renders the same layout without taking a number.
// GST is itemised only when the owner configured a GST rate for every line — never guessed.
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { db, finYear, getSetting, nextNumber } from "./core.js";
import { get } from "./settings.js";

export const UPLOAD_DIR = path.resolve(import.meta.dirname, "../uploads");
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
    seller: { ...business, legalName: inv.legalName || business.legalName || "", address: inv.address || business.address || "", gstin: inv.gstin || business.gstin || "" },
    prefix: inv.prefix || orders.invoicePrefix || "INV",
    print: { logoUrl: inv.logoUrl, signatureUrl: inv.signatureUrl, terms: inv.terms, bankDetails: inv.bankDetails, footer: inv.footer },
  };
}

export function buildSnapshot(order, seller, print, paidPaise = 0) {
  const ship = JSON.parse(order.shippingAddress), bill = JSON.parse(order.billingAddress);
  const sameState = !!seller.state && (bill.state || "").trim().toLowerCase() === seller.state.trim().toLowerCase();
  const lines = order.items.map(i => ({ name: i.productName, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty,
    unitPaise: i.unitPricePaise, hsn: i.hsnCode, gstRatePct: i.gstRatePct, sample: i.priceIsSample, ...taxOf(i, sameState) }));
  const allKnown = lines.every(l => l.known);
  const sum = k => lines.reduce((s, l) => s + (l[k] || 0), 0);
  const extra = order.totalPaise - (order.subtotalPaise - order.discountPaise + order.shippingPaise + order.taxAddedPaise);
  return {
    seller, print, buyer: { email: order.email, name: order.customerName, phone: order.customerPhone, company: order.customerCompany, gstin: order.customerGstin, billing: bill, shipping: ship },
    orderNumber: order.number, orderDate: order.placedAt, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
    lines, taxItemised: allKnown, sameState, pieces: lines.reduce((s, l) => s + l.qty, 0),
    totals: { products: order.subtotalPaise, discount: order.discountPaise, taxable: allKnown ? sum("taxable") : null, cgst: allKnown ? sum("cgst") : null, sgst: allKnown ? sum("sgst") : null, igst: allKnown ? sum("igst") : null,
      shipping: order.shippingPaise, extra, grand: order.totalPaise, paid: paidPaise, due: Math.max(0, order.totalPaise - paidPaise) },
    containsSample: order.containsSample,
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

const rs = p => p == null ? "—" : "Rs. " + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const GREEN = "#184735", GOLD = "#b8892f", MUT = "#5b6472";
const localFile = url => { if (!url?.startsWith("/uploads/")) return null; const f = path.join(UPLOAD_DIR, path.basename(url)); return existsSync(f) && /\.(png|jpe?g)$/i.test(f) ? f : null; };
const day = d => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });

export function renderPdf(invoice, preview = false) {
  const s = JSON.parse(invoice.snapshot), pr = s.print || {};
  const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: preview ? "Invoice preview" : `Invoice ${invoice.number}` } });
  const chunks = []; doc.on("data", c => chunks.push(c));
  const done = new Promise(ok => doc.on("end", () => ok(Buffer.concat(chunks))));
  const W = doc.page.width - 80;
  doc.rect(0, 0, doc.page.width, 74).fill(GREEN);
  doc.rect(0, 74, doc.page.width, 3).fill(GOLD);
  const logo = localFile(pr.logoUrl);
  if (logo) { try { doc.image(logo, 40, 14, { fit: [120, 46] }); } catch { doc.fill("#fff").font("Helvetica-Bold").fontSize(20).text("HAWK", 40, 26); } }
  else doc.fill("#fff").font("Helvetica-Bold").fontSize(20).text("HAWK", 40, 26);
  doc.fill("#fff").font("Helvetica-Bold").fontSize(14).text(s.seller.gstin ? "TAX INVOICE" : "INVOICE", 40, 30, { width: W, align: "right" });
  if (preview) { doc.save().rotate(-30, { origin: [300, 420] }).fill("#e9e2cf").font("Helvetica-Bold").fontSize(64).text("PREVIEW", 110, 390, { width: 400, align: "center" }).restore(); }
  doc.fill(GREEN).font("Helvetica-Bold").fontSize(10).text(s.seller.legalName || "", 40, 90);
  doc.font("Helvetica").fill(MUT).fontSize(8.5).text(s.seller.address || "", 40, doc.y + 2, { width: 280 })
    .text([s.seller.phone, s.seller.email].filter(Boolean).join("  ·  ")).text(`GSTIN: ${s.seller.gstin || "not configured"}`);
  doc.fill(GREEN).fontSize(9).font("Helvetica-Bold").text(preview ? "Preview — not an issued invoice" : `Invoice ${invoice.number}`, 330, 90, { width: W - 290, align: "right" });
  doc.font("Helvetica").fill(MUT).text(`Date: ${day(invoice.issuedAt)}`, 330, doc.y + 2, { width: W - 290, align: "right" })
    .text(`Order: ${s.orderNumber}`, { width: W - 290, align: "right" })
    .text(`Order date: ${day(s.orderDate)}`, { width: W - 290, align: "right" })
    .text(`Payment: ${s.paymentMethod.replace("_", " ")} · ${s.paymentStatus}`, { width: W - 290, align: "right" });
  const addr = a => [a.name, a.company, a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`, a.phone].filter(Boolean).join("\n");
  let y = 182;
  doc.fill(GREEN).font("Helvetica-Bold").fontSize(9).text("Bill to", 40, y).text("Ship to", 300, y);
  doc.font("Helvetica").fill("#222").fontSize(8.5).text(addr(s.buyer.billing) + (s.buyer.gstin ? `\nGSTIN: ${s.buyer.gstin}` : "") + `\n${s.buyer.email}`, 40, y + 13, { width: 240 });
  const yb = doc.y;
  doc.text(addr(s.buyer.shipping), 300, y + 13, { width: 240 });
  y = Math.max(doc.y, yb, y + 80) + 16;
  /* no per-piece rate on invoices (owner, 19 Dec 2026); it stays in the snapshot */
  const cols = [["Item", 40, 210], ["HSN", 252, 44], ["Qty (pcs)", 298, 50], ["Taxable", 350, 66], ["GST", 418, 70], ["Amount", 490, 65]];
  doc.rect(40, y - 4, W, 18).fill("#edf3ef");
  doc.fill(GREEN).font("Helvetica-Bold").fontSize(8);
  cols.forEach(([t, x, w]) => doc.text(t, x + 2, y, { width: w - 4, align: t === "Item" ? "left" : "right" }));
  y += 20; doc.font("Helvetica").fill("#222");
  for (const l of s.lines) {
    if (y > 700) { doc.addPage(); y = 50; }
    const name = `${l.name} — ${l.size && l.size !== "One size" ? `${l.size}, ` : ""}${l.colour}${l.custom ? ", with logo" : ""}${l.sample ? " (SAMPLE price)" : ""}\nSKU ${l.sku}`;
    const gst = l.known ? (s.sameState ? `${l.gstRatePct}% (C+S)\n${rs(l.cgst + l.sgst)}` : `${l.gstRatePct}% IGST\n${rs(l.igst)}`) : "not set";
    const vals = [name, l.hsn || "—", l.qty.toLocaleString("en-IN"), l.known ? rs(l.taxable) : "—", gst, rs(l.total)];
    const hgt = Math.max(doc.heightOfString(name, { width: 206 }), 20);
    cols.forEach(([, x, w], k) => doc.text(vals[k], x + 2, y, { width: w - 4, align: k ? "right" : "left" }));
    y += hgt + 8; doc.moveTo(40, y - 4).lineTo(40 + W, y - 4).strokeColor("#e5e5e5").stroke();
  }
  y += 6;
  const t = s.totals;
  const tot = [[`Products (${(s.pieces || 0).toLocaleString("en-IN")} pcs)`, t.products ?? null], ...(t.discount ? [["Discount", -t.discount]] : []),
    ...(s.taxItemised ? [["Taxable value", t.taxable], ...(s.sameState ? [["CGST", t.cgst], ["SGST", t.sgst]] : [["IGST", t.igst]])] : []),
    ["Freight", t.shipping], ...(t.extra ? [["Other charges", t.extra]] : []), ["Grand total", t.grand], ...(t.paid ? [["Amount paid", t.paid], ["Balance due", t.due]] : [])];
  for (const [k, v] of tot) {
    if (v == null) continue;
    if (y > 760) { doc.addPage(); y = 50; }
    const big = k === "Grand total";
    doc.font(big ? "Helvetica-Bold" : "Helvetica").fill(big ? GREEN : "#222").fontSize(big ? 10 : 8.5)
      .text(k, 300, y, { width: 160, align: "right" }).text(rs(v), 470, y, { width: 85, align: "right" });
    y += big ? 18 : 14;
  }
  y += 8;
  const block = (title, body) => { if (!body) return; if (y > 720) { doc.addPage(); y = 50; } doc.font("Helvetica-Bold").fill(GREEN).fontSize(8.5).text(title, 40, y); doc.font("Helvetica").fill("#333").fontSize(8).text(body, 40, doc.y + 2, { width: 330 }); y = doc.y + 8; };
  block("Bank details", pr.bankDetails);
  block("Terms", pr.terms);
  const notes = [];
  if (!s.taxItemised) notes.push("GST is not itemised on this invoice because a GST rate/HSN code has not been configured for every item. Prices marked as including GST are shown as charged.");
  if (s.containsSample) notes.push("Items marked SAMPLE carry sample prices pending confirmation by the seller.");
  if (!s.seller.gstin) notes.push("Seller GSTIN not configured.");
  if (notes.length) { doc.font("Helvetica").fill(MUT).fontSize(7.5).text(notes.join("\n"), 40, y, { width: W }); y = doc.y + 8; }
  const sig = localFile(pr.signatureUrl);
  if (sig) { try { const sy = Math.min(Math.max(y, 640), 720); doc.image(sig, 420, sy, { fit: [130, 50] }); doc.fill(MUT).fontSize(7.5).text("Authorised signatory", 420, sy + 54, { width: 130, align: "center" }); } catch { /* unreadable image */ } }
  doc.fill(GREEN).fontSize(8).text(pr.footer || "Thank you for your order.", 40, 790, { width: W, align: "center" });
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
