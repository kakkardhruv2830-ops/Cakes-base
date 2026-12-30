/* Products sold without a size choice (the pastry bases) keep one hidden size called ONE_SIZE, because
   prices, carts and stock are stored per size. Its name is never shown: */
export const ONE_SIZE = "One size";
/* a size as it is written in a web address: 8" → 8-inch (the same rule as backend/src/variants.js) */
export const sizeKey = s => String(s).toLowerCase().replace(/["″]/g, " inch").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
export const hasSize = s => !!s && s !== ONE_SIZE;
export const sizeDot = s => (hasSize(s) ? `${s} · ` : "");   /* before the colour: "5" · Gold" */
export const dotSize = s => (hasSize(s) ? ` · ${s}` : "");   /* after a name: "Round Cake Base · 5"" */
export const spSize = s => (hasSize(s) ? ` ${s}` : "");      /* inside a sentence: "Round Cake Base 5" is…" */
