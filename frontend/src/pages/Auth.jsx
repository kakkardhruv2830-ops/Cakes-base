import { useEffect, useRef, useState } from "react";
import { api, ROOT } from "../api.js";
import { PHONE, TEL } from "../data.js";
import { useStore } from "../store.jsx";
import { AuthLogo, AuthScene } from "./AuthScene.jsx";
import { ArrowL, ArrowR, ClockIco, LockIco, MailIco, Sprig, UserLine } from "../icons.jsx";

/* Customer login and signup with a one-time email code (no passwords).
   "#/login/checkout" and "#/signup/checkout" return the customer to checkout afterwards
   (the guest cart stays in this browser and is merged into the account at login).
   Layout: product composition (genuine cut-out photos on cream stone platforms) + form card.
   After "Send OTP" the card changes to the shared "Verify Your Email" screen. */
/* where to go after login: checkout (cart or a kept "Buy now"), back to the page the guest was on
   (#/login/return, e.g. after trying to save an address), or the account */
const backTo = () => { try { const h = sessionStorage.getItem("sb-return") || ""; sessionStorage.removeItem("sb-return"); return /^#\/[\w\-/%.]*$/.test(h) ? h : ""; } catch { return ""; } };
const nextHash = b => (b === "checkout" ? "#/checkout/address" : b === "return" ? backTo() || "#/account/profile" : "#/account/profile");
const PREFILL = "sb-login-email";   /* verified email handed from signup to login (this tab only) */

export function AuthView({ v, b, n }) {
  const on = v === "login" || v === "signup" || v === "legal";
  return (
    <section className={on ? "on" : undefined} id="v-auth" aria-label="Account access">
      {on && (v === "legal"
        ? <div className="page wrap"><div className="auth" key={`${v}-${b}-${n}`}><Legal kind={b} /></div></div>
        : <div className="au" key={`${b}-${n}`}><AuthPage focus={v} next={b} /></div>)}
    </section>
  );
}

const Logo = AuthLogo;
const Divider = () => <span className="au-div" aria-hidden="true"><i /><Sprig size={20} /><i /></span>;


/* field with label, inline error, optional leading icon and (for passwords) a show/hide toggle */
export function Field({ label, error, type = "text", id, hint, icon: Ico, ...rest }) {
  const [show, setShow] = useState(false);
  const pw = type === "password";
  return (
    <div className={`fld${error ? " bad" : ""}${Ico ? " has-ico" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="fld-in">
        {Ico && <span className="fld-ico" aria-hidden="true"><Ico size={22} /></span>}
        <input id={id} type={pw && show ? "text" : type} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined} {...rest} />
        {pw && <button type="button" className="fld-eye" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} onClick={() => setShow(s => !s)}>{show ? "Hide" : "Show"}</button>}
      </div>
      {error ? <p className="fld-e" id={`${id}-e`} role="alert">{error}</p> : hint ? <p className="fld-h" id={`${id}-h`}>{hint}</p> : null}
    </div>
  );
}

/* tiny form helper: values, per-field errors, a form-level message, busy flag */
export function useForm(init) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const bind = k => ({ value: f[k] ?? "", onChange: e => { setF(x => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value })); if (err[k]) setErr(x => ({ ...x, [k]: null })); } });
  /* run an API call; server errors with a field name land next to that field */
  const run = async fn => {
    setBusy(true); setMsg(null);
    try { return await fn(); }
    catch (e) { const fld = e.data?.field; if (fld && fld in f) setErr(x => ({ ...x, [fld]: e.message })); else setMsg({ kind: "err", text: e.message }); return undefined; }
    finally { setBusy(false); }
  };
  return { f, setF, err, setErr, msg, setMsg, busy, bind, run };
}
export const Msg = ({ m }) => m ? <div className={`form-msg ${m.kind}`} role={m.kind === "err" ? "alert" : "status"}>{m.text}</div> : null;
const emailOk = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
const firstBad = ref => setTimeout(() => ref.current?.querySelector("[aria-invalid=true]")?.focus(), 0);
const Spinner = () => <span className="au-spin" aria-hidden="true" />;

/* ---------- six single-digit boxes: auto-advance, backspace back, arrows, paste or autofill of the whole code ---------- */
export function OtpBoxes({ digits, setDigits, onComplete, disabled, invalid, idPrefix }) {
  const refs = useRef([]);
  /* latest digits, updated at once, so fast typing never works from an old copy */
  const cur = useRef(digits); cur.current = digits;
  const commit = arr => { cur.current = arr; setDigits(arr); };
  const focus = i => refs.current[Math.max(0, Math.min(5, i))]?.focus();
  const put = (start, str) => {
    const d = String(str).replace(/\D/g, "").slice(0, 6 - start).split("");
    if (!d.length) return;
    const arr = [...cur.current];
    d.forEach((x, k) => { arr[start + k] = x; });
    commit(arr);
    if (arr.every(Boolean)) { refs.current[5]?.blur(); onComplete?.(arr.join("")); } else focus(start + d.length);
  };
  const key = (i, e) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      const arr = [...cur.current];
      if (arr[i]) arr[i] = ""; else if (i > 0) { arr[i - 1] = ""; focus(i - 1); }
      commit(arr);
    } else if (e.key === "ArrowLeft") { e.preventDefault(); focus(i - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); focus(i + 1); }
  };
  /* on open (or after a wrong code clears the boxes) put the cursor in the first box */
  const empty = digits.every(d => !d);
  useEffect(() => { if (!disabled && empty) { const t = setTimeout(() => focus(0), 300); return () => clearTimeout(t); } }, [disabled, empty]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="otp-boxes" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input key={i} id={`${idPrefix}-${i}`} ref={el => (refs.current[i] = el)} className={`otp-box${d ? " has" : ""}`} value={d}
          type="text" inputMode="numeric" pattern="[0-9]*" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={6}
          aria-label={`Digit ${i + 1} of 6`} aria-invalid={invalid || undefined} disabled={disabled}
          /* one new digit normally; several when a keyboard suggestion or autofill drops the code into any box */
          onChange={e => { let v = e.target.value.replace(/\D/g, ""); if (!v) return; if (v.length === 2 && d) v = v[0] === d ? v[1] : v[0]; put(i, v); }}
          onKeyDown={e => key(i, e)} onFocus={e => e.target.select()}
          onPaste={e => { e.preventDefault(); const t = e.clipboardData.getData("text").replace(/\D/g, ""); put(t.length >= 6 ? 0 : i, t); }} />
      ))}
    </div>
  );
}

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(l => l - 1), 1000); return () => clearTimeout(t); }, [left]);
  return [left, setLeft];
}

/* ---------- the shared "Verify Your Email" screen (login and signup) ---------- */
function OtpScreen({ otp, onVerify, onResend, onChangeEmail, resending }) {
  const { ch, code, err, busy, left } = otp;
  const full = code.join("");
  const hRef = useRef(null);
  useEffect(() => { hRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  return (
    <div className="au-card au-otp" role="group" aria-labelledby="otp-h">
      <Logo />
      <h1 className="au-h" id="otp-h" ref={hRef}>Verify Your Email</h1>
      <Divider />
      <p className="au-lead">We've sent a 6-digit OTP to</p>
      <p className="au-pill"><MailIco size={20} /><b>{ch.email}</b></p>
      {!ch.emailConfigured && <div className="form-msg err" role="alert">Email delivery failed: email sending isn't set up on this website yet, so the code can't reach you. Please call us on <a href={TEL}>{PHONE}</a>.</div>}
      <form noValidate onSubmit={e => { e.preventDefault(); onVerify(full); }}>
        <OtpBoxes digits={code} setDigits={otp.setCode} onComplete={c => onVerify(c)} disabled={busy} invalid={!!err} idPrefix="otp" />
        {err && <p className="fld-e otp-err" role="alert">{err}</p>}
        <p className="otp-note">The code expires in 5 minutes. Can't see it? Check your Spam folder and mark the email “Not spam”.</p>
        <button className="btn btn-p au-btn" type="submit" disabled={busy || full.length !== 6} aria-busy={busy || undefined}>
          {busy ? <><Spinner />Verifying…</> : <>Verify &amp; Continue <span className="ar"><ArrowR size={20} /></span></>}</button>
      </form>
      <p className="au-resend" aria-live="polite"><ClockIco size={22} />
        {left > 0 ? <span>Resend OTP in <b>{left}s</b></span>
          : <button type="button" className="au-link" onClick={onResend} disabled={resending || busy}>{resending ? "Sending…" : "Resend OTP"}</button>}</p>
      <button type="button" className="au-link au-change" onClick={onChangeEmail}>Change Email Address</button>
    </div>
  );
}

/* shared logic for both flows: request a code, verify it, resend, change email */
function useOtp(path) {
  const EMPTY = ["", "", "", "", "", ""];
  const [ch, setCh] = useState(null);
  const [code, setCode] = useState(EMPTY);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useCountdown();
  const send = async body => {
    const r = await api(`auth/otp/${path}`, { method: "POST", body });
    if (r.password || r.exists !== undefined) return r;   /* administrator password step, or "no account" / "already has one": no code was sent */
    setCh(r); setCode(EMPTY); setErr(null); setLeft(r.resendIn || 60);
    return r;
  };
  const verify = async (c, done) => {
    if (busy) return;
    if (!/^\d{6}$/.test(c)) { setErr("Please enter all 6 digits."); return; }
    setBusy(true); setErr(null);
    try { const r = await api(`auth/otp/${path}/verify`, { method: "POST", body: { challenge: ch.challenge, code: c } }); await done(r); }
    catch (e) { setErr(e.data?.expired ? `${e.message} Use “Resend OTP” below.` : e.message); setCode(EMPTY); if (e.data?.expired) setLeft(0); }
    finally { setBusy(false); }
  };
  const reset = () => { setCh(null); setCode(EMPTY); setErr(null); setLeft(0); };
  return { ch, code, setCode, err, setErr, busy, left, setLeft, send, verify, reset };
}

/* request (or re-request) a code and report the result honestly */
function useSender(otp, toast, onFieldErr, setMsg) {
  const [sending, setSending] = useState(false);
  const go = async (body, resend) => {
    setSending(true); setMsg(null);
    try {
      const r = await otp.send(body);
      if (r.password || r.exists !== undefined) return r;
      if (r.emailConfigured) toast(`Check ${r.email} for your 6-digit code.`, resend ? "New OTP sent" : "OTP sent", "good");
      else toast("Email sending isn't set up on this website yet.", "Email delivery failed", "err");
    } catch (x) {
      if (x.data?.retryAfter) otp.setLeft(x.data.retryAfter);
      if (!onFieldErr(x)) { if (otp.ch) otp.setErr(x.message); else setMsg({ kind: "err", text: x.message }); }
      if (x.status === 0) toast(x.message, "Network error", "err");
    } finally { setSending(false); }
  };
  return [sending, go];
}

/* Login and "Create an Account" on one page (owner-approved design, Dec 2026):
   product scene on the left; on the right ONE card that swaps between the login and signup forms
   ("Create an Account" / "Login" switch it in place; the address follows without reloading the page).
   Whichever flow asks for a code, the right column switches to the shared "Verify Your Email" screen. */
function AuthPage({ focus, next }) {
  const { signedIn, toast, user } = useStore();
  const [email, setEmail] = useState(() => sessionStorage.getItem(PREFILL) || "");
  /* read once, then clear (in an effect, so a double-run initializer in dev still sees it) */
  useEffect(() => { sessionStorage.removeItem(PREFILL); }, []);
  const [mode, setMode] = useState(focus === "signup" ? "signup" : "login");
  const [eErr, setEErr] = useState(null), [lMsg, setLMsg] = useState(null);
  const [f, setF] = useState({ name: "", email: "", terms: false });
  const [err, setErr] = useState({}), [sMsg, setSMsg] = useState(null);
  const login = useOtp("login"), signup = useOtp("signup");
  const lRef = useRef(null), sRef = useRef(null);
  const [lSending, lSend] = useSender(login, toast, x => { if (x.data?.field === "email") { setEErr(x.message); return true; } return false; }, setLMsg);
  const [sSending, sSend] = useSender(signup, toast, x => {
    const k = { acceptTerms: "terms" }[x.data?.field] || x.data?.field;
    if (k && k in f) { setErr(y => ({ ...y, [k]: x.message })); return true; } return false;
  }, setSMsg);
  const doneRef = useRef(false);
  useEffect(() => { if (user && !doneRef.current) location.replace(nextHash(next)); }, [user, next]);
  const sideRef = useRef(null);
  /* keep the card's top in view and put the cursor in its first field */
  const toCard = id => setTimeout(() => {
    const r = sideRef.current?.getBoundingClientRect();
    if (r && r.top < 60) sideRef.current.scrollIntoView({ block: "start", behavior: "smooth" });
    document.getElementById(id)?.focus({ preventScroll: true });
  }, 40);
  /* swap the form inside the one card; replaceState changes the address without remounting the page */
  const swap = m => {
    setMode(m); setLMsg(null); setSMsg(null); setEErr(null); setErr({});
    const h = (m === "signup" ? "#/signup" : "#/login") + (next === "checkout" || next === "return" ? "/" + next : "");
    history.replaceState(history.state, "", h);
    document.title = (m === "signup" ? "Create account" : "Log in") + " — Hawk";
    toCard(m === "signup" ? "su-n" : "li-e");
  };

  /* administrator emails get a password step in the same card; the server decides, and checks the password */
  const [pw, setPw] = useState(null), [pass, setPass] = useState(""), [pErr, setPErr] = useState(null), [pBusy, setPBusy] = useState(false);
  const requestLogin = async e => {
    e?.preventDefault();
    if (!emailOk(email)) { setEErr("Please enter a valid email address."); firstBad(lRef); return; }
    if (pw) return adminLogin();
    const r = await lSend({ email: email.trim() }, !!login.ch);
    /* no account for this email: offer to create one, with the email already filled in */
    if (r?.exists === false) { setF(x => ({ ...x, email: email.trim() })); swap("signup"); toast("Please create an account first. No OTP was sent.", "No account exists", "err");
      setSMsg({ kind: "warn", text: `No account exists for ${email.trim()}, so no OTP was sent. Add your name below to create an account.` }); return; }
    if (r?.password) { setPw(email.trim()); setPass(""); setPErr(null); setTimeout(() => document.getElementById("li-p")?.focus(), 30); }
  };
  const adminLogin = async () => {
    if (pBusy) return;
    if (!pass) { setPErr("Please enter your password."); document.getElementById("li-p")?.focus(); return; }
    setPBusy(true); setPErr(null);
    try { await api("admin/auth/login", { method: "POST", body: { email: pw, password: pass } }); location.replace(ROOT + "admin/dashboard"); }
    catch (x) { setPErr(x.status === 0 ? "Network error: we couldn't reach the server. Check your connection and try again." : x.message); setPass(""); setPBusy(false); setTimeout(() => document.getElementById("li-p")?.focus(), 0); }
  };
  const verifyLogin = c => login.verify(c, async r => {
    doneRef.current = true;
    await signedIn(r.user);
    toast(next === "checkout" ? "Your cart is saved — let's finish your order." : "You're now logged in.", `Login successful${r.user.name ? " — welcome back, " + r.user.name.split(" ")[0] : ""}`);
    location.replace(nextHash(next));   /* so Back does not return to the login form */
  });
  const set = k => e => { const v = e.target.type === "checkbox" ? e.target.checked : e.target.value; setF(x => ({ ...x, [k]: v })); if (err[k]) setErr(x => ({ ...x, [k]: null })); };
  const requestSignup = e => {
    e?.preventDefault();
    const er = { name: f.name.trim().length < 2 ? "Please enter your full name." : null, email: !emailOk(f.email) ? "Please enter a valid email address." : null,
      terms: !f.terms ? "Please accept the Terms & Conditions and Privacy Policy." : null };
    if (Object.values(er).some(Boolean)) { setErr(er); firstBad(sRef); return; }
    sSend({ name: f.name.trim(), email: f.email.trim(), acceptTerms: true }, !!signup.ch).then(r => {
      /* this email already has an account: send the customer to log in instead */
      if (r?.exists === true) { setEmail(f.email.trim()); swap("login"); toast("Please log in instead. No OTP was sent yet.", "Account already exists", "err"); setLMsg({ kind: "warn", text: `You already have an account with ${f.email.trim()}. Log in with a one-time code.` }); }
    });
  };
  const verifySignup = c => signup.verify(c, async r => {
    /* the account now exists and the server has already logged the customer in */
    doneRef.current = true;
    await signedIn(r.user);
    toast(next === "checkout" ? "Your cart is saved — let's finish your order." : "Your account is ready.", `Account created — welcome, ${(r.user.name || "").split(" ")[0] || "there"}`);
    location.replace(nextHash(next));   /* so Back does not return to the login form */
  });
  const back = (o, id) => () => { o.reset(); setLMsg(null); setSMsg(null); toCard(id); };
  const goSignup = e => { e.preventDefault(); swap("signup"); };
  const goLogin = e => { e.preventDefault(); swap("login"); };
  const otp = login.ch ? login : signup.ch ? signup : null;
  /* bring the code screen into view on phones (the card sits under the product scene there) */
  useEffect(() => { if (otp) sideRef.current?.scrollIntoView({ block: "start" }); }, [otp]);

  return (
    <>
      <div className={`au-grid${otp ? " is-otp" : ""}`}>
        <div className="au-show">
          <div className="au-intro">
            <h2 className="au-hero">Premium Food Packaging</h2>
            <Divider />
            <p className="au-cats">Cake Bases <i>•</i> Pastry Bases <i>•</i> Drum Boards<br />Paper Containers</p>
          </div>
          <AuthScene />
        </div>
        <div className="au-side" ref={sideRef}>
          {otp === login && <OtpScreen otp={login} onVerify={verifyLogin} onResend={() => requestLogin()} onChangeEmail={back(login, "li-e")} resending={lSending} />}
          {otp === signup && <OtpScreen otp={signup} onVerify={verifySignup} onResend={() => requestSignup()} onChangeEmail={back(signup, "su-e")} resending={sSending} />}
          {!otp && mode === "login" &&
            <form className="au-card au-swap" key="login" ref={lRef} noValidate onSubmit={requestLogin} aria-labelledby="li-h">
              <Logo />
              <h1 className="au-h" id="li-h">Welcome Back</h1>
              <p className="au-lead">{pw ? "Administrator account: enter your password to continue." : next === "checkout" ? "Log in to finish your order — your cart is saved." : "Login to your HAWK account with Email OTP"}</p>
              <Msg m={lMsg} />
              <Field id="li-e" label="Email Address" type="email" autoComplete="email" inputMode="email" placeholder="Enter your email address" error={eErr} icon={MailIco}
                value={email} onChange={e => { setEmail(e.target.value); if (eErr) setEErr(null); if (pw) { setPw(null); setPass(""); setPErr(null); } }} enterKeyHint={pw ? "next" : "send"} />
              {pw && <Field id="li-p" label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" icon={LockIco} error={pErr}
                value={pass} onChange={e => { setPass(e.target.value); if (pErr) setPErr(null); }} enterKeyHint="go" />}
              <button className="btn btn-p au-btn" type="submit" disabled={lSending || pBusy} aria-busy={lSending || pBusy || undefined}>
                {pw ? (pBusy ? <><Spinner />Logging in…</> : <>Login <span className="ar"><ArrowR size={20} /></span></>)
                  : lSending ? <><Spinner />Sending OTP…</> : <>Send OTP <span className="ar"><ArrowR size={20} /></span></>}</button>
              <p className="au-or"><span>or</span></p>
              <p className="au-alt">New to HAWK? <a href={next === "checkout" || next === "return" ? `#/signup/${next}` : "#/signup"} onClick={goSignup}>Create an Account</a></p>
              <p className="au-alt"><a className="au-back" href="#/products"><ArrowL size={18} /> Continue Shopping</a></p>
            </form>}
          {!otp && mode === "signup" &&
            <form className="au-card au-su au-swap" key="signup" ref={sRef} noValidate onSubmit={requestSignup} aria-labelledby="su-h">
              <Logo />
              <h1 className="au-h" id="su-h">Create an Account</h1>
              <p className="au-lead">{next === "checkout" ? "New here? Create an account to finish your order — your cart is saved." : "Register with your email and verify with OTP to start ordering."}</p>
              <Msg m={sMsg} />
              <div className="au-pair">
                <Field id="su-n" label="Full Name" autoComplete="name" placeholder="Enter your full name" icon={UserLine} error={err.name} value={f.name} onChange={set("name")} />
                <Field id="su-e" label="Email Address" type="email" autoComplete="email" inputMode="email" placeholder="Enter your email address" icon={MailIco} error={err.email} value={f.email} onChange={set("email")} />
              </div>
              <div className={`fld chk au-chk${err.terms ? " bad" : ""}`}>
                <label className="chk-l"><input type="checkbox" checked={f.terms} onChange={set("terms")} aria-invalid={!!err.terms || undefined} aria-describedby={err.terms ? "su-t-e" : undefined} />
                  <span>I agree to the <a href="#/legal/terms" target="_blank" rel="noopener">Terms &amp; Conditions</a> and <a href="#/legal/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
                {err.terms && <p className="fld-e" id="su-t-e" role="alert">{err.terms}</p>}
              </div>
              <button className="btn btn-p au-btn" type="submit" disabled={sSending} aria-busy={sSending || undefined}>
                {sSending ? <><Spinner />Sending OTP…</> : <>Send Verification OTP <span className="ar"><ArrowR size={20} /></span></>}</button>
              <p className="au-alt">Already have an account? <a href={next === "checkout" || next === "return" ? `#/login/${next}` : "#/login"} onClick={goLogin}>Login</a></p>
            </form>}
        </div>
      </div>
    </>
  );
}

/* The owner hasn't supplied the legal texts yet; nothing is invented here. */
function Legal({ kind }) {
  const title = kind === "privacy" ? "Privacy Policy" : "Terms of Use";
  return (
    <div className="auth-card">
      <span className="kicker">Shree Balaji Agro Industries</span>
      <h1 className="pt">{title}</h1>
      <p className="auth-lead">The full {title} is being prepared and will be published here. For any question about how we use your details, please call us on <a href={TEL}>{PHONE}</a>.</p>
      <a className="btn btn-o" href="#/">Back to the website</a>
    </div>
  );
}
