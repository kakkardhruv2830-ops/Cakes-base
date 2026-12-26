import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The site is served from the root of its domain, because pages have real addresses (/products/round-cake-base).
// /admin/* is the same single-page app (it switches to the admin panel).
const API = process.env.HAWK_API || "http://127.0.0.1:4310";
export default defineConfig({
  base: "/",
  plugins: [react()],
  build: { assetsDir: "static" },
  server: {
    // dev server only: let the Cloudflare quick tunnel reach it (Vite rejects unknown Host headers)
    allowedHosts: ["correct-tooth-signal-belkin.trycloudflare.com"],
    // the backend (storefront/backend, `npm run dev`) answers /api and serves uploaded photos
    proxy: { "/api": { target: API, changeOrigin: false }, "/uploads": { target: API }, "/img": { target: API } },
  },
});
