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

- Owner override (19 Dec 2026): pages stretch to the left and right edges (side gap `--pad`, at most 48px; `.wrap` up to 2200px; five products per row from 1600px). Headings stay small and professional: about 22–48px, weight 700. The enquiry buttons say "Bulk Orders", not "Request a quote".

- Owner override (19 Dec 2026): no footer on the cart, Order Confirmed, My Orders (list, details, Track Order), login and sign-up pages (`noFooter` in `frontend/src/App.jsx`).

## Authentic product images (non-negotiable)
- Use only genuine company product photographs (source: `D:/project1/catalogue/img/p/`, same set as the 2026–27 catalogue PDF). Owner, 19 Dec 2026: the product photos on the site are now the `hw-*` files, made from the owner's Google Drive photoshoot and `catalogue/Hawk_Catalogue_v19.pdf`. Gold cake and pastry bases use the catalogue or photos the owner sent directly (never the Drive); container photos have transparent backgrounds; at most 4 photos per colour.
- Customers see the word "thumb", not "handle" (owner, 19 Dec 2026). The web address is `cake-base-with-thumb`; old `...-handle` links redirect. SKUs and photo file names keep the old word.
- Owner override (19 Dec 2026): every gold cake and pastry base photo (not drum boards) is colour-corrected to one gold, about `rgb(217,152,18)`, with reduced glare. Originals and the script are in `D:/project1/backups/gold-match-2026-12-19/`; put any new gold base photo through `match-gold.py`.
- Apart from that, never generate, recreate, recolour, distort or replace products. Never use the same photo to pretend it is a different size or product.
- Background removal and non-destructive resizing or compression are allowed.
- Food or decorative images may be used only as supporting elements, with usage rights, and never presented as company products.
- If an asset is missing, report it (see `frontend/ASSETS-NEEDED.md`). Never invent it.

## Business information
- Never invent product specifications, sizes, prices, certifications, statistics or company facts.
- Confirmed by the owner (19 Dec 2026): HAWK delivers all over India ("Pan India Delivery" may be shown).
- Phone numbers (owner, 19 Dec 2026): the profile shows the number saved with the customer's Home address; each order, its admin page and its invoice show the number of the address it was delivered to.
- Never show a per-piece price on the customer site, in customer emails or on invoices; show the total for the chosen quantity (owner, 19 Dec 2026).
- Order emails (owner, 19 Dec 2026): the four customer templates (confirmed, in progress, out for delivery, delivered) use the owner's wording and live in `backend/src/orderMails.js`. Each type has an on/off switch in Admin → Settings → Email & SMTP, enforced in `backend/src/mail.js`; login codes are always sent. Admin Settings shows one card per setting.
- Prices are sample data and must stay marked SAMPLE until the owner supplies real ones.
- The top "Prototype" bar was removed at the owner's request (Dec 2026). Keep the SAMPLE labels on prices and the cart's "no real orders or payments" note. No real payments or ordering without explicit authorisation.

## Working practice
- Preserve existing working functionality (catalogue, filters and search, product pages, cart, logo-base designer, enquiry form) unless told otherwise.
- Back up before large redesigns (`D:/project1/backups/`).
- Test every change in a real browser at mobile and desktop widths before calling it complete. Check the console for errors and that assets load. Report only tests that were actually run.
- Repository layout: `frontend/` holds all website (UI) work; `backend/` holds all server-side work (APIs, database, order/enquiry handling). Keep UI code out of `backend/` and server code out of `frontend/`.
- The website is a React app (Vite) in `frontend/`. Source is in `frontend/src/`, images and videos in `frontend/public/assets/`. Install once with `npm install` inside `frontend/`.
- Local preview (run inside `frontend/`): `npm run dev` (http://127.0.0.1:5173). Build with `npm run build` into `frontend/dist/`, which works from any folder. Add `?motion` to the URL to force full motion on a machine that has reduced motion turned on.
- Keep the class names and IDs used by `frontend/src/styles.css`; the CSS is shared unchanged with the pre-React page.
