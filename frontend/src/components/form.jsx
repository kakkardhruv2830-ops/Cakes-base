import { useState } from "react";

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
export const Msg = ({ m }) => m ? <div className={`form-msg ${m.kind}`} role={m.kind === "err" ? "alert" : "status"}>{m.text}</div> : null;
