# v2 redesign: changes and test results (10 Dec 2026)

## Files
| File | Change |
|---|---|
| `index.html` | Rebuilt from scratch, mobile-first. Product data, prices (SAMPLE), cart storage key `sb-cart`, routes and all features carried over. |
| `CLAUDE.md` | New: the permanent project rules. |
| `../CLAUDE.md` | New: a pointer telling future work to read `storefront/CLAUDE.md`. |
| `ASSETS-NEEDED.md` | Rewritten for v2: exact missing assets and specs. |
| `REDESIGN-NOTES.md` | This file. |
| `assets/` | Unchanged. |
| `../backups/storefront-v1-cinematic-2026-12-10/` | Full copy of v1. |

## What was removed from v1
- The circular-mask fruit "filling" reveal.
- The hero that used one kraft photo as two sizes.
- Three long pinned sections (+190%, +120%, +230%).
- Infinite float loops.
- The oversized serif (Fraunces).

## How motion works now
- **Desktop (≥ 1024 px):** a single short CSS-sticky hero (175vh), scrubbed with ScrollTrigger, with no scroll hijacking.
  - The copy fades out, the kraft container becomes the focal product and a focus card appears; the other products step back.
  - The rest of the page uses unpinned scrubs: parallax, the white container line-up, a cake set down onto the silver drum board, the statement word reveal and one-time card entrances.
- **Tablet and mobile:** a dedicated, lighter, unpinned timeline.
- **Reduced motion, or GSAP fails to load:** a complete static layout.
- The intro runs once, outside `matchMedia`, with explicit end values. A safety timer completes it if frames are throttled.

## Tests actually run (built-in browser, local server)
| Check | Result |
|---|---|
| Horizontal overflow on 6 routes at 320, 360, 390, 414, 768, 1024 and 1920 px | Pass. `scrollWidth` ≤ viewport everywhere; 768/1024/1920 are viewport minus scrollbar. |
| 375 px (mobile preset) and 1440 px | Pages and screenshots checked: hero and all home sections at 375, desktop home at 1440. |
| Mobile hero first screen (375×812, 320×640) | Headline, product composition and CTAs are visible. |
| Desktop hero scrub forward and reverse (1440) | Pass. The focus card appears; scrolling back restores the copy and hides the card. |
| Reduced motion (preview browser has it on) | Pass. Everything is visible and static, the hero is not sticky. |
| Mobile menu | Opens, focuses the close button, sets `aria-expanded`; Escape closes it. |
| Products page | Category routes, tabs, search ("30 cm" → 2 results, no-match message) and card navigation. |
| Product detail | Colour and size selection, estimate, sticky mobile buy bar, add to cart, toast, badge. |
| Cart sheet | Opens as a bottom sheet; "Request a quote" fills the enquiry message and closes the sheet. |
| Enquiry form | Empty submit is blocked (focuses Name). Valid submit shows the prototype notice and a mailto link; nothing is sent. |
| Logo designer | SVG upload, add text, edit text, drag, two-finger pinch/twist (synthetic pointer events), +/− buttons, colour switch (text turns light on black), add to cart as "with logo". |
| Images | No broken images on any route. |
| Console | No errors after the fixes. The only errors logged came from my synthetic pointer test before the `setPointerCapture` guard. |

## Not tested
- **Real devices:** no physical Android or iOS phone, and no real touch hardware. Pinch was verified only with synthetic pointer events.
- **Performance:** no Lighthouse/CPU-throttled performance run.
- **Real file-picker and drag-and-drop:** the upload was simulated with a generated file.
- **Screen reader:** no pass with a real screen reader.


## v3: editorial redesign (10 Dec 2026)
Backup of v2: `D:/project1/backups/storefront-v2-2026-12-10/`.

**Fixed**
- **Blank images:** the swipe rail's images and below-the-fold images loaded late. The rail was replaced, the home photos now load eagerly, and the hero photos are preloaded. In the real browser every home image loaded, with none broken.
- **Overlaps:** white-container captions sat on their photos. Each photo now sits in a fixed box with its caption below.
- **Empty space:** smaller section padding on mobile, and the drum section is now one frame instead of two half-empty blocks.
- **SAMPLE label:** product cards now mark their prices as SAMPLE.

**New**
- **Hero:** an editorial headline, with boards behind the words and containers in front. Each product photo is a separate layer that moves on its own curved path when you scroll.
  - Desktop: a short CSS-sticky hero; the products separate into a labelled line-up.
  - Phones: a separate, unpinned timeline.
  - The silver drum was removed from the hero (owner request).
- **New sections:**
  - A word band that slides as you scroll.
  - An editorial layout for the five product families, with wipe-in entrances and hover/tap effects.
  - New product cards (spec rows, one link per card).
  - About section: a numbered list of facts plus a product photo.
  - Bulk-enquiry panel with three steps.
  - Footer with a closing call to action, a wordmark that rises letter by letter, and a back-to-top button.
- **Drum boards:**
  - One frame, with rose gold shown first and the cake standing on the board for every colour.
  - Sold in mixed colours: the product page asks only for size and quantity, and the cart shows "Mixed colours".
- **Food layers:** prepared but switched off until real photos exist (see ASSETS-NEEDED.md §1).

**Tested in the real browser (Claude desktop preview, Chromium)**
- **No sideways scrolling** on 6 routes at 320, 360, 375, 390, 414, 768, 1024 and 1920 px.
- **Screenshots inspected:**
  - At 390 px: every home section.
  - At 1440 px: the hero (start, line-up, and scrolling back up) and the drum frame.
- **Functions:**
  - Drum colour switch: the cake stays on every colour.
  - Drum product page: no colour picker; adding to the cart gives "35 cm · Mixed colours".
  - Card links and every hash link on the home page and footer.
- **Reduced motion:** the page is complete and static (nothing left hidden).
- **Console:** no errors from v3 page loads.
- **Caveat:** the preview pane draws only about 3 frames a second, so animations were checked by waiting for them to settle and by reading the final state, not by watching them at full speed.

**Not tested:** a real phone or real touch, speed profiling, or a screen reader.

## v4: "Design 6" redesign (13 Dec 2026)
Source: `Design 6 · Tabs, reveal cards, compare, cart drawer` mockup (zip from the owner). Backup of v3: `../backups/storefront-v3-2026-12-13/`.

### What changed
- **Look:** the mockup's palette (forest green `#184735`, mist `#EAF1F5`), Plus Jakarta Sans with DM Serif Display italic accents, pill buttons, large radii. This replaces the navy/teal + Inter look that `CLAUDE.md` lists as the brand; the owner asked for this design.
- **Home, in the mockup's order:** hero (stacked kraft containers in a circle, info chips), "Natural kraft. Clear lid." with 750/1250 ml capacity tabs, "One supplier, five families" vertical tabs (horizontal chips on phones), "Point, pick, done." product grid with hover/focus reveal panels, kraft vs white compare toggle, green "Your logo, on every base" tilt cards, mist footer with a bulk-enquiry form.
- **Cart:** right-hand drawer (full width on phones; swipe right or Esc to close). Toast is a card with a tick.
- **New:** a saved-products list (heart on each card, count in the header, "♥ Saved" filter; stored in `localStorage` key `sb-wish`).
- **Kept working:** products page (filters + search), product pages, logo-base designer, cart (`sb-cart`), contact form, About page, prototype bar, SAMPLE prices.
- **Removed:** GSAP and the scroll-driven hero flight, word band, drum board + cake scene, five-family bento, about/ledger and steps blocks, footer wordmark. Motion is now CSS only: hero entrance, one-time fade-up on scroll, hover effects. Reduced motion shows a still page.

### Mockup content not used, because it is not in the catalogue data
- "Up to 100°C", "Leak-proof rolled rim", "Clear stepped PET", "Unbleached kraft paper": replaced with "Kraft paper" and "Clear lid".
- "BESTSELLER" badge and "Bestsellers" heading: replaced with "750 · 1250 ML" and "All products".
- Mockup sizes that differ from the site data (cake bases 5″–16″, rectangle pastry 120 × 80 mm, square cake base ₹290, triangle "[SIZE RANGE]"): the site data was kept (5″–18″, 120 × 60 mm, ₹320, 110 × 75 – 130 × 85 mm).
- Mockup email `balajiagroind@` and "HSIIDC": the catalogue's `balajiagroinds@gmail.com` and "HSIDC" were kept.
- "Order samples" softened to "Ask about samples"; "soups" taken out of the hero copy.
- The separate white bowls in the mockup (deep, wide) are not separate products in the data, so the grid has the 10 catalogue products.

### Touch and keyboard
- Phones and tablets (no hover): every card always shows the name, price and a round "+" add button; tilt cards toggle the logo on tap.
- Desktop: the reveal panel slides up on hover **or** keyboard focus; tilt cards show the logo on hover or Enter/Space.
- Tabs (capacity, families) use `role="tab"` with arrow, Home and End keys.

### Tests actually run (built-in browser, local server, 13 Dec 2026)
| Check | Result |
|---|---|
| No horizontal overflow on home, products, product, designer, about and contact at 320, 360, 390, 414, 768, 1024 and 1920 px | Pass (scrollWidth ≤ innerWidth) |
| Screenshots of every home section at 390 px and 1440 px; hero at 320 and 1024 px | Looked as expected after two fixes (range image above text on phones; capacity card wording) |
| Quick add, heart/saved filter, header heart opens "Saved", family tabs, compare toggle and add, capacity tabs and add, tilt tap, cart drawer (list, qty, estimate), Esc closes | Pass |
| Product page (drum board, mixed colours), products page filtered to Pastry Bases, designer "Add text" | Pass |
| Section links `#/s/logo` scroll to the section below the sticky header | Pass |
| Desktop hover reveal on a card | Pass |
| Reduced motion (this PC has it on): no hidden content, no hero animation | Pass |
| Console errors | None |

### Not tested
- Real phones (only browser emulation), Safari/iOS, a slow network, screen readers.
- 1440 px was screenshotted but the overflow sweep ran at 1920 instead.
- `../deploy/storefront/` and the Netlify zip still hold v3; rebuild them before uploading.

## v4.1: scroll-driven video, hero → "Natural kraft" (13 Dec 2026)
Backup of v4 before this change: `../backups/storefront-v3-2026-12-13/index-v4-before-video.html`.

- **Videos:** `assets/video/clip1.mp4`, `clip2.mp4`, `clip3.mp4` (owner-supplied, 1920×1080, 4.0 s each). ffmpeg is not installed on this PC, so they are **not** merged into `soup-scroll.mp4`; a synchronised 3-video controller is used instead. The clips are not all-keyframe, so scrubbing relies on the browser's seeking. If ffmpeg is installed later, re-encoding with `-g 1 -pix_fmt yuv420p -an` would make seeking smoother.
- **Track:** the hero and the kraft section sit in one sticky scene. Its height is 300vh at ≥768 px and 220vh on phones (`overflow-x: clip`). Scroll progress 0–35 % scrubs clip 1, 35–70 % clip 2 and 70–100 % clip 3. Scrolling up plays it in reverse. Progress is eased per frame; big jumps (menu links) snap.
- **Stage:** one 16:9 box is moved with `transform` only. It goes from the hero image slot (right column on desktop, under the headline on phones), to the centre of the screen, then into the kraft card's inner box (measured live, so it fits every viewport). `mix-blend-mode: multiply` makes the white video background disappear into the page and the mint card. A soft oval mask hides the grey edges at the start of clip 1 and a small mark in the bottom-right corner of the clips.
- **Copy:** the hero copy fades by about 35 %. The card fades in at 66–84 %, the kraft copy at 80–99 %, and the badge and "Made for delivery" card last, above the video. Phones hide the long paragraph and the four spec tiles inside the scene, and short phones (height ≤ 700 px) also hide the floating card.
- **Fallbacks:** with reduced motion, a window under 480 px tall, or a video error, the old static hero and kraft section are shown (photos, no video, and the videos are not downloaded). `#/s/kraft` scrolls to the end of the track.
- **iOS / Android:** videos have `muted playsinline webkit-playsinline preload="auto"`, no controls and no PiP, and they are unlocked with play()/pause() on the first touch, scroll, wheel or key.

### Tests actually run (built-in browser, emulated sizes)
| Check | Result |
|---|---|
| Phase screenshots at 1440 (0, 20, 36, 60, 80, 85, 90, 100 %), 390 (0, 25, 60, 85, 100 %), 320 × 568, 375, 768 × 1024, 1024 × 768 and 1920 (end) | Correct clip and position at each phase. The bowl docks inside the card; the text is readable |
| Scrolling back to the top shows clip 1 at 0 s with the hero copy visible | Pass |
| No horizontal overflow during the scene at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 | Pass |
| `#/s/kraft` from the products page lands at progress 1.0 with the copy visible; "Add to cart" in the docked card adds to the cart | Pass |
| Reduced motion (this PC): no scroll scene, static photos, videos not loaded | Pass |
| Lower sections: 2-column product grid, scrollable filter pills, 2 × 2 logo cards and 48–54 px form controls on phones | Pass (already in v4) |
| Console errors | None |

### Not tested
- Real iPhone Safari and Android Chrome (touch unlock and seek smoothness). The preview pane throttles animation frames, so smoothness was not judged here.
- Slow networks (each clip is 1.9–3.0 MB).

### v4.1 re-timing (owner feedback, 13 Dec 2026)
- Owner wanted the soup to pour **inside the hero**, with no move to the centre, and the filled container then moving to the left card of the next section.
- **New timing:**
  - 0–25 % clip 1, in the hero image slot: the stack turns into an empty bowl, zooming in slightly.
  - 25–65 % clip 2: the pour, in the same slot, while the headline and buttons stay visible.
  - 65–100 % clip 3: the container docks into the kraft card (movement at 66–90 %); the hero copy fades at 60–72 %.
- **Checked** at 1440 and 390: the opacity and clip readings match at progress 0.3, 0.5, 0.62, 0.7, 0.85 and 0.995. No horizontal overflow at 390.

### v4.1 smoothing + phone pass (13 Dec 2026)
- **Desktop:** the track is now 400vh (phones 280vh). The right-to-left move to the card runs from 55 % to 95 % with a sine glide. Clips: 0–20 % clip 1, 20–52 % pour, 52–100 % seal and dock. Smoothing is time-based (about 110 ms), so it feels the same at 60 or 120 Hz.
- **Desktop path measured at 1440:** the stage centre goes 999 → 976 → 910 → 815 → 737 → 690 → 626 → 568 → 547 px between progress 0.55 and 0.95 (steady leftward travel). The hero copy is gone by 0.64.
- **Phones:** an automated audit at 320 × 568, 360 × 740, 375 × 667, 390 × 844 and 414 × 896 checked that:
  - the headline doesn't overlap the video area;
  - the callout pills stay on-screen and don't overlap;
  - the CTA is above the fold;
  - there is no horizontal overflow mid-scene;
  - at the end, the kraft copy and buttons fit on screen and the badge and floating card sit inside the card;
  - buttons are at least 44 px.
  All passed. Landscape phones (844 × 390) use the static layout, and rotating back to portrait turns the scene on again. The phone pour framing is a little smaller (72 % of the slot). No console errors.

### Section 2: no frame and rising steam (13 Dec 2026)
- The mint square card frame behind the docked container is removed in the scroll scene. The bowl sits on white, and the badge and "Made for delivery" card stay in place.
- **Steam:** a canvas layer (`.steam`, about 34 soft grey wisps, blurred) rises from the lid. It starts when the scene is docked (progress > 0.95) and keeps drifting while the visitor stays on the section. It stops when the section scrolls away, when the tab is hidden, or with reduced motion (no scroll scene).
- **Checked:** at 1440 px the steam's centre (x 381) sits over the bowl's centre (x 393) and rises from the lid line (y ≈ 373) to about y 166. Visual check at 1440 and 390 px; no horizontal overflow at 390.

### No blank screen between hero and section 2 (13 Dec 2026)
- **What changed:** the hero copy no longer fades out before section 2 fades in, which used to leave a white screen with only the bowl. Between 60 % and 95 % the hero layer now slides up by one screen while the section 2 layer slides in from below, like normal scrolling.
- **Bowl:**
  - 50–62 %: the filled bowl shrinks in place.
  - 60–95 %: it is carried from the hero slot to the left card. Each end point moves with its own section, so the bowl rides along with the page.
  - Clips: 0–20 % clip 1, 20–50 % pour, 50–100 % seal.
- **Layering:** both layers sit above the video (z-index 3). Their empty areas stay see-through, so the text is never dimmed by the moving bowl. The mint disc behind the hero stack is hidden in the scroll scene.
- **Checked:**
  - 1440: mid-scroll screenshots show both sections on screen with the bowl between them.
  - 390: at the end, the copy bottom is 750 px against an 844 px screen, the hero layer is hidden and steam is on.
  - No horizontal overflow at 390; no console errors.

### Phones: no sideways slide; measured bowl framing (13 Dec 2026)
- **Measured framing:** the bowl's position and width were measured in clip 3 frame by frame (table `C3`). The bowl stays centred until about 56 % of the clip, then the camera reframes it to x 0.31. Its apparent width grows to 0.54 of the frame while the lid comes down, then settles at 0.36. The stage now uses this table to hold the bowl's on-screen size and position steady, which also stops the oversized lid on narrow screens.
- **Phones and windows under 768 px:** the bowl stays horizontally centred (measured at x = 195 px at every step from 50 % to 100 % at 390 px). It shrinks 252 → 205 px, then moves straight up into the card. Desktop keeps the right-to-left glide.
- **Slide distances:** each section only travels as far as its text needs. The hero moves up until its buttons leave the top, and section 2 starts with its heading just below the fold. So outgoing and incoming text are on screen together (at 700 × 900, the hero buttons are still visible at y 198 while the kraft heading is at y 760).
- **Checked:**
  - Final copy fits on screen: 828 / 844 px at 390 and 552 / 568 px at 320.
  - At 1440 the bowl is docked over the card centre.
  - No horizontal overflow at 320, 390, 700 or 1440; no console errors.

### Compact bowl, diagonal glide, 1:1 scroll (13 Dec 2026)
- **Backup:** `backups/index-v4.2-before-fade-stage.html`. A short-lived centred-pour and fade version was replaced by this one at the owner's request.
- **Size:** the bowl is drawn at one compact size from start to finish, the width it has inside section 2's card. There is no zoom and no enlarged centre stage.
  - Clip 3's camera reframing is cancelled out with a frame-by-frame table (`C3`, 1/48 steps).
  - Scrolling never stops on the blended frames at clip 3's camera cut (local time 0.583–0.607).
  - The framing follows the frame actually shown (updated on `seeked`), so the transform and the picture stay matched.
- **Timeline:** scroll 0–38 % clip 1 and 38–72 % clip 2, with the bowl staying in the hero's right slot. 72–100 %: clip 3 plays while the hero slides up and section 2 slides in (both visible, no gap). The bowl travels one straight line from the hero slot into the card. Track height is 300vh.
- **Phones:** the bowl stays horizontally centred and moves straight up.
- **Tracking:** 1:1 with the scrollbar (no damping), painted in requestAnimationFrame. Videos pause at 0.001 s on `loadedmetadata` and never play on a timer. Seeks are guarded while `seeking`.
- **ffmpeg:** not installed on this PC, so there's no all-keyframe `soup-scroll.mp4`. Reverse scrubbing relies on full preload. An all-keyframe encode would remove any remaining reverse-seek stutter on slow phones.
- **Testing hook:** `SCR.state()` is read-only, for tests.
- **Checked:**
  - 1440: bowl width 312–316 px at every step from 40 % to 100 %, and the path runs (999, 393) → (393, 415). Scrolling back gives matching positions. Clips are paused, and the clip time matches the scroll position in both directions.
  - 390 and 320: bowl centred, end copy fits (828 / 844, 552 / 568), no horizontal overflow.
  - No console errors.

### "Point, pick, done." product grid redesign (13 Dec 2026)
- **Backup:** `backups/index-v4.3-before-shop-grid.html`. Rebuilt in the style of the owner's reference screenshot.
- **Cards:** white card, tinted photo tile, category tag, LOGO PRINT badge, colour dots, price marked SAMPLE / PACK, and a 44 px "+ Add" button on every device. The old green slide-up hover panel and the green round add button are gone.
- **Featured card:** on the home grid the kraft container is shown 2×2 on tablet and desktop (full width on phones) with sizes and an "Add to cart" button. It's labelled "Featured", not "Bestseller", because there's no sales data to back that claim. Filtered views with fewer than 5 products show no featured card.
- **Filters and summary:** filter pills show real product counts. There's a product-count subline and a cart bar (cart count, sample-price note, links to all products and a quote request).
- **Hover** (mouse only; keyboard focus gets the same): the card lifts 4 px with a soft neutral shadow and the photo zooms 5 %. The Add button gets a white fill and a dark outline. No green.
- **Products page:** uses the same cards, with no featured card.
- **Checked:**
  - 1440: 4 columns, featured 2×2, all pills visible.
  - 390: 2 columns, featured full width.
  - 320: no horizontal overflow, the price row fits, and the category tag is hidden below 360 px.
  - 768 products page: 3 columns.
  - Pastry filter shows 4 products and a "4 products" subline.
  - No console errors.

### Bigger bowl in the hero, shrinking on the glide (13 Dec 2026)
- **Hero size:** while clip 1 and clip 2 play in the hero, the bowl is drawn at a larger size: up to 90 % of the hero slot's width or 86 % of its height (84 % / 90 % on phones). It's never smaller than the card size.
- **Glide:** during the 72–100 % glide it shrinks smoothly to the card size, moving on the same eased curve as the position.
- **Checked at 1440:**
  - Bowl width is 550 px in the hero, then 515 → 433 → 349 → 315 px into the card.
  - Scrolling back gives the same sizes.
- **Checked on phones:** 390 and 320 have no horizontal overflow, and the bowl fits under the hero buttons.
- No console errors.

### "Five families" tabs auto-advance; hero stack fit on phones (13 Dec 2026)
- **Auto-advance:** the range tabs move to the next family every 2.5 s on every screen size and loop from 05 back to 01.
  - A thin progress line on the active tab shows the countdown.
  - Runs only while the section is at least 35 % on screen and the page is visible.
  - Touch, tap, mouse-down or keyboard focus pauses it for 8 s. A mouse resting on the section pauses it until the mouse leaves (real mouse only, so phone taps can't leave it stuck).
  - Off when reduced motion is on.
- **Smoother changes:**
  - The highlight fades between tabs (0.6 s).
  - The phone tab strip glides on an eased curve (0.45–0.9 s, including the long glide from 05 back to 01). Scroll snapping is suspended during the glide.
  - The photo and text crossfade in (0.8 s, softer movement).
- **Hero stack on phones:** clip 1 now opens at a size where the whole stack fits the slot. It grows into the bigger bowl size as the stack becomes the bowl (14–38 % of the scroll). Before, the enlarged bowl size made the opening stack spill off the edges.
- **Checked:**
  - 1440: the sequence went 1→2→3→4→5→1→2 in about 18 s. Hovering held the tab on 2 for 5.5 s, and it advanced again 2.5 s after the mouse left.
  - 390: the same loop, with the strip gliding back to the start.
  - The opening stack sits inside x 89–298 of a 390 px screen.
  - No horizontal overflow; no console errors.

### Shop section v2: "Every bake deserves a better base." (13 Dec 2026)
- **Backup:** `backups/index-v4.4-before-shop-v2.html`. Rebuilt the "Point, pick, done." section to the owner's second mockup.
- **Header:** "Shop the range" kicker, serif heading, a lead line, a product search (16 px input, so iOS doesn't zoom) and a Cart button with the live count that opens the cart.
- **Toolbar:** filter pills with counts, "N products · sample prices per pack", and Sort (Featured, Price low→high, Price high→low, Name A–Z).
  - "Sort: Popular" is not offered because there's no popularity data.
  - The toolbar sits in one row at 1280 px and wider, and stacks below that.
- **Featured card** (only in All with no search and Featured sort): kraft container, 2 columns wide with photo and white details panel side by side (stacked below 600 px). It shows the category, serif name, short line, size chips, price and "Add to cart". It's labelled "Featured", not "Bestseller".
- **Small cards:** name with colour dots beside it, range, price with SAMPLE / pack, "+ Add". Below 380 px the Add button drops under the price.
- **Bulk & custom tile:** ends the grid and fills whatever is left of the last row, or takes a full row when only a narrow cell is left.
  - It mentions logo printing on cake and pastry bases (the products with `logo:true`).
  - The mockup's "Pan-India delivery" line was left out (not a confirmed fact).
  - "Download catalogue" became "View all products" because there's no catalogue PDF in the storefront yet (see ASSETS-NEEDED).
- **Phones:** featured card full width, every other card 2 per row.
- **Checked:**
  - 320, 390, 768, 1024, 1440 and 1920: no horizontal overflow.
  - 320: no price-row overflow; Add buttons are 44 px.
  - Filters, search, sort and promo fit all work.
  - No console errors.

### Phone shop without filter pills; logo on by default (13 Dec 2026)
- **Shop section:** the filter pills are hidden below 768 px. Search, sort and the product count stay. Tablet and desktop keep the pills.
- **"Your logo, on every base":** all four bases now start with the logo printed on them ("Hide logo"). A tap or click toggles each one to plain and back. The copy now says the bases are shown with a logo and to tap or click one to see it plain. The desktop hover no longer forces the logo on, so "Hide logo" visibly works under the mouse.
- **Checked:**
  - 390: pills hidden, 4 of 4 logos visible, a tap hides one and shows "Show logo".
  - 1440: pills shown, logos visible.
  - No horizontal overflow; no console errors.

### Logo as a small printed mark at the bottom of each base (13 Dec 2026)
- **Change:** following the owner's reference photo (a branded gold board with a small logo near its edge), the logo is no longer a big white badge in the centre.
- **Size and position:** it is now a small mark (15 % of the base width) centred just inside the bottom edge, with no background behind it. The logo file is already transparent.
- **Ink look:** it is blended into the board so it reads like print. On gold, white and natural it uses a multiply blend at 82 %. On black it is light ink using a screen blend.
- **Toggle:** "Hide logo / Show logo" still works.
- **Checked:**
  - 1440: base 220 px, mark 33 px, centred, 14 px from the bottom edge.
  - 390: base 145 px, mark 22 px.
  - No horizontal overflow; no console errors.

### Logo mark in solid print inks (13 Dec 2026)
- **Inks:** owner request — the printed mark is now one solid ink per board.
  - White board: black logo.
  - Gold board: red logo.
  - Black board: gold logo (metallic gradient).
  - Natural board: black logo (owner didn't specify; black reads best).
- **How:** the mark is drawn with a CSS mask of `assets/logo.webp` filled with the ink colour. The logo file itself is unchanged.
- **Checked:**
  - 1440: computed inks are correct on all four boards.
  - 390: Hide/Show toggle works; no overflow; no console errors.

### Hero heading from the catalogue (13 Dec 2026)
- **Heading:** the hero now uses the catalogue cover line (Shree-Balaji-Catalogue-v5.pdf, page 1): "Crafted for *cakes,* packed for perfection."
- **Unchanged:** the pill, lead line and buttons still describe kraft containers.
- **Checked:**
  - 1440, 390 and 320: no overflow and no console errors.
  - At 320 the heading measures 280 × 159 px.

### Hero text matched to the catalogue (13 Dec 2026)
- **Label:** "Moulding paper & board into masterpieces" (catalogue cover tagline).
- **Lead:** "Food-grade paper and board products for bakeries and food businesses — cake & pastry bases, drum boards and paper containers." (catalogue About Us, page 2).
- **Button:** "Shop the range", which now goes to #/products.
- **Unchanged:** the kraft bowl animation stays (a genuine product).
- **Checked:**
  - 320: the label wraps to 2 lines, 44 px tall, with no overflow.
  - 390 and 1440: the label fits on one line.
  - No console errors.

### Compare card: bowl photo spilling out of its box (13 Dec 2026)
- **Bug:** on some phone widths (seen around 490 px) the kraft/white photo in "Kraft or white? Compare." was taller than its box and overlapped the product name. Cause: its `height:100%` had no effect inside the auto-height grid box.
- **Fix:** the photo is now absolutely positioned inside the box padding (28 px, or 40 px from 768 px up) with `object-fit:contain`, so it always fits.
- **Checked:** at 320, 360, 390, 414, 490, 600, 768, 1024 and 1440 px the photo stays inside its box for both kraft and white, with no overflow and no console errors.

### Product page v2 to the owner's artifact (13 Dec 2026)
- **Backup:** `backups/index-v4.5-before-product-page-v2.html`. The source design is the owner's canvas artifact, "Product page · Round Cake Base" (desktop and 390 px mobile).
- **Layout:**
  - Breadcrumb, then a sticky gallery on the left.
  - **Gallery:** mint panel with dashed rings, a "Logo printing available" badge (logo products only), "Shown in …" and size chips, and photo thumbnails (real photos, only when a product has more than one).
  - **Right column:** category kicker, serif title, description, beige price box (From ₹… per pack SAMPLE · Bulk carton rates), size buttons, colour pills, a buy box (packs min. 2, estimate, Add to cart, Customize with logo or Request a quote), 3 fact tiles, and Details / Logo printing / Delivery tabs.
  - **Below:** "Pairs well with · Complete the order" (4 related products, + Add), then a "Let's pack something great" band with Call and Get a bulk quote.
- **Owner change:** sizes sit in one row that swipes left/right on phones and tablets below 900 px, and the row scrolls to the size you pick. From 900 px they form a 4-column grid, as in the artifact.
- **Kept real (rules):**
  - Fact tiles use catalogue facts (Food-grade board, Custom printing, Bulk supply). The artifact's "Pan-India delivery" was dropped.
  - The Delivery tab says only where the company works (catalogue) and to ask about time and cost.
  - The artifact's "Pick 2″ bigger than your cake" tip was dropped; the size range shows instead.
  - Colour notes stay as before (gold: Foil top).
  - Mixed drum boards keep the "supplied as a mix" note; their thumbnails only change the photo.
- **Checked:**
  - All 10 products at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920: no horizontal overflow, and sizes stay on one row below 900 px.
  - Size, colour, thumbnail, tabs, Add to cart, related + Add, and the mobile buy bar all work.
  - Tap targets are at least 44 px; no console errors.
  - Test items added to the sample cart were removed again.

## v5.0 — converted to React (Vite)
- The single-file page is now a React 19 app built with Vite. Same design, content, URLs (`#/…`), cart and saved list (same localStorage keys `sb-cart` / `sb-wish`).
- Each view and home section is a component; shared state (cart, saved, toast, drawer, menu) lives in a React context.
- The scroll-driven hero video and the logo designer's drag/pinch/rotate items stay imperative inside effects, because they update styles every frame.
- Assets moved to `public/assets/`. The pre-React page is backed up as `backups/index-v4.6-before-react.html` and is also in git history on `main`.

## v5.1 — frontend / backend folders
- The React app moved into `frontend/` (source, assets, package files, `ASSETS-NEEDED.md`, its README).
- New `backend/` folder for server-side work; it only has a README for now, since no backend exists yet.
- Root keeps the project rules (`CLAUDE.md`), these notes and a short README pointing to both folders.

## v5.2 — range tabs always auto-advance
- Owner's choice: the "One supplier, five families" tabs now auto-advance every 2.5 s on every device, including when the device has reduced motion turned on. Earlier versions turned the autoplay off for reduced motion.
- The tabs stay smooth with reduced motion on too: the strip glides, the photo and text fade in, and the progress line runs. That override covers only this section (end of `styles.css`); every other animation still respects reduced motion. Tapping, focusing, scrolling the tabs or resting the mouse on them still pauses the autoplay.
- Phones: the strip now glides each new tab to the left edge (20 px in, next tab peeking) instead of the centre. Before, scroll-snap pulled the strip back after every glide, which looked like a jerk.

## v5.3 — full scroll video on every device
- Owner's choice: full motion everywhere. The scroll-driven hero video, range tabs, reveals and all other animations now run even when the device has reduced motion turned on. Before, those devices (including the owner's PC) got a still layout. To bring it back, set `RESPECT_REDUCED_MOTION = true` in `frontend/src/data.js`.
- Fixed: the hero's still photo of the stack stayed on top of the video. Its entrance animation (fill: both) overrode the rule that hides it once the video is ready. Reduced motion had been hiding this bug.
- Phones: the hero zoom now starts only once the stack has narrowed to a single bowl (clip 1 ≥ 63 %), so the stack no longer spills past the screen edges.

## v5.4 — prototype bar removed
- Owner request: the green "Prototype · Sample prices · no real orders" bar at the top of every page is gone; the header now sits at the very top.
- Still in place: SAMPLE on every price, the cart's "Sample prices. No real orders or payments in this prototype" note, and the forms only prepare an email.

## v5.5 — piece quantities for cake & pastry bases
- Owner: cake bases are ordered in 100 / 500 / 1,000 / 1,500 pieces and pastry bases in 50 / 100 / 200 / 500 pieces. Product page and designer show these as buttons; the cart shows a pieces dropdown. Larger orders: "Need more than … pieces? For bulk orders call +91 98118 64847" (tap to call).
- Prices for these bases now read "per piece" (still SAMPLE). The sample numbers were per-pack placeholders, so the estimates look high until the owner sends real per-piece prices.
- Drum boards and paper containers are unchanged (packs, min. 2). Rules live in `MOQ` in `frontend/src/data.js`.

## v5.6 — sample prices from Indian market listings (per piece)
Owner asked for realistic prices from the web. All prices are now **per piece**, "from" the smallest size, still marked SAMPLE. Drum boards and containers are counted in pieces (min. 2).

| Product | ₹/piece | Basis (Dec 2026 listings) |
|---|---|---|
| Round cake base (MDF) | 4 | 10" gold MDF ₹4.50 (IndiaMART, Noble Foods, MOQ 500) |
| Square cake base | 5 | golden 10" board ₹5.50 (IndiaMART, One World Packing) |
| Cake base with handle | 8 | estimate: no direct listing; golden bases listed up to ₹8 |
| Pastry bases (all 4 shapes) | 3 | ₹2.30–₹4 listings; 100-pack ₹300 (The Baking Tools) |
| Cake drum board | 35 | 10" drum 12 mm ₹35 (IndiaMART); 14" ₹80 |
| Kraft container 750 ml | 10 | ITC Ecobyte 750 ml with lid ₹10.1 (Hyperpure); ₹7.25–₹13.48 IndiaMART |
| White container 250 ml | 5 | ₹3–₹8 listings (IndiaMART, ExportersIndia) |

These are other sellers' listed rates (GST/shipping unclear), not Shree Balaji's own prices. Replace with the owner's real rates when available.

## v5.7 — product page price layout
- Owner: removed the beige price box. The cost of the chosen quantity (e.g. "₹2,000 · 500 pieces × ₹4 per piece", SAMPLE) now sits right under the description, with "Request bulk rates →" below it. The separate Estimate next to the quantity is gone.
- Details tab gains "Price per piece: From ₹… SAMPLE".

## v5.8 — new footer
- Owner: footer rebuilt in the style of the earlier Netlify version: dark green, big "Bases, boards & containers — made to impress." headline with Call / See all products buttons, 4 columns (brand, Products, Company, Factory address + phone + email), large outlined SHREE BALAJI wordmark, and a bottom bar with © and a round Back-to-top button.
- The bulk enquiry form is kept inside the footer (id s-bulk, so "Request a quote" links still land on it), restyled for the dark background.

## v5.9 — default print spot per base in the logo designer
- Owner: logos and text no longer start in the centre. The cake or pastry covers the middle of a base, so each product has a fixed print spot (`LOGO_SPOT` in `frontend/src/data.js`, measured on the product photos): logo on the handle or tab where there is one (cake base with handle, all four pastry bases), on the bottom rim of the round cake base, in the front corner of the square cake base, and on the front wall of the white container. Text starts on the opposite rim. A second item of the same kind steps a little lower.
- The centre dashed circle is replaced by a small dashed marker on the print spot. A new "Print spot" button puts the selected item back on its spot; "Centre" is still there.
- Web search found no industry-standard position; placement follows the rule that the print must stay visible once the cake is on the board.

## v5.10 — fixed logo position, size and ink
- Owner (with a photo of printed bases): logo and text are no longer movable or resizable. Each base has one fixed spot and size: bottom of the round cake base (logo with the name under it), bottom-right of the square cake base, on the handle of the cake base with handle (name on the bottom rim), on the tab of the pastry bases, front wall of the white container.
- One-colour print: the logo is turned into a single-ink mask (a white or light background drops out) and printed black on white, gold and natural boards, gold on black boards. Text uses the same ink and shrinks to fit its fixed width.
- Removed drag, pinch, rotate, size and rotate sliders, and the Centre/Print spot buttons; the toolbar now has Remove logo / Remove text. One logo and one line of text per base.

## v5.11 — Amazon-style photo zoom on product pages
- Owner: desktop with a mouse (two-column layout, 900px and up): hovering the product photo shows a lens and a 2.5x zoomed view covering the details column; it disappears when the mouse leaves.
- Touch screens and narrower widths: tap the photo to zoom in place (2.2x), drag to look around, tap again to zoom out. A small "Hover to zoom" / "Tap to zoom" hint sits on the photo.
- Photos are the existing catalogue images (about 500-900 px), so the zoomed view is somewhat soft; higher-resolution originals would make it sharper.
- v5.11.1 fix (owner: "hover does nothing"): zoom no longer depends on the browser reporting a fine pointer and a 900px+ window. Any mouse over the whole photo area works: side pane when the details column is beside the photo, in-place zoom under the mouse in a narrow window. Zoom closes on resize/scroll.
- v5.11.2: the logo designer board zooms the same way: hover shows a lens and a 2.5x view of that part (logo and text included) over the right-hand panel; narrow windows zoom in place; touch is tap to zoom.

## v5.12 — Amazon-style product galleries
- Owner: more photos per product, like Amazon. Each product now has extra genuine catalogue photos (angles, stacks, colour sets, the kraft containers with food), 24 new WebP files from `catalogue/img/p/`, unaltered apart from resize/compression. Data: `more:[[file, caption]]` in `data.js`.
- Gallery restyled to look like a real listing: white background, no decorative rings, lighter shadow; thumbnails in a swipeable strip on phones and wrapped rows on desktop. Extra photos show a caption instead of the colour/size chips (no size claimed for them).
- Not done, by the rules: no web/marketplace photos and no generated "cake on base" images. Real cake-on-base photos are requested in ASSETS-NEEDED §8.
- v5.12.1: the owner confirmed the loose `catalogue/img/` photos are their own. Added 11 of them (cake on rectangle pastry bases, bases and containers on a wooden table, printed-logo samples, size stacks), shown full-frame and listed first. `5.png` left out (its 7"/9" sizes are not in the range).
- v5.12.2: owner asked to scrape Amazon/Google product photos; declined (other sellers' products and copyright). Instead every gallery gets two Amazon-style cards built in HTML around the genuine photo: a size card (title with the chosen size, width arrow measured to the board's real edges, or capacity for containers) and a features card. All text comes from product data.

## v6 — Backend, email-code sign-in, admin portal and sign-in redesign (18 Dec 2026)

### What changed
- **Backend** (`backend/`, Node + Express 5 + Prisma 6, SQLite locally): catalogue API, server-side pricing, cart quote, orders with idempotency keys, stock policy, PDF invoices, email log, admin activity log, Razorpay code (written, untested, no keys). Details in `backend/README.md`.
- **Customer sign-in by emailed 6-digit code** (no passwords): codes from `crypto.randomInt`, stored hashed, valid 5 minutes, single use, 5 attempts, 60 s resend cooldown, hourly per-email limit, no account enumeration. Sessions are HTTP-only cookies; nothing about sign-in is kept in localStorage.
- **Admin sign-in** at `#/login/ADMIN` (case-sensitive, no public link): email + password, bcrypt, lockout after 8 wrong passwords, Owner/Manager/Staff permissions checked on the server, forced password change at first sign-in.
- **Sign-in redesign** to the owner-approved designs (`assets/design-references/auth-pages/`):
  - `frontend/src/pages/Auth.jsx`: login, signup and the shared "Verify Your Email" code screen; benefits strip under login.
  - `frontend/src/pages/AuthScene.jsx` (new): the product composition (genuine background-removed cut-outs only, on CSS "stone" platforms) and the logo, in their own module so the admin bundle can use them without loading the shop.
  - `frontend/src/auth.css`: `.au-*` (customer) and `.adp-*` (admin) styles. Serif headings (DM Serif Display) are used **only on these pages**, at moderate size, as the owner asked.
  - `frontend/src/admin/AdminApp.jsx`: the admin portal rebuilt to `admin-login-desktop.webp` (scene + "HAWK Administrator *Control Panel*" on the left; logo, shield, "Administrator Login", email, password with show/hide, "Login to Admin →", "Secure Administrator Access Only" on the right). No shop navigation. Same `POST /api/admin/auth/login`, first-login password change and redirect.
  - Code boxes: any box now accepts several digits at once (keyboard suggestions/autofill), not only the first.
  - New **"Session expired"** toast: when the server answers 401 for a signed-in customer, the shop signs out locally and says so; the cart stays (`api.js` raises `sb-auth-lost`, `store.jsx` handles it).
  - Fixes found in testing: the signup terms error sat beside the checkbox instead of under it; the admin page overflowed at 320 px (grid column grew to its widest content; now `minmax(0,1fr)`), and the admin tag line could not wrap; "Administrator Login" wrapped at 1024 px.

### Tests actually run (18 Dec 2026, built-in browser, own dev servers on 5183/4320; admin tests and the expiry/session tests on a **copy** of the dev database with a throwaway test admin)
| Check | Result |
|---|---|
| `#/login`, `#/signup`, `#/login/ADMIN` at 320, 360, 375, 390, 414, 768, 1024, 1440, 1920 px: `scrollWidth <= innerWidth`, no element past the screen edge (checked per element, because the wrappers use `overflow:hidden`), no broken images | Pass at every width after the fixes above |
| Code screen at 320 px | Pass: six boxes 39 × 48 px, no overflow, `autocomplete="one-time-code"` |
| Mobile login (375): scene 183 px with all products uncropped, inputs 52 px / 16 px text, button 52 px, side padding 20 px | Pass |
| Signup: empty form shows three inline errors; real code from the backend console; account exists only after the code (second test address never verified → no account) | Pass |
| Signup success → "Account created successfully" toast → login with email filled in (sessionStorage key removed after use) | Pass |
| Wrong code (server message, boxes clear, focus back on box 1); 5 wrong codes → "Too many wrong attempts"; the correct code is then refused | Pass |
| Expired code (back-dated in the database copy) → server's expired message, Resend offered | Pass |
| Resend before 60 s → server's wait message and countdown restarts; resend after cooldown → new code works | Pass |
| Paste of the full code (with spaces) | Pass |
| Backspace on an empty box clears the previous box and moves back | Pass |
| "Send OTP" shows a spinner and is disabled while sending | Pass |
| No SMTP configured → honest "Email delivery failed" toast and message (nothing faked) | Pass |
| Network error (fetch blocked) → "Network error" toast and inline message | Pass |
| Session removed on the server → "Session expired" toast, signed out, cart kept | Pass |
| Invalid email → inline error | Pass |
| "Change Email Address" → back to the form, email kept and focused | Pass |
| Guest flow: add to cart → `#/checkout` → `#/login/checkout` → code → back at checkout with the item | Pass |
| Admin: empty submit → inline errors; wrong password → server message, password cleared; show/hide eye; correct login → forced password change → `/admin/dashboard`; sign out → portal; `/admin/orders` signed out → portal; lowercase `#/login/admin` → not the portal | Pass |
| Public bundle: `login/ADMIN` appears in `index-*.js` only as the router's address comparison in `main.jsx` (no link anywhere); `App-*.js` has none | Checked |
| `npm run build`; `node --check` on every backend file | Pass |
| Console | Only the expected 400/429 responses from the wrong-code and rate-limit tests |

### Not tested / known limits
- Real email delivery (no SMTP account yet), Razorpay (no keys).
- Real phones and the on-screen keyboard (tested in an emulated mobile viewport only).
- At 320 px the code boxes are 39 px wide, under the 44 px touch-target rule; six boxes cannot reach 44 px at that width. They are 48 px tall and focus moves automatically, so they rarely need tapping.
- The product scene is layered cut-outs on CSS platforms; a real composition photo would look more premium (requested in `frontend/ASSETS-NEEDED.md` §9).

## v6.1 — Sign-in page: one card, scene as in the owner's mockup (Dec 2026)

- `#/login` and `#/signup` are now one page with one card. "Create an Account" swaps the login form for the signup form inside the same card; "Login" swaps it back. The address and tab title follow (`history.replaceState`, so the page doesn't reload). `/checkout` is kept in the address when the visitor came from checkout.
- After a signup code is verified, the card returns to the login form with the verified email filled in and focused, plus the "Account created successfully" toast.
- The code screen ("Verify Your Email") replaces the card and scrolls into view on phones.
- Product scene recomposed to follow the mockup: gold, black and gold-square bases standing at the back; white and kraft containers on cream stone blocks (pure CSS); gold and white handled pastry bases and a gold round base in front; a drawn leaf sprig (decoration, not a product). Added `assets/auth/pastry-handle-white.webp`, cropped from the genuine `pr-round-white.webp` cut-out, not altered.
- Hero heading is fully italic, as in the mockup. On wider screens the signup form puts Full Name and Email side by side.
- Tested: 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 px in both modes, no overflow and no element past the screen edge. Tested signup validation, signup with a real code, then login with a real code (wrong code first) through to `#/account`. Tested `#/signup/checkout` → verify → `#/login/checkout` with the email pre-filled. All tests ran against a copy of the database.

## v6.2 — Administrator email on the shop login asks for the password (owner's request, Dec 2026)

- On `#/login`, entering an administrator's email (STAFF, MANAGER or SUPER_ADMIN, not disabled) shows a Password field in the same card instead of sending a code. The button becomes "Login". Editing the email removes the password step again.
- The server decides this: `POST /api/auth/otp/login` returns `{ password: true }` for an admin email and sends no code. The password goes to the existing `POST /api/admin/auth/login`, with its lockout, rate limit and activity log, and then the admin portal opens (including the forced first-time password change). No password is stored in the frontend. `#/login/ADMIN` still works.
- Trade-off: anyone who types an email into the shop login can now tell whether it belongs to an administrator. Customer and unknown emails still get the same code screen.
- Tested on a copy of the database: the admin email (any letter case) shows the password step; a wrong password gives "That email and password don't match.", clears the field and refocuses it; the correct password opens the portal's "Choose a new password" page. A customer email still gets the code screen. No overflow at 320 px; the Show button is 48 px tall.

## v6.3 — Sign-in page ends at its card (owner's request, Dec 2026)

- Removed the benefits strip ("Food-Grade Materials …") and the site footer from `#/login` and `#/signup`; the card is the last thing on the page. Every other page keeps the footer.
- Checked on the dev server: at 414 px there is 30 px of space below the card; at 1440 × 900 the page fits one screen with no scrolling; the footer is still on `#/products`; no console errors.
