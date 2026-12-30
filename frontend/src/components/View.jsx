import { Component, lazy, Suspense, useRef, useState } from "react";

/* A page of the shop as its own file: downloaded when it is first opened, then kept (its choices and scroll-free state
   stay, as before). While it loads there is a quiet skeleton; if the download fails, a way to try again. */
const Wait = () => <section className="on" aria-busy="true" aria-label="Loading"><div className="page wrap view-wait"><div className="ck-skel"><i /><i /><i /></div></div></section>;
class Catch extends Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() {
    if (!this.state.bad) return this.props.children;
    return this.props.on ? <section className="on" aria-label="Page not loaded"><div className="page wrap view-wait" role="alert"><h1 className="pt">This page didn’t load.</h1><p>Please check your connection and try again.</p><button className="btn btn-p" type="button" onClick={() => location.reload()}>Try again</button></div></section> : null;
  }
}
/* a page that is already downloaded opens at once, without the skeleton in between */
export const page = (load, name) => {
  let M; const get = () => load().then(m => ({ default: (M = m[name]) })), L = lazy(get);
  const C = props => { const [X] = useState(() => M || L); return <X {...props} />; };
  C.load = get; return C;
};
export function View({ of: C, on, ...props }) {
  const seen = useRef(false); if (on) seen.current = true;
  if (!seen.current) return null;
  return <Catch on={on}><Suspense fallback={on ? <Wait /> : null}><C on={on} {...props} /></Suspense></Catch>;
}
/* the pages most customers open next, fetched when the browser has nothing else to do (not on "save data") */
export function warm(list) {
  if (navigator.connection?.saveData) return;
  const load = () => (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => list.forEach(C => C.load().catch(() => {})));
  if (document.readyState === "complete") load(); else addEventListener("load", load, { once: true });
}
