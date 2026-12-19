/* Products sold without a size choice (the pastry bases) keep one hidden size called ONE_SIZE, because
   prices, carts and stock are stored per size. Its name is never shown: */
export const ONE_SIZE = "One size";
export const hasSize = s => !!s && s !== ONE_SIZE;
export const sizeDot = s => (hasSize(s) ? `${s} · ` : "");   /* before the colour: "5" · Gold" */
export const dotSize = s => (hasSize(s) ? ` · ${s}` : "");   /* after a name: "Round Cake Base · 5"" */
export const spSize = s => (hasSize(s) ? ` ${s}` : "");      /* inside a sentence: "Round Cake Base 5" is…" */
