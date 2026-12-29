import { useCallback, useEffect, useRef, useState } from "react";
import { api, forgotPassword, ROOT } from "../api.js";
import { Logo } from "../logo.jsx";
import "./admin.css";
import { AuthScene, AUTH_ASSETS } from "../pages/AuthScene.jsx";
import { ArrowR, EyeIco, EyeOffIco, LockIco, MailIco, ShieldLock } from "../icons.jsx";
import { A, BASE, PORTAL, go, here, useAdmin } from "./ctx.js";
import { Ico, L, Btn, Avatar, Field } from "./ui.jsx";
import { Dashboard } from "./pages/Dashboard.jsx";
import { OrdersArea } from "./pages/Orders.jsx";
import { Customers } from "./pages/Customers.jsx";
import { Enquiries } from "./pages/Enquiries.jsx";
import { InventoryArea } from "./pages/Inventory.jsx";
import { SettingsArea } from "./pages/Settings.jsx";
export { useAdmin, go, PORTAL };

/* PAPYRON admin panel. Sign-in at "/#/login/ADMIN" (AdminPortal); the panel lives at /admin/<area>/<sub>.
   Six areas: Dashboard, Orders (+ invoices), Customers, Enquiries, Inventory (+ products, categories) and Settings.
   Every rule is enforced by the server; the menu only hides what a role can't open. */
const NAV = [
  ["/dashboard", "Dashboard", "dash", "dashboard"],
  ["/orders", "Orders", "orders", "orders:read"],
  ["/customers", "Customers", "users", "customers:read"],
  ["/enquiries", "Enquiries", "mail", "orders:read"],
  ["/inventory", "Inventory", "box", ["inventory:read", "products:read"]],
  ["/settings", "Settings", "gear", ["settings:read", "users:manage", "activity:read", "emails:read"]],
];

export default function AdminApp() {
  const [me, setMe] = useState(undefined);     /* undefined loading, null signed out */
  const [perms, setPerms] = useState([]);
  const [path, setPath] = useState(here);
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [navOpen, setNavOpen] = useState(false);
  const [noti, setNoti] = useState({ items: [], ordersBadge: 0 });

  useEffect(() => {
    document.title = "PAPYRON Admin";
    const on = () => { const p = here(); setPath(o => { if (o.split("?")[0] !== p.split("?")[0]) scrollTo(0, 0); return p; }); setNavOpen(false); };
    addEventListener("popstate", on); addEventListener("adminnav", on);
    api("admin/auth/me").then(r => { setMe(r.user); setPerms(r.perms); }).catch(() => setMe(null));
    return () => { removeEventListener("popstate", on); removeEventListener("adminnav", on); };
  }, []);
  useEffect(() => { if (!navOpen) return; const k = e => e.key === "Escape" && setNavOpen(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [navOpen]);

  const notify = useCallback((text, kind = "ok") => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === "err" ? 7000 : 3800);
  }, []);
  const confirm = useCallback(o => new Promise(res => setDialog({ ...o, done: v => { setDialog(null); res(v); } })), []);
  const can = useCallback(p => [].concat(p).some(x => perms.includes("*") || perms.includes(x)), [perms]);
  /* API call that turns "signed out" into the login screen */
  const call = useCallback(async (p, o) => {
    try { return await api("admin/" + p, o); }
    catch (e) { if (e.status === 401) setMe(null); if (e.data?.mustChangePassword) setMe(m => m && { ...m, mustChangePassword: true }); throw e; }
  }, []);
  const refreshNoti = useCallback(() => call("notifications").then(setNoti, () => {}), [call]);
  useEffect(() => { if (me && !me.mustChangePassword) { refreshNoti(); const t = setInterval(refreshNoti, 60000); return () => clearInterval(t); } }, [me, refreshNoti]);

  /* links inside the panel navigate without reloading */
  const onClick = e => {
    const a = e.target.closest("a[data-nav]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(a.getAttribute("data-nav"));
  };

  useEffect(() => {
    if (me === null) location.replace(PORTAL);   /* signed out: the administrator login page */
    const bare = path.split("?")[0];
    if (me && !me.mustChangePassword && (bare === "/login" || bare === "/" || bare === "/password")) go("/dashboard", true);
    if (me && me.mustChangePassword && bare !== "/password") go("/password", true);
  }, [me, path]);

  const logout = async () => { await call("auth/logout", { method: "POST" }).catch(() => {}); location.replace(PORTAL); };
  const ctx = { me, setMe, perms, setPerms, can, call, notify, confirm, path, refreshNoti };
  let body;
  if (me === undefined) body = <div className="ad-boot"><Logo alt="" style={{ width: 215, height: "auto" }} /><p>Loading…</p></div>;
  else if (!me) body = <div className="ad-boot"><p>Opening the sign-in page…</p></div>;
  else if (me.mustChangePassword) body = <div className="ad-boot"><ChangePassword forced /></div>;
  else {
    const bare = path.split("?")[0], [, sec, ...rest] = bare.split("/");
    const page = {
      dashboard: <Dashboard sub={rest[0]} />, orders: <OrdersArea rest={rest} />, customers: <Customers />, enquiries: <Enquiries />, inventory: <InventoryArea rest={rest} />,
      settings: <SettingsArea tab={rest[0]} />, account: <Account />,
    }[sec] || <Dashboard />;
    body = (
      <div className={`ad-shell${navOpen ? " nav-on" : ""}`}>
        <aside className="ad-side" aria-label="Admin navigation">
          <a className="ad-logo" href={BASE + "/dashboard"} data-nav="/dashboard" aria-label="PAPYRON admin — dashboard">
            <Logo dark alt="" /></a>
          <nav className="ad-nav">
            {NAV.filter(n => can(n[3])).map(([h, l, ic]) => <a key={h} href={BASE + h} data-nav={h} aria-current={bare.startsWith(h) ? "page" : undefined}>
              <Ico n={ic} s={21} /><span>{l}</span>{h === "/orders" && noti.ordersBadge > 0 && <b className="ad-badge" aria-label={`${noti.ordersBadge} orders need action`}>{noti.ordersBadge}</b>}{h === "/enquiries" && noti.enquiriesBadge > 0 && <b className="ad-badge" aria-label={`${noti.enquiriesBadge} new enquiries`}>{noti.enquiriesBadge}</b>}</a>)}
          </nav>
          <div className="ad-side-photo" aria-hidden="true">
            <img src={ROOT + "assets/auth/round-gold-flat.webp"} alt="" className="p1" loading="lazy" />
            <img src={ROOT + "assets/auth/kraft-lid.webp"} alt="" className="p2" loading="lazy" />
          </div>
          <div className="ad-side-me">
            <Avatar name={me.name || me.email} /><span><b>{me.name || me.email.split("@")[0]}</b><small>{me.roleLabel || "Administrator"}</small></span>
            <button type="button" className="ad-ibtn" onClick={logout} aria-label="Log out" title="Log out"><Ico n="out" s={19} /></button>
          </div>
        </aside>
        <div className="ad-scrim-nav" onClick={() => setNavOpen(false)} aria-hidden="true" />
        <div className="ad-work">
          <header className="ad-top">
            <button className="ad-ibtn ad-burger" type="button" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(o => !o)}><Ico n="menu" s={22} /></button>
            <a className="ad-top-logo" href={BASE + "/dashboard"} data-nav="/dashboard" aria-label="PAPYRON admin"><Logo alt="" /></a>
            <GlobalSearch />
            <div className="ad-top-r">
              <a className="ad-btn ghost sm ad-site" href={ROOT} target="_blank" rel="noopener"><Ico n="ext" s={17} /><span>View Website</span></a>
              <Bell noti={noti} refresh={refreshNoti} />
              <Profile me={me} logout={logout} />
            </div>
          </header>
          <main className="ad-main" id="ad-main" key={path}>{page}</main>
        </div>
      </div>
    );
  }
  return (
    <A.Provider value={ctx}>
      <div className="ad" onClick={onClick}>
        {body}
        <div className="ad-toasts" aria-live="polite">{toasts.map(t => <div key={t.id} className={`ad-toast ${t.kind}`} role={t.kind === "err" ? "alert" : "status"}>
          <Ico n={t.kind === "err" ? "warn" : "ok"} s={19} /><span>{t.text}</span><button type="button" aria-label="Dismiss" onClick={() => setToasts(x => x.filter(y => y.id !== t.id))}><Ico n="x" s={15} /></button></div>)}</div>
        {dialog && <Confirm d={dialog} />}
      </div>
    </A.Provider>
  );
}

function GlobalSearch() {
  const { call } = useAdmin();
  const [q, setQ] = useState(""), [res, setRes] = useState(null), [open, setOpen] = useState(false), [act, setAct] = useState(-1);
  const box = useRef(null);
  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(() => call("search?q=" + encodeURIComponent(q.trim())).then(r => { setRes(r.results); setAct(-1); }, () => setRes([])), 250);
    return () => clearTimeout(t);
  }, [q, call]);
  useEffect(() => { const off = e => !box.current?.contains(e.target) && setOpen(false); addEventListener("pointerdown", off); return () => removeEventListener("pointerdown", off); }, []);
  const pick = r => { setOpen(false); setQ(""); go(r.link); };
  const key = e => {
    if (!res?.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setAct(a => Math.min(res.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAct(a => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && act >= 0) { e.preventDefault(); pick(res[act]); }
    else if (e.key === "Escape") setOpen(false);
  };
  return <div className="ad-gsearch" ref={box}>
    <Ico n="search" s={19} />
    <input type="search" placeholder="Search orders, products, customers…" aria-label="Search the admin panel" value={q} role="combobox" aria-expanded={open && !!res} aria-controls="ad-gs-l"
      onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={key} />
    {open && res && <div className="ad-gs-l" id="ad-gs-l" role="listbox">
      {res.length ? res.map((r, i) => <button type="button" role="option" aria-selected={i === act} key={i} className={i === act ? "on" : ""} onClick={() => pick(r)}>
        <small>{r.kind}</small><b>{r.title}</b><span>{r.sub}</span></button>) : <p>No matches for “{q.trim()}”.</p>}
    </div>}
  </div>;
}

function Bell({ noti, refresh }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => { if (!open) return; refresh(); const off = e => !ref.current?.contains(e.target) && setOpen(false); addEventListener("pointerdown", off); return () => removeEventListener("pointerdown", off); }, [open, refresh]);
  const n = noti.items.length;
  return <div className="ad-menu" ref={ref}>
    <button type="button" className="ad-ibtn ad-bell" aria-label={n ? `Notifications: ${n}` : "Notifications"} aria-expanded={open} onClick={() => setOpen(o => !o)}><Ico n="bell" s={21} />{n > 0 && <i aria-hidden="true" />}</button>
    {open && <div className="ad-menu-l right ad-noti" role="dialog" aria-label="Notifications">
      <h3>Notifications</h3>
      {n ? noti.items.map((it, i) => <a key={i} href={BASE + it.link} data-nav={it.link} onClick={() => setOpen(false)}><Ico n={{ orders: "orders", freight: "truck", stock: "box", email: "mail", enquiry: "mail", problem: "warn" }[it.kind] || "info"} s={18} /><span>{it.text}</span></a>)
        : <p className="ad-muted">You're all caught up.</p>}
    </div>}
  </div>;
}

function Profile({ me, logout }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => { if (!open) return; const off = e => !ref.current?.contains(e.target) && setOpen(false), k = e => e.key === "Escape" && setOpen(false); addEventListener("pointerdown", off); addEventListener("keydown", k); return () => { removeEventListener("pointerdown", off); removeEventListener("keydown", k); }; }, [open]);
  return <div className="ad-menu" ref={ref}>
    <button type="button" className="ad-prof" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Avatar name={me.name || me.email} /><span><b>{me.name || me.email.split("@")[0]}</b><small>{me.roleLabel || "Administrator"}</small></span><Ico n="chev" s={16} /></button>
    {open && <div className="ad-menu-l right" role="menu">
      <div className="ad-menu-who"><b>{me.name || "Administrator"}</b><small>{me.email}</small></div>
      <a role="menuitem" href={BASE + "/account"} data-nav="/account" onClick={() => setOpen(false)}><Ico n="user" s={17} />My account</a>
      <a role="menuitem" href={ROOT} target="_blank" rel="noopener" onClick={() => setOpen(false)}><Ico n="ext" s={17} />View website</a>
      <hr /><button type="button" role="menuitem" className="danger" onClick={logout}><Ico n="out" s={17} />Log out</button>
    </div>}
  </div>;
}

function Confirm({ d }) {
  const ref = useRef(null), [txt, setTxt] = useState("");
  useEffect(() => { ref.current?.focus(); const k = e => e.key === "Escape" && d.done(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [d]);
  return (
    <div className="ad-scrim" onMouseDown={e => e.target === e.currentTarget && d.done(false)}>
      <div className="ad-dlg sm" role="alertdialog" aria-modal="true" aria-labelledby="adDlgT" aria-describedby="adDlgB">
        <header><div><h2 id="adDlgT">{d.title}</h2></div></header>
        <div className="ad-dlg-b" id="adDlgB">{d.body}{d.typeToConfirm && <Field label={`Type ${d.typeToConfirm} to confirm`}><input value={txt} onChange={e => setTxt(e.target.value)} /></Field>}</div>
        <footer><button className="ad-btn ghost" ref={ref} type="button" onClick={() => d.done(false)}>{d.cancel || "Cancel"}</button>
          <button className={`ad-btn${d.danger ? " danger" : ""}`} type="button" disabled={d.typeToConfirm && txt.trim() !== d.typeToConfirm} onClick={() => d.done(true)}>{d.ok || "Confirm"}</button></footer>
      </div>
    </div>
  );
}

function Account() {
  const { me, setMe, call, notify } = useAdmin();
  const [name, setName] = useState(me.name || ""), [busy, setBusy] = useState(false);
  const save = async e => { e.preventDefault(); setBusy(true); try { const r = await call("auth/profile", { method: "PATCH", body: { name } }); setMe(r.user); notify("Profile saved."); } catch (x) { notify(x.message, "err"); } finally { setBusy(false); } };
  return <div className="ad-page">
    <div className="ad-head"><div><h1>My <em>Account</em></h1><p className="ad-sub">{me.email} · {me.roleLabel}</p></div></div>
    <div className="ad-grid2">
      <form className="ad-card" onSubmit={save}><header className="ad-card-h"><h2>Profile</h2></header>
        <Field label="Display name"><input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Email" hint="Ask an owner to change the sign-in email."><input value={me.email} disabled /></Field>
        <div className="ad-actions"><Btn kind="primary" icon="save" type="submit" busy={busy}>Save profile</Btn></div></form>
      <ChangePassword />
    </div>
  </div>;
}

/* Administrator Portal: "#/login/ADMIN". Email and password only (never the customer email-code login).
   No shop navigation here. The server checks every admin request; this page only collects the sign-in. */
export function AdminPortal() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.title = "Administrator Login — PAPYRON";
    api("admin/auth/me").then(r => { if (r.user) location.replace(ROOT + "admin/dashboard"); else setReady(true); }).catch(() => setReady(true));
  }, []);
  return (
    <main className="adp" aria-label="PAPYRON administrator login">
      {ready ? <PortalLogin /> : <p className="adp-wait" role="status">Loading…</p>}
    </main>
  );
}

function PortalLogin() {
  const [f, setF] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState({}), [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(""), [asking, setAsking] = useState(false);
  const formRef = useRef(null);
  const forgot = async () => {
    if (asking || busy) return;
    const email = f.email.trim(); setSent("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setErr({ email: "Please enter your admin email address first." }); formRef.current?.querySelector("#adp-e")?.focus(); return; }
    setAsking(true); setErr({});
    try { setSent(await forgotPassword(email)); setF(v => ({ ...v, password: "" })); }
    catch (x) { setErr({ form: x.status === 0 ? "Network error: we couldn't reach the server. Check your connection and try again." : x.message }); }
    finally { setAsking(false); }
  };
  const set = k => e => { setF(x => ({ ...x, [k]: e.target.value })); if (err[k] || err.form) setErr({}); };
  const submit = async e => {
    e.preventDefault();
    if (busy) return;
    const er = { email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim()) ? "Please enter your admin email address." : null, password: !f.password ? "Please enter your password." : null };
    if (er.email || er.password) { setErr(er); setTimeout(() => formRef.current?.querySelector("[aria-invalid=true]")?.focus(), 0); return; }
    setBusy(true); setErr({});
    try { await api("admin/auth/login", { method: "POST", body: { email: f.email.trim(), password: f.password } }); location.replace(ROOT + "admin/dashboard"); }
    catch (x) { setErr({ form: x.status === 0 ? "Network error: we couldn't reach the server. Check your connection and try again." : x.message }); setF(v => ({ ...v, password: "" })); setBusy(false); }
  };
  return (
    <div className="adp-grid">
      <div className="adp-brand"><Logo /></div>
      <div className="adp-show">
        <h2>PAPYRON Administrator <span>Control Panel</span></h2>
        <p className="adp-tags"><span>Manage products</span><i>|</i><span>Inventory</span><i>|</i><span>Orders</span><i>|</i><span>Invoices</span></p>
        <AuthScene />
      </div>
      <form className="adp-card" ref={formRef} noValidate onSubmit={submit} aria-labelledby="adp-h">
        <span className="adp-shield" aria-hidden="true"><ShieldLock size={46} /></span>
        <h1 id="adp-h">Administrator Login</h1>
        <p className="adp-sub">PAPYRON Admin Panel</p>
        {err.form && <p className="adp-err" role="alert">{err.form}</p>}
        {sent && !err.form && <p className="adp-ok" role="status">{sent}</p>}
        <div className={`adp-fld${err.email ? " bad" : ""}`}>
          <label htmlFor="adp-e">Admin Email</label>
          <div className="adp-in"><span className="adp-ico" aria-hidden="true"><MailIco size={22} /></span>
            <input id="adp-e" type="email" autoComplete="username" inputMode="email" placeholder="Enter administrator email" value={f.email} onChange={set("email")}
              aria-invalid={!!err.email || undefined} aria-describedby={err.email ? "adp-e-e" : undefined} /></div>
          {err.email && <p className="adp-fe" id="adp-e-e">{err.email}</p>}
        </div>
        <div className={`adp-fld${err.password ? " bad" : ""}`}>
          <label htmlFor="adp-p">Password</label>
          <div className="adp-in"><span className="adp-ico" aria-hidden="true"><LockIco size={22} /></span>
            <input id="adp-p" type={show ? "text" : "password"} autoComplete="current-password" placeholder="Enter password" value={f.password} onChange={set("password")}
              aria-invalid={!!err.password || undefined} aria-describedby={err.password ? "adp-p-e" : undefined} />
            <button type="button" className="adp-eye" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} aria-controls="adp-p" onClick={() => setShow(s => !s)}>
              {show ? <EyeOffIco size={22} /> : <EyeIco size={22} />}</button></div>
          {err.password && <p className="adp-fe" id="adp-p-e">{err.password}</p>}
          <button type="button" className="adp-forgot" onClick={forgot} disabled={asking} aria-busy={asking || undefined}>{asking ? "Sending…" : "Forgot password?"}</button>
        </div>
        <button className="adp-btn" type="submit" disabled={busy} aria-busy={busy || undefined}>
          {busy ? <><span className="au-spin" aria-hidden="true" />Signing in…</> : <>Login to Admin <ArrowR size={20} /></>}</button>
        <p className="adp-note"><LockIco size={18} /> Secure Administrator Access Only</p>
      </form>
    </div>
  );
}

export function ChangePassword({ forced }) {
  const { setMe, setPerms, notify, call } = useAdmin();
  const [f, setF] = useState({ current: "", password: "", password2: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (f.password.length < 8) return setErr("Use at least 8 characters for the new password.");
    if (f.password !== f.password2) return setErr("The two new passwords don't match.");
    setBusy(true); setErr("");
    try { const r = await call("auth/password", { method: "POST", body: { current: f.current, password: f.password } }); setPerms(r.perms); setMe(r.user); notify("Password changed."); setF({ current: "", password: "", password2: "" }); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const t = show ? "text" : "password";
  return (
    <form className={`ad-card${forced ? " ad-forced" : ""}`} noValidate onSubmit={submit}>
      <header className="ad-card-h"><h2>{forced ? <>Choose a new <em>password</em></> : "Change password"}</h2></header>
      {forced && <p className="ad-muted">You signed in with a temporary password. Enter it once more, then choose your own new password.</p>}
      {err && <p className="ad-err" role="alert">{err}</p>}
      <Field label={forced ? "Temporary password" : "Current password"}><input type={t} autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} /></Field>
      <Field label="New password" hint="At least 8 characters."><input type={t} autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
      <Field label="Confirm new password"><input type={t} autoComplete="new-password" value={f.password2} onChange={e => setF({ ...f, password2: e.target.value })} /></Field>
      <label className="ad-check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show passwords</label>
      <div className="ad-actions">
        {forced && <Btn kind="ghost" onClick={async () => { await api("admin/auth/logout", { method: "POST" }).catch(() => {}); location.replace(PORTAL); }}>Sign out</Btn>}
        <Btn kind="primary" icon="key" type="submit" busy={busy}>Save new password</Btn></div>
    </form>
  );
}
