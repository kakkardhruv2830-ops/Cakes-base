/* Dynamic UPI QR for an order: a standard UPI payment link (NPCI "upi://pay") with the order's exact
   amount and number, drawn as a QR on the server. Free: no gateway, no fees.
   It does NOT confirm payment. An order is only marked paid when the owner sees the money in the
   bank account and marks it paid in the inbox. */
import QRCode from "qrcode";

const VPA = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/;

export function makeUpi(cfg = {}) {
  const vpa = String(cfg.vpa || "").trim();
  const enabled = VPA.test(vpa);
  const name = String(cfg.name || "").trim().slice(0, 50);
  return {
    enabled, vpa: enabled ? vpa : "", name,
    /* pa payee address · pn payee name · am amount · cu currency · tr reference · tn note */
    uri(o) {
      const p = [["pa", vpa], ["pn", name], ["am", (o.total / 100).toFixed(2)], ["cu", "INR"]];
      if (cfg.sendRef !== false) p.push(["tr", o.ref]);
      p.push(["tn", `Order ${o.ref}`]);
      return "upi://pay?" + p.filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    },
    qrSvg: uri => QRCode.toString(uri, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#162540", light: "#ffffff" } }),
  };
}
