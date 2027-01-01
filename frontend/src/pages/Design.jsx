/* Cake-base printing studio (owner, 21 Dec 2026). Round, square and round-with-thumb cake bases only.
   The customer uploads a logo (PNG, JPG, WebP, SVG, PDF, CDR) or types text; the server removes the
   background and makes a one-colour print mask. Ink follows the base: gold → black, white → black or
   gold (both shown side by side), black → gold. The print area is fixed: at most 1.75 × 1 in, smaller
   only where the thumb is smaller, at a fixed place on each shape (server: backend/src/artwork.js).
   Nothing is dragged, rotated or resized by hand. The design is kept in localStorage while the
   customer moves around the site, and saved on the server when it goes into the cart. */
import "@fontsource/poppins/400.css"; import "@fontsource/poppins/700.css";
import "@fontsource/montserrat/400.css"; import "@fontsource/montserrat/700.css";
import "@fontsource/playfair-display/400.css"; import "@fontsource/playfair-display/700.css";
import "@fontsource/cormorant-garamond/400.css"; import "@fontsource/cormorant-garamond/700.css";
import "@fontsource/cinzel/400.css"; import "@fontsource/cinzel/700.css";
import "@fontsource/great-vibes/400.css";
import "@fontsource/libre-baskerville/400.css"; import "@fontsource/libre-baskerville/700.css";
import "@fontsource/bodoni-moda/400.css"; import "@fontsource/bodoni-moda/700.css";
import "../design.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { byId, COLOURS, fixQty, gstText, inclText, inr, isReal, LOC, pic, src } from "../data.js";
import { BulkCall, qtyLabel, QtyPick } from "../components/ProductCard.jsx";
import { useDelivery, useLoc, useStore } from "../store.jsx";
import { api, apiUrl } from "../api.js";

export const SHAPES = [["round-cake-base", "Round"], ["square-cake-base", "Square"], ["cake-base-with-thumb", "Round with thumb"]];
const FONTS = [["Poppins", true], ["Montserrat", true], ["Playfair Display", true], ["Cormorant Garamond", true], ["Cinzel", true], ["Great Vibes", false], ["Libre Baskerville", true], ["Bodoni Moda", true]];
const INK = { BLACK: "Black", GOLD: "Metallic gold" };
const CASES = [["ORIGINAL", "As typed"], ["UPPER", "UPPERCASE"], ["LOWER", "lowercase"]];
const ACCEPT = ".png,.jpg,.jpeg,.webp,.svg,.pdf,.cdr,image/png,image/jpeg,image/webp,image/svg+xml,application/pdf";
const PXMM = 24;                                   /* text artwork resolution: 24 px per mm (about 610 dpi) */
const IN = 25.4, mmIn = mm => `${(mm / IN).toFixed(2).replace(/0$/, "")}″`;

/* ---------- config (bases, print positions, limits) ---------- */
let CFG = null, CFG_P = null;
const loadCfg = () => (CFG_P ??= api("customize/config").then(c => (CFG = c)).catch(e => { CFG_P = null; throw e; }));

/* ---------- the design kept while browsing ---------- */
const KEY = "sb-design";
const readSaved = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
const keep = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };

/* the artwork fitted into the print area, proportions kept (same rule as the server) */
export function fitBox(pl, ar) {
  if (!ar) return { wMm: pl.maxWmm, hMm: pl.maxHmm, bw: pl.bw, bh: pl.bh };
  const k = Math.min(pl.maxWmm / ar, pl.maxHmm);
  return { wMm: +(k * ar).toFixed(1), hMm: +k.toFixed(1), bw: pl.bw * (k * ar) / pl.maxWmm, bh: pl.bh * k / pl.maxHmm };
}
const caseOf = (s, c) => (c === "UPPER" ? s.toUpperCase() : c === "LOWER" ? s.toLowerCase() : s);

/* custom text drawn in its real font, scaled to fit the print area: returns the one-colour artwork
   (black on transparent), its proportions and the printed capital height in mm */
async function textArt({ text1, text2, font, bold, textCase }, maxW, maxH) {
  const lines = [text1, text2].map(s => caseOf((s || "").trim(), textCase)).filter(Boolean);
  if (!lines.length) return null;
  const wt = bold ? 700 : 400, fam = `"${font}"`, F = 200;
  try { await document.fonts.load(`${wt} ${F}px ${fam}`, lines.join(" ")); } catch { /* the browser falls back */ }
  const c = document.createElement("canvas"), x = c.getContext("2d");
  x.font = `${wt} ${F}px ${fam}`;
  const m = lines.map(l => x.measureText(l)), lh = F * 1.2;
  const asc = m[0].actualBoundingBoxAscent, desc = m[m.length - 1].actualBoundingBoxDescent;
  const w = Math.max(...m.map(v => v.actualBoundingBoxLeft + v.actualBoundingBoxRight)), h = (lines.length - 1) * lh + asc + desc;
  const k = Math.min(maxW / w, maxH / h);                         /* mm per unit at size F */
  const cap = x.measureText("H").actualBoundingBoxAscent, xh = x.measureText("x").actualBoundingBoxAscent;
  const capMm = (lines.some(l => /[A-Z0-9]/.test(l)) ? cap : xh) * k;
  const s = k * PXMM, pad = 1;
  c.width = Math.ceil(w * s) + pad * 2; c.height = Math.ceil(h * s) + pad * 2;
  x.font = `${wt} ${F * s}px ${fam}`; x.fillStyle = "#000"; x.textAlign = "left"; x.textBaseline = "alphabetic";
  /* each line centred: its ink box (left + right of the drawing point) in the middle of the widest line */
  lines.forEach((l, i) => { const lw = m[i].actualBoundingBoxLeft + m[i].actualBoundingBoxRight;
    x.fillText(l, pad + ((w - lw) / 2 + m[i].actualBoundingBoxLeft) * s, pad + asc * s + i * lh * s); });
  return { url: c.toDataURL("image/png"), ar: w / h, capMm, canvas: c };   /* ar of the ink alone, as the server trims it */
}

/* ---------- the board with the print on it ---------- */
function Board({ pl, mask, ink, ar, name, area }) {
  const f = fitBox(pl, ar);
  const pos = { left: `${pl.cx * 100}%`, top: `${pl.cy * 100}%`, width: `${f.bw * 100}%`, height: `${f.bh * 100}%`, transform: `translate(-50%,-50%) rotate(${pl.rot}deg)` };
  return (
    <div className="cz-board">
      <img src={src(pl.photo)} alt={name} draggable="false" />
      {mask ? <i className={`cz-ink ${ink === "GOLD" ? "gold" : "black"}`} aria-hidden="true" style={{ ...pos, WebkitMaskImage: `url("${mask}")`, maskImage: `url("${mask}")` }} />
        : area && <i className={`cz-area ${ink === "GOLD" ? "gold" : ""}`} aria-hidden="true" style={pos} />}
    </div>
  );
}

function Designer({ p, cfg, prod, onReset }) {
  const { addToCart, toast } = useStore();
  const zone = useLoc()?.zone;
  const saved = useMemo(readSaved, []);
  const colours = prod.colours;
  const [colour, setColour] = useState(colours.includes(saved.colour) ? saved.colour : colours.includes("white") ? "white" : colours[0]);
  const sizes = prod.sizes.map(s => s[0]);
  const [size, setSize] = useState(sizes.includes(saved.size) ? saved.size : sizes[0]);
  const [method, setMethod] = useState(saved.method === "TEXT" ? "TEXT" : "LOGO");
  const [art, setArt] = useState(saved.art || null);               /* uploaded artwork as the server returned it */
  const [localUrl, setLocalUrl] = useState("");                     /* the customer's own file, for raster formats */
  const [busy, setBusy] = useState("");                             /* "" | "upload" | "page" | "save" */
  const [upErr, setUpErr] = useState("");
  const [t, setT] = useState(() => ({ text1: saved.text1 || "", text2: saved.text2 || "", font: FONTS.some(f => f[0] === saved.font) ? saved.font : "Poppins", bold: !!saved.bold, textCase: saved.textCase || "ORIGINAL" }));
  const [whiteInk, setWhiteInk] = useState(saved.whiteInk === "GOLD" ? "GOLD" : "BLACK");
  const [txt, setTxt] = useState(null);
  const [ok, setOk] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null), sumRef = useRef(null), addRef = useRef(null);

  const inks = cfg.inks[colour] || ["BLACK"];
  const ink = colour === "white" ? whiteInk : inks[0];
  const pl = prod.places[colour]?.[size];
  const nq = fixQty(p, 0, size, true);                              /* printed boards: one quantity (owner, 26 Dec 2026) */

  /* keep the design while the customer browses */
  useEffect(() => { keep({ colour, size, qty: nq, method, art, ...t, whiteInk }); }, [colour, size, nq, method, art, t, whiteInk]);
  /* any change asks for a fresh confirmation */
  useEffect(() => { setOk(false); }, [colour, size, nq, method, art, t, whiteInk, p.id]);
  useEffect(() => () => { if (localUrl) URL.revokeObjectURL(localUrl); }, [localUrl]);

  /* text artwork, redrawn as the customer types */
  useEffect(() => {
    if (method !== "TEXT" || !pl) { setTxt(null); return; }
    let live = true;
    const id = setTimeout(() => textArt(t, pl.maxWmm, pl.maxHmm).then(r => live && setTxt(r)), 60);
    return () => { live = false; clearTimeout(id); };
  }, [method, t, pl]);

  /* the price for printed boards (worked out by the server), with delivery */
  const [price, setPrice] = useState(null), eta = useDelivery();
  useEffect(() => {
    let live = true; setPrice(null);
    fetch(apiUrl(`price?id=${encodeURIComponent(p.id)}&size=${encodeURIComponent(size)}&qty=${nq}&colour=${encodeURIComponent(colour)}&custom=1${zone ? "&zone=" + zone : ""}`), { credentials: "same-origin" })
      .then(r => r.json().then(j => (r.ok ? j : { error: j.error || "No price for this choice." }))).then(j => live && setPrice(j)).catch(() => live && setPrice({ error: "Couldn't load the price. Check your connection." }));
    return () => { live = false; };
  }, [p.id, size, nq, colour, zone]);

  /* ---------- logo upload ---------- */
  const upload = async f => {
    if (!f) return;
    setUpErr("");
    const ext = f.name.toLowerCase().split(".").pop();
    if (!["png", "jpg", "jpeg", "webp", "svg", "pdf", "cdr"].includes(ext)) { setUpErr("Please choose a PNG, JPG, WebP, SVG, PDF or CorelDRAW (CDR) file."); return; }
    if (f.size > cfg.maxUploadMb * 1024 * 1024) { setUpErr(`That file is over ${cfg.maxUploadMb} MB. Please choose a smaller file.`); return; }
    setLocalUrl(["png", "jpg", "jpeg", "webp", "svg"].includes(ext) ? URL.createObjectURL(f) : "");
    setBusy("upload");
    const fd = new FormData(); fd.append("file", f, f.name);
    try { const r = await api("artwork", { method: "POST", form: fd }); setArt(r.artwork); }
    catch (e) { setArt(null); setUpErr(e.message); }
    finally { setBusy(""); }
  };
  const pickPage = async n => {
    setBusy("page"); setUpErr("");
    try { const r = await api(`artwork/${art.id}/page`, { method: "POST", body: { page: n } }); setArt(r.artwork); }
    catch (e) { if (e.data?.artwork) setArt(e.data.artwork); setUpErr(e.message); }
    finally { setBusy(""); }
  };
  const removeArt = () => { setArt(null); setLocalUrl(""); setUpErr(""); };

  const mask = method === "TEXT" ? txt?.url : art?.status === "READY" ? apiUrl(art.mask.replace(/^api\//, "")) : "";
  const ar = method === "TEXT" ? txt?.ar : art?.ar;
  const fit = pl ? fitBox(pl, ar) : null;
  const small = method === "TEXT" && txt && txt.capMm < cfg.minTextMm;
  const manual = method === "LOGO" && art?.status === "MANUAL";
  const ready = method === "TEXT" ? !!txt && !small : !!art && (art.status === "READY" || art.status === "MANUAL");
  const priceOk = price && !price.error;
  const why = !pl ? "This size can't be printed online." : !ready ? (method === "TEXT" ? (small ? "Please shorten your text so it prints clearly." : "Type your text to see it on the base.") : "Upload your logo to see it on the base.")
    : !priceOk ? price?.error || "Loading the price…" : !ok ? "Please tick the confirmation above." : "";

  const add = async () => {
    if (why) { if (ready && priceOk && !ok) sumRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); toast(why, "Not added yet", "err"); return; }
    setBusy("save");
    try {
      let artworkId = art?.id;
      if (method === "TEXT") {
        const blob = await new Promise(r => txt.canvas.toBlob(r, "image/png"));
        const fd = new FormData(); fd.append("source", "TEXT"); fd.append("file", blob, "text.png");
        artworkId = (await api("artwork", { method: "POST", form: fd })).artwork.id;
      }
      const r = await api("customizations", { method: "POST", body: { product: p.id, size, colour, method, ink, artworkId, ...t, confirm: true } });
      const done = await addToCart({ id: p.id, size, colour, packs: nq, custom: true, customId: r.customization.id }, addRef.current);
      if (done) setOk(false);
    } catch (e) { toast(e.message, "Not added", "err"); }
    finally { setBusy(""); }
  };

  const shapeName = SHAPES.find(s => s[0] === p.id)?.[1] || p.name;
  const total = priceOk ? inr(price.total) : price?.error ? "—" : "…";
  const preview = (k, big) => pl && <Board pl={pl} mask={mask} ink={k} ar={ar} name={`${p.name}, ${COLOURS[colour]?.n || colour}${mask ? `, printed in ${INK[k].toLowerCase()}` : ""}`} area={!mask || manual} key={k + (big ? "b" : "")} />;

  return (
    <div className="cz">
      <header className="cz-hd">
        <span className="kicker">Custom printing</span>
        <h1>Print your logo or name on cake bases</h1>
        <p>Choose the base, add your logo or text, and see exactly where it prints. Printing is one colour, in a fixed place, at most {mmIn(cfg.printWmm)} × {mmIn(cfg.printHmm)} on every size.</p>
      </header>

      <div className="cz-grid">
        {/* ---------- preview (right on desktop, top on mobile) ---------- */}
        <section className="cz-view" aria-label="Live preview">
          <div className="cz-stage">
            {colour === "white" && mask ? (
              <div className="cz-duo" role="radiogroup" aria-label="Printing colour">
                {inks.map(k => <button key={k} type="button" role="radio" aria-checked={ink === k} className="cz-pick" onClick={() => setWhiteInk(k)}>
                  {preview(k)}<span><b>{INK[k]}</b> printing{ink === k ? " · selected" : ""}</span></button>)}
              </div>
            ) : <div className="cz-one">{preview(ink)}</div>}
            <div className="cz-vbar">
              <span>{shapeName} · {COLOURS[colour]?.n} · {size}</span>
              <button type="button" className="cz-zbtn" onClick={() => setZoom(true)} disabled={!pl}>Zoom</button>
            </div>
          </div>
          <p className="cz-note">Digital preview. Actual printing colour and finish may vary slightly.</p>
          {pl && <p className="cz-spec">{pl.position} · print area up to {pl.maxWmm} × {pl.maxHmm} mm{fit && mask ? ` · your design prints at ${fit.wMm} × ${fit.hMm} mm` : ""}{pl.reduced ? " (sized to fit the thumb)" : ""}</p>}
        </section>

        {/* ---------- controls ---------- */}
        <div className="cz-ctl">
          <fieldset className="cz-sec"><legend><b>1</b> Base</legend>
            <div className="cz-shapes" role="list">
              {SHAPES.map(([id, label]) => { const q = byId(id); return q && <a key={id} role="listitem" href={`/design/${id}`} aria-current={id === p.id ? "true" : undefined} className="cz-shape">
                <img {...pic(q.img.white || Object.values(q.img)[0], "84px")} alt="" /><span>{label}</span></a>; })}
            </div>
            <div className="cz-row">
              <div><span className="cz-l" id="czC">Base colour</span>
                <div className="cz-cols" role="radiogroup" aria-labelledby="czC">{colours.map(c => <button key={c} type="button" role="radio" aria-checked={c === colour} onClick={() => setColour(c)}>
                  <i style={{ background: COLOURS[c]?.c }} />{COLOURS[c]?.n}</button>)}</div></div>
              <div><label className="cz-l" htmlFor="czS">Size</label>
                <select id="czS" value={size} onChange={e => setSize(e.target.value)}>{prod.sizes.map(([a, b]) => <option key={a} value={a}>{a}{b ? ` (${b})` : ""}</option>)}</select></div>
            </div>
            <p className="cz-hint">Printing colour: {colour === "gold" ? "black on gold bases." : colour === "black" ? "metallic gold on black bases." : "black or metallic gold on white bases — pick one on the preview."}</p>
          </fieldset>

          <fieldset className="cz-sec"><legend><b>2</b> Your design</legend>
            <div className="cz-seg" role="radiogroup" aria-label="Customisation method">
              {[["LOGO", "Upload logo"], ["TEXT", "Add custom text"]].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => setMethod(k)}>{l}</button>)}
            </div>

            {method === "LOGO" ? <>
              {!art && busy !== "upload" ? (
                <div className={drag ? "cz-drop on" : "cz-drop"} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                  onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}>
                  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <p><b>Drag your logo here</b><span>or</span></p>
                  <button type="button" className="btn btn-o btn-sm" onClick={() => fileRef.current.click()}>Browse files</button>
                  <small>PNG, JPG, WebP, SVG, PDF or CorelDRAW (CDR) · up to {cfg.maxUploadMb} MB</small>
                </div>
              ) : (
                <div className="cz-file">
                  <div className="cz-fhd">
                    <div><b title={art?.name}>{art?.name || "Uploading…"}</b>
                      <span className={`cz-st ${busy ? "run" : art?.status === "READY" ? "ok" : art?.status === "MANUAL" ? "wait" : "bad"}`} role="status">
                        {busy === "upload" ? "Uploading and removing the background…" : busy === "page" ? "Converting the page…" : art?.status === "READY" ? "Ready · background removed" : art?.status === "MANUAL" ? "Kept for manual artwork check" : "Couldn't process"}</span></div>
                    <div className="cz-fbtn"><button type="button" className="btn btn-o btn-sm" disabled={!!busy} onClick={() => fileRef.current.click()}>Replace</button>
                      <button type="button" className="btn btn-o btn-sm" disabled={!!busy} onClick={removeArt}>Remove</button></div>
                  </div>
                  {art?.pages > 1 && <div className="cz-page"><label className="cz-l" htmlFor="czP">PDF page with your logo</label>
                    <select id="czP" value={art.page} disabled={!!busy} onChange={e => pickPage(+e.target.value)}>{Array.from({ length: art.pages }, (_, i) => <option key={i} value={i + 1}>Page {i + 1} of {art.pages}</option>)}</select></div>}
                  {art?.note && <p className="cz-warn">{art.note}</p>}
                  {art?.status === "READY" && <div className="cz-two">
                    <figure><div className="cz-chk"><img src={localUrl || apiUrl(art.render.replace(/^api\//, ""))} alt="Your original logo" /></div><figcaption>Original</figcaption></figure>
                    <figure><div className="cz-chk"><i className={`cz-ink cz-mask ${ink === "GOLD" ? "gold" : "black"}`} style={{ aspectRatio: art.ar, WebkitMaskImage: `url("${mask}")`, maskImage: `url("${mask}")` }} role="img" aria-label={`Your logo, background removed, in ${INK[ink].toLowerCase()}`} /></div>
                      <figcaption>Print-ready · {INK[ink].toLowerCase()}</figcaption></figure>
                  </div>}
                </div>
              )}
              <input ref={fileRef} type="file" accept={ACCEPT} className="sr" tabIndex={-1} aria-hidden="true" onChange={e => { upload(e.target.files[0]); e.target.value = ""; }} />
              {upErr && <p className="cz-err" role="alert">{upErr}</p>}
              <p className="cz-hint">We remove the background, trim the edges and turn the logo into one print colour. Multicolour logos print as one solid colour.</p>
            </> : <>
              <div className="cz-row">
                <div><label className="cz-l" htmlFor="czT1">Text</label><input id="czT1" type="text" maxLength={40} placeholder="e.g. Sweet Crumbs Bakery" value={t.text1} onChange={e => setT({ ...t, text1: e.target.value })} /></div>
                <div><label className="cz-l" htmlFor="czT2">Second line <small>(optional)</small></label><input id="czT2" type="text" maxLength={40} placeholder="e.g. Since 1998" value={t.text2} onChange={e => setT({ ...t, text2: e.target.value })} /></div>
              </div>
              <span className="cz-l" id="czF">Font</span>
              <div className="cz-fonts" role="radiogroup" aria-labelledby="czF">
                {FONTS.map(([f]) => <button key={f} type="button" role="radio" aria-checked={t.font === f} onClick={() => setT({ ...t, font: f, bold: FONTS.find(x => x[0] === f)[1] && t.bold })} style={{ fontFamily: `"${f}"` }}>
                  {(t.text1.trim() || "Your Bakery").slice(0, 18)}<small>{f}</small></button>)}
              </div>
              <div className="cz-row cz-tops">
                <label className="cz-tog"><input type="checkbox" checked={t.bold} disabled={!FONTS.find(x => x[0] === t.font)[1]} onChange={e => setT({ ...t, bold: e.target.checked })} /> Bold{!FONTS.find(x => x[0] === t.font)[1] ? " (not for this font)" : ""}</label>
                <div className="cz-seg sm" role="radiogroup" aria-label="Letter case">{CASES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={t.textCase === k} onClick={() => setT({ ...t, textCase: k })}>{l}</button>)}</div>
              </div>
              {small && <p className="cz-err" role="alert">This text would print only {txt.capMm.toFixed(1)} mm tall, too small to print clearly. Please shorten it or remove the second line.</p>}
              <p className="cz-hint">Text sizes itself to fit the print area. Longer text prints smaller.</p>
            </>}
          </fieldset>

          <fieldset className="cz-sec"><legend><b>3</b> Quantity</legend>
            <div className="cz-qty"><div><span className="cz-l">{qtyLabel(p)}</span><QtyPick p={p} id="czQ" value={nq} onChange={() => {}} size={size} custom /></div>
              <div className="cz-tot"><small>{priceOk ? (isReal(p) ? inclText(p, price.delivery) || "Total" : <span className="sample">SAMPLE</span>) : "Total"}</small><b>{total}{priceOk && gstText(p) && <small className="inc"> {gstText(p)}</small>}</b></div></div>
            {price?.error && <p className="cz-err" role="status">{price.error}</p>}
            {priceOk && price.delivery === "quote" && <p className="cz-hint">Delivery quoted separately for your area.</p>}
            {!LOC && <p className="cz-hint">Set your delivery pincode to see prices with free delivery.</p>}
            {eta && <p className="cz-hint">Delivery with your logo or text by <b>{eta.logo}</b>, if you order today.</p>}
            <BulkCall p={p} size={size} custom />
          </fieldset>

          {/* ---------- summary + confirmation ---------- */}
          <section className="cz-sec cz-sum" ref={sumRef} aria-labelledby="czSum">
            <h2 id="czSum">Order summary</h2>
            <div className="cz-sumg">
              <div className="cz-sthumb">{preview(ink)}</div>
              <dl>
                <div><dt>Cake base</dt><dd>{p.name}</dd></div>
                <div><dt>Shape</dt><dd>{shapeName}</dd></div>
                <div><dt>Base colour</dt><dd>{COLOURS[colour]?.n}</dd></div>
                <div><dt>Size</dt><dd>{size}{prod.sizes.find(s => s[0] === size)?.[1] ? ` (${prod.sizes.find(s => s[0] === size)[1]})` : ""}</dd></div>
                <div><dt>Printing colour</dt><dd>{INK[ink]}</dd></div>
                <div><dt>Method</dt><dd>{method === "TEXT" ? "Custom text" : "Uploaded logo"}</dd></div>
                {method === "TEXT" ? <>
                  <div><dt>Text</dt><dd>{[t.text1, t.text2].map(s => caseOf(s.trim(), t.textCase)).filter(Boolean).join(" / ") || "—"}</dd></div>
                  <div><dt>Font</dt><dd>{t.font}{t.bold ? ", bold" : ""}</dd></div>
                </> : <div><dt>Logo</dt><dd>{art?.name || "—"}{art?.pages > 1 ? `, page ${art.page}` : ""}{manual ? " (checked by our team)" : ""}</dd></div>}
                <div><dt>Print size</dt><dd>{fit && mask ? `${fit.wMm} × ${fit.hMm} mm (${mmIn(fit.wMm)} × ${mmIn(fit.hMm)})` : pl ? `up to ${pl.maxWmm} × ${pl.maxHmm} mm` : "—"}</dd></div>
                <div><dt>Position</dt><dd>{pl?.position || "—"}</dd></div>
                <div><dt>Quantity</dt><dd>{nq.toLocaleString("en-IN")} pieces</dd></div>
                <div className="tot"><dt>Total</dt><dd>{total}{priceOk && !isReal(p) ? <span className="sample">SAMPLE</span> : null}</dd></div>
              </dl>
            </div>
            <label className="cz-conf"><input type="checkbox" checked={ok} disabled={!ready || !priceOk} onChange={e => setOk(e.target.checked)} /> I confirm that the artwork and customization preview are correct.</label>
            <div className="cz-acts">
              <button ref={addRef} type="button" className="btn btn-p" onClick={add} disabled={busy === "save"} aria-describedby="czWhy">{busy === "save" ? "Adding…" : "Add to cart"}</button>
              <button type="button" className="btn btn-o" onClick={() => { keep({}); onReset(); }}>Start over</button>
            </div>
            {why && <p id="czWhy" className="cz-hint">{why}</p>}
          </section>
        </div>
      </div>

      {/* ---------- sticky bar on phones ---------- */}
      <div className="cz-sticky"><div><small>{nq.toLocaleString("en-IN")} pcs · {INK[ink]}</small><b>{total}</b></div>
        <button type="button" className="btn btn-p" onClick={add} disabled={busy === "save"}>{busy === "save" ? "Adding…" : "Add to cart"}</button></div>

      {zoom && pl && <div className="cz-zoom" role="dialog" aria-modal="true" aria-label="Zoomed preview" onClick={() => setZoom(false)} onKeyDown={e => e.key === "Escape" && setZoom(false)}>
        <div className="cz-zin" onClick={e => e.stopPropagation()}>{preview(ink, true)}
          <button type="button" className="cz-zx" autoFocus onClick={() => setZoom(false)} aria-label="Close zoomed preview">×</button>
          <p className="cz-note">Digital preview. Actual printing colour and finish may vary slightly.</p></div></div>}
    </div>
  );
}

export function DesignView({ on, id, n }) {
  const [reset, setReset] = useState(0);
  const [cfg, setCfg] = useState(CFG), [err, setErr] = useState("");
  useEffect(() => { if (on && !cfg) loadCfg().then(setCfg, e => setErr(e.message)); }, [on, cfg]);
  const prods = cfg?.products || [];
  const prod = prods.find(x => x.id === id) || prods[0];
  const p = prod && byId(prod.id);
  return (
    <section className={on ? "on" : undefined} id="v-design" aria-label="Custom printing"><div className="page wrap">
      {on && err && <p className="empty">Custom printing couldn't be loaded. {err} <a href="/products">See all products</a></p>}
      {on && !err && !cfg && <p className="empty">Loading…</p>}
      {on && cfg && !p && <p className="empty">Custom printing isn't available right now. <a href="/products">See all products</a></p>}
      {on && cfg && p && <Designer key={`${p.id}-${n}-${reset}`} p={p} cfg={cfg} prod={prod} onReset={() => setReset(r => r + 1)} />}
    </div></section>
  );
}
