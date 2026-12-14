import { useEffect, useRef, useState } from "react";
import { A, byId, CMP, defOf, REDUCE, replay, startQty, TILTS } from "../data.js";
import { useStore } from "../store.jsx";

/* 5 · KRAFT vs WHITE */
export function Compare() {
  const { addToCart } = useStore();
  const [k, setK] = useState("kraft");
  const img = useRef(null), first = useRef(true);
  const c = CMP[k];
  useEffect(() => { if (first.current) { first.current = false; return; } if (!REDUCE()) replay(img.current, "swap"); }, [k]);
  const add = () => { const p = byId(c.id), d = defOf(p); addToCart({ id: p.id, size: d.size, colour: d.colour, packs: startQty(p) }); };
  return (
    <section className="sec" id="s-compare" aria-labelledby="cpH" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="cmp" data-rv="">
          <div className="cmp-h">
            <h2 id="cpH">Kraft or white? <span className="it">Compare.</span></h2>
            <div className={`toggle${k === "white" ? " w" : ""}`} role="group" aria-label="Container type"><span className="th" aria-hidden="true" />
              {[["kraft", "Natural kraft"], ["white", "Clean white"]].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={v === k} onClick={() => setK(v)}>{l}</button>
              ))}
            </div>
          </div>
          <div className="cmp-b">
            <div className="cmp-img" style={{ "--cbg": c.bg }}><img ref={img} src={`${A}${c.img}.webp`} alt={c.name} width="702" height="517" loading="lazy" /></div>
            <div className="cmp-d" aria-live="polite">
              <strong>{c.name}</strong>
              <span className="r"><span>Sizes</span><strong>{c.sizes}</strong></span>
              <span className="r"><span>Lid</span><strong>{c.lid}</strong></span>
              <span className="r"><span>Best for</span><strong>{c.use}</strong></span>
              <span className="r"><span>Logo printing</span><strong>{c.logo}</strong></span>
              <div className="acts"><button className="btn btn-p" type="button" onClick={add}>Add {c.short} to cart</button><a className="link" href={`#/product/${c.id}`}>View product →</a></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* 6 · LOGO PRINTING — tilt cards; the logo shows by default, tap/click/Enter toggles it */
export function LogoPrint() {
  const hoverMQ = matchMedia("(hover:hover) and (pointer:fine)");
  const [fine, setFine] = useState(hoverMQ.matches);
  const [off, setOff] = useState({});
  useEffect(() => { const f = () => setFine(hoverMQ.matches); hoverMQ.addEventListener?.("change", f); return () => hoverMQ.removeEventListener?.("change", f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="logo-s sec" id="s-logo" aria-labelledby="lgH">
      <div className="wrap">
        <div className="logo-h">
          <h2 id="lgH" data-rv="">Your logo,<br /><span className="it">on every base.</span></h2>
          <div className="side" data-rv=""><p>MDF cake bases in gold, white, black and natural. Each one is shown with a logo printed on top — <span>{fine ? "click a base" : "tap a base"}</span> to see it plain.</p>
            <a className="btn btn-w" href="#/design/round-cake-base">Start a logo order</a></div>
        </div>
        <div className="tilts" data-rv="">
          {TILTS.map(([k, n, img]) => {
            const on = !off[k];
            return (
              <button key={k} type="button" className="tilt" aria-pressed={on} onClick={() => setOff({ ...off, [k]: on })}>
                <span className="b"><img src={`${A}${img}.webp`} alt="" loading="lazy" /><span className={`lgo k-${k}`}><i /></span></span>
                <strong>{n}</strong><small>{on ? "Hide logo" : "Show logo"}</small>
              </button>
            );
          })}
        </div>
        <p className="logo-note">Preview only — our own logo is shown as the example. Upload yours in the logo designer.</p>
      </div>
    </section>
  );
}
