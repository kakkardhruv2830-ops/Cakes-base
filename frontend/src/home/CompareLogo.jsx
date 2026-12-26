import { go } from "../nav.js";
import { useEffect, useRef, useState } from "react";
import { byId, CMP, defOf, pic, REDUCE, replay, startQty, TILTS } from "../data.js";
/* TILTS now uses photos with logos already printed — no overlay needed */
import { useStore } from "../store.jsx";

/* 5 · KRAFT vs WHITE */
export function Compare() {
  const { addToCart } = useStore();
  const [k, setK] = useState("kraft");
  const img = useRef(null), first = useRef(true);
  const c = CMP[k];
  useEffect(() => { if (first.current) { first.current = false; return; } if (!REDUCE()) replay(img.current, "swap"); }, [k]);
  const add = ev => { const p = byId(c.id); if (!p) { go("/products"); return; } const d = defOf(p); addToCart({ id: p.id, size: d.size, colour: d.colour, packs: startQty(p) }, ev?.currentTarget); };
  return (
    <section className="sec" id="s-compare" aria-labelledby="cpH" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="cmp" data-rv="">
          <div className="cmp-h">
            <h2 id="cpH">Kraft or white? <span className="it">Compare.</span></h2>
            <div className={`toggle${k === "white" ? " w" : ""}`} role="group" aria-label="Container type"><span className="th" aria-hidden="true" />
              {[["kraft", "Kraft"], ["white", "White"]].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={v === k} onClick={() => setK(v)}>{l}</button>
              ))}
            </div>
          </div>
          <div className="cmp-b">
            <div className="cmp-img" style={{ "--cbg": c.bg }}><img ref={img} {...pic(c.img, "(min-width:1024px) 460px, 86vw")} alt={c.name} style={c.zoom ? { scale: String(c.zoom) } : undefined} loading="lazy" /></div>
            <div className="cmp-d" aria-live="polite">
              <strong>{c.name}</strong>
              <span className="r"><span>Sizes</span><strong>{c.sizes}</strong></span>
              <span className="r"><span>Lid</span><strong>{c.lid}</strong></span>
              <span className="r"><span>Best for</span><strong>{c.use}</strong></span>
              <div className="acts"><button className="btn btn-p" type="button" onClick={add}>Add to cart</button><a className="link" href={`/products/${c.id}`}>View product →</a></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* 6 · LOGO PRINTING — product cards with logos already printed */
export function LogoPrint() {
  return (
    <section className="logo-s sec" id="s-logo" aria-labelledby="lgH">
      <div className="wrap">
        <div className="logo-h">
          <h2 id="lgH" data-rv="">Your logo,<br /><span className="it">on every base.</span></h2>
          <div className="side" data-rv=""><p>MDF cake bases in gold, white and black. Add your bakery's logo to any base — printed directly onto the surface.</p>
            <a className="btn btn-w" href="/design/round-cake-base">Start a logo order</a></div>
        </div>
        <div className="tilts" data-rv="">
          {TILTS.map(([k, n, img]) => (
            <a key={k} className="tilt" href={`/design/${k === "handle" ? "cake-base-with-thumb" : k.endsWith("-sq") ? "square-cake-base" : "round-cake-base"}`}>
              <span className="b"><img {...pic(img, "(min-width:1024px) 280px, 46vw")} alt={n} loading="lazy" /></span>
            </a>
          ))}
        </div>
        <p className="logo-note">Preview only — our own logo is shown as the example. Upload yours in the logo designer.</p>
      </div>
    </section>
  );
}
