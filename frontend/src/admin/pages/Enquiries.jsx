import { useState } from "react";
import { useAdmin, dt } from "../ctx.js";
import { Btn, Empty, ErrorBox, PageHead, Skel, useLoad } from "../ui.jsx";

/* Bulk enquiries sent from the website's footer form and Contact page */
export function Enquiries() {
  const { can, call, notify, refreshNoti } = useAdmin();
  const [tab, setTab] = useState("OPEN"), [busy, setBusy] = useState(0);
  const [d, reload, err] = useLoad("enquiries?status=" + tab);
  const mark = async (r, status) => {
    setBusy(r.id);
    try { await call(`enquiries/${r.id}`, { method: "POST", body: { status } }); notify(status === "DONE" ? "Marked done." : "Moved back to New."); reload(); refreshNoti(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(0); }
  };
  const list = d?.status === tab ? d.enquiries : null;
  return <div className="ad-page">
    <PageHead title="Bulk *Enquiries*" sub="Sent by customers from the enquiry forms on the website." />
    <div className="ad-seg" style={{ "--n": 2, maxWidth: 420 }} role="group" aria-label="Show enquiries">
      {[["OPEN", "New", d?.open], ["DONE", "Done", d?.done]].map(([k, l, n]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{n != null && ` (${n})`}</button>)}</div>
    {err && <ErrorBox e={err} retry={reload} />}
    {!list ? !err && <div className="ad-card"><Skel rows={4} /></div> : !list.length ? <div className="ad-card"><Empty icon="mail" title={tab === "OPEN" ? "No new enquiries" : "Nothing marked done yet"}>{tab === "OPEN" ? "Enquiries appear here as soon as a customer sends one." : "Enquiries you mark as done are kept here."}</Empty></div>
      : <ul className="ad-sup">{list.map(r => <li key={r.id} className={r.status === "OPEN" ? "open" : undefined}>
        <div className="ad-sup-h"><b>{r.name}</b><span className={`ad-pill ${r.status === "OPEN" ? "amber" : "green"}`}>{r.status === "OPEN" ? "New" : "Done"}</span></div>
        <small>{dt(r.at)} · {r.source === "CONTACT" ? "Contact page" : "Footer form"}</small>
        <a className="ad-enq-tel" href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}>{r.phone}</a>
        {r.product && <p><b>Product:</b> {r.product}</p>}{r.message && <p>{r.message}</p>}
        {can("orders:write") && (r.status === "OPEN" ? <Btn kind="ghost sm" icon="ok" busy={busy === r.id} onClick={() => mark(r, "DONE")}>Mark done</Btn>
          : <Btn kind="ghost sm" icon="reset" busy={busy === r.id} onClick={() => mark(r, "OPEN")}>Move back to New</Btn>)}
      </li>)}</ul>}
    {list && list.length < (tab === "OPEN" ? d.open : d.done) && <p className="ad-muted">Showing the latest {list.length}.</p>}
  </div>;
}
