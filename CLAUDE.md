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
- The brand is **PAPYRON** with the line "Bakery & Food Packaging" (owner, 24 Dec 2026; it was HAWK before). Never use the old name or mark in anything customers or staff see. The logo masters and the script that makes the website images are in `brand/`; the old files are in `D:/project1/backups/hawk-brand-2026-12-24/`. New orders are numbered `PAP-…` and invoices `PAP/…` (GST allows at most 16 characters); older orders and invoices keep their numbers. Internal names that nobody sees stay: the `HAWK_API` variable, the `hw-*` photo files and the Render database `hawk-shop-db` (renaming it would create a new, empty database).
- Logo colours:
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
- Use only genuine company product photographs (source: `D:/project1/catalogue/img/p/`, same set as the 2026–27 catalogue PDF). Owner, 19 Dec 2026: the product photos on the site are now the `hw-*` files, made from the owner's Google Drive photoshoot and `catalogue/Hawk_Catalogue_v19.pdf`. Gold cake bases use the catalogue or photos the owner sent directly (never the Drive); gold triangle and round and white rectangle pastry bases also have 2 Drive photos each (owner, 24 Dec 2026; originals in `D:/project1/backups/pastry-photos-2026-12-24/`); container photos have transparent backgrounds; at most 4 photos per colour (the drum board, sold in mixed colours, shows up to 8 in all; originals in `D:/project1/backups/drum-photos-2026-12-24/`). A photo can belong to one size (admin → product → photos → size list): it is shown first while that size is chosen, and in the cart and orders for that size; the rest are shared. White container, 24 Dec 2026: 2 photos per ml + the range photo in all sizes + the lid photo in all but 750 ml (the owner's own order: 250 ml wide, 350 ml low, 500 ml round, 750 ml tall), drawn larger as the ml goes up (`SIZE_SCALE` in `frontend/src/data.js`), originals in `D:/project1/backups/white-container-photos-2026-12-24/`.
- Customers see the word "thumb", not "handle" (owner, 19 Dec 2026). The web address is `cake-base-with-thumb`; old `...-handle` links redirect. SKUs and photo file names keep the old word.
- Owner override (19 Dec 2026): every gold cake and pastry base photo (not drum boards) is colour-corrected to one gold, about `rgb(217,152,18)`, with reduced glare. Originals and the script are in `D:/project1/backups/gold-match-2026-12-19/`; put any new gold base photo through `match-gold.py`.
- Apart from that, never generate, recreate, recolour, distort or replace products. Never use the same photo to pretend it is a different size or product.
- Background removal and non-destructive resizing or compression are allowed.
- Food or decorative images may be used only as supporting elements, with usage rights, and never presented as company products.
- If an asset is missing, report it (see `frontend/ASSETS-NEEDED.md`). Never invent it.

## Business information
- Never invent product specifications, sizes, prices, certifications, statistics or company facts.
- Confirmed by the owner (19 Dec 2026): PAPYRON delivers all over India ("Pan India Delivery" may be shown).
- Phone numbers (owner, 19 Dec 2026): the profile shows the number saved with the customer's Home address; each order, its admin page and its invoice show the number of the address it was delivered to.
- Show the total for the chosen quantity as the main price. Product cards and product pages also show the per-piece price as one plain, unhighlighted line under it (owner, 24 Dec 2026). Never show a per-piece price anywhere else: cart, checkout, customer emails or invoices (owner, 19 Dec 2026).
- Cake bases start on 8" on cards and product pages, or 10" when 8" can't be bought (owner, 24 Dec 2026; `START_SIZES` in `backend/src/catalog.js`).
- Order emails (owner, 19 Dec 2026): the four customer templates (confirmed, in progress, out for delivery, delivered) use the owner's wording and live in `backend/src/orderMails.js`. Each type has an on/off switch in Admin → Settings → Email & SMTP, enforced in `backend/src/mail.js`; login codes are always sent. Admin Settings shows one card per setting.
- Order stages (owner, 23 Dec 2026): In Progress → Dispatched → Delivered, or Cancelled. In admin a placed order is In Progress at once, with a "New" badge for 24 hours (the New tab lists those orders). The customer sees "Order placed" first; two minutes after placing, the order moves to In Progress by itself (`autoProgress` in `backend/src/orders.js`), without an email. Online orders still waiting for payment are not moved. The status dropdown in the admin orders list always shows In Progress, Dispatched and Delivered; steps that are not possible yet are greyed out. The order details have no Update Status, Record payment or Add charge buttons and no "Changes to the total" list (removed at the owner's request, 23 Dec 2026), so the admin pages currently have no way to cancel an order or record a manual payment; the server routes are kept.
- Online payment (owner, 24 Dec 2026): UPI on Cashfree's own payment page, because the business is below the turnover Cashfree asks for before it allows a QR on our page (S2S). The QR code path stays in `backend/src/payment/cashfree.js` (`CASHFREE_FLOW=qr`). Test keys (`CASHFREE_ENV=sandbox`) are ignored in production, so a test payment can never become a real order. Cash on delivery is switched off for now (owner, 24 Dec 2026; the switch is in Admin → Settings).
- Invoices (owner, 24 Dec 2026): laid out like the tax invoice the client already uses (`renderPdf` in `backend/src/invoice.js`; fonts and logo in `backend/assets/`; the old layout is in `D:/project1/backups/invoice-design-2026-12-24/`). GSTIN 06ABSFS9754Q1ZU is on every invoice (`SELLER_GSTIN` in `backend/src/settings.js`; Admin → Settings can override it). No per-piece rate. Never print an IRN or e-invoice QR that did not come from the government portal. Bank details and terms are typed in Admin → Settings → Invoice, never put in the code (the repository is public). Issued invoices keep their stored PDF.
- Prices are sample data and must stay marked SAMPLE until the owner supplies real ones.
- Owner, 21 Dec 2026: real ex-factory prices, quantity steps and sizes for every product came from "Price List with Freight.xlsx" (applied by `backend/scripts/apply-price-list-2026-12-21.js`; old prices in `D:/project1/backups/prices-2026-12-21/`). Cake bases are now 6"–16" (no 5").
- Zone freight (owner, 21 Dec 2026): Shipping & Freight mode `ZONE` adds each price tier's freight add-on per piece for the delivery zone (Delhi NCR / Haryana-Punjab-Rajasthan-UP-Himachal-J&K / Rest of India; `backend/src/zones.js`, NCR cities editable in Admin → Settings). A line with no add-on for the zone makes the whole order's freight "to be confirmed". Not given by the owner yet: 10" cake bases to Delhi NCR, drum boards, kraft containers.
- Delivery included in prices (owner, 21 Dec 2026): customers see product, cart, checkout, order and email prices with the zone freight already added, with an "Incl. GST & delivery" badge. Owner confirmed (21 Dec 2026) that every product price includes GST: all products have `pricesIncludeGst` true (old values in `D:/project1/backups/gst-incl-2026-12-21/`); GST is 18% on every product, included in the price-sheet prices (owner, 21 Dec 2026), so it is never added on top; GST is worked out on the product value, not on freight. HSN codes are not set yet. A delivery pincode is required on the first visit (`frontend/src/components/PinGate.jsx`, looked up via India Post in `backend/src/pincode.js`; saved in localStorage `sb-loc`). Where a line has no freight rate, prices show without delivery and say "Delivery quoted separately". Admin keeps freight separate: each order item stores `freightPaise`; Orders shows the freight column and per-line freight; Dashboard has a "Products & Freight" card (product total, freight, combined). Invoices still list freight as its own row.
- Custom printing (owner, 21 Dec 2026; page `frontend/src/pages/Design.jsx`, server `backend/src/artwork.js` and `backend/src/routes/customize.js`):
  - Printing is offered only on round cake bases, square cake bases and round cake bases with thumb (`logoPrint` on those three; `CUSTOM_PRODUCTS` in `artwork.js`). Never on pastry bases, drum boards or containers.
  - Ink follows the base colour: gold base → black only; white base → black or metallic gold (two live previews, customer picks); black base → metallic gold only. One colour, no colour picker, no multicolour. The server enforces this.
  - Print area at most 1.75 × 1 in (44.45 × 25.4 mm) on every size, fitted without stretching, never growing with the board. Fixed places: round = bottom centre, square = bottom-right corner, thumb = centred on the thumb only (smaller where the thumb is smaller). No dragging, rotating or resizing. Limits and margins are in Admin → Settings → Custom printing.
  - Thickness is not offered until the owner gives the values.
  - Printed orders use each price tier's "logo order" price (Admin → product → Variants & Pricing); blank means the normal price.
  - Uploads: PNG, JPG, WebP, SVG (cleaned of scripts and links), PDF (page picker) and CDR (converted with Inkscape; if that fails the file is kept for manual artwork approval, never a fake preview). Files live in `backend/private/` (not in git).
  - The customer must tick "I confirm that the artwork and customization preview are correct." before Add to cart; each design is its own cart line and is saved with the order.
- The top "Prototype" bar was removed at the owner's request (Dec 2026). Keep the SAMPLE labels on prices and the cart's "no real orders or payments" note. No real payments or ordering without explicit authorisation.

## Working practice
- Preserve existing working functionality (catalogue, filters and search, product pages, cart, logo-base designer, enquiry form) unless told otherwise.
- Back up before large redesigns (`D:/project1/backups/`).
- Test every change in a real browser at mobile and desktop widths before calling it complete. Check the console for errors and that assets load. Report only tests that were actually run.
- Repository layout: `frontend/` holds all website (UI) work; `backend/` holds all server-side work (APIs, database, order/enquiry handling). Keep UI code out of `backend/` and server code out of `frontend/`.
- The website is a React app (Vite) in `frontend/`. Source is in `frontend/src/`, images and videos in `frontend/public/assets/`. Install once with `npm install` inside `frontend/`.
- Local preview (run inside `frontend/`): `npm run dev` (http://127.0.0.1:5173). Build with `npm run build` into `frontend/dist/`, which works from any folder. Add `?motion` to the URL to force full motion on a machine that has reduced motion turned on.
- Keep the class names and IDs used by `frontend/src/styles.css`; the CSS is shared unchanged with the pre-React page.
