/* Tells the owner about a new enquiry by email. Without SMTP settings it only logs, so the
   API works the same either way; a failed email never fails the customer's request. */
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { COLOURS, rupees, SELLER } from "./catalogue.js";

const inr = n => "₹" + n.toLocaleString("en-IN");

export function enquiryText(e, items, adminUrl) {
  const lines = [
    `New ${e.kind === "bulk" ? "bulk enquiry" : "quote request"} ${e.ref}`,
    "",
    `Name:    ${e.name}`,
    `Phone:   ${e.phone}`,
    e.email && `Email:   ${e.email}`,
    e.product && `Product: ${e.product}`,
  ].filter(v => v !== null && v !== undefined && v !== false && v !== "");
  if (e.message) lines.push("", "Message:", e.message);
  if (items.length) {
    lines.push("", "Items:");
    for (const it of items) {
      const print = it.custom ? ` · logo print${it.print_text ? ` + text “${it.print_text}”` : ""}${it.logo_id ? " (logo attached)" : " (no logo file uploaded)"}` : "";
      lines.push(`• ${it.name} — ${it.size}, ${(COLOURS[it.colour] || { n: it.colour }).n}: ${it.qty.toLocaleString("en-IN")} pieces${print}`);
    }
    lines.push("", `Estimate at SAMPLE prices: ${inr(e.estimate)} (not a real price; printing not included)`);
  }
  if (adminUrl) lines.push("", `Open in the inbox: ${adminUrl}`);
  return lines.join("\n");
}

export function orderText(o, siteUrl) {
  const a = o.shipping;
  const lines = [`New order ${o.ref} · waiting for payment (UPI)`, "",
    `Customer: ${o.name}${o.company ? ` (${o.company})` : ""}`, `Phone:    ${o.phone}`, `Email:    ${o.email}`,
    o.gstin && `GSTIN:    ${o.gstin}`, "", "Deliver to:", a.line1, a.line2, `${a.city}, ${a.state} ${a.pin}`, "", "Items:"].filter(v => v !== null && v !== undefined && v !== false && v !== "");
  for (const i of o.items) lines.push(`• ${i.name} — ${i.size}, ${(COLOURS[i.colour] || { n: i.colour }).n}${i.custom ? ` · logo print${i.text ? ` + text “${i.text}”` : ""}` : ""}: ${i.qty.toLocaleString("en-IN")} × ${rupees(i.unit)} = ${rupees(i.line)}`);
  lines.push("", `Subtotal: ${rupees(o.subtotal)}`, `GST${o.gstRate ? ` @ ${o.gstRate}%` : ""}: ${rupees(o.gst)}`, `Total:    ${rupees(o.total)}`);
  if (o.samplePrices) lines.push("", "Prices are SAMPLE prices.");
  if (o.note) lines.push("", "Customer note:", o.note);
  if (siteUrl) lines.push("", `Order page: ${siteUrl.replace(/\/?$/, "/")}#/order/${o.ref}/${o.token}`);
  return lines.join("\n");
}

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* the email: a short note, then the tax invoice itself (src/invoice.js), then a link to print it */
export function invoiceEmail(o, invoice, siteUrl) {
  const link = siteUrl ? `${siteUrl.replace(/\/?$/, "/")}api/orders/${encodeURIComponent(o.ref)}/invoice?t=${encodeURIComponent(o.token)}` : "";
  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#111">
<div style="max-width:860px;margin:0 auto;padding:16px">
<p style="font-size:15px">Thank you for your order. We have received your payment of <b>₹${(o.total / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</b> — order <b>${esc(o.ref)}</b> is confirmed. Your tax invoice <b>${esc(o.invoiceNo)}</b> is below.</p>
${link ? `<p style="font-size:14px"><a href="${esc(link)}" style="color:#1b6fb5;font-weight:700">Open the invoice to print or save as PDF</a></p>` : ""}
${invoice}
<p style="font-size:12px;color:#555;margin-top:16px">Questions? Reply to this email or call ${esc(SELLER.phone)}.</p>
</div></body></html>`;
}


export function makeNotifier(config, log = console) {
  const { smtp, notifyTo } = config;
  const on = !!(smtp.host && notifyTo.length && smtp.from);
  const mail = !!(smtp.host && smtp.from);        /* can email customers (login codes, invoices) */
  const transport = on ? nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  }) : null;

  return {
    enabled: on,
    customerMail: mail,
    /* login: the one-time code */
    async loginCode(email, code, minutes) {
      if (!mail) return false;
      try {
        await transport.sendMail({ from: smtp.from, to: email, subject: `${code} is your Shree Balaji login code`,
          text: `Your login code is ${code}\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email.\n\n${SELLER.name}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#15241e"><p>Your login code for <b>${esc(SELLER.name)}</b>:</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#162540;margin:18px 0">${code}</p><p style="color:#5a6b66;font-size:13px">It works for ${minutes} minutes. If you did not ask for it, ignore this email.</p></div>` });
        return true;
      } catch (err) { log.error?.(`[notify] could not email a login code: ${err.message}`); return false; }
    },
    /* order confirmed (paid): the invoice to the customer's login email, a copy to the owner */
    async invoice(o, invoice) {
      if (!mail) { log.info?.(`[notify] email is off; invoice ${o.invoiceNo} for ${o.ref} not emailed`); return false; }
      try {
        await transport.sendMail({ from: smtp.from, to: o.email, bcc: notifyTo.length ? notifyTo : undefined, replyTo: notifyTo[0],
          subject: `Invoice ${o.invoiceNo} · order ${o.ref} confirmed — ${SELLER.name}`,
          text: `Thank you. We have received your payment of ${rupees(o.total)}; order ${o.ref} is confirmed.\nInvoice ${o.invoiceNo}.${config.siteUrl ? `\n\nView or print it: ${config.siteUrl.replace(/\/?$/, "/")}#/order/${o.ref}/${o.token}` : ""}\n\n${SELLER.name} · ${SELLER.phone}`,
          html: invoiceEmail(o, invoice, config.siteUrl) });
        return true;
      } catch (err) { log.error?.(`[notify] could not email invoice ${o.invoiceNo}: ${err.message}`); return false; }
    },
    /* a new order: to the owner, and (if SITE_URL is set) the payment page link to the customer */
    async order(o) {
      const text = orderText(o, config.siteUrl);
      if (!on) { log.info?.(`[notify] email is off (no SMTP settings); new order ${o.ref}`); return false; }
      try {
        await transport.sendMail({ from: smtp.from, to: notifyTo, subject: `${o.ref} · New order from ${o.name} · ${rupees(o.total)}`, text, replyTo: o.email || undefined });
        if (o.email && config.siteUrl) await transport.sendMail({ from: smtp.from, to: o.email, replyTo: notifyTo[0],
          subject: `Your order ${o.ref} — Shree Balaji Agro Industries`,
          text: `Thank you for your order ${o.ref} (${rupees(o.total)}). It is confirmed once your payment reaches us; we then email your invoice.\n\nPay or check your order: ${config.siteUrl.replace(/\/?$/, "/")}#/order/${o.ref}/${o.token}\n\nShree Balaji Agro Industries` });
        return true;
      } catch (err) { log.error?.(`[notify] could not email order ${o.ref}: ${err.message}`); return false; }
    },
    /* the customer typed a UTR: the owner checks the bank account, then marks the order paid */
    async claim(o) {
      if (!on) { log.info?.(`[notify] email is off; ${o.ref}: customer gave UTR ${o.paymentClaim}`); return false; }
      try {
        await transport.sendMail({ from: smtp.from, to: notifyTo, subject: `${o.ref} · Customer says paid ${rupees(o.total)} · UTR ${o.paymentClaim}`,
          text: `${o.name} says they paid ${rupees(o.total)} for order ${o.ref} by UPI.\nUTR / reference: ${o.paymentClaim}\n\nNot verified. Check your bank account for this amount and UTR, then mark the order paid in the inbox.${config.adminUrl ? `\n\n${config.adminUrl}` : ""}` });
        return true;
      } catch (err) { log.error?.(`[notify] could not email UTR for ${o.ref}: ${err.message}`); return false; }
    },
    async enquiry(e, items, logos) {
      const text = enquiryText(e, items, config.adminUrl);
      if (!on) { log.info?.(`[notify] email is off (no SMTP settings); new enquiry ${e.ref}`); return false; }
      try {
        await transport.sendMail({
          from: smtp.from, to: notifyTo, subject: `${e.ref} · ${e.kind === "bulk" ? "Bulk enquiry" : "Quote request"} from ${e.name}`,
          text, replyTo: e.email || undefined,
          attachments: logos.map(l => ({ filename: l.orig_name || `${l.id}${path.extname(l.file)}`, path: l.path, contentType: l.mime }))
            .filter(a => fs.existsSync(a.path)),
        });
        return true;
      } catch (err) {
        log.error?.(`[notify] could not email enquiry ${e.ref}: ${err.message}`);
        return false;
      }
    },
  };
}
