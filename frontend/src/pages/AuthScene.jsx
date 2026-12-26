import { ROOT } from "../api.js";
import { Logo } from "../logo.jsx";
import "../auth.css";

/* Product picture for the sign-in pages (customer and admin): the owner's own group picture, 26 Dec 2026.
   Kept in its own module so the admin bundle can use it without loading the shop. */
export const AUTH_ASSETS = ROOT + "assets/auth/";
export const AuthScene = () => (
  <img className="au-scene" src={AUTH_ASSETS + "range-1566.webp"} srcSet={`${AUTH_ASSETS}range-800.webp 800w, ${AUTH_ASSETS}range-1566.webp 1566w`}
    sizes="(min-width:1000px) 55vw, (min-width:600px) 76vw, 88vw" width={1566} height={800} decoding="async" fetchPriority="high" draggable={false}
    alt="PAPYRON products: white, black, gold and silver cake bases and drum boards, kraft and white paper containers with clear lids, gold and white pastry bases" />
);
export const AuthLogo = () => <Logo className="au-logo" />;
