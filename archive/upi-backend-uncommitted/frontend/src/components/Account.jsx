import { useEffect, useRef, useState } from "react";
import { account, auth, lookupPin } from "../api.js";
import { useStore } from "../store.jsx";
import { Close } from "../icons.jsx";

/* Customer login, saved addresses and the address form. Used by the login popup, #/checkout and #/account. */

export const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
/* India Post spells some states differently ("Andaman & Nicobar Islands", "Pondicherry") */
const norm = s => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const ALIAS = { pondicherry: "Puducherry", orissa: "Odisha", newdelhi: "Delhi", nctofdelhi: "Delhi", dadraandnagarhaveli: "Dadra and Nagar Haveli and Daman and Diu", damananddiu: "Dadra and Nagar Haveli and Daman and Diu" };
export const matchState = s => STATES.find(x => norm(x) === norm(s)) || ALIAS[norm(s)] || s;

/* ---------- login: email → 6-digit code ---------- */
export function Login({ intro, onDone }) {
  const { setUser } = useStore();
  const [email, setEmail] = useState(() => { try { return localStorage.getItem("sb-email") || ""; } catch { return ""; } });
  const [code, setCode] = useState("");
  const [step, setStep] = useState("email");      /* email | code */
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);           /* { err } | { info } */
  const [wait, setWait] = useState(0);            /* seconds until "send again" */
  const codeRef = useRef(null), emailRef = useRef(null);
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { (step === "code" ? codeRef : emailRef).current?.focus(); }, [step]);

  const send = async e => {
    e?.preventDefault();
    if (busy) return;
    const em = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { setMsg({ err: "Please enter a valid email address." }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await auth.request(em);
      try { localStorage.setItem("sb-email", em); } catch { /* private mode */ }
      setEmail(em); setStep("code"); setCode(""); setWait(30);
      setMsg({ info: `We sent a 6-digit code to ${em}. It works for ${r.minutes} minutes — check spam if you don’t see it.` });
    } catch (x) { setMsg({ err: x.status === 0 ? "We could not reach our server. Please try again." : x.message }); }
    finally { setBusy(false); }
  };
  const verify = async e => {
    e.preventDefault();
    if (busy) return;
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) { setMsg({ err: "Enter the 6-digit code from the email." }); return; }
    setBusy(true); setMsg(null);
    try { const u = await auth.verify(email, c); setUser(u); onDone?.(u); }
    catch (x) { setMsg({ err: x.message }); setCode(""); codeRef.current?.focus(); }
    finally { setBusy(false); }
  };

  return (
    <div className="acc-login">
      <h2 className="h3" id="lgmH">{step === "email" ? "Log in or sign up" : "Enter your code"}</h2>
      {intro && step === "email" && <p className="hint">{intro}</p>}
      {step === "email" ? (
        <form className="q" noValidate onSubmit={send}>
          <label htmlFor="lgE">Email</label>
          <input id="lgE" ref={emailRef} type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          {msg?.err && <p className="adm-err" role="alert">{msg.err}</p>}
          <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Sending…" : "Send login code"}</button>
          <p className="hint">No password needed. Your invoice is emailed to this address.</p>
        </form>
      ) : (
        <form className="q" noValidate onSubmit={verify}>
          {msg?.info && <p className="acc-info" role="status">{msg.info}</p>}
          <label htmlFor="lgC">6-digit code</label>
          <input id="lgC" ref={codeRef} className="acc-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" />
          {msg?.err && <p className="adm-err" role="alert">{msg.err}</p>}
          <button className="btn btn-p" type="submit" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Log in"}</button>
          <div className="acc-row">
            <button type="button" className="linkish" onClick={() => { setStep("email"); setMsg(null); }}>Change email</button>
            <button type="button" className="linkish" disabled={!!wait || busy} onClick={send}>{wait ? `Send again in ${wait}s` : "Send a new code"}</button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ---------- the login popup: a native modal dialog, so the page behind cannot be clicked or tabbed into ---------- */
export function LoginModal({ open, onClose, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const d = ref.current;
    d.showModal();
    d.querySelector("input")?.focus();
    document.body.style.overflow = "hidden";
    return () => { d.close(); document.body.style.overflow = ""; };
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className="lgm" aria-labelledby="lgmH" onCancel={e => { e.preventDefault(); onClose(); }}>
      <div className="lgm-in">
        <div className="lgm-side">
          <img src="assets/logo.webp" alt="" width="44" height="48" />
          <b>SHREE BALAJI</b>
          <p>Log in to place orders, save delivery addresses and get your invoices by email.</p>
        </div>
        <div className="lgm-body">
          <button type="button" className="icon-btn lgm-x" aria-label="Close login" onClick={onClose}><Close size={20} w={2} /></button>
          <Login onDone={onDone} />
        </div>
      </div>
    </dialog>
  );
}
/* what a page shows in place of its content until the customer logs in */
export function LoginGate({ text }) {
  const { setLoginAsk } = useStore();
  return (
    <div className="co-box acc-solo lgm-gate">
      <p>{text}</p>
      <button type="button" className="btn btn-p" onClick={() => setLoginAsk({})}>Log in to continue</button>
    </div>
  );
}

/* ---------- one address: add or edit, PIN fills city and state ---------- */
const EMPTY = { label: "", name: "", phone: "", company: "", gstin: "", line1: "", line2: "", pin: "", city: "", state: "", isDefault: false };

export function AddressForm({ initial, onSaved, onCancel, defaultName = "", defaultPhone = "" }) {
  const [f, setF] = useState(() => ({ ...EMPTY, name: defaultName, phone: defaultPhone, ...(initial || {}),
    company: initial?.company || "", gstin: initial?.gstin || "", line2: initial?.line2 || "", label: initial?.label || "" }));
  const [pinInfo, setPinInfo] = useState(null);    /* { areas } | { err } | { busy } */
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const auto = useRef({ city: "", state: "" });     /* what the PIN filled, so a new PIN can replace it */
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  useEffect(() => {
    const pin = f.pin;
    if (!/^[1-9]\d{5}$/.test(pin)) { setPinInfo(pin.length === 6 ? { err: "A PIN code is 6 digits and does not start with 0." } : null); return; }
    let stop = false;
    setPinInfo({ busy: true });
    lookupPin(pin).then(d => {
      if (stop) return;
      const state = matchState(d.state);
      setF(x => ({ ...x,
        city: !x.city || x.city === auto.current.city ? d.city : x.city,
        state: !x.state || x.state === auto.current.state ? state : x.state }));
      auto.current = { city: d.city, state };
      setPinInfo({ areas: d.areas || [], place: `${d.city}, ${state}` });
    }, x => !stop && setPinInfo({ err: x.status === 404 ? "We could not find that PIN code — please check it, or type the city and state." : "Could not look up the PIN just now — please type the city and state." }));
    return () => { stop = true; };
  }, [f.pin]);

  const save = async e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr("");
    const body = { ...f, gstin: f.gstin.trim().toUpperCase() };
    try {
      const r = initial?.id ? await account.updateAddress(initial.id, body) : await account.addAddress(body);
      onSaved(r);
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  const id = k => `ad-${k}`;
  const stateOpts = f.state && !STATES.includes(f.state) ? [f.state, ...STATES] : STATES;

  return (
    <form className="q acc-addr" noValidate onSubmit={save}>
      <h3 className="h3">{initial?.id ? "Edit address" : "New address"}</h3>
      <div className="co-row">
        <div><label htmlFor={id("name")}>Full name</label><input id={id("name")} autoComplete="name" value={f.name} onChange={e => set("name", e.target.value)} /></div>
        <div><label htmlFor={id("phone")}>Phone</label><input id={id("phone")} type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => set("phone", e.target.value)} /></div>
      </div>
      <label htmlFor={id("pin")}>PIN code</label>
      <input id={id("pin")} inputMode="numeric" autoComplete="postal-code" maxLength={6} value={f.pin} placeholder="6 digits — fills city and state"
        aria-describedby={id("pinI")} onChange={e => set("pin", e.target.value.replace(/\D/g, "").slice(0, 6))} />
      <p id={id("pinI")} className={`acc-pin${pinInfo?.err ? " bad" : ""}`} aria-live="polite">
        {pinInfo?.busy ? "Looking up the PIN code…" : pinInfo?.err || (pinInfo?.place ? `✓ ${pinInfo.place}` : "")}</p>
      <label htmlFor={id("line1")}>House / shop no., building, street</label>
      <input id={id("line1")} autoComplete="address-line1" value={f.line1} onChange={e => set("line1", e.target.value)} />
      <label htmlFor={id("line2")}>Area, locality <small>(optional)</small></label>
      <input id={id("line2")} autoComplete="address-line2" list={id("areas")} value={f.line2} onChange={e => set("line2", e.target.value)}
        placeholder={pinInfo?.areas?.length ? "Pick or type your area" : ""} />
      <datalist id={id("areas")}>{(pinInfo?.areas || []).map(a => <option key={a} value={a} />)}</datalist>
      <div className="co-row">
        <div><label htmlFor={id("city")}>City / district</label><input id={id("city")} autoComplete="address-level2" value={f.city} onChange={e => set("city", e.target.value)} /></div>
        <div><label htmlFor={id("state")}>State</label>
          <select id={id("state")} autoComplete="address-level1" value={f.state} onChange={e => set("state", e.target.value)}>
            <option value="">Choose a state</option>{stateOpts.map(s => <option key={s}>{s}</option>)}</select></div>
      </div>
      <div className="co-row">
        <div><label htmlFor={id("company")}>Business name <small>(optional)</small></label><input id={id("company")} autoComplete="organization" value={f.company} onChange={e => set("company", e.target.value)} /></div>
        <div><label htmlFor={id("gstin")}>GSTIN <small>(optional)</small></label><input id={id("gstin")} maxLength={15} autoCapitalize="characters" value={f.gstin}
          onChange={e => set("gstin", e.target.value.toUpperCase().replace(/\s/g, ""))} /></div>
      </div>
      <label>Save as</label>
      <div className="acc-labels" role="group" aria-label="Address label">
        {["Home", "Shop", "Office", "Warehouse"].map(l => <button key={l} type="button" aria-pressed={f.label === l} onClick={() => set("label", f.label === l ? "" : l)}>{l}</button>)}
      </div>
      <label className="co-ck"><input type="checkbox" checked={!!f.isDefault} onChange={e => set("isDefault", e.target.checked)} /><span>Make this my default address</span></label>
      {err && <p className="adm-err" role="alert">{err}</p>}
      <div className="acc-acts">
        <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Saving…" : initial?.id ? "Save changes" : "Save address"}</button>
        {onCancel && <button className="btn btn-o" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export const addrLines = a => [a.company, a.line1, a.line2, `${a.city}, ${a.state} ${a.pin}`].filter(Boolean);

/* ---------- the address book: choose (checkout) or manage (account); add, edit, delete, default ---------- */
export function AddressBook({ selectable, selected, onSelect, onChange }) {
  const { user, setUser, toast } = useStore();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);           /* null | "new" | address */
  const [err, setErr] = useState("");
  const update = list => { setItems(list); onChange?.(list); };
  useEffect(() => {
    account.addresses().then(r => { update(r.items); if (!r.items.length) setEdit("new"); }, x => setErr(x.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* keep a valid selection: the default (first) address unless the customer picked another */
  useEffect(() => { if (selectable && items?.length && !items.some(a => a.id === selected)) onSelect(items[0].id); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <p className="adm-err" role="alert">{err}</p>;
  if (!items) return <p className="hint">Loading your addresses…</p>;
  if (edit) return <AddressForm initial={edit === "new" ? null : edit} defaultName={user?.name} defaultPhone={user?.phone}
    onCancel={items.length ? () => setEdit(null) : null}
    onSaved={r => {
      update(r.items); setEdit(null); if (selectable && r.id) onSelect(r.id); toast("Address saved");
      if (!user?.name || !user?.phone) auth.me().then(u => u && setUser(u), () => {});   /* the first address fills an empty profile */
    }} />;

  const remove = async a => {
    if (!confirm(`Delete the address “${a.label || a.line1}”?`)) return;
    try { update((await account.removeAddress(a.id)).items); toast("Address deleted"); } catch (x) { toast(x.message); }
  };
  const makeDefault = async a => { try { update((await account.setDefault(a.id)).items); } catch (x) { toast(x.message); } };

  return (
    <div className={selectable ? "acc-book sel" : "acc-book"}>
      <ul className="acc-list" role={selectable ? "radiogroup" : undefined} aria-label={selectable ? "Delivery address" : "Saved addresses"}>
        {items.map(a => {
          const on = selectable && a.id === selected;
          return (
            <li key={a.id} className={`acc-card${on ? " on" : ""}`}>
              {selectable
                ? <label className="acc-pick"><input type="radio" name="addr" checked={on} onChange={() => onSelect(a.id)} /><AddrText a={a} /></label>
                : <div className="acc-pick"><AddrText a={a} /></div>}
              <div className="acc-cacts">
                <button type="button" className="linkish" onClick={() => setEdit(a)} aria-label={`Edit address ${a.label || a.line1}`}>Edit</button>
                <button type="button" className="linkish" onClick={() => remove(a)} aria-label={`Delete address ${a.label || a.line1}`}>Delete</button>
                {!a.isDefault && <button type="button" className="linkish" onClick={() => makeDefault(a)}>Make default</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-o acc-add" onClick={() => setEdit("new")}>+ Add a new address</button>
    </div>
  );
}
const AddrText = ({ a }) => (
  <span className="acc-at">
    <b>{a.name}{a.label && <i className="acc-tag">{a.label}</i>}{a.isDefault && <i className="acc-tag d">Default</i>}</b>
    {addrLines(a).map(l => <span key={l}>{l}</span>)}
    <span>{a.phone}{a.gstin ? ` · GSTIN ${a.gstin}` : ""}</span>
  </span>
);
