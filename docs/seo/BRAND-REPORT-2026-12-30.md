# PAPYRON in search: report, 30 December 2026 (night)

The changes under B are in the project folder, tested, **not committed and not live**.

## Most urgent: the live shop is unreachable at times

| Time (30 Dec) | papyron.co.in |
|---|---|
| about 10:41 to 10:55 pm | No answer from this computer. Google PageSpeed: "Unable to resolve", while example.com worked there |
| 10:57 to 10:58 pm | Works, all pages fast (0.06 to 0.16 s) |
| 10:59 to 11:04 pm | No answer again, here and for PageSpeed |

DNS is right at both name servers and three public resolvers. The server answers ping, but ports 22, 80, 443, 2082, 2083 and 2087 are silent.
So it is the server or its firewall, not the shop's program. The cause is not known; only the host can see it.
A shop that is often unreachable is crawled less and can lose its place in Google.

## A. Already done before (checked again on the live shop, 10:58 pm)

- 30 of 30 sitemap pages: 200, right canonical, one h1, no noindex. Unknown pages: 404. robots.txt allows everything.
- http and www move permanently (301) to https://papyron.co.in, /shipping-policy to /legal/shipping.
- efb3d75 is part of the live version. WebSite and Organization data name PAPYRON; Instagram is in sameAs.
- New products: address, title, description, image names and alt texts, product data, breadcrumbs, sitemap, sharing texts and redirects are automatic (test/growth.test.js).
- Pincode popup: mandatory; the full page content is in the HTML under it, the same for Google as for everyone.
- Admin: home texts, Google and Bing codes, missing texts, photos without their own description, same titles, sitemap state.

## B. New

1. **Home page animation waits for the visitor.** The first 15 pictures come with the page, the rest at the first move, touch, key (also typing the pincode) or scroll. It looks the same.
2. **IndexNow**: the shop tells Bing and others which public pages are new, changed or gone. Only the real shop does it, changes within 10 minutes go together, a refusal is tried again after an hour. Switch and state: Admin → Settings → Search & Google. Google does not use IndexNow.
3. Home title: "PAPYRON | Bakery & Food Packaging Solutions India".

## C. Files

`backend/src/`: indexNow.js (new), settings.js, seo.js, jobs.js, server.js, health.js, routes/admin.js.
`frontend/src/`: home/cinematic/FrameSequence.js, home/cinematic/cineTrack.js, admin/pages/Settings.jsx.
`backend/test/`: indexnow.test.js and hero-frames.test.js (new), helpers/site.js.

## D. Before and after

Home page in Chrome, local production copy, 7 seconds after opening. "Before" is what the old version fetches by itself (everything).

| | Before | After, nobody touches the page |
|---|---|---|
| Phone | 6.0 MB, about 300 requests, 254 animation pictures | 1.1 MB, 51 requests, 15 pictures |
| Computer | 24.2 MB, about 550 requests, 501 pictures | 1.5 MB, 51 requests, 15 pictures |

A visitor who scrolls still downloads the whole animation. PageSpeed (LCP, CLS) could not be measured: the shop went away during the test. The last figures, from earlier the same day: phone 98–99, LCP 1.9–2.2 s. INP needs real visitors.

Tests: 183 server tests pass. Two failed in the first run: a parameter name (fixed), and logs.test.js, which needs a second run on a new database. Pincode, animation, sideways scrolling and console were checked at phone and computer width; the admin switch at 375 and 1440 px. No real order, payment or email.

## E. Google Search Console, about 11 pm

| Page | State |
|---|---|
| / | **Indexed** (crawled 30 Dec, 6:31 pm, with the PAPYRON title) |
| /categories/cake-bases, pastry-bases, drum-boards, paper-containers | **Indexed** |
| /products/round-cake-base, /products/cake-drum-board | **Indexed** |
| /products/white-paper-container, /guides | Discovered, not indexed yet, never crawled |

No new request was sent: the home page no longer needs one, and the other two need a shop that answers. Indexed does not mean first place for "Papyron"; the position was not checked.

## F. What limits it

- The hosting, see the top.
- The popup covers the first visit. Google may rank such pages lower on phones. Owner's decision.
- Product data carries the price list price, without a delivery area. Merchant Center stays off: whether Google's rules allow pincode prices was not settled.
- HTTP/1.1 only; HTTP/2 would have to come from the host.

## G. Needed from the client

- Materials, measurements, thickness and approval of the texts: product-descriptions-for-approval.md.
- Is there a certificate behind "food-grade"?
- Google Business Profile: may customers visit the Rai factory? Opening hours, photos of factory and sign, and somebody to do Google's verification.
- Links to existing IndiaMART, TradeIndia, Justdial and WhatsApp Business profiles.

## H. To do by hand

1. Write to the host (text below).
2. When the shop is stable: Search Console → inspect /products/white-paper-container and /guides → Request indexing, once each.
3. bing.com/webmasters → sign in → Import from Google Search Console. The sitemap comes with it. Not checked whether an account exists.
4. business.google.com: first search for "Shree Balaji Agro Industries" and "PAPYRON", so that no second profile is made.
5. In every profile: the same company name, address (as on the website's contact page), +91 98118 64847, https://papyron.co.in/.

> papyron.co.in (103.205.64.128) was unreachable on 30 December 2026 from about 10:41 to 10:55 pm and again from 10:59 pm IST, from our office and from Google's servers. Ping works, but ports 80, 443, 22 and 2083 time out. Please check the server and its firewall logs for this time, tell us the cause, and make sure that Googlebot and Bingbot are never blocked. Please also switch on HTTP/2.

## I. 30 days

| When | What |
|---|---|
| Days 1–3 | Hosting stable. Update the shop. Two indexing requests. Bing import |
| Day 7 | Search Console → Pages: how many of 30 are indexed, and why not the others |
| Day 14 | Performance: searches with "papyron", position and clicks. Search & Google in the admin: is IndexNow accepted? |
| Day 30 | Same again, plus Core Web Vitals. Descriptions and materials filled in |

## J. 90 days

- **Month 1, the name:** website link in Instagram, WhatsApp Business, IndiaMART and other real profiles; Business Profile if allowed; address on invoices and boxes.
- **Month 2, trust:** ask suppliers, bakery schools and regular customers for a mention with a link. Two guides from questions customers really ask.
- **Month 3, wider searches:** improve pages in positions 5–20 first: wholesale cake bases, logo cake bases, drum boards, kraft containers. "Cake bases" alone is a long-term goal.

Never: bought links, invented reviews or profiles. Nobody can promise a first place.
