import { useState, useSyncExternalStore } from "react";
import { ROOT } from "./api.js";

/* The logo, everywhere it appears on the site and in the admin. Shows the one uploaded in Admin › Settings › Brand,
   or the built-in PAPYRON logo. An uploaded logo is fitted into the same space, so no page changes size. */
let brand = { logoUrl: "", faviconUrl: "", logoOpaque: undefined };
const subs = new Set(), sub = f => { subs.add(f); return () => subs.delete(f); };
export function setBrand(b) {
  brand = { logoUrl: b?.logoUrl || "", faviconUrl: b?.faviconUrl || "", logoOpaque: b?.logoOpaque };
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) { icon.dataset.own ||= icon.getAttribute("href"); icon.setAttribute("href", brand.faviconUrl || icon.dataset.own); }
  subs.forEach(f => f());
}
/* for the admin, which does not load the shop's data */
export async function loadBrand() {
  try { const r = await fetch(ROOT + "api/site", { credentials: "same-origin" }); if (r.ok) setBrand(await r.json()); } catch { /* keep the built-in logo */ }
}
export function Logo({ dark, alt = "PAPYRON — Bakery & Food Packaging Solutions", ...rest }) {
  const b = useSyncExternalStore(sub, () => brand), [bad, setBad] = useState("");
  if (!b.logoUrl || bad === b.logoUrl) return <img src={ROOT + (dark ? "assets/logo-dark-bg.svg" : "assets/logo-nav.svg?v=2")} alt={alt} width="2760" height="615" {...rest} />;
  /* on dark backgrounds a transparent logo is shown in white, or dark lettering would disappear */
  return <img {...rest} src={b.logoUrl} alt={alt} width="2760" height="615" onError={() => setBad(b.logoUrl)}
    style={{ ...rest.style, aspectRatio: "2760 / 615", objectFit: "contain", objectPosition: rest.className === "au-logo" ? "center" : "left center", filter: dark && b.logoOpaque === false ? "brightness(0) invert(1)" : undefined }} />;
}
