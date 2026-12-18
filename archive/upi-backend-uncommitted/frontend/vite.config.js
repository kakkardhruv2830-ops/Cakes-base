import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" keeps every URL relative, so the built site works from any folder or GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { assetsDir: "static" },
  /* dev only: forward API calls to the backend (cd ../backend && npm run dev) */
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
