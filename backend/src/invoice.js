// Invoices: sequential numbers per financial year, an immutable snapshot taken at issue time,
// and a PDF rendered from that snapshot. GST is only itemised when the owner has configured a
// GST rate for the product — rates and HSN codes are never guessed.
import PDFDocument from "pdfkit";
import { db, finYear, getSetting, nextNumber } from "./core.js";

const r2 = n => Math.round(n);   // paise
function taxOf(line, sameState) {
  const gross = line.lineTotalPaise, rate = line.gstRatePct;
  if (rate == null || line.pricesIncludeGst == null) return { taxable: null, cgst: null, sgst: null, igst: null, total: gross, known: false };
  const taxable = line.pricesIncludeGst ? r2(gross / (1 + rate / 100)) : gross;
  const tax = line.pricesIncludeGst ? gross - taxable : r2(gross * rate / 100);
  return sameState ? { taxable, cgst: r2(tax / 2), sgst: tax - r2(tax / 2), igst: 0, total: taxable + tax, known: true }
    : { taxable, cgst: 0, sgst: 0, igst: tax, total: taxable + tax, known: true };
}

export function buildSnapshot(order, business) {
  const ship = JSON.parse(order.shippingAddress), bill = JSON.parse(order.billingAddress);
  const sameState = !!business.state && (bill.state || "").trim().toLowerCase() === business.state.trim().toLowerCase();
  const lines = order.items.map(i => ({ name: i.productName, sku: i.sku, size: i.sizeLabel, colour: i.colourName, custom: i.custom, qty: i.qty,
    unitPaise: i.unitPricePaise, hsn: i.hsnCode, gstRatePct: i.gstRatePct, sample: i.priceIsSample, ...taxOf(i, sameState) }));
  const allKnown = lines.every(l => l.known);
  const sum = k => lines.reduce((s, l) => s + (l[k] || 0), 0);
  return {
    seller: business, buyer: { email: order.email, gstin: order.customerGstin, billing: bill, shipping: ship },
    orderNumber: order.number, orderDate: order.placedAt, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
    lines, taxItemised: allKnown, sameState,
    totals: { taxable: allKnown ? sum("taxable") : null, cgst: allKnown ? sum("cgst") : null, sgst: allKnown ? sum("sgst") : null, igst: allKnown ? sum("igst") : null,
      shipping: order.shippingPaise, grand: allKnown ? sum("total") + order.shippingPaise : order.totalPaise },
    containsSample: order.containsSample,
  };
}

export async function issueInvoice(orderId) {
  return db.$transaction(async tx => {
    const ex = await tx.invoice.findUnique({ where: { orderId } });
    if (ex) return ex;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    const business = JSON.parse((await tx.setting.findUnique({ where: { key: "business" } }))?.value || "{}");
    const prefix = JSON.parse((await tx.setting.findUnique({ where: { key: "orders" } }))?.value || "{}").invoicePrefix || "INV";
    const fy = finYear();
    const n = await nextNumber(tx, `invoice-${fy}`);
    return tx.invoice.create({ data: { orderId, number: `${prefix}/${fy}/${String(n).padStart(4, "0")}`, snapshot: JSON.stringify(buildSnapshot(order, business)) } });
  });
}

const rs = p => p == null ? "—" : "Rs. " + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NAVY = "#162540", TEAL = "#4c7974", MUT = "#5b6472";

/* renders the stored snapshot to a PDF buffer */
export function invoicePdf(invoice) {
  const s = JSON.parse(invoice.snapshot);
  const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `Invoice ${invoice.number}` } });
  const chunks = []; doc.on("data", c => chunks.push(c));
  const done = new Promise(ok => doc.on("end", () => ok(Buffer.concat(chunks))));
  const W = doc.page.width - 80;
  doc.rect(0, 0, doc.page.width, 70).fill(NAVY);
  doc.fill("#fff").font("Helvetica-Bold").fontSize(20).text("HAWK", 40, 24);
  doc.fontSize(14).text(s.seller.gstin ? "TAX INVOICE" : "INVOICE", 40, 28, { width: W, align: "right" });
  doc.fill(NAVY).font("Helvetica-Bold").fontSize(10).text(s.seller.legalName || "", 40, 86);
  doc.font("Helvetica").fill(MUT).fontSize(8.5).text(s.seller.address || "", 40, doc.y + 2, { width: 280 })
    .text(`${s.seller.phone || ""}  ${s.seller.email || ""}`).text(`GSTIN: ${s.seller.gstin || "not configured"}`);
  doc.fill(NAVY).fontSize(9).font("Helvetica-Bold").text(`Invoice ${invoice.number}`, 340, 86, { width: W - 300, align: "right" });
  doc.font("Helvetica").fill(MUT).text(`Date: ${new Date(invoice.issuedAt).toLocaleDateString("en-IN")}`, 340, doc.y + 2, { width: W - 300, align: "right" })
    .text(`Order: ${s.orderNumber}`, { width: W - 300, align: "right" })
    .text(`Order date: ${new Date(s.orderDate).toLocaleDateString("en-IN")}`, { width: W - 300, align: "right" })
    .text(`Payment: ${s.paymentMethod} · ${s.paymentStatus}`, { width: W - 300, align: "right" });
  const addr = a => [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`, a.phone].filter(Boolean).join("\n");
  let y = 175;
  doc.fill(NAVY).font("Helvetica-Bold").fontSize(9).text("Bill to", 40, y).text("Ship to", 300, y);
  doc.font("Helvetica").fill("#222").fontSize(8.5).text(addr(s.buyer.billing) + (s.buyer.gstin ? `\nGSTIN: ${s.buyer.gstin}` : "") + `\n${s.buyer.email}`, 40, y + 13, { width: 240 });
  doc.text(addr(s.buyer.shipping), 300, y + 13, { width: 240 });
  y = Math.max(doc.y, y + 80) + 16;
  const cols = [["Item", 40, 170], ["HSN", 212, 40], ["Qty", 254, 40], ["Rate", 296, 58], ["Taxable", 356, 60], ["GST", 418, 70], ["Amount", 490, 65]];
  doc.rect(40, y - 4, W, 18).fill("#eef2f1");
  doc.fill(NAVY).font("Helvetica-Bold").fontSize(8);
  cols.forEach(([t, x, w]) => doc.text(t, x + 2, y, { width: w - 4, align: t === "Item" ? "left" : "right" }));
  y += 20; doc.font("Helvetica").fill("#222");
  for (const l of s.lines) {
    if (y > 720) { doc.addPage(); y = 50; }
    const name = `${l.name} — ${l.size}, ${l.colour}${l.custom ? ", with logo" : ""}${l.sample ? " (SAMPLE price)" : ""}`;
    const gst = l.known ? (s.sameState ? `${l.gstRatePct}% (C+S)\n${rs(l.cgst + l.sgst)}` : `${l.gstRatePct}% IGST\n${rs(l.igst)}`) : "not set";
    const vals = [name, l.hsn || "—", String(l.qty), rs(l.unitPaise), l.known ? rs(l.taxable) : "—", gst, rs(l.total)];
    const hgt = Math.max(doc.heightOfString(name, { width: 166 }), 20);
    cols.forEach(([t, x, w], k) => doc.text(vals[k], x + 2, y, { width: w - 4, align: k ? "right" : "left" }));
    y += hgt + 8; doc.moveTo(40, y - 4).lineTo(40 + W, y - 4).strokeColor("#e5e5e5").stroke();
  }
  y += 6;
  const tot = [["Taxable value", s.totals.taxable], ...(s.taxItemised ? (s.sameState ? [["CGST", s.totals.cgst], ["SGST", s.totals.sgst]] : [["IGST", s.totals.igst]]) : []),
    ["Shipping", s.totals.shipping], ["Total", s.totals.grand]];
  for (const [t, v] of tot) {
    if (t === "Taxable value" && !s.taxItemised) continue;
    doc.font(t === "Total" ? "Helvetica-Bold" : "Helvetica").fill(t === "Total" ? NAVY : "#222").fontSize(t === "Total" ? 10 : 8.5)
      .text(t, 340, y, { width: 120, align: "right" }).text(rs(v), 470, y, { width: 85, align: "right" });
    y += t === "Total" ? 18 : 14;
  }
  y += 10;
  const notes = [];
  if (!s.taxItemised) notes.push("GST is not itemised on this invoice because a GST rate/HSN code has not been configured for every item. Prices marked as including GST are shown as charged.");
  if (s.containsSample) notes.push("Items marked SAMPLE carry sample prices pending confirmation by Shree Balaji Agro Industries.");
  if (!s.seller.gstin) notes.push("Seller GSTIN not configured.");
  doc.font("Helvetica").fill(MUT).fontSize(7.5).text(notes.join("\n"), 40, y, { width: W });
  doc.fill(TEAL).fontSize(8).text("Thank you for your order.", 40, 790, { width: W, align: "center" });
  doc.end();
  return done;
}
