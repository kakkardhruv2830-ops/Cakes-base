# Search audit, 30 December 2026

Checked: the code and the live shop, papyron.co.in. The fixes are on the branch `seo-growth`. **"Fixed" means fixed on that branch. The live shop changes only after it is merged and updated.**

## Why the shop can't be found yet

It went live on its own domain on 29 December 2026, one day before this audit. A search for `site:papyron.co.in` showed none of its pages. That is only a hint; Search Console gives the real answer. Nothing found on the site blocks Google. New domains need to be discovered, and other websites linking to them helps.

## Findings

| # | Problem | Where | Evidence | Severity | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Pincode question covers the whole page on a first visit, also for Google | all shop pages | `PinGate.jsx`: full-screen, cannot be closed | High | Owner decided on 30 Dec 2026: it stays. All product content is in the page sent, without a pincode | Decided |
| 2 | Price before a pincode is lower than the price after it | products | 8" round, 50 pcs: ₹350 before, ₹612.50 for Rest of India | High for Google Shopping | The page sent and the product data carry the price list price, without a region. Prices for an area show after the pincode | Decided |
| 3 | Not known to be in Search Console | whole site | cannot be seen from outside | High | [OWNER-SETUP.md](OWNER-SETUP.md), part 1 | **Owner** |
| 4 | Shop answers on two addresses | www.papyron.co.in | answered 200, not a redirect | Medium | www moves permanently to papyron.co.in | Fixed |
| 5 | Usual policy addresses missing | /shipping-policy, /return-policy, /privacy-policy, /terms-and-conditions | 404 | Medium | Move permanently to /legal/… | Fixed |
| 6 | Policy text only visible after scripts run | /legal/* | one line in the page sent | Medium | Full text sent; one copy for server and shop | Fixed |
| 7 | No product photos in the page sent | products, categories | no `<img>` | Medium | Real photos with descriptions and sizes | Fixed |
| 8 | Category pages had almost no text | /categories/* | a heading and a list | High | Heading, introduction, size/colour/pack table, questions, guides, made from the product data | Fixed |
| 9 | Unit price in the product data could be misread | products | ₹7 beside ₹350 | High | Price says it is for the pack, compared per piece | Fixed |
| 10 | Sizes and colours unknown to Google | products | only one product and one price | Medium | Every size and colour with its own price, stock, photo and address | Fixed |
| 11 | Company address as one line of text | home, about, contact | structured data | Low | Proper postal address, return policy added | Fixed |
| 12 | No helpful articles | – | – | Medium | 7 guides at /guides (removed 1 January 2027, owner) | Removed |
| 13 | Home heading didn't say what is sold | / | "Crafted for cakes, …" | Medium | A small line above it, inside the same heading; design kept | Fixed |
| 14 | Category page first drew all products, then the category | /categories/* | layout shift 0.09 | Medium | Right category at once | Fixed |
| 15 | Page jumped while a product opened | products | layout shift 0.159 | Medium | Space kept free; files asked for earlier | Fixed |
| 16 | Uploaded photos had random file names | new uploads | `a1b2….webp` | Low | `round-cake-base-gold-1a2b3c4d.webp`. Existing names stay | Fixed |
| 17 | No own text for WhatsApp/Facebook previews | products | – | Low | Two optional fields | Fixed |
| 18 | No place for verification codes | – | – | Medium | Admin → Settings → Search & Google | Fixed |
| 19 | Thin descriptions, missing material | 9 of 10 products (test database) | admin list "To improve" | Medium | Needs facts from the owner | **Owner** |
| 20 | Two owner graphics show an outdated range | `hw-square-gold-guide`, `hw-thumb-black-guide` | say "5 in – 16 in"; the shop sells 6"–16" | Low | Both graphics now say 6 in – 16 in | Fixed |

Already good: https and its redirect, robots.txt, sitemap, page addresses, titles, unknown pages answer 404, cart/login/admin kept out of search, old product addresses redirect.

## Decisions for the owner

1. **Pincode question: decided on 30 Dec 2026.** It stays, without a close or skip button and without a default region. Google reads the same page as everyone; there is nothing special for Googlebot. Known risk: Google may rank a page lower on phones when a question covers it.
2. **Google product list (feed).** Built and switched off. As it stands it gives Google the price *without* delivery plus the delivery cost, and Google may show that cost, which goes against the rule never to show a freight amount. The price a visitor pays depends on the pincode, so it stays off until Google's regional pricing for the three zones is checked.

## Speed (Lighthouse, phone, simulated slow connection)

| Page | Before (live) | After (local production build) |
|---|---|---|
| Home | 93–94 · LCP 3.0–3.1 s · CLS 0 | 91–94 · LCP 2.8–3.4 s · CLS 0.002 |
| Product | 89–96 · LCP 2.7–2.8 s · CLS 0–0.159 | 98–99 · LCP 2.2–2.3 s · CLS 0 |
| Category | 95 · LCP 2.5 s · CLS 0.09 | 97 · LCP 2.7 s · CLS 0 |
| Guide | – | 99 · LCP 2.2 s · CLS 0 |

SEO score 100 before and after. Accessibility on home and category rose from 96–97 to 100. The two columns come from different servers, so small differences mean little: measure again after going live. Home and category miss the 2.5 s goal. Home is held back by the hero picture and the scroll animation (5.6 MB), which were kept as approved. INP needs real visitors; the laboratory stand-in (TBT) was 0–70 ms.

## Tests that were run

- `test/growth.test.js` (8 tests): a new product from draft to published, price change, own texts, sold out, new address, taken off; every internal link; redirects; policies and guides; product list; settings and who may use them. Local test database only.
- `test/pages.test.js`, `test/seo.test.js` (18) and `test/alone/photos.test.js` (7): pass.
- Later results: [PRE-LAUNCH-REPORT.md](PRE-LAUNCH-REPORT.md).
- In Chrome: 10 pages at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 px, and 3 admin pages at 4 widths: no sideways scrolling, no console errors.
- Structured data was checked for its fields by the tests. **Google's own Rich Results Test was not run**, because it needs the new version online.
