# Frontend — Shree Balaji Agro Industries storefront (prototype)

React + Vite website of the storefront. Prices are SAMPLE data; the site takes no real orders or payments.

## Run it

```
npm install
npm run dev        # http://127.0.0.1:5173  (add ?motion to force animations); /api goes to the backend on :8787
npm run build      # static site in dist/ — open from any folder or host on GitHub Pages
```

## Layout

| Path | What |
|---|---|
| `src/catalogue.js` | Products, colours, sizes, quantity steps and sample prices (2026–27 catalogue), with no browser code: the backend validates enquiries against this same file |
| `src/data.js` | Re-exports the catalogue, plus page data (home sections, logo print spots) and helpers |
| `src/api.js` | Calls to the backend: enquiries, logo upload, owner's inbox |
| `src/store.jsx` | Cart, saved list, toast, drawer/menu state and the hash router (`#/product/…`) |
| `src/components/` | Header, menu, footer, cart drawer, toast, buy bar, product card |
| `src/home/` | Home page sections; `scrollTrack.js` is the scroll-driven hero video |
| `src/pages/` | Products, product detail, logo designer, about, contact, owner's inbox (`#/admin`) |
| `src/styles.css` | All styles (unchanged from the single-file version) |
| `public/assets/` | Genuine product photos, logo and hero clips |

Rules for changes: see `../CLAUDE.md`. Missing photos and assets are listed in `ASSETS-NEEDED.md`.
