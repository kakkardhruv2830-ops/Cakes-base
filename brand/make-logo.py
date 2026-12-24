"""PAPYRON logo (owner, 24 Dec 2026): redrawn as vector from the owner's artwork.
Later the same day the owner chose the side-by-side layout (symbol, thin line, name, tagline "Bakery & Food Packaging Solutions")
with the same colours and lettering. No (R) sign: the name is not registered yet.
Run: python brand/make-logo.py   (needs Inkscape and Pillow; Century Gothic Bold is only used for the tagline outlines).
Writes the SVG masters here and the website images into frontend/public/assets/."""
import os, shutil, subprocess
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "frontend", "public", "assets")
INK = r"C:\Program Files\Inkscape\bin\inkscape.exe"
NAVY, TEAL, STAR = "#162540", "#5e9991", "#4c8c84"
pts = lambda a: " ".join(f"{x},{y}" for x, y in a)
poly = lambda a, c: f'<polygon points="{pts(a)}" fill="{c}"/>'
mir = lambda a: [(1362 - x, y) for x, y in a]
flap = [(70, 696), (268, 578), (648, 765), (456, 902)]; side = [(232, 822), (456, 941), (664, 794), (664, 1394), (232, 1152)]
star = [(681, 42), (734, 330), (698, 373), (741, 337), (965, 388), (741, 439), (698, 402), (734, 447), (681, 700), (628, 447), (664, 402), (621, 439), (397, 388), (621, 337), (664, 373), (628, 330)]
petals = "M326 567L494 521Q580 612 631 720ZM186 464Q325 435 452 499L283 547Z"
def emblem(n=NAVY, t=TEAL, s=STAR):
    return (poly(star, s) + poly(flap, t) + poly(mir(flap), t) + poly(side, n) + poly(mir(side), n)
            + f'<path d="{petals}" fill="{t}"/><path d="{petals}" fill="{t}" transform="matrix(-1 0 0 1 1362 0)"/>')
P = lambda x, r: f"M{x} 104H{r-64}a64 64 0 0 1 0 128H{x+29}V299H{x}ZM{x+29} 132V204H{r-64}a36 36 0 0 0 0-72Z"
def word(n=NAVY, t=STAR, light=TEAL):
    d = (P(46, 221) + P(623, 789) + P(1212, 1376) + "M289 299L404 99L429 145L413 174L403 158L323 299Z"
         "M896 104H934L999 193L1064 104H1101L1013 221V299H984V221Z"
         "M1789 299V104L1932 240V104H1959V302L1816 167V299Z M1488 201a101 101 0 1 0 202 0a101 101 0 1 0-202 0ZM1516 201a73 73 0 1 1 146 0a73 73 0 1 1-146 0Z")
    return (f'<path d="{d}" fill="{n}" fill-rule="evenodd"/><polygon points="1296,230 1331,226 1378,299 1343,299" fill="{n}"/>'
            f'<polygon points="441,171 514,299 484,299 427,196" fill="{t}"/><polygon points="405,231 445,299 366,299" fill="{light}"/>'
            f'<path d="M2016 36Q2020 79 2060 83Q2020 87 2016 130Q2012 87 1973 83Q2012 79 2016 36Z" fill="{t}"/>')
svg = lambda w, h, body: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'
# side by side, spaced as in the owner's artwork: symbol, thin line, name with the tagline exactly as wide as the name
wide = svg(2760, 615, f'<g transform="translate(6 6) scale(.44)"><g transform="translate(-61 -32)">{emblem()}</g></g><rect x="640" y="208" width="7" height="362" fill="{STAR}"/>'
    f'<g transform="translate(690 108)">{word()}<text x="1002" y="461" text-anchor="middle" textLength="1914" lengthAdjust="spacing" font-family="Century Gothic" font-weight="700" font-size="88" fill="{STAR}">BAKERY &amp; FOOD PACKAGING SOLUTIONS</text></g>')
FILES = {"papyron-logo": wide, "papyron-emblem": svg(1240, 1370, f'<g transform="translate(-61 -32)">{emblem()}</g>'),
         "papyron-emblem-black": svg(1240, 1370, f'<g transform="translate(-61 -32)">{emblem("#000", "#000", "#000")}</g>')}
def png(name, width):
    p = os.path.join(HERE, name + ".png"); subprocess.run([INK, os.path.join(HERE, name + ".svg"), "--export-type=png", f"--export-filename={p}", f"--export-width={width}"], check=True, capture_output=True); return Image.open(p).convert("RGBA")
def on(im, w, h, pad=0, bg=(0, 0, 0, 0)):
    c = Image.new("RGBA", (w, h), bg); a = im.copy(); a.thumbnail((w - 2 * pad, h - 2 * pad), Image.LANCZOS); c.alpha_composite(a, ((w - a.width) // 2, (h - a.height) // 2)); return c
if __name__ == "__main__":
    for n, s in FILES.items():
        p = os.path.join(HERE, n + ".svg"); open(p, "w", encoding="utf-8").write(s)
        if "<text" in s: subprocess.run([INK, p, "--export-type=svg", "--export-plain-svg", "--export-text-to-path", f"--export-filename={p}"], check=True, capture_output=True)
    # for dark backgrounds (footer, admin menu): the same logo, navy parts in white and the teal a little lighter
    dark = open(os.path.join(HERE, "papyron-logo.svg"), encoding="utf-8").read()
    for a, b in ((NAVY, "#ffffff"), (TEAL, "#7db5ad"), (STAR, "#7db5ad")): dark = dark.replace(a, b)
    for p in (os.path.join(HERE, "papyron-logo-dark-bg.svg"), os.path.join(OUT, "logo-dark-bg.svg")): open(p, "w", encoding="utf-8", newline="\n").write(dark)
    f, e = png("papyron-logo", 2760), png("papyron-emblem", 1240)
    a = lambda n: os.path.join(OUT, n)
    on(f, 1380, 308).save(a("logo.png"), optimize=True)
    for n in ("logo.webp", "auth/logo.webp"): on(f, 1100, 245).save(a(n), quality=92, method=6)
    on(f, 900, 201).quantize(128, method=Image.Quantize.FASTOCTREE).save(os.path.join(HERE, "..", "backend", "assets", "invoice-logo.png"), optimize=True)
    shutil.copyfile(os.path.join(HERE, "papyron-logo.svg"), a("logo-nav.svg"))
    on(e, 290, 320).save(a("logo-emblem.png"), optimize=True)
    on(e, 192, 192).save(a("favicon.png"), optimize=True)
    on(e, 180, 180, 22, (255, 255, 255, 255)).convert("RGB").save(a("apple-touch-icon.png"), optimize=True)
