import { go } from "../nav.js";
import { useLayoutEffect, useRef, useState } from "react";
import { entryOf, P, SF } from "../data.js";
import { orderWithFeature, ProductCard } from "../components/ProductCard.jsx";
import { CartIco, Search } from "../icons.jsx";
import { useStore } from "../store.jsx";

/* 4 · ALL PRODUCTS — featured grid with filters, search and sort */
export function Shop() {
  const { wish, cart, shopF, setShopF } = useStore();
  const [q, setQ] = useState(""), [sort, setSort] = useState("feat");
  const [nonce, setNonce] = useState(0);          /* bumping it remounts the cards so they animate in */
  const grid = useRef(null), filt = useRef(null);
  const anim = nonce > 0;

  const query = q.trim().toLowerCase();
  let list = shopF === "saved" ? P.filter(p => wish.includes(p.id)) : P.filter(p => shopF === "All" || p.cat === shopF);
  if (query) list = list.filter(p => (p.name + " " + p.cat + " " + p.short).toLowerCase().includes(query));
  if (sort === "lo") list = [...list].sort((a, b) => entryOf(a).total - entryOf(b).total);
  else if (sort === "hi") list = [...list].sort((a, b) => entryOf(b).total - entryOf(a).total);
  else if (sort === "az") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  const { list: shown, f } = orderWithFeature(list, shopF === "All" && !query && sort === "feat");
  const promo = list.length > 0 && shopF !== "saved";

  const filters = [...SF];
  if (wish.length || shopF === "saved") filters.push(["saved", `♥ Saved (${wish.length})`]);
  const pickF = v => { setShopF(v); setNonce(n => n + 1); };

  /* the promo tile takes whatever is left of the last row (or a full row when only a narrow cell is left) */
  useLayoutEffect(() => {
    const g = grid.current;
    const fit = () => {
      const pr = g.querySelector(".pc-promo"); if (!pr || !g.clientWidth) return;   /* hidden page: the observer measures it once it shows */
      pr.style.gridColumn = "";   /* an old, wider span would add extra columns to the count below */
      const cols = getComputedStyle(g).gridTemplateColumns.split(" ").length, cw = g.clientWidth / cols;
      const used = [...g.children].filter(c => c !== pr).reduce((n, c) => n + (c.classList.contains("pc-f") ? Math.min(2, cols) : 1), 0), r = used % cols;
      let span = r ? cols - r : cols; if (span === 1 && cw < 240) span = cols;
      pr.style.gridColumn = `span ${span}`; pr.classList.toggle("narrow", span === 1);
    };
    fit();
    if (!("ResizeObserver" in window)) return;
    const ro = new ResizeObserver(fit); ro.observe(g);
    return () => ro.disconnect();
  });

  /* keep the active filter pill in view */
  useLayoutEffect(() => {
    const el = filt.current, on = el.querySelector('[aria-pressed="true"]');
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
  }, [shopF, wish.length]);

  return (
    <section className="sec" id="s-shop" aria-labelledby="shH" style={{ paddingTop: 24 }}>
      <div className="wrap">
        <div className="shop-h">
          <div className="sec-t" style={{ margin: 0 }}><span className="kicker" data-rv="">Shop the range</span>
            <h2 className="hx serif" id="shH" data-rv="">Every bake deserves <br className="br-d" />a better base.</h2>
            <p className="shop-lead">Gold cake bases, pastry bases, drum boards and kraft containers. Ask for a sample, then order in bulk — with your logo printed on round cake bases.</p></div>
          <div className="shop-tools">
            <label className="shop-q"><Search size={16} /><input type="search" placeholder="Search bases, boards…" aria-label="Search products" autoComplete="off"
              value={q} onChange={e => setQ(e.target.value)} /></label>
            <button className="shop-cart" type="button" aria-label={`Open cart, ${cart.length} item${cart.length === 1 ? "" : "s"}`} onClick={() => { go("/cart"); }}>
              <CartIco size={16} w={2} />Cart <span className="n">{cart.length}</span></button>
          </div>
        </div>
        <div className="shop-tb">
          <div className="seg-f" id="shopF" ref={filt} role="group" aria-label="Filter products">
            {filters.map(([v, l]) => (
              <button key={v} type="button" aria-pressed={v === shopF} onClick={() => pickF(v)}>
                {l}{v !== "saved" && <span className="n">{v === "All" ? P.length : P.filter(p => p.cat === v).length}</span>}
              </button>
            ))}
          </div>
          <div className="shop-meta"><span aria-live="polite">{list.length} product{list.length === 1 ? "" : "s"}</span>
            <label className="shop-sort">Sort: <select aria-label="Sort products" value={sort} onChange={e => { setSort(e.target.value); setNonce(n => n + 1); }}>
              <option value="feat">Featured</option><option value="lo">Price: low to high</option><option value="hi">Price: high to low</option><option value="az">Name A–Z</option>
            </select></label></div>
        </div>
        <div className="pgrid" ref={grid}>
          {shown.length ? shown.map((p, i) => <ProductCard key={`${p.id}-${nonce}`} p={p} i={i} feat={p === f} anim={anim} />)
            : <p className="empty">No products match.</p>}
          {promo && (
            <aside className="pc-promo" aria-label="Bulk and custom orders">
              <div><span className="k">Bulk &amp; custom</span><h3>Your logo on every base, by the carton.</h3>
                <p>Logo printing on cake bases and pastry bases. Final rates depend on quantity and printing — send us your list for a quote.</p></div>
              <div className="acts"><a className="btn btn-p" href="/contact">Request a bulk quote</a><a className="btn btn-o" href="/products">View all products</a></div>
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}
