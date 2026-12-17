/* Add-to-cart animation: a copy of the real product photo lifts, flies along a curve to the
   visible cart button, shrinks and fades into it; the cart then gives a small pulse.
   Web Animations API only (no library), fixed-position clone so nothing on the page moves,
   pointer-events none so it never blocks a tap, and the clone is always removed. */
const DUR = 760;

/* the product photo nearest to the pressed button: same card / product page / designer */
function photoNear(from) {
  if (!from) return null;
  if (from.tagName === "IMG") return from;
  const scopes = [".pc", ".pp", ".sx", ".cmp-d", ".ds", "article", "section"];
  for (const s of scopes) {
    const box = from.closest?.(s);
    const img = box && [...box.querySelectorAll("img")].find(i => i.offsetWidth > 40 && i.offsetHeight > 40 && i.complete && i.naturalWidth);
    if (img) return img;
  }
  /* the product page's mobile buy bar sits outside the product: use the page's main photo */
  return document.querySelector(".views>section.on .pp-gal img");
}

function visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

export function flyToCart(from, cartEl, reduce) {
  const pulse = () => { if (!cartEl) return; cartEl.classList.remove("bump"); void cartEl.offsetWidth; if (!reduce) cartEl.classList.add("bump"); };
  const img = photoNear(from);
  if (reduce || !img || !visible(cartEl) || !img.animate) { pulse(); return; }
  const a = img.getBoundingClientRect(), b = cartEl.getBoundingClientRect();
  /* the clone starts as a square crop of the photo, at most 140 px, centred on the photo */
  const size = Math.max(48, Math.min(140, a.width, a.height));
  const x0 = a.left + a.width / 2 - size / 2, y0 = a.top + a.height / 2 - size / 2;
  const x1 = b.left + b.width / 2 - size / 2, y1 = b.top + b.height / 2 - size / 2;
  const c = document.createElement("div");
  c.className = "fly-clone";
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = `left:${x0}px;top:${y0}px;width:${size}px;height:${size}px;background-image:url("${img.currentSrc || img.src}")`;
  document.body.appendChild(c);
  /* curved path: lift up first, then arc across and drop into the cart */
  const dx = x1 - x0, dy = y1 - y0, lift = Math.min(90, 40 + Math.abs(dx) * 0.08);
  const end = 22 / size;
  const frames = [
    { transform: "translate(0,0) scale(1)", opacity: 1, offset: 0 },
    { transform: `translate(0,-14px) scale(1.06)`, opacity: 1, offset: 0.12 },
    { transform: `translate(${dx * 0.35}px,${dy * 0.15 - lift}px) scale(.7)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx * 0.8}px,${dy * 0.7 - lift * 0.4}px) scale(${end * 1.8})`, opacity: 0.9, offset: 0.8 },
    { transform: `translate(${dx}px,${dy}px) scale(${end})`, opacity: 0, offset: 1 },
  ];
  const anim = c.animate(frames, { duration: DUR, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" });
  const done = () => { c.remove(); pulse(); };
  anim.onfinish = done; anim.oncancel = () => c.remove();
  setTimeout(() => c.isConnected && c.remove(), DUR + 400);   /* safety net */
}
