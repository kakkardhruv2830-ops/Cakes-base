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

/* customer shop: navigation, addresses, checkout, account (same thin-line style) */
export const PinIco = I(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></>);
export const QrIco = I(<><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2M16 16h2v2" /></>, 1.6);
export const PackageIco = I(<><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /><path d="m8 5.3 8 4.4" /></>, 1.5);
export const PackageTick = I(<><path d="M20 11V7.5L12 3 4 7.5v9L12 21l1.5-.8" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /><path d="m15.5 18 2 2 4-4" /></>, 1.6);
export const TrashIco = I(<><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /><path d="M10 11v5.5M14 11v5.5" /></>);
export const EditIco = I(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>);
export const OrdersIco = I(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>);
export const LogoutIco = I(<><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 16l-4-4 4-4M6 12h10" /></>);
export const CopyIco = I(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>);
export const DownloadIco = I(<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4.5 19.5h15" /></>, 1.8);
export const CalIco = I(<><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M8 13h2M12 13h2M16 13h0M8 16.5h2M12 16.5h2" /></>, 1.5);
export const ChevDown = I(<path d="m6 9 6 6 6-6" />, 1.9);
export const ChevLeft = I(<path d="m15 6-6 6 6 6" />, 1.9);
export const HomeIco = I(<><path d="M4 11 12 4l8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>);
export const OfficeIco = I(<><rect x="5" y="3.5" width="14" height="17" rx="1.5" /><path d="M9 7.5h2M13 7.5h2M9 11h2M13 11h2M9 14.5h2M13 14.5h2M10.5 20.5v-3h3v3" /></>, 1.5);
export const WarehouseIco = I(<><path d="M3 9 12 4l9 5v11H3z" /><path d="M7 20v-7h10v7M7 16h10" /></>, 1.5);
export const ShieldIco = I(<><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z" /></>, 1.5);
export const SupportIco = I(<><path d="M4.5 13v-1a7.5 7.5 0 0 1 15 0v1" /><rect x="3.5" y="13" width="4" height="6" rx="1.5" /><rect x="16.5" y="13" width="4" height="6" rx="1.5" /><path d="M18.5 19a3 3 0 0 1-3 2.5H13" /></>, 1.5);
export const SearchLine = I(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>);
export const CheckCircle = I(<><circle cx="12" cy="12" r="9" /><path d="m8 12.3 2.7 2.7L16 9.7" /></>, 1.7);
export const XCircle = I(<><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>, 1.7);
export const InfoIco = I(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" /></>);
export const AwardIco = I(<><circle cx="12" cy="9" r="6" /><path d="m9.6 9.2 1.7 1.7 3.1-3.4" /><path d="m8.5 14.2-1.5 7 5-2.6 5 2.6-1.5-7" /></>, 1.5);
export const ChevRight = I(<path d="m9 6 6 6-6 6" />, 1.9);
export const TickBig = I(<path d="m5.5 12.5 4.3 4.3 8.7-9" />, 2.2);
export const InstagramIco = I(<><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M16.9 7.1v.01" strokeWidth="2.4" /></>, 1.7);
export const BagIco = I(<><path d="M5 8.5h14l1 11.5H4z" /><path d="M8.5 11V7a3.5 3.5 0 0 1 7 0v4" /></>, 1.6);
