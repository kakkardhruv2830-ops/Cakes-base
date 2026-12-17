import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles.css";
import { loadCatalog, REDUCE } from "./data.js";

const root = createRoot(document.getElementById("root"));

/* "#/login/ADMIN" (exact, case-sensitive) is the administrator login; /admin/... is the admin panel.
   Both use the admin bundle, which the shop never loads. There is no link to either on the public site. */
const ADMIN_HASH = "#/login/ADMIN";
if (location.hash === ADMIN_HASH && !/(^|\/)admin(\/|$)/.test(location.pathname)) {
  const Portal = lazy(() => import("./admin/AdminApp.jsx").then(m => ({ default: m.AdminPortal })));
  root.render(<Suspense fallback={null}><Portal /></Suspense>);
  addEventListener("hashchange", () => location.reload());   /* leaving the portal loads the shop */
} else if (/(^|\/)admin(\/|$)/.test(location.pathname)) {
  const Admin = lazy(() => import("./admin/AdminApp.jsx"));
  root.render(<Suspense fallback={null}><Admin /></Suspense>);
} else {
  /* typing the admin address while the shop is open */
  addEventListener("hashchange", () => { if (location.hash === ADMIN_HASH) location.reload(); });
  if (REDUCE()) document.documentElement.classList.add("rm");
  boot();
}

/* the live catalogue loads from the API before the shop renders */
async function boot() {
  try {
    await loadCatalog();
  } catch {
    document.getElementById("root").innerHTML =
      '<div class="boot-err"><b>HAWK</b><p>We couldn’t load the product catalogue. Please check your connection.</p><button class="btn btn-p" type="button" onclick="location.reload()">Try again</button></div>';
    return;
  }
  const [{ default: App }, { StoreProvider }] = await Promise.all([import("./App.jsx"), import("./store.jsx")]);
  /* No <StrictMode>: the scroll-video track and the designer attach DOM listeners once,
     and StrictMode's double-mount in development would run them twice. */
  root.render(<StoreProvider><App /></StoreProvider>);
}
