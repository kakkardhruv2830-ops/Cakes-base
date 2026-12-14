import { useEffect, useRef, useState } from "react";
import { A, glideStrip, RANGE, replay, tabKey } from "../data.js";

/* 3 · THE RANGE — tabbed families.
   The families advance every 2.5 s on every screen size and loop from the last back to 01.
   Runs only while the section is on screen; touch, tap or focus pauses it for 8 s, and a
   mouse resting on it pauses it. Owner's choice: it runs, and stays smooth (glide, fade,
   progress line), even with reduced motion turned on — see the matching rule at the end of styles.css. */
export function Range() {
  const [idx, setIdx] = useState(0);
  const anim = useRef(false);
  const tl = useRef(null), box = useRef(null), img = useRef(null), tx = useRef(null);
  const pick = (i, a = true) => { anim.current = a; setIdx(i); };
  const r = RANGE[idx];

  /* after each change: replay the swap animation and keep the chosen tab in view */
  useEffect(() => {
    if (anim.current) { replay(img.current, "swap"); replay(tx.current, "swap"); }
    /* glide to the tab's own snap point (left edge + scroll-padding), so scroll-snap has nothing to correct afterwards */
    const strip = tl.current, t = strip.querySelectorAll('[role="tab"]')[idx];
    if (strip.scrollWidth > strip.clientWidth) {
      const pad = parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0;
      glideStrip(strip, strip.scrollLeft + t.getBoundingClientRect().left - strip.getBoundingClientRect().left - pad, true);
    }
  }, [idx]);

  /* autoplay */
  const idxRef = useRef(idx); idxRef.current = idx;
  useEffect(() => {
    const strip = tl.current, el = box.current, RT = 2500;
    let timer = 0, hold = 0, vis = false, paused = false, hover = false;
    const stop = () => { clearTimeout(timer); timer = 0; strip.classList.remove("auto"); };
    const start = () => {
      stop(); if (!vis || document.hidden || paused || hover) return;
      void strip.offsetWidth; strip.classList.add("auto");
      timer = setTimeout(() => { pick((idxRef.current + 1) % RANGE.length); start(); }, RT);
    };
    const pause = () => { paused = true; stop(); clearTimeout(hold); hold = setTimeout(() => { paused = false; start(); }, 8000); };
    const io = "IntersectionObserver" in window ? new IntersectionObserver(es => { vis = es[0].isIntersecting; start(); }, { threshold: 0.35 }) : null;
    io && io.observe(el);
    const evs = ["pointerdown", "touchstart", "focusin", "wheel"];
    evs.forEach(ev => el.addEventListener(ev, pause, { passive: true }));
    const enter = e => { if (e.pointerType === "mouse") { hover = true; stop(); } };
    const leave = e => { if (e.pointerType === "mouse") { hover = false; start(); } };
    el.addEventListener("pointerenter", enter); el.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", start);
    return () => {
      stop(); clearTimeout(hold); io && io.disconnect();
      evs.forEach(ev => el.removeEventListener(ev, pause));
      el.removeEventListener("pointerenter", enter); el.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", start);
    };
  }, []);

  return (
    <section className="sec" id="s-range" aria-labelledby="rgH" style={{ paddingTop: 24 }}>
      <div className="wrap">
        <div className="sec-t"><span className="kicker" data-rv="">The range</span><h2 className="hx" id="rgH" data-rv="">One supplier, <span className="it">five families.</span></h2></div>
        <div className="rng" data-rv="" ref={box}>
          <div className="rng-tabs" ref={tl} role="tablist" aria-label="Product families" onKeyDown={e => tabKey(e, RANGE.length, idx, i => pick(i))}>
            {RANGE.map((x, i) => (
              <button key={x.label} type="button" role="tab" id={`rt-${i}`} aria-controls="rngPanel" aria-selected={i === idx} tabIndex={i === idx ? 0 : -1}
                onClick={() => { if (i !== idx) pick(i); }}>
                <span className="num">0{i + 1}</span><span className="lb">{x.label}</span><span className="ar" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
          <div className="rng-panel" id="rngPanel" role="tabpanel" tabIndex={0} aria-labelledby={`rt-${idx}`} style={{ "--cbg": r.bg }}>
            <div className="rng-tx" ref={tx}>
              <span className="meta">{r.meta}</span>
              <strong>{r.label}</strong>
              <p>{r.desc}</p>
              <div className="thumbs">{r.thumbs.map(t => <span key={t}><img src={`${A}${t}.webp`} alt="" loading="lazy" /></span>)}</div>
              <a className="btn btn-p" href={r.href} style={{ marginTop: 6 }}>Shop {r.label.toLowerCase()} <span className="ar" aria-hidden="true">→</span></a>
            </div>
            <div className="rng-vis"><img ref={img} src={`${A}${r.img}.webp`} alt={r.label} width="900" height="663" /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
