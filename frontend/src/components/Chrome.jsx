import { sizeDot } from "../size.js";
import { useEffect, useRef, useState } from "react";
import { byId, COLOURS, EMAIL, fixQty, picOf, inclText, inr, inr2, isReal, LOC, minOf, PHONE, REDUCE, TEL, tiersOf, unitOf, WHATSAPP } from "../data.js";
import { CartIco, ChevDown, ChevLeft, Close, Heart, LogoutIco, MenuIco, OrdersIco, PinIco, User, UserLine } from "../icons.jsx";
import { placeOf } from "./Address.jsx";
import { api } from "../api.js";
import { Logo } from "../logo.jsx";
import { goUp, skipCheckout, upLink } from "../nav.js";
import { lineKey, useLoc, useStore } from "../store.jsx";

const NAV = [["#/", "Home"], ["#/s/range", "Range"], ["#/s/bestsellers", "Best Sellers"], ["#/s/logo", "Logo Printing"], ["#/s/bulk", "Bulk Orders"]];
const cur = (r, key) => (r && r === key ? { "aria-current": "page" } : {});
const itemsLabel = n => `Open cart, ${n} item${n === 1 ? "" : "s"}`;

/* Back, fixed just below the header (hidden on the landing page, which is the start).
   Goes to the previous page of this site; a visitor who arrived straight on the page goes one level up. */
function goBack() {
  const h = location.hash, own = document.querySelector("#v-checkout.on .ck-back");
  if (own) { own.click(); return; }                                   /* checkout has its own steps */
  if (/^#\/checkout\/confirmation/.test(h)) { location.hash = "#/products"; return; }   /* not back into a paid checkout */
  if (h.startsWith("#/account/orders") && skipCheckout()) return;      /* the order is placed: its checkout pages are behind it */
  const inSite = window.navigation ? window.navigation.canGoBack : history.length > 1;
  if (inSite) { history.back(); return; }
  const m = h.match(/^#\/design\/([^/?]+)/);
  goUp(m ? `#/product/${m[1]}` : /^#\/product\//.test(h) ? "#/products" : "#/");
}

export function BackBar({ cart, track }) {
  if (track) return <div className="backbar"><a className="back-btn" href="#/account/orders" onClick={upLink}><ChevLeft size={20} />All Orders</a></div>;
  if (cart) return <div className="backbar is-cart"><a className="back-btn" href="#/products" onClick={upLink}><ChevLeft size={20} /><span>Back to Shopping</span></a></div>;
  return <div className="backbar"><button className="back-btn" type="button" onClick={goBack}><ChevLeft size={20} />Back</button></div>;
}

export function Header({ navKey }) {
  const { wish, cart, menuOpen, setMenuOpen, setShopF, bumpRef, user, authReady, setAddrOpen, deliverTo } = useStore();
  const loc = useLoc(), locText = loc ? (deliverTo?.pincode === loc.pin ? placeOf(deliverTo) : [loc.place, loc.pin].filter(Boolean).join(" ") || loc.state) : deliverTo ? placeOf(deliverTo) : "";
  /* a guest sent to log in from the address manager comes back to it */
  useEffect(() => {
    if (!user || navKey === "login") return;   /* wait until the login page has sent them back */
    try { if (!sessionStorage.getItem("sb-addr-open")) return; } catch { return; }
    const t = setTimeout(() => {   /* after App's route-change reset, which runs after this effect */
      try { sessionStorage.removeItem("sb-addr-open"); } catch { /* private mode */ }
      setAddrOpen(true);
    });
    return () => clearTimeout(t);
  }, [user, navKey, setAddrOpen]);
  return (
    <header className="hdr" id="hdr">
      <button className="icon-btn menu-btn" id="menuBtn" type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(true)}>
        <MenuIco />
      </button>
      <a className="brand" href="#/" aria-label="Home">
        <Logo />
      </a>
      <nav className="nav" aria-label="Main">
        {NAV.map(([h, l, r]) => <a key={h} href={h} {...cur(r, navKey)}>{l}</a>)}
      </nav>
      <div className="hdr-r">
        {/* 1. delivery location (real saved address, never a made-up place) */}
        <button className="icon-btn loc-btn" type="button" onClick={() => setAddrOpen(true)}
          aria-label={locText ? `Deliver to ${locText}. Change delivery location` : "Select delivery location"}>
          <PinIco size={22} />
          <span className="loc-t" aria-hidden="true">{locText ? <><small>Deliver to</small><b>{locText}<ChevDown size={14} /></b></> : <b className="one">Select Location<ChevDown size={14} /></b>}</span>
        </button>
        {/* 2. saved list: the heart opens the home grid on "Saved" */}
        <a className="icon-btn wish-btn" id="wishBtn" href="#/s/shop" aria-label={`Saved products, ${wish.length}`}
          onClick={() => { if (wish.length) setShopF("saved"); }}>
          <Heart size={22} w={1.8} />{wish.length > 0 && <span className="wish-n" id="wishN" aria-hidden="true">{wish.length}</span>}
        </a>
        {/* 3. cart with count → the full cart page */}
        <a className="cart-btn" id="cartBtn" ref={bumpRef} href="#/cart" aria-label={itemsLabel(cart.length)}>
          <CartIco /><span className="lbl">Cart</span><span className="n" id="cartN">{cart.length}</span>
        </a>
        {/* 4. request a quote (moves into the menu on small screens) */}
        <a className="btn btn-p btn-sm quote-btn" href="#/s/bulk">Bulk Orders</a>
        {/* 5. profile, always at the far right */}
        {user ? <ProfileMenu /> : <a className="icon-btn acct-btn" href="#/login" aria-label="Log in or create an account" aria-busy={!authReady || undefined}><User /></a>}
      </div>
    </header>
  );
}

/* the signed-in customer's letter avatar and its dropdown (closes on an outside click or Esc) */
function ProfileMenu() {
  const { user, logout } = useStore();
  const [open, setOpen] = useState(false);
  const box = useRef(null), btn = useRef(null);
  useEffect(() => {
    if (!open) return;
    const out = e => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const hash = () => setOpen(false);
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", key); addEventListener("hashchange", hash);
    setTimeout(() => box.current?.querySelector(".pm-i")?.focus(), 30);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); removeEventListener("hashchange", hash); };
  }, [open]);
  const letter = (user.email || "?").trim().charAt(0).toUpperCase();
  const items = [["#/account/profile", "My Profile", UserLine], ["#/account/orders", "My Orders", OrdersIco], ["#/cart", "My Cart", CartIco]];
  const menuKeys = e => {
    const list = [...box.current.querySelectorAll(".pm-i")], i = list.indexOf(document.activeElement);
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (d) { e.preventDefault(); list[(i + d + list.length) % list.length]?.focus(); }
  };
  return (
    <div className="pm" ref={box}>
      <button className="pm-btn" ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${user.name || user.email}`} onClick={() => setOpen(o => !o)}>
        <span className="pm-av" aria-hidden="true">{letter}</span>
      </button>
      {open && <div className="pm-dd" role="menu" aria-label="Account" onKeyDown={menuKeys}>
        <div className="pm-who"><span className="pm-av lg" aria-hidden="true">{letter}</span><span><b>{user.name || "Your account"}</b><small>{user.email}</small></span></div>
        {items.map(([h, l, Ico]) => <a key={h} className="pm-i" role="menuitem" href={h} onClick={() => setOpen(false)}><Ico size={19} />{l}</a>)}
        <button className="pm-i out" role="menuitem" type="button" onClick={async () => { setOpen(false); await logout(); if (/^#\/(account|checkout)/.test(location.hash)) location.hash = "#/"; }}><LogoutIco size={19} />Logout</button>
      </div>}
    </div>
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
  const { menuOpen, setMenuOpen, user } = useStore();
  const closeRef = useRef(null);
  useModal(menuOpen, closeRef, () => { const b = document.getElementById("menuBtn"); b && b.focus({ preventScroll: true }); });
  const links = [...NAV, ["#/about", "About", "about"], ["#/contact", "Contact", "contact"], ["#/cart", "My cart", "cart"],
    ...(user ? [["#/account/profile", "My profile", "account"], ["#/account/orders", "My orders"]] : [["#/login", "Log in / Sign up", "login"]])];
  return (
    <div className={`menu${menuOpen ? " on" : ""}`} id="menu" role="dialog" aria-modal="true" aria-label="Menu"
      onClick={e => { if (e.target.closest("a")) setMenuOpen(false); }}>
      <button className="icon-btn close" ref={closeRef} type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><Close /></button>
      <nav aria-label="Mobile">
        {links.map(([h, l, r]) => <a key={h} href={h} {...cur(r, navKey)}>{l} <span aria-hidden="true">→</span></a>)}
      </nav>
      <div className="mfoot">
        <a href={TEL}>{PHONE}</a><br /><a href={`mailto:${EMAIL}`}>{EMAIL}</a><br />{WHATSAPP && <><a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">WhatsApp us</a><br /></>}HSIDC Food Park, Rai, Sonipat, Haryana
        <a className="btn btn-p" href="#/s/bulk">Bulk Orders</a>
        <a className="btn btn-o" href="#/design/round-cake-base">Design a logo base</a>
      </div>
    </div>
  );
}

/* enquiries: this prototype never sends forms — it prepares an email */
export const MailNote = ({ subj, body }) => (
  <>This prototype does not send forms. <a href={`mailto:${EMAIL}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`}>Open it in your email app</a> or call <a href={TEL}>{PHONE}</a>.</>
);

export function Footer() {
  const { toast } = useStore();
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
            <a className="fbrand" href="#/"><Logo dark loading="lazy" /></a>
            <p>Food-grade paper and board products for bakeries and food businesses.</p>
          </div>
          <nav aria-label="Products"><h4>Products</h4><ul>
            <li><a href="#/products/Cake Bases">Cake Bases</a></li><li><a href="#/products/Pastry Bases">Pastry Bases</a></li>
            <li><a href="#/products/Drum Boards">Drum Boards</a></li><li><a href="#/products/Paper Containers">Paper Containers</a></li></ul></nav>
          <nav aria-label="Company"><h4>Company</h4><ul>
            <li><a href="#/about">About Us</a></li><li><a href="#/contact">Contact Us</a></li>
            <li><a href="#/design/round-cake-base">Logo designer</a></li>
            <li><a href="#/cart">Cart</a></li></ul></nav>
          <nav className="fp" aria-label="Policies"><h4>Policies</h4><ul>
            <li><a href="#/legal/terms">Terms &amp; Conditions</a></li><li><a href="#/legal/privacy">Privacy Policy</a></li>
            <li><a href="#/legal/refunds">Refund &amp; Cancellation</a></li><li><a href="#/legal/shipping">Shipping &amp; Delivery</a></li></ul></nav>
          <div className="fc"><h4>Factory</h4>
            <p><b>Shree Balaji Agro Industries</b><br />Plot No. 452, Industrial Estate, HSIDC, Phase-1, Sec-38, Food Park, Rai, Dist. Sonipat – 131029, Haryana (India)</p>
            <a href={TEL}>{PHONE}</a><br /><a href={`mailto:${EMAIL}`}>{EMAIL}</a>
            {WHATSAPP && <><br /><a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">WhatsApp us</a></>}</div>
        </div>
        <svg className="ft-word" viewBox="0 0 1000 132" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
          <text x="2" y="118" textLength="996" lengthAdjust="spacing">PAPYRON</text></svg>
        <div className="fbot"><span>© 2026 Papyron Bakery & Food Packaging Solutions · Product photos from the 2026–27 catalogue</span>
          <button className="totop" type="button" onClick={() => scrollTo({ top: 0, behavior: REDUCE() ? "auto" : "smooth" })}>Back to top <i aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg></i></button></div>
      </div>
    </footer>
  );
}

/* the cart drawer: every line is priced by the server (/api/cart/quote), which also flags anything
   that can no longer be bought as chosen. Checkout needs an account; the cart is kept through login. */
export function CartSheet() {
  const { cart, setCart, cartOpen, setCartOpen } = useStore();
  const closeRef = useRef(null), lastFocus = useRef(null), x0 = useRef(null);
  const quote = useCartQuote(cart, cartOpen);
  useEffect(() => { if (cartOpen) lastFocus.current = document.activeElement; }, [cartOpen]);
  useModal(cartOpen, closeRef, () => { const l = lastFocus.current; lastFocus.current = null; l && l.focus && l.focus({ preventScroll: true }); });
  const setPacks = (i, v) => setCart(cs => cs.map((c, j) => (j === i ? { ...c, packs: fixQty(byId(c.id), v, c.size) } : c)));
  const anySample = cart.some(c => !isReal(byId(c.id)));
  const lineOf = i => quote?.lines?.[i];
  const blocked = !quote || quote.busy || quote.lines.some(l => l.error);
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
            const p = byId(c.id), l = lineOf(i);
            return (
              <div className="ci" key={lineKey(c)}>
                <div className="im"><img {...picOf(p, c.colour, c.size, "60px")} alt="" /></div>
                <div>
                  <b>{p.name}</b><small>{sizeDot(c.size)}{COLOURS[c.colour]?.n || c.colour}{c.custom ? " · custom printed" : ""} · {c.packs.toLocaleString("en-IN")} {unitOf(p, c.packs)}{inclText(p, l?.freightPaise ? "incl" : null) && <> · <span className="incl">{inclText(p, l?.freightPaise ? "incl" : null)}</span></>}</small>
                  {l?.error && <p className="ci-err" role="alert">{l.error}</p>}
                  <div className="row">
                    {tiersOf(p, c.size) ? (
                      <select className="ci-moq" value={c.packs} aria-label={`${p.name} quantity in pieces`} onChange={e => setPacks(i, e.target.value)}>
                        {tiersOf(p, c.size).map(n => <option key={n} value={n}>{n.toLocaleString("en-IN")} pieces</option>)}
                      </select>
                    ) : (
                    <div className="qty">
                      <button type="button" aria-label="Fewer pieces" disabled={c.packs <= minOf(p)} onClick={() => setPacks(i, c.packs - 1)}>−</button>
                      <CartQty value={c.packs} onCommit={v => setPacks(i, v)} />
                      <button type="button" aria-label="More pieces" onClick={() => setPacks(i, c.packs + 1)}>+</button>
                    </div>)}
                    <button className="rm" type="button" aria-label={`Remove ${p.name}`} onClick={() => setCart(cs => cs.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                </div>
              </div>
            );
          }) : <p className="empty">Your cart is empty — add a product to get started.</p>}
        </div>
        <div className="sh-f"><div className="sum"><span>Total {anySample && <span className="sample">SAMPLE</span>}</span><b>{quote && !quote.busy && !quote.err ? inr(quote.subtotalPaise / 100 + (quote.deliveryIncluded ? quote.roundOff || 0 : 0)) : "…"}</b></div>
          {quote?.err && <p className="ci-err" role="alert">{quote.err}</p>}
          <p>{anySample ? "Prices marked SAMPLE are examples — we confirm the final price before dispatch. " : "Prices include 18% GST. "}{quote?.deliveryIncluded ? `Free delivery to ${LOC?.place || "your area"} (${LOC?.pin || LOC?.state || ""}). ` : "Delivery cost is confirmed with you before dispatch. "}No online payment is taken unless you choose it at checkout.</p>
          {cart.length > 0 && <a className={`btn btn-p${blocked ? " is-off" : ""}`} href="#/checkout" aria-disabled={blocked || undefined}
            onClick={e => { if (blocked) e.preventDefault(); }}>Checkout <span className="ar" aria-hidden="true">→</span></a>}
          {cart.length > 0 && <a className="btn btn-t" href="#/contact" onClick={() => setCartOpen(false)}>Or ask for a bulk quote</a>}</div>
      </aside>
    </>
  );
}
/* server prices for the cart (re-quoted when it changes, while the drawer or checkout is open) */
export function useCartQuote(cart, active = true) {
  const [q, setQ] = useState(null);
  const zone = useLoc()?.zone || "";
  const key = JSON.stringify([zone, cart.map(c => [c.id, c.size, c.colour, c.packs, !!c.custom, c.customId || ""])]);
  useEffect(() => {
    if (!active) return;
    if (!cart.length) { setQ({ lines: [], subtotalPaise: 0, ok: true }); return; }
    let off = false; setQ(x => ({ ...(x || { lines: [] }), busy: true }));
    const t = setTimeout(() => api("cart/quote", { method: "POST", body: { zone: zone || undefined, items: cart.map(c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom, ...(c.customId ? { customId: c.customId } : {}) })) } })
      .then(r => !off && setQ(r)).catch(e => !off && setQ({ lines: [], err: e.message })), 250);
    return () => { off = true; clearTimeout(t); };
  }, [key, active]); // eslint-disable-line react-hooks/exhaustive-deps
  return q;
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
    <div className={`toast${t && !t.off ? " on" : ""}${t?.kind === "err" ? " err" : t?.kind === "good" ? " good" : ""}`} role={t?.kind === "err" ? "alert" : "status"} aria-live={t?.kind === "err" ? "assertive" : "polite"}>
      {t && (t.title ? <><span className="ck" aria-hidden="true">{t.kind === "err" ? "!" : "✓"}</span><span><strong>{t.title}</strong><span>{t.m}</span></span></> : <span>{t.m}</span>)}
    </div>
  );
}

export function BuyBar({ on }) {
  const { buybar } = useStore();
  return (
    <div className={`buybar${on ? " on" : ""}`}>
      <div><span>{buybar?.name}</span><b>{buybar?.price}</b></div>
      <button className="btn btn-p btn-sm" type="button" disabled={!!buybar?.off} onClick={e => buybar?.add(e)}>{buybar?.off ? "Unavailable" : "Add to cart"}</button>
    </div>
  );
}

/* confirm dialog (replaces window.confirm): focus starts on Cancel, Esc cancels */
export function Dialog() {
  const { dialog: d } = useStore();
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!d) return;
    const t = setTimeout(() => cancelRef.current?.focus(), 30);
    const k = e => { if (e.key === "Escape") d.done(false); };
    document.addEventListener("keydown", k);
    return () => { clearTimeout(t); document.removeEventListener("keydown", k); };
  }, [d]);
  if (!d) return null;
  return (
    <div className="dlg-scrim" onClick={e => { if (e.target === e.currentTarget) d.done(false); }}>
      <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgB">
        <h2 id="dlgT">{d.title}</h2>
        {d.body && <div id="dlgB" className="dlg-b">{d.body}</div>}
        <div className="dlg-a">
          <button className="btn btn-o btn-sm" ref={cancelRef} type="button" onClick={() => d.done(false)}>{d.cancel || "Cancel"}</button>
          <button className={`btn btn-sm ${d.danger ? "btn-danger" : "btn-p"}`} type="button" onClick={() => d.done(true)}>{d.ok || "OK"}</button>
        </div>
      </div>
    </div>
  );
}
