# Shree Balaji storefront: assets needed (v3, 10 Dec 2026)

The v2 redesign uses only the product photos from `catalogue/img/p/`, the same set as the 2026–27 catalogue. They were converted to WebP in `assets/` with no change to colour, crop, shape or proportion. The effects listed below were **left out** because the real assets don't exist. None of them were faked.

General photo spec for every new product shot:
- Transparent PNG (or the original RAW/TIFF and we cut it out), long edge ≥ 2000 px, sRGB.
- Soft key light from the top left, matching the existing catalogue shots.
- Shoot every product in a series at the same distance, focal length (about 85–100 mm equivalent) and camera height, so their real proportions can be compared.

## 1. Hero and food interaction (left out)
The code for an optional food stage is **prepared but switched off** (`FOOD.enabled=false` in `index.html`). It draws nothing until these real photos exist. Put them in `assets/food/` with these names, set `enabled:true` and list the fruit pieces in `FOOD.pieces`:
- `kraft-open-back.webp`: open container, back layer
- `kraft-open-front.webp`: front wall and rim only
- one file per fruit cut-out

The fruit then falls *between* the two layers, so it lands inside the real container. No CSS liquid or drawn food is used anywhere.
- **Open kraft container, empty, lid off.** 1250 ml, 30–35° elevation, same angle as `kraft-bowl-clear`. Also supply a second file with only the **front wall and rim**, so food can sit *inside* the container convincingly.
- **Fruit cut-outs.** Strawberry (whole and halved), blueberry, kiwi (slice), orange (segment). Transparent PNG, 2–3 angles each, same light and elevation. Supply only with usage rights.
- **Soup or liquid (optional).** First confirm the white paper container is rated for hot liquids. Then supply the open white container with no lid, at the same angle as `white-bowl-lid`, plus a liquid-only layer: WebM VP9 with alpha, or a PNG sequence, 1080p, 4–6 s. `catalogue/img/Tomato_soup_filling_container_47cf4abd.mp4` is still unverified and unused.

## 2. Sizes shown as separate photos
- **Kraft container: 750 ml and 1250 ml, photographed separately** (same set-up, side by side and individually). Today one photo stands for both sizes. The site therefore lists the two sizes as text and never shows one photo as two sizes.
- **White container: 250 / 350 / 500 / 750 ml,** one photo per size, same set-up.
- **Drum boards: 20–40 cm,** at least one photo of several sizes stacked or side by side, for scale.

## 3. Cake boards
- **Rose gold, gold and white drum boards at an angle,** matching `drum-silver-angle` (transparent, ≥ 1600 px wide). Rose gold matters most, because it is now the colour shown first.
  - Today the cake stands on the straight-down top-view photo for these colours, and only silver has a real angled photo. The top-view photos are not tilted, warped or recoloured to fake an angle.
  - Drum boards are sold in **mixed colours** (owner, 10 Dec 2026). Buyers pick only size and quantity, so the colour buttons on the home page are just a preview.
- **Foil edge macro shots** for gold, silver and rose gold, ≥ 2000 px.
- Note: `drum-gold` shows a faint embossed or printed mark in the centre. Confirm that it is how the product ships.

## 4. Missing colour photos
These product pages currently show the gold photo, with a "photo coming soon" note:
- Natural square cake base (top-down, same as `mdf-square-gold`).
- White and black square pastry base (same as `pastry-square`).

## 5. Company and facility
- **Factory, team or production photos** taken at the Rai, Sonipat facility, for the About page. No stock factory photos are used, and none will be presented as your facility.
  - Wide landscape shots, ≥ 2400 px.
  - Ideally a machine moulding or cutting boards, and stacked finished goods.
- Any **certifications** (e.g. FSSAI licence number, ISO) you want shown, with the document. None are claimed on the site today.
- A **vector logo** (SVG). The site uses the raster icon plus the name set in text.

## 6. Data to confirm
- Full size lists for the square cake base, the cake base with handle, and all pastry bases. Only the end sizes are shown now.
- Real pack quantities and prices. Only the round 10" base is known (₹600 per pack of 25). Every price is marked **SAMPLE**.
- Minimum order quantities and lead times for logo printing.

## 7. Licences and provenance
- Confirm that the `img/p/` files are your own photos or licensed. `catalogue/img/g/list.txt` shows that some early catalogue images came from supplier websites.
- The cake photo (`assets/cake-gold.webp`, cut out from `web/px5691261.jpg`) is a separately sourced **supporting** image and is captioned as one. Confirm its licence, or supply your own cake photo.

## Not carried over
- The interactive 3D product viewer from the old prototype. Its source couldn't be read, and a fake 3D view was ruled out.

## Assets in `assets/` not used
`kraft-bowl.webp` and `kraft-tall-clear.webp` (not in the catalogue). They were kept, not deleted. `kraft-group-hi.webp` is now used in the home About section. Confirm it is your own photo (see §7).

## Scroll videos (v4.1)
- `assets/video/clip1–3.mp4` were supplied by the owner. They show soup and a kraft container in motion and look AI-generated (a small mark sits in the bottom-right corner, hidden by the page's mask). Please confirm they may be used, since the rules allow only genuine product photos, with food only as a supporting element.
- An all-keyframe version (`soup-scroll.mp4`, made with ffmpeg) would make scrubbing smoother, especially on iPhones.

## Catalogue PDF for the website (13 Dec 2026)
- The shop section's mockup has a "Download catalogue" button. There's no catalogue PDF inside `storefront/`, so the button currently reads "View all products".
- If the owner wants the 2026–27 catalogue offered for download, approve a web-optimised copy to put in `storefront/assets/` and the button can be switched back.


## 8. Amazon-style galleries (owner, 15 Dec 2026)
Every product page now shows 2–9 photos, all from `catalogue/img/p/`. Still needed to match Amazon-style listings:
- **Cakes on your own bases**: round, square and handle cake bases and drum boards with a finished cake on them, plus pastry bases with a slice, tart or mousse. Real photos taken at your shop or a customer bakery, ≥ 2000 px. Web or marketplace photos are not used, because they show other companies' boards.
- **Printed-logo samples**: a base with a real customer logo printed on it (with the customer's permission).
- **Size line-ups**: several sizes side by side with a ruler or a hand for scale.
- **Higher-resolution originals** of the existing shots (most are 300–1400 px, so the zoom looks soft).
- **Loose photos (resolved 15 Dec 2026):** the owner confirmed these are their own photos; 11 of them are now in the galleries. `5.png` (size diagram 7"–10") is left out because its sizes don't match the listed range. Was: `catalogue/img/` also holds `1.png` (pastry bases with a cake), `3.webp`, `9.webp`, `11.webp`, `12.webp` (products on a wooden table), `8.webp` (gold base printed "Prime Bakery"), `10.webp` and `2/4/5/6/7.png`. Their source is unknown, so they are **not** used. If they are your own photos, say so and they can go in the galleries.
- **Printed-logo photos**: `round-black-logo` and `square-gold-logo` show real customer logos ("Prime Bakery"). Check those customers are happy for them to appear on the site.


## 8. Hero + Section 1 container showcase (updated Dec 17 2026)

The hero and Section 1 layout is final; the product imagery in it is **temporary**. The owner will supply custom photorealistic artwork and the scroll-animation sequences. Until then the site shows static genuine catalogue photos with no added effects (no drawn swirl, no floating animation).

**Hero artwork — one finished image per variant** (soup in the white container, salad in the kraft container, floating transparent lids, ingredients, steam, gold swirl, shadows — all baked into the image):

| Variant | Size / ratio | Used at | Notes |
| --- | --- | --- | --- |
| Desktop | 16:10 landscape, e.g. 2400 × 1500, WebP | ≥ 1024 px | Fills ≈ 62 % of the hero width, right side; keep the left edge clear/white for the text |
| Mobile | ≈ 1:1.05 portrait, e.g. 1200 × 1260, WebP | < 1024 px | Dedicated portrait composition per the storyboard: white/soup lower-left, kraft/salad upper-right, both lids fully in frame |

Seamless white background (or transparency). Put them in `public/assets/hero/` and fill in `HERO_ART` at the top of `src/home/HeroShowcase.jsx` (also swap the two hero preloads in `index.html`). A different aspect ratio is fine: the slot follows the `w`/`h` given. The first frame of each scroll sequence should match its hero artwork.

**Section 1:** the two product slots (`data-slot="white"` and `"kraft"`) show `ART.white` / `ART.kraft`. When the scroll sequences arrive, their last frame lands on these slots (see `public/assets/container-animation/README.md`, `landing`). Separate closed-lid stills can replace `ART.white` / `ART.kraft` for the static layout.

**Scroll animation:** `public/assets/container-animation/desktop/` and `/mobile/` — see the README there. No placeholder clips or frames were made.

To confirm: the white container is rated for hot food/liquids (the approved copy says "For Hot Servings" and "hot soups"); white container sizes stay 250/350/500/750 ml and kraft 750/1250 ml from the product data; prices are the existing SAMPLE "from" prices — there are no per-size prices yet.

### 8a. Update (Dec 2026)
The hero and Section 1 now use the owner's approved art: D01/M01 as hero stills, and the desktop Google Flow
clips as the scroll sequence on every device (phones get a lighter 720 px copy). The last frame of clip 3 is
the Section 1 image.
Still missing: **usable portrait (mobile) animation clips**. Until they exist, phones hand over once from
M01 to the landscape frames (shown full-width, nothing cropped). M02–M04 are not used.

## 9. Sign-in pages: optional product-composition photo (Dec 2026)
The sign-in pages (`#/login`, `#/signup`, `#/login/ADMIN`) currently build their product scene from separate genuine cut-outs on CSS "stone" platforms. If the owner wants it closer to the approved mockups, please supply **one real photograph** of PAPYRON products arranged together:
- round and square cake bases in gold and black, a pastry base with handle, a drum board, kraft and white paper containers with clear lids, all fully in frame;
- warm cream/ivory backdrop, soft daylight;
- landscape about 1600 × 1100 for desktop, plus (ideally) a tighter version about 1000 × 700 for phones.
Not generated, not stock. Nothing has been invented in its place.
