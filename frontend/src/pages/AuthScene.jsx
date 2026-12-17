import { ROOT } from "../api.js";
import "../auth.css";

/* Product composition for the sign-in pages (customer and admin).
   Only genuine HAWK product photos (background removed), scaled, never altered.
   Kept in its own module so the admin bundle can use it without loading the shop. */
export const AUTH_ASSETS = ROOT + "assets/auth/";
const SCENE = [
  ["drum-gold", "s-drum", 720, 720],
  ["square-gold", "s-sqg", 720, 628],
  ["round-black", "s-rbk", 500, 500],
  ["round-gold-flat", "s-rgf", 534, 385],
  ["kraft-lid", "s-kraft", 610, 386],
  ["white-lid", "s-white", 720, 638],
  ["pastry-handle-gold", "s-pastry", 720, 469],
  ["square-black-flat", "s-sqb", 720, 531],
];
export function AuthScene() {
  return (
    <div className="au-scene" role="img" aria-label="HAWK products: gold drum board, gold and black cake bases, gold pastry base with handle, kraft and white paper containers with clear lids">
      <i className="au-stone st-a" /><i className="au-stone st-b" /><i className="au-stone st-c" />
      {SCENE.map(([f, cls, w, h], i) => (
        <img key={f} className={`au-p ${cls}`} src={AUTH_ASSETS + f + ".webp"} alt="" width={w} height={h} decoding="async" fetchPriority={i < 3 ? "high" : undefined} />
      ))}
    </div>
  );
}
export const AuthLogo = () => <img className="au-logo" src={AUTH_ASSETS + "logo.webp"} alt="HAWK — Bakery & Food Packaging" width="420" height="375" />;
