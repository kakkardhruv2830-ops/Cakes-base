import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The site is served from the root of its domain, because pages have real addresses (/products/round-cake-base).
// /admin/* is the same single-page app (it switches to the admin panel).
const API = process.env.HAWK_API || "http://127.0.0.1:4310";
/* The shop's own files are asked for with the page instead of one after the other. data-for = only on that kind of page;
   the server (backend/src/pages.js) leaves out the ones a page does not need. */
const early = { name: "early-files", enforce: "post", transformIndexHtml: { order: "post", handler(_html, { bundle }) {
  if (!bundle) return;
  const find = n => Object.values(bundle).find(c => c.type === "chunk" && c.facadeModuleId?.replace(/\\/g, "/").endsWith("/src/" + n)), files = new Map();
  const add = (file, page, css) => { const x = files.get(file) || { css, pages: new Set() }; x.pages.add(page); files.set(file, x); };
  for (const [name, page] of [["App.jsx", "all"], ["store.jsx", "all"], ["pages/Product.jsx", "Product"], ["pages/Simple.jsx", "Simple"], ["pages/Legal.jsx", "Legal"], ["pages/Guides.jsx", "Guides"]]) {
    const c = find(name); if (!c) continue;
    for (const f of [c, ...c.imports.map(i => bundle[i])]) if (f?.type === "chunk" && !f.isEntry) { add(f.fileName, page); for (const s of f.viteMetadata?.importedCss || []) add(s, page, true); }
  }
  const tags = [...files].map(([file, x]) => ({ tag: "link", injectTo: "head", attrs: { rel: x.css ? "preload" : "modulepreload", ...(x.css ? { as: "style" } : {}), href: "/" + file, crossorigin: true, "data-shop": true, ...(x.pages.has("all") ? {} : { "data-for": [...x.pages].join(" ") }) } }));
  return tags;
} } };
export default defineConfig({
  base: "/",
  plugins: [react(), early],
  build: { assetsDir: "static" },
  server: {
    // dev server only: let the Cloudflare quick tunnel reach it (Vite rejects unknown Host headers)
    allowedHosts: ["correct-tooth-signal-belkin.trycloudflare.com"],
    // the backend (storefront/backend, `npm run dev`) answers /api and serves uploaded photos
    proxy: { "/api": { target: API, changeOrigin: false }, "/uploads": { target: API }, "/img": { target: API } },
  },
});
