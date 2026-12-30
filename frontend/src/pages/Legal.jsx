import { LEGAL, legalId } from "../legal.js";
import { ServerText } from "../components/ServerText.jsx";
import "../legal.css";

/* Terms, Privacy, Refund & Cancellation, Shipping & Delivery: /legal/<id>, linked in the footer. The texts, with the
   owner's rules behind them, are in backend/src/legalText.js, so search engines and customers read the same words. */
export function LegalView({ on, kind }) {
  const id = legalId(kind);
  return (
    <section className={on ? "on" : undefined} id="v-legal" aria-label="Policies">
      {on && <div className="page wrap"><div className="lgl">
        <nav className="lgl-nav" aria-label="Policies">{Object.entries(LEGAL).map(([k, t]) => <a key={k} href={`/legal/${k}`} aria-current={k === id ? "page" : undefined}>{t}</a>)}</nav>
        <article className="lgl-tx">
          <h1 className="pt">{LEGAL[id]}</h1>
          <ServerText key={id} path={`legal/${id}`} />
        </article>
      </div></div>}
    </section>
  );
}
