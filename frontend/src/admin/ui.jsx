import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BASE, useAdmin, imgUrl } from "./ctx.js";

/* ---------- line icons (24px grid, stroke) ---------- */
const P = {
  dash: <><rect x="3.5" y="3.5" width="7" height="8" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="5" rx="1.6" /><rect x="13.5" y="11.5" width="7" height="9" rx="1.6" /><rect x="3.5" y="14.5" width="7" height="6" rx="1.6" /></>,
  orders: <><path d="M6 3.5h9l3 3v14H6z" /><path d="M9 10h6M9 13.5h6M9 17h4" /></>,
  box: <><path d="m12 3 8 4.3v9.4L12 21l-8-4.3V7.3z" /><path d="m4 7.3 8 4.4 8-4.4M12 11.7V21" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.5 7.5 0 0 0-2.6-1.5L14 2.6h-4l-.5 2.4a7.5 7.5 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.5 7.5 0 0 0 2.6 1.5l.5 2.4h4l.5-2.4a7.5 7.5 0 0 0 2.6-1.5l2.3.9 2-3.4z" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  out: <><path d="M14 4.5h4.5v15H14" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  ext: <><path d="M14 4.5h5.5V10M19.5 4.5 11 13" /><path d="M18 14v5.5H4.5V6H10" /></>,
  chev: <path d="m6 9 6 6 6-6" />, chevR: <path d="m9 6 6 6-6 6" />, chevL: <path d="m15 6-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />, x: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />, dots: <><circle cx="12" cy="5.5" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="12" cy="18.5" r="1.3" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />, cal: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  down: <><path d="M12 4v11M7 10.5l5 5 5-5" /><path d="M4.5 19.5h15" /></>, up: <><path d="M12 15.5V4.5M7 9l5-5 5 5" /><path d="M4.5 19.5h15" /></>,
  file: <><path d="M6.5 3.5h8l4 4v13h-12z" /><path d="M14.5 3.5v4h4M9.5 12.5h6M9.5 16h6" /></>,
  send: <><path d="M21 3 10 14" /><path d="m21 3-7 18-4-7-7-4z" /></>, print: <><path d="M7 8V3.5h10V8" /><rect x="3.5" y="8" width="17" height="8.5" rx="1.5" /><path d="M7 14h10v6.5H7z" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.5 6.9C3.9 8.6 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.2 9.2 0 0 0 4.7-1.3" /></>,
  truck: <><path d="M2.5 6.5h11v9h-11z" /><path d="M13.5 9.5h4l3 3v3h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  loader: <><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  ok: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>, ban: <><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  rupee: <><path d="M7 4.5h10M7 9h10M7 4.5h3.5a4.3 4.3 0 0 1 0 8.6H7L15 20" /></>,
  bag: <><path d="M5 8h14l-1 12.5H6z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>,
  user: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.4-3.7 4.2-5.5 7.5-5.5s6.1 1.8 7.5 5.5" /></>,
  users: <><circle cx="9" cy="8.5" r="3.3" /><path d="M2.8 19.5c1.1-3.1 3.4-4.6 6.2-4.6s5.1 1.5 6.2 4.6" /><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.9c1.7.5 3 1.9 3.7 4.6" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  tag: <><path d="M3.5 12.5V4.5h8l9 9-8 8z" /><circle cx="8" cy="9" r="1.4" /></>, layers: <><path d="m12 3 9 4.5-9 4.5-9-4.5z" /><path d="m3 12 9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" /></>,
  palette: <><path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.3 0 1.8-.8 1.8-1.6 0-1.3-1.1-1.6-1.1-2.7 0-.9.7-1.5 1.6-1.5h2.2a4 4 0 0 0 4-4c0-4-3.8-7.2-8.5-7.2z" /><circle cx="7.8" cy="11" r="1.1" /><circle cx="10.5" cy="7.5" r="1.1" /><circle cx="14.8" cy="7.8" r="1.1" /></>,
  brand: <><path d="M4 20 12 4l8 16" /><path d="M7.5 13.5h9" /></>, image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5" /></>,
  shield: <><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>, list: <><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="4.8" cy="6.5" r="1" /><circle cx="4.8" cy="12" r="1" /><circle cx="4.8" cy="17.5" r="1" /></>,
  edit: <><path d="M12 20h8.5" /><path d="M16.3 3.8a2.1 2.1 0 0 1 3 3L7.5 18.6l-4 1 1-4z" /></>, trash: <><path d="M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14" /></>,
  save: <><path d="M5 3.5h11l3.5 3.5v13.5H5z" /><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6" /></>, reset: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4.5 4v4.5H9" /></>,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />, history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4.5V9H8M12 8v4.3l3 1.7" /></>,
  grip: <><circle cx="9" cy="6.5" r="1" /><circle cx="15" cy="6.5" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="17.5" r="1" /><circle cx="15" cy="17.5" r="1" /></>,
  filter: <path d="M4 5.5h16l-6.2 7.3V19l-3.6 1.5v-7.7z" />, cloud: <><path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6A3.8 3.8 0 0 1 17.5 18.5z" /><path d="M12 11v6M9.5 13.5 12 11l2.5 2.5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2" /></>, link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.4" /></>, warn: <><path d="M12 3.5 2.5 20h19z" /><path d="M12 10v4.5M12 17.2v.3" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>, refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.3 4.8M4.5 12a7.5 7.5 0 0 1 13.3-4.8" /><path d="M18 3.5v4h-4M6 20.5v-4h4" /></>,
  store: <><path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5c0 1.4 1.2 2.5 2.7 2.5s2.6-1.1 2.6-2.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v8.5h13V12" /></>,
};
export const Ico = ({ n, s = 20, w = 1.7, ...r }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...r}>{P[n]}</svg>;

/* ---------- links / headings ---------- */
export const L = ({ to, children, ...r }) => <a href={BASE + to} data-nav={to} {...r}>{children}</a>;
/* "Recent *Orders*": text between asterisks is set in the italic accent */
export const Em = ({ t }) => typeof t !== "string" ? t : t.split("*").map((s, i) => i % 2 ? <em key={i}>{s}</em> : s); // "Add *Product*" → italic accent; JSX titles pass through
export function PageHead({ title, sub, children }) {
  return <div className="ad-head">
    <div><h1><Em t={title} /></h1>{sub && <p className="ad-sub">{sub}</p>}</div>
    {children && <div className="ad-head-a">{children}</div>}
  </div>;
}
export const Card = ({ title, actions, children, className = "", pad = true, ...r }) => (
  <section className={`ad-card${pad ? "" : " flush"} ${className}`} {...r}>
    {(title || actions) && <header className="ad-card-h">{title && <h2><Em t={title} /></h2>}{actions && <div className="ad-card-a">{actions}</div>}</header>}
    {children}
  </section>
);

/* ---------- status pills ---------- */
/* order stages (owner, 23 Dec 2026): In Progress → Dispatched → Delivered, or Cancelled; orders of the last 24 hours also get a New badge */
export const STAGE = { IN_PROGRESS: ["In Progress", "amber", "loader"], DISPATCHED: ["Dispatched", "blue", "truck"], DELIVERED: ["Delivered", "green", "ok"], CANCELLED: ["Cancelled", "red", "ban"] };
export const Stage = ({ s }) => { const [l, c, i] = STAGE[s] || [s, "grey", "info"]; return <span className={`ad-pill ${c}`}><Ico n={i} s={14} w={2} />{l}</span>; };
export const NewBadge = () => <span className="ad-pill ad-new">New</span>;
/* payment badge shows how the customer pays: COD, or paid by QR (UPI) */
export const payBadge = (m, s) => {
  if (s === "REFUNDED") return ["Refunded", "blue"];
  if (s === "PARTIALLY_REFUNDED") return ["Partly refunded", "blue"];
  if (m === "COD") return s === "PAID" ? ["COD · Paid", "green"] : s === "PARTIAL" ? ["COD · Part paid", "amber"] : ["COD", "amber"];
  if (m === "UPI" || m === "RAZORPAY") return s === "PAID" ? ["Paid by QR", "green"] : s === "FAILED" ? ["QR payment failed", "red"] : s === "PARTIAL" ? ["QR · Part paid", "amber"] : ["QR · Not paid", "grey"];
  if (m === "BANK_TRANSFER") return s === "PAID" ? ["Paid by bank transfer", "green"] : ["Bank transfer", "amber"];
  return [{ PAID: "Paid", PARTIAL: "Partly paid", UNPAID: "Unpaid", PENDING: "Pending", FAILED: "Failed" }[s] || s, s === "PAID" ? "green" : "grey"];
};
export const Pay = ({ m, s }) => { const [l, c] = payBadge(m, s); return <span className={`ad-pill dot ${c}`}>{l}</span>; };
export const Pill = ({ c = "grey", children, dot }) => <span className={`ad-pill ${c}${dot ? " dot" : ""}`}>{children}</span>;
export const Change = ({ v, label = "vs last month" }) => v == null ? <span className="ad-chg flat">— {label}</span>
  : <span className={`ad-chg ${v >= 0 ? "up" : "down"}`}><b>{v >= 0 ? "↑" : "↓"} {v >= 0 ? "+" : ""}{v}%</b> {label}</span>;

/* ---------- form bits ---------- */
export const Toggle = ({ on, onChange, label, disabled, small }) => (
  <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} className={`ad-tgl${on ? " on" : ""}${small ? " sm" : ""}`} onClick={e => { e.stopPropagation(); onChange(!on); }}><i /></button>
);
export function Field({ label, hint, error, children, className = "", req }) {
  return <label className={`ad-fld ${className}${error ? " bad" : ""}`}><span className="ad-lbl">{label}{req && <i aria-hidden="true"> *</i>}</span>{children}{error ? <span className="ad-fe" role="alert">{error}</span> : hint ? <span className="ad-hint">{hint}</span> : null}</label>;
}
export const Search = ({ value, onChange, placeholder = "Search…", label }) => (
  <div className="ad-search"><Ico n="search" s={18} /><input type="search" value={value} placeholder={placeholder} aria-label={label || placeholder} onChange={e => onChange(e.target.value)} />{value && <button type="button" aria-label="Clear search" onClick={() => onChange("")}><Ico n="x" s={16} /></button>}</div>
);
export const Btn = ({ kind = "", icon, children, busy, ...r }) => <button type="button" className={`ad-btn ${kind}`} disabled={busy || r.disabled} aria-busy={busy || undefined} {...r}>{busy ? <span className="ad-spin" aria-hidden="true" /> : icon ? <Ico n={icon} s={18} /> : null}{children}</button>;
export const Thumb = ({ src, alt = "", size = 44 }) => <span className="ad-thumb" style={{ width: size, height: size }}>{src ? <img src={imgUrl(src)} alt={alt} loading="lazy" /> : <Ico n="image" s={18} />}</span>;
export const Avatar = ({ name }) => <span className="ad-av" aria-hidden="true">{(name || "?").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("")}</span>;

/* ---------- menus, modals, drawers ---------- */
export function Menu({ label = "More actions", icon = "dots", items, align = "right", button }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = e => { if (!ref.current?.contains(e.target)) setOpen(false); }, k = e => e.key === "Escape" && setOpen(false);
    addEventListener("pointerdown", off); addEventListener("keydown", k); return () => { removeEventListener("pointerdown", off); removeEventListener("keydown", k); };
  }, [open]);
  return <div className="ad-menu" ref={ref}>
    {button ? button({ open, toggle: () => setOpen(o => !o) }) : <button type="button" className="ad-ibtn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); setOpen(o => !o); }}><Ico n={icon} s={18} /></button>}
    {open && <div className={`ad-menu-l ${align}`} role="menu" onClick={e => e.stopPropagation()}>
      {items.filter(Boolean).map((it, i) => it === "-" ? <hr key={i} /> : it.href
        ? <a key={i} role="menuitem" href={it.href} target={it.target} rel="noopener" download={it.download} onClick={() => setOpen(false)}>{it.icon && <Ico n={it.icon} s={17} />}{it.label}</a>
        : <button key={i} type="button" role="menuitem" disabled={it.disabled} className={it.danger ? "danger" : ""} onClick={() => { setOpen(false); it.on(); }}>{it.icon && <Ico n={it.icon} s={17} />}{it.label}</button>)}
    </div>}
  </div>;
}
/* centred dialog on desktop, bottom sheet on phones; side="right" gives a drawer */
export function Modal({ title, sub, onClose, children, foot, side, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement; ref.current?.querySelector("input,select,textarea,button:not(.ad-x)")?.focus();
    const k = e => e.key === "Escape" && onClose(); addEventListener("keydown", k);
    document.documentElement.classList.add("ad-lock");
    return () => { removeEventListener("keydown", k); document.documentElement.classList.remove("ad-lock"); prev?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* drawn at the top of the admin page, never inside a table or a scrolling box (whose sticky header would cover it) */
  return createPortal(<div className={`ad-scrim${side ? " side" : ""}`} onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className={`ad-dlg${side ? " drawer" : ""}${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} ref={ref}>
      <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="ad-ibtn ad-x" aria-label="Close" onClick={onClose}><Ico n="x" s={20} /></button></header>
      <div className="ad-dlg-b">{children}</div>
      {foot && <footer>{foot}</footer>}
    </div>
  </div>, document.querySelector(".ad") || document.body);
}

/* ---------- loading / empty / errors / paging ---------- */
export const Skel = ({ rows = 5, h = 18 }) => <div className="ad-skel" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i key={i} style={{ height: h, width: `${92 - (i % 3) * 14}%` }} />)}</div>;
export const ErrorBox = ({ e, retry }) => <div className="ad-errbox" role="alert"><Ico n="warn" s={20} /><span>{e}</span>{retry && <Btn kind="ghost sm" onClick={retry}>Try again</Btn>}</div>;
export const Empty = ({ icon = "box", title, children, action }) => <div className="ad-empty"><span><Ico n={icon} s={28} /></span><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
export function Pager({ page, pages, total, size, onPage, onSize, sizes = [10, 25, 50, 100], noun = "results" }) {
  if (!total) return null;
  const a = (page - 1) * size + 1, b = Math.min(total, page * size);
  const list = []; for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 1) list.push(i); else if (list[list.length - 1] !== "…") list.push("…");
  return <div className="ad-pager">
    <span>Showing {a} to {b} of {total} {noun}</span>
    <div className="ad-pages">
      <button type="button" className="ad-pg" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><Ico n="chevL" s={16} /></button>
      {list.map((p, i) => p === "…" ? <span key={i} className="ad-pg-gap">…</span> : <button type="button" key={i} className={`ad-pg${p === page ? " on" : ""}`} aria-current={p === page ? "page" : undefined} onClick={() => onPage(p)}>{p}</button>)}
      <button type="button" className="ad-pg" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><Ico n="chevR" s={16} /></button>
    </div>
    {onSize && <label className="ad-size"><select value={size} onChange={e => onSize(+e.target.value)}>{sizes.map(s => <option key={s} value={s}>{s} / page</option>)}</select></label>}
  </div>;
}

/* ---------- data loading ---------- */
/* useLoad(path) → [data, reload, error, loading]; keeps the last data while reloading so tables don't jump */
export function useLoad(path, deps = []) {
  const { call } = useAdmin();
  const [d, setD] = useState(null), [e, setE] = useState(null), [busy, setBusy] = useState(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!path) return Promise.resolve();
    const n = ++seq.current; setE(null); setBusy(true);
    return call(path).then(r => { if (n === seq.current) setD(r); }, x => { if (n === seq.current) setE(x.message); }).finally(() => { if (n === seq.current) setBusy(false); });
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load, e, busy];
}
export const useDebounced = (v, ms = 300) => { const [x, setX] = useState(v); useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]); return x; };
/* date range picker used by the dashboard and the orders list */
export const RANGES = [["today", "Today"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom"]];
export function RangePick({ value, from, to, onChange, allowAll, ranges }) {
  return <div className="ad-range">
    <Ico n="cal" s={18} />
    <select aria-label="Date range" value={value} onChange={e => onChange({ range: e.target.value, from, to })}>
      {ranges ? ranges.map(([k, l]) => <option key={k} value={k}>{l}</option>) : <>{allowAll && <option value="">All dates</option>}{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</>}
    </select>
    {value === "custom" && <span className="ad-range-c">
      <input type="date" aria-label="From date" value={from || ""} onChange={e => onChange({ range: "custom", from: e.target.value, to })} />
      <span aria-hidden="true">–</span>
      <input type="date" aria-label="To date" value={to || ""} onChange={e => onChange({ range: "custom", from, to: e.target.value })} />
    </span>}
  </div>;
}
