import { altOf, byId, GUIDES, pic } from "../data.js";
import { ServerText } from "../components/ServerText.jsx";
import "../legal.css";
import "../guides.css";

/* /guides and /guides/<name>: short articles that help a customer choose. The list and the texts come from the server. */
const photoAlt = g => { const p = byId(g.of); return p?.alt?.[g.photo] || (p ? altOf(p, p.colours[0]) : g.title); };
export const GuideCards = ({ list, h: H = "h2" }) => <div className="gd-list">{list.map(g => <a key={g.slug} className="gd-card" href={`/guides/${g.slug}`}>
  <span className="gd-pic"><img {...pic(g.photo, "(min-width:1024px) 30vw, 112px")} alt="" loading="lazy" decoding="async" /></span>
  <span className="gd-tx"><H className="h3">{g.title}</H><span>{g.desc}</span></span></a>)}</div>;
export function GuidesView({ on, slug }) {
  const g = on && slug ? GUIDES.find(x => x.slug === slug) : null;
  return (
    <section className={on ? "on" : undefined} id="v-guides" aria-label="Guides">
      {on && <div className="page wrap">
        {!g ? <><h1 className="pt">Bakery packaging guides</h1><p className="gd-in">Short, practical guides to cake board sizes, drum boards, pastry bases, logo printing and paper food containers.</p><GuideCards list={GUIDES} /></>
          : <>
            <nav className="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">›</span><a href="/guides">Guides</a></nav>
            <article className="lgl-tx gd-art">
              <h1 className="pt">{g.title}</h1>
              <div className="gd-hero"><img {...pic(g.photo, "(min-width:800px) 760px, 92vw")} alt={photoAlt(g)} fetchPriority="high" /></div>
              <ServerText key={g.slug} path={`guides/${g.slug}`} />
            </article>
            <h2 className="gd-more">More guides</h2><GuideCards list={GUIDES.filter(x => x.slug !== g.slug).slice(0, 3)} h="h3" />
          </>}
      </div>}
    </section>
  );
}
