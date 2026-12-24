"""PAPYRON logo (owner, 24 Dec 2026): redrawn as vector from the owner's artwork, tagline "Bakery & Food Packaging".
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
def tag(c=STAR):
    return (f'<rect x="44" y="430" width="245" height="8" fill="{c}"/><rect x="1738" y="430" width="245" height="8" fill="{c}"/>'
            f'<text x="1013.5" y="459" text-anchor="middle" textLength="1370" lengthAdjust="spacing" font-family="Century Gothic" font-weight="700" font-size="65" letter-spacing="13.5" fill="{c}">BAKERY &amp; FOOD PACKAGING</text>')
svg = lambda w, h, body: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'
# full: emblem over name over tagline, spaced as in the owner's artwork (emblem 6x, word 4x of the original pixels)
full = svg(2100, 1460, f'<g transform="translate(560 -28) scale(.6667)">{emblem()}</g><g transform="translate(0 960)">{word()}{tag()}</g>')
FILES = {"papyron-logo": full, "papyron-emblem": svg(1240, 1370, f'<g transform="translate(-61 -32)">{emblem()}</g>'),
         "papyron-emblem-black": svg(1240, 1370, f'<g transform="translate(-61 -32)">{emblem("#000", "#000", "#000")}</g>'),
         # website header: symbol beside the name, with the tagline as wide as the name so it stays readable
         "papyron-header": svg(1380, 360, f'<g transform="translate(4 6) scale(.254)"><g transform="translate(-61 -32)">{emblem()}</g></g><g transform="translate(325 34) scale(.51)">{word()}'
            f'<text x="1000" y="480" text-anchor="middle" textLength="1910" lengthAdjust="spacing" font-family="Century Gothic" font-weight="700" font-size="112" fill="{STAR}">BAKERY &amp; FOOD PACKAGING</text></g>')}
def png(name, width):
    p = os.path.join(HERE, name + ".png"); subprocess.run([INK, os.path.join(HERE, name + ".svg"), "--export-type=png", f"--export-filename={p}", f"--export-width={width}"], check=True, capture_output=True); return Image.open(p).convert("RGBA")
def on(im, w, h, pad=0, bg=(0, 0, 0, 0)):
    c = Image.new("RGBA", (w, h), bg); a = im.copy(); a.thumbnail((w - 2 * pad, h - 2 * pad), Image.LANCZOS); c.alpha_composite(a, ((w - a.width) // 2, (h - a.height) // 2)); return c
if __name__ == "__main__":
    for n, s in FILES.items():
        p = os.path.join(HERE, n + ".svg"); open(p, "w", encoding="utf-8").write(s)
        if "<text" in s: subprocess.run([INK, p, "--export-type=svg", "--export-plain-svg", "--export-text-to-path", f"--export-filename={p}"], check=True, capture_output=True)
    f, e = png("papyron-logo", 2100), png("papyron-emblem", 1240)
    a = lambda n: os.path.join(OUT, n)
    on(f, 1254, 872).save(a("logo.png"), optimize=True)
    on(f, 720, 501).save(a("auth/logo.webp"), quality=92, method=6)
    on(f, 720, 501).save(a("logo.webp"), quality=92, method=6)
    shutil.copyfile(os.path.join(HERE, "papyron-header.svg"), a("logo-nav.svg"))
    on(e, 290, 320).save(a("logo-emblem.png"), optimize=True)
    on(e, 192, 192).save(a("favicon.png"), optimize=True)
    on(e, 180, 180, 22, (255, 255, 255, 255)).convert("RGB").save(a("apple-touch-icon.png"), optimize=True)
