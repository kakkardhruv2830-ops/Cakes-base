import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import { flushSync } from "react-dom";
import "./fonts.css";
import "./styles.css";
import { loadCatalog, REDUCE } from "./data.js";
import { loadBrand } from "./logo.jsx";
import { fixOldAddress, watchLinks } from "./nav.js";

/* a tab left open across an update asks for files that are gone: open the new version (once, never in a loop) */
addEventListener("vite:preloadError", e => {
  try { if (Date.now() - +sessionStorage.getItem("sb-reload") < 20000) return; sessionStorage.setItem("sb-reload", Date.now()); } catch { return; }
  e.preventDefault(); location.reload();
});
addEventListener("error", e => { const i = e.target; if (i?.tagName === "IMG" && i.srcset) { i.removeAttribute("srcset"); i.removeAttribute("sizes"); } }, true);
const root = createRoot(document.getElementById("root"));

/* "#/login/ADMIN" (exact, case-sensitive) is the administrator login; /admin/... is the admin panel.
   Both use the admin bundle, which the shop never loads. There is no link to either on the public site. */
const ADMIN_HASH = "#/login/ADMIN";
if (location.hash === ADMIN_HASH && !/(^|\/)admin(\/|$)/.test(location.pathname)) {
  const Portal = lazy(() => Promise.all([import("./admin/AdminApp.jsx"), loadBrand()]).then(([m]) => ({ default: m.AdminPortal })));
  root.render(<Suspense fallback={null}><Portal /></Suspense>);
  addEventListener("hashchange", () => location.reload());   /* leaving the portal loads the shop */
} else if (/(^|\/)admin(\/|$)/.test(location.pathname)) {
  const Admin = lazy(() => Promise.all([import("./admin/AdminApp.jsx"), loadBrand()]).then(([m]) => m));
  root.render(<Suspense fallback={null}><Admin /></Suspense>);
} else {
  /* typing the admin address while the shop is open */
  addEventListener("hashchange", () => { if (location.hash === ADMIN_HASH) location.reload(); });
  if (REDUCE()) document.documentElement.classList.add("rm");
  fixOldAddress(); watchLinks();
  boot();
}

/* the live catalogue loads from the API before the shop renders. A short break (the server restarting, a weak
   phone signal) must not leave the customer on an error page: try again quickly, then keep trying in the
   background behind a message, and open the shop as soon as the server answers. */
async function boot() {
  const box = document.getElementById("root"), wait = ms => new Promise(r => setTimeout(r, ms));
  const say = html => { box.innerHTML = `<div class="boot-err" role="status"><b>PAPYRON</b>${html}</div>`; };
  for (let n = 0; ; n++) {
    try { await loadCatalog(); break; } catch { /* try again below */ }
    if (n === 1) say("<p>Loading the shop…</p>");
    if (n === 6) say('<p>We can’t reach the shop right now. This page will open by itself as soon as we can.</p><button class="btn btn-p" type="button" onclick="location.reload()">Try again now</button>');
    await wait(n < 6 ? 400 + n * 400 : 5000);
  }
  const [{ default: App, firstPage }, { StoreProvider }] = await Promise.all([import("./App.jsx"), import("./store.jsx")]);
  await firstPage(location.pathname);
  /* the server's first screen is painted before the shop's own work begins (two frames; a hidden tab does not wait) */
  if (box.querySelector("main")) await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(120)]);
  /* the server already shows the hero (pages.js): the same picture and words take over where its entrance has got to, instead of starting again */
  const seen = performance.getEntriesByName("first-contentful-paint")[0] || { startTime: performance.now() };
  if (box.querySelector(".hz")) { const s = document.documentElement.style; document.documentElement.classList.add("hz-on"); s.setProperty("--hz-t", (seen.startTime - performance.now()) / 1000 + "s"); setTimeout(() => s.removeProperty("--hz-t"), 2500); }
  box.innerHTML = "";
  /* No <StrictMode>: the scroll-video track and the designer attach DOM listeners once,
     and StrictMode's double-mount in development would run them twice. */
  flushSync(() => root.render(<StoreProvider><App /></StoreProvider>));   /* in one step: never an empty screen in between */
}
