/* The GST tax invoice, laid out like the owner's own invoice (SBAI/2026-27/146): seller header,
   GSTIN · TAX INVOICE · ORIGINAL FOR RECIPIENT, customer detail, HSN table with IGST (other states)
   or CGST + SGST (same state as the seller), totals with round off, amount in words, bank details,
   terms and signatory. One renderer for the email and the printable page, inline styles only so
   mail apps show it as-is. Everything from customers or settings is escaped. */
import { COLOURS, SELLER } from "./catalogue.js";

/* GST state codes */
export const STATE_CODES = {
  "Jammu and Kashmir": "01", "Himachal Pradesh": "02", "Punjab": "03", "Chandigarh": "04", "Uttarakhand": "05", "Haryana": "06",
  "Delhi": "07", "Rajasthan": "08", "Uttar Pradesh": "09", "Bihar": "10", "Sikkim": "11", "Arunachal Pradesh": "12", "Nagaland": "13",
  "Manipur": "14", "Mizoram": "15", "Tripura": "16", "Meghalaya": "17", "Assam": "18", "West Bengal": "19", "Jharkhand": "20",
  "Odisha": "21", "Chhattisgarh": "22", "Madhya Pradesh": "23", "Gujarat": "24", "Dadra and Nagar Haveli and Daman and Diu": "26",
  "Maharashtra": "27", "Karnataka": "29", "Goa": "30", "Lakshadweep": "31", "Kerala": "32", "Tamil Nadu": "33", "Puducherry": "34",
  "Andaman and Nicobar Islands": "35", "Telangana": "36", "Andhra Pradesh": "37", "Ladakh": "38",
};
const norm = s => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
export const stateCode = s => Object.entries(STATE_CODES).find(([k]) => norm(k) === norm(s))?.[1] || "";

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n2 = p => (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n3 = p => (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const date = iso => {
  const d = new Date(iso);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.day}-${p.month}-${p.year}`;
};

/* 9921 → "NINE THOUSAND NINE HUNDRED AND TWENTY-ONE RUPEES ONLY" (Indian system: lakh, crore) */
const ONES = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN",
  "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
const TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
const two = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
export function rupeesInWords(paise) {
  let n = Math.round(paise / 100);
  if (!n) return "ZERO RUPEES ONLY";
  const parts = [];
  for (const [v, w] of [[1e7, "CRORE"], [1e5, "LAKH"], [1e3, "THOUSAND"], [100, "HUNDRED"]]) {
    if (n >= v) { const q = Math.floor(n / v); parts.push(`${v === 1e7 && q >= 100 ? rupeesInWords(q * 100).replace(/ RUPEES ONLY$/, "") : two(q)} ${w}`); n %= v; }
  }
  if (n) parts.push((parts.length ? "AND " : "") + two(n));
  return `${parts.join(" ")} RUPEES ONLY`;
}

/* Indian financial year (April–March) in IST: "2026-27" */
export function financialYear(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600e3);
  const y = ist.getUTCFullYear(), start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const DEFAULT_PROFILE = {
  legalName: SELLER.name, address: SELLER.address.join("\n"), contactName: "", phone: SELLER.phone, email: SELLER.email,
  gstin: "", bankName: "", bankBranch: "", bankAccount: "", bankIfsc: "",
  terms: "", prefix: "SBAI/WEB",
};

/* o: order view with items (admin shape); profile: owner's invoice settings; hsn: { productId: code } */
export function taxInvoiceHtml(o, profile, hsn = {}, { page = false, nonce = "" } = {}) {
  const pr = { ...DEFAULT_PROFILE, ...profile };
  const sellerState = (pr.gstin || "").slice(0, 2) || "06";            /* the factory is in Haryana (06) */
  const pos = stateCode(o.shipping.state), interState = !pos || pos !== sellerState;
  const rate = o.gstRate || 0;
  const rows = o.items.map(i => {
    const tax = Math.round(i.line * rate / 100), c = Math.floor(tax / 2);
    return { ...i, tax, cgst: c, sgst: tax - c, total: i.line + tax };
  });
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const qty = rows.reduce((s, r) => s + r.qty, 0), taxable = sum("line"), tax = sum("tax"), cg = sum("cgst"), sg = sum("sgst");
  const roundOff = o.total - taxable - tax;
  const pan = o.gstin ? o.gstin.slice(2, 12) : "";

  const B = "1px solid #1b6fb5", blue = "#1b6fb5", tint = "#e8f2fb";
  const cell = (x = "") => `padding:5px 7px;font-size:12px;vertical-align:top;${x}`;
  const th = (x = "") => `padding:5px 6px;font-size:11px;font-weight:700;text-align:center;border:${B};background:${tint};${x}`;
  const td = (x = "") => `padding:6px;font-size:12px;vertical-align:top;border-left:${B};border-right:${B};${x}`;
  const kv = (k, v) => v ? `<tr><td style="${cell("font-weight:700;width:70px")}">${k}</td><td style="${cell()}">${v}</td></tr>` : "";
  const addr = a => [a.line1, a.line2, `${a.city}, ${a.state} - ${a.pin}`].filter(Boolean).map(esc).join(", ");
  const sameShip = JSON.stringify({ ...o.billing, name: 0, phone: 0 }) === JSON.stringify({ ...o.shipping, name: 0, phone: 0 });
  const taxCols = interState ? 2 : 4;

  const head = interState
    ? `<th colspan="2" style="${th()}">IGST</th>`
    : `<th colspan="2" style="${th()}">CGST</th><th colspan="2" style="${th()}">SGST</th>`;
  const sub = interState ? `<th style="${th()}">%</th><th style="${th()}">Amount</th>`
    : `<th style="${th()}">%</th><th style="${th()}">Amount</th><th style="${th()}">%</th><th style="${th()}">Amount</th>`;
  const r2 = (rate / 2).toFixed(2);
  const lines = rows.map((r, k) => {
    const desc = `${esc(r.name)} ${esc(r.size)} ${esc((COLOURS[r.colour] || { n: r.colour }).n)}`.toUpperCase();
    const extra = r.custom ? `<br><i style="font-size:11px">Logo print${r.text ? ` · “${esc(r.text)}”` : ""}</i>` : "";
    const taxTd = interState
      ? `<td style="${td("text-align:right;background:" + tint)}">${rate.toFixed(2)}</td><td style="${td("text-align:right;background:" + tint)}">${n2(r.tax)}</td>`
      : `<td style="${td("text-align:right;background:" + tint)}">${r2}</td><td style="${td("text-align:right;background:" + tint)}">${n2(r.cgst)}</td><td style="${td("text-align:right;background:" + tint)}">${r2}</td><td style="${td("text-align:right;background:" + tint)}">${n2(r.sgst)}</td>`;
    return `<tr><td style="${td("text-align:center")}">${k + 1}</td><td style="${td()}"><b>${desc}</b>${extra}</td><td style="${td("text-align:center")}">${esc(hsn[r.productId] || "")}</td>
<td style="${td("text-align:center;white-space:nowrap")}">${r.qty.toLocaleString("en-IN")}.00 PCS</td><td style="${td("text-align:right")}">${n3(r.unit)}</td>
<td style="${td("text-align:right;background:" + tint)}">${n3(r.line)}</td>${taxTd}<td style="${td("text-align:right;background:" + tint)}">${n2(r.total)}</td></tr>`;
  }).join("");
  const totTax = interState ? `<td style="${td("border-top:" + B)}"></td><td style="${td("text-align:right;font-weight:700;border-top:" + B)}">${n2(tax)}</td>`
    : `<td style="${td("border-top:" + B)}"></td><td style="${td("text-align:right;font-weight:700;border-top:" + B)}">${n2(cg)}</td><td style="${td("border-top:" + B)}"></td><td style="${td("text-align:right;font-weight:700;border-top:" + B)}">${n2(sg)}</td>`;
  const sumRow = (k, v, x = "") => `<tr><td style="${cell("font-weight:700;border-bottom:" + B + ";" + x)}">${k}</td><td style="${cell("text-align:right;font-weight:700;border-bottom:" + B + ";" + x)}">${v}</td></tr>`;
  const taxLines = interState ? sumRow("Add : IGST", n2(tax)) : sumRow("Add : CGST", n2(cg)) + sumRow("Add : SGST", n2(sg));
  const bank = [["Name", pr.bankName], ["Branch", pr.bankBranch], ["Acc. Number", pr.bankAccount], ["IFSC", pr.bankIfsc]].filter(([, v]) => v);
  const terms = String(pr.terms || "").split(/\r?\n/).filter(Boolean).map(esc).join("<br>");
  const payment = o.paidAt ? `Received ${date(o.paidAt)}${o.paymentRef ? ` · ${esc(o.paymentRef)}` : ""}` : "Due";

  const body = `
${o.samplePrices ? `<div style="border:2px solid #b42318;color:#b42318;font:700 13px Arial,sans-serif;padding:8px 10px;margin-bottom:10px;text-align:center">SAMPLE PRICES — NOT A VALID TAX INVOICE</div>` : ""}
<table width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,Helvetica,sans-serif;color:#111"><tr>
<td style="vertical-align:top;padding-bottom:10px"><div style="font:700 26px/1.15 Arial,sans-serif;max-width:340px">${esc(pr.legalName).toUpperCase()}</div>
<div style="font-size:12px;line-height:1.5;margin-top:8px">${esc(pr.address).replace(/\n/g, "<br>")}${pr.contactName ? `<br><b>Name</b> : ${esc(pr.contactName)}` : ""}${pr.phone ? `<br><b>Phone</b> : ${esc(pr.phone)}` : ""}${pr.email ? `<br><b>Email</b> : ${esc(pr.email)}` : ""}</div></td>
<td style="vertical-align:top;text-align:left;font-size:12px;line-height:1.45;padding-left:12px;width:42%">${o.irn ? `<b>IRN:</b> <span style="word-break:break-all">${esc(o.irn)}</span><br>` : ""}${o.ackNo ? `<b>Ack No:</b> ${esc(o.ackNo)}<br>` : ""}${o.ackDate ? `<b>Ack Date:</b> ${esc(o.ackDate)}` : ""}</td>
</tr></table>
<table width="100%" cellpadding="0" cellspacing="0" style="border:${B};border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:#111">
<tr><td colspan="2" style="padding:6px 8px;border-bottom:${B}"><table width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:15px"><b>GSTIN :</b> ${esc(pr.gstin || "—")}</td><td style="font:700 20px Arial,sans-serif;color:${blue};text-align:center">TAX INVOICE</td>
<td style="font-size:11px;font-weight:700;text-align:right">ORIGINAL FOR RECIPIENT</td></tr></table></td></tr>
<tr><td style="width:46%;vertical-align:top;border-right:${B};border-bottom:${B};padding:0">
<div style="text-align:center;font-size:12px;font-weight:700;padding:4px;border-bottom:${B}">Customer Detail</div>
<table width="100%" cellpadding="0" cellspacing="0">${kv("M/S", esc(o.company || o.name))}${kv("Address", addr(o.billing))}${kv("Phone", esc(o.billing.phone || o.phone))}${kv("Email", esc(o.email))}
${kv("GSTIN", esc(o.gstin || ""))}${kv("PAN", esc(pan))}${kv("Place of Supply", pos ? `${esc(o.shipping.state)} ( ${pos} )` : esc(o.shipping.state))}
${sameShip ? "" : kv("Ship to", `${esc(o.shipping.name || "")}, ${addr(o.shipping)}`)}</table></td>
<td style="vertical-align:top;border-bottom:${B};padding:0"><table width="100%" cellpadding="0" cellspacing="0">
<tr><td style="${cell()}">Invoice No.</td><td style="${cell("font-weight:700")}">${esc(o.invoiceNo)}</td><td style="${cell()}">Invoice Date</td><td style="${cell()}">${date(o.invoiceAt || o.paidAt || o.createdAt)}</td></tr>
<tr><td style="${cell()}">Due Date</td><td style="${cell()}">${date(o.invoiceAt || o.paidAt || o.createdAt)}</td><td style="${cell()}">Order No.</td><td style="${cell()}">${esc(o.ref)}</td></tr>
${o.vehicleNo ? `<tr><td style="${cell()}">Vehicle Number</td><td colspan="3" style="${cell()}">${esc(o.vehicleNo)}</td></tr>` : ""}
<tr><td style="${cell()}">Payment</td><td colspan="3" style="${cell()}">${payment}</td></tr></table></td></tr>
<tr><td colspan="2" style="padding:0">
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr><th rowspan="2" style="${th("width:30px")}">Sr.<br>No.</th><th rowspan="2" style="${th()}">Name of Product / Service</th><th rowspan="2" style="${th()}">HSN / SAC</th>
<th rowspan="2" style="${th()}">Qty</th><th rowspan="2" style="${th()}">Rate</th><th rowspan="2" style="${th()}">Taxable Value</th>${head}<th rowspan="2" style="${th()}">Total</th></tr>
<tr>${sub}</tr>
${lines}
<tr><td style="${td("height:24px")}"></td><td style="${td()}"></td><td style="${td()}"></td><td style="${td()}"></td><td style="${td()}"></td><td style="${td("background:" + tint)}"></td>${`<td style="${td("background:" + tint)}"></td>`.repeat(taxCols)}<td style="${td("background:" + tint)}"></td></tr>
<tr><td colspan="3" style="${td("text-align:right;font-weight:700;border-top:" + B)}">Total</td><td style="${td("text-align:center;font-weight:700;border-top:" + B + ";white-space:nowrap")}">${qty.toLocaleString("en-IN")}.00 PCS</td>
<td style="${td("border-top:" + B)}"></td><td style="${td("text-align:right;font-weight:700;border-top:" + B)}">${n3(taxable)}</td>${totTax}<td style="${td("text-align:right;font-weight:700;border-top:" + B)}">${n2(taxable + tax)}</td></tr>
</table></td></tr>
<tr><td style="vertical-align:top;border-right:${B};border-top:${B};padding:0">
<div style="text-align:center;font-size:12px;font-weight:700;padding:4px;border-bottom:${B}">Total in words</div>
<div style="text-align:center;font-size:12px;padding:10px 8px;border-bottom:${B}">${rupeesInWords(o.total)}</div>
${bank.length ? `<div style="text-align:center;font-size:12px;font-weight:700;padding:4px;border-bottom:${B}">Bank Details</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:${B}">${bank.map(([k, v]) => `<tr><td style="${cell("width:38%")}">${k}</td><td style="${cell()}">${esc(v)}</td></tr>`).join("")}</table>` : ""}
${terms ? `<div style="text-align:center;font-size:12px;font-weight:700;padding:4px;border-bottom:${B}">Terms and Conditions</div><div style="font-size:12px;padding:6px 8px;line-height:1.45">${terms}</div>` : ""}</td>
<td style="vertical-align:top;border-top:${B};padding:0"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
${sumRow("Taxable Amount", n3(taxable))}${taxLines}${sumRow("Total Tax", n2(tax))}${sumRow("Round off Amount", n2(roundOff))}
<tr><td style="${cell("font-weight:700;border-bottom:" + B)}">Total Amount After Tax</td><td style="${cell("text-align:right;font-weight:700;font-size:16px;border-bottom:" + B)}">₹${n2(o.total)}</td></tr>
<tr><td colspan="2" style="${cell("text-align:right;font-weight:700;border-bottom:" + B)}">(E &amp; O.E.)</td></tr>
<tr><td colspan="2" style="${cell("text-align:center;font-size:10px;font-weight:700")}">Certified that the particulars given above are true and correct.</td></tr>
<tr><td colspan="2" style="${cell("text-align:center;font-size:13px;font-weight:700;padding-bottom:56px")}">For ${esc(pr.legalName).toUpperCase()}</td></tr>
<tr><td colspan="2" style="${cell("text-align:center;font-size:10px;font-weight:700;border-top:" + B)}">Authorised Signatory</td></tr>
</table></td></tr></table>
<p style="font:11px Arial,sans-serif;color:#555;margin-top:8px">This is a computer-generated invoice.</p>`;

  if (!page) return `<div style="max-width:860px;margin:0 auto">${body}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invoice ${esc(o.invoiceNo)} — ${esc(pr.legalName)}</title>
<style>@page{size:A4;margin:10mm}body{margin:0;background:#f3f4f6}.sheet{background:#fff;max-width:860px;margin:16px auto;padding:24px;box-shadow:0 1px 4px rgba(0,0,0,.12)}
.bar{max-width:860px;margin:16px auto 0;display:flex;gap:10px;justify-content:flex-end;font-family:Arial,sans-serif}
.bar button{font:700 14px Arial,sans-serif;padding:12px 18px;min-height:44px;border-radius:8px;border:0;background:#4c7974;color:#fff;cursor:pointer}
.wrap{overflow-x:auto}@media print{body{background:#fff}.bar{display:none}.sheet{box-shadow:none;margin:0;padding:0;max-width:none}}</style></head>
<body><div class="bar"><button type="button" id="pr">Print / Save as PDF</button></div><div class="sheet"><div class="wrap">${body}</div></div>
<script nonce="${nonce}">document.getElementById("pr").onclick=function(){print()}</script></body></html>`;
}
