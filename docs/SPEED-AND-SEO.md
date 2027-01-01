# Speed, photos and search engines

## What runs by itself

| Part | How it works | Where to look |
|---|---|---|
| Shop memory (cache) | Public answers (catalogue, site texts, sitemap) are kept for at most 60 seconds. Every saved change in the admin raises a version number in the database, so all server processes show it at once. Accounts, carts, checkout, payments, invoices and customer artwork are never kept. | `backend/src/cache.js` |
| Photo sizes | Every product photo gets WebP copies 320 to 1600 px wide, and AVIF where that is smaller. New photos first, then old ones, on start, every 15 minutes and from the cron job. The original is kept privately. If a copy is missing, the shop shows the photo itself. | `backend/src/photos.js` |
| Search texts | Title, description, photo descriptions, preview for WhatsApp/Facebook, product and breadcrumb data are made from the product's own details. Nothing is invented. Text the owner writes always wins. | `backend/src/seo.js`, `pages.js` |
| Addresses | `/products/…`, `/categories/…`. Old `#/…` links and earlier product addresses lead to the present page. | `pages.js`, `frontend/src/nav.js` |
| Sitemap, robots | `/sitemap.xml` lists only pages that exist and are published. `/robots.txt` points to it. | `pages.js` |

Category and product texts: `backend/src/content.js`. Policies: `backend/src/legalText.js`. Sizes and colours for search: `variants.js`. Google product list: `feed.js`. Audit, set-up steps and plan: [seo/](seo/).

Settings: `PUBLIC_CACHE_SECONDS` (60; 0 = no memory), `PHOTO_JOBS` (0 = photos only from the cron job), `SLOW_QUERY_MS` (500; 0 = off), `SLOW_REQUEST_MS` (3000), `MEMORY_WARN_MB` (400), `REQUESTS_PER_MINUTE` (1200), `ARTWORK_WAITING` (8), `NO_INDEX=1` (keeps a test copy out of Google), `PUBLIC_URL` (used in the sitemap, search data and emails: it must be the real https address).

## For the owner

- **Add/Edit Product → SEO Settings**: shows how the product looks on Google, and what is missing. Leave the fields empty to keep them automatic. Changing the web address is safe: the old one leads to the new one. Products with logo printing keep their address, because the designer uses it.
- **Settings → Website Health**: published products, missing details, photos, sitemap, shop memory, last backup. Buttons: make the sitemap again, clear the shop's memory, process photos again.

Not made on purpose: separate pages per size (they would be near copies of each other), and star ratings (there are no reviews).

## After the shop is live on its own domain

Someone with the client's Google and Microsoft accounts does this. Do not do it for a test address.

1. **Google Search Console** (free): search.google.com/search-console → Add property → *Domain* → add the TXT record it shows in cPanel → Zone Editor. Then Sitemaps → enter `sitemap.xml`. Under URL Inspection, test the home page and two products and press Request indexing.
2. **Bing Webmaster Tools** (free): bing.com/webmasters → Import from Google Search Console.
3. **Check the product data**: search.google.com/test/rich-results with a product address.
4. **Google Analytics (GA4): only if the owner approves.** It is not built in. It collects visitor data, so it needs a cookie notice, a change to the privacy policy, and a change to the site's security rules (`helmet` in `server.js`).
5. **Google Merchant Center: a decision for the owner.** The product list is built and switched off. See [seo/AUDIT.md](seo/AUDIT.md) and [seo/OWNER-SETUP.md](seo/OWNER-SETUP.md).

Google decides itself when and where pages appear. Usually it takes days to weeks.
