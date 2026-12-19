import { useState } from "react";
import { useAdmin, dd, fileUrl } from "../ctx.js";
import { Btn, Ico, Modal } from "../ui.jsx";

/* Invoice PDF in a popup, with download. orders: [{ id, number, placedAt, stage, freightPending, invoice }].
   An order without an issued invoice shows the watermarked preview. */
export function InvoiceModal({ orders, start, close, done }) {
  const { can, call, notify, confirm } = useAdmin();
  const [id, setId] = useState(start || (orders.find(o => o.invoice) || orders[0]).id);
  const [issued, setIssued] = useState({}), [busy, setBusy] = useState(false), [loaded, setLoaded] = useState("");
  const o = orders.find(x => x.id === id) || orders[0], inv = issued[o.id] || o.invoice;
  const url = inv ? fileUrl(`invoices/${inv.id}/pdf`) : fileUrl(`orders/${o.id}/invoice/preview`);
  const inline = navigator.pdfViewerEnabled !== false;   /* most phones can't show a PDF inside a page */
  const generate = async () => {
    if (!(await confirm({ title: `Issue invoice for ${o.number}?`, body: <p>An invoice gets a permanent number and can’t be edited afterwards.</p>, ok: "Generate invoice" }))) return;
    setBusy(true);
    try { const r = await call(`orders/${o.id}/invoice`, { method: "POST" }); setIssued(x => ({ ...x, [o.id]: r.invoice })); notify(`Invoice ${r.invoice.number} issued.`); done?.(); }
    catch (x) { notify(x.message, "err"); } finally { setBusy(false); }
  };
  return <Modal wide title={inv ? `Invoice ${inv.number}` : `Invoice preview · ${o.number}`} sub={inv ? `For order ${o.number}` : "No invoice has been issued for this order yet."} onClose={close}
    foot={<>
      <a className="ad-btn ghost" href={url} target="_blank" rel="noopener"><Ico n="ext" s={18} />Open in new tab</a>
      {!inv && can("invoices:write") && <Btn kind="ghost" icon="file" busy={busy} disabled={o.stage === "CANCELLED" || o.freightPending} onClick={generate}>Generate invoice</Btn>}
      <a className="ad-btn" href={inv ? url + "?download=1" : url} download={inv ? "" : `${o.number}-preview.pdf`}><Ico n="down" s={18} />Download{inv ? "" : " preview"}</a>
    </>}>
    {orders.length > 1 && <label className="ad-invpick"><span>Order</span><select value={o.id} onChange={e => setId(+e.target.value)}>
      {orders.map(x => <option key={x.id} value={x.id}>{x.number} · {dd(x.placedAt)} · {(issued[x.id] || x.invoice)?.number || "not issued"}</option>)}</select></label>}
    {inline ? <div className="ad-pdf">{loaded !== url && <span className="ad-spin" aria-label="Loading invoice" />}<iframe key={url} src={url + "#toolbar=0&navpanes=0&view=FitH"} title={inv ? `Invoice ${inv.number}` : `Invoice preview for ${o.number}`} onLoad={() => setLoaded(url)} /></div>
      : <p className="ad-note"><Ico n="file" s={18} /><span>This phone can’t show a PDF inside the page. Use Open in new tab or Download.</span></p>}
  </Modal>;
}
