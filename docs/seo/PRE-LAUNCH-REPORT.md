# Check before going live, 30 December 2026

Everything below was run on a local production copy with a test database. No real payment, order or email was made.

## Result

| Area | What was checked | Result |
|---|---|---|
| Server tests | Complete suite, 167 tests in 2 parts | All pass, none skipped |
| Forgot password | The failing test had used the real mailbox settings. Test sites now have email off and cannot reach an outside mail server | Fixed, 7 of 7 |
| Pincode popup | 9 widths, 5 pages: no close or skip, Escape and a click outside do nothing, wrong pincode refused, remembered, changed with the location icon | Pass |
| Prices by pincode | Checkout for all 3 zones; made-up prices and zones sent by a browser are ignored | Pass |
| Content without a pincode | Name, description, sizes, photo, title, description and category links in the page sent, for 10 products. Same page for Googlebot. Pincode service never asked | Pass |
| Customer login | Sign-up and login by emailed code, wrong code refused | Pass |
| Admin login | Wrong password refused, right one opens the dashboard | Pass |
| Cart and checkout | 9 widths, up to the address step; an order through the server | Pass |
| Cashfree | With a stand-in: asked for the server's price; forged message or wrong amount makes no order; repeated messages make one order | Pass. **Not tried with Cashfree itself** |
| Search | 30 sitemap pages: 200, own title and description, one heading, right canonical, valid JSON-LD, not blocked. 61 images reachable by Google Images. 33 links work | Pass |
| Phone layout | 10 pages at 320, 360, 375, 390, 414, 768, 1024, 1440, 1920 px: no sideways scrolling, no console errors | Pass |
| Google product list | Answers 404 (off) | Off |
| Database change | On a copy with data: adds two empty columns to products, changes no existing data; the present live version still works with it | Pass |
| Backup | Made, checked, restored, compared table by table; a damaged one is refused | Pass |

## Speed (Lighthouse, phone, simulated slow connection)

| Page | Before | After |
|---|---|---|
| Home | 91–94 · LCP 2.8–3.4 s | 96 · LCP 2.7–2.8 s |
| Category | 97 · LCP 2.7 s | 100 · LCP 1.1 s |
| Product | 98–99 · LCP 2.2–2.3 s | 99–100 · LCP 1.4–2.0 s |

"Before" is the same local copy before this work. On a computer after it: 99–100, LCP 0.3–0.9 s. **Home on a phone still misses the 2.5 s goal** by 0.2–0.3 s; the hero picture and animation were kept as approved. HTTP/2 at the host would help every page.

## Open

- Google shows its own view only after the update: Rich Results Test, live speed, Search Console.
- The popup covers the page on a first visit. Google may rank such pages lower on phones. Owner's decision.
- Materials, thickness and descriptions: [product-descriptions-for-approval.md](product-descriptions-for-approval.md). Nothing of it is in the shop.

## After going live (30 December 2026, 5:50 pm, version 0390537)

- The backup was opened and read in full before the database change. The update script ended with DONE.
- On papyron.co.in: 30 sitemap pages, 61 images and 33 links without a problem; the pincode popup at 9 widths; www and http move to the one address; the Google product list is off.
- Google's Rich Results Test, Round Cake Base: 26 valid items (1 product, 24 merchant listings, 1 breadcrumb), only optional notes.
- Lighthouse, phone: home 98–99, LCP 1.9–2.2 s (before 3.0–3.1 s). Category 100, 1.4 s (2.5 s). Product 99, 1.8 s (2.7–2.8 s). All inside the 2.5 s goal.
- Not done: Search Console and a real order.

## Search for the name PAPYRON (live since 30 December 2026, version b23687f)

- Home page title: PAPYRON | Bakery & Food Packaging Solutions. No ® until there is a trademark certificate.
- The home page's opening sentence and description begin with PAPYRON; the hero stands in the same place at 9 widths.
- WebSite and Organization data name PAPYRON, the full name with the tagline, and Shree Balaji Agro Industries as the legal name.
- /favicon.ico added. Address, sitemap, logo and access for search engines were already right.
- Instagram: goes into sameAs as soon as the link is saved in Admin → Settings → General. Not saved yet.
