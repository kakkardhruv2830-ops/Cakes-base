import { useEffect, useState } from "react";

/* The text of a guide or policy page. The server writes it (backend/src/content.js, legalText.js), so there is one copy
   for the page a search engine reads and the page a customer sees. It holds no text typed by visitors. */
const GOT = new Map();
export function ServerText({ path }) {
  const [html, setHtml] = useState(GOT.get(path) || ""), [bad, setBad] = useState(false), [n, setN] = useState(0);
  useEffect(() => {
    if (html) return;
    let on = true; setBad(false);
    fetch(`/api/content/${path}`, { credentials: "same-origin" }).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { GOT.set(path, j.html); if (on) setHtml(j.html); }).catch(() => on && setBad(true));
    return () => { on = false; };
  }, [path, n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (bad) return <div role="alert"><p>The text didn’t load. Please check your connection and try again.</p><button className="btn btn-p" type="button" onClick={() => setN(x => x + 1)}>Try again</button></div>;
  if (!html) return <div className="view-wait" aria-busy="true" aria-label="Loading"><div className="ck-skel"><i /><i /><i /></div></div>;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
