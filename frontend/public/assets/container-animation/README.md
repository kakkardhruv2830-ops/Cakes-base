# Container animation assets (hero → Section 1)

Nothing in this folder is generated or faked. Until a variant has a real
`manifest.json`, the site shows the static hero and Section 1 (no pinned
section, no canvas). Drop the real files in and the scroll animation turns
on by itself — no code changes needed.

```
container-animation/
  desktop/                 landscape (e.g. 1920×1080), used ≥ 768 px wide landscape
    01-hero-focus.mp4      master clip: hero composition → centre/enlarge → overhead
    02-overhead-seal.mp4   master clip: ingredients settle, both lids close
    03-product-landing.mp4 master clip: back to ¾ view, containers land side by side
    frames/                WebP frames extracted from the three clips
    manifest.json          tells the site what to load (format below)
  mobile/                  dedicated PORTRAIT sequence (e.g. 1080×1920) — never a crop of desktop
    (same files)
```

The `.mp4` files are the masters you keep; the site plays the WebP **frames**
on a canvas (frame-accurate, reversible, no video seeking on phones).

## 1. Extract frames (ffmpeg)

Desktop, 30 fps, 1600 px wide, WebP quality 72:

```
ffmpeg -i 01-hero-focus.mp4      -vf "fps=30,scale=1600:-2" -c:v libwebp -quality 72 frames/01-hero-focus/%04d.webp
ffmpeg -i 02-overhead-seal.mp4   -vf "fps=30,scale=1600:-2" -c:v libwebp -quality 72 frames/02-overhead-seal/%04d.webp
ffmpeg -i 03-product-landing.mp4 -vf "fps=30,scale=1600:-2" -c:v libwebp -quality 72 frames/03-product-landing/%04d.webp
```

Mobile: same commands with `scale=900:-2` and `fps=24` (fewer, lighter frames).
Aim for ≤ 60 KB per desktop frame and ≤ 35 KB per mobile frame.

## 2. Write manifest.json

Copy `manifest.example.json` into `desktop/` or `mobile/` as `manifest.json`
and fill in the real numbers:

| key | meaning |
| --- | --- |
| `width`, `height` | pixel size of the frames |
| `fit` | `cover` (fill the screen, default) or `contain` |
| `segments[].id` | `hero-focus`, `overhead-seal`, `product-landing` |
| `segments[].pattern` | path of the frames; `{####}` = zero-padded frame number |
| `segments[].count` | number of frames in that folder |
| `segments[].start` | first frame number (ffmpeg starts at 1) |
| `segments[].scroll` | optional `[from, to]` share of the scroll track; defaults: 0–0.5, 0.5–0.75, 0.75–0.9 |
| `landing` | where the two containers sit in the **last** frame, as fractions of the frame: `[centreX, centreY, width]`. The site moves the canvas so they land exactly on Section 1's product slots. |
| `cacheFrames` | decoded frames kept in memory (default 48; use ~32 on mobile) |
| `maxCanvasWidth` | cap on the canvas backing width (default 1920 desktop, 1080 mobile) |

Timeline (locked storyboard): 0–25 % text fades and containers move to the
centre; 25–50 % camera to overhead; 50–75 % ingredients settle and lids close;
75–90 % back to ¾ view and landing; 90–100 % Section 1 details appear.

## Backgrounds

The canvas sits on a white scene that turns pale green near the end. During
the landing (75–90 %) the canvas is scaled and moved so the containers meet
Section 1's slots, so its edges can show. Either render the clips on a
background that ends on the same pale green as Section 1 (#eef4ef → #f4f8f4),
or export the frames as WebP **with transparency** (the canvas keeps alpha).

## 3. Check

`npm run dev`, open http://127.0.0.1:5173 and in the console run `CINE.state`
while scrolling: it shows the progress, the frame on screen and the variant.
`CINE.variant` says "assets missing — static layout" when no manifest was found.

## Status (Dec 2026)
- `desktop/` holds the live sequence: 542 WebP frames from the three Google Flow clips (184 + 188 + 170),
  `hero.webp` (D01), `landing.webp` (last frame of clip 3, cropped via `landingCrop`) and `manifest.json`.
- `mobile/` holds a lighter copy of the same sequence: every second desktop frame at 720 px wide
  (93 + 95 + 86 = 274 frames, about 5.4 MB), plus `hero.webp` (M01, the portrait hero) and `landing.webp`.
  The phone starts on M01, then hands over once (about 25 px of scroll) to the real clip frames, which play
  full-width above the two product cards. The containers are never cropped or stretched. That single
  hand-over is the only non-continuous moment; real portrait clips in `mobile/frames/` would remove it.
- Scroll travel: 1.8 screen heights on desktop and 1.25 on phones (set in `cineTrack.js`, `TRAVEL`).
- Rebuild everything with `tools/container-frames/` (see its README).
