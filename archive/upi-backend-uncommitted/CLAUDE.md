# Shree Balaji Agro Industries — storefront: permanent rules

Read this file before starting any development task in this folder. These rules apply to every future change unless the owner explicitly overrides them.

## Mobile first (highest design priority)
- Design for smartphones first, then adapt to tablets and desktops. Never treat responsiveness as an afterthought.
- Every feature, section, animation and page must work properly on mobile.
- Test at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 px viewport widths.
- Never introduce horizontal overflow (check `document.documentElement.scrollWidth <= innerWidth`).
- Touch targets are at least 44 × 44 px with comfortable spacing.
- Never depend only on hover. Every hover effect needs a tap or focus equivalent.
- Keep performance excellent on mid-range Android phones: optimised images, GPU-friendly transforms, no needless animation loops, no layout shift.
- Owner override (Dec 2026): the site runs full motion on every device, including the scroll-driven hero video, even when the device asks for reduced motion. The still reduced-motion layout is kept in the code and comes back by setting `RESPECT_REDUCED_MOTION = true` in `frontend/src/data.js`.

## Brand
- Keep the original logo (`assets/logo.webp`) and brand colours:
  - navy `#162540` (logo / header / footer)
  - teal `#4c7974` (primary buttons)
  - logo teal `#5e928c`
  - warm ivory `#f8f7f3`
  - white `#ffffff`
- Gold, silver and kraft come only from the product photographs.
- Typography: modern sans-serif (Inter Tight for display, Inter for text). No oversized decorative serifs.

## Authentic product images (non-negotiable)
- Use only genuine company product photographs (source: `D:/project1/catalogue/img/p/`, same set as the 2026–27 catalogue PDF).
- Never generate, recreate, recolour, distort or replace products. Never use the same photo to pretend it is a different size or product.
- Background removal and non-destructive resizing or compression are allowed.
- Food or decorative images may be used only as supporting elements, with usage rights, and never presented as company products.
- If an asset is missing, report it (see `frontend/ASSETS-NEEDED.md`). Never invent it.

## Business information
- Never invent product specifications, sizes, prices, certifications, statistics or company facts.
- Prices are sample data and must stay marked SAMPLE until the owner supplies real ones.
- The top "Prototype" bar was removed at the owner's request (Dec 2026). Keep the SAMPLE labels on prices while the owner's price list is marked SAMPLE.
- Owner authorisation (Dec 2026): customers can place orders and get a proforma invoice, and pay by a dynamic UPI QR (owner's own UPI ID, `UPI_ID`; no payment gateway — Razorpay was removed at the owner's request). A QR scan or a customer-entered UTR never marks an order paid: only the owner does, in the inbox, after checking the bank (or a future bank API/webhook). Customers log in with an email code; once the owner marks an order paid, a GST tax invoice in the owner's own layout (their sample SBAI/2026-27/146) is numbered and emailed to the login email. Seller GSTIN, bank details and HSN codes are owner settings in the database — never hard-code or guess them. Prices come only from the owner's price list (`#/admin/prices`) or the catalogue's SAMPLE "from" price; the server always re-prices orders.

## Working practice
- Preserve existing working functionality (catalogue, filters and search, product pages, cart, logo-base designer, enquiry form) unless told otherwise.
- Back up before large redesigns (`D:/project1/backups/`).
- Test every change in a real browser at mobile and desktop widths before calling it complete. Check the console for errors and that assets load. Report only tests that were actually run.
- Repository layout: `frontend/` holds all website (UI) work; `backend/` holds all server-side work (APIs, database, order/enquiry handling). Keep UI code out of `backend/` and server code out of `frontend/`.
- The website is a React app (Vite) in `frontend/`. Source is in `frontend/src/`, images and videos in `frontend/public/assets/`. Install once with `npm install` inside `frontend/`.
- Local preview (run inside `frontend/`): `npm run dev` (http://127.0.0.1:5173). Build with `npm run build` into `frontend/dist/`, which works from any folder. Add `?motion` to the URL to force full motion on a machine that has reduced motion turned on.
- Keep the class names and IDs used by `frontend/src/styles.css`; the CSS is shared unchanged with the pre-React page.
