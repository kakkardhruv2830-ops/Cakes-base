import { COLOURS } from "./data.js";

/* Product search: every word typed must be found somewhere in the product (name, category, colours, sizes), in any order.
   Sizes are written one way first, so 12 inch, 12in, 12\u2033 and 12" are the same, and so are 30 cm and 30cm. */
const plain = s => String(s).toLowerCase().replace(/[\u2033\u201c\u201d]|''/g, '"').replace(/(\d)\s*-?\s*(?:inches|inch|in)(?![a-z])/g, '$1"').replace(/(\d)\s+(?=cm|ml|")/g, "$1");
const words = s => plain(s).split(/[^a-z0-9".]+/).filter(Boolean);
export function finds(p, query) {
  const ask = words(query);
  if (!ask.length) return !query.trim();
  const has = words([p.name, p.cat, p.short, p.range, ...p.colours.map(c => COLOURS[c].n), ...p.sizes.flat()].join(" "));
  /* a number must start the word (12 finds 12", not 312); "boxes" and "bases" also find box and base */
  const hit = w => has.some(h => (/^\d/.test(w) ? h.startsWith(w) : h.includes(w)));
  return ask.every(w => hit(w) || (w.length > 3 && w.endsWith("s") && (hit(w.slice(0, -1)) || hit(w.replace(/es$/, "")))));
}
