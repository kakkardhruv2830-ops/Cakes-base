/* inline SVG icons, same paths as the original page */
const S = { fill: "none", stroke: "currentColor", "aria-hidden": "true" };
const LC = { strokeLinecap: "round", strokeLinejoin: "round" };

export const Heart = ({ on, size = 18, w = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...S} fill={on ? "currentColor" : "none"} strokeWidth={w}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
);
export const Plus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...S} strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
);
export const CartIco = ({ size = 20, w = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...S} strokeWidth={w} strokeLinecap="round">
    <path d="M3 4h2l2.4 11h11L21 7H6.2" /><circle cx="9" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" />
  </svg>
);
export const Search = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...S} strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const Close = ({ size = 22, w = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...S} strokeWidth={w} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const MenuIco = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" {...S} strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M4 16h16" /></svg>
);

/* product page */
export const Chev = () => (<svg width="12" height="12" viewBox="0 0 24 24" {...S} strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>);
export const Tick = () => (<svg width="14" height="14" viewBox="0 0 24 24" {...S} strokeWidth="2.4" {...LC}><path d="M20 6 9 17l-5-5" /></svg>);
export const Arrows = () => (<svg width="14" height="14" viewBox="0 0 24 24" {...S} strokeWidth="2" strokeLinecap="round"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" /></svg>);
export const Bag = () => (<svg width="18" height="18" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.7L21 8H6.2" /></svg>);
export const Pen = () => (<svg width="18" height="18" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>);
export const Leaf = () => (<svg width="20" height="20" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M20 4C10 4 4 10 4 20c10 0 16-6 16-16z" /><path d="M4 20 14 10" /></svg>);
export const Star = () => (<svg width="20" height="20" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M12 2l3 6 6 .9-4.5 4.3 1 6.3L12 16.6 6.5 19.5l1-6.3L3 8.9 9 8z" /></svg>);
export const Box = () => (<svg width="20" height="20" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></svg>);
export const Phone = () => (<svg width="18" height="18" viewBox="0 0 24 24" {...S} strokeWidth="2" {...LC}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>);
