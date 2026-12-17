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
export const User = ({ size = 22, w = 1.8 }) => (<svg width={size} height={size} viewBox="0 0 24 24" {...S} strokeWidth={w} {...LC}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>);

/* auth pages (thin line icons in the same style) */
const I = (d, w = 1.7) => ({ size = 20 }) => (<svg width={size} height={size} viewBox="0 0 24 24" {...S} strokeWidth={w} {...LC}>{d}</svg>);
export const MailIco = I(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>);
export const LockIco = I(<><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /><circle cx="12" cy="15.5" r="1.2" /></>);
export const ShieldLock = I(<><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z" /><rect x="9" y="11" width="6" height="4.6" rx="1" /><path d="M10.2 11V9.8a1.8 1.8 0 0 1 3.6 0V11" /></>, 1.5);
export const ShieldTick = I(<><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>, 1.5);
export const ClockIco = I(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>);
export const Layers = I(<><path d="m12 3 9 4.5-9 4.5-9-4.5z" /><path d="m3 12 9 4.5 9-4.5" /><path d="m3 16.5 9 4.5 9-4.5" /></>, 1.5);
export const Truck = I(<><path d="M2.5 6.5h11v9h-11z" /><path d="M13.5 9.5h4l3 3v3h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>, 1.5);
export const LeafLine = I(<><path d="M12 21c-4-3-6-7-5-12 4 1 7 4 7 9" /><path d="M12 21c4-3 6-7 5-12-4 1-7 4-7 9" /><path d="M12 21v-8" /></>, 1.5);
export const ArrowR = I(<path d="M5 12h14m-5-5 5 5-5 5" />, 1.9);
export const ArrowL = I(<path d="M19 12H5m5-5-5 5 5 5" />, 1.9);
export const UserLine = I(<><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.4-3.7 4.2-5.5 7.5-5.5s6.1 1.8 7.5 5.5" /></>);
export const EyeIco = I(<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>);
export const EyeOffIco = I(<><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>);
/* small two-leaf sprig used in heading dividers */
export const Sprig = ({ size = 22 }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.4 18.5C7 18.2 4 15 4 9.6c4.2.3 7.2 3.2 7.4 8.9z" /><path d="M12.6 18.5c4.4-.3 7.4-3.5 7.4-8.9-4.2.3-7.2 3.2-7.4 8.9z" /></svg>);
