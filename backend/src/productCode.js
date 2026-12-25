/* Product codes approved by the owner (25 Dec 2026): CB08SQGG = cake base, 8 inch, square, gold gloss; DB20WHRD = drum board, 20 cm, white, round;
   a mixed-colour drum pack uses the white code (owner). PBSQGM = pastry base, square, golden matte; PC250WH = paper container, 250 ml, white. Anything outside the list gives "" (never a guess). */
const CAKE = { "square-cake-base": "SQ", "round-cake-base": "RD", "cake-base-with-thumb": "TH" }, CAKE_COLOUR = { gold: "GG", white: "WH", black: "BK" };
const PASTRY = { "square-pastry-base": "SQ", "round-pastry-base": "RD", "rectangle-pastry-base": "RT", "triangle-pastry-base": "TR" }, PASTRY_COLOUR = { gold: "GM", white: "WH", black: "BK" };
const DRUM_COLOUR = { white: "WH", gold: "GD", silver: "SL", rosegold: "RG", mixed: "WH" };
const BOX = { "white-paper-container": ["white", "WH"], "kraft-paper-container": ["kraft", "KR"] };

export function productCode(slug, size, colour) {
  const [, n, unit] = String(size).match(/^(\d{1,4}) ?("|cm|ml)$/) || [];
  if (CAKE[slug] && CAKE_COLOUR[colour] && unit === '"') return `CB${n.padStart(2, "0")}${CAKE[slug]}${CAKE_COLOUR[colour]}`;
  if (slug === "cake-drum-board" && DRUM_COLOUR[colour] && unit === "cm") return `DB${n.padStart(2, "0")}${DRUM_COLOUR[colour]}RD`;
  if (PASTRY[slug] && PASTRY_COLOUR[colour] && size === "One size") return `PB${PASTRY[slug]}${PASTRY_COLOUR[colour]}`;
  if (BOX[slug]?.[0] === colour && unit === "ml") return `PC${n}${BOX[slug][1]}`;
  return "";
}
