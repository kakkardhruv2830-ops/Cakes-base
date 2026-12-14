import { useEffect, useRef, useState } from "react";
import { byId, inr, tabKey } from "../data.js";
import { useStore } from "../store.jsx";
import { startScrollTrack } from "./scrollTrack.js";

const KR = byId("kraft-paper-container");
const KUSE = { "750 ml": "salads, rice & noodle bowls", "1250 ml": "full meals & sharing" };

/* 1+2 · HERO → NATURAL KRAFT: scroll-driven video track (static stack when motion is reduced) */
export function HeroKraft() {
  const { addToCart } = useStore();
  const [ci, setCi] = useState(0);
  const root = useRef(null);
  useEffect(() => startScrollTrack(root.current), []);
  const [s, oz] = KR.sizes[ci];

  return (
    <div className="scrolly" id="scrolly" ref={root}>
      <div className="scn" id="scn">
        <div className="hero" id="hero">
          <div className="wrap hero-in">
            <div className="copy">
              <span className="pill" style={{ "--i": 0 }}>Moulding paper &amp; board into masterpieces</span>
              <h1 style={{ "--i": 1 }}>Crafted for <span className="it">cakes,</span><br />packed for perfection.</h1>
              <p className="lead" style={{ "--i": 2 }}>Food-grade paper and board products for bakeries and food businesses — cake &amp; pastry bases, drum boards and paper containers.</p>
              <div className="cta-row" style={{ "--i": 3 }}>
                <a className="btn btn-p" href="#/products">Shop the range</a>
                <a className="btn btn-t" href="#/s/bulk">Ask about samples <span className="ar" aria-hidden="true">→</span></a>
              </div>
            </div>
            <div className="hero-vis">
              <div className="disc" aria-hidden="true" />
              <img src="assets/kraft-ever.webp" alt="Kraft paper containers with clear lids, stacked, with one container in front" width="784" height="541" fetchPriority="high" />
              <span className="tagp t1" style={{ "--i": 0 }}>Natural kraft paper</span>
              <span className="tagp t2" style={{ "--i": 1 }}>Clear lid</span>
              <span className="infoc" style={{ "--i": 2 }}><strong>750 ml · 1250 ml</strong><span>Salads, rice bowls, curries</span></span>
            </div>
            <div className="cue" aria-hidden="true"><span className="s-bob"><i /></span>Scroll to explore ↓</div>
          </div>
        </div>

        <section className="sec" id="s-kraft" aria-labelledby="krH">
          <div className="wrap kraft">
            <div className="k-media" data-rv="">
              <div className="k-box"><div><img src="assets/kraft-bowl-clear.webp" alt="Kraft paper container with a clear lid" width="702" height="517" loading="lazy" decoding="async" /></div></div>
              <canvas className="steam" aria-hidden="true" />
              <span className="badge">750 · 1250 ML</span>
              <div className="floatc"><span className="ck" aria-hidden="true">✓</span><span><strong>Made for delivery</strong><small>Comes with a clear lid</small></span></div>
            </div>
            <div className="k-tx">
              <span className="kicker" data-rv="">Kraft paper containers</span>
              <h2 className="hx" id="krH" data-rv="">Natural kraft.<br /><span className="it">Clear lid.</span></h2>
              <p className="lead" data-rv="">Natural brown kraft paper containers with clear lids — made for takeaway and delivery of salads, rice bowls, noodles and curries.</p>
              <span className="lbl" data-rv="">Capacity</span>
              <div className="seg" role="tablist" aria-label="Capacity" data-rv="" onKeyDown={e => tabKey(e, KR.sizes.length, ci, setCi)}>
                {KR.sizes.map(([z], i) => (
                  <button key={z} type="button" role="tab" id={`cap-${i}`} aria-controls="capCard" aria-selected={i === ci} tabIndex={i === ci ? 0 : -1}
                    onClick={() => setCi(i)}>{z.replace(" ", "")}</button>
                ))}
              </div>
              <div className="capc" id="capCard" role="tabpanel" data-rv="" aria-live="polite" aria-labelledby={`cap-${ci}`}>
                <span><strong>{s} <small className="oz">· approx. {oz}</small></strong><span className="use">Best for {KUSE[s]}</span></span>
                <span className="pr">From <span className="sample">SAMPLE</span><br /><b>{inr(KR.from)}</b> / piece</span>
              </div>
              <div className="tiles" data-rv="">
                <div className="tile"><span>MATERIAL</span><b>Kraft paper</b></div>
                <div className="tile"><span>LID</span><b>Clear lid</b></div>
                <div className="tile"><span>SIZES</span><b>750 · 1250 ml</b></div>
                <div className="tile"><span>LOGO PRINTING</span><b>On request</b></div>
              </div>
              <div className="two-btn" data-rv="">
                <button className="btn btn-p" type="button" onClick={() => addToCart({ id: KR.id, size: s, colour: "kraft", packs: 2 })}>Add {s} to cart</button>
                <a className="btn btn-o" href="#/s/bulk">Request a quote</a>
              </div>
            </div>
          </div>
        </section>
        <div className="stage" id="stage" aria-hidden="true">
          {[1, 2, 3].map(n => (
            <video key={n} muted playsInline webkit-playsinline="" preload="auto" disablePictureInPicture disableRemotePlayback="" tabIndex={-1} data-src={`assets/video/clip${n}.mp4`} />
          ))}
        </div>
      </div>
    </div>
  );
}
