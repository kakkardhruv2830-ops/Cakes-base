# What the owner has to do at Google

These need the company's own Google account. Never share the password. Do them after the new version is live.

## 1. Search Console (first, about 15 minutes)

1. Open search.google.com/search-console → Add property.
2. Choose **Domain**, enter `papyron.co.in`, and add the TXT record it shows in cPanel → Zone Editor. *Or* choose **URL prefix**, `https://papyron.co.in/`, → HTML tag, and paste the tag in Admin → Settings → Search & Google.
3. Sitemaps → enter `sitemap.xml` → Submit.
4. URL Inspection → test the home page, the four categories and two products → **Request indexing**. Open "View tested page" → Screenshot: the pincode question will lie over the page. That is expected; look at the HTML tab, which must hold the product text.
5. After about a week look at **Pages** (what is indexed and why not) and **Performance** (searches and clicks).

Google's Indexing API is only for job adverts and live videos, so it is not used here. Nobody can promise when a page appears or its position.

Then: bing.com/webmasters → Import from Google Search Console. And search.google.com/test/rich-results with a product address.

## 2. Google Business Profile

For the real factory in Rai, Sonipat, if customers may visit or are served from there. business.google.com → the registered business name exactly as on the GST certificate, no extra keywords, one location only, the phone number on the website, real photos of factory and products. Google verifies by video, phone or post. Ask real customers for reviews; never buy or write them.

## 3. Merchant Center (free product listings)

**Not yet.** Prices depend on the pincode, and Google wants the price in the list to be the price on the page and at checkout. First check with Google that its regional pricing works for the three delivery zones, and how to send prices that already include delivery. Then:

1. merchants.google.com → business details, verify and claim papyron.co.in.
2. Shipping: India. Returns: as in the Refund & Cancellation Policy (damaged, wrong or missing items within 7 days; no change-of-mind returns).
3. Admin → Settings → Search & Google → switch on "Product list for Google Merchant Center".
4. Data sources → Add products → from a file → `https://papyron.co.in/feeds/google.xml`, fetched daily.
5. Read "Needs attention" after a few days.

The list makes itself: one entry per size and colour at the price of its smallest pack, GST included. Entries without a price, a photo of that colour, a delivery rate or a description are left out, with the reason shown in the admin. Product codes are sent as the maker's part number. No barcode (GTIN) is invented.

**Google Ads is not switched on and is not needed for free listings.**

## 4. Facts we need from the owner

- Material and a real description for the products listed under "To improve".
- Thickness of the cake bases, if it should be shown.
- Certificates (for example food contact), only with the document.
- Social media links (Admin → Settings → General).

## 5. Google Analytics and Bing

See parts 4 and 5 of `NEXT-PHASE-2027-01.md`. Switch "Enhanced measurement" off when making the web stream.
