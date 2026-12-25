// The tax invoice PDF (owner's template 2, "Classic Black Ledger"). Reads the text back out of the PDF; no database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { renderPdf } from "../src/invoice.js";

const addr = { name: "Test Buyer", line1: "12 Test Road", city: "Jaipur", state: "Rajasthan", pincode: "302029", phone: "+910000000000" };
const item = (n = 1, o = {}) => ({ name: `Product ${n}`, sku: `SKU-${n}`, size: '10"', colour: "Gold", qty: 500, hsn: null, gstRatePct: 18, taxable: 652542, cgst: 0, sgst: 0, igst: 117458, total: 770000, known: true, ...o });
function snap(o = {}, count = 1) {
  const lines = o.lines || Array.from({ length: count }, (_, i) => item(i + 1)), sum = k => lines.reduce((a, l) => a + (l[k] || 0), 0);
  return { seller: { legalName: "Test Seller", address: "1 Seller Street", phone: "+911111111111", email: "seller@example.test", gstin: "06ABSFS9754Q1ZU", state: "Haryana" },
    print: { terms: "First term.\nSecond term.", bankDetails: "Name: [Bank name]\nIFSC: [IFSC code]" },
    buyer: { email: "buyer@example.test", name: "Test Buyer", gstin: "", billing: addr, shipping: addr }, orderNumber: "PAP-000001", orderDate: "2026-12-19T06:00:00Z", paymentMethod: "ONLINE", paymentStatus: "PAID",
    taxItemised: true, sameState: false, deliveryFree: true, ...o, lines,
    totals: { products: sum("total"), discount: 0, taxable: sum("taxable"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), shipping: 0, extra: 0, roundOff: 0, grand: sum("total"), paid: 0, due: 0, ...o.totals } };
}
async function read(o, { count, preview = false } = {}) {
  const pdf = await renderPdf({ number: "PAP/26-27/0001", issuedAt: "2026-12-24T06:00:00Z", snapshot: JSON.stringify(snap(o, count)) }, preview);
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise, items = [];
  for (let p = 1; p <= doc.numPages; p++) for (const i of (await (await doc.getPage(p)).getTextContent()).items) if (i.str.trim())
    items.push({ str: i.str.trim(), page: p, x: i.transform[4], y: 842 - i.transform[5], right: i.transform[4] + i.width });
  return { items, pages: doc.numPages, text: items.map(i => i.str).join(" "), at: s => items.find(i => i.str === s) };
}

test("title is above the frame and the details sit in six cells", async () => {
  const r = await read();
  assert.ok(r.at("TAX INVOICE").y < 50, "title at the very top");
  for (const [a, b] of [["Invoice No.", "Invoice Date"], ["Order No.", "Order Date"]]) { assert.equal(Math.round(r.at(a).y), Math.round(r.at(b).y)); assert.ok(r.at(b).x > r.at(a).x + 80); }
  assert.ok(r.at("PAP/26-27/0001").y > r.at("Invoice No.").y + 5, "value under its label");
  assert.match(r.text, /Payment.*Place of Supply.*Online · Paid|Payment.*Online · Paid.*Place of Supply/);
  assert.match(r.text, /₹7,700\.00/); assert.match(r.text, /SEVEN THOUSAND SEVEN HUNDRED RUPEES ONLY/);
  assert.doesNotMatch(r.text, /Template|SAMPLE/);
});
test("same state shows CGST and SGST amounts, not IGST", async () => {
  const r = await read({ sameState: true, lines: [item(1, { igst: 0, cgst: 58729, sgst: 58729 })] });
  assert.ok(r.at("CGST") && r.at("SGST")); assert.doesNotMatch(r.text, /IGST/);
  assert.ok(r.items.filter(i => i.str === "587.29").length >= 6, "line, total row and summary, for both taxes");
});
test("bank placeholders show only in the preview", async () => {
  assert.doesNotMatch((await read()).text, /\[Bank name\]|Bank Details/);
  const p = await read({}, { preview: true }); assert.match(p.text, /\[Bank name\]/); assert.match(p.text, /PREVIEW/);
});
test("bank details that are filled in are on every issued invoice", async () => {
  const r = await read({ print: { bankDetails: "Name: Example Bank\nAcc. Number: 000111222333\nIFSC: EXMP0000001" } });
  for (const x of [/Bank Details/, /: Example Bank/, /: 000111222333/, /: EXMP0000001/]) assert.match(r.text, x);
});
test("discount, round off, payment and another delivery address are all shown", async () => {
  const r = await read({ buyer: { email: "b@example.test", name: "Test Buyer", gstin: "08ABCDE1234F1Z5", billing: addr, shipping: { ...addr, line1: "99 Other Lane" } }, totals: { discount: 10000, roundOff: 40, grand: 760040, paid: 500000, due: 260040 } });
  for (const x of [/Discount/, /Round off Amount/, /Amount Paid 5,000\.00/, /Balance Due 2,600\.40/, /99 Other Lane/, /ABCDE1234F /]) assert.match(r.text, x);
});
test("an invoice without GST rates does not make up tax", async () => {
  const r = await read({ taxItemised: false, lines: [item(1, { known: false, taxable: null, igst: null })], totals: { taxable: null, igst: null } });
  assert.match(r.text, /GST is not itemised/); assert.doesNotMatch(r.text, /Taxable Amount|Total Tax/);
});
test("three items with every extra row still fit on one page", async () => {
  const lines = [1, 2, 3].map(n => item(n, { name: "Round Cake Base with Thumb and a long name", igst: 0, cgst: 58729, sgst: 58729 }));
  const r = await read({ lines, sameState: true, buyer: { email: "b@example.test", name: "Test Buyer", gstin: "06ABCDE1234F1Z5", billing: { ...addr, company: "Example Bakery and Confectionery Supplies Private Limited", line2: "Near Test Chowk, Long Market" }, shipping: { ...addr, company: "Example Bakery and Confectionery Supplies Private Limited", line1: "99 Other Lane" } },
    print: { terms: "One.\nTwo.\nThree.\nFour.", bankDetails: "Name: Example Bank\nBranch: Example\nAcc. Number: 000111222333\nIFSC: EXMP0000001" }, totals: { discount: 10000, roundOff: 40, paid: 500000, due: 260040 } });
  assert.equal(r.pages, 1);
});
for (const count of [1, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20, 45]) test(`${count} items: every row once, inside the page, totals on the last page`, async () => {
  const r = await read({}, { count });
  for (let n = 1; n <= count; n++) assert.equal(r.items.filter(i => i.str === `SKU-${n}`).length, 1, `row ${n}`);
  for (const i of r.items) assert.ok(i.x >= 30 && i.right <= 565 && i.y > 20 && i.y < 838, `${i.str} is off the page`);
  assert.equal(r.at("Authorised Signatory").page, r.pages);
  const last = r.items.filter(i => i.page === r.pages), total = last.find(i => i.str === "Total Tax").y;
  assert.ok(last.filter(i => i.str.startsWith("SKU-")).length >= 1 && last.filter(i => i.str.startsWith("SKU-")).every(i => i.y < total - 20), "rows end above the totals");
});
for (const sameState of [false, true]) test(`product code and HSN have their own columns (${sameState ? "same state" : "other state"})`, async () => {
  const r = await read({ sameState, lines: [item(1, { sku: "CB08SQGG", hsn: "44111200" }), item(2, { sku: "PC1250KR", hsn: "48236900" })] });
  const code = r.at("Product Code"), hsn = r.at("HSN / SAC"); assert.ok(code && hsn && code.right < hsn.x, "code column is before the HSN column");
  for (const [c, h] of [["CB08SQGG", "44111200"], ["PC1250KR", "48236900"]]) {
    assert.ok(r.at(c) && r.at(h), `${c} and ${h} are printed whole`); assert.equal(Math.round(r.at(c).y), Math.round(r.at(h).y)); assert.ok(r.at(c).right < r.at(h).x, "no overlap");
  }
  assert.doesNotMatch(r.text, /SKU/);
});
test("an old order's long code stays readable under the product name", async () => {
  const r = await read({ sameState: true, lines: [item(1, { sku: "CAKE-BASE-WITH-HANDLE-10IN-GOLD" })] });
  assert.match(r.text.replace(/\s+/g, ""), /Code:CAKE-BASE-WITH-HANDLE-10IN-GOLD/);
});
