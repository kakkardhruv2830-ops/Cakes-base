/* =====================================================================
   Canvas renderer for the container animation (one canvas, whole scene).
   - The first frames come with the page. The others are downloaded once the
     visitor does something (start(), called by cineTrack.js), in the
     background (compressed WebP blobs, a few at a time, in timeline order) so
     fast scrolling finds them ready; only frames near the one on screen are DECODED, into a bounded
     ImageBitmap cache (furthest evicted and closed).
   - The canvas is only cleared when something new is ready to draw: if the
     wanted frame isn't decoded yet the nearest decoded one is drawn, and
     before any frame exists the hero artwork is drawn. Never a blank canvas.
   - `intro` (mobile): the approved portrait hero still, drawn underneath and
     handed over to the frame sequence with `mix` (0 = still, 1 = frames).
   ===================================================================== */

async function getBlob(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(url);
  return r.blob();
}
async function toBitmap(blob) {
  if ("createImageBitmap" in window) return createImageBitmap(blob);
  const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); return img;
}
const close = b => b && b.close && b.close();
/* the first sign of a visitor: moving, touching, typing (the pincode) or scrolling. Returns a way to call it off. */
export function onFirstUse(then, on = window) {
  const evs = ["pointermove", "pointerdown", "touchstart", "wheel", "keydown", "scroll"], off = () => evs.forEach(e => on.removeEventListener(e, hit)), hit = () => { off(); then(); };
  evs.forEach(e => on.addEventListener(e, hit, { passive: true })); return off;
}

export class FrameSequence {
  constructor(canvas, man, { onReady, ahead = 14, behind = 5, prefetch = 3 } = {}) {
    this.cv = canvas; this.cx = canvas.getContext("2d", { alpha: true });
    this.man = man; this.n = man.frames.length; this.onReady = onReady;
    this.ahead = ahead; this.behind = behind; this.pre = prefetch;
    this.blob = new Map(); this.loading = new Map(); this.bmp = new Map(); this.decoding = new Set();
    this.want = 0; this.dir = 1; this.st = null; this.last = null; this.next = 0; this.active = 0; this.used = false;
    this.ready = false; this.dead = false; this.poster = null; this.intro = null;
    this.off = new AbortController();                       /* leaving the page stops what is still being downloaded */
    this.resize();
    const art = man.intro ? man.intro.url : man.poster;
    if (art) getBlob(art, this.off.signal).then(toBitmap).then(b => {
      if (this.dead) return close(b);
      if (man.intro) this.intro = b; else this.poster = b;
      this.setReady();
    }, () => {});
    this.window(0);
  }

  setReady() { if (this.ready) return; this.ready = true; this.onReady && this.onReady(); this.last = null; this.redraw(); this.prefetch(); }

  /* the visitor is here: fetch the whole sequence */
  start() { if (this.used) return; this.used = true; if (this.ready) this.prefetch(); }

  resize() {
    const r = this.cv.getBoundingClientRect(), phone = r.width < 768;
    const d = Math.min(devicePixelRatio || 1, phone ? 1.75 : 2);           /* capped DPR, lower on phones */
    const w = Math.max(1, Math.round(Math.min(r.width * d, this.man.maxCanvas)));
    this.k = w / Math.max(1, r.width);
    this.cv.width = w; this.cv.height = Math.max(1, Math.round(r.height * this.k));
    this.cx.imageSmoothingQuality = "high";
    this.last = null; this.redraw();
  }

  /* st = { f: fractional frame, rect, introRect?, mix? } — rects in CSS px of the canvas */
  render(st) {
    const i = Math.max(0, Math.min(this.n - 1, Math.round(st.f)));
    if (i !== this.want) { this.dir = i > this.want ? 1 : -1; this.want = i; this.window(i); }
    this.st = st; this.redraw();
  }

  window(i) {
    this.decode(i);
    for (let s = 1; s <= this.ahead; s++) this.decode(i + s * this.dir);
    for (let s = 1; s <= this.behind; s++) this.decode(i - s * this.dir);
  }

  blobOf(i) {
    if (this.blob.has(i)) return Promise.resolve(this.blob.get(i));
    if (!this.loading.has(i)) {
      const p = getBlob(this.man.frames[i], this.off.signal).then(b => { this.blob.set(i, b); this.loading.delete(i); return b; },
        e => { this.loading.delete(i); throw e; });
      this.loading.set(i, p);
    }
    return this.loading.get(i);
  }

  decode(i) {
    if (i < 0 || i >= this.n || this.bmp.has(i) || this.decoding.has(i)) return;
    this.decoding.add(i);
    const near = () => Math.abs(i - this.want) <= this.ahead + this.behind + 4;
    this.blobOf(i)
      .then(b => (near() && !this.dead ? toBitmap(b) : null))
      .then(bm => {
        this.decoding.delete(i);
        if (!bm) return;
        if (this.dead || !near()) return close(bm);
        this.bmp.set(i, bm); this.evict();
        if (!this.ready && !this.man.intro && !this.man.poster) this.setReady();
        this.last = null; this.redraw();
      }, () => this.decoding.delete(i));
  }

  /* background download of the whole sequence, in order, a few at a time (blobs only, no decoding) */
  prefetch() {
    while (this.used && !this.dead && this.active < this.pre && this.next < this.n) {
      const i = this.next++;
      if (this.blob.has(i) || this.loading.has(i)) continue;
      this.active++;
      this.blobOf(i).catch(() => {}).finally(() => { this.active--; this.prefetch(); });
    }
  }

  evict() {
    while (this.bmp.size > this.man.cache) {
      let worst = -1, wd = -1;
      for (const k of this.bmp.keys()) { const d = Math.abs(k - this.want); if (d > wd) { wd = d; worst = k; } }
      close(this.bmp.get(worst)); this.bmp.delete(worst);
    }
  }

  nearest(i) {
    if (this.bmp.has(i)) return i;
    for (let s = 1; s < this.n; s++) {
      if (this.bmp.has(i - s * this.dir)) return i - s * this.dir;   /* the frame we came from first */
      if (this.bmp.has(i + s * this.dir)) return i + s * this.dir;
    }
    return -1;
  }

  redraw() {
    const st = this.st;
    if (!st || this.dead) return;
    let fr = null, id = "p";
    if (this.want === 0 && this.poster) fr = this.poster;
    else { const k = this.nearest(this.want); if (k >= 0) { fr = this.bmp.get(k); id = k; } else fr = this.poster; }
    const intro = this.intro, mix = intro ? (st.mix ?? 1) : 1;
    const showIntro = intro && st.introRect && (mix < 1 || !fr);
    const showFrame = fr && mix > 0;
    if (!showIntro && !showFrame) return;                     /* nothing new ready: keep what is on screen */
    const r = st.rect, q = st.introRect || r;
    const key = [showIntro, showFrame && id, mix.toFixed(3), r.x, r.y, r.w, q.x, q.y, q.w].map(v => (typeof v === "number" ? v.toFixed(1) : v)).join("|");
    if (key === this.last) return;
    this.last = key;
    const cx = this.cx, k = this.k;
    cx.clearRect(0, 0, this.cv.width, this.cv.height);
    if (showIntro) cx.drawImage(intro, q.x * k, q.y * k, q.w * k, q.h * k);
    if (showFrame) {
      cx.globalAlpha = showIntro ? mix : 1;                  /* still stays opaque underneath: no dip to white */
      cx.drawImage(fr, r.x * k, r.y * k, r.w * k, r.h * k);
      this.feather(r, k);
      cx.globalAlpha = 1;
    }
  }

  /* the clips have ingredients cut off at their borders: fade the frame's outer edges to white (= the page
     colour, because the canvas is multiplied onto the scene) so no straight video edge is ever visible */
  feather(r, k) {
    const cx = this.cx, x = r.x * k, y = r.y * k, w = r.w * k, h = r.h * k, fx = w * 0.05, fy = h * 0.04;
    const strip = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const g = cx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
      cx.fillStyle = g; cx.fillRect(rx, ry, rw, rh);
    };
    strip(x, 0, x + fx, 0, x, y, fx, h);
    strip(x + w, 0, x + w - fx, 0, x + w - fx, y, fx, h);
    strip(0, y, 0, y + fy, x, y, w, fy);
    strip(0, y + h, 0, y + h - fy, x, y + h - fy, w, fy);
  }

  destroy() {
    this.dead = true; this.off.abort();
    this.bmp.forEach(close); this.bmp.clear(); this.blob.clear();
    close(this.poster); close(this.intro);
  }
}
