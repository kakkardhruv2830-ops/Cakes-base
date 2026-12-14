import { useEffect, useRef, useState } from "react";
import { byId, COLOURS, fixQty, imgOf, inr, LOGO_SPOT, perOf, startQty } from "../data.js";
import { BulkCall, qtyLabel, QtyPick } from "../components/ProductCard.jsx";
import { useStore } from "../store.jsx";

/* logo-base designer (touch: drag; pinch to resize; twist to rotate).
   Board, colour and packs are React state. The logo/text items on the board are moved
   with pointer gestures every frame, so they are managed directly on the DOM by a small
   controller created once per mount (Reset remounts the whole designer). */
function Designer({ p, onReset }) {
  const { addToCart, toast } = useStore();
  const avail = p.colours.filter(c => p.img[c]);
  const [size, setSize] = useState(p.sizes[p.sizes.length > 4 ? 3 : 0][0]);
  const [colour, setColour] = useState(avail[0]);
  const [qty, setQty] = useState(() => startQty(p));
  const [sel, setSel] = useState(null);            /* { t, text } of the selected item, for the panel */
  const [count, setCount] = useState(0);
  const bw = useRef(null), area = useRef(null), scl = useRef(null), rot = useRef(null), ctl = useRef(null);
  const colourRef = useRef(colour); colourRef.current = colour;
  const tcol = () => (colourRef.current === "black" ? "#f3f1ec" : "#15241E");

  useEffect(() => {
    const st = { items: [], sel: null };
    const draw = it => {
      it.s = Math.min(95, Math.max(8, it.s));
      it.el.style.width = it.s + "%";
      it.el.style.transform = `translate(-50%,-50%) translate(${it.x}px,${it.y}px) rotate(${it.r}deg)`;
      if (it.t) it.el.querySelector(".txt").style.fontSize = Math.max(10, bw.current.clientWidth * it.s / 100 * 0.2) + "px";
      if (st.sel === it) { scl.current.value = Math.round(it.s); rot.current.value = Math.round(it.r); }
    };
    const select = it => {
      st.sel = it; st.items.forEach(i => i.el.classList.toggle("sel", i === it));
      if (it) { scl.current.value = Math.round(it.s); rot.current.value = Math.round(it.r); }
      setSel(it ? { t: it.t, text: it.text } : null);
    };
    const add = (node, t, text) => {
      const el = document.createElement("div");
      el.className = "item"; el.tabIndex = 0; el.setAttribute("role", "button"); el.setAttribute("aria-label", t ? "Text: " + text : "Your logo");
      el.appendChild(node); bw.current.appendChild(el);
      /* new items start on the product's print spot (see LOGO_SPOT); a further item of the same kind steps down a little */
      const same = st.items.filter(i => i.t === t).length;
      const home = spot(t, same);
      const it = { el, ...home, t, text, home };
      st.items.push(it); setCount(st.items.length); draw(it); select(it);
      const pts = new Map(); let g0 = null;
      const geo = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI }; };
      el.addEventListener("pointerdown", e => {
        e.preventDefault(); select(it); try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 1) g0 = { x: e.clientX - it.x, y: e.clientY - it.y };
        if (pts.size === 2) { const g = geo(); g0 = { d: g.d, a: g.a, s: it.s, r: it.r }; }
      });
      el.addEventListener("pointermove", e => {
        if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 1 && g0 && g0.x != null) { it.x = e.clientX - g0.x; it.y = e.clientY - g0.y; }
        else if (pts.size === 2 && g0 && g0.d) { const g = geo(); it.s = g0.s * g.d / g0.d; it.r = g0.r + (g.a - g0.a); }
        draw(it);
      });
      const up = e => { pts.delete(e.pointerId); if (pts.size === 1) { const [q] = [...pts.values()]; g0 = { x: q.x - it.x, y: q.y - it.y }; } else g0 = null; };
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
      el.addEventListener("focus", () => select(it));
      el.addEventListener("keydown", e => {
        const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
        if (d) { e.preventDefault(); it.x += d[0]; it.y += d[1]; draw(it); }
        if (e.key === "Delete") act("del");
      });
    };
    function spot(t, n = 0) {
      const d = (LOGO_SPOT[p.id] || {})[t ? "text" : "logo"] || { x: 0, y: 0, s: t ? 44 : 36 };
      const w = bw.current.clientWidth, h = bw.current.clientHeight;
      return { x: d.x * w, y: (d.y + n * 0.08) * h, s: d.s, r: d.r || 0 };
    }
    const act = a => {
      const it = st.sel; if (!it) return;
      if (a === "del") { it.el.remove(); st.items = st.items.filter(i => i !== it); setCount(st.items.length); select(st.items[st.items.length - 1] || null); return; }
      ({ smaller: () => (it.s -= 5), bigger: () => (it.s += 5), rl: () => (it.r -= 15), rr: () => (it.r += 15), center: () => { it.x = 0; it.y = 0; }, home: () => { Object.assign(it, it.home); } })[a]();
      draw(it);
    };
    const addImage = src => { const im = document.createElement("img"); im.src = src; im.alt = ""; add(im, false); };
    const addText = () => { const s = document.createElement("span"); s.className = "txt"; s.style.color = tcol(); s.textContent = "Your Bakery"; add(s, true, "Your Bakery"); };
    const setText = v => { const it = st.sel; if (!it || !it.t) return; it.text = v; it.el.querySelector(".txt").textContent = v; it.el.setAttribute("aria-label", "Text: " + v); setSel({ t: true, text: v }); };
    const setScale = v => { if (st.sel) { st.sel.s = +v; draw(st.sel); } };
    const setRot = v => { if (st.sel) { st.sel.r = +v; draw(st.sel); } };
    const recolour = () => st.items.filter(i => i.t).forEach(i => { i.el.querySelector(".txt").style.color = tcol(); });
    const deselect = e => { if (!e.target.closest(".item")) select(null); };
    const ar = area.current;
    ar.addEventListener("pointerdown", deselect);
    ctl.current = { act, addImage, addText, setText, setScale, setRot, recolour };
    return () => { ar.removeEventListener("pointerdown", deselect); st.items.forEach(i => i.el.remove()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { ctl.current?.recolour(); }, [colour]);

  const loadFile = f => {
    if (!f) return;
    if (f.size > 5e6) { toast("That file is over 5 MB."); return; }
    if (!/image\/(png|jpeg|svg\+xml)/.test(f.type)) { toast("Please use a PNG, JPG or SVG file."); return; }
    const rd = new FileReader(); rd.onload = () => ctl.current.addImage(rd.result); rd.readAsDataURL(f);
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><a href={`#/product/${p.id}`}>← {p.name}</a></nav>
      <span className="kicker">Customization studio</span>
      <h1 className="pt" style={{ fontSize: "clamp(28px,7vw,48px)", marginTop: 10 }}>Print your logo on a {p.name.toLowerCase()}</h1>
      <p className="lead" style={{ marginTop: 8 }}>Drag to move. Pinch to resize and twist to rotate — or use the buttons.</p>
      <div className="studio">
        <div className="canvas"><div className="bar"><span><b>Top view</b> · logo goes on the dashed print spot</span><span>{size}</span></div>
          <div className="area" ref={area} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); }}>
            <div className="bw" ref={bw}><img src={imgOf(p, colour)} alt={`${p.name} preview`} />{LOGO_SPOT[p.id] && (() => { const d = LOGO_SPOT[p.id].logo; return <div className="print spot" style={{ left: `${50 + d.x * 100}%`, top: `${50 + d.y * 100}%`, width: `${d.s + 4}%`, transform: `translate(-50%,-50%) rotate(${d.r || 0}deg)` }} />; })()}</div>
          </div>
          <div className="tbar" role="toolbar" aria-label="Selected item">
            {[["smaller", "−", "Make smaller"], ["bigger", "+", "Make bigger"], ["rl", "⟲", "Rotate left"], ["rr", "⟳", "Rotate right"], ["home", "Print spot"], ["center", "Centre"], ["del", "Remove"]].map(([a, l, lab]) => (
              <button key={a} type="button" aria-label={lab} disabled={!sel} onClick={() => ctl.current.act(a)}>{l}</button>
            ))}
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
            <div className="two"><label className="btn btn-o btn-sm" style={{ cursor: "pointer" }}>Upload logo
              <input type="file" accept="image/png,image/jpeg,image/svg+xml" className="sr" onChange={e => { loadFile(e.target.files[0]); e.target.value = ""; }} /></label>
              <button className="btn btn-o btn-sm" type="button" onClick={() => ctl.current.addText()}>Add text</button></div>
            <div hidden={!sel?.t}><label className="l" htmlFor="txt">Text</label><input type="text" id="txt" maxLength={40} value={sel?.t ? sel.text : ""} onChange={e => ctl.current.setText(e.target.value)} /></div>
            <label className="l" htmlFor="scl">Size</label><input type="range" id="scl" ref={scl} min="8" max="95" defaultValue="40" onInput={e => ctl.current.setScale(e.target.value)} />
            <label className="l" htmlFor="rot">Rotate</label><input type="range" id="rot" ref={rot} min="-180" max="180" defaultValue="0" onInput={e => ctl.current.setRot(e.target.value)} />
            <p className="hint">PNG, JPG or SVG · max 5 MB. On a computer you can also drop a file on the board.</p></div>
          <div className="panel"><h2>3 · Quantity</h2>
            <div className="buy" style={{ marginTop: 0, paddingTop: 0, border: 0 }}><div><small>{qtyLabel(p)}</small><QtyPick p={p} id="dq" value={qty} onChange={setQty} /></div>
              <div className="est"><small>From {inr(p.from)} / {perOf(p)} <span className="sample">SAMPLE</span></small><b>{inr(p.from * fixQty(p, qty))}</b></div></div>
            <BulkCall p={p} />
            <p className="hint">Printing charges are not included in this prototype.</p>
            <div className="two" style={{ marginTop: 14 }}>
              <button className="btn btn-p" type="button" onClick={() => addToCart({ id: p.id, size, colour, packs: fixQty(p, qty), custom: count > 0 })}>Add to cart</button>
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
