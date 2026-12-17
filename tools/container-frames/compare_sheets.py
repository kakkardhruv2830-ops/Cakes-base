#!/usr/bin/env python3
"""
Before/after evidence for the frame corrections (writes JPEGs to the folder given, default .work/sheets/).

    python tools/container-frames/compare_sheets.py BEFORE_DIR [OUT_DIR]

BEFORE_DIR is a copy of public/assets/container-animation/ from before correct_frames.py was used.
  edges-*.jpg   frames multiplied onto Section 1's pale-green gradient exactly as the site's canvas does,
                inset so any frame border that is not pure white shows as a rectangle
  food-*.jpg    the salad/soup across the whole desktop sequence at regular steps (food continuity)
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
NOW = HERE.parents[1] / "frontend" / "public" / "assets" / "container-animation" / "desktop"


def frames(root):
    m = json.loads((root / "manifest.json").read_text())
    out = []
    for s in m["segments"]:
        st = s.get("start", 1)
        out += [root / s["pattern"].replace("{####}", f"{st + i:04d}") for i in range(s["count"])]
    return out


def on_green(p, W=1500, H=860):
    y = np.linspace(0, 1, H)[:, None]
    top, mid, bot = np.array([255, 255, 255.]), np.array([0xf2, 0xf7, 0xf2], float), np.array([0xee, 0xf4, 0xef], float)
    g = np.where(y < .55, top + (mid - top) * (y / .55), mid + (bot - mid) * ((y - .55) / .45))
    bg = np.repeat(g[:, None, :], W, 1).reshape(H, W, 3)
    f = np.asarray(Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS), dtype=np.float32)
    x0, y0 = (W - 1280) // 2, (H - 720) // 2
    bg[y0:y0 + 720, x0:x0 + 1280] *= f / 255
    return Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))


def main():
    before = Path(sys.argv[1]) / "desktop"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / ".work" / "sheets"
    out.mkdir(parents=True, exist_ok=True)
    fb, fa = frames(before), frames(NOW)
    # edges: same relative positions in both sequences
    for name, t in [("hero", 0.02), ("overhead", 0.42), ("sealed", 0.62), ("landing-mid", 0.8), ("landed", 1.0)]:
        a = on_green(fb[min(len(fb) - 1, int(t * (len(fb) - 1)))]); b = on_green(fa[min(len(fa) - 1, int(t * (len(fa) - 1)))])
        s = Image.new("RGB", (a.width, a.height * 2 + 40), "white"); d = ImageDraw.Draw(s)
        s.paste(a, (0, 40)); s.paste(b, (0, a.height + 40))
        d.text((10, 8), f"{name}: BEFORE (top) / AFTER (bottom) — frame multiplied onto the Section 1 background, inset to expose its edges", fill=(180, 0, 0))
        s.resize((s.width // 2, s.height // 2), Image.LANCZOS).save(out / f"edges-{name}.jpg", quality=88)
    # food continuity strips
    for label, fl in [("before", fb), ("after", fa)]:
        pick = fl[:: max(1, len(fl) // 40)]
        tw, th, cols = 240, 135, 8; rows = (len(pick) + cols - 1) // cols
        s = Image.new("RGB", (cols * tw, rows * th), "white"); d = ImageDraw.Draw(s)
        for i, p in enumerate(pick):
            x, y = i % cols * tw, i // cols * th
            try: s.paste(Image.open(p).convert("RGB").resize((tw, th)), (x, y))
            except OSError: pass
            d.text((x + 3, y + 3), f"{p.parent.name[:2]}/{p.stem}", fill=(200, 0, 0))
        s.save(out / f"food-{label}.jpg", quality=86)
    print("written to", out)


if __name__ == "__main__":
    main()
