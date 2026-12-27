import { useRef, useState } from "react";
import { api } from "../api.js";
import { PHONE, TEL } from "../data.js";
import { useStore } from "../store.jsx";

/* the two bulk enquiry forms (footer, Contact page): "received" shows only after the shop has saved the enquiry */
export function useEnquiry(source, clear) {
  const { toast } = useStore();
  const [st, setSt] = useState(null);   /* null | {busy} | {ok: phone} | {err} */
  const nRef = useRef(null), pRef = useRef(null), busy = useRef(false);
  const send = async ({ name, phone, product = "", message = "" }) => {
    const n = name.trim(), ph = phone.trim();
    if (!n || !ph) { toast("Please add your name and phone number."); (n ? pRef : nRef).current.focus(); return; }
    if (busy.current) return;
    busy.current = true; setSt({ busy: true });
    try { await api("enquiries", { method: "POST", body: { name: n, phone: ph, product, message, source } }); setSt({ ok: ph }); clear(); }
    catch (e) { setSt({ err: e.message }); if (e.data?.field === "phone") pRef.current?.focus(); }
    finally { busy.current = false; }
  };
  return { st, send, nRef, pRef };
}
export const EnquiryNote = ({ st }) => <div className="enq-note" aria-live="polite">
  {st?.ok && <p className="ok" style={{ display: "block" }}><b>Thank you. We have received your enquiry.</b> Our team will contact you on {st.ok}.</p>}
  {st?.err && <p className="ok enq-err" style={{ display: "block" }}><b>Your enquiry was not sent.</b> {st.err} You can also call <a href={TEL}>{PHONE}</a>.</p>}</div>;
