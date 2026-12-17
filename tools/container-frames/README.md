# Container animation asset pipeline

Builds `frontend/public/assets/container-animation/` from the owner's Google Flow clips and stills in
`assets/design-references/` (the originals are only read, never changed). FFmpeg is not installed here,
so step 1 decodes the clips in a browser.

1. Extract frames (lossless PNG, 24 fps) into `.work/raw/<clip>/`:
   `node tools/container-frames/extract-server.mjs` (port 5180), then open http://127.0.0.1:5180 in a
   browser and wait for the title to read DONE. Stop the server afterwards.
1b. Correct the frames (Pillow, NumPy, SciPy, scikit-image) into `.work/fixed/<clip>/`:
   `python tools/container-frames/correct_frames.py --sheets`
   - **backdrop:** the clips' white is 240–254 at the edges (vignette, floor shadow). Outside a product
     mask the backdrop is lifted to exactly 255 and the outer 6 % fades to 255, so the canvas (multiplied
     onto the page) shows no rectangle on any section colour. No colour keying: containers, lids and
     steam inside the mask are untouched.
   - **food:** the approved keyframes contain three different salads (D01 hero, D02 overhead, D03/D04
     sealed + landing), and the generator dissolves between them. In clip 2 the landing food is
     composited in under the milky lids (opacity-aware, following clip 2's own camera zoom), and clip 2's
     dissolve into clip 3 (raw 152–192) is replaced by a pure camera move of clip 3's first frame.
     Clip 3's tilt ghosting (raw 95–102) is dropped.
   - **not repairable:** clip 1's turn from the hero view to overhead (raw ~68–102) dissolves the hero
     salad into the overhead one; no consistent footage of the hero salad from above exists. The build
     gives that turn a short slice of scroll (`C1_SPLIT` / `SCROLL_C1` in `build_sequence.py`).
   - `compare_sheets.py BEFORE_DIR` writes before/after edge and food-continuity sheets.
2. Build the sequences, stills and manifests (Python 3 with Pillow and NumPy) — reads `.work/fixed/` when present:
   `PYTHONIOENCODING=utf-8 python tools/container-frames/build_sequence.py`
   - trims static frames at clip starts and ends, checks and corrects the 1→2 and 2→3 seams
     (scale/offset with a 10-frame ease, no crossfades), whitens the backdrop to pure white;
   - writes WebP frames (1280 px wide, quality 70), `hero.webp` (D01), `landing.webp` (last frame of
     clip 3, cropped so each container sits over its Section 1 column) and `manifest.json`;
   - mobile: every second desktop frame at 720 px (q66), `hero.webp` (M01 cropped to its content), `landing.webp`, and a manifest whose `intro` + `pair` line M01 up with clip 1 frame 1 for the hand-over.
   - seam and alignment numbers go to `report-desktop.json` / `report-mobile.json`.

If real portrait clips arrive later, extract them the same way and write a frame-sequence manifest for
`mobile/`; the site switches to it automatically (`src/home/cinematic/`).
`.work/` (≈ 670 MB of PNGs) is only an intermediate and is git-ignored; it can be deleted.
