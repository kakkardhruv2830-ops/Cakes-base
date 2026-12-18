import { useEffect, useRef, useState } from "react";
import { CATS, COLOURS, EMAIL, FACTS, P, PHONE, REDUCE, TEL } from "../data.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { Honeypot, SendNote, submitEnquiry } from "../components/Chrome.jsx";
import { Search } from "../icons.jsx";
import { toApiItem } from "../api.js";
import { useStore } from "../store.jsx";

const Crumbs = ({ here }) => <nav className="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><i>/</i><span>{here}</span></nav>;

/* products page: category tabs + search */
export function Products({ on, cat, n }) {
  const [pCat, setPCat] = useState("All");
  const [q, setQ] = useState("");
  const [nonce, setNonce] = useState(0);
  const tabs = useRef(null);
  useEffect(() => { if (on) { setPCat(CATS.includes(cat) ? cat : "All"); setNonce(0); } }, [on, cat, n]);
  const query = q.trim().toLowerCase();
  const list = P.filter(p => (pCat === "All" || p.cat === pCat) &&
    (!query || [p.name, p.cat, p.short, p.range, ...p.colours.map(c => COLOURS[c].n), ...p.sizes.flat()].join(" ").toLowerCase().includes(query)));
  const pick = (c, e) => {
    const b = e.currentTarget, el = tabs.current;
    el.scrollTo({ left: b.offsetLeft - el.clientWidth / 2 + b.offsetWidth / 2, behavior: REDUCE() ? "auto" : "smooth" });
    setPCat(c); setNonce(x => x + 1);
  };
  return (
    <section className={on ? "on" : undefined} id="v-products" aria-label="Products"><div className="page wrap">
      <Crumbs here="Products" />
      <h1 className="pt">All products</h1>
      <div className="tools">
        <div className="tabs" ref={tabs} role="group" aria-label="Filter by category">
          {CATS.map(c => <button key={c} type="button" aria-pressed={c === pCat} onClick={e => pick(c, e)}>{c}</button>)}
        </div>
        <label className="search"><span className="sr">Search products</span><Search />
          <input type="search" placeholder="Search: gold, 30 cm, tart…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} /></label>
      </div>
      <p className="count" aria-live="polite">{list.length}{list.length === 1 ? " product" : " products"}</p>
      <div className="pgrid">
        {list.length ? list.map((p, i) => <ProductCard key={`${p.id}-${nonce}`} p={p} i={i} anim={nonce > 0} />) : <p className="empty">No products match.</p>}
      </div>
      <p className="note-s">Sample prices per piece, from Indian wholesale listings — final rates depend on quantity and printing.</p>
    </div></section>
  );
}

export function About({ on }) {
  return (
    <section className={on ? "on" : undefined} id="v-about" aria-label="About"><div className="page wrap">
      <Crumbs here="About" />
      <span className="kicker" style={{ marginTop: 8 }}>About us</span>
      <h1 className="pt" style={{ marginTop: 14, maxWidth: "14ch" }}>Food-grade paper and board, <span className="it">made in Haryana.</span></h1>
      <div className="prose">
        <p>Shree Balaji Agro Industries makes food-grade paper and board products for bakeries and food businesses. We work from the HSIDC Industrial Estate Food Park in Rai, Sonipat, Haryana.</p>
        <p>Our range covers three families. Cake and pastry bases carry cakes and slices to the counter and into the box. Drum boards hold heavy and tiered cakes. Kraft and white paper containers are for packing and delivering food.</p>
      </div>
      <div className="facts">{FACTS.map(([b, s]) => <div key={b}><b>{b}</b><span>{s}</span></div>)}</div>
      <div className="cta" style={{ marginTop: 48 }}><div><h2 className="h2">See the range.</h2><p>Cake bases, pastry bases, drum boards and paper containers.</p></div>
        <div className="actions"><a className="btn btn-w" href="#/products">Explore products</a><a className="btn btn-ow" href="#/contact">Contact us</a></div></div>
    </div></section>
  );
}

export function Contact({ on }) {
  const { toast, quoteMsg, setQuoteMsg, quoteItems, setQuoteItems, setCart } = useStore();
  const [f, setF] = useState({ n: "", p: "", e: "", c: "", hp: "" });
  const [ok, setOk] = useState(null);
  const nRef = useRef(null), pRef = useRef(null);
  const submit = async e => {
    e.preventDefault();
    if (ok?.sending) return;
    const n = f.n.trim(), ph = f.p.trim();
    if (!n || !ph) { toast("Please add your name and phone number."); (n ? pRef : nRef).current.focus(); return; }
    const items = quoteItems.map(toApiItem);
    setOk({ sending: true });
    const r = await submitEnquiry({ kind: "quote", name: n, phone: ph, email: f.e.trim(), product: f.c, message: quoteMsg, items, website: f.hp },
      { subj: "Quote request — " + n, body: `Name: ${n}\nPhone: ${ph}\n${f.e ? `Email: ${f.e}\n` : ""}Product: ${f.c || "Any"}\n\n${quoteMsg}` }, toast);
    /* sent: the cart that went with it is done */
    if (r?.ref) { if (items.length) setCart([]); setQuoteItems([]); setQuoteMsg(""); setF({ n: "", p: "", e: "", c: "", hp: "" }); }
    setOk(r && r.ref ? { ...r, cart: items.length > 0 } : r);
  };
  const fld = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) });
  return (
    <section className={on ? "on" : undefined} id="v-contact" aria-label="Contact"><div className="page wrap">
      <Crumbs here="Contact" />
      <h1 className="pt">Contact &amp; quotes</h1>
      <div className="cgrid">
        <div className="cinfo">
          <div className="place"><b>Call or email</b><a className="big" href={TEL}>{PHONE}</a><br /><a className="big" style={{ fontSize: 16 }} href={`mailto:${EMAIL}`}>{EMAIL}</a></div>
          <div className="place"><b>Factory</b>Plot No. 452, Industrial Estate, HSIDC, Phase-1,<br />Sec-38, Food Park, Rai, Dist. Sonipat – 131029,<br />Haryana (India)</div>
        </div>
        <form className="q" noValidate onSubmit={submit}>
          <h2 className="h3">Request a quote</h2>
          <label htmlFor="qn">Name</label><input id="qn" ref={nRef} required autoComplete="name" {...fld("n")} />
          <label htmlFor="qp">Phone</label><input id="qp" ref={pRef} type="tel" required autoComplete="tel" inputMode="tel" {...fld("p")} />
          <label htmlFor="qe">Email <span style={{ color: "var(--faint)", fontWeight: 400 }}>(optional)</span></label><input id="qe" type="email" autoComplete="email" inputMode="email" {...fld("e")} />
          <label htmlFor="qc">Product</label>
          <select id="qc" {...fld("c")}><option value="">Any product</option>{P.map(p => <option key={p.id}>{p.name}</option>)}</select>
          <label htmlFor="qm">Message</label><textarea id="qm" placeholder="Sizes, colours, quantity, logo printing…" value={quoteMsg} onChange={e => setQuoteMsg(e.target.value)} />
          {quoteItems.length > 0 && <p className="hint">Your cart ({quoteItems.length} item{quoteItems.length === 1 ? "" : "s"}{quoteItems.some(c => c.logoId) ? ", with your logo" : ""}) is sent with this request. <button type="button" className="linkish" onClick={() => setQuoteItems([])}>Don’t send it</button></p>}
          <Honeypot value={f.hp} onChange={hp => setF({ ...f, hp })} />
          <button className="btn btn-p" type="submit" disabled={!!ok?.sending}>{ok?.sending ? "Sending…" : "Send enquiry"}</button>
          <p className="ok" role="status" style={ok ? { display: "block" } : undefined}>{ok && <SendNote s={ok} />}</p>
        </form>
      </div>
    </div></section>
  );
}
