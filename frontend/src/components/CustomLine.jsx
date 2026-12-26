/* A printed cake base in the cart, checkout and order pages: the server-made preview of the design
   (base photo with the print in place) and a short description of what prints. */
import { useEffect, useState } from "react";
import { api, apiUrl } from "../api.js";
import { byId, COLOURS, picOf } from "../data.js";

const INK = { BLACK: "black", GOLD: "metallic gold" };
const cache = new Map();
/* the saved design (for cart lines, which only carry its id) */
export function useDesign(id) {
  const [d, setD] = useState(() => cache.get(id) || null);
  useEffect(() => {
    if (!id || cache.has(id)) { setD(cache.get(id) || null); return; }
    let live = true;
    api(`customizations/${id}`).then(r => { cache.set(id, r.customization); if (live) setD(r.customization); }).catch(() => {});
    return () => { live = false; };
  }, [id]);
  return d;
}
export const previewUrl = id => apiUrl(`customizations/${id}/preview.png`);
/* "Logo: bakery.pdf · black print · 44.5 × 22.2 mm" */
export function designText(d) {
  if (!d) return "Custom printed";
  const what = d.method === "TEXT" ? `Text: “${[d.text1, d.text2].filter(Boolean).join(" / ")}”${d.font ? ` (${d.font}${d.bold ? ", bold" : ""})` : ""}` : `Logo: ${d.artworkName || d.artwork?.name || "uploaded file"}`;
  return `${what} · ${INK[d.ink] || ""} print · ${d.printWmm} × ${d.printHmm} mm`;
}
export function CustomThumb({ id, alt = "Your custom printed base", className = "" }) {
  return <img className={className} src={previewUrl(id)} alt={alt} loading="lazy" />;
}
/* the description line for a cart line (fetches the design) */
export function CartDesign({ id }) {
  const d = useDesign(id);
  return <span className="cz-dline">{designText(d)}</span>;
}

/* the photo of an ordered item, from the names kept in the order */
const colourOf = name => Object.keys(COLOURS).find(k => COLOURS[k].n === name || k === name);
export const linePic = (slug, colour, size, sizes) => { const p = byId(slug); return p ? picOf(p, colourOf(colour) || colour, size, sizes) : {}; };
