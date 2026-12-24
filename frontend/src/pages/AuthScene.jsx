import { ROOT } from "../api.js";
import "../auth.css";

/* Product composition for the sign-in pages (customer and admin).
   Only genuine PAPYRON product photos (background removed), scaled, never altered.
   Kept in its own module so the admin bundle can use it without loading the shop. */
export const AUTH_ASSETS = ROOT + "assets/auth/";
/* layout follows the owner-approved mockup: three bases standing at the back, the white and kraft
   containers on stone blocks, pastry bases with handles and a gold base lying in front */
const SCENE = [
  ["drum-gold", "s-drum", 720, 720],
  ["round-black", "s-rbk", 500, 500],
  ["square-gold", "s-sqg", 720, 628],
  ["kraft-lid", "s-kraft", 610, 386],
  ["white-lid", "s-white", 720, 638],
  ["round-gold-flat", "s-rgf", 534, 385],
  ["pastry-handle-gold", "s-pastry", 720, 469],
  ["pastry-handle-white", "s-pwhite", 642, 585],
];
/* a hand-drawn leaf sprig (decoration only, drawn here, not a product) */
const Sprig = ({ className }) => (
  <svg className={className} viewBox="0 0 120 90" aria-hidden="true">
    <path d="M6 84C30 66 58 50 112 18" fill="none" stroke="#5c7f3a" strokeWidth="2.2" strokeLinecap="round" />
    {[[34, 66, -28], [52, 54, 32], [66, 47, -34], [82, 38, 26], [96, 30, -30], [110, 20, 20]].map(([x, y, r], i) => (
      <path key={i} d="M0 0C6-10 20-12 28-6C20 2 8 4 0 0Z" fill={i % 2 ? "#6f9a43" : "#86b04f"} transform={`translate(${x} ${y}) rotate(${r - 30})`} />
    ))}
  </svg>
);
export function AuthScene() {
  return (
    <div className="au-scene" role="img" aria-label="PAPYRON products: gold and black round cake bases, gold square cake base, white and kraft paper containers with clear lids, gold and white pastry bases with handles">
      <i className="au-stone st-a" /><i className="au-stone st-b" /><i className="au-stone st-c" />
      {SCENE.map(([f, cls, w, h], i) => (
        <img key={f} className={`au-p ${cls}`} src={AUTH_ASSETS + f + ".webp"} alt="" width={w} height={h} decoding="async" fetchPriority={i < 3 ? "high" : undefined} />
      ))}
      <Sprig className="au-sprig" />
    </div>
  );
}
export const AuthLogo = () => <img className="au-logo" src={AUTH_ASSETS + "logo.webp?v=2"} alt="PAPYRON — Bakery & Food Packaging Solutions" width="1100" height="245" />;
