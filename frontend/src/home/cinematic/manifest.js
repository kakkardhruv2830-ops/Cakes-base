/* =====================================================================
   Container animation — asset manifest loader
   ---------------------------------------------------------------------
   public/assets/container-animation/desktop/manifest.json   frame sequence (landscape clips)
   public/assets/container-animation/mobile/manifest.json    the same clips, lighter (12 fps, 720 px) + the portrait hero still (intro)
   Both are written by tools/container-frames/build_sequence.py.
   Only the variant for the current screen is ever fetched.
   ===================================================================== */

export const ANIM_ROOT = "/assets/container-animation/";

/* phones and portrait tablets get the portrait variant */
export const MOBILE_MQ = "(max-width: 1023px)";
export const variantFor = () => (matchMedia(MOBILE_MQ).matches ? "mobile" : "desktop");

/* default scroll windows for the three clips (manifests normally carry their own) */
export const DEFAULT_WINDOWS = { "hero-focus": [0, 0.45], "overhead-seal": [0.45, 0.7], "product-landing": [0.7, 0.95] };

const cache = {};
export function loadManifest(variant) {
  if (!cache[variant]) {
    const base = ANIM_ROOT + variant + "/";
    cache[variant] = fetch(base + "manifest.json")
      .then(r => (r.ok && /json/.test(r.headers.get("content-type") || "") ? r.json() : null))
      .then(m => normalise(m, base))
      .catch(() => null);
  }
  return cache[variant];
}

const pad = (n, w) => String(n).padStart(w, "0");
const crop4 = c => (Array.isArray(c) && c.length === 4 ? c : [0, 0, 1, 1]);

export function normalise(m, base) {
  if (!m) return null;
  if (!Array.isArray(m.segments) || !m.width || !m.height) return null;
  const frames = [], spans = [];
  for (const s of m.segments) {
    const count = s.count | 0;
    if (!s.id || count < 1 || !s.pattern) return null;
    const win = s.scroll || DEFAULT_WINDOWS[s.id];
    if (!win) return null;
    const first = frames.length, start = s.start ?? 1;
    for (let i = 0; i < count; i++) frames.push(base + s.pattern.replace(/\{(#+)\}/, (_, h) => pad(start + i, h.length)));
    spans.push({ id: s.id, from: win[0], to: win[1], first, last: frames.length - 1 });
  }
  spans.sort((a, b) => a.from - b.from);
  return {
    base, width: m.width, height: m.height, frames, spans,
    poster: m.poster ? base + m.poster : null,
    landingCrop: crop4(m.landingCrop),
    /* container pair in frame 1 and in the intro still: [centre x, centre y, container width] as fractions */
    pair: Array.isArray(m.pair) && m.pair.length === 3 ? m.pair : null,
    intro: m.intro && m.intro.src && m.intro.width && m.intro.height && Array.isArray(m.intro.pair)
      ? { url: base + m.intro.src, width: m.intro.width, height: m.intro.height, pair: m.intro.pair } : null,
    cache: Math.max(12, Math.min(120, m.cacheFrames || 48)),
    maxCanvas: m.maxCanvasWidth || 2200,
  };
}

/* scroll progress (0–1) → fractional frame position in the flat frame list */
export function frameAt(man, p) {
  const { spans } = man;
  if (p <= spans[0].from) return spans[0].first;
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (p <= s.to) {
      const t = Math.max(0, Math.min(1, (p - s.from) / (s.to - s.from || 1)));
      return s.first + t * (s.last - s.first);
    }
    const nx = spans[i + 1];
    if (nx && p < nx.from) return s.last;
  }
  return spans[spans.length - 1].last;
}
