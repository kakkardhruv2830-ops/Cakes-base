import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { StoreProvider } from "./store.jsx";
import "./styles.css";
import { REDUCE } from "./data.js";

if (REDUCE()) document.documentElement.classList.add("rm");

/* No <StrictMode>: the scroll-video track and the designer attach DOM listeners once,
   and StrictMode's double-mount in development would run them twice. */
createRoot(document.getElementById("root")).render(
  <StoreProvider><App /></StoreProvider>
);
