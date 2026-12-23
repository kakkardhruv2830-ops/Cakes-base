import { useEffect, useState } from "react";
import { api } from "../api.js";
import { hasSize } from "../size.js";
import { SupportIco } from "../icons.jsx";
import { PHONE, TEL } from "../data.js";

/* Contact Support for one order (owner, 21 Dec 2026): the customer tells us what is wrong with the order or
   one of its products. Saved with the order and sent to the PAPYRON team; not the bulk enquiry form. */
const when = d => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function OrderSupport({ number }) {
  const N = encodeURIComponent(number);
  const [o, setO] = useState(null), [issues, setIssues] = useState({}), [reqs, setReqs] = useState([]), [e, setE] = useState("");
  const [f, setF] = useState({ issue: "", itemId: "", message: "", phone: "" });
  const [bad, setBad] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [sent, setSent] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([api(`orders/${N}`), api(`orders/${N}/support`)]).then(([a, b]) => {
      if (!live) return;
      setO(a.order); setIssues(b.issues); setReqs(b.requests);
      setF(x => ({ ...x, phone: a.order.shippingAddress?.phone || "" }));
    }).catch(x => live && setE(x.message));
    return () => { live = false; };
  }, [N]);
  const set = k => ev => { setF(x => ({ ...x, [k]: ev.target.value })); setBad(b => ({ ...b, [k]: "" })); };

  const submit = async ev => {
    ev.preventDefault(); setErr("");
    const b = {};
    if (!f.issue) b.issue = "Please choose what the problem is.";
    if (f.message.trim().length < 10) b.message = "Please describe the problem (at least 10 characters).";
    if (f.phone && !/^[0-9+\- ]{6,20}$/.test(f.phone.trim())) b.phone = "Enter a valid phone number.";
    setBad(b); if (Object.keys(b).length) { document.getElementById(`sp-${Object.keys(b)[0]}`)?.focus(); return; }
    setBusy(true);
    try {
      const r = await api(`orders/${N}/support`, { method: "POST", body: { issue: f.issue, itemId: f.itemId ? +f.itemId : null, message: f.message.trim(), phone: f.phone.trim() || undefined } });
      setReqs(x => [r.request, ...x]); setSent(true); setF(x => ({ ...x, issue: "", itemId: "", message: "" }));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  if (e) return <div className="sp"><div className="form-msg err" role="alert">{e}</div></div>;
  if (!o) return <div className="sp"><div className="ck-skel" aria-busy="true"><i /><i /></div></div>;
  const items = o.items.map((i, k) => ({ id: i.id, label: [i.name, hasSize(i.size) && i.size, i.colour].filter(Boolean).join(" — ") + ` (${i.qty} pcs)`, k }));

  return (
    <div className="sp">
      <header className="sp-head"><SupportIco size={40} /><div><h1 className="acx-h">Contact <em>Support</em></h1>
        <p>Tell us what went wrong with order <b>{o.number}</b>. Our team will get back to you.</p></div></header>
      {sent && <div className="form-msg ok" role="status">Thank you — we've received your request and will contact you soon.</div>}
      <form className="sp-card" noValidate onSubmit={submit}>
        {err && <div className="form-msg err" role="alert">{err}</div>}
        <div className={`fld${bad.issue ? " bad" : ""}`}><label htmlFor="sp-issue">What is the problem? *</label>
          <div className="fld-in"><select id="sp-issue" value={f.issue} onChange={set("issue")} aria-invalid={!!bad.issue} aria-describedby={bad.issue ? "sp-issue-e" : undefined}>
            <option value="">Choose a problem</option>{Object.entries(issues).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          {bad.issue && <small className="sp-e" id="sp-issue-e">{bad.issue}</small>}</div>
        <div className="fld"><label htmlFor="sp-itemId">Which product?</label>
          <div className="fld-in"><select id="sp-itemId" value={f.itemId} onChange={set("itemId")}>
            <option value="">The whole order</option>{items.map(i => i.id ? <option key={i.k} value={i.id}>{i.label}</option> : null)}</select></div></div>
        <div className={`fld${bad.message ? " bad" : ""}`}><label htmlFor="sp-message">Describe the problem *</label>
          <textarea id="sp-message" className="co-ta" rows={5} maxLength={2000} value={f.message} onChange={set("message")} placeholder="e.g. 20 pieces arrived with bent edges"
            aria-invalid={!!bad.message} aria-describedby={bad.message ? "sp-message-e" : undefined} />
          {bad.message && <small className="sp-e" id="sp-message-e">{bad.message}</small>}</div>
        <div className={`fld${bad.phone ? " bad" : ""}`}><label htmlFor="sp-phone">Phone number to reach you</label>
          <div className="fld-in"><input id="sp-phone" type="tel" inputMode="tel" maxLength={20} value={f.phone} onChange={set("phone")} autoComplete="tel" /></div>
          {bad.phone && <small className="sp-e">{bad.phone}</small>}</div>
        <button className="btn btn-p sp-send" type="submit" disabled={busy}>{busy ? "Sending…" : "Send to support"}</button>
        <p className="sp-call">Urgent? Call us on <a href={TEL}>{PHONE}</a></p>
      </form>
      {reqs.length > 0 && <section className="sp-card" aria-label="Your requests"><h2>Your requests for this order</h2>
        <ul className="sp-list">{reqs.map(r => <li key={r.id}><div><b>{r.issueLabel}</b><span className={`pill ${r.status === "OPEN" ? "st-progress" : "st-delivered"}`}>{r.status === "OPEN" ? "Open" : "Resolved"}</span></div>
          <small>{r.item} · {when(r.at)}</small><p>{r.message}</p></li>)}</ul></section>}
    </div>
  );
}
