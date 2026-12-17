import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ROOT } from "../api.js";
import "./admin.css";
import { Dashboard, Reports, Settings, EmailLog, Activity, AdminUsers } from "./pages/Overview.jsx";
import { Products, ProductEdit, Categories, Inventory } from "./pages/Catalogue.jsx";
import { Orders, OrderDetail, Customers, CustomerDetail, Invoices } from "./pages/Sales.jsx";

/* HAWK admin panel: sign-in at "/#/login/ADMIN" (AdminPortal), panel at /admin/dashboard (+ /admin/<section>/<id>).
   All access rules are enforced by the server; the menu only hides what a role can't open. */
const A = createContext(null);
export const useAdmin = () => useContext(A);
const BASE = ROOT + "admin";
export const PORTAL = ROOT + "#/login/ADMIN";
export const go = (path, replace) => { history[replace ? "replaceState" : "pushState"](null, "", BASE + path); dispatchEvent(new Event("adminnav")); };
const here = () => location.pathname.slice(location.pathname.indexOf("/admin") + 6) || "/";

const NAV = [
  ["/dashboard", "Dashboard", "dashboard"], ["/orders", "Orders", "orders:read"], ["/products", "Products", "products:read"],
  ["/categories", "Categories", "products:read"], ["/inventory", "Inventory", "inventory:read"], ["/customers", "Customers", "customers:read"],
  ["/invoices", "Invoices", "invoices:read"], ["/reports", "Reports", "reports"], ["/settings", "Settings", "settings:read"],
  ["/emails", "Email log", "emails:read"], ["/activity", "Activity log", "activity:read"], ["/users", "Admin users", "users:manage"],
];

export default function AdminApp() {
  const [me, setMe] = useState(undefined);     /* undefined loading, null signed out */
  const [perms, setPerms] = useState([]);
  const [path, setPath] = useState(here);
  const [toast, setToast] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [navOpen, setNavOpen] = useState(false);
  const tt = useRef(0);

  useEffect(() => {
    document.title = "HAWK Admin";
    const on = () => { setPath(here()); setNavOpen(false); scrollTo(0, 0); };
    addEventListener("popstate", on); addEventListener("adminnav", on);
    api("admin/auth/me").then(r => { setMe(r.user); setPerms(r.perms); }).catch(() => setMe(null));
    return () => { removeEventListener("popstate", on); removeEventListener("adminnav", on); };
  }, []);

  const notify = useCallback((text, kind = "ok") => { setToast({ text, kind, n: Date.now() }); clearTimeout(tt.current); tt.current = setTimeout(() => setToast(null), kind === "err" ? 6000 : 3000); }, []);
  const confirm = useCallback(o => new Promise(res => setDialog({ ...o, done: v => { setDialog(null); res(v); } })), []);
  const can = useCallback(p => perms.includes("*") || perms.includes(p), [perms]);
  /* API call that turns "signed out" into the login screen */
  const call = useCallback(async (p, o) => {
    try { return await api("admin/" + p, o); }
    catch (e) { if (e.status === 401) { setMe(null); } if (e.data?.mustChangePassword) setMe(m => m && { ...m, mustChangePassword: true }); throw e; }
  }, []);

  /* links inside the panel navigate without reloading */
  const onClick = e => {
    const a = e.target.closest("a[data-nav]"); if (!a || e.metaKey || e.ctrlKey || e.button) return;
    e.preventDefault(); go(a.getAttribute("data-nav"));
  };

  useEffect(() => {
    if (me === null) location.replace(PORTAL);   /* signed out: the administrator login page */
    if (me && !me.mustChangePassword && (path === "/login" || path === "/" || path === "/password")) go("/dashboard", true);
    if (me && me.mustChangePassword && path !== "/password") go("/password", true);
  }, [me, path]);

  const ctx = { me, setMe, perms, setPerms, can, call, notify, confirm, path };
  let body = null;
  if (me === undefined) body = <div className="ad-center"><p>Loading…</p></div>;
  else if (!me) body = <div className="ad-center"><p>Opening the sign-in page…</p></div>;
  else if (me.mustChangePassword) body = <ChangePassword forced />;
  else {
    const [, sec, id] = path.split("/");
    const page = {
      dashboard: <Dashboard />, orders: id ? <OrderDetail id={id} /> : <Orders />, products: id ? <ProductEdit id={id} /> : <Products />,
      categories: <Categories />, inventory: <Inventory />, customers: id ? <CustomerDetail id={id} /> : <Customers />, invoices: <Invoices />,
      reports: <Reports />, settings: <Settings />, emails: <EmailLog />, activity: <Activity />, users: <AdminUsers />, account: <ChangePassword />,
    }[sec] || <Dashboard />;
    body = (
      <div className={`ad-shell${navOpen ? " nav-on" : ""}`}>
        <header className="ad-top">
          <button className="ad-burger" type="button" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(o => !o)}><span /><span /></button>
          <a className="ad-brand" href={BASE + "/dashboard"} data-nav="/dashboard"><img src={ROOT + "assets/logo-nav.png"} alt="" width="28" height="30" /><b>HAWK</b><small>Admin</small></a>
          <div className="ad-me"><a href={ROOT} target="_blank" rel="noopener">View site ↗</a><a href={BASE + "/account"} data-nav="/account" title={me.email}>{me.name || me.email}</a>
            <button type="button" onClick={async () => { await call("auth/logout", { method: "POST" }).catch(() => {}); location.replace(PORTAL); }}>Sign out</button></div>
        </header>
        <nav className="ad-nav" aria-label="Admin">
          {NAV.filter(n => can(n[2])).map(([h, l]) => <a key={h} href={BASE + h} data-nav={h} aria-current={path.startsWith(h) ? "page" : undefined}>{l}</a>)}
        </nav>
        <div className="ad-scrim" onClick={() => setNavOpen(false)} />
        <main className="ad-main" key={path}>{page}</main>
      </div>
    );
  }
  return (
    <A.Provider value={ctx}>
      <div className="ad" onClick={onClick}>
        {body}
        <div className={`ad-toast${toast ? " on" : ""}${toast?.kind === "err" ? " err" : ""}`} role={toast?.kind === "err" ? "alert" : "status"} aria-live="polite">{toast?.text}</div>
        {dialog && <Confirm d={dialog} />}
      </div>
    </A.Provider>
  );
}

function Confirm({ d }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); const k = e => e.key === "Escape" && d.done(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [d]);
  return (
    <div className="dlg-scrim" onClick={e => e.target === e.currentTarget && d.done(false)}>
      <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="adDlgT">
        <h2 id="adDlgT">{d.title}</h2>{d.body && <div className="dlg-b">{d.body}</div>}
        <div className="dlg-a"><button className="ad-btn ghost" ref={ref} type="button" onClick={() => d.done(false)}>{d.cancel || "Cancel"}</button>
          <button className={`ad-btn${d.danger ? " danger" : ""}`} type="button" onClick={() => d.done(true)}>{d.ok || "Confirm"}</button></div>
      </div>
    </div>
  );
}

/* Administrator Portal: "#/login/ADMIN". Email and password only (never the customer email-code login). */
const Eye = ({ off }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{off && <path d="M3 3l18 18" />}</svg>;

export function AdminPortal() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.title = "Administrator Portal — HAWK";
    api("admin/auth/me").then(r => { if (r.user) location.replace(ROOT + "admin/dashboard"); else setReady(true); }).catch(() => setReady(true));
  }, []);
  return <div className="ad ad-portal">{ready ? <Login /> : <div className="ad-center"><p>Loading…</p></div>}</div>;
}

function Login() {
  const [f, setF] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (!f.email.trim() || !f.password) { setErr("Please enter your admin email and password."); return; }
    setBusy(true); setErr("");
    try { await api("admin/auth/login", { method: "POST", body: { email: f.email.trim(), password: f.password } }); location.replace(ROOT + "admin/dashboard"); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="ad-center">
      <form className="ad-login" noValidate onSubmit={submit}>
        <img src={ROOT + "assets/logo-nav.png"} alt="HAWK" width="48" height="52" />
        <h1>Administrator Portal</h1>
        <p className="ad-muted">Authorised staff only. Every sign-in is recorded.</p>
        {err && <p className="ad-err" role="alert">{err}</p>}
        <label>Admin email<input type="email" autoComplete="username" inputMode="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<span className="ad-pw"><input type={show ? "text" : "password"} autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
          <button type="button" className="ad-eye" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} onClick={() => setShow(s => !s)}><Eye off={show} /></button></span></label>
        <button className="ad-btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Secure Login"}</button>
        <a className="ad-small" href={ROOT}>← Back to Website</a>
      </form>
    </div>
  );
}

export function ChangePassword({ forced }) {
  const { setMe, setPerms, notify, call } = useAdmin();
  const [f, setF] = useState({ current: "", password: "", password2: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (f.password.length < 8) return setErr("Use at least 8 characters for the new password.");
    if (f.password !== f.password2) return setErr("The two new passwords don't match.");
    setBusy(true); setErr("");
    try { const r = await call("auth/password", { method: "POST", body: { current: f.current, password: f.password } }); setPerms(r.perms); setMe(r.user); notify("Password changed."); setF({ current: "", password: "", password2: "" }); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const form = (
    <form className="ad-login" noValidate onSubmit={submit}>
      <h1>{forced ? "Choose a new password" : "Change password"}</h1>
      {forced && <p className="ad-muted">This is your first sign-in with the starting password. Please replace it before continuing.</p>}
      {err && <p className="ad-err" role="alert">{err}</p>}
      <label>Current password<input type="password" autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} /></label>
      <label>New password <small>(at least 8 characters)</small><input type="password" autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></label>
      <label>Confirm new password<input type="password" autoComplete="new-password" value={f.password2} onChange={e => setF({ ...f, password2: e.target.value })} /></label>
      <button className="ad-btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
      {forced && <button className="ad-small" type="button" onClick={async () => { await api("admin/auth/logout", { method: "POST" }).catch(() => {}); location.replace(PORTAL); }}>Sign out</button>}
    </form>
  );
  return forced ? <div className="ad-center">{form}</div> : <div className="ad-page">{form}</div>;
}

/* ---------- small shared pieces ---------- */
export const rs = n => n == null ? "—" : "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dt = d => d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const dd = d => d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
export const L = ({ to, children, ...r }) => <a href={BASE + to} data-nav={to} {...r}>{children}</a>;
export const Status = ({ s }) => <span className={`ad-pill s-${String(s).toLowerCase()}`}>{String(s).replace(/_/g, " ").toLowerCase()}</span>;
export function PageHead({ title, children, back }) {
  return <div className="ad-head">{back && <L to={back} className="ad-back">← Back</L>}<h1>{title}</h1><div className="ad-head-a">{children}</div></div>;
}
/* load data for a page; returns [data, reload, error] */
export function useLoad(path, deps = []) {
  const { call } = useAdmin();
  const [d, setD] = useState(null), [e, setE] = useState(null);
  const load = useCallback(() => { setE(null); return call(path).then(setD, x => setE(x.message)); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load, e];
}
export const Loading = ({ e }) => e ? <p className="ad-err" role="alert">{e}</p> : <p className="ad-muted">Loading…</p>;
/* download a server file (CSV/PDF) through the session cookie */
export const fileUrl = p => ROOT + "api/admin/" + p;
export const imgUrl = u => !u ? "" : /^(\/|https?:)/.test(u) ? u : ROOT + "assets/" + u + ".webp";
