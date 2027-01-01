/* Google Analytics (Admin → Settings → Search & Google). Nothing is loaded from Google and nothing is sent before the visitor
   allows it. What is sent: public page addresses, products looked at, added to the cart, checkout started and paid orders with
   their goods and amount. Never names, addresses, emails, phone numbers, pincodes, order numbers or the text of a print. */
const KEY = "sb-ga", DAY = 864e5;
const PERSONAL = /^\/(account|login|signup)(\/|$)/, CHECKOUT = /^\/checkout\/(address|payment|confirmation)/;
export const cleanPath = p => p.match(PERSONAL) ? "/" + p.split("/")[1] : p.match(CHECKOUT)?.[0] || (/^\/[\w/-]*$/.test(p) ? p : "/other");
export const cleanQuery = q => { const s = new URLSearchParams(q), o = new URLSearchParams(); for (const k of ["utm_source", "utm_medium", "utm_campaign"]) if (/^[\w.-]{1,60}$/.test(s.get(k) || "")) o.set(k, s.get(k)); return o.size ? "?" + o : ""; };
const variant = (size, colour) => [size !== "One size" && size, colour].filter(Boolean).join(" ") || undefined;
const tidy = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
export const itemOf = (p, { size, colour, qty } = {}) => tidy({ item_id: p.id, item_name: p.name, item_category: p.cat, item_variant: variant(size, colour), quantity: qty });
/* only a paid order, and only soon after it was placed (the page can be opened again later) */
export const purchaseOf = (o, id, now = Date.now()) => (o.paymentStatus !== "PAID" || now - new Date(o.placedAt) > DAY ? null
  : { transaction_id: id, currency: "INR", value: o.total, shipping: o.shipping, items: o.items.map(i => tidy({ item_id: i.slug, item_name: i.name, item_variant: variant(i.size, i.colour), price: i.unit, quantity: i.qty })) });

let id = "", on = false, page = null, wait = [], last = "", bar = null, timer = 0;
const read = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: asked again next time */ } };
function gtag() { window.dataLayer.push(arguments); }   /* Google's script reads "arguments", not a list */
function start() {
  if (on) return; on = true; window.dataLayer ||= [];
  gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  /* set first: Google starts by itself and ignores these in "config"; without them it counts every page a second time, with its full address */
  gtag("set", { ...page, send_page_view: false });
  gtag("js", new Date()); gtag("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  document.head.append(Object.assign(document.createElement("script"), { async: true, src: "https://www.googletagmanager.com/gtag/js?id=" + id }));
  wait.splice(0).forEach(f => f());
}
const send = f => { if (on) f(); else if (id && read(KEY) !== "no") wait.push(f); };
export const count = (name, data) => send(() => gtag("event", name, data));

/* every page: the address as above; personal pages without their title */
export function trackPage(site) {
  id = site || ""; if (!id) return;
  const path = cleanPath(location.pathname), at = location.origin + path + (last ? "" : cleanQuery(location.search)), from = last || (/^https?:/.test(document.referrer) ? new URL(document.referrer).origin + "/" : ""), title = PERSONAL.test(path) || CHECKOUT.test(path) || path === "/other" ? path : document.title;
  const p = page = { page_location: at, page_title: title, page_referrer: from, ...(/cashfree\.com/.test(from) ? { ignore_referrer: true } : {}) };
  if (!on) wait = [];   /* before an answer only the page on the screen is remembered */
  send(() => { gtag("set", p); gtag("event", "page_view", p); });
  last = at;
  const a = read(KEY); if (a === "yes") start(); else if (!a && !PERSONAL.test(path) && !/^\/(checkout|cart|design)/.test(path)) ask(); else hide();
}
/* the sale gets a random number; the browser alone remembers which orders it has counted */
export async function trackPurchase(o) {
  if (!id || !globalThis.crypto?.subtle) return;
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("papyron " + o.number)))].slice(0, 10).map(x => x.toString(16).padStart(2, "0")).join(""), p = purchaseOf(o, crypto.randomUUID()), sent = read("sb-ga-sent").split(" ");
  if (p && on && !sent.includes(h)) { write("sb-ga-sent", [h, ...sent].slice(0, 20).join(" ").trim()); count("purchase", p); }
}

/* the question, once: after the delivery pincode is known, never over another window */
const hide = () => { clearInterval(timer); timer = 0; bar?.remove(); bar = null; };
function answer(v) { write(KEY, v); hide(); if (v === "yes") start(); else { wait = []; if (on) { gtag("consent", "update", { analytics_storage: "denied" }); on = false; window["ga-disable-" + id] = true; } } }
function show() {
  hide(); bar = Object.assign(document.createElement("div"), { className: "ga-ask" }); bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Visitor count");
  bar.innerHTML = '<p>May we count your visit with Google Analytics? It helps us improve the shop. <a href="/legal/privacy">Privacy</a></p><div><button type="button" class="btn btn-o btn-sm" data-v="no">No thanks</button><button type="button" class="btn btn-o btn-sm" data-v="yes">Allow</button></div>';
  bar.addEventListener("click", e => { const v = e.target.closest("[data-v]")?.dataset.v; if (v) answer(v); }); document.body.append(bar);
}
function ask() { if (bar || timer) return; timer = setInterval(() => { if (!document.querySelector(".am-scrim,.dlg-scrim,dialog[open]") && read("sb-ga") === "") show(); }, 1200); }
if (typeof document !== "undefined") document.addEventListener("click", e => { if (e.target.closest?.("[data-ga-ask]") && id) { if (window["ga-disable-" + id]) delete window["ga-disable-" + id]; show(); } });
