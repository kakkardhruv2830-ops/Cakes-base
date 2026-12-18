/* Talks to the backend (../backend). The URL is relative ("api/…") so it works behind the Vite
   dev proxy and when the backend serves the built site; set VITE_SB_API to point elsewhere.
   With no backend reachable (e.g. the static build on GitHub Pages) every call rejects and the
   forms fall back to preparing an email, as before. */
const BASE = (import.meta.env.VITE_SB_API || "api").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

async function call(path, { method = "GET", body, token, form, timeout = 15000 } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(`${BASE}/${path}`, { method, headers, body: form || (body !== undefined ? JSON.stringify(body) : undefined), signal: ctl.signal });
  } catch {
    throw new ApiError("We could not reach our server.", 0);
  } finally { clearTimeout(t); }
  const type = res.headers.get("content-type") || "";
  /* a static host answers unknown paths with an HTML page: treat that as "no server" */
  if (!type.includes("json") && !type.includes("csv")) throw new ApiError("We could not reach our server.", 0);
  if (type.includes("csv")) return res.ok ? res.blob() : Promise.reject(new ApiError("Export failed.", res.status));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || "Something went wrong.", res.status, data);
  return data;
}

/* cart line (store shape) → API item */
export const toApiItem = c => ({ id: c.id, size: c.size, colour: c.colour, qty: c.packs, custom: !!c.custom,
  ...(c.custom && c.logoId ? { logoId: c.logoId } : {}), ...(c.custom && c.text ? { text: c.text } : {}) });

export const sendEnquiry = body => call("enquiries", { method: "POST", body });
export const uploadLogo = file => { const f = new FormData(); f.append("logo", file); return call("logos", { method: "POST", form: f, timeout: 60000 }); };

/* price list and orders */
export const getPricing = () => call("pricing", { timeout: 8000 });
export const createOrder = body => call("orders", { method: "POST", body, timeout: 30000 });
export const getOrder = (ref, t) => call(`orders/${encodeURIComponent(ref)}?t=${encodeURIComponent(t || "")}`);
/* customer account: email + one-time code login (session cookie), saved addresses, PIN lookup */
export const auth = {
  request: email => call("auth/request", { method: "POST", body: { email } }),
  verify: (email, code) => call("auth/verify", { method: "POST", body: { email, code } }),
  me: () => call("auth/me", { timeout: 8000 }),
  logout: () => call("auth/logout", { method: "POST" }),
};
export const account = {
  update: body => call("account", { method: "PATCH", body }),
  addresses: () => call("account/addresses"),
  addAddress: body => call("account/addresses", { method: "POST", body }),
  updateAddress: (id, body) => call(`account/addresses/${id}`, { method: "PATCH", body }),
  removeAddress: id => call(`account/addresses/${id}`, { method: "DELETE" }),
  setDefault: id => call(`account/addresses/${id}/default`, { method: "POST" }),
  orders: () => call("account/orders"),
};
export const lookupPin = pin => call(`pincode/${pin}`, { timeout: 8000 });
/* the GST tax invoice page (server-rendered, same as the email) */
export const invoiceUrl = (ref, t) => `${BASE}/orders/${encodeURIComponent(ref)}/invoice?t=${encodeURIComponent(t || "")}`;
export const getUpi = (ref, t) => call(`orders/${encodeURIComponent(ref)}/upi?t=${encodeURIComponent(t || "")}`);
export const claimPaid = (ref, token, utr) => call(`orders/${encodeURIComponent(ref)}/claim`, { method: "POST", body: { token, utr } });

export const admin = {
  pricing: token => call("admin/pricing", { token }),
  savePricing: (token, body) => call("admin/pricing", { method: "PUT", body, token }),
  orders: (token, q = {}) => call("admin/orders?" + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== "" && v != null)), { token }),
  order: (token, ref) => call(`admin/orders/${encodeURIComponent(ref)}`, { token }),
  updateOrder: (token, ref, body) => call(`admin/orders/${encodeURIComponent(ref)}`, { method: "PATCH", body, token }),
  invoiceSettings: token => call("admin/invoice-settings", { token }),
  saveInvoiceSettings: (token, body) => call("admin/invoice-settings", { method: "PUT", body, token }),
  sendInvoice: (token, ref) => call(`admin/orders/${encodeURIComponent(ref)}/send-invoice`, { method: "POST", token }),
  stats: token => call("admin/stats", { token }),
  list: (token, q = {}) => call("admin/enquiries?" + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== "" && v != null)), { token }),
  get: (token, ref) => call(`admin/enquiries/${encodeURIComponent(ref)}`, { token }),
  update: (token, ref, body) => call(`admin/enquiries/${encodeURIComponent(ref)}`, { method: "PATCH", body, token }),
  exportCsv: (token, q = {}) => call("admin/export.csv?" + new URLSearchParams(Object.entries(q).filter(([, v]) => v)), { token }),
  logo: async (token, id) => {
    const res = await fetch(`${BASE}/admin/logos/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new ApiError("Logo not found.", res.status);
    const name = /filename="?([^";]+)"?/.exec(res.headers.get("content-disposition") || "")?.[1] || id;
    return { blob: await res.blob(), name };
  },
};

/* save a Blob as a file */
export function download(blob, name) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
