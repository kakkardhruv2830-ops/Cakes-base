import { useState } from "react";
import { byId, COLOURS, fixQty, imgOf, inr, LOGO_SPOT, perOf, startQty } from "../data.js";
import { BulkCall, qtyLabel, QtyPick } from "../components/ProductCard.jsx";
import { useStore } from "../store.jsx";

/* logo-base designer. Logo and text print in a fixed spot with a fixed size for each base
   (LOGO_SPOT in data.js, owner Dec 2026): bottom rim on round bases, bottom-right on square ones,
   on the handle/tab where there is one. They print in one ink: black on white, gold and natural
   boards, gold on black boards. Nothing is dragged or resized. */
const GOLD_INK = "#C9A646", BLACK_INK = "#15130F";
export const inkOf = colour => (colour === "black" ? GOLD_INK : BLACK_INK);

/* turn any uploaded logo into a one-colour print mask: light/white background drops out,
   everything else becomes solid ink (alpha kept for PNG/SVG transparency) */
function toMask(src) {
  return new Promise((ok, bad) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 800 / Math.max(im.naturalWidth || 800, im.naturalHeight || 800));
      const w = Math.max(1, Math.round((im.naturalWidth || 800) * k)), h = Math.max(1, Math.round((im.naturalHeight || 800) * k));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d"); x.drawImage(im, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h), px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const keep = lum < 200 ? 1 : Math.max(0, (255 - lum) / 55);
        px[i] = px[i + 1] = px[i + 2] = 0; px[i + 3] = Math.round(px[i + 3] * keep);
      }
      x.putImageData(d, 0, 0); ok({ url: c.toDataURL("image/png"), ar: w / h });
    };
    im.onerror = bad; im.src = src;
  });
}

function Designer({ p, onReset }) {
  const { addToCart, toast } = useStore();
  const avail = p.colours.filter(c => p.img[c]);
  const [size, setSize] = useState(p.sizes[p.sizes.length > 4 ? 3 : 0][0]);
  const [colour, setColour] = useState(avail[0]);
  const [qty, setQty] = useState(() => startQty(p));
  const [logo, setLogo] = useState(null);           /* { url, ar } one-colour mask */
  const [text, setText] = useState(null);           /* string or null */
  const spot = LOGO_SPOT[p.id] || { logo: { x: 0, y: 0, s: 30 }, text: { x: 0, y: .3, s: 40 } };
  const ink = inkOf(colour);

  const loadFile = f => {
    if (!f) return;
    if (f.size > 5e6) { toast("That file is over 5 MB."); return; }
    if (!/image\/(png|jpeg|svg\+xml)/.test(f.type)) { toast("Please use a PNG, JPG or SVG file."); return; }
    const rd = new FileReader();
    rd.onload = () => toMask(rd.result).then(setLogo, () => toast("Sorry, that image could not be read."));
    rd.readAsDataURL(f);
  };
  const place = d => ({ left: `${50 + d.x * 100}%`, top: `${50 + d.y * 100}%`, width: `${d.s}%`, transform: `translate(-50%,-50%) rotate(${d.r || 0}deg)` });
  /* text fits its fixed width: font size shrinks for longer text */
  const tFont = t => `${Math.min(spot.text.s * 0.2, spot.text.s / (0.6 * Math.max(t.length, 1)))}cqw`;
  const custom = !!(logo || text);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><a href={`#/product/${p.id}`}>← {p.name}</a></nav>
      <span className="kicker">Customization studio</span>
      <h1 className="pt" style={{ fontSize: "clamp(28px,7vw,48px)", marginTop: 10 }}>Print your logo on a {p.name.toLowerCase()}</h1>
      <p className="lead" style={{ marginTop: 8 }}>Upload your logo and add your bakery’s name. They print in a fixed spot, in {colour === "black" ? "gold on black boards" : "black on this board"}.</p>
      <div className="studio">
        <div className="canvas"><div className="bar"><span><b>Preview</b> · fixed print spot, {colour === "black" ? "gold" : "black"} ink</span><span>{size}</span></div>
          <div className="area" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); }}>
            <div className="bw"><img src={imgOf(p, colour)} alt={`${p.name} preview`} />
              {!custom && <div className="print spot" style={{ ...place(spot.logo), width: `${spot.logo.s + 4}%` }} />}
              {logo && <div className="item fix" role="img" aria-label="Your logo" style={{ ...place(spot.logo), aspectRatio: logo.ar,
                background: ink, WebkitMaskImage: `url(${logo.url})`, maskImage: `url(${logo.url})` }} />}
              {text && <div className="item fix" style={place(spot.text)}><span className="txt" style={{ color: ink, fontSize: tFont(text) }}>{text}</span></div>}
            </div>
          </div>
          <div className="tbar" role="toolbar" aria-label="Print items">
            <button type="button" disabled={!logo} onClick={() => setLogo(null)}>Remove logo</button>
            <button type="button" disabled={text == null} onClick={() => setText(null)}>Remove text</button>
          </div></div>
        <div>
          <div className="panel"><h2>1 · Board</h2><div className="two">
            <div><label className="l" htmlFor="dsS">Size</label>
              <select id="dsS" value={size} onChange={e => setSize(e.target.value)}>{p.sizes.map(([a, b]) => <option key={a} value={a}>{a}{b ? ` (${b})` : ""}</option>)}</select></div>
            <div><span className="l" style={{ display: "block", fontSize: 12.5, color: "var(--mut)", margin: "12px 0 6px" }}>Colour</span>
              <div className="cdots" role="group" aria-label="Board colour">
                {avail.map(c => <button key={c} type="button" aria-label={COLOURS[c].n} aria-pressed={c === colour} style={{ background: COLOURS[c].c }} onClick={() => setColour(c)} />)}
              </div></div></div></div>
          <div className="panel"><h2>2 · Logo &amp; text</h2>
            <div className="two"><label className="btn btn-o btn-sm" style={{ cursor: "pointer" }}>{logo ? "Change logo" : "Upload logo"}
              <input type="file" accept="image/png,image/jpeg,image/svg+xml" className="sr" onChange={e => { loadFile(e.target.files[0]); e.target.value = ""; }} /></label>
              <button className="btn btn-o btn-sm" type="button" disabled={text != null} onClick={() => setText("Your Bakery")}>Add text</button></div>
            <div hidden={text == null}><label className="l" htmlFor="txt">Text</label><input type="text" id="txt" maxLength={30} value={text ?? ""} onChange={e => setText(e.target.value)} /></div>
            <p className="hint">PNG, JPG or SVG · max 5 MB. The logo prints in one colour: black on white, gold and natural boards, gold on black. Position and size are fixed for this base.</p></div>
          <div className="panel"><h2>3 · Quantity</h2>
            <div className="buy" style={{ marginTop: 0, paddingTop: 0, border: 0 }}><div><small>{qtyLabel(p)}</small><QtyPick p={p} id="dq" value={qty} onChange={setQty} /></div>
              <div className="est"><small>From {inr(p.from)} / {perOf(p)} <span className="sample">SAMPLE</span></small><b>{inr(p.from * fixQty(p, qty))}</b></div></div>
            <BulkCall p={p} />
            <p className="hint">Printing charges are not included in this prototype.</p>
            <div className="two" style={{ marginTop: 14 }}>
              <button className="btn btn-p" type="button" onClick={() => addToCart({ id: p.id, size, colour, packs: fixQty(p, qty), custom })}>Add to cart</button>
              <button className="btn btn-o" type="button" onClick={onReset}>Reset</button></div></div>
        </div>
      </div>
    </>
  );
}

export function DesignView({ on, id, n }) {
  const [reset, setReset] = useState(0);
  let p = byId(id); if (!p || !p.logo) p = byId("round-cake-base");
  return (
    <section className={on ? "on" : undefined} id="v-design" aria-label="Logo base designer"><div className="page wrap">
      {on && <Designer key={`${p.id}-${n}-${reset}`} p={p} onReset={() => setReset(r => r + 1)} />}
    </div></section>
  );
}
