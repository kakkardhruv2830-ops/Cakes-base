import { useEffect, useRef, useState } from "react";
import { CAT_X, CATS, catSlug, GUIDES, EMAIL, FACTS, P, PHONE, REDUCE, TEL } from "../data.js";
import { GuideCards } from "./Guides.jsx";
import { ProductCard } from "../components/ProductCard.jsx";
import { EnquiryNote, useEnquiry } from "../components/EnquiryNote.jsx";
import { Search } from "../icons.jsx";
import { useStore } from "../store.jsx";
import { setHead } from "../head.js";
import { finds } from "../search.js";
import { quiet } from "../nav.js";


/* under a category's products: all sizes, colours and packs, common questions and guides */
function CategoryInfo({ x }) {
  const guides = GUIDES.filter(g => x.guides?.includes(g.slug));
  return <div className="cat-x">
    <h2>Sizes, colours and packs</h2>
    <table className="cat-t"><thead><tr><th>Product</th><th>Sizes</th><th>Colours</th><th>Pieces per pack (depends on size)</th></tr></thead>
      <tbody>{x.rows.map(r => <tr key={r.id}><td><a href={`/products/${r.id}`}>{r.name}</a></td><td data-l="Sizes">{r.sizes}</td><td data-l="Colours">{r.colours}</td><td data-l="Pieces per pack (depends on size)">{r.packs}</td></tr>)}</tbody></table>
    {x.faq.length > 0 && <><h2>Questions and answers</h2><div className="cat-q">{x.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></>}
    {guides.length > 0 && <><h2>Guides</h2><GuideCards list={guides} h="h3" /></>}
  </div>;
}

/* products page: category tabs + search */
export function Products({ on, cat, n }) {
  const [pCat, setPCat] = useState(() => (CATS.includes(cat) ? cat : "All"));   /* right from the first moment, so nothing jumps */
  const [q, setQ] = useState("");
  const [nonce, setNonce] = useState(0);
  const tabs = useRef(null);
  useEffect(() => { if (on) { setPCat(CATS.includes(cat) ? cat : "All"); setNonce(0); } }, [on, cat, n]);
  const info = pCat === "All" ? null : CAT_X[pCat];
  const list = P.filter(p => (pCat === "All" || p.cat === pCat) && finds(p, q));
  const pick = (c, e) => {
    const b = e.currentTarget, el = tabs.current;
    el.scrollTo({ left: b.offsetLeft - el.clientWidth / 2 + b.offsetWidth / 2, behavior: REDUCE() ? "auto" : "smooth" });
    setPCat(c); setNonce(x => x + 1);
    quiet(c === "All" ? "/products" : `/categories/${catSlug(c)}`); setHead({ v: "products" }, "Products — Papyron");
  };
  return (
    <section className={on ? "on" : undefined} id="v-products" aria-label="Products"><div className="page wrap">
      <h1 className="pt">{pCat === "All" ? "All products" : info?.h1 || pCat}</h1>
      {info?.intro && <p className="gd-in">{info.intro}</p>}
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
      {list.some(p => p.sample) && <p className="note-s">Prices marked SAMPLE are examples from Indian wholesale listings — final rates depend on quantity and printing.</p>}
      {info?.rows?.length > 0 && !q && <CategoryInfo x={info} />}
    </div></section>
  );
}

export function About({ on }) {
  return (
    <section className={on ? "on" : undefined} id="v-about" aria-label="About"><div className="page wrap">
      <span className="kicker" style={{ marginTop: 8 }}>About us</span>
      <h1 className="pt" style={{ marginTop: 14, maxWidth: "14ch" }}>Food-grade paper and board, <span className="it">made in Haryana.</span></h1>
      <div className="prose">
        <p>Papyron makes food-grade paper and board products for bakeries and food businesses. We work from the HSIDC Industrial Estate Food Park in Rai, Sonipat, Haryana.</p>
        <p>Our range covers five families. Cake bases and pastry bases carry cakes and slices to the counter and into the box. Drum boards hold heavy and tiered cakes. Kraft containers and white paper containers are for packing and delivering food.</p>
      </div>
      <div className="facts">{FACTS.map(([b, s]) => <div key={b}><b>{b}</b><span>{s}</span></div>)}</div>
      <div className="cta" style={{ marginTop: 48 }}><div><h2 className="h2">See the range.</h2><p>Cake bases, pastry bases, drum boards and paper containers.</p></div>
        <div className="actions"><a className="btn btn-w" href="/products">Explore products</a><a className="btn btn-ow" href="/contact">Contact us</a></div></div>
    </div></section>
  );
}

/* a web address that leads nowhere (the server answers 404 for it) */
function NotFound({ product }) {
  return (<><h1 className="pt" style={{ maxWidth: "16ch" }}>{product ? "This product isn’t here any more." : "Page not found"}</h1>
    <div className="prose"><p>{product ? "It may have been renamed or taken off the shop." : "This page doesn’t exist or has moved."} Everything we sell is on the products page.</p></div>
    <div style={{ marginTop: 24, display: "flex", flexWrap: "wrap", gap: 10 }}><a className="btn btn-p" href="/products">See all products</a><a className="btn btn-o" href="/">Home</a></div></>);
}
export const Missing = ({ on, product }) => <section className={on ? "on" : undefined} id="v-missing" aria-label="Page not found"><div className="page wrap">{on && <NotFound product={product} />}</div></section>;

export function Contact({ on }) {
  const { quoteMsg, setQuoteMsg } = useStore();
  const [f, setF] = useState({ n: "", p: "", c: "" });
  const { st, send, nRef, pRef } = useEnquiry("CONTACT", () => { setF({ n: "", p: "", c: "" }); setQuoteMsg(""); });
  const submit = e => { e.preventDefault(); send({ name: f.n, phone: f.p, product: f.c, message: quoteMsg }); };
  const fld = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) });
  return (
    <section className={on ? "on" : undefined} id="v-contact" aria-label="Contact"><div className="page wrap">
      <h1 className="pt">Contact &amp; quotes</h1>
      <div className="cgrid">
        <div className="cinfo">
          <div className="place"><b>Call or email</b><a className="big" href={TEL}>{PHONE}</a><br /><a className="big" style={{ fontSize: 16 }} href={`mailto:${EMAIL}`}>{EMAIL}</a></div>
          <div className="place"><b>Factory</b><strong>Shree Balaji Agro Industries</strong><br />Plot No. 452, Industrial Estate, HSIDC, Phase-1,<br />Sec-38, Food Park, Rai, Dist. Sonipat – 131029,<br />Haryana (India)</div>
        </div>
        <form className="q" noValidate onSubmit={submit}>
          <h2 className="h3">Bulk Orders</h2>
          <label htmlFor="qn">Name</label><input id="qn" ref={nRef} required autoComplete="name" {...fld("n")} />
          <label htmlFor="qp">Phone</label><input id="qp" ref={pRef} type="tel" required autoComplete="tel" inputMode="tel" {...fld("p")} />
          <label htmlFor="qc">Product</label>
          <select id="qc" {...fld("c")}><option value="">Any product</option>{P.map(p => <option key={p.id}>{p.name}</option>)}</select>
          <label htmlFor="qm">Message</label><textarea id="qm" placeholder="Sizes, colours, quantity, logo printing…" value={quoteMsg} onChange={e => setQuoteMsg(e.target.value)} />
          <button className="btn btn-p" type="submit" disabled={st?.busy}>{st?.busy ? "Sending…" : "Send enquiry"}</button>
          <EnquiryNote st={st} />
        </form>
      </div>
    </div></section>
  );
}
