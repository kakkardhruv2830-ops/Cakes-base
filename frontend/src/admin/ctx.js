import { createContext, useContext } from "react";
import { ROOT } from "../api.js";
/* shared admin context and navigation (kept apart from AdminApp.jsx so pages don't import the shell) */
export const A = createContext(null);
export const useAdmin = () => useContext(A);
export const BASE = ROOT + "admin";
export const PORTAL = ROOT + "#/login/ADMIN";
export const go = (path, replace) => { history[replace ? "replaceState" : "pushState"](null, "", BASE + path); dispatchEvent(new Event("adminnav")); };
export const here = () => { const p = location.pathname; return (p.slice(p.indexOf("/admin") + 6) || "/") + location.search; };
export const qs = () => Object.fromEntries(new URLSearchParams(location.search));
/* change the query string without a new history entry or remount */
export const setQs = o => { const u = new URLSearchParams(location.search); for (const [k, v] of Object.entries(o)) (v === "" || v == null || v === false) ? u.delete(k) : u.set(k, v); const s = u.toString(); history.replaceState(null, "", location.pathname + (s ? "?" + s : "")); };
export const fileUrl = p => ROOT + "api/admin/" + p;
export const imgUrl = u => !u ? "" : /^(\/|https?:|blob:|data:)/.test(u) ? u : ROOT + "assets/" + u + ".webp";
export const rs = n => n == null ? "—" : (n < 0 ? "−" : "") + "₹" + Math.abs(Number(n)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rs0 = n => n == null ? "—" : "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
export const num = n => Number(n || 0).toLocaleString("en-IN");
const TZ = { timeZone: "Asia/Kolkata" };
export const dt = d => d ? new Date(d).toLocaleString("en-IN", { ...TZ, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
export const dd = d => d ? new Date(d).toLocaleDateString("en-IN", { ...TZ, day: "numeric", month: "short", year: "numeric" }) : "—";
export const tm = d => d ? new Date(d).toLocaleTimeString("en-IN", { ...TZ, hour: "numeric", minute: "2-digit" }) : "";
export const ago = d => { if (!d) return "Never"; const s = (Date.now() - new Date(d)) / 1e3; return s < 60 ? "Just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : s < 7 * 86400 ? `${Math.floor(s / 86400)} d ago` : dd(d); };
export const initials = s => (s || "?").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";
export const COLOUR_NAME = { gold: "Gold", white: "White", black: "Black", silver: "Silver", rosegold: "Rose gold", kraft: "Kraft", natural: "Natural", mixed: "Mixed" };
/* "Round Cake Base" + white -> "Round Cake Base – White"; no repeat when the name already says the colour, none for mixed packs */
export const withColour = (name, k) => !k || k === "mixed" || name.toLowerCase().includes(cname(k).toLowerCase()) ? name : `${name} – ${cname(k)}`;
export const cname = k => COLOUR_NAME[k] || (k ? k[0].toUpperCase() + k.slice(1) : "");
