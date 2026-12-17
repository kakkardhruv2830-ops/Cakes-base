#!/usr/bin/env python3
"""
Step 1b of the container-animation pipeline: corrects the extracted Google Flow frames before encoding.
(Pillow + NumPy + SciPy + scikit-image; no OpenCV/FFmpeg needed.)

    python tools/container-frames/correct_frames.py            # writes .work/fixed/<clip>/NNNN.png + .work/fixed/plan.json
    python tools/container-frames/correct_frames.py --sheets   # also writes before/after contact sheets to .work/sheets/

Reads .work/raw/<clip>/NNNN.png (from extract-server.mjs); the original videos and raw frames are never modified.

What it corrects (findings from a frame-by-frame review, see README.md):
  1. Backdrop. The clips' white backdrop is not white at the edges (vignette and floor shadow reach the
     border, 240–254). The site multiplies the canvas onto the section colour, so anything that is not
     exactly 255 at the frame border prints as a rectangle. Every frame gets a product mask (anything that
     is not near-white backdrop, holes filled, dilated); outside it, near-white is lifted to exactly 255
     through a soft knee (shadows near the products stay), and the outer 6 % of the frame fades to 255.
     No colour keying: the white container, transparent lids and steam are inside the mask and untouched.
  2. Food continuity in the overhead section. The approved keyframes themselves show three different
     salads (D01 hero, D02 open overhead, D03/D04 sealed + landing); the generator dissolves between them.
       - Clip 2, frames 152–172: an AI dissolve between two different shots (containers jump, garnish ghosts).
         Replaced by a pure camera move: the sealed landing food (clip 3 frame 1) warped from clip 2's
         framing to clip 3's.
       - Clip 2, sealed frames: the sealed landing food is composited in, aligned to the containers, keeping
         clip 2's own motion: out = clip3_f1 aligned + (frame − clip2_f151). The change from the overhead
         salad to the landing salad happens while the lids are milky/opaque (frames ~88–115), not in view.
  3. Clip 3, frames 95–102: short ghosting while the camera tilts; those frames are dropped (the tilt stays
     continuous at the next frame).
What it cannot correct (reported, not hidden): clip 1 frames ~68–102, where the camera turns from the
three-quarter hero view to overhead and the generator dissolves the hero salad (D01) into a different salad.
There is no consistent footage or 3-D model of the hero salad from above, so that turn keeps a dissolve;
the site gives it a short slice of scroll.
"""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
RAW = HERE / ".work" / "raw"
FIX = HERE / ".work" / "fixed"
SHEETS = HERE / ".work" / "sheets"
C1, C2, C3 = "01-hero-focus", "02-overhead-seal", "03-product-landing"

# ---- edit decisions (1-based raw frame numbers) ----
C2_SEALED_REF = 151                 # last clean sealed frame of clip 2 before its dissolve
C2_SWAP = (88, 116)                 # lids milky/opaque: the food change ramps in over these frames
C2_DROP = range(152, 193)           # dissolve + duplicate of clip 3's opening: replaced by the bridge
FULL_SWAP = (112, 122)              # lids sealed: from here clip 2 shows the landing frame, moved by clip 2's own camera
GARNISH_SWAP = (100, 106)           # loose garnish around the containers: short swap at the most opaque lid moment
CONTAINERS_C2 = [(385, 374, 238), (884, 360, 242)]   # soup, salad: centre x, y and rim radius in clip 2's sealed frame
BRIDGE_FRAMES = 14                  # camera move from clip 2's framing to clip 3's, same image throughout
C3_DROP = range(95, 103)            # tilt ghosting


def load(c, f):
    return np.asarray(Image.open(RAW / c / f"{f:04d}.png").convert("RGB"), dtype=np.float32)


def save(a, p):
    p.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8)).save(p, optimize=False, compress_level=1)


# ---------------------------------------------------------------- geometry
def sim_matrix(s, th, tx, ty):
    c, n = np.cos(th) * s, np.sin(th) * s
    return np.array([[c, -n, tx], [n, c, ty], [0, 0, 1.0]])


def warp(a, M, fill=255.0):
    """output(x) = a(M^-1 x): M maps source coords -> output coords (x, y order)"""
    Mi = np.linalg.inv(M)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    co = (Mi[0, 0], Mi[0, 1], Mi[0, 2], Mi[1, 0], Mi[1, 1], Mi[1, 2])
    f = int(fill)
    return np.asarray(im.transform(im.size, Image.AFFINE, co, resample=Image.BICUBIC, fillcolor=(f, f, f)), dtype=np.float32)


def warp_f(d, M):
    """warp a signed float image (difference) with zero fill"""
    Mi = np.linalg.inv(M)
    h, w = d.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    sx = Mi[0, 0] * xs + Mi[0, 1] * ys + Mi[0, 2]
    sy = Mi[1, 0] * xs + Mi[1, 1] * ys + Mi[1, 2]
    return np.stack([ndi.map_coordinates(d[..., k], [sy, sx], order=1, mode="constant", cval=0.0) for k in range(3)], -1)


def grad(a):
    g = a.mean(2)
    g = ndi.gaussian_filter(g, 1.5)
    return np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1))


def register_similarity(src, dst, guess, scale=0.25):
    """refine a similarity (s, th, tx, ty) so that warp(src) matches dst on edge structure (container rims, lid rings)"""
    S = lambda a: np.asarray(Image.fromarray(a.astype(np.uint8)).resize((int(a.shape[1] * scale), int(a.shape[0] * scale)), Image.BILINEAR), dtype=np.float32)
    s_src, s_dst = S(src), S(dst)
    gd = grad(s_dst); gd /= gd.mean() + 1e-6
    def score(p):
        s, th, tx, ty = p
        M = sim_matrix(s, th, tx * scale, ty * scale)
        g = grad(warp(s_src, M)); g /= g.mean() + 1e-6
        return float(np.abs(g - gd).mean())
    best = (score(guess), tuple(guess))
    for step in [(0.02, 0.02, 12, 12), (0.008, 0.008, 4, 4), (0.003, 0.003, 1.5, 1.5)]:
        improved = True
        while improved:
            improved = False
            for i in range(4):
                for sgn in (-1, 1):
                    p = list(best[1]); p[i] += sgn * step[i]
                    v = score(p)
                    if v < best[0] - 1e-5:
                        best = (v, tuple(p)); improved = True
    return best[1], best[0]


def sim_from_pairs(a0, a1, b0, b1):
    """similarity mapping points a0->b0, a1->b1 (x, y)"""
    va, vb = np.subtract(a1, a0), np.subtract(b1, b0)
    s = np.hypot(*vb) / np.hypot(*va)
    th = np.arctan2(vb[1], vb[0]) - np.arctan2(va[1], va[0])
    c, n = np.cos(th) * s, np.sin(th) * s
    tx = b0[0] - (c * a0[0] - n * a0[1]); ty = b0[1] - (n * a0[0] + c * a0[1])
    return s, th, tx, ty


def interp_sim(p, t):
    """interpolate between similarity params p and identity (t = 0 -> p, 1 -> identity)"""
    s, th, tx, ty = p
    return (s + (1 - s) * t, th * (1 - t), tx * (1 - t), ty * (1 - t))


# ---------------------------------------------------------------- backdrop
def clean_backdrop(a, edge=0.06):
    """lift the backdrop to exactly 255 away from the products; fade the outer frame border to 255"""
    h, w, _ = a.shape
    lo = a.min(2)
    sat = a.max(2) - lo
    ink = (lo < 236) | (sat > 18)                     # anything that is not near-white neutral backdrop
    small = ink[::4, ::4]
    small = ndi.binary_closing(small, iterations=3)
    small = ndi.binary_fill_holes(small)
    small = ndi.binary_opening(small, iterations=1)
    dist = ndi.distance_transform_edt(~small) * 4      # px from the nearest product/ingredient
    dist = np.asarray(Image.fromarray(np.clip(dist, 0, 255).astype(np.uint8)).resize((w, h), Image.BILINEAR), dtype=np.float32)
    far = np.clip((dist - 10) / 70, 0, 1)              # 0 at the products ... 1 from 80 px away (soft shadows fade out there)
    far = far * far * (3 - 2 * far)
    # soft knee towards white, stronger the further from a product
    knee = lambda v, k0: np.where(v < k0, v, k0 + (v - k0) * (255 - k0) / max(1, (250 - k0)))
    lifted = np.clip(knee(a, 228.0), 0, 255)
    out = a + (np.maximum(lifted, a) - a) * far[..., None]
    out = np.where(out > 251.5, 255.0, out) * far[..., None] + out * (1 - far[..., None])
    # outer border fade (also fades ingredients the camera cut off at the frame edge)
    yy = np.minimum(np.arange(h), np.arange(h)[::-1])[:, None] / (h * edge)
    xx = np.minimum(np.arange(w), np.arange(w)[::-1])[None, :] / (w * edge)
    e = np.clip(np.minimum(yy, xx), 0, 1); e = e * e * (3 - 2 * e)
    return out * e[..., None] + 255.0 * (1 - e[..., None])


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheets", action="store_true")
    ap.add_argument("--only", choices=[C1, C2, C3])
    args = ap.parse_args()
    plan = {"clips": {}, "notes": []}

    # 1. align the sealed landing food (clip 3 frame 1) onto clip 2's sealed frame
    R = load(C2, C2_SEALED_REF)
    B = load(C3, 1)
    # container centres read off the two frames (x, y px), refined on rim/lid edges below
    g = sim_from_pairs((373, 360), (910, 332), (385, 374), (884, 360))
    P, err = register_similarity(B, R, g)
    W = sim_matrix(*P)
    plan["landing_food_to_clip2"] = {"scale": round(P[0], 4), "rot_deg": round(float(np.degrees(P[1])), 3), "tx": round(P[2], 1), "ty": round(P[3], 1), "edge_residual": round(err, 4)}
    print("clip3 f1 -> clip2 f151:", plan["landing_food_to_clip2"])
    Bc = clean_backdrop(B)                              # its own frame border must not show once it is scaled down
    WB = warp(Bc, W)
    D = WB - R                                          # what changes when the landing food replaces clip 2's food
    # the two containers (rims + lids) in clip 2's sealed framing: food is swapped under the milky lids,
    # the loose garnish around them in a short swap at the most opaque moment
    h, w_ = R.shape[:2]; yy, xx = np.mgrid[0:h, 0:w_].astype(np.float32)
    disc = np.zeros((h, w_), np.float32)
    for (cx, cy, r) in CONTAINERS_C2:
        disc = np.maximum(disc, np.clip((r + 14 - np.hypot(xx - cx, yy - cy)) / 16, 0, 1))
    satR = R.max(2) - R.min(2)

    # per-frame camera motion inside clip 2 (it zooms out slowly): similarity frame151 -> frame t
    from skimage.feature import ORB, match_descriptors
    from skimage.measure import ransac
    from skimage.transform import SimilarityTransform
    orb = ORB(n_keypoints=1500, fast_threshold=0.05)
    def feats(a):
        gg = np.asarray(Image.fromarray(a.astype(np.uint8)).convert("L").resize((640, 360)), dtype=np.float64) / 255
        orb.detect_and_extract(gg); return orb.keypoints.copy(), orb.descriptors.copy()
    kR, dR = feats(R)
    def motion(a):
        k, d = feats(a); m = match_descriptors(dR, d, cross_check=True, max_ratio=0.85)
        t, inl = ransac((kR[m[:, 0]][:, ::-1] * 2, k[m[:, 1]][:, ::-1] * 2), SimilarityTransform, min_samples=3, residual_threshold=2.5, max_trials=2000)
        return t.params, int(inl.sum())

    def write(clip, frames):
        d = FIX / clip
        if d.exists():
            for f in d.glob("*.png"): f.unlink()
        for i, a in enumerate(frames, 1):
            save(clean_backdrop(a), d / f"{i:04d}.png")
        return len(frames)

    # clip 1: unchanged content (the turn's dissolve cannot be repaired, see docstring)
    if args.only in (None, C1):
        fs = sorted((RAW / C1).glob("*.png"))
        d = FIX / C1; d.mkdir(parents=True, exist_ok=True)
        for f in d.glob("*.png"): f.unlink()
        for i, f in enumerate(fs, 1):
            save(clean_backdrop(np.asarray(Image.open(f).convert("RGB"), dtype=np.float32)), d / f"{i:04d}.png")
        plan["clips"][C1] = {"frames": len(fs), "source": "raw 1–%d" % len(fs), "food": "hero salad -> overhead salad dissolve at raw ~68–102 (not repairable)"}
        print(C1, len(fs))

    # clip 2: landing food composited in under the milky lids, then a camera-move bridge into clip 3
    if args.only in (None, C2):
        d = FIX / C2; d.mkdir(parents=True, exist_ok=True)
        for f in d.glob("*.png"): f.unlink()
        n = 0; regs = []
        for f in range(1, C2_SEALED_REF + 1):
            a = load(C2, f)
            w = np.clip((f - C2_SWAP[0]) / (C2_SWAP[1] - C2_SWAP[0]), 0, 1); w = w * w * (3 - 2 * w)
            wg = np.clip((f - GARNISH_SWAP[0]) / (GARNISH_SWAP[1] - GARNISH_SWAP[0]), 0, 1)
            if w > 0 or wg > 0:
                M, inl = motion(a) if f < C2_SEALED_REF else (np.eye(3), -1)
                regs.append((f, inl))
                # lid opacity: the milky lid removes colour saturation from the food under it
                # (F = food*(1-alpha) + fog*alpha), so the new food is shown under the same fog: out = F + (1-alpha)*(new-old)
                sR = warp_f(np.repeat(satR[..., None], 3, -1), M)[..., 0]
                sF = a.max(2) - a.min(2)
                alpha = np.where(sR > 40, np.clip(1 - sF / np.maximum(sR, 1), 0, 1), 0.0)
                alpha = ndi.gaussian_filter(alpha, 3)
                dk = warp_f(np.repeat(disc[..., None], 3, -1), M)[..., 0]
                weight = dk * w * (1 - alpha)
                a = a + weight[..., None] * warp_f(D, M)
                # loose garnish: replaced outright (adding a difference leaves faint outlines where the two
                # garnish layouts don't coincide); once the lids are sealed the whole frame is the landing
                # frame under clip 2's camera motion
                rep = np.maximum((1 - dk) * wg, np.clip((f - FULL_SWAP[0]) / (FULL_SWAP[1] - FULL_SWAP[0]), 0, 1))
                a = a * (1 - rep[..., None]) + warp(WB, M) * rep[..., None]
            n += 1; save(clean_backdrop(a), d / f"{n:04d}.png")
        for k in range(1, BRIDGE_FRAMES + 1):
            t = k / (BRIDGE_FRAMES + 1); t = t * t * (3 - 2 * t)
            n += 1; save(clean_backdrop(warp(Bc, sim_matrix(*interp_sim(P, t)))), d / f"{n:04d}.png")
        plan["clips"][C2] = {"frames": n, "source": f"raw 1–{C2_SEALED_REF} (landing food composited in over raw {C2_SWAP[0]}–{C2_SWAP[1]} and after) + {BRIDGE_FRAMES} bridge frames (clip 3 frame 1, camera move only)",
                             "dropped": f"raw {C2_DROP.start}–{C2_DROP.stop - 1}", "registration_inliers": regs[:: max(1, len(regs) // 8)]}
        print(C2, n)

    # clip 3: drop the short tilt ghosting
    if args.only in (None, C3):
        d = FIX / C3; d.mkdir(parents=True, exist_ok=True)
        for f in d.glob("*.png"): f.unlink()
        fs = [f for f in range(1, 193) if f not in C3_DROP]
        for i, f in enumerate(fs, 1):
            save(clean_backdrop(load(C3, f)), d / f"{i:04d}.png")
        plan["clips"][C3] = {"frames": len(fs), "dropped": f"raw {C3_DROP.start}–{C3_DROP.stop - 1}"}
        print(C3, len(fs))

    old = json.loads((FIX / "plan.json").read_text()) if (FIX / "plan.json").exists() else {}
    old.update({k: v for k, v in plan.items() if v}); old.setdefault("clips", {}).update(plan["clips"])
    (FIX / "plan.json").write_text(json.dumps(old, indent=2))
    if args.sheets: sheets()


def sheets(every=8, tw=240):
    from PIL import ImageDraw
    SHEETS.mkdir(parents=True, exist_ok=True)
    for c in (C1, C2, C3):
        fs = sorted((FIX / c).glob("*.png"))[::every]
        if not fs: continue
        th = round(tw * 720 / 1280); cols = 8; rows = (len(fs) + cols - 1) // cols
        sh = Image.new("RGB", (cols * tw, rows * th), "white"); dr = ImageDraw.Draw(sh)
        for i, f in enumerate(fs):
            x, y = i % cols * tw, i // cols * th
            sh.paste(Image.open(f).convert("RGB").resize((tw, th)), (x, y)); dr.text((x + 3, y + 3), f.stem, fill=(200, 0, 0))
        sh.save(SHEETS / f"fixed-{c}.jpg", quality=86)


if __name__ == "__main__":
    main()
