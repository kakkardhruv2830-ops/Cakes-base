import { useEffect, useRef, useState } from "react";
import { byId, COLOURS, EMAIL, fixQty, imgOf, inr, perOf, PHONE, REDUCE, TEL, tiersOf, unitOf } from "../data.js";
import { CartIco, Close, Heart, MenuIco } from "../icons.jsx";
import { useStore } from "../store.jsx";

const NAV = [["#/s/kraft", "Kraft containers"], ["#/s/range", "Our range"], ["#/products", "All products", "products"], ["#/s/logo", "Logo printing"], ["#/s/bulk", "Bulk orders"]];
const cur = (r, key) => (r && r === key ? { "aria-current": "page" } : {});
const itemsLabel = n => `Open cart, ${n} item${n === 1 ? "" : "s"}`;

export function Header({ navKey }) {
  const { wish, cart, setCartOpen, menuOpen, setMenuOpen, setShopF, bumpRef } = useStore();
  return (
    <header className="hdr" id="hdr">
      <a className="brand" href="#/" aria-label="Shree Balaji Agro Industries, home">
        <img src="assets/logo.webp" alt="" width="36" height="39" /><b>SHREE BALAJI</b>
      </a>
      <nav className="nav" aria-label="Main">
        {NAV.map(([h, l, r]) => <a key={h} href={h} {...cur(r, navKey)}>{l}</a>)}
      </nav>
      <div className="hdr-r">
        {/* the saved heart opens the home grid on "Saved" */}
        <a className="icon-btn wish-btn" id="wishBtn" href="#/s/shop" aria-label={`Saved products, ${wish.length}`}
          onClick={() => { if (wish.length) setShopF("saved"); }}>
          <Heart size={22} w={1.8} /><span className="wish-n" id="wishN" aria-hidden="true">{wish.length}</span>
        </a>
        <button className="cart-btn" id="cartBtn" ref={bumpRef} type="button" aria-label={itemsLabel(cart.length)} onClick={() => setCartOpen(true)}>
          <CartIco /><span className="lbl">Cart</span><span className="n" id="cartN">{cart.length}</span>
        </button>
        <a className="btn btn-p btn-sm quote-btn" href="#/s/bulk">Request a quote</a>
        <button className="icon-btn menu-btn" id="menuBtn" type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(true)}>
          <MenuIco />
        </button>
      </div>
    </header>
  );
}

/* body scroll lock + focus handling shared by the menu and the cart drawer */
function useModal(open, firstRef, restore) {
  const was = useRef(false);
  useEffect(() => {
    if (open === was.current) return;
    was.current = open;
    document.body.style.overflow = open ? "hidden" : "";
    if (open) { const t = setTimeout(() => firstRef.current && firstRef.current.focus(), 60); return () => clearTimeout(t); }
    restore();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Menu({ navKey }) {
  const { menuOpen, setMenuOpen } = useStore();
  const closeRef = useRef(null);
  useModal(menuOpen, closeRef, () => { const b = document.getElementById("menuBtn"); b && b.focus({ preventScroll: true }); });
  const links = [...NAV, ["#/about", "About", "about"], ["#/contact", "Contact", "contact"]];
  return (
    <div className={`menu${menuOpen ? " on" : ""}`} id="menu" role="dialog" aria-modal="true" aria-label="Menu"
      onClick={e => { if (e.target.closest("a")) setMenuOpen(false); }}>
      <button className="icon-btn close" ref={closeRef} type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><Close /></button>
      <nav aria-label="Mobile">
        {links.map(([h, l, r]) => <a key={h} href={h} {...cur(r, navKey)}>{l} <span aria-hidden="true">→</span></a>)}
      </nav>
      <div className="mfoot">
        <a href={TEL}>{PHONE}</a><br /><a href={`mailto:${EMAIL}`}>{EMAIL}</a><br />HSIDC Food Park, Rai, Sonipat, Haryana
        <a className="btn btn-p" href="#/design/round-cake-base">Design a logo base</a>
      </div>
    </div>
  );
}

/* enquiries: this prototype never sends forms — it prepares an email */
export const MailNote = ({ subj, body }) => (
  <>This prototype does not send forms. <a href={`mailto:${EMAIL}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`}>Open it in your email app</a> or call <a href={TEL}>{PHONE}</a>.</>
);

export function Footer() {
  const { toast, setCartOpen } = useStore();
  const [f, setF] = useState({ n: "", p: "", q: "" });
  const [ok, setOk] = useState(null);
  const nRef = useRef(null), pRef = useRef(null);
  const submit = e => {
    e.preventDefault();
    const n = f.n.trim(), ph = f.p.trim();
    if (!n || !ph) { toast("Please add your name and phone number."); (n ? pRef : nRef).current.focus(); return; }
    setOk({ subj: "Bulk enquiry — " + n, body: `Name: ${n}\nPhone: ${ph}\nProduct & quantity: ${f.q}` });
  };
  const fld = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) });
  return (
    <footer className="ft ft2" id="s-bulk" aria-labelledby="ftH">
      <div className="wrap">
        <div className="ft-top">
          <h2 id="ftH">Bases, boards &amp; containers — <span>made to impress.</span></h2>
          <div className="acts"><a className="btn btn-p" href={TEL}>Call {PHONE} <span className="ar" aria-hidden="true">→</span></a>
            <a className="btn btn-ow" href="#/products">See all products</a></div>
        </div>
        {/* bulk enquiry (other pages link here as #/s/bulk) */}
        <div className="ft-q">
          <div><h3>Bulk enquiry</h3><p>Bakeries, cake shops, cafés, cloud kitchens, caterers and distributors — ask for carton rates, minimum order and delivery time.</p></div>
          <form className="bform" id="bform" noValidate onSubmit={submit}>
            <label>Name<input className="s-in" ref={nRef} type="text" placeholder="Your name" autoComplete="name" {...fld("n")} /></label>
            <label>Phone<input className="s-in" ref={pRef} type="tel" placeholder="+91" autoComplete="tel" inputMode="tel" {...fld("p")} /></label>
            <label className="full">Product &amp; quantity<input className="s-in" type="text" placeholder="e.g. 1,000 pieces of 10&quot; round cake base" {...fld("q")} /></label>
            <button className="btn btn-p full" type="submit">Send bulk enquiry →</button>
            <p className="ok" role="status" style={ok ? { display: "block" } : undefined}>{ok && <MailNote {...ok} />}</p>
          </form>
        </div>
        <div className="fgrid">
          <div className="fb">
            <a className="fbrand" href="#/"><img src="assets/logo.webp" alt="" width="32" height="35" loading="lazy" /><span><b>SHREE BALAJI</b><small>AGRO INDUSTRIES</small></span></a>
            <p>Food-grade paper and board products for bakeries and food businesses. Moulding paper &amp; board into masterpieces.</p>
          </div>
          <nav aria-label="Products"><h4>Products</h4><ul>
            <li><a href="#/products/Cake Bases">Cake Bases</a></li><li><a href="#/products/Pastry Bases">Pastry Bases</a></li>
            <li><a href="#/products/Drum Boards">Drum Boards</a></li><li><a href="#/products/Paper Containers">Paper Containers</a></li></ul></nav>
          <nav aria-label="Company"><h4>Company</h4><ul>
            <li><a href="#/about">About Us</a></li><li><a href="#/contact">Contact Us</a></li>
            <li><a href="#/design/round-cake-base">Logo designer</a></li>
            <li><a href="#" onClick={e => { e.preventDefault(); setCartOpen(true); }}>Cart</a></li></ul></nav>
          <div className="fc"><h4>Factory</h4>
            <p>Plot No. 452, Industrial Estate, HSIDC, Phase-1, Sec-38, Food Park, Rai, Dist. Sonipat – 131029, Haryana (India)</p>
            <a href={TEL}>{PHONE}</a><br /><a href={`mailto:${EMAIL}`}>{EMAIL}</a></div>
        </div>
        <svg className="ft-word" viewBox="0 0 1000 132" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
          <text x="2" y="118" textLength="996" lengthAdjust="spacing">SHREE BALAJI</text></svg>
        <div className="fbot"><span>© 2026 Shree Balaji Agro Industries · Product photos from the 2026–27 catalogue</span>
          <button className="totop" type="button" onClick={() => scrollTo({ top: 0, behavior: REDUCE() ? "auto" : "smooth" })}>Back to top <i aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg></i></button></div>
      </div>
    </footer>
  );
}

export function CartSheet() {
  const { cart, setCart, cartOpen, setCartOpen, setQuoteMsg } = useStore();
  const closeRef = useRef(null), lastFocus = useRef(null), x0 = useRef(null);
  useEffect(() => { if (cartOpen) lastFocus.current = document.activeElement; }, [cartOpen]);
  useModal(cartOpen, closeRef, () => { const l = lastFocus.current; lastFocus.current = null; l && l.focus && l.focus({ preventScroll: true }); });
  const setPacks = (i, v) => setCart(cs => cs.map((c, j) => (j === i ? { ...c, packs: fixQty(byId(c.id), v) } : c)));
  const total = cart.reduce((s, c) => s + byId(c.id).from * c.packs, 0);
  const toQuote = () => setQuoteMsg("Cart:\n" + cart.map(c => `• ${byId(c.id).name} — ${c.size}, ${COLOURS[c.colour].n}${c.custom ? ", with logo" : ""}: ${c.packs.toLocaleString("en-IN")} ${unitOf(byId(c.id), c.packs)}`).join("\n"));
  return (
    <>
      <div className={`scrim${cartOpen ? " on" : ""}`} onClick={() => setCartOpen(false)} />
      {/* swipe the drawer to the right to close it on touch screens */}
      <aside className={`sheet${cartOpen ? " on" : ""}`} id="sheet" role="dialog" aria-modal="true" aria-labelledby="cartH" aria-hidden={!cartOpen}
        onTouchStart={e => { x0.current = e.touches[0].clientX; }}
        onTouchMove={e => { if (x0.current != null && e.touches[0].clientX - x0.current > 90) { x0.current = null; setCartOpen(false); } }}
        onTouchEnd={() => { x0.current = null; }}>
        <div className="sh-h"><h2 id="cartH">Your cart ({cart.length})</h2>
          <button className="icon-btn" ref={closeRef} type="button" aria-label="Close cart" onClick={() => setCartOpen(false)}><Close size={20} w={2} /></button></div>
        <div className="sh-l">
          {cart.length ? cart.map((c, i) => {
            const p = byId(c.id);
            return (
              <div className="ci" key={[c.id, c.size, c.colour, !!c.custom].join("|")}>
                <div className="im"><img src={imgOf(p, c.colour)} alt="" /></div>
                <div>
                  <b>{p.name}</b><small>{c.size} · {COLOURS[c.colour].n}{c.custom ? " · with logo" : ""} · from {inr(p.from)} / {perOf(p)}</small>
                  <div className="row">
                    {tiersOf(p) ? (
                      <select className="ci-moq" value={c.packs} aria-label={`${p.name} quantity in pieces`} onChange={e => setPacks(i, e.target.value)}>
                        {tiersOf(p).map(n => <option key={n} value={n}>{n.toLocaleString("en-IN")} pieces</option>)}
                      </select>
                    ) : (
                    <div className="qty">
                      <button type="button" aria-label="Fewer pieces" onClick={() => setPacks(i, c.packs - 1)}>−</button>
                      <CartQty value={c.packs} onCommit={v => setPacks(i, v)} />
                      <button type="button" aria-label="More pieces" onClick={() => setPacks(i, c.packs + 1)}>+</button>
                    </div>)}
                    <button className="rm" type="button" aria-label={`Remove ${p.name}`} onClick={() => setCart(cs => cs.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                </div>
              </div>
            );
          }) : <p className="empty">Your cart is empty — add a product to start a quote.</p>}
        </div>
        <div className="sh-f"><div className="sum"><span>Estimate <span className="sample">SAMPLE</span></span><b>{inr(total)}</b></div>
          <p>Sample prices. No real orders or payments in this prototype — send it to us as a quote request.</p>
          {cart.length > 0 && <a className="btn btn-p" href="#/contact" onClick={toQuote}>Request quote for these items</a>}</div>
      </aside>
    </>
  );
}
/* typed piece count commits on change/blur, like the original input */
function CartQty({ value, onCommit }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return <input value={v} aria-label="Pieces" inputMode="numeric" onChange={e => setV(e.target.value)} onBlur={() => onCommit(v)}
    onKeyDown={e => { if (e.key === "Enter") onCommit(v); }} />;
}

export function Toast() {
  const { toastMsg: t } = useStore();
  return (
    <div className={`toast${t && !t.off ? " on" : ""}`} role="status" aria-live="polite">
      {t && (t.title ? <><span className="ck" aria-hidden="true">✓</span><span><strong>{t.title}</strong><span>{t.m}</span></span></> : <span>{t.m}</span>)}
    </div>
  );
}

export function BuyBar({ on }) {
  const { buybar } = useStore();
  return (
    <div className={`buybar${on ? " on" : ""}`}>
      <div><span>{buybar?.name}</span><b>{buybar?.price}</b></div>
      <button className="btn btn-p btn-sm" type="button" onClick={() => buybar?.add()}>Add to cart</button>
    </div>
  );
}
