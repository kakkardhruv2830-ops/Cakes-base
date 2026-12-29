/* Small fetch wrapper for the backend API (storefront/backend). Cookies carry the session
   (HTTP-only, never readable here). Errors come back as ApiError with the server's message. */
export class ApiError extends Error {
  constructor(status, message, data) { super(message); this.status = status; this.data = data || {}; }
}
/* the site is served from the root of its (sub)domain */
export const ROOT = import.meta.env.BASE_URL;

export async function api(path, { method = "GET", body, form } = {}) {
  let r;
  try {
    r = await fetch(ROOT + "api/" + path.replace(/^\//, ""), {
      method, credentials: "same-origin",
      headers: form ? undefined : body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, "We couldn't reach the server. Check your connection and try again.");
  }
  const type = r.headers.get("content-type") || "";
  const data = type.includes("json") ? await r.json().catch(() => ({})) : {};
  /* a signed-in session ended on the server (expired or signed out elsewhere): let the shop react */
  if (r.status === 401 && !/^\/?auth\//.test(path)) dispatchEvent(new CustomEvent("sb-auth-lost"));
  if (!r.ok) throw new ApiError(r.status, data.error || (r.status === 429 ? "Too many attempts. Please wait a little." : "Something went wrong. Please try again."), data);
  return data;
}
export const apiUrl = path => ROOT + "api/" + path.replace(/^\//, "");

/* unique key for one checkout attempt, so a double click or retry can't place two orders */
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)) + "-" + Date.now().toString(36);

/* admin "Forgot password": emails a temporary password; used by both login pages. Returns the message to show */
export const forgotPassword = async email => {
  const r = await api("admin/auth/forgot", { method: "POST", body: { email } });
  return `If ${email} is an admin account, a temporary password has been sent to it. Check your inbox and spam folder, then log in with it within ${r.minutes} minutes.`;
};
