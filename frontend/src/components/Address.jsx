import { go, here } from "../nav.js";
import { useEffect, useRef, useState } from "react";
import { PinForm } from "./PinGate.jsx";
import { api } from "../api.js";
import { useStore } from "../store.jsx";
import { LOC } from "../data.js";
import { Field, Msg } from "./form.jsx";
import { Close, EditIco, HomeIco, OfficeIco, PinIco, Plus, TrashIco, WarehouseIco } from "../icons.jsx";

/* Saved addresses: the form, the cards and the manager (a modal on desktop, a bottom sheet on phones).
   Everything is stored on the server for the signed-in customer; guests are sent to log in and brought
   back to the manager afterwards. City and state are filled in from the PIN code (India Post) and can
   be changed; the server refuses a state the PIN code is not in. */
/* the 28 states and 8 union territories of India (Dadra and Nagar Haveli and Daman and Diu is one UT since 2020) */
export const STATE_LIST = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
export const UT_LIST = ["Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
export const STATES = [...STATE_LIST, ...UT_LIST].sort();
export const TYPES = [["HOME", "Home", HomeIco], ["OFFICE", "Office", OfficeIco], ["WAREHOUSE", "Warehouse", WarehouseIco], ["OTHER", "Other", PinIco]];
export const typeLabel = t => (TYPES.find(x => x[0] === t) || TYPES[3])[1];
export const EMPTY = { type: "OFFICE", label: "", name: "", phone: "", altPhone: "", company: "", line1: "", line2: "", landmark: "", pincode: "", city: "", state: "", country: "India", gstin: "", isDefault: false };
export const IN_MOBILE = v => /^(?:\+?91|0)?[6-9]\d{9}$/.test(String(v).replace(/[\s()-]/g, ""));
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function checkAddress(a) {
  const e = {}, india = (a.country || "India").trim().toLowerCase() === "india";
  if (!a.name.trim()) e.name = "Please enter the full name.";
  if (india ? !IN_MOBILE(a.phone) : !/^[+0-9 ()-]{8,20}$/.test(a.phone.trim())) e.phone = india ? "Please enter a valid 10-digit Indian mobile number." : "Please enter a valid phone number.";
  if (a.altPhone.trim() && (india ? !IN_MOBILE(a.altPhone) : !/^[+0-9 ()-]{8,20}$/.test(a.altPhone.trim()))) e.altPhone = "Please enter a valid mobile number, or leave it empty.";
  if (a.line1.trim().length < 3) e.line1 = "Please enter the flat, house or building number.";
  if (a.line2.trim().length < 2) e.line2 = "Please enter the street or area.";
  if (india ? !/^[1-9][0-9]{5}$/.test(a.pincode.trim()) : !a.pincode.trim()) e.pincode = india ? (/^0/.test(a.pincode.trim()) ? "A PIN code never starts with 0." : "Please enter a valid 6-digit PIN code.") : "Please enter the postal code.";
  if (india && a.state.trim() && !STATES.includes(a.state.trim())) e.state = "Please choose the state or union territory from the list.";
  if (a.city.trim().length < 2) e.city = "Please enter the city.";
  if (!a.state.trim()) e.state = "Please choose the state.";
  if (!a.country.trim()) e.country = "Please enter the country.";
  if (a.gstin && !GSTIN.test(a.gstin.trim().toUpperCase())) e.gstin = "That GSTIN doesn't look right (15 characters, e.g. 06ABCDE1234F1Z5).";
  return e;
}
export const placeOf = a => (a ? `${a.label || typeLabel(a.type)}, ${a.city}` : "");
export const addrText = a => [a.line1, a.line2, a.landmark && `Near ${a.landmark}`, a.city, `${a.state} – ${a.pincode}`].filter(Boolean).join(", ");
const body = a => { const { id, isDefault, ...b } = a; void id; return { ...b, isDefault: !!isDefault, gstin: (b.gstin || "").toUpperCase() }; };

/* ---------- the form ---------- */
export function AddressForm({ init, onSaved, onCancel, idp = "af" }) {
  const { toast, user } = useStore();
  /* a new address starts with what is already known: the customer's name, and the delivery PIN code asked on the first visit (typed values still win) */
  const [a, setA] = useState(() => ({ ...EMPTY, ...(init?.id ? {} : { name: (user?.name || "").trim(), pincode: /^[1-9][0-9]{5}$/.test(LOC?.pin || "") ? LOC.pin : "" }), ...(init || {}) }));
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const edit = !!init?.id;
  const isIndia = (a.country || "India").trim().toLowerCase() === "india";
  /* PIN code → city and state. A saved address is left alone until its PIN code is changed, and a city the customer typed is kept.
     When the lookup fails nothing happens: both boxes can always be typed. */
  const filled = useRef(edit ? { pin: a.pincode, city: a.city } : { pin: "", city: "" });
  useEffect(() => {
    const pin = a.pincode.trim();
    if (!isIndia || !/^[1-9][0-9]{5}$/.test(pin) || pin === filled.current.pin) return;
    let off = false;
    api(`pincode/${pin}`).then(v => {
      if (off) return;
      const auto = filled.current.city; filled.current = { pin, city: v.city };
      setA(x => ({ ...x, city: !x.city.trim() || x.city === auto ? v.city : x.city, state: STATES.includes(v.state) ? v.state : x.state }));
      setErr(x => ({ ...x, city: null, state: null, pincode: null }));
    }).catch(x => { if (!off && x.status === 400) setErr(y => ({ ...y, pincode: x.message })); });
    return () => { off = true; };
  }, [a.pincode, isIndia]);
  const b = k => ({ value: a[k] ?? "", onChange: e => { setA(x => ({ ...x, [k]: e.target.value })); if (err[k]) setErr(x => ({ ...x, [k]: null })); } });
  const save = async e => {
    e.preventDefault(); if (busy) return;
    const er = checkAddress(a); setErr(er);
    if (Object.keys(er).length) { setTimeout(() => ref.current?.querySelector("[aria-invalid=true]")?.focus(), 0); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await api(edit ? `account/addresses/${init.id}` : "account/addresses", { method: edit ? "PUT" : "POST", body: body(a) });
      toast(`${placeOf(r.address)}`, edit ? "Address updated" : "Address added");
      onSaved(r.address);
    } catch (x) {
      const f = x.data?.issues?.[0]?.path?.[0] || x.data?.field;
      if (f && f in a) setErr(y => ({ ...y, [f]: x.message })); else setMsg({ kind: "err", text: x.message });
    } finally { setBusy(false); }
  };
  return (
    <form className="af" ref={ref} noValidate onSubmit={save}>
      <Msg m={msg} />
      <fieldset className="af-type"><legend>Address type</legend>
        <div className="af-chips">{TYPES.map(([k, l, Ico]) => <label key={k} className={a.type === k ? "on" : undefined}>
          <input type="radio" name={`${idp}-type`} value={k} checked={a.type === k} onChange={() => setA(x => ({ ...x, type: k }))} /><Ico size={18} />{l}</label>)}</div>
      </fieldset>
      <div className="af-grid">
        <Field id={`${idp}-n`} label="Full name" autoComplete="name" error={err.name} {...b("name")} />
        <Field id={`${idp}-p`} label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile" error={err.phone} {...b("phone")} />
        <Field id={`${idp}-ap`} label="Alternate mobile (optional)" type="tel" inputMode="tel" error={err.altPhone} {...b("altPhone")} />
        <Field id={`${idp}-co`} label="Company name (optional)" autoComplete="organization" error={err.company} {...b("company")} />
        <div className="full"><Field id={`${idp}-l1`} label="Flat, house or building number" autoComplete="address-line1" error={err.line1} {...b("line1")} /></div>
        <div className="full"><Field id={`${idp}-l2`} label="Street or area" autoComplete="address-line2" error={err.line2} {...b("line2")} /></div>
        <Field id={`${idp}-lm`} label="Landmark (optional)" error={err.landmark} {...b("landmark")} />
        <Field id={`${idp}-z`} label="PIN code" inputMode="numeric" autoComplete="postal-code" placeholder="6-digit PIN code" maxLength={isIndia ? 6 : 10} pattern={isIndia ? "[0-9]{6}" : undefined} error={err.pincode}
          value={a.pincode} onChange={e => { const v = isIndia ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value; setA(x => ({ ...x, pincode: v })); if (err.pincode) setErr(x => ({ ...x, pincode: null })); }} />
        <Field id={`${idp}-c`} label="City" autoComplete="address-level2" error={err.city} {...b("city")} />
        <div className={`fld${err.state ? " bad" : ""}`}><label htmlFor={`${idp}-s`}>State</label>
          <div className="fld-in">{(a.country || "India").trim().toLowerCase() === "india"
            ? <select id={`${idp}-s`} autoComplete="address-level1" aria-invalid={!!err.state || undefined} {...b("state")}><option value="">Choose state or union territory…</option>
              <optgroup label="States">{STATE_LIST.map(s => <option key={s}>{s}</option>)}</optgroup>
              <optgroup label="Union territories">{UT_LIST.map(s => <option key={s}>{s}</option>)}</optgroup></select>
            : <input id={`${idp}-s`} autoComplete="address-level1" aria-invalid={!!err.state || undefined} {...b("state")} />}</div>
          {err.state && <p className="fld-e" role="alert">{err.state}</p>}</div>
        <Field id={`${idp}-ct`} label="Country" autoComplete="country-name" error={err.country} {...b("country")} />
        <Field id={`${idp}-g`} label="GSTIN (optional, for a GST invoice)" maxLength={15} error={err.gstin} value={a.gstin} onChange={e => setA(x => ({ ...x, gstin: e.target.value.toUpperCase() }))} />
        <Field id={`${idp}-lb`} label="Address name (optional, e.g. Main shop)" maxLength={40} error={err.label} {...b("label")} />
      </div>
      <p className="af-note">City and state are filled in from the PIN code. Please check them, and change them if your bills show something else.</p>
      <label className="chk"><input type="checkbox" checked={!!a.isDefault} onChange={e => setA(x => ({ ...x, isDefault: e.target.checked }))} /> Set as default address</label>
      <div className="af-acts">
        <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Saving…" : edit ? "Save changes" : "Save address"}</button>
        <button className="btn btn-o" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/* ---------- one address card (radio when selectable) ---------- */
export function AddressCard({ a, selected, onSelect, onEdit, onRemove, name = "addr", compact }) {
  const Ico = (TYPES.find(x => x[0] === a.type) || TYPES[3])[2];
  const inner = (
    <>
      {onSelect && <input type="radio" name={name} checked={!!selected} onChange={() => onSelect(a)} aria-label={`Deliver to ${placeOf(a)}`} />}
      <span className="ac-b">
        <b className="ac-t"><Ico size={17} />{a.label || typeLabel(a.type)}{a.isDefault && <span className="ac-def">Default</span>}</b>
        <span className="ac-n">{a.name}{a.company ? ` · ${a.company}` : ""}</span>
        <span className="ac-a">{addrText(a)}{a.country && a.country !== "India" ? `, ${a.country}` : ""}</span>
        {!compact && <span className="ac-p">Mobile {a.phone}{a.altPhone ? ` · ${a.altPhone}` : ""}{a.gstin ? ` · GSTIN ${a.gstin}` : ""}</span>}
      </span>
    </>
  );
  return (
    <div className={`ac${selected ? " on" : ""}`}>
      {onSelect ? <label className="ac-l">{inner}</label> : <div className="ac-l">{inner}</div>}
      {(onEdit || onRemove) && <span className="ac-x">
        {onEdit && <button type="button" className="icon-btn" aria-label={`Edit ${placeOf(a)}`} onClick={() => onEdit(a)}><EditIco size={19} /></button>}
        {onRemove && <button type="button" className="icon-btn del" aria-label={`Remove ${placeOf(a)}`} onClick={() => onRemove(a)}><TrashIco size={19} /></button>}
      </span>}
    </div>
  );
}

/* remove + set-default with confirmation and real server results (shared by the manager, checkout and profile) */
export function useAddressActions() {
  const { confirm, toast, loadAddrs, deliverTo, setDeliverId } = useStore();
  const remove = async a => {
    if (!(await confirm({ title: "Remove this address?", body: <p><b>{placeOf(a)}</b><br />{addrText(a)}<br /><small>Orders already placed keep the address they were sent to.</small></p>, ok: "Remove", danger: true }))) return false;
    try {
      await api(`account/addresses/${a.id}`, { method: "DELETE" });
      if (deliverTo?.id === a.id) setDeliverId(null);
      await loadAddrs(); toast(placeOf(a), "Address removed"); return true;
    } catch (x) { toast(x.message, "Couldn't remove", "err"); return false; }
  };
  const makeDefault = async a => {
    try { await api(`account/addresses/${a.id}/default`, { method: "POST" }); await loadAddrs(); toast(placeOf(a), "Default address updated"); return true; }
    catch (x) { toast(x.message, "Couldn't update", "err"); return false; }
  };
  return { remove, makeDefault };
}

/* ---------- the manager (header location button) ---------- */
export function AddressManager() {
  const { addrOpen, setAddrOpen, user, addrs, loadAddrs, deliverTo, setDeliverId, toast } = useStore();
  const [mode, setMode] = useState(null);     /* null = list | "new" | address being edited */
  const { remove, makeDefault } = useAddressActions();
  const closeRef = useRef(null), boxRef = useRef(null), last = useRef(null);
  useEffect(() => {
    if (!addrOpen) return;
    last.current = document.activeElement; setMode(null);
    if (user) loadAddrs();
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => closeRef.current?.focus(), 50);
    const k = e => { if (e.key === "Escape" && !document.querySelector(".dlg-scrim")) setAddrOpen(false); };
    document.addEventListener("keydown", k);
    return () => { clearTimeout(t); document.removeEventListener("keydown", k); document.body.style.overflow = ""; last.current?.focus?.({ preventScroll: true }); };
  }, [addrOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!addrOpen) return null;
  const toLogin = () => {
    try { sessionStorage.setItem("sb-return", here()); sessionStorage.setItem("sb-addr-open", "1"); } catch { /* private mode */ }
    setAddrOpen(false); go("/login/return");
  };
  const pick = a => { setDeliverId(a.id); toast(placeOf(a), "Delivering to"); setAddrOpen(false); };
  return (
    <div className="am-scrim" onClick={e => { if (e.target === e.currentTarget) setAddrOpen(false); }}>
      <div className="am" role="dialog" aria-modal="true" aria-labelledby="amH" ref={boxRef}>
        <div className="am-h"><h2 id="amH">{mode === "new" ? "Add a new address" : mode ? "Edit address" : "Choose your delivery location"}</h2>
          <button className="icon-btn" ref={closeRef} type="button" aria-label="Close" onClick={() => setAddrOpen(false)}><Close size={20} w={2} /></button></div>
        <div className="am-b">
          {!user ? (
            <div className="am-guest am-pin">
              <p>Free delivery on our prices. Enter the pincode you want us to deliver to.</p>
              <PinForm idp="am" onDone={() => setAddrOpen(false)} />
              <button className="btn btn-t" type="button" onClick={toLogin}>Log in to use your saved addresses</button></div>
          ) : mode ? (
            <AddressForm init={mode === "new" ? { isDefault: !addrs?.length } : mode} idp="am" onCancel={() => setMode(null)}
              onSaved={async a => { await loadAddrs(); if (mode === "new") setDeliverId(a.id); setMode(null); }} />
          ) : addrs == null ? <p className="am-load">Loading your addresses…</p> : (
            <>
              {addrs.length ? <div className="am-list" role="radiogroup" aria-label="Saved addresses">
                {addrs.map(a => <div key={a.id} className="am-row">
                  <AddressCard a={a} name="am-pick" selected={deliverTo?.id === a.id} onSelect={pick} onEdit={x => setMode(x)} onRemove={remove} />
                  {!a.isDefault && <button className="btn btn-t am-def" type="button" onClick={() => makeDefault(a)}>Set as default</button>}
                </div>)}
              </div> : <p className="am-empty">You haven't saved an address yet.</p>}
              <button className="ac-add" type="button" onClick={() => setMode("new")}><Plus />Add New Address</button>
              <div className="am-pin am-pin-o"><p>Or check prices for another pincode</p><PinForm idp="amo" onDone={() => setAddrOpen(false)} /></div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
