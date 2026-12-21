/* Admin: the custom print on an order line (owner, 21 Dec 2026). Preview, original file (PDF / CDR kept
   as uploaded), background-removed logo, the one-colour print file, text and font, ink, size and
   position, and the artwork approval for files that need a manual check. */
import { useState } from "react";
import { useAdmin, fileUrl } from "../ctx.js";
import { Btn, ErrorBox, Skel, useLoad } from "../ui.jsx";
import { apiUrl } from "../../api.js";

const INK = { BLACK: "Black", GOLD: "Metallic gold" };
const APPROVAL = { AUTO: ["Automatic", "grey"], PENDING: ["Needs review", "amber"], APPROVED: ["Approved", "green"], REJECTED: ["Rejected", "red"] };

export function ArtworkPanel({ id, qty, product }) {
  const { can, call, notify } = useAdmin();
  const [d, reload, err] = useLoad(`customizations/${id}`);
  const [busy, setBusy] = useState(false);
  if (err) return <ErrorBox e={err} retry={reload} />;
  if (!d) return <Skel rows={3} />;
  const c = d.customization, a = c.artwork, file = k => fileUrl(`customizations/${id}/file/${k}`);
  const setApproval = async approval => {
    setBusy(true);
    try { await call(`artwork/${a.id}/approval`, { method: "POST", body: { approval } }); notify(`Artwork marked ${APPROVAL[approval][0].toLowerCase()}.`); reload(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  const [al, ac] = APPROVAL[a?.approval] || APPROVAL.AUTO;
  return (
    <div className="ad-art">
      <a className="ad-art-pv" href={apiUrl(`customizations/${id}/preview.png`)} target="_blank" rel="noopener"><img src={apiUrl(`customizations/${id}/preview.png`)} alt="Customized product preview" /></a>
      <div className="ad-art-b">
        <dl>
          <div><dt>Product</dt><dd>{product} · {c.size} · {c.colour}</dd></div>
          <div><dt>Method</dt><dd>{c.methodName}</dd></div>
          {c.method === "TEXT" ? <>
            <div><dt>Text</dt><dd>{c.text1}{c.text2 ? <><br />{c.text2}</> : null}</dd></div>
            <div><dt>Font</dt><dd>{c.font}{c.bold ? ", bold" : ""}{c.textCase !== "ORIGINAL" ? `, ${c.textCase.toLowerCase()}case` : ""}</dd></div>
          </> : <div><dt>Logo file</dt><dd>{a?.name || "—"}{a?.ext ? ` (${a.ext.toUpperCase()}${a.pages > 1 ? `, page ${a.page} of ${a.pages}` : ""})` : ""}</dd></div>}
          <div><dt>Printing colour</dt><dd>{INK[c.ink]}</dd></div>
          <div><dt>Print size</dt><dd>{c.printWmm} × {c.printHmm} mm</dd></div>
          <div><dt>Position</dt><dd>{c.position}</dd></div>
          <div><dt>Quantity</dt><dd>{qty} pcs</dd></div>
          <div><dt>Artwork</dt><dd><span className={`ad-pill ${ac}`}>{al}</span>{a?.status === "MANUAL" ? " · no automatic conversion" : ""}</dd></div>
        </dl>
        {a?.note && <p className="ad-muted" style={{ fontSize: 13 }}>{a.note}</p>}
        <div className="ad-art-dl">
          <a className="ad-btn ghost" href={file("original")}>Original file</a>
          {a?.status === "READY" && <a className="ad-btn ghost" href={file("clean")}>Background removed</a>}
          {a?.status === "READY" && <a className="ad-btn ghost" href={file("print")}>Print file ({INK[c.ink].toLowerCase()})</a>}
          <a className="ad-btn ghost" href={file("preview")}>Preview</a>
        </div>
        {can("orders:write") && a && <div className="ad-art-dl">
          {a.approval !== "APPROVED" && <Btn kind="primary" busy={busy} onClick={() => setApproval("APPROVED")}>Approve artwork</Btn>}
          {a.approval !== "REJECTED" && <Btn kind="ghost" busy={busy} onClick={() => setApproval("REJECTED")}>Reject</Btn>}
          {a.approval !== "PENDING" && <Btn kind="ghost" busy={busy} onClick={() => setApproval("PENDING")}>Mark for review</Btn>}
        </div>}
      </div>
    </div>
  );
}
