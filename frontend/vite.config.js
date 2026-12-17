import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" keeps every URL relative, so the built site works from any folder or GitHub Pages.
// /admin/* is the same single-page app (it switches to the admin panel).
const API = process.env.HAWK_API || "http://127.0.0.1:4310";
/* dev only: /admin/... pages ask for relative files (assets/..., static/...) under /admin/ — serve the real ones */
const adminFiles = { name: "admin-files", configureServer(s) { s.middlewares.use((req, _res, next) => { if (/^\/admin\/(assets|static)\//.test(req.url)) req.url = req.url.slice(6); next(); }); } };
export default defineConfig({
  base: "./",
  plugins: [react(), adminFiles],
  build: { assetsDir: "static" },
  server: {
    // dev server only: let the Cloudflare quick tunnel reach it (Vite rejects unknown Host headers)
    allowedHosts: ["correct-tooth-signal-belkin.trycloudflare.com"],
    // the backend (storefront/backend, `npm run dev`) answers /api and serves uploaded photos
    proxy: { "/api": { target: API, changeOrigin: false }, "/uploads": { target: API } },
  },
});
