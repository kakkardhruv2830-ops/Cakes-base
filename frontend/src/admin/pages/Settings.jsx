import { useEffect, useRef, useState } from "react";
import { ROOT } from "../../api.js";
import { Logo, setBrand } from "../../logo.jsx";
import { useAdmin, rs, num, dt, ago, fileUrl } from "../ctx.js";
import { Avatar, Btn, Card, Empty, ErrorBox, Field, Ico, L, Menu, Modal, PageHead, Pager, Pill, Search, Skel, Toggle, useDebounced, useLoad } from "../ui.jsx";

/* one card per setting: [address, title, icon, permission, what is inside] */
const SECTIONS = [
  ["general", "General", "store", "settings:read", "Business name, address, GSTIN, contact and social links"],
  ["brand", "Brand", "brand", "settings:read", "Logo and browser tab icon"],
  ["appearance", "Appearance", "palette", "settings:read", "Website colours, headings and button style"],
  ["email", "Email & SMTP", "mail", ["settings:smtp", "emails:read"], "Mail server, email templates and delivery log"],
  ["shipping", "Shipping & Freight", "truck", "settings:read", "Freight rules, delivery estimate and couriers"],
  ["payments", "Payments & Orders", "rupee", "settings:read", "Payment methods and order rules"],
  ["invoice", "Invoice", "file", "settings:read", "Invoice details, number prefix, logo and signature"],
  ["printing", "Custom printing", "brand", "settings:read", "Logo and text printing on cake bases: print area, margins, uploads"],
  ["users", "Admin Users", "users", "users:manage", "Who can sign in to admin and what they can do"],
  ["search", "Search & Google", "search", "settings:read", "Home page search texts, Google verification, product list for Google and what is missing"],
  ["health", "Website Health", "shield", "settings:read", "Search results, photo sizes, sitemap, shop memory and backups"],
  ["logs", "Logs", "clock", "activity:read", "Every order, stock change, new customer, enquiry and admin action"],
  ["activity", "Activity & Backups", "history", "activity:read", "What admins changed, and database backups"],
];
/* short line on the card: what is set now, or what is missing */
const FREIGHT = { ZONE: "Freight by zone", FIXED: "Fixed charge", FREE: "Free shipping", FREE_ABOVE: "Free above a value", MANUAL: "Quoted per order" };
function statusOf(k, d) {
  const s = d?.settings; if (!s) return null;
  const mail = s.smtp, pays = Object.values(s.payments || {}).filter(p => p?.enabled).length;
  return { general: ["green", "GSTIN on invoices"], brand: [s.brand.logoUrl ? "green" : "grey", s.brand.logoUrl ? "Own logo uploaded" : "Default logo"],
    email: !d.env?.smtp ? ["amber", "Sending is off"] : mail.lastTestOk === false ? ["red", "Last test failed"] : ["green", "Sending is on"],
    shipping: ["grey", FREIGHT[s.shipping.mode] || "Not set"], payments: pays ? ["green", `${pays} method${pays > 1 ? "s" : ""} on`] : ["amber", "No method on"],
    invoice: s.invoice.prefix ? ["grey", `Prefix ${s.invoice.prefix}`] : ["amber", "No prefix set"] }[k] || null;
}

export function SettingsArea({ tab }) {
  const { can } = useAdmin();
  const list = SECTIONS.filter(t => can(t[3])), cur = list.find(t => t[0] === tab);
  if (!list.length) return <Empty icon="shield" title="No settings available for your role" />;
  return cur ? <Section key={cur[0]} cur={cur} /> : <Hub list={list} />;
}
function Hub({ list }) {
  const { can } = useAdmin();
  const [d, reload, err] = useLoad(can("settings:read") ? "settings" : null);
  return <div className="ad-page">
    <PageHead title="Settings" sub="Choose what you want to change." />
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-hub">{list.map(([k, l, i, , about]) => { const st = statusOf(k, d); return <L key={k} to={`/settings/${k}`} className="ad-hubc">
      <span className="ic"><Ico n={i} s={24} /></span>
      <span className="tx"><b>{l}</b><small>{about}</small>{st && <span className={`ad-pill dot ${st[0]}`}>{st[1]}</span>}</span>
      <Ico n="chevR" s={20} /></L>; })}</div>
  </div>;
}
/* each section loads the saved settings afresh, so it never opens with old values */
function Section({ cur: [k, title, , , about] }) {
  const { can } = useAdmin();
  const [d, reload, err] = useLoad(!["users", "logs", "activity", "printing", "health"].includes(k) && can("settings:read") ? "settings" : null);
  const p = { s: d && { ...d.settings, env: d.env }, all: d, reload };
  return <div className="ad-page">
    <L to="/settings" className="ad-hubback"><Ico n="chevL" s={18} />All settings</L>
    <PageHead title={title} sub={`${about}.`} />
    {err && <ErrorBox e={err} retry={reload} />}
    {k === "users" ? <Users /> : k === "logs" ? <Logs /> : k === "activity" ? <Activity /> : k === "health" ? <Health /> : k === "printing" ? <Printing /> : k === "email" && !can("settings:read") ? <EmailLog /> : !d ? <Card><Skel rows={8} h={30} /></Card> : {
      general: <General {...p} />, brand: <Brand {...p} />, appearance: <Appearance {...p} />, email: <Email {...p} />, shipping: <Shipping {...p} />, payments: <div className="ad-sgrid"><Checkout {...p} /></div>, invoice: <Invoice {...p} />, search: <SearchGoogle {...p} />,
    }[k]}
  </div>;
}

/* form state with an "unsaved changes" flag */
function useForm(init) {
  const [f, setF] = useState(init), [base, setBase] = useState(JSON.stringify(init));
  const dirty = JSON.stringify(f) !== base;
  useEffect(() => { const b = e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }; addEventListener("beforeunload", b); return () => removeEventListener("beforeunload", b); }, [dirty]);
  return { f, setF, dirty, set: (k, v) => setF(x => ({ ...x, [k]: v })), inp: k => ({ value: f[k] ?? "", onChange: e => setF(x => ({ ...x, [k]: e.target.value })) }), reset: () => setF(JSON.parse(base)), commit: v => { setF(v); setBase(JSON.stringify(v)); } };
}
function SaveRow({ dirty, busy, onSave, onReset, disabled, label = "Save Changes" }) {
  return <div className={`ad-actions ad-saverow${dirty ? " on" : ""}`} style={{ alignItems: "center" }}>
    {dirty && <span className="ad-dirty" style={{ marginRight: "auto" }}>You have unsaved changes</span>}
    <Btn kind="ghost" icon="reset" onClick={onReset} disabled={!dirty || busy}>Reset</Btn>
    <Btn icon="save" busy={busy} disabled={disabled || !dirty} onClick={onSave}>{label}</Btn>
  </div>;
}
function useSaver(key, form, toBody = x => x) {
  const { call, notify, can } = useAdmin();
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const save = async (q = "") => {
    setBusy(true); setErr("");
    try { const r = await call(`settings/${key}${q}`, { method: "PUT", body: toBody(form.f) }); notify("Settings saved. The website uses them straight away."); return r; }
    catch (x) { setErr(x.message); notify(x.message, "err"); return { error: x }; } finally { setBusy(false); }
  };
  return { save, busy, err, ro: !can("settings:write") };
}

/* ---------- General ---------- */
function General({ s }) {
  const form = useForm({ ...s.business, social: { instagram: "", facebook: "", youtube: "", linkedin: "", x: "", ...(s.business.social || {}) } });
  const { f, inp, setF, dirty, reset, commit } = form;
  const { save, busy, err, ro } = useSaver("business", form);
  const soc = k => ({ value: f.social[k] || "", onChange: e => setF(x => ({ ...x, social: { ...x.social, [k]: e.target.value } })) });
  return <div className="ad-sgrid">
    <Card title="Business *details*">
      {err && <p className="ad-err" role="alert">{err}</p>}
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-row"><Field label="Registered business name" req><input {...inp("legalName")} /></Field><Field label="Brand name" hint="Shown on the website, e.g. PAPYRON"><input {...inp("brand")} /></Field></div>
        <Field label="Address"><textarea rows={3} {...inp("address")} /></Field>
        <div className="ad-row"><Field label="GSTIN" hint="Blank = 06ABSFS9754Q1ZU, which is on every invoice."><input {...inp("gstin")} onChange={e => form.set("gstin", e.target.value.toUpperCase())} maxLength={15} /></Field>
          <div className="ad-row" style={{ "--c": 2 }}><Field label="State"><input {...inp("state")} /></Field><Field label="State code"><input {...inp("stateCode")} maxLength={4} /></Field></div></div>
      </fieldset>
    </Card>
    <Card title="Contact & *support*">
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-row"><Field label="Contact email"><input type="email" {...inp("email")} /></Field><Field label="Phone"><input type="tel" {...inp("phone")} /></Field></div>
        <div className="ad-row"><Field label="WhatsApp number" hint="With country code, e.g. +91 98…"><input type="tel" {...inp("whatsapp")} /></Field><Field label="Support hours"><input {...inp("supportHours")} placeholder="e.g. Mon–Sat, 10am–6pm" /></Field></div>
        <div className="ad-row"><Field label="Support email"><input type="email" {...inp("supportEmail")} /></Field><Field label="Support phone"><input type="tel" {...inp("supportPhone")} /></Field></div>
      </fieldset>
      <p className="ad-note" style={{ marginBottom: 0 }}><Ico n="info" s={18} /><span>The website header, footer, contact page and emails use these details as soon as you save.</span></p>
    </Card>
    <Card title="Social *links*" className="span">
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-row" style={{ "--c": 3 }}>{[["instagram", "Instagram"], ["facebook", "Facebook"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["x", "X (Twitter)"]].map(([k, l]) => <Field key={k} label={l}><input type="url" placeholder="https://" {...soc(k)} /></Field>)}</div>
      </fieldset>
      {!ro && <SaveRow dirty={dirty} busy={busy} onReset={reset} onSave={async () => { const r = await save(); if (r.settings) commit({ ...r.settings.business, social: { ...f.social, ...r.settings.business.social } }); }} />}
    </Card>
  </div>;
}

/* ---------- Brand: logo + favicon ---------- */
function Brand({ s, reload }) {
  const { can } = useAdmin();
  const ro = !can("settings:write");
  return <div className="ad-sgrid">
    <Card title="Logo">
      <ImageSlot kind="logo" url={s.brand.logoUrl} fallback={ROOT + "assets/logo.webp?v=2"} ro={ro} done={reload} hint="PNG, JPG or WebP up to 8 MB. Transparent PNG works best. A wide logo fits best. It replaces the logo on the website, in the admin, in emails and on new invoices." dark opaque={s.brand.logoOpaque} />
    </Card>
    <Card title="Favicon">
      <ImageSlot kind="favicon" url={s.brand.faviconUrl} fallback={ROOT + "assets/favicon.png"} ro={ro} done={reload} hint="A square image, at least 64 × 64 px. Shown in browser tabs." small />
    </Card>
    <Card title="Brand *name*" className="span">
      <p className="ad-muted">The brand name and contact details live in <L to="/settings/general">General</L>; colours and fonts in <L to="/settings/appearance">Appearance</L>.</p>
    </Card>
  </div>;
}
function ImageSlot({ kind, url, fallback, fallbackName = "PAPYRON image", ro, done, hint, dark, opaque, small }) {
  const { call, notify, confirm } = useAdmin();
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false), ref = useRef(null);
  const up = async file => {
    if (!file) return; if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return notify("Use a JPG, PNG or WebP image.", "err"); if (file.size > 8 * 1024 * 1024) return notify("That image is over 8 MB.", "err");
    setBusy(true); try { const form = new FormData(); form.append("file", file); const r = await call(`settings/images/${kind}`, { method: "POST", form }); setBrand(r.settings.brand); notify("Image uploaded."); done(); } catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const del = async () => { if (!(await confirm({ title: "Remove this image?", body: <p>{fallback ? `The ${fallbackName} will be used again.` : "No image will be shown."}</p>, ok: "Remove", danger: true }))) return; try { const r = await call(`settings/images/${kind}`, { method: "DELETE" }); setBrand(r.settings.brand); notify("Removed."); done(); } catch (x) { notify(x.message, "err"); } };
  const src = url || fallback;
  return <div className="ad-logobox">
    <div style={{ display: "grid", gap: 8 }}>
      <div className="ad-logoprev">{src ? <img src={src} alt="Current image" style={small ? { width: 64, height: 64 } : undefined} onError={e => { e.currentTarget.style.display = "none"; }} /> : <Ico n="image" s={32} />}</div>
      {dark && <div className="ad-logoprev dark" style={{ aspectRatio: 2.4 }}>{src && <img src={url || ROOT + "assets/logo-dark-bg.svg"} alt="" style={{ maxHeight: 56, filter: url && opaque === false ? "brightness(0) invert(1)" : undefined }} />}</div>}
      <small className="ad-muted">{url ? "In use: your uploaded image" : fallback ? `In use: ${fallbackName}` : "No image yet"}</small>
    </div>
    <div>
      {!ro && <div className={`ad-drop${over ? " on" : ""}`} role="button" tabIndex={0} onClick={() => ref.current.click()} onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), ref.current.click())}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); up(e.dataTransfer.files[0]); }}>
        <span>{busy ? <span className="ad-spin" /> : <Ico n="cloud" s={26} />}</span><b>{src ? "Change image" : "Upload image"}</b><small>Tap to choose a file, or drop it here.</small><small>{hint}</small>
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { up(e.target.files[0]); e.target.value = ""; }} />
      </div>}
      {url && !ro && <Btn kind="danger ghost sm" icon="trash" onClick={del} style={{ marginTop: 10 }}>{fallback ? `Remove and use ${fallbackName}` : "Remove"}</Btn>}
    </div>
  </div>;
}

/* ---------- Appearance: colour tokens with contrast check and live preview ---------- */
const COLORS = [["primary", "Primary (buttons, links)"], ["primaryDark", "Primary dark (hover, header)"], ["secondary", "Secondary (soft fills)"], ["accent", "Accent (highlights)"], ["background", "Page background"], ["surface", "Cards / surfaces"], ["text", "Text"], ["buttonText", "Button text"]];
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const ratio = (a, b) => { try { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); } catch { return 21; } };
function Appearance({ s, all }) {
  const { confirm } = useAdmin();
  const form = useForm(s.theme);
  const { f, set, dirty, reset, commit } = form;
  const { save, busy, ro } = useSaver("theme", form);
  const okHex = v => /^#[0-9a-fA-F]{6}$/.test(v);
  const checks = [["Text on background", f.text, f.background], ["Text on cards", f.text, f.surface], ["Button text on primary", f.buttonText, f.primary], ["Primary links on background", f.primary, f.background]].map(([l, a, b]) => [l, okHex(a) && okHex(b) ? ratio(a, b) : 0]);
  const weak = checks.filter(c => c[1] < 4.5);
  const radius = { rounded: 999, soft: 10, square: 2 }[f.buttonStyle];
  const doSave = async () => {
    if (!COLORS.every(([k]) => okHex(f[k]))) return;
    let r = await save();
    if (r.error?.data?.problems && await confirm({ title: "Save hard-to-read colours?", body: <><p>{r.error.message}</p><p>Low contrast makes the website harder to read, especially on phones outdoors.</p></>, ok: "Save anyway", danger: true })) r = await save("?force=1");
    if (r.settings) commit(r.settings.theme);
  };
  const restore = async () => { if (await confirm({ title: "Restore the default PAPYRON forest-green theme?", body: <p>The form is filled with the default colours. Nothing changes on the website until you save.</p>, ok: "Restore defaults" })) form.setF({ ...all.defaults.theme }); };
  return <div className="ad-sgrid">
    <Card title="Colours *& style*" actions={!ro && <Btn kind="ghost sm" icon="reset" onClick={restore}>Restore default</Btn>}>
      <div className="ad-colors">{COLORS.map(([k, l]) => <label key={k} className="ad-color">
        <input type="color" value={okHex(f[k]) ? f[k] : "#000000"} onChange={e => set(k, e.target.value)} disabled={ro} aria-label={l} />
        <span>{l}</span>
        <input type="text" value={f[k]} onChange={e => set(k, e.target.value.trim())} disabled={ro} aria-label={`${l} hex code`} aria-invalid={!okHex(f[k]) || undefined} maxLength={7} />
      </label>)}</div>
      <div className="ad-row" style={{ marginTop: 14 }}>
        <Field label="Heading typography"><select value={f.headingFont} onChange={e => set("headingFont", e.target.value)} disabled={ro}><option value="serif">Elegant serif (DM Serif Display)</option><option value="sans">Modern sans (Plus Jakarta Sans)</option></select></Field>
        <Field label="Button style"><select value={f.buttonStyle} onChange={e => set("buttonStyle", e.target.value)} disabled={ro}><option value="rounded">Pill (fully rounded)</option><option value="soft">Soft corners</option><option value="square">Square</option></select></Field>
      </div>
      <h3 style={{ font: "400 17px var(--serif)", color: "var(--sb)", margin: "6px 0 8px" }}>Readability check</h3>
      <ul className="ad-lowlist">{checks.map(([l, r]) => <li key={l}><Ico n={r >= 4.5 ? "ok" : "warn"} s={18} style={{ color: r >= 4.5 ? "var(--green)" : "var(--amber)" }} /><div>{l}</div><span className={`ad-pill ${r >= 4.5 ? "green" : r >= 3 ? "amber" : "red"}`}>{r ? r.toFixed(1) : "—"} : 1</span></li>)}</ul>
      {weak.length > 0 && <p className="ad-note warn" style={{ marginTop: 10 }}><Ico n="warn" s={18} /><span>Aim for at least 4.5 : 1 so text stays readable.</span></p>}
      <p className="ad-note" style={{ marginTop: 10 }}><Ico n="info" s={18} /><span>Colours apply to the website’s buttons, links, backgrounds and text. Product photos are never recoloured, and the homepage animation is unchanged.</span></p>
      {!ro && <SaveRow dirty={dirty} busy={busy} onReset={reset} onSave={doSave} disabled={!COLORS.every(([k]) => okHex(f[k]))} />}
    </Card>
    <Card title="Live *preview*">
      <div className="ad-tprev" style={{ background: f.background, color: f.text }}>
        <header style={{ background: f.primaryDark, color: "#fff" }}><Logo dark alt="PAPYRON" style={{ width: 152, height: "auto" }} /></header>
        <div className="bd">
          <h4 style={{ fontFamily: f.headingFont === "serif" ? "var(--serif)" : "var(--sans)", fontWeight: f.headingFont === "serif" ? 400 : 750, color: f.text }}>Crafted for cakes, <span style={{ color: f.primary, fontStyle: f.headingFont === "serif" ? "italic" : "normal" }}>packed for perfection.</span></h4>
          <p>Food-grade cake bases and paper containers for bakeries.</p>
          <div style={{ background: f.surface, borderRadius: 14, padding: 14, display: "flex", gap: 12, alignItems: "center", border: `1px solid ${f.secondary}` }}>
            <img src={ROOT + "assets/auth/round-gold-flat.webp"} alt="" width="64" height="64" style={{ objectFit: "contain" }} />
            <div style={{ flex: 1 }}><b>Round Cake Base</b><p style={{ fontSize: 13, opacity: .75 }}>Sizes 6″ – 16″</p></div>
            <span style={{ background: f.accent, color: "#1b1b1b", borderRadius: 99, padding: "3px 10px", fontSize: 12, fontWeight: 700 }}>New</span>
          </div>
          <div className="bt"><span style={{ background: f.primary, color: f.buttonText, borderRadius: radius }}>Add to cart</span><span style={{ background: f.secondary, color: f.primaryDark, borderRadius: radius }}>Bulk Orders</span></div>
          <a href="#preview" onClick={e => e.preventDefault()} style={{ color: f.primary, fontWeight: 650 }}>View all products →</a>
        </div>
      </div>
    </Card>
  </div>;
}

/* ---------- Email / SMTP ---------- */
function Email({ s, reload }) {
  const { call, notify, can, me } = useAdmin();
  const sm = s.smtp;
  const form = useForm({ enabled: sm.enabled, host: sm.host, port: sm.port || 587, encryption: sm.encryption || "STARTTLS", user: sm.user, password: "", clearPassword: false, fromName: sm.fromName, fromEmail: sm.fromEmail, replyTo: sm.replyTo, infoEmail: sm.infoEmail || "", infoPassword: "", teamEmail: sm.teamEmail || "" });
  const { f, inp, set, dirty, reset, commit } = form;
  const [show, setShow] = useState(false), [show2, setShow2] = useState(false), [busy, setBusy] = useState(""), [msg, setMsg] = useState(null), [to, setTo] = useState(me.email);
  const [st, setSt] = useState(sm);
  const w = can("settings:smtp");
  const body = () => ({ ...f, port: +f.port, password: f.password || undefined, infoPassword: f.infoPassword || undefined });
  const saveIt = async () => {
    setBusy("save"); setMsg(null);
    try { const r = await call("settings-smtp", { method: "PUT", body: body() }); const n = r.settings.smtp; setSt(n); commit({ ...f, password: "", infoPassword: "", clearPassword: false }); notify(r.active ? "Email settings saved. Email sending is on." : "Email settings saved. Email sending is off."); }
    catch (x) { setMsg({ bad: true, t: x.message }); } finally { setBusy(""); }
  };
  const test = async () => {
    setBusy("test"); setMsg(null);
    try { const r = await call("settings-smtp/test", { method: "POST", body: body() }); setSt(r.settings.smtp); setMsg({ t: r.message }); }
    catch (x) { if (x.data?.settings) setSt(x.data.settings.smtp); setMsg({ bad: true, t: x.data?.error || x.message }); } finally { setBusy(""); }
  };
  const sendTest = async () => {
    setBusy("send"); setMsg(null);
    try { const r = await call("settings-smtp/test-email", { method: "POST", body: { to } }); setSt(r.settings.smtp); setMsg({ t: r.message }); }
    catch (x) { if (x.data?.settings) setSt(x.data.settings.smtp); setMsg({ bad: true, t: x.message }); } finally { setBusy(""); }
  };
  const active = st.enabled && st.host && st.fromEmail;
  const stat = !active ? ["off", "ban", "Email sending is off", all => "Customers don’t receive OTP codes by email until this is set up and switched on."]
    : st.lastTestOk === false ? ["bad", "warn", "Last test failed", () => st.lastTestError || "The server didn’t accept the connection."]
      : st.lastTestOk ? ["ok", "ok", "Connected", () => `Last successful test ${ago(st.lastSuccessAt)}.`] : ["off", "info", "Saved, not tested yet", () => "Use Test Connection to check the details."];
  return <div className="ad-sgrid">
    <Card title="SMTP *settings*">
      <div className={`ad-status ${stat[0]}`} style={{ marginBottom: 16 }}><span><Ico n={stat[1]} s={20} /></span><div><b>{stat[2]}</b><small>{stat[3]()}{st.lastTestAt ? ` Last test: ${dt(st.lastTestAt)}.` : ""}</small></div></div>
      {!s.env?.settingsKey && <p className="ad-note warn"><Ico n="warn" s={18} /><span>No SETTINGS_KEY is set on the server, so a development key is used to encrypt the SMTP password. Set SETTINGS_KEY in the server’s .env before going live.</span></p>}
      {s.env?.mailSource === "gmail-api" && <p className="ad-note"><Ico n="info" s={18} /><span>When switched on, emails go out through the Gmail API. The sender and reply-to below apply; the SMTP host, port, username and password are not used.</span></p>}
      {msg && <div className={`ad-note ${msg.bad ? "bad" : "ok"}`} role={msg.bad ? "alert" : "status"}><Ico n={msg.bad ? "warn" : "ok"} s={18} /><span>{msg.t}</span></div>}
      <fieldset disabled={!w} style={{ border: 0, padding: 0, margin: 0 }}>
        <label className="ad-check"><Toggle on={f.enabled} onChange={v => set("enabled", v)} label="Send emails" disabled={!w} /> Send emails from this website</label>
        <div className="ad-row" style={{ "--c": 3 }}>
          <Field label="SMTP host" className="span2"><input {...inp("host")} placeholder="smtp.example.com" autoComplete="off" /></Field>
          <Field label="Port"><input type="number" {...inp("port")} inputMode="numeric" /></Field>
          <Field label="Encryption"><select {...inp("encryption")} onChange={e => { const v = e.target.value; form.setF(x => ({ ...x, encryption: v, port: v === "SSL" ? 465 : v === "STARTTLS" ? 587 : x.port })); }}><option value="STARTTLS">STARTTLS (587)</option><option value="SSL">SSL / TLS (465)</option><option value="NONE">None</option></select></Field>
        </div>
        <div className="ad-row">
          <Field label="Username"><input {...inp("user")} autoComplete="off" /></Field>
          <Field label="Password" hint={sm.hasPassword && !f.clearPassword ? "A password is saved (hidden). Type a new one to replace it." : "Stored encrypted on the server; never shown again."}>
            <div className="ad-in-pre"><input type={show ? "text" : "password"} {...inp("password")} placeholder={sm.hasPassword && !f.clearPassword ? "•••••••• saved" : ""} autoComplete="new-password" style={{ paddingLeft: 13, paddingRight: 46 }} />
              <button type="button" className="ad-ibtn sm" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} onClick={() => setShow(x => !x)}><Ico n={show ? "eyeOff" : "eye"} s={18} /></button></div></Field>
        </div>
        {sm.hasPassword && <label className="ad-check"><input type="checkbox" checked={f.clearPassword} onChange={e => set("clearPassword", e.target.checked)} /> Remove the saved password</label>}
        <div className="ad-row" style={{ "--c": 3 }}>
          <Field label="Sender name"><input {...inp("fromName")} placeholder="PAPYRON" /></Field>
          <Field label="Sender email"><input type="email" {...inp("fromEmail")} /></Field>
          <Field label="Reply-to email"><input type="email" {...inp("replyTo")} /></Field>
        </div>
        <h3 className="ad-mailh">Second mailbox</h3>
        <p className="ad-hint" style={{ margin: "0 0 10px" }}>Sends login codes, admin passwords, bulk enquiries and support requests. Orders keep using the mailbox above. Leave it empty to send everything from the mailbox above.</p>
        <div className="ad-row">
          <Field label="Second mailbox email"><input type="email" {...inp("infoEmail")} placeholder="info@example.com" autoComplete="off" /></Field>
          <Field label="Second mailbox password" hint={st.hasInfoPassword && f.infoEmail === st.infoEmail ? "A password is saved (hidden). Type a new one to replace it." : "Stored encrypted on the server; never shown again."}>
            <div className="ad-in-pre"><input type={show2 ? "text" : "password"} {...inp("infoPassword")} placeholder={st.hasInfoPassword && f.infoEmail === st.infoEmail ? "•••••••• saved" : ""} autoComplete="new-password" style={{ paddingLeft: 13, paddingRight: 46 }} />
              <button type="button" className="ad-ibtn sm" aria-label={show2 ? "Hide second password" : "Show second password"} aria-pressed={show2} onClick={() => setShow2(x => !x)}><Ico n={show2 ? "eyeOff" : "eye"} s={18} /></button></div></Field>
        </div>
        <h3 className="ad-mailh">Your team</h3>
        <Field label="Team email" hint="Gets every new order, bulk enquiry, support request and low stock email. Empty: all admins who handle orders get them."><input type="email" {...inp("teamEmail")} /></Field>
      </fieldset>
      {w && <div className={`ad-actions ad-saverow${dirty ? " on" : ""}`} style={{ alignItems: "center" }}>
        {dirty && <span className="ad-dirty" style={{ marginRight: "auto" }}>You have unsaved changes</span>}
        <Btn kind="ghost" icon="reset" disabled={!dirty || !!busy} onClick={reset}>Reset</Btn>
        <Btn kind="ghost" icon="link" busy={busy === "test"} disabled={!!busy || !f.host} onClick={test}>Test Connection</Btn>
        <Btn icon="save" busy={busy === "save"} disabled={!dirty || !!busy} onClick={saveIt}>Save Changes</Btn>
      </div>}
    </Card>
    <div className="ad-stack">
      {w && <Card title="Send a *test email*">
        <p className="ad-muted" style={{ marginBottom: 12 }}>Sends a real email with the saved settings. Success is shown only when the mail server accepts it.</p>
        <Field label="Send to"><input type="email" value={to} onChange={e => setTo(e.target.value)} /></Field>
        <Btn icon="send" busy={busy === "send"} disabled={!!busy || dirty || !active} onClick={sendTest}>Send Test Email</Btn>
        {dirty && <p className="ad-hint" style={{ marginTop: 8 }}>Save your changes first.</p>}
        {!active && !dirty && <p className="ad-hint" style={{ marginTop: 8 }}>Switch email sending on and save first.</p>}
      </Card>}
    </div>
    <div className="span"><Templates init={s.emails} sending={!!active} canSend={w && !!active} /></div>
    {can("emails:read") && <div className="span"><EmailLog /></div>}
  </div>;
}

/* ---------- email templates: a switch and a preview for each type ---------- */
const MAILS = [
  ["order_confirmed", "Order Confirmed", "orders", "When an order is placed. The PDF invoice is attached once it is issued."],
  ["order_in_progress", "Order In Progress", "loader", "Not sent automatically: new orders move to In Progress on their own."],
  ["order_out_for_delivery", "Order Dispatched", "truck", "When you mark the order Dispatched."],
  ["order_delivered", "Order Delivered", "ok", "When you mark the order Delivered."],
];
const OTHER_MAILS = [
  ["order_updates", "Other order updates", "refresh", "A short note when an order is packed, dispatched or cancelled."],
  ["admin_orders", "New-order alerts", "bell", "Sent to the team email above (or your admins) when a customer places an order."],
];
function Templates({ init, sending, canSend }) {
  const { call, notify, can } = useAdmin();
  const [on, setOn] = useState(init), [busy, setBusy] = useState(""), [open, setOpen] = useState(null);
  const ro = !can("settings:write");
  const flip = async (k, l, v) => {
    const prev = on; setBusy(k); setOn({ ...on, [k]: v });
    try { const r = await call("settings/emails", { method: "PUT", body: { ...on, [k]: v } }); setOn(r.settings.emails); notify(`${l} email is ${v ? "on" : "off"}.`); }
    catch (x) { setOn(prev); notify(x.message, "err"); } finally { setBusy(""); }
  };
  const row = ([k, l, i, when], tpl) => <li key={k} className={on[k] ? "" : "off"}>
    <span className="ic"><Ico n={i} s={20} /></span>
    <div><b>{l}</b><small>{when}</small></div>
    {tpl && <Btn kind="ghost sm" icon="eye" onClick={() => setOpen([k, l])} aria-label={`Preview ${l} email`}>Preview</Btn>}
    <span className="sw"><em aria-hidden="true">{on[k] ? "On" : "Off"}</em><Toggle on={on[k]} onChange={v => flip(k, l, v)} label={`Send ${l} email`} disabled={ro || !!busy} /></span>
  </li>;
  return <Card title="Email *templates*">
    <p className="ad-muted" style={{ marginBottom: 12 }}>Switch each type of email on or off. Changes are saved straight away.</p>
    {!sending && <p className="ad-note warn"><Ico n="warn" s={18} /><span>Email sending is off in the SMTP settings above, so none of these go out yet.</span></p>}
    <h3 className="ad-mailh">Sent to customers</h3>
    <ul className="ad-mails">{MAILS.map(m => row(m, true))}</ul>
    <h3 className="ad-mailh">Other emails</h3>
    <ul className="ad-mails">{OTHER_MAILS.map(m => row(m, false))}
      <li><span className="ic"><Ico n="key" s={20} /></span><div><b>Login codes (OTP)</b><small>Always sent, because customers can’t log in without them.</small></div><span className="sw"><Pill c="grey">Always on</Pill></span></li></ul>
    {open && <TemplatePreview k={open[0]} name={open[1]} canSend={canSend} close={() => setOpen(null)} />}
  </Card>;
}
function TemplatePreview({ k, name, canSend, close }) {
  const { call, me } = useAdmin();
  const [d, reload, err] = useLoad(`settings-emails/${k}/preview`);
  const [to, setTo] = useState(me.email), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null);
  const send = async () => {
    setBusy(true); setMsg(null);
    try { const r = await call(`settings-emails/${k}/test`, { method: "POST", body: { to } }); setMsg({ t: r.message }); }
    catch (x) { setMsg({ bad: true, t: x.message }); } finally { setBusy(false); }
  };
  return <Modal title={`${name} email`} sub="Words in [brackets] are filled in from the real order." onClose={close} wide>
    {err && <ErrorBox e={err} retry={reload} />}
    {!d ? !err && <Skel rows={8} h={26} /> : <>
      <p className="ad-mailsub"><small>Subject</small><b>{d.subject}</b></p>
      {/* sandbox: the email can't run scripts or open links from here */}
      <iframe className="ad-mailprev" title={`Preview of the ${name} email`} sandbox="" srcDoc={d.html} />
      {canSend && <div className="ad-mailtest"><Field label="Send a test copy to"><input type="email" value={to} onChange={e => setTo(e.target.value)} /></Field><Btn icon="send" busy={busy} onClick={send}>Send Test</Btn></div>}
      {msg && <div className={`ad-note ${msg.bad ? "bad" : "ok"}`} role={msg.bad ? "alert" : "status"} style={{ margin: "12px 0 0" }}><Ico n={msg.bad ? "warn" : "ok"} s={18} /><span>{msg.t}</span></div>}
    </>}
  </Modal>;
}
function EmailLog() {
  const [st, setSt] = useState(""), [page, setPage] = useState(1);
  const [d, reload, err] = useLoad(`emails?size=25&page=${page}${st ? "&status=" + st : ""}`);
  return <Card title="Delivery *log*" pad={false} actions={<select aria-label="Email status" value={st} onChange={e => { setSt(e.target.value); setPage(1); }} style={{ width: "auto" }}><option value="">All emails</option><option value="SENT">Accepted</option><option value="FAILED">Failed</option><option value="NOT_CONFIGURED">Not sent (no SMTP)</option></select>}>
    {err && <div style={{ padding: 16 }}><ErrorBox e={err} retry={reload} /></div>}
    {!d ? <div style={{ padding: 18 }}><Skel rows={5} /></div> : !d.emails.length ? <Empty icon="mail" title="No emails yet" />
      : <div className="ad-tblw"><table className="ad-tbl"><thead><tr><th>When</th><th>To</th><th>Type</th><th>Subject</th><th>Result</th></tr></thead>
        <tbody>{d.emails.map(e => <tr key={e.id}><td className="nw">{dt(e.createdAt)}</td><td>{e.to}</td><td><span className="ad-act">{e.kind}</span></td><td>{e.subject}</td>
          <td>{e.status === "SENT" ? <Pill c="green" dot>Accepted</Pill> : e.status === "FAILED" ? <Pill c="red" dot>Failed</Pill> : <Pill c="grey" dot>Not sent</Pill>}{e.error && <small>{e.error}</small>}</td></tr>)}</tbody></table></div>}
    {d && <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} noun="emails" onPage={setPage} />}
  </Card>;
}

/* ---------- Shipping & freight, checkout and payments ---------- */
const MODES = [["ZONE", "Freight by zone", "Each product’s freight add-on per piece for the customer’s delivery zone (Products → Pricing). Items without one get the freight quoted by you."], ["FIXED", "Fixed charge", "Same freight on every order."], ["FREE", "Free shipping", "No freight charge."], ["FREE_ABOVE", "Free above a value", "Fixed charge, free above an order value."], ["MANUAL", "Quoted per order", "You enter the freight after the order; the customer pays once it’s set."]];
const DAY_FIELDS = [["NCR", "Delhi NCR (days)"], ["NORTH", "Nearby states (days)"], ["REST", "Rest of India (days)"], ["LOGO", "Extra days with a logo"]];
function Shipping({ s }) {
  const form = useForm({ mode: s.shipping.mode, fixed: s.shipping.fixed || "", freeAbove: s.shipping.freeAbove || "", manualAbove: s.shipping.manualAbove || "", locations: (s.shipping.locations || []).join(", "), ncr: (s.shipping.ncrCities || []).join(", "), couriers: s.shipping.couriers || [], days: s.shipping.days, note: s.shipping.note || "" });
  const { f, set, inp, dirty, reset, commit } = form;
  const { save, busy, err, ro } = useSaver("shipping", form, x => ({ ...x, fixed: +x.fixed || 0, freeAbove: +x.freeAbove || 0, manualAbove: +x.manualAbove || 0, locations: x.locations.split(",").map(t => t.trim()).filter(Boolean), ncrCities: x.ncr.split(",").map(t => t.trim()).filter(Boolean), ncr: undefined, couriers: x.couriers.filter(c => c.name.trim()) }));
  const fr = (amt) => f.mode === "FREE" ? 0 : f.mode === "MANUAL" || f.mode === "ZONE" ? null : f.mode === "FREE_ABOVE" && +f.freeAbove && amt >= +f.freeAbove ? 0 : +f.fixed || 0;
  return <div className="ad-sgrid">
    <Card title="Freight *rules*">
      {err && <p className="ad-err" role="alert">{err}</p>}
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-seg" style={{ "--n": 3 }} role="radiogroup" aria-label="Freight mode">{MODES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.mode === k} aria-pressed={f.mode === k} onClick={() => set("mode", k)}>{l}</button>)}</div>
        <p className="ad-muted" style={{ marginBottom: 14 }}>{MODES.find(m => m[0] === f.mode)[2]}</p>
        {(f.mode === "FIXED" || f.mode === "FREE_ABOVE") && <div className="ad-row">
          <Field label="Freight charge (₹)" req><div className="ad-in-pre"><span>₹</span><input type="number" min="0" inputMode="decimal" {...inp("fixed")} /></div></Field>
          {f.mode === "FREE_ABOVE" && <Field label="Free shipping above (₹)" req><div className="ad-in-pre"><span>₹</span><input type="number" min="0" inputMode="decimal" {...inp("freeAbove")} /></div></Field>}
        </div>}
        {f.mode === "ZONE" && <Field label="Delhi NCR cities" hint="Comma separated. Addresses in Delhi, or in one of these cities, get the Delhi NCR rate. Other addresses in Haryana, Punjab, Rajasthan, UP, Himachal or J&K get that zone’s rate; the rest of India gets the Rest of India rate."><input {...inp("ncr")} /></Field>}
        {f.mode !== "MANUAL" && <Field label="Bulk orders: quote freight manually above (₹)" hint="Optional. Large orders get “freight to be confirmed” instead of the rule above. 0 = off."><div className="ad-in-pre"><span>₹</span><input type="number" min="0" inputMode="decimal" {...inp("manualAbove")} /></div></Field>}
        <div className="ad-row">{DAY_FIELDS.map(([k, l]) => <Field key={k} label={l} req><input type="number" min={k === "LOGO" ? 0 : 1} max="60" step="1" inputMode="numeric" value={f.days[k]} onChange={e => set("days", { ...f.days, [k]: e.target.value })} /></Field>)}</div>
        <p className="ad-muted" style={{ marginBottom: 14 }}>Delivery time in working days from the day of the order. Customers see the actual date for their pincode. Sundays are not counted. The Shipping Policy page shows the same days.</p>
        <Field label="Supported states / locations" hint="Comma separated. Blank = deliver everywhere in India."><input {...inp("locations")} placeholder="e.g. Haryana, Delhi, Punjab" /></Field>
        <Field label="Shipping note at checkout"><textarea rows={2} {...inp("note")} maxLength={500} /></Field>
      </fieldset>
      {!ro && <SaveRow dirty={dirty} busy={busy} onReset={reset} onSave={async () => { const r = await save(); if (r.settings) { const n = r.settings.shipping; commit({ mode: n.mode, fixed: n.fixed || "", freeAbove: n.freeAbove || "", manualAbove: n.manualAbove || "", locations: (n.locations || []).join(", "), ncr: (n.ncrCities || []).join(", "), couriers: n.couriers || [], days: n.days, note: n.note || "" }); } }} />}
    </Card>
    <div className="ad-stack">
      <Card title="Couriers">
        <p className="ad-muted" style={{ marginBottom: 12 }}>Offered when you dispatch an order. Put <code>{"{number}"}</code> in the tracking link to fill in the tracking number.</p>
        {f.couriers.map((c, k) => <div key={k} className="ad-specs" style={{ marginBottom: 8 }}><div>
          <input aria-label="Courier name" placeholder="Courier name" value={c.name} disabled={ro} onChange={e => set("couriers", f.couriers.map((x, j) => j === k ? { ...x, name: e.target.value } : x))} />
          <input aria-label="Tracking link" placeholder="https://…{number}" value={c.trackingUrl} disabled={ro} onChange={e => set("couriers", f.couriers.map((x, j) => j === k ? { ...x, trackingUrl: e.target.value } : x))} />
          <button type="button" className="ad-ibtn" aria-label="Remove courier" disabled={ro} onClick={() => set("couriers", f.couriers.filter((_, j) => j !== k))}><Ico n="trash" s={17} /></button></div></div>)}
        {!ro && <Btn kind="ghost sm" icon="plus" onClick={() => set("couriers", [...f.couriers, { name: "", trackingUrl: "" }])}>Add courier</Btn>}
      </Card>
      <Card title="What customers *see*">
        <dl className="ad-dl">{[5000, 20000, 60000].map(v => <div key={v} style={{ display: "contents" }}><dt>Order of {rs(v)}</dt><dd>{f.mode === "ZONE" ? "By zone and quantity" : fr(v) == null || (+f.manualAbove && f.mode !== "MANUAL" && v >= +f.manualAbove) ? "Freight to be confirmed" : fr(v) ? rs(fr(v)) : "Free shipping"}</dd></div>)}</dl>
      </Card>
    </div>
  </div>;
}
function Checkout({ s }) {
  const pay = useForm(s.payments || { COD: { enabled: false, label: "" }, BANK_TRANSFER: { enabled: false, label: "", details: "" }, RAZORPAY: { enabled: false, label: "" } });
  const ord = useForm(s.orders || { requireVerifiedEmail: true, shippingNote: "", pendingPaymentHoldHours: 48, invoicePrefix: "PAP" });
  const ps = useSaver("payments", pay), os = useSaver("orders", ord);
  const setM = (m, k, v) => pay.setF(x => ({ ...x, [m]: { ...x[m], [k]: v } }));
  return <>
    <Card title="Payment *methods*">
      {ps.err && <p className="ad-err" role="alert">{ps.err}</p>}
      <fieldset disabled={ps.ro} style={{ border: 0, padding: 0, margin: 0 }}>
        {/* online payment is Cashfree UPI, switched on by the keys on the server (PAYMENT_PROVIDER, CASHFREE_*), not by a switch here */}
        {(op => <div style={{ borderBottom: "1px solid var(--line2)", padding: "6px 0 10px", marginBottom: 6 }}>
          <b>Online payment (UPI)</b>
          <p className="ad-muted" style={{ margin: "4px 0 2px", fontWeight: op.on ? 600 : 400 }}>{op.on ? `On — ${op.label}${op.testMode && !/test/i.test(op.label) ? " (test mode: no real money)" : ""}` : op.wanted ? "Off — Cashfree is chosen, but its keys are missing or are still test keys on the live shop." : "Off — Cashfree keys have not been added on the server yet. Customers are told that online payment is not available."}</p>
          <small className="ad-muted">The Cashfree keys are added on the server by the developer, never typed here.</small>
        </div>)(s.env?.payment || {})}
        {[["COD", "Cash on delivery"], ["BANK_TRANSFER", "Bank transfer / UPI"]].map(([k, l]) => pay.f[k] && <div key={k} style={{ borderBottom: "1px solid var(--line2)", padding: "6px 0 10px", marginBottom: 6 }}>
          <label className="ad-check"><Toggle on={pay.f[k].enabled} onChange={v => setM(k, "enabled", v)} label={l} disabled={ps.ro || (k === "RAZORPAY" && !s.env?.razorpay)} /> <b>{l}</b>{k === "RAZORPAY" && !s.env?.razorpay && <small className="ad-muted">&nbsp;— keys not set on the server</small>}</label>
          <Field label="Label at checkout"><input value={pay.f[k].label} onChange={e => setM(k, "label", e.target.value)} maxLength={80} /></Field>
          {k === "BANK_TRANSFER" && <Field label="Bank / UPI details shown to the customer"><textarea rows={3} value={pay.f[k].details} onChange={e => setM(k, "details", e.target.value)} maxLength={1000} /></Field>}
        </div>)}
      </fieldset>
      {!ps.ro && <SaveRow dirty={pay.dirty} busy={ps.busy} onReset={pay.reset} onSave={async () => { const r = await ps.save(); if (r.settings) pay.commit(r.settings.payments); }} />}
    </Card>
    <Card title="Order *rules*">
      {os.err && <p className="ad-err" role="alert">{os.err}</p>}
      <fieldset disabled={os.ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <label className="ad-check"><Toggle on={ord.f.requireVerifiedEmail} onChange={v => ord.set("requireVerifiedEmail", v)} label="Require a verified email to order" disabled={os.ro} /> Require a verified email to place an order</label>
        <Field label="Hold unpaid online orders for (hours)" hint="Unpaid online orders are cancelled after this and their stock released."><input type="number" min="1" max="168" value={ord.f.pendingPaymentHoldHours} onChange={e => ord.set("pendingPaymentHoldHours", e.target.value)} /></Field>
      </fieldset>
      {!os.ro && <SaveRow dirty={ord.dirty} busy={os.busy} onReset={ord.reset} onSave={async () => { const r = await os.save(); if (r.settings) ord.commit(r.settings.orders); }} />}
    </Card>
  </>;
}

/* ---------- Invoice settings ---------- */
function Invoice({ s, reload }) {
  const { call, can } = useAdmin();
  const form = useForm({ legalName: s.invoice.legalName || "", address: s.invoice.address || "", gstin: s.invoice.gstin || "", prefix: s.invoice.prefix || "", terms: s.invoice.terms || "", bankDetails: s.invoice.bankDetails || "", footer: s.invoice.footer || "" });
  const { f, inp, set, dirty, reset, commit } = form;
  const { save, busy, err, ro } = useSaver("invoice", form);
  const [latest, setLatest] = useState(undefined);
  useEffect(() => { if (can("orders:read")) call("orders?size=10").then(r => setLatest(r.orders.find(o => o.stage !== "CANCELLED") || null), () => setLatest(null)); else setLatest(null); }, [call, can]);
  return <div className="ad-sgrid">
    <Card title="Invoice *details*">
      {err && <p className="ad-err" role="alert">{err}</p>}
      <p className="ad-note"><Ico n="info" s={18} /><span>Changes apply to invoices issued from now on. Issued invoices keep their stored PDF and number.</span></p>
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-row"><Field label="Registered business name" hint={`Blank = ${s.business.legalName}`}><input {...inp("legalName")} /></Field><Field label="Invoice number prefix" hint="e.g. PAPYRON → PAPYRON/2026-27/0001"><input {...inp("prefix")} onChange={e => set("prefix", e.target.value.toUpperCase())} maxLength={12} /></Field></div>
        <Field label="Address on invoices" hint="Blank = the business address from General."><textarea rows={3} {...inp("address")} /></Field>
        <Field label="GSTIN on invoices" hint="Blank = the GSTIN from General, or 06ABSFS9754Q1ZU."><input {...inp("gstin")} onChange={e => set("gstin", e.target.value.toUpperCase())} maxLength={15} /></Field>
        <Field label="Bank details" hint="Replace the text in [brackets]. A line still in brackets is left off real invoices."><textarea rows={4} {...inp("bankDetails")} maxLength={800} /></Field>
        <Field label="Terms & conditions"><textarea rows={4} {...inp("terms")} maxLength={1500} /></Field>
        <Field label="Footer note"><input {...inp("footer")} maxLength={200} /></Field>
      </fieldset>
      {!ro && <SaveRow dirty={dirty} busy={busy} onReset={reset} onSave={async () => { const r = await save(); if (r.settings) { const n = r.settings.invoice; commit({ legalName: n.legalName || "", address: n.address || "", gstin: n.gstin || "", prefix: n.prefix || "", terms: n.terms || "", bankDetails: n.bankDetails || "", footer: n.footer || "" }); } }} />}
    </Card>
    <div className="ad-stack">
      <Card title="PDF *preview*">
        <p className="ad-muted" style={{ marginBottom: 12 }}>Opens a watermarked PREVIEW of the most recent order with the saved settings. Nothing is issued.</p>
        {latest === undefined ? <Skel rows={1} /> : latest ? <a className="ad-btn ghost" href={fileUrl(`orders/${latest.id}/invoice/preview`)} target="_blank" rel="noopener"><Ico n="eye" s={18} />Preview with {latest.number}</a> : <p className="ad-note"><Ico n="info" s={18} /><span>A preview needs at least one order.</span></p>}
        {dirty && <p className="ad-hint" style={{ marginTop: 8 }}>Save first — the preview uses saved settings.</p>}
      </Card>
      <Card title="Invoice *logo*"><ImageSlot kind="invoice-logo" url={s.invoice.logoUrl} fallback={s.brand.logoUrl || ROOT + "assets/logo.png"} fallbackName={s.brand.logoUrl ? "brand logo" : undefined} ro={ro} done={reload} hint="PNG, JPG or WebP up to 8 MB. It replaces the logo on invoices issued from now on." /></Card>
      <Card title="Signature"><ImageSlot kind="signature" url={s.invoice.signatureUrl} fallback="" ro={ro} done={reload} hint="A scanned authorised signature (PNG with transparent background works best)." /></Card>
    </div>
  </div>;
}

/* ---------- Admin users ---------- */
const ROLE_C = { OWNER: "gold", MANAGER: "green", INVENTORY_MANAGER: "blue", ORDER_MANAGER: "amber" };
function Users() {
  const { me, call, notify, confirm } = useAdmin();
  const [d, reload, err] = useLoad("users");
  const [edit, setEdit] = useState(null), [temp, setTemp] = useState(null);
  const act = async (u, what) => {
    const T = { reset: [`Reset access for ${u.email}?`, "They are signed out and get a new temporary password that must be changed at the next sign-in.", "Reset access"], revoke: [`Sign ${u.email} out everywhere?`, "All their active sessions end.", "Revoke sessions"], disable: [`Disable ${u.email}?`, "They are signed out and can’t sign in until re-enabled.", "Disable"], enable: [`Enable ${u.email}?`, "They can sign in again.", "Enable"] }[what];
    if (!(await confirm({ title: T[0], body: <p>{T[1]}</p>, ok: T[2], danger: what !== "enable" }))) return;
    try {
      if (what === "reset") { const r = await call(`users/${u.id}/reset`, { method: "POST" }); setTemp({ email: u.email, pw: r.tempPassword, mail: r.emailStatus }); }
      else if (what === "revoke") { const r = await call(`users/${u.id}/revoke`, { method: "POST" }); notify(`${r.revoked} session${r.revoked === 1 ? "" : "s"} ended.`); }
      else { await call(`users/${u.id}`, { method: "PUT", body: { disabled: what === "disable" } }); notify(what === "disable" ? "User disabled." : "User enabled."); }
      reload();
    } catch (x) { notify(x.message, "err"); }
  };
  return <>
    {err && <ErrorBox e={err} retry={reload} />}
    <Card title="Admin *Users*" pad={false} actions={<Btn icon="plus" onClick={() => setEdit({})}>Add Admin User</Btn>}>
      {!d ? <div style={{ padding: 18 }}><Skel rows={4} /></div> : <div className="ad-tblw"><table className="ad-tbl ad-utbl">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th>Date added</th><th><span className="ad-sr">Actions</span></th></tr></thead>
        <tbody>{d.users.map(u => <tr key={u.id}>
          <td><div className="ad-ucell"><Avatar name={u.name || u.email} /><div><b>{u.name || "—"}</b>{u.id === me.id && <small>You</small>}</div></div></td>
          <td>{u.email}</td><td><Pill c={ROLE_C[u.role] || "grey"}>{u.roleLabel}</Pill>{u.extraPerms?.length > 0 && <small>+{u.extraPerms.length} extra permission{u.extraPerms.length > 1 ? "s" : ""}</small>}</td>
          <td><span className={`ad-ustat${u.disabled ? " off" : ""}`}>{u.disabled ? "Disabled" : u.mustChangePassword ? "Invited" : "Active"}</span>{u.sessions > 0 && <small>{u.sessions} active session{u.sessions > 1 ? "s" : ""}</small>}</td>
          <td className="nw">{u.lastLoginAt ? ago(u.lastLoginAt) : "Never"}</td><td className="nw">{new Date(u.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
          <td><div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
            <button type="button" className="ad-ibtn sm" aria-label={`Edit ${u.email}`} onClick={() => setEdit(u)}><Ico n="edit" s={18} /></button>
            <Menu label={`More actions for ${u.email}`} items={[
              u.id !== me.id && { label: "Reset access", icon: "key", on: () => act(u, "reset") },
              { label: "Sign out everywhere", icon: "out", on: () => act(u, "revoke") },
              u.id !== me.id && (u.disabled ? { label: "Enable", icon: "ok", on: () => act(u, "enable") } : { label: "Disable", icon: "ban", danger: true, on: () => act(u, "disable") }),
            ]} /></div></td>
        </tr>)}</tbody></table></div>}
    </Card>
    {d && <Card title="Roles">
      <div className="ad-grid2">{d.roles.map(r => <div key={r.id}><Pill c={ROLE_C[r.id]}>{r.label}</Pill><p className="ad-muted" style={{ fontSize: 13, marginTop: 6 }}>{r.perms.includes("*") ? "Full access, including admin users and email settings." : r.perms.map(p => PERM_L[p] || p).join(", ")}</p></div>)}</div>
    </Card>}
    {edit && <UserDialog u={edit} roles={d.roles} allPerms={d.allPerms} close={() => setEdit(null)} done={(r) => { setEdit(null); reload(); if (r?.tempPassword) setTemp({ email: r.user.email, pw: r.tempPassword, mail: r.emailStatus }); }} />}
    {temp && <Modal title="Temporary password" sub={temp.email} onClose={() => setTemp(null)} foot={<Btn onClick={() => setTemp(null)}>Done</Btn>}>
      <p>Share this password with the user privately. It is shown only once and must be changed at the first sign-in.</p>
      <div className="ad-code"><span>{temp.pw}</span><button type="button" className="ad-ibtn sm" aria-label="Copy password" onClick={() => navigator.clipboard?.writeText(temp.pw)}><Ico n="copy" s={18} /></button></div>
      <p className="ad-muted" style={{ marginTop: 12 }}>{temp.mail === "SENT" ? "It was also emailed to them." : temp.mail === "NOT_CONFIGURED" ? "Email isn’t set up, so it was not emailed." : "The email to them failed — share it yourself."} Sign-in page: {location.origin}{ROOT}#/login/ADMIN</p>
    </Modal>}
  </>;
}
const PERM_L = { dashboard: "Dashboard", "products:read": "View products", "products:write": "Edit products", "inventory:read": "View stock", "inventory:write": "Change stock", "orders:read": "View orders", "orders:write": "Update orders", "invoices:read": "View invoices", "invoices:write": "Issue & send invoices", "customers:read": "View customers", "customers:write": "Manage customers", reports: "Sales reports", "settings:read": "View settings", "settings:write": "Change settings", "settings:smtp": "Email / SMTP settings", "emails:read": "Email log", "activity:read": "Activity log", "users:manage": "Manage admin users" };
function UserDialog({ u, roles, allPerms, close, done }) {
  const { call, me } = useAdmin();
  const [f, setF] = useState({ name: u.name || "", email: u.email || "", role: u.role || "ORDER_MANAGER", perms: u.extraPerms || [] });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const base = roles.find(r => r.id === f.role)?.perms || [];
  const save = async () => {
    setBusy(true); setErr("");
    try { const r = u.id ? await call(`users/${u.id}`, { method: "PUT", body: { name: f.name, role: f.role, perms: f.perms } }) : await call("users", { method: "POST", body: f }); done(r); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Modal title={u.id ? `Edit ${u.email}` : "Add admin user"} sub={u.id ? undefined : "They get a temporary password and must choose their own at first sign-in. There is no public admin sign-up."} onClose={close}
    foot={<><Btn kind="ghost" onClick={close}>Cancel</Btn><Btn icon="save" busy={busy} onClick={save}>{u.id ? "Save" : "Add user"}</Btn></>}>
    {err && <p className="ad-err" role="alert">{err}</p>}
    <div className="ad-row"><Field label="Name" req><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} maxLength={80} /></Field>
      <Field label="Email" req><input type="email" value={f.email} disabled={!!u.id} onChange={e => setF({ ...f, email: e.target.value })} /></Field></div>
    <Field label="Role" hint={u.id === me.id ? "You can’t change your own role." : undefined}><select value={f.role} disabled={u.id === me.id} onChange={e => setF({ ...f, role: e.target.value })}>{roles.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>
    {!base.includes("*") && <Field label="Extra permissions" hint="On top of the role. Greyed items are already included.">
      <div className="ad-perms">{allPerms.map(p => <label key={p} className="ad-check" style={{ minHeight: 38 }}><input type="checkbox" disabled={base.includes(p)} checked={base.includes(p) || f.perms.includes(p)} onChange={e => setF(x => ({ ...x, perms: e.target.checked ? [...x.perms, p] : x.perms.filter(y => y !== p) }))} /> {PERM_L[p] || p}</label>)}</div></Field>}
  </Modal>;
}

/* ---------- Logs: everything that happened in the shop, newest first (owner, 29 Dec 2026) ---------- */
const LOG_KIND = { orders: ["Orders", "orders"], stock: ["Stock", "box"], customers: ["New customers", "user"], enquiries: ["Enquiries", "mail"], admin: ["Admin actions", "shield"] };
/* "inventory.low_stock" -> "Inventory: low stock" */
const actionText = a => { const [x, y = ""] = a.replace(/_/g, " ").split("."); return x[0].toUpperCase() + x.slice(1) + (y ? `: ${y}` : ""); };
/* saved details are often JSON: show them as "name: value" */
const plain = v => v == null || v === "" ? "none" : typeof v === "object" ? Object.entries(v).map(([k, x]) => (Array.isArray(v) ? plain(x) : `${k}: ${plain(x)}`)).join(", ") : String(v);
const detailText = t => { if (!/^[{[]/.test(t || "")) return t; try { return plain(JSON.parse(t)); } catch { return t; } };
function Logs() {
  const [q, setQ] = useState(""), [kind, setKind] = useState(""), [page, setPage] = useState(1), dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const [d, reload, err, busy] = useLoad(`logs?page=${page}${kind ? "&kind=" + kind : ""}${dq ? "&q=" + encodeURIComponent(dq) : ""}`);
  const pick = k => { setKind(k); setPage(1); };
  return <>
    <div className="ad-logbar"><Search value={q} onChange={setQ} placeholder="Search order, product, customer or admin" /><Btn kind="ghost" icon="reset" busy={busy && !!d} onClick={reload}>Refresh</Btn></div>
    <div className="ad-tabs" role="group" aria-label="Kind of log">
      {["", ...(d?.kinds || [])].map(k => <button key={k} type="button" className="ad-tab" aria-current={kind === k ? "true" : undefined} onClick={() => pick(k)}>{k ? LOG_KIND[k][0] : "All"}</button>)}
    </div>
    {err && <ErrorBox e={err} retry={reload} />}
    <div className="ad-card flush">
      {!d ? !err && <div style={{ padding: 18 }}><Skel rows={8} /></div> : !d.logs.length ? <Empty icon="clock" title="No logs found">{q || kind ? "Nothing matches this search." : "Orders, stock changes and new customers will appear here."}</Empty>
        : <><ul className="ad-logs" style={{ opacity: busy ? .6 : 1 }}>{d.logs.map(l => { const [, icon] = LOG_KIND[l.kind], text = detailText(l.text); return <li key={l.id}>
          <span className="ic"><Ico n={icon} s={19} /></span>
          <div className="tx"><b>{l.title || actionText(l.action)}</b>
            {l.item && (l.link ? <L to={l.link} className="ad-link">{l.item}</L> : <span>{l.item}</span>)}
            {l.change != null && <span className="st">{l.change !== 0 && <em className={l.change > 0 ? "up" : "down"}>{l.change > 0 ? "+" : "−"}{num(Math.abs(l.change))} pieces</em>}Stock now {num(l.stock)}</span>}
            {text && <small>{text}</small>}</div>
          <div className="wh"><time dateTime={l.at}>{dt(l.at)}</time>{l.by && <small>by {l.by}</small>}{l.ip && <small>{l.ip}</small>}</div>
        </li>; })}</ul>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.size} noun="logs" onPage={setPage} /></>}
    </div>
  </>;
}

/* ---------- Activity log + backups ---------- */
function Activity() {
  const { can, call, notify } = useAdmin();
  const [q, setQ] = useState(""), [page, setPage] = useState(1); const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const [d, reload, err] = useLoad(`activity?page=${page}${dq ? "&q=" + encodeURIComponent(dq) : ""}`);
  const [bk, reloadBk] = useLoad(can("users:manage") ? "backups" : null);
  const [busy, setBusy] = useState(false);
  const backup = async () => { setBusy(true); try { await call("backups", { method: "POST" }); notify("Database backup created."); reloadBk(); } catch (x) { notify(x.message, "err"); } finally { setBusy(false); } };
  return <>
    <Card title="Activity *Log*" pad={false} actions={<div style={{ minWidth: 240 }}><Search value={q} onChange={setQ} placeholder="Search action, admin or details" /></div>}>
      {err && <div style={{ padding: 16 }}><ErrorBox e={err} retry={reload} /></div>}
      {!d ? <div style={{ padding: 18 }}><Skel rows={8} /></div> : !d.activity.length ? <Empty icon="history" title="No activity found" />
        : <><div className="ad-tblw"><table className="ad-tbl"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Item</th><th>Details</th></tr></thead>
          <tbody>{d.activity.map(a => <tr key={a.id}><td className="nw">{dt(a.at)}</td><td>{a.by || "System"}{a.ip && <small>{a.ip}</small>}</td><td><span className="ad-act">{a.action}</span></td><td>{a.entity}{a.entityId ? ` #${a.entityId}` : ""}</td>
            <td style={{ maxWidth: 360, overflowWrap: "anywhere", fontSize: 13 }}>{a.details}</td></tr>)}</tbody></table></div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={50} noun="entries" onPage={setPage} /></>}
    </Card>
    {bk && <Card title="*Backups*" actions={<Btn kind="ghost" icon="save" busy={busy} onClick={backup}>Back up now</Btn>}>
      <p className="ad-muted" style={{ marginBottom: 10 }}>Each backup is one encrypted file with the database, photos and customer files. The nightly job on the server makes one, and you can make one now. Keep a copy away from the server too.</p>
      {!bk.backups.length ? <p className="ad-muted">No backups yet.</p> : <ul className="ad-lowlist">{bk.backups.slice(0, 6).map(b => <li key={b.name}><Ico n="save" s={18} style={{ color: "var(--g)" }} /><div><b>{b.name}</b><small>{dt(b.at)} · {(b.size / 1048576).toFixed(1)} MB</small></div></li>)}</ul>}
    </Card>}
  </>;
}

/* ---------- website health: only what the server really knows, worked out when this page opens ---------- */
const mb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
function Health() {
  const { can, call, notify } = useAdmin();
  const [d, reload, err] = useLoad("website-health"), [busy, setBusy] = useState("");
  useEffect(() => { if (!d?.photos.waiting) return; const t = setTimeout(reload, 5000); return () => clearTimeout(t); }, [d, reload]);
  const act = (a, msg) => async () => { setBusy(a); try { await call("website-health/" + a, { method: "POST", body: {} }); notify(msg); await reload(); } catch (x) { notify(x.message, "err"); } finally { setBusy(""); } };
  const btn = (a, icon, label, msg) => can("settings:write") && <Btn kind="ghost" icon={icon} busy={busy === a} disabled={!!busy} onClick={act(a, msg)}>{label}</Btn>;
  if (err) return <ErrorBox e={err} retry={reload} />;
  if (!d) return <Card><Skel rows={8} h={30} /></Card>;
  const { products: p, photos: f, cache: c, backup: b } = d, row = (t, v) => <><dt>{t}</dt><dd>{v}</dd></>;
  const old = !b.last || Date.now() - new Date(b.last.at) > 2 * 864e5;
  return <div className="ad-sgrid">
    {d.hidden && <p className="ad-note warn span"><Ico n="info" s={18} /><span>This is a test copy: search engines are told not to list it.</span></p>}
    <Card title="*Shop*"><dl className="ad-dl">{row("Website and database", <Pill c="green" dot>Working</Pill>)}{row("Database answer time", `${d.app.database} ms`)}{row("Running since", dt(d.app.since))}{row("Memory in use", `${d.app.memory} MB`)}</dl></Card>
    <Card title="Last *Backup*"><dl className="ad-dl">{row("Last good backup", b.last ? <Pill c={old ? "amber" : "green"} dot>{dt(b.last.at)}</Pill> : <Pill c="red" dot>None yet</Pill>)}{b.last && row("Size", mb(b.last.size))}{row("Kept on this server", b.count)}</dl>{can("activity:read") && <p style={{ marginTop: 12 }}><L to="/settings/activity" className="ad-link">Open backups</L></p>}</Card>
    <Card title="*Sitemap*" actions={btn("sitemap", "reset", "Make again", "The sitemap was made again.")}><dl className="ad-dl">{row("Last updated", dt(d.sitemap.at))}{row("Pages listed", d.sitemap.count)}</dl><p style={{ marginTop: 12 }}><a className="ad-link" href={ROOT + "sitemap.xml"} target="_blank" rel="noopener">Open the sitemap</a></p></Card>
    <Card title="Shop *Memory*" actions={btn("cache", "reset", "Clear", "The shop's memory was cleared.")}><dl className="ad-dl">{row("Last change shown", c.changedAt ? dt(c.changedAt) : "—")}{row("Answered from memory", num(c.hits))}{row("Read from the database", num(c.loads))}{row("Kept for at most", c.seconds ? `${c.seconds} s` : "Off")}</dl><p className="ad-muted" style={{ marginTop: 12, fontSize: 13.5 }}>Changes made here show in the shop at once. Clearing is only needed after a change made outside this admin.</p></Card>
    <Card className="span" title="*Photos*" actions={btn("photos", "image", "Process again", "Photos without smaller sizes are being processed.")}><dl className="ad-dl">{row("With smaller sizes", f.ready)}{row("Waiting", f.waiting)}{row("Could not be processed", f.failed.length ? <Pill c="red" dot>{f.failed.length}</Pill> : 0)}{row("Smaller on phones by", mb(f.savedBytes))}{row("Photos on products", d.alt.photos)}{row("With an automatic description", d.alt.automatic)}</dl>
      {f.failed.length > 0 && <ul className="ad-lowlist" style={{ marginTop: 14 }}>{f.failed.map(x => <li key={x.url}><Ico n="info" s={18} style={{ color: "var(--red)" }} /><div><b>{x.url.split("/").pop()}</b><small>{x.error} · {dt(x.at)}</small></div></li>)}</ul>}</Card>
    <Card className="span" title="Products in *Search*"><dl className="ad-dl">{row("Published products", p.published)}{row("With your own search texts", p.ownText)}{row("With automatic search texts", p.published - p.ownText)}{row("With something missing", p.warnings.length)}</dl>
      {p.warnings.length ? <ul className="ad-lowlist" style={{ marginTop: 14 }}>{p.warnings.map(w => <li key={w.id}><Ico n="info" s={18} style={{ color: "var(--amber)" }} /><div><b>{can("products:read") ? <a className="ad-link" href={`${ROOT}admin/inventory/products/${w.id}#seo`}>{w.name}</a> : w.name}</b>{w.problems.map(t => <small key={t}>{t}</small>)}</div></li>)}</ul> : <p className="ad-note ok" style={{ marginTop: 14 }}><Ico n="ok" s={18} /><span>Every published product has what a good search result needs.</span></p>}</Card>
  </div>;
}

/* ---------- Search & Google: the owner's own texts and codes, and what the shop knows about itself ---------- */
function SearchGoogle({ s }) {
  const { can } = useAdmin(), form = useForm({ homeTitle: "", homeDescription: "", google: "", bing: "", ga: "", feed: false, indexNow: true, ...s.seo }), { f, inp, set, dirty, reset, commit } = form;
  const { save, busy, err, ro } = useSaver("seo", form), [d, reload, bad] = useLoad("search-status"), row = (t, v) => <><dt>{t}</dt><dd>{v}</dd></>;
  const some = (n, none = "None") => (n ? <Pill c="amber" dot>{n}</Pill> : <Pill c="green" dot>{none}</Pill>), link = i => (can("products:read") ? <a className="ad-link" href={`${ROOT}admin/inventory/products/${i.id}#seo`}>{i.name}</a> : i.name);
  return <div className="ad-sgrid">
    {bad && <div className="span"><ErrorBox e={bad} retry={reload} /></div>}
    {d?.hidden && <p className="ad-note warn span"><Ico n="info" s={18} /><span>This is a test copy: search engines are told not to list it.</span></p>}
    <Card title="Home page in *search*">
      {err && <p className="ad-err" role="alert">{err}</p>}
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="ad-gprev" aria-label="Search result preview"><small>{d?.url.replace(/^https?:\/\//, "") || location.host}</small><b>{f.homeTitle || d?.home[0]}</b><p>{f.homeDescription || d?.home[1]}</p></div>
        <Field label="Home page title" hint={f.homeTitle ? `${f.homeTitle.length}/70 · empty = automatic` : "Automatic. Write here to use your own."}><input {...inp("homeTitle")} maxLength={70} placeholder={d?.home[0]} /></Field>
        <Field label="Home page description" hint={f.homeDescription ? `${f.homeDescription.length}/170 · empty = automatic` : "Automatic. Write here to use your own."}><textarea rows={3} {...inp("homeDescription")} maxLength={170} placeholder={d?.home[1]} /></Field>
      </fieldset>
    </Card>
    <Card title="Google and *Bing*">
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <Field label="Google Search Console code" hint="Search Console → HTML tag. Paste the whole tag or only the code."><input {...inp("google")} maxLength={400} autoComplete="off" /></Field>
        <Field label="Bing Webmaster code" hint="Optional. Bing Webmaster Tools → HTML meta tag."><input {...inp("bing")} maxLength={400} autoComplete="off" /></Field>
        <Field label="Google Analytics ID" hint="Optional. Starts with G-. Visitors are asked first; no customer details are sent. Empty = off."><input {...inp("ga")} maxLength={2000} autoComplete="off" placeholder="G-XXXXXXXXXX" /></Field>
        <label className="ad-check"><Toggle on={f.indexNow} onChange={v => set("indexNow", v)} label="Tell Bing about changes" /> Tell Bing about changed pages (IndexNow)</label>
        <label className="ad-check"><Toggle on={f.feed} onChange={v => set("feed", v)} label="Product list for Google" /> Product list for Google Merchant Center</label>
        <p className="ad-muted" style={{ fontSize: 13.5, margin: "8px 0 0" }}>Switch it on only once the Merchant Center account is ready. It lists prices without delivery and gives Google the delivery cost separately.</p>
      </fieldset>
      {!ro && <SaveRow dirty={dirty} busy={busy} onReset={reset} onSave={async () => { const r = await save(); if (r.settings) { commit({ ...f, ...r.settings.seo }); reload(); } }} />}
    </Card>
    {!d ? !bad && <Card className="span"><Skel rows={6} h={30} /></Card> : <>
      <Card title="*Products*"><dl className="ad-dl">{row("In the shop", d.products)}{row("Nothing missing", d.complete)}{row("Without any description", some(d.noDescription))}{row("Same search title as another", some(d.twins.length))}{row("Photos", d.photos)}{row("Photos with an automatic description", d.noAlt)}{row("Photos that could not be made smaller", some(d.images.failed))}</dl></Card>
      <Card title="*Website*"><dl className="ad-dl">{row("Website address", d.site ? <Pill c="red" dot>{d.site}</Pill> : d.url)}{row("Pages in the sitemap", <a className="ad-link" href={ROOT + "sitemap.xml"} target="_blank" rel="noopener">{d.sitemap.count}</a>)}{row("Sitemap made", dt(d.sitemap.at))}{row("Old addresses that lead nowhere", some(d.dead.length))}{row("Google Search Console", s.seo?.google ? "Code added. Not connected to this admin." : <Pill c="grey">Not connected</Pill>)}{row("Bing (IndexNow)", !d.indexNow.on || !d.indexNow.real ? <Pill c="grey">Off</Pill> : d.indexNow.lastOk ? <>{d.indexNow.count} page{d.indexNow.count === 1 ? "" : "s"} sent, {dt(d.indexNow.lastOk)}</> : d.indexNow.lastStatus == null ? "Nothing sent yet" : <Pill c="amber" dot>Not accepted, tried again hourly</Pill>)}{row("Product list for Google", d.feed.on ? <Pill c="green" dot>On · {d.feed.items} entries</Pill> : <Pill c="grey">Off · {d.feed.items} entries ready</Pill>)}</dl>
        <p className="ad-muted" style={{ marginTop: 12, fontSize: 13.5 }}>Clicks, positions and indexed pages are only in Search Console. They are never estimated here. The sitemap can be made again under <L to="/settings/health">Website Health</L>.</p>{d.dead.length > 0 && <p className="ad-muted" style={{ fontSize: 13.5, overflowWrap: "anywhere" }}>{d.dead.map(x => `/products/${x}`).join(", ")}</p>}</Card>
      {d.twins.length > 0 && <Card className="span" title="Same search *title*"><ul className="ad-lowlist">{d.twins.map(t => <li key={t.join()}><Ico n="info" s={18} style={{ color: "var(--amber)" }} /><div><b>{t.join(", ")}</b></div></li>)}</ul></Card>}
      {d.feed.left.length > 0 && <Card className="span" title="Left out of the *Google list*"><ul className="ad-lowlist">{d.feed.left.map(i => <li key={i.name}><Ico n="info" s={18} style={{ color: "var(--amber)" }} /><div><b>{link(i)}</b><small>{i.why}</small></div></li>)}</ul></Card>}
      <Card className="span" title="To *improve*">{d.issues.length ? <ul className="ad-lowlist">{d.issues.map(i => <li key={i.id + i.text}><Ico n="info" s={18} style={{ color: "var(--amber)" }} /><div><b>{link(i)}</b><small>{i.text}</small></div></li>)}</ul> : <p className="ad-note ok"><Ico n="ok" s={18} /><span>Nothing is missing.</span></p>}</Card>
    </>}
  </div>;
}

/* ---------- custom printing on cake bases (owner, 21 Dec 2026) ---------- */
function Printing() {
  const { can, call, notify } = useAdmin();
  const [d, reload, err] = useLoad("customize-settings");
  const [f, setF] = useState(null), [busy, setBusy] = useState(false), [e, setE] = useState("");
  useEffect(() => { if (d) setF(Object.fromEntries(Object.entries(d.settings).map(([k, v]) => [k, v == null ? "" : v]))); }, [d]);
  if (err) return <ErrorBox e={err} retry={reload} />;
  if (!f) return <Card><Skel rows={6} h={30} /></Card>;
  const ro = !can("settings:write"), n = k => ({ type: "number", step: "0.01", inputMode: "decimal", value: f[k], onChange: x => setF({ ...f, [k]: x.target.value }) });
  const save = async () => {
    setBusy(true); setE("");
    const opt = k => (f[k] === "" ? null : +f[k]);
    try { await call("customize-settings", { method: "PUT", body: { maxUploadMb: +f.maxUploadMb, printWmm: +f.printWmm, printHmm: +f.printHmm, edgeMarginMm: +f.edgeMarginMm, minTextMm: +f.minTextMm,
      thumbMaxWmm: opt("thumbMaxWmm"), thumbMaxHmm: opt("thumbMaxHmm"), manualApproval: !!f.manualApproval } }); notify("Printing settings saved."); reload(); }
    catch (x) { setE(x.message); } finally { setBusy(false); }
  };
  return <div className="ad-sgrid">
    <Card title="Print *area*">
      {e && <p className="ad-err" role="alert">{e}</p>}
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <p className="ad-muted" style={{ marginBottom: 12 }}>The same physical size on every cake base size. Logos and text are fitted inside it without stretching.</p>
        <div className="ad-row"><Field label="Maximum width (mm)" hint="1.75 in = 44.45 mm"><input {...n("printWmm")} /></Field><Field label="Maximum height (mm)" hint="1 in = 25.4 mm"><input {...n("printHmm")} /></Field></div>
        <Field label="Clear space from the board edge (mm)" hint="Round: from the circular edge. Square: from the right and bottom edges."><input {...n("edgeMarginMm")} /></Field>
        <div className="ad-row"><Field label="Thumb: maximum width (mm)" hint="Blank = what fits on the thumb as photographed."><input {...n("thumbMaxWmm")} /></Field><Field label="Thumb: maximum height (mm)"><input {...n("thumbMaxHmm")} /></Field></div>
      </fieldset>
    </Card>
    <div className="ad-stack"><Card title="Uploads & *checks*">
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <Field label="Largest upload (MB)"><input {...n("maxUploadMb")} /></Field>
        <Field label="Smallest printable text (capital height, mm)" hint="Customers are asked to shorten text that would print smaller."><input {...n("minTextMm")} /></Field>
        <label className="ad-check"><Toggle on={!!f.manualApproval} onChange={v => setF({ ...f, manualApproval: v })} label="Review every design" /> Every new design waits for your artwork approval</label>
        <p className="ad-muted" style={{ marginTop: 10 }}>CorelDRAW conversion: {d.cdr ? "Inkscape found — CDR files convert automatically." : "Inkscape not found — CDR files are kept for manual review."}</p>
      </fieldset>
      {!ro && <div style={{ display: "flex", gap: 8, marginTop: 14 }}><Btn kind="gold" busy={busy} onClick={save}>Save</Btn><Btn kind="ghost" onClick={reload}>Reset</Btn></div>}
    </Card></div>
  </div>;
}
