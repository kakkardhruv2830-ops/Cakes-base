// The four order emails customers get (owner's wording, 19 Dec 2026): confirmed, in progress,
// out for delivery, delivered. Each can be switched off in Admin → Settings → Email & SMTP.
// Facts come only from the order. Anything not known yet is left out or said plainly, never guessed.
// No per-piece price (owner's rule): each line shows the total for its quantity.
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { db, PUBLIC_URL, rupees } from "./core.js";
import { ONE_SIZE, thumbs } from "./catalog.js";
import { esc, layout, sendMail } from "./mail.js";
import { UPLOAD_DIR } from "./invoice.js";

export const TEMPLATES = {
  order_confirmed: { subject: n => `Order ${n} confirmed — PAPYRON`, title: "Thank you for your order!" },
  order_in_progress: { subject: n => `Order ${n} is being prepared — PAPYRON`, title: "Your order is being prepared." },
  order_out_for_delivery: { subject: n => `Order ${n} has been dispatched — PAPYRON`, title: "Your order is on its way!" },
  order_delivered: { subject: n => `Order ${n} has been delivered — PAPYRON`, title: "Delivered with care." },
};

const day = d => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
const estimate = o => o.expectedDeliveryAt ? day(o.expectedDeliveryAt) : o.deliveryEstimate || "Confirmed after order processing";

/* product photos travel inside the email (inline attachments), so they show before the site has a public address */
const ASSETS = ["../../frontend/dist/assets", "../../frontend/public/assets"].map(p => path.resolve(import.meta.dirname, p));
function photoFile(url) {
  if (!url) return null;
  const tries = url.startsWith("/uploads/") ? [path.join(UPLOAD_DIR, path.basename(url))] : /^[\w./-]+$/.test(url) && !url.includes("..") ? ASSETS.map(a => path.join(a, `${url}.webp`)) : [];
  return tries.find(existsSync) || null;
}
async function photos(items) {
  const img = await thumbs(items), out = [];
  for (const [k, i] of items.entries()) {
    const f = photoFile(img(i));
    /* JPEG on ivory: some mail programs cannot show WebP or transparency */
    const jpg = f && await sharp(f).resize(144, 144, { fit: "contain", background: "#f7f4ec" }).flatten({ background: "#f7f4ec" }).jpeg({ quality: 82 }).toBuffer().catch(() => null);
    if (jpg) out[k] = jpg;
  }
  return out;
}

/* ---------- pieces (tables and inline styles: the only layout every mail program understands) ---------- */
const P = (t, s = "") => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;${s}">${t}</p>`;
const H = t => `<h2 style="margin:24px 0 8px;font-size:16px;color:#184735">${esc(t)}</h2>`;
const facts = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f7f4ec;border-radius:10px;margin:0 0 16px">${rows.map(([k, v]) =>
  `<tr><td style="padding:9px 14px;font-size:14px;color:#556;vertical-align:top;width:44%">${esc(k)}</td><td style="padding:9px 14px;font-size:14px;font-weight:600;word-break:break-word">${esc(v)}</td></tr>`).join("")}</table>`;
const button = (url, label, ghost) => `<p style="margin:20px 0"><a href="${esc(url)}" style="display:inline-block;${ghost ? "border:1px solid #184735;color:#184735" : "background:#184735;border:1px solid #184735;color:#fff"};padding:12px 22px;border-radius:999px;text-decoration:none;font-size:15px;font-weight:600">${esc(label)}</a></p>`;
const sign = `<p style="margin:22px 0 0;font-size:15px;line-height:1.55">Warm regards,<br><b>Team PAPYRON</b></p><p style="margin:14px 0 0;font-size:13px;font-style:italic;color:#667">Crafted for cakes, packed for perfection.</p>`;
const addrLines = o => { const s = JSON.parse(o.shippingAddress); return [s.name, s.company, s.line1, s.line2, s.landmark && `Near ${s.landmark}`, `${s.city}, ${s.state} ${s.pincode}`, s.phone && `Mobile: ${s.phone}`].filter(Boolean); };
const address = o => P(addrLines(o).map(esc).join("<br>"), "font-size:14px");

function products(o, pics, src) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${o.items.map((i, k) => `<tr>
<td style="width:72px;padding:12px 12px 12px 0;border-bottom:1px solid #eee;vertical-align:top">${pics[k] ? `<img src="${src(k)}" width="72" height="72" alt="${esc(i.productName)}" style="display:block;border-radius:8px">` : ""}</td>
<td style="padding:12px 0;border-bottom:1px solid #eee;font-size:14px;line-height:1.5;vertical-align:top"><b>${esc(i.productName)}</b>${i.sizeLabel && i.sizeLabel !== ONE_SIZE ? `<br>Size: ${esc(i.sizeLabel)}` : ""}<br>Colour: ${esc(i.colourName)}${i.custom ? "<br>With your logo" : ""}<br>Quantity: ${i.qty.toLocaleString("en-IN")} pcs</td>
<td style="padding:12px 0 12px 8px;border-bottom:1px solid #eee;font-size:14px;font-weight:600;text-align:right;white-space:nowrap;vertical-align:top">${rupees(i.lineTotalPaise)}${i.priceIsSample ? `<br><small style="font-weight:400;color:#667">SAMPLE price</small>` : ""}</td></tr>`).join("")}</table>`;
}

/* → { subject, html, text, attachments }. inline = photos as data: links (admin preview) */
export async function orderMail(type, o, { inv = null, pdf = null, note = "", inline = false } = {}) {
  /* zone freight split over the lines: customers see it inside the line prices (owner, 21 Dec 2026) */
  const lineFr = (o.items || []).reduce((s, i) => s + (i.freightPaise || 0), 0);
  const incl = o.freightStatus !== "PENDING" && o.shippingPaise > 0 && lineFr === o.shippingPaise;
  if (incl) o = { ...o, items: o.items.map(i => ({ ...i, lineTotalPaise: i.lineTotalPaise + (i.freightPaise || 0) })), subtotalPaise: o.subtotalPaise + o.shippingPaise, shippingPaise: 0 };
  const T = TEMPLATES[type], track = `${PUBLIC_URL}/#/account/orders/${encodeURIComponent(o.number)}/track`, view = `${PUBLIC_URL}/#/account/orders/${encodeURIComponent(o.number)}`;
  const paid = o.paymentStatus === "PAID", quote = o.freightStatus === "PENDING";
  const hi = `Hi ${o.customerName || "there"},`, noteHtml = note ? P(`<b>Note from PAPYRON:</b> ${esc(note)}`) : "";
  const attachments = [];
  let body = "", cta, after = "", text = [];
  if (type === "order_confirmed") {
    const pics = await photos(o.items);
    if (!inline) pics.forEach((b, k) => attachments.push({ filename: `product-${k + 1}.jpg`, content: b, cid: `product-${k}@papyron`, contentType: "image/jpeg", contentDisposition: "inline" }));
    const lead = paid ? "We've received your payment and your PAPYRON order has been successfully placed." : "Your PAPYRON order has been successfully placed.";
    const pay = paid ? "Paid" : o.paymentMethod === "COD" ? "Pay on delivery" : "Awaiting payment";
    const sums = [["Items subtotal", rupees(o.subtotalPaise)], ...(o.discountPaise ? [["Discount", `−${rupees(o.discountPaise)}`]] : []),
      ["Delivery charges", quote ? "To be confirmed" : incl ? "Included in prices" : o.shippingPaise ? rupees(o.shippingPaise) : "Free"], ["Applicable taxes", o.taxAddedPaise ? rupees(o.taxAddedPaise) : "Included in prices"]];
    const total = [paid ? "Total paid" : "Order total", `${rupees(o.totalPaise)}${quote ? " + delivery" : ""}`];
    const invoice = pdf ? "Your PDF invoice is attached to this email and is also available under My Orders." : quote ? "We will confirm the delivery charge with you. Your invoice will be emailed once it is confirmed." : "Your invoice will be available under My Orders once it is issued.";
    const f = [["Order ID", o.number], ["Order date", day(o.placedAt)], ["Payment status", pay], ["Estimated delivery", estimate(o)]];
    body = P(esc(hi)) + P(lead) + P("Our team will begin preparing your products shortly.") + H("Order details") + facts(f) + H("Your ordered products") + products(o, pics, k => inline ? `data:image/jpeg;base64,${pics[k].toString("base64")}` : `cid:product-${k}@papyron`)
      + H("Payment summary") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">${sums.map(([k, v]) => `<tr><td style="padding:5px 0;color:#556">${k}</td><td style="padding:5px 0;text-align:right">${v}</td></tr>`).join("")}<tr><td style="padding:10px 0;font-size:16px;border-top:1px solid #ddd"><b>${total[0]}</b></td><td style="padding:10px 0;font-size:16px;text-align:right;border-top:1px solid #ddd"><b>${total[1]}</b></td></tr></table>`
      + (o.containsSample ? P("Some prices are SAMPLE prices; we will confirm the final price with you before dispatch.", "font-size:13px;color:#556") : "") + H("Delivery address") + address(o);
    cta = [track, "Track Your Order"]; after = P(invoice) + P("Thank you for choosing PAPYRON.");
    text = [lead, "Our team will begin preparing your products shortly.", f.map(r => r.join(": ")).join("\n"), o.items.map(i => `${i.productName}, ${i.sizeLabel !== ONE_SIZE ? `${i.sizeLabel}, ` : ""}${i.colourName}${i.custom ? ", with your logo" : ""}: ${i.qty} pcs, ${rupees(i.lineTotalPaise)}${i.priceIsSample ? " (SAMPLE price)" : ""}`).join("\n"),
      [...sums, total].map(r => r.join(": ")).join("\n"), `Delivery address:\n${addrLines(o).join("\n")}`, `Track your order: ${track}`, invoice, "Thank you for choosing PAPYRON."];
    if (pdf && inv) attachments.push({ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: pdf });
  } else if (type === "order_in_progress") {
    const f = [["Order ID", o.number], ["Current status", "In Progress"], ["Estimated delivery", estimate(o)]];
    const a = ["Great news! Our team has started preparing your PAPYRON order.", "Your products are being prepared and packed for dispatch."], b = "We'll let you know as soon as your order is dispatched.", z = "Thank you for choosing PAPYRON for your packaging needs.";
    body = P(esc(hi)) + a.map(x => P(x)).join("") + facts(f) + noteHtml + P(b); cta = [track, "Track Your Order"]; after = P(z);
    text = [...a, f.map(r => r.join(": ")).join("\n"), note, b, `Track your order: ${track}`, z];
  } else if (type === "order_out_for_delivery") {
    const f = [["Order ID", o.number], ["Courier partner", o.trackingCarrier], ["Tracking number", o.trackingNumber], ["Expected delivery", o.expectedDeliveryAt ? day(o.expectedDeliveryAt) : o.deliveryEstimate]].filter(r => r[1]);
    const a = "Your PAPYRON order has been dispatched and is on its way to your address.", b = "Please ensure someone is available to receive your order.", z = "We look forward to delivering your packaging products.", link = o.trackingUrl || track;
    body = P(esc(hi)) + P(a) + H("Delivery details") + facts(f) + H("Delivering to") + address(o) + noteHtml + P(b); cta = [link, "Track Your Delivery"]; after = P(z);
    text = [a, f.map(r => r.join(": ")).join("\n"), `Delivering to:\n${addrLines(o).join("\n")}`, note, b, `Track your delivery: ${link}`, z];
  } else {
    const f = [["Order ID", o.number], ["Delivery date", day(o.deliveredAt || new Date())], ["Order status", "Delivered"]];
    const a = ["Your PAPYRON order has been successfully delivered.", "We hope you're delighted with your products and look forward to supporting your business again."], shop = `${PUBLIC_URL}/#/products`;
    const b = "Need more packaging for your next creation?", c = "If you have any questions about your order, our support team is here to help.";
    body = P(esc(hi)) + a.map(x => P(x)).join("") + facts(f) + noteHtml; cta = [view, "View Your Order"]; after = P(b) + button(shop, "Shop Again", true) + P(c) + P("Thank you for choosing PAPYRON.");
    text = [...a, f.map(r => r.join(": ")).join("\n"), note, `View your order: ${view}`, `${b} ${shop}`, c, "Thank you for choosing PAPYRON."];
  }
  return { subject: T.subject(o.number), html: layout(T.title, body + button(...cta) + after + sign), attachments: attachments.length ? attachments : undefined,
    text: [T.title, hi, ...text, "Warm regards,\nTeam PAPYRON", "Crafted for cakes, packed for perfection."].filter(Boolean).join("\n\n") };
}

/* build and send. kind defaults to the template; sendMail skips it when the type is switched off */
export async function sendOrderMail(type, order, opt = {}) {
  const o = order.items ? order : await db.order.findUnique({ where: { id: order.id }, include: { items: true } });
  return sendMail({ to: o.email, kind: opt.kind || type, orderId: o.id, invoiceId: opt.inv?.id, ...(await orderMail(type, o, opt)) });
}

/* a made-up order for the admin preview and test emails: placeholders in [brackets], a real product and its photo, SAMPLE price */
export async function sampleOrder() {
  const p = await db.product.findFirst({ where: { status: "PUBLISHED", variants: { some: { active: true } } }, include: { variants: { where: { active: true }, take: 1 }, colours: true }, orderBy: { id: "asc" } });
  const v = p?.variants[0], now = new Date();
  return { number: "[Order ID]", customerName: "[Customer Name]", placedAt: now, deliveredAt: now, paymentStatus: "PAID", paymentMethod: "UPI", freightStatus: "FINAL", deliveryEstimate: "[Delivery Estimate]", expectedDeliveryAt: null,
    trackingCarrier: "[Courier Name]", trackingNumber: "[Tracking Number]", trackingUrl: "", subtotalPaise: 100000, discountPaise: 0, shippingPaise: 10000, taxAddedPaise: 0, totalPaise: 110000, containsSample: true,
    shippingAddress: JSON.stringify({ name: "[Customer Name]", line1: "[Customer Shipping Address]", city: "[City]", state: "[State]", pincode: "[PIN]" }),
    items: [{ productId: p?.id, variantId: v?.id, productName: p?.name || "[Product Name]", sizeLabel: v?.sizeLabel || "[Size]", colourName: v ? v.colourKey[0].toUpperCase() + v.colourKey.slice(1) : "[Colour]", custom: false, qty: 100, lineTotalPaise: 100000, priceIsSample: true }] };
}
