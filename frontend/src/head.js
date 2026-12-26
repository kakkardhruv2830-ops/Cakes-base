/* The page's title and search texts while the visitor clicks around. The first page arrives with them from the server
   (backend/src/pages.js); the texts themselves come with the catalogue, so both always say the same. */
import { byId, PAGES } from "./data.js";
const tag = (sel, make) => document.head.querySelector(sel) || (make && document.head.appendChild(Object.assign(document.createElement(make[0]), make[1])));
let first = true;
export function setHead({ v, b }, own) {
  const p = v === "product" ? byId(b) : null, path = location.pathname, [title, desc] = p ? [p.seo.title, p.seo.desc] : PAGES[path] || [own, ""];
  const open = !!(p || PAGES[path]) && v !== "missing";
  document.title = title || own;
  if (!first) document.head.querySelectorAll("script[data-ld],meta[property^='og:']").forEach(x => x.remove());   /* they described the page the visitor arrived on */
  first = false;
  const d = tag('meta[name="description"]', desc && ["meta", { name: "description" }]); if (d) desc ? (d.content = desc) : d.remove();
  const c = tag('link[rel="canonical"]', open && ["link", { rel: "canonical" }]); if (c) open ? (c.href = (c.getAttribute("href")?.match(/^https?:\/\/[^/]+/)?.[0] || location.origin) + path) : c.remove();
  const r = tag('meta[name="robots"]', !open && ["meta", { name: "robots" }]);   /* data-keep: a test copy, hidden from search altogether */
  if (r && !r.hasAttribute("data-keep")) open ? r.remove() : (r.content = "noindex");
}
