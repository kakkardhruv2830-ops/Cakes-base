import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { LOC, setLoc } from "../data.js";
import { PinIco } from "../icons.jsx";
import { useLoc, useStore } from "../store.jsx";
import { STATE_LIST } from "./Address.jsx";

/* pincode → delivery zone (owner, 21 Dec 2026: prices include delivery, so the pincode is asked first).
   If India Post's pincode service is down, the customer picks their state instead. */
export function PinForm({ onDone, idp = "pin" }) {
  const [pin, setPin] = useState(LOC?.pin || ""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [down, setDown] = useState(false), [st, setSt] = useState("");
  const ref = useRef(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 60); return () => clearTimeout(t); }, []);
  const check = async e => {
    e.preventDefault(); setErr("");
    if (down) {
      if (!st) { setErr("Please choose your state."); return; }
      setBusy(true);
      try { const v = await api(`zone?state=${encodeURIComponent(st)}`); setLoc({ ...v, pin: "", place: st }); onDone?.(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
      return;
    }
    const p = pin.trim();
    if (!/^[1-9][0-9]{5}$/.test(p)) { setErr(/^0/.test(p) ? "A pincode never starts with 0." : "Please enter your 6-digit pincode."); return; }
    setBusy(true);
    try { const v = await api(`pincode/${p}`); setLoc(v); onDone?.(); }
    catch (x) { if (x.data?.lookupDown) setDown(true); setErr(x.message); }
    finally { setBusy(false); }
  };
  return (
    <form className="pin-f" onSubmit={check} noValidate>
      {!down ? <div className="fld"><label htmlFor={`${idp}-in`}>Delivery pincode</label>
        <div className="pin-row"><input id={`${idp}-in`} ref={ref} value={pin} inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="e.g. 110001"
          aria-invalid={!!err} aria-describedby={err ? `${idp}-err` : undefined} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Checking…" : "Check"}</button></div></div>
        : <div className="fld"><label htmlFor={`${idp}-st`}>Your state</label>
          <div className="pin-row"><select id={`${idp}-st`} value={st} onChange={e => setSt(e.target.value)}><option value="">Choose a state</option>{STATE_LIST.map(s => <option key={s}>{s}</option>)}</select>
            <button className="btn btn-p" type="submit" disabled={busy}>{busy ? "Saving…" : "Continue"}</button></div></div>}
      {err && <p className="pin-err" id={`${idp}-err`} role="alert">{err}</p>}
    </form>
  );
}

/* asked on the first visit and kept until changed (header location button); not on the sign-in or policy pages */
export function PinGate({ route }) {
  const loc = useLoc(), { authReady, user, deliverTo } = useStore();
  const skip = ["login", "legal"].includes(route.v) || (user && deliverTo?.pincode);
  useEffect(() => {
    if (loc || skip || !authReady) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [loc, skip, authReady]);
  if (loc || skip || !authReady) return null;
  return (
    <div className="am-scrim pin-scrim">
      <div className="am pin-gate" role="dialog" aria-modal="true" aria-labelledby="pinH" aria-describedby="pinP">
        <div className="pin-ico" aria-hidden="true"><PinIco size={30} /></div>
        <h2 id="pinH">Where should we deliver?</h2>
        <p id="pinP">Our prices include delivery. Enter your pincode to see prices with delivery to your area.</p>
        <PinForm idp="pg" />
      </div>
    </div>
  );
}
