/* =====================================================================
   Hero → Section 1: ONE short, scroll-driven scene (no library).
   ---------------------------------------------------------------------
   startCineTrack(trackEl) loads the manifest for this screen (desktop: the
   three Google Flow clips at 24 fps; mobile: the same clips at 12 fps plus
   the approved portrait hero still). The two sections stay two sections:
   while the track scrolls past, the scene is pinned and ONE canvas carries
   the containers from the hero artwork slot to Section 1's product stage.
   Scroll position is the only clock (no autoplay); a light damping makes a
   wheel step glide and stop. Scrolling up plays everything backwards.

   Travel (scroll distance while pinned): 1.8 × scene height on desktop,
   1.25 × on phones. Timeline (fractions of that travel):
     0–.30   hero copy scrolls up and fades; containers move to the centre
     .12–.26 Section 1 heading rises in (overlaps the hero copy: never a gap)
     0–.45   clip 1: camera turns to overhead        (mobile: still → clip 1 at .20–.30)
     .45–.70 clip 2: lids close; product names appear (.50–.64)
     .70–.95 clip 3: camera returns, containers land on Section 1's stage
     .80–.95 sizes, prices, Add to Cart, Request a Quote appear
   At 100 % the scene is exactly the static Section 1 and the page simply
   scrolls on to the next section.

   Missing assets, reduced motion (when respected) or a screen too short for
   Section 1 → nothing is pinned and the complete static layout stays.
   ===================================================================== */
import { REDUCE } from "../../data.js";
import { FrameSequence, onFirstUse } from "./FrameSequence.js";
import { frameAt, loadManifest, MOBILE_MQ, variantFor } from "./manifest.js";

export const CINE = (window.CINE = { on: false, variant: null, state: null });

const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => cl((p - a) / (b - a));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const soft = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpR = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
/* largest rect of aspect `ar` (w/h) inside box, centred */
const contain = (ar, b) => { const w = Math.min(b.w, b.h * ar), h = w / ar; return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }; };
/* full-image rect such that its crop window [x0,y0,x1,y1] (fractions) is contain-ed in box */
const cropInto = (iw, ih, c, box) => {
  const cw = (c[2] - c[0]) * iw, ch = (c[3] - c[1]) * ih, r = contain(cw / ch, box), s = r.w / cw;
  return { x: r.x - c[0] * iw * s, y: r.y - c[1] * ih * s, w: iw * s, h: ih * s };
};
/* rect for image B so that its container pair coincides (centre + size) with image A's pair drawn at rect a */
const alignPair = (a, pa, bAr, pb) => {
  const w = (a.w * pa[2]) / pb[2], h = w / bAr;
  return { x: a.x + a.w * pa[0] - w * pb[0], y: a.y + a.h * pa[1] - h * pb[1], w, h };
};

const TRAVEL = { desktop: 1.8, mobile: 1.25 };   /* × pinned scene height */

export function startCineTrack(track) {
  if (!track) return () => {};
  const settled = () => track.classList.remove("cine-first");   /* the plain layout, or the scene, takes over from the first screen */
  const $ = s => track.querySelector(s), $$ = s => [...track.querySelectorAll(s)];
  const scene = $(".cine-scene"), canvas = $(".cine-canvas"), heroCopy = $(".hz-copy"), cue = $(".hz-cue");
  const heroSlot = $(".hz-art"), stage = $(".sx-stage"), s1Head = $(".sx-head");
  const labels = $$(".sx-card > .sx-info:not(.sx-buy)"), buys = $$(".sx-buy"), cards = $$(".sx-card");
  const offs = [], on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
  let ren = null, man = null, raf = 0, variant = null, alive = true, geo = null, q = 0, last = 0, gen = 0, sized = null, used = false;

  const wanted = () => alive && !REDUCE() && innerHeight >= 500;
  const hdr = () => parseFloat(getComputedStyle(scene).top) || 0;

  /* track length = pinned scene + travel, in px (not vh): phone address-bar changes don't move the animation */
  function size() {
    const sh = scene.offsetHeight, key = innerWidth + "x" + sh;
    if (sized && sized.w === innerWidth && Math.abs(sized.h - sh) < 150) return;
    sized = { w: innerWidth, h: sh, key };
    track.style.height = Math.round(sh * (1 + TRAVEL[variant])) + "px";
  }
  const span = () => {
    const top = track.getBoundingClientRect().top + scrollY, start = Math.max(0, top - hdr());
    return { start, len: top + track.offsetHeight - scene.offsetHeight - hdr() - start };
  };
  const progress = () => { const { start, len } = span(); return len > 0 ? cl((scrollY - start) / len) : 0; };

  const headLines = [...s1Head.children];
  const parts = cards.map(c => ({
    block: c.querySelector(".sx-info:not(.sx-buy)"), buy: c.querySelector(".sx-buy"),
    title: c.querySelector("h3"), sub: c.querySelector(".sx-sub"), desc: c.querySelector(".sx-desc"),
    chips: [...c.querySelectorAll(".sx-caps button")], price: c.querySelector(".sx-price"),
    add: c.querySelector(".sx-add"), quote: c.querySelector(".sx-quote"),
  }));
  const moved = [...headLines, ...parts.flatMap(c => [c.title, c.sub, c.desc, ...c.chips, c.price, c.add, c.quote])].filter(Boolean);
  /* one element of Section 1: opacity + slide + scale; not clickable until it is mostly in */
  const move = (el, o, dx = 0, dy = 0, sc = 1) => {
    if (!el) return;
    el.style.opacity = o.toFixed(3);
    el.style.transform = dx || dy || sc !== 1 ? `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${sc.toFixed(3)})` : "";
    el.style.visibility = o < 0.01 ? "hidden" : "visible";
    el.style.pointerEvents = o < 0.6 ? "none" : "";
  };
  const fade = (el, o, dy = 0) => {
    if (!el) return;
    el._dy = dy;
    el.style.opacity = o.toFixed(3);
    el.style.transform = dy ? `translate3d(0,${dy.toFixed(1)}px,0)` : "";
    el.style.visibility = o < 0.01 ? "hidden" : "visible";
    el.style.pointerEvents = o < 0.6 ? "none" : "";
  };

  /* Section 1 inside the pinned scene. Desktop: the product stage takes exactly the height that is left
     (the card row is 1.04 x the stage width in CSS, so each label sits under its container at any size);
     very short screens drop the one-line descriptions first. Returns false when nothing fits → static layout. */
  function fitLayout() {
    const sxIn = $(".sx-in"), grid = $(".sx-grid"), sx = $(".sx");
    const used = () => {
      const kids = [...sxIn.children], gap = parseFloat(getComputedStyle(sxIn).rowGap) || 0, cs = getComputedStyle(sx);
      return kids.reduce((a, k) => a + k.offsetHeight, 0) + gap * (kids.length - 1) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    };
    const setW = w => [stage, grid].forEach(e => (w ? e.style.setProperty("--sxw", w.toFixed(1) + "px") : e.style.removeProperty("--sxw")));
    track.classList.remove("cine-compact");
    setW(0);
    if (variant !== "desktop") return used() <= scene.clientHeight + 2;
    const H = scene.clientHeight, maxW = Math.min(860, scene.clientWidth * 0.9);
    /* largest stage width whose whole Section 1 still fits (card wrapping makes height step, so search, don't solve) */
    const solve = () => { for (let w = maxW; w >= 380; w -= 8) { setW(w); if (used() <= H) return w; } return 0; };
    if (solve() < 600) { track.classList.add("cine-compact"); if (!solve()) setW(380); }
    return used() <= H + 2;
  }

  /* layout rectangles in scene coordinates (CSS px), ignoring our own transforms */
  function measure() {
    const sr = scene.getBoundingClientRect(), W = sr.width, H = sr.height;
    const rel = el => { const r = el.getBoundingClientRect(); return { x: r.left - sr.left, y: r.top - sr.top - (el._dy || 0), w: r.width, h: r.height }; };
    const hs = rel(heroSlot), st = rel(stage), hd = rel(s1Head);
    const headB = hd.y + hd.h + 6;
    const labelTop = Math.min(...labels.map(l => rel(l).y));
    const cardTop = Math.min(...cards.map(c => rel(c).y));
    const fw = man.width, fh = man.height, ar = fw / fh, mob = variant === "mobile";
    /* R1a: products large and centred below the Section 1 heading */
    let R1a = contain(ar, { x: W * 0.03, y: headB, w: W * 0.94, h: H - headB - 10 });
    /* R1b: just above the product names (they appear underneath it during the lid close).
       Phones: 104 % of the width — the widest clip frame still keeps both containers whole at that size */
    const R1b = mob ? contain(ar, { x: -W * 0.02, y: headB, w: W * 1.04, h: cardTop - headB })
      : contain(ar, { x: W * 0.02, y: headB, w: W * 0.96, h: labelTop + 20 - headB });
    if (mob) R1a = R1b;                                           /* phones: products go straight to their place above the cards */
    const R2 = cropInto(fw, fh, man.landingCrop, st);            /* = the static Section 1 image, exactly */
    if (mob) {
      const g = { R1a, R1b, R2, H };
      if (man.intro && man.pair) {
        const I = man.intro, iar = I.width / I.height;
        g.I0 = contain(iar, hs);                                  /* = the static mobile hero image, exactly */
        g.Ih = alignPair(R1a, man.pair, iar, I.pair);            /* still scaled/placed so its pair matches frame 1's */
        g.iar = iar;
      }
      geo = g;
    } else {
      const R0 = contain(ar, hs);                                 /* = the static desktop hero image, exactly */
      if (R1a.w > R0.w * 1.3) { const c = { x: R1a.x + R1a.w / 2, y: R1a.y + R1a.h / 2 }, w = R0.w * 1.3, h = w / ar; R1a = { x: c.x - w / 2, y: c.y - h / 2, w, h }; }
      geo = { R0, R1a, R1b, R2, H };
    }
  }

  function render(p) {
    const g = geo, f = frameAt(man, p);
    const mid = p < 0.45 ? g.R1a : p < 0.7 ? lerpR(g.R1a, g.R1b, ease(seg(p, 0.45, 0.62))) : lerpR(g.R1b, g.R2, ease(seg(p, 0.7, 0.95)));
    if (variant === "desktop") {
      ren.render({ f, rect: p < 0.3 ? lerpR(g.R0, g.R1a, ease(seg(p, 0, 0.3))) : mid });
      return;
    }
    /* mobile: the portrait hero still glides into place and hands over to clip 1 once, with both
       container pairs superimposed (no repeated still-to-still dissolves, no fade to white) */
    const st = { f, rect: mid, mix: 1 };
    if (g.I0) {
      const t = ease(seg(p, 0, 0.22));
      st.introRect = p < 0.3 ? lerpR(g.I0, g.Ih, t) : alignPair(mid, man.pair, g.iar, man.intro.pair);
      st.mix = soft(seg(p, 0.215, 0.24));                       /* one short hand-over, soup container superimposed */
    }
    ren.render(st);
  }

  function paint(p) {
    if (!geo) measure();
    render(p);
    const mob = variant === "mobile", H = geo.H;
    /* hero copy scrolls up like page content and fades; Section 1 heading rises in behind it */
    const up = seg(p, 0, 0.28);
    /* desktop: the copy sits beside the heading's band, so it only lifts a little while fading;
       phones: copy and heading share the top of the screen, so the copy scrolls fully away first */
    fade(heroCopy, 1 - seg(p, mob ? 0.12 : 0.08, mob ? 0.26 : 0.24), -up * (mob ? heroCopy.offsetHeight + 40 : 40));
    fade(cue, 1 - seg(p, 0, 0.06));
    /* Section 1 is choreographed to the containers, beat by beat (all scroll-driven, all reversible):
         camera turns overhead  → heading, line by line
         overhead, food in view → product names slide in from their own container's side, then the sizes pop in
         lids close             → price, then the two buttons
         containers land        → the cards settle with them (a short counter-move that ends as they touch down) */
    const T = mob
      ? { h1: [0.19, 0.27], h2: [0.22, 0.3], ti: [0.24, 0.32], su: [0.27, 0.35], ch: [0.31, 0.45], pr: [0.44, 0.52], ad: [0.48, 0.56], qu: [0.52, 0.6] }
      : { h1: [0.12, 0.22], h2: [0.16, 0.26], ti: [0.45, 0.55], su: [0.5, 0.6], ch: [0.57, 0.71], pr: [0.7, 0.78], ad: [0.76, 0.86], qu: [0.8, 0.9] };
    const w = (r, d = 0) => soft(seg(p, r[0] + d, r[1] + d));
    s1Head._dy = 0; s1Head.style.opacity = "1"; s1Head.style.visibility = "visible"; s1Head.style.transform = "";
    headLines.forEach((el, i) => { const o = w(i ? T.h2 : T.h1); move(el, o, 0, (1 - o) * (mob ? H * 0.06 : 26), 0.96 + 0.04 * o); });
    scene.style.setProperty("--s1", seg(p, 0.1, 0.4).toFixed(3));
    scene.style.setProperty("--sxl", w(T.ti).toFixed(3));        /* the line between the two cards comes with the product names, never over the hero */
    const land = ease(seg(p, 0.7, 0.95)), settle = Math.sin(Math.PI * land) * (mob ? 10 : 14);   /* rises while the containers drop, 0 on touch-down */
    parts.forEach((c, k) => {
      const side = k ? 1 : -1, lag = k * 0.015;
      [c.block, c.buy].forEach(b => { b._dy = -settle; b.style.opacity = "1"; b.style.visibility = "visible"; b.style.transform = settle ? `translate3d(0,${(-settle).toFixed(1)}px,0)` : ""; });
      let o = w(T.ti, lag); move(c.title, o, side * (1 - o) * 28, (1 - o) * 10);
      o = w(T.su, lag); move(c.sub, o, side * (1 - o) * 20, 0);
      if (c.desc) { o = w(T.su, lag + 0.02); move(c.desc, o, 0, (1 - o) * 8); }
      const n = c.chips.length, step = (T.ch[1] - T.ch[0]) / (n + 2);
      c.chips.forEach((b, i) => { const t = soft(seg(p, T.ch[0] + lag + i * step, T.ch[0] + lag + (i + 3) * step)); move(b, t, 0, (1 - t) * 12, 0.8 + 0.2 * t); });
      o = w(T.pr, lag); move(c.price, o, 0, (1 - o) * 12);
      o = w(T.ad, lag); move(c.add, o, 0, (1 - o) * 16, 0.94 + 0.06 * o);
      o = w(T.qu, lag); move(c.quote, o, 0, (1 - o) * 16, 0.94 + 0.06 * o);
    });
    CINE.state = { p: +p.toFixed(4), frame: ren.want, variant };
  }

  /* light damping: the scene follows the scroll position and settles in ~0.3 s (no scroll hijacking) */
  function tick(now) {
    raf = 0;
    if (!CINE.on) return;
    const target = progress(), dt = Math.min(64, last ? now - last : 16); last = now;
    const k = 1 - Math.exp(-dt / 60);
    q = Math.abs(target - q) < 0.0005 ? target : q + (target - q) * k;
    paint(q);
    if (q !== target) raf = requestAnimationFrame(tick); else last = 0;
  }
  const kick = () => { if (CINE.on && !raf) raf = requestAnimationFrame(tick); };

  function clearInline() {
    [heroCopy, cue, s1Head, ...labels, ...buys, ...moved].forEach(el => { if (el) { el._dy = 0; el.style.opacity = ""; el.style.transform = ""; el.style.visibility = ""; el.style.pointerEvents = ""; } });
  }

  function disable() {
    CINE.on = false; cancelAnimationFrame(raf); raf = 0; geo = null; sized = null;
    track.classList.remove("cine-on", "cine-ready", "cine-compact"); delete track.dataset.variant;
    [stage, $(".sx-grid")].forEach(e => e.style.removeProperty("--sxw"));
    track.style.height = "";
    clearInline();
    if (ren) { ren.destroy(); ren = null; }
  }

  async function enable() {
    const my = ++gen;
    variant = variantFor();
    const m = await loadManifest(variant);
    if (my !== gen || !alive || !wanted() || variant !== variantFor()) return;
    settled();
    if (!m) { CINE.variant = variant + " (assets missing — static layout)"; return; }
    man = m; CINE.variant = variant;
    track.dataset.variant = variant;
    track.classList.add("cine-on");
    /* Section 1 must fit inside the pinned scene; otherwise keep the static layout (very short screens) */
    if (!fitLayout()) { disable(); CINE.variant = variant + " (screen too short — static layout)"; return; }
    size();
    const onReady = () => { if (my !== gen || !CINE.on) return; track.classList.add("cine-ready"); geo = null; q = progress(); paint(q); };
    ren = new FrameSequence(canvas, man, { onReady, prefetch: variant === "mobile" ? 2 : 3 });
    CINE.on = true;
    q = progress(); measure(); paint(q);
    if (used || q > 0) ren.start();                            /* q > 0: opened again half-way down */
  }

  function sync() {
    if (!wanted()) { if (track.classList.contains("cine-on")) disable(); return; }
    if (CINE.on && variant !== variantFor()) { disable(); enable(); return; }   /* rotation / resize across the breakpoint */
    if (!CINE.on) { enable(); return; }
    if (!fitLayout()) { disable(); CINE.variant = variant + " (screen too short — static layout)"; return; }
    size(); ren.resize(); geo = null; q = progress(); paint(q);
  }

  CINE.toEnd = () => { const { start, len } = span(); scrollTo({ top: start + len + 2, behavior: "instant" }); };

  on(window, "scroll", kick, { passive: true });
  offs.push(onFirstUse(() => { used = true; if (ren) ren.start(); }));
  let rt = 0;
  on(window, "resize", () => { clearTimeout(rt); rt = setTimeout(sync, 150); });
  on(matchMedia(MOBILE_MQ), "change", () => { clearTimeout(rt); rt = setTimeout(sync, 50); });
  on(matchMedia("(prefers-reduced-motion: reduce)"), "change", sync);
  if (document.fonts) document.fonts.ready.then(() => { if (CINE.on) { geo = null; paint(q); } });
  if (wanted()) enable(); else settled();

  return () => { alive = false; gen++; clearTimeout(rt); offs.forEach(f => f()); disable(); };
}
