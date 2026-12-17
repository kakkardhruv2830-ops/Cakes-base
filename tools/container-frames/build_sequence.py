#!/usr/bin/env python3
"""
Step 2 of the container-animation pipeline (needs Pillow + NumPy only).

    python tools/container-frames/build_sequence.py [--fps 24] [--width 1280] [--quality 74]

Reads the lossless frames written by extract-server.mjs (.work/raw/<clip>/*.png)
and writes the web sequence + manifest to
    frontend/public/assets/container-animation/desktop/

What it does, per clip and at the clip boundaries:
  1. background clean-up  – measures the off-white backdrop on the frame border and
                            applies a per-channel gain so it becomes pure #fff
                            (the site multiplies the canvas onto the page, so a pure
                            white backdrop has no visible rectangle);
  2. stationary trimming  – drops held/duplicate frames at the start and end of each
                            clip (mean abs difference below a threshold);
  3. boundary alignment   – compares the last frame of clip N with the first frame of
                            clip N+1, searches scale + shift that best matches them,
                            and eases that correction out over the first frames of
                            clip N+1 (no cross-fade, so no ghosting);
                            residual differences are reported, not hidden;
  4. encodes WebP at the requested width/quality, writes manifest.json and a report.
Also prepares the hero still (D01) and the mobile fallback stills (M01–M04).
Originals are never modified.
"""
import argparse, json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]                      # storefront/
REF = ROOT / "assets" / "design-references"
RAW = HERE / ".work" / "raw"
FIXED = HERE / ".work" / "fixed"            # written by correct_frames.py (backdrop + food corrections); preferred when present
SRC = FIXED if (FIXED / "plan.json").exists() else RAW
# clip 1 is split so the camera turn (raw frames 68–102, where the generator dissolves the hero salad into the
# overhead salad and nothing consistent exists to repair it with) gets a short slice of scroll
C1_SPLIT = [("hero-focus", 1, 67), ("hero-turn", 68, 102), ("hero-overhead", 103, 999)]
SCROLL_C1 = {"hero-focus": [0.0, 0.2], "hero-turn": [0.2, 0.26], "hero-overhead": [0.26, 0.45]}
SCROLL_C1_M = {"hero-focus": [0.22, 0.29], "hero-turn": [0.29, 0.33], "hero-overhead": [0.33, 0.47]}
PUB = ROOT / "frontend" / "public" / "assets" / "container-animation"
CLIPS = ["01-hero-focus", "02-overhead-seal", "03-product-landing"]
IDS = {"01-hero-focus": "hero-focus", "02-overhead-seal": "overhead-seal", "03-product-landing": "product-landing"}
# storyboard: share of the scroll track each clip plays over (one short timeline, see src/home/cinematic/cineTrack.js)
SCROLL = {"hero-focus": [0.0, 0.45], "overhead-seal": [0.45, 0.7], "product-landing": [0.7, 0.95]}
# mobile: the approved portrait hero (M01) holds for the first part, then hands over to the same clips
SCROLL_M = {"hero-focus": [0.22, 0.47], "overhead-seal": [0.47, 0.7], "product-landing": [0.7, 0.95]}
# where the white (foreground) container sits: centre x, centre y, width (fractions of the image), measured by eye.
# The mobile hand-over from M01 to clip 1 superimposes these, so the soup container stays put.
PAIR_FRAME1 = [0.38, 0.68, 0.35]        # clip 1, frame 1 (1280 x 720)
PAIR_M01 = [0.385, 0.72, 0.61]          # mobile/hero.webp (M01 cropped to its content)


def load(p):
    return np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)


def border_white(a, m=0.04):
    h, w, _ = a.shape
    bh, bw = max(2, int(h * m)), max(2, int(w * m))
    b = np.concatenate([a[:bh].reshape(-1, 3), a[-bh:].reshape(-1, 3), a[:, :bw].reshape(-1, 3), a[:, -bw:].reshape(-1, 3)])
    lum = b.mean(1)
    b = b[lum >= np.percentile(lum, 40)]          # ignore shadows / ingredients touching the border
    return np.percentile(b, 60, axis=0)


def whiten(a, wp):
    g = 255.0 / np.maximum(wp, 1)
    out = a * g
    # soft knee: pixels already at the backdrop level go to exactly 255
    return np.clip(out, 0, 255)


def small(a, w=320):
    im = Image.fromarray(a.astype(np.uint8)).convert("L")
    h = round(im.height * w / im.width)
    return np.asarray(im.resize((w, h), Image.BILINEAR), dtype=np.float32)


def mad(a, b):
    return float(np.abs(a - b).mean())


def warp(a, s, dx, dy):
    """scale about the centre by s, then shift by (dx, dy) px; fills with white"""
    h, w, _ = a.shape
    im = Image.fromarray(a.astype(np.uint8))
    cx, cy = w / 2, h / 2
    # inverse affine for PIL: output (x,y) samples input ((x - cx - dx)/s + cx, ...)
    coeffs = (1 / s, 0, cx - (cx + dx) / s, 0, 1 / s, cy - (cy + dy) / s)
    return np.asarray(im.transform((w, h), Image.AFFINE, coeffs, resample=Image.BICUBIC, fillcolor=(255, 255, 255)), dtype=np.float32)


def best_align(target, moving):
    """find s, dx, dy (in full-res px) so warp(moving) ≈ target; coarse-to-fine on 320 px thumbnails"""
    T, M = small(target), small(moving)
    k = target.shape[1] / T.shape[1]
    Mi = Image.fromarray(M.astype(np.uint8))
    def score(s, dx, dy):
        h, w = M.shape; cx, cy = w / 2, h / 2
        c = (1 / s, 0, cx - (cx + dx) / s, 0, 1 / s, cy - (cy + dy) / s)
        W = np.asarray(Mi.transform((w, h), Image.AFFINE, c, resample=Image.BILINEAR, fillcolor=255), dtype=np.float32)
        return float(np.abs(W - T).mean())
    best = (score(1, 0, 0), 1.0, 0.0, 0.0)
    for s in np.linspace(0.9, 1.1, 21):
        for dx in range(-12, 13, 3):
            for dy in range(-12, 13, 3):
                v = score(s, dx, dy)
                if v < best[0]: best = (v, s, dx, dy)
    _, s0, x0, y0 = best
    for s in np.linspace(s0 - 0.01, s0 + 0.01, 9):
        for dx in np.arange(x0 - 3, x0 + 3.1, 1):
            for dy in np.arange(y0 - 3, y0 + 3.1, 1):
                v = score(s, dx, dy)
                if v < best[0]: best = (v, s, dx, dy)
    v, s, dx, dy = best
    return {"scale": round(float(s), 4), "dx": round(float(dx * k), 1), "dy": round(float(dy * k), 1), "residual": round(v, 2), "before": round(score(1, 0, 0), 2)}


def trim(frames, thr):
    """indices to keep: drop stationary frames at the clip start/end (keep one of each hold)"""
    th = [small(f, 160) for f in frames]
    a, b = 0, len(frames) - 1
    while a < b and mad(th[a], th[a + 1]) < thr: a += 1
    while b > a and mad(th[b], th[b - 1]) < thr: b -= 1
    return list(range(a, b + 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--quality", type=int, default=70)
    ap.add_argument("--still-thr", type=float, default=0.35, help="mean abs diff (0–255) below which neighbouring frames count as stationary")
    ap.add_argument("--ease", type=int, default=10, help="frames over which a boundary correction eases out")
    args = ap.parse_args()

    meta = json.loads((RAW / "meta.json").read_text())
    out = PUB / "desktop"; out.mkdir(parents=True, exist_ok=True)
    report = {"source": str(REF), "clips": {}, "boundaries": []}
    files, keep, wps = {}, {}, {}
    # pass 1 (streaming): backdrop level + stationary trimming from thumbnails
    for c in CLIPS:
        fs = sorted((SRC / c).glob("*.png")); files[c] = fs
        wp = np.median(np.stack([border_white(load(f)) for f in fs[:: max(1, len(fs) // 12)]]), axis=0); wps[c] = wp
        th = [small(whiten(np.asarray(Image.open(f).convert("RGB").resize((320, 180), Image.BILINEAR), dtype=np.float32), wp), 160) for f in fs]
        a_, b_ = 0, len(fs) - 1
        while a_ < b_ and mad(th[a_], th[a_ + 1]) < args.still_thr: a_ += 1
        while b_ > a_ and mad(th[b_], th[b_ - 1]) < args.still_thr: b_ -= 1
        keep[c] = list(range(a_, b_ + 1))
        report["clips"][c] = {"raw_frames": len(fs), "kept": len(keep[c]), "dropped_start": a_, "dropped_end": len(fs) - 1 - b_,
                              "backdrop_rgb_before": [round(float(x), 1) for x in wp], **meta["clips"][c]}
        print(f"{c}: {len(fs)} raw -> {len(keep[c])} kept (dropped {a_} at start, {len(fs)-1-b_} at end; backdrop {np.round(wp,1)})")
    frame = lambda c, i: whiten(load(files[c][keep[c][i]]), wps[c])

    # boundaries: ease a scale/shift correction out over the first frames of the next clip (no cross-fade)
    corr = {c: None for c in CLIPS}
    for a, b in zip(CLIPS, CLIPS[1:]):
        last, first = frame(a, -1), frame(b, 0)
        al = best_align(last, first)
        corr[b] = al
        after = mad(small(last), small(warp(first, al["scale"], al["dx"], al["dy"])))
        al.update({"from": a, "to": b, "after_correction": round(after, 2),
                   "verdict": "seamless" if after < 4 else "minor difference" if after < 9 else "VISIBLE CUT (different camera position — cannot be aligned)"})
        if after >= 9: corr[b] = None          # do not distort a clip to chase a cut it cannot fix
        report["boundaries"].append(al)
        print(f"boundary {a} -> {b}: {al}")

    # pass 2 (streaming): encode
    segs, total = [], 0
    for c in CLIPS:
        d = out / "frames" / c; d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.webp"): old.unlink()
        al, n = corr[c], args.ease
        for i in range(len(keep[c])):
            f = frame(c, i)
            if al and i < n:
                t = 1 - i / n; t = t * t * (3 - 2 * t)
                f = warp(f, 1 + (al["scale"] - 1) * t, al["dx"] * t, al["dy"] * t)
            im = Image.fromarray(f.astype(np.uint8))
            if im.width != args.width:
                im = im.resize((args.width, round(im.height * args.width / im.width)), Image.LANCZOS)
            p = d / f"{i+1:04d}.webp"
            im.save(p, "WEBP", quality=args.quality, method=6)
            total += p.stat().st_size
        if c == CLIPS[0]:
            raw_no = [k + 1 for k in keep[c]]                  # clip 1 is corrected 1:1, so fixed index = raw frame number
            for sid, a0, a1 in C1_SPLIT:
                ix = [i for i, r in enumerate(raw_no) if a0 <= r <= a1]
                if ix: segs.append({"id": sid, "pattern": f"frames/{c}/{{####}}.webp", "start": ix[0] + 1, "count": len(ix), "scroll": SCROLL_C1[sid]})
        else:
            segs.append({"id": IDS[c], "pattern": f"frames/{c}/{{####}}.webp", "count": len(keep[c]), "start": 1, "scroll": SCROLL[IDS[c]]})
        print(f"encoded {c}")
    seq = {CLIPS[0]: [frame(CLIPS[0], 0)]}
    W = args.width; H = round(720 * W / 1280)
    first_w = Image.open(out / "frames" / CLIPS[0] / "0001.webp").size
    manifest = {"version": 1, "width": first_w[0], "height": first_w[1], "fit": "contain", "blend": "multiply",
                "poster": "hero.webp", "segments": segs,
                "landing": None,  # filled below from the last frame
                "cacheFrames": 48, "bytes": total}

    # landing anchors: centre/width of the two containers in the last frame (column split at the gap between them)
    last = np.asarray(Image.open(out / "frames" / CLIPS[-1] / f"{len(keep[CLIPS[-1]]):04d}.webp").convert("RGB"), dtype=np.float32)
    manifest["landing"] = L = landing_anchors(last)
    # static/landing still: the real last frame (from the lossless source), cropped so the white container's centre
    # sits at 25 % and the kraft's at 75 % of the image width = the centres of Section 1's two info columns
    full = frame(CLIPS[-1], -1)
    if corr[CLIPS[-1]] and len(keep[CLIPS[-1]]) <= args.ease: pass
    w, h = full.shape[1], full.shape[0]
    cw = (L["kraft"][0] - L["white"][0]) / 0.5
    x0 = L["white"][0] - 0.25 * cw
    y0, y1 = product_rows(last)
    crop = [round(x0, 4), round(y0, 4), round(x0 + cw, 4), round(y1, 4)]
    manifest["landingCrop"] = crop
    box = (int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h))
    pad = Image.new("RGB", (w * 2, h), (255, 255, 255)); pad.paste(Image.fromarray(full.astype(np.uint8)), (0, 0))
    li = pad.crop(box) if box[2] > w else Image.fromarray(full.astype(np.uint8)).crop(box)
    li.save(out / "landing.webp", "WEBP", quality=84, method=6)
    report["landing_crop"] = crop

    # hero still: D01 matched to frame 1 of clip 1 (same framing, higher resolution)
    hero = whiten(load(REF / "D01-hero.png"), border_white(load(REF / "D01-hero.png")))
    hero_r = np.asarray(Image.fromarray(hero.astype(np.uint8)).resize((1280, 720), Image.LANCZOS), dtype=np.float32)
    al = best_align(seq[CLIPS[0]][0], hero_r)
    report["hero_vs_frame1"] = al
    hi = Image.fromarray(warp(hero, al["scale"], al["dx"] * hero.shape[1] / 1280, al["dy"] * hero.shape[1] / 1280).astype(np.uint8))
    hi = hi.resize((1600, round(hi.height * 1600 / hi.width)), Image.LANCZOS)
    hi.save(out / "hero.webp", "WEBP", quality=82, method=6)
    print("hero still vs frame 1:", al)

    (out / "manifest.json").write_text(json.dumps(manifest, indent=2))
    report["frames_total"] = sum(s["count"] for s in segs); report["bytes_frames"] = total
    report["bytes_hero"] = (out / "hero.webp").stat().st_size
    (HERE / "report-desktop.json").write_text(json.dumps(report, indent=2))
    print(f"desktop: {report['frames_total']} frames, {total/1e6:.1f} MB, manifest written")

    build_mobile()


def landing_anchors(a):
    """find the two containers in the landing frame: non-white mass split at the widest empty column gap"""
    ink = (255 - a.min(2)) > 28
    h, w = ink.shape
    cols = ink[int(h * .15):int(h * .95)].sum(0).astype(float)
    mid = slice(int(w * .35), int(w * .65))
    gap = int(np.argmin(np.convolve(cols, np.ones(9) / 9, "same")[mid])) + int(w * .35)
    res = {}
    for k, (x0, x1) in {"white": (0, gap), "kraft": (gap, w)}.items():
        m = ink[:, x0:x1]
        ys, xs = np.nonzero(m)
        # trim stray ingredients: keep the central 96 % of the mass
        xl, xr = np.percentile(xs, [2, 98]); yt, yb = np.percentile(ys, [2, 98])
        res[k] = [round(float((x0 + (xl + xr) / 2) / w), 4), round(float(((yt + yb) / 2) / h), 4), round(float((xr - xl) / w), 4)]
    return res


def product_rows(a, thr=28):
    """top/bottom (fractions) of the containers in a frame: rows with substantial non-white mass"""
    ink = (255 - a.min(2)) > thr
    rows = ink.sum(1).astype(float)
    big = np.nonzero(rows > rows.max() * 0.12)[0]
    h = a.shape[0]
    return max(0.0, (big[0] - 0.03 * h) / h), min(1.0, (big[-1] + 0.03 * h) / h)


def build_mobile():
    """mobile: the approved portrait hero still (M01) + a lighter copy of the SAME landscape sequence
    (every 2nd frame = 12 fps, 720 px wide, full frame: no crop, no stretch, both containers always whole)"""
    out = PUB / "mobile"; out.mkdir(parents=True, exist_ok=True)
    for old in ("m01-hero.webp", "m02-overhead.webp", "m03-sealed.webp", "m04-landing.webp"):
        (out / old).unlink(missing_ok=True)
    total = 0
    # hero still: M01 cropped to its content
    a = load(REF / "M01.png"); a = whiten(a, border_white(a))
    m1 = Image.fromarray(a.astype(np.uint8)); m1 = m1.resize((900, round(m1.height * 900 / m1.width)), Image.LANCZOS)
    ink = (255 - np.asarray(m1).min(2)) > 28; ys, xs = np.nonzero(ink); H1, W1 = ink.shape
    a0, a1 = np.percentile(xs, [0.5, 99.5]); b0, b1 = np.percentile(ys, [0.5, 99.5])
    c = (int(max(0, a0 - .02 * W1)), int(max(0, b0 - .02 * H1)), int(min(W1, a1 + .02 * W1)), int(min(H1, b1 + .02 * H1)))
    hero = m1.crop(c); hero.save(out / "hero.webp", "WEBP", quality=82, method=6); total += (out / "hero.webp").stat().st_size
    dman = json.loads((PUB / "desktop" / "manifest.json").read_text())
    segs, W, H = [], 720, 405
    written = {}
    for sg in dman["segments"]:
        n, st = sg["count"], sg.get("start", 1)
        idx = list(range(st, st + n, 2))
        if idx[-1] != st + n - 1: idx.append(st + n - 1)
        folder = Path(sg["pattern"]).parent.name
        d = out / "frames" / folder; d.mkdir(parents=True, exist_ok=True)
        if folder not in written:
            for f in d.glob("*.webp"): f.unlink()
            written[folder] = 0
        k0 = written[folder] + 1
        for k, i in enumerate(idx, k0):
            im = Image.open(PUB / "desktop" / sg["pattern"].replace("{####}", f"{i:04d}")).convert("RGB").resize((W, H), Image.LANCZOS)
            im.save(d / f"{k:04d}.webp", "WEBP", quality=66, method=6); total += (d / f"{k:04d}.webp").stat().st_size
        written[folder] = k0 + len(idx) - 1
        segs.append({**sg, "start": k0, "count": len(idx), "scroll": {**SCROLL_M, **SCROLL_C1_M}[sg["id"]]})
        print("mobile frames", sg["id"], len(idx))
    lc = dman["landingCrop"]
    last = Image.open(out / "frames" / Path(segs[-1]["pattern"]).parent.name / f"{segs[-1]['start'] + segs[-1]['count'] - 1:04d}.webp")
    last.crop((int(lc[0] * W), int(lc[1] * H), int(lc[2] * W), int(lc[3] * H))).save(out / "landing.webp", "WEBP", quality=80, method=6)
    total += (out / "landing.webp").stat().st_size
    man = {"version": 2, "width": W, "height": H, "fit": "contain", "blend": "multiply", "segments": segs,
           "landing": dman["landing"], "landingCrop": lc, "pair": PAIR_FRAME1,
           "intro": {"src": "hero.webp", "width": hero.width, "height": hero.height, "pair": PAIR_M01},
           "cacheFrames": 40, "maxCanvasWidth": 1400, "bytes": total}
    (out / "manifest.json").write_text(json.dumps(man, indent=2))
    print(f"mobile: {sum(s['count'] for s in segs)} frames + hero/landing, {total/1e6:.1f} MB")


if __name__ == "__main__":
    main()
