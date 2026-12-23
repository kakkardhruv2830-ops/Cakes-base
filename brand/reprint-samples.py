"""Homepage sample-print photos: swaps the old printed mark for the PAPYRON symbol (owner, 24 Dec 2026).
Only the print changes, never the base. Originals: D:/project1/backups/hawk-brand-2026-12-24/."""
import os, sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "frontend", "public", "assets"); SRC = sys.argv[1]
SPOTS = {"tilt-gold-round": ((512, 540, 583, 604), "#17120a"), "tilt-black-square": ((600, 580, 692, 668), "#c8a560"),
         "tilt-gold-handle": ((609, 586, 692, 668), "#17120a"), "tilt-gold-square": ((588, 618, 662, 686), "#17120a")}
em = Image.open(os.path.join(HERE, "papyron-emblem.png")).convert("RGBA").getchannel("A"); rng = np.random.default_rng(1)
for n, ((x0, y0, x1, y1), ink) in SPOTS.items():
    im = Image.open(os.path.join(SRC, n + ".webp")).convert("RGBA"); a = np.array(im).astype(float); rgb = a[..., :3]; lum = rgb.sum(2)
    box = np.zeros(lum.shape, bool); box[y0 - 4:y1 + 5, x0 - 4:x1 + 5] = True
    base = np.median(lum[y0 - 14:y0 - 4, x0:x1]); m = nd.binary_dilation((np.abs(lum - base) > 60) & box, iterations=3) & box
    soft = nd.gaussian_filter(rgb, (2, 2, 0)); fill = rgb.copy(); idx = nd.distance_transform_edt(m, return_distances=False, return_indices=True); fill[m] = soft[idx[0][m], idx[1][m]]
    for _ in range(600):
        for c in range(3):
            g = nd.uniform_filter(fill[..., c][y0 - 12:y1 + 13, x0 - 12:x1 + 13], 3); w = m[y0 - 12:y1 + 13, x0 - 12:x1 + 13]; fill[..., c][y0 - 12:y1 + 13, x0 - 12:x1 + 13][w] = g[w]
    grain = (rgb - soft)[y0 - 60:y0 - 60 + 40, x0:x0 + 40].std(); fill[m] += rng.normal(0, grain, (m.sum(), 1))
    a[..., :3] = np.clip(fill, 0, 255); out = Image.fromarray(a.astype("uint8"), "RGBA")
    h = int((y1 - y0) * 1.08); w = round(h * em.width / em.height); mark = em.resize((w, h), Image.LANCZOS); c = Image.new("RGBA", (w, h), ink); c.putalpha(mark.point(lambda v: int(v * .95)))
    out.alpha_composite(c, ((x0 + x1 - w) // 2, (y0 + y1 - h) // 2)); al = im.getchannel("A"); out.putalpha(al)
    out.save(os.path.join(OUT, n + ".webp"), quality=92, method=6)
