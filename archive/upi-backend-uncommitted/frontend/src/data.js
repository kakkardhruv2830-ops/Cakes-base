/* =====================================================================
   DATA — names, descriptions, sizes, colours and "from" prices carried
   over unchanged from the existing storefront / 2026–27 catalogue.
   ===================================================================== */
import { COLOURS, P, MOQ, byId, tiersOf, fixQty, PHONE, TEL, EMAIL } from "./catalogue.js";
export { COLOURS, P, MOQ, byId, tiersOf, fixQty, PHONE, TEL, EMAIL };
export { DEFAULT_PRICING, unitPaise, priceLines, rupees, fromPaise, SELLER } from "./catalogue.js";
export const A="assets/";
export const CATS=["All","Cake Bases","Pastry Bases","Drum Boards","Paper Containers"];
export const FACTS=[["Food-grade board","Made for direct contact with food."],["Strong & rigid","Stays flat under heavy and tiered cakes."],["Custom printing","Your bakery’s logo on bases and boards."],["Bulk supply","Wholesale quantities for trade buyers."]];
/* home: tabbed families — every line is taken from the product data above */
export const RANGE=[
 {label:"Cake Bases",meta:"3 PRODUCTS · LOGO PRINT",desc:"MDF bases in gold, white, black and natural — round and square 5″–18″, and with a handle 6″–10″.",img:"mdf-square-gold",bg:"#F5EEDF",thumbs:["mdf-disc-gold","mdf-disc-black","mdf-handle-gold"],href:"#/products/Cake Bases"},
 {label:"Pastry Bases",meta:"4 SHAPES · LOGO PRINT",desc:"Small boards for slices, tarts and mini cakes — rectangle, square, round and triangle.",img:"pr-round-gold",bg:"#F6F0D9",thumbs:["pr-rect-gold","pastry-square","pr-tri-gold"],href:"#/products/Pastry Bases"},
 {label:"Drum Boards",meta:"20 – 40 CM · FOIL TOP",desc:"Thick, sturdy boards for heavy, tall and tiered cakes, with a foil top that wraps over the edge. Supplied in mixed colours.",img:"drum-silver-angle",bg:"#F2E6EA",thumbs:["drum-rosegold","drum-gold","drum-silver"],href:"#/products/Drum Boards"},
 {label:"Kraft Containers",meta:"750 · 1250 ML · CLEAR LID",desc:"Natural brown kraft containers with clear lids for takeaway and delivery of salads, rice bowls, noodles and curries.",img:"kraft-group-hi",bg:"#F2E7D6",thumbs:["kraft-bowl-clear","kraft-ever"],href:"#/product/kraft-paper-container"},
 {label:"White Containers",meta:"250 – 750 ML · MATCHING LID",desc:"Clean white paper containers with a matching lid — for dips, sides, dal, raita, curries, biryani and desserts.",img:"white-bowl-lid",bg:"#E6EFF4",thumbs:["white-soup","white-bowl","white-cup"],href:"#/product/white-paper-container"}];
export const CMP={kraft:{id:"kraft-paper-container",name:"Kraft Paper Container",short:"kraft",img:"kraft-bowl-clear",bg:"#F5EFE6",sizes:"750 ml · 1250 ml",lid:"Clear lid",use:"Salads, rice & noodle bowls, curries",logo:"On request"},
 white:{id:"white-paper-container",name:"White Paper Container",short:"white",img:"white-bowl-lid",bg:"#EEF4F7",sizes:"250 · 350 · 500 · 750 ml",lid:"Matching white lid",use:"Dips, sides, dal, raita, biryani, desserts",logo:"Available"}};
export const TILTS=[["gold","Gold","mdf-disc-gold"],["white","White","mdf-disc-white"],["black","Black","mdf-disc-black"],["natural","Natural","mdf-disc-natural"]];
export const CARD_BG={"Cake Bases":"#F7F3EA","Pastry Bases":"#F7F3EA","Drum Boards":"#F4F1F3","kraft-paper-container":"#F5EFE6","white-paper-container":"#F3F6F9"};

export const CAT_L={"Cake Bases":"Cake bases","Pastry Bases":"Pastry bases","Drum Boards":"Drum boards","Paper Containers":"Containers"};
export const SF=[["All","All"],["Cake Bases","Cake bases"],["Pastry Bases","Pastry bases"],["Drum Boards","Drum boards"],["Paper Containers","Containers"]];

/* extra genuine catalogue photos per product (angles, stacks, sets, food in the containers): more:[[file, caption, fill?]]; fill=1 for full-frame photos with their own background (owner photos, confirmed 15 Dec 2026) */
export const imgOf=(p,c)=>A+(p.img[c]||Object.values(p.img)[0])+".webp";
export const inr=n=>"₹"+n.toLocaleString("en-IN");
export const defOf=p=>({size:p.sizes[p.sizes.length>4?3:0][0],colour:p.mixed?"mixed":p.colours[0]});
const FORCE=new URLSearchParams(location.search).has("motion");
/* Owner's choice: full motion everywhere, including the scroll-driven hero video, even when the
   device asks for reduced motion. Set to true to bring back the still, reduced-motion layout. */
export const RESPECT_REDUCED_MOTION=false;
export const REDUCE=()=>RESPECT_REDUCED_MOTION&&!FORCE&&matchMedia("(prefers-reduced-motion: reduce)").matches;
export const unitOf=(p,n=2)=>n===1?"piece":"pieces";
export const perOf=()=>"piece";
export const startQty=p=>tiersOf(p)?tiersOf(p)[0]:2;
/* fixed print spot and size per base (owner, Dec 2026): bottom on round, bottom-right on square,
   on the handle/tab where there is one; text sits next to the logo. Not movable in the designer.
   x/y: offset from the photo centre as a fraction of its width/height; s: width in % of the photo; r: degrees. */
export const LOGO_SPOT={
  "round-cake-base":     {logo:{x:0,y:.24,s:18},         text:{x:0,y:.37,s:36}},
  "square-cake-base":    {logo:{x:.26,y:.1,s:14},         text:{x:.26,y:.23,s:26}},
  "cake-base-with-handle": {logo:{x:.32,y:.38,s:10,r:-40}, text:{x:-.04,y:.25,s:32}},
  "rectangle-pastry-base":{logo:{x:-.01,y:-.45,s:18},     text:{x:0,y:.4,s:62}},
  "square-pastry-base":   {logo:{x:-.006,y:.42,s:12},     text:{x:0,y:-.4,s:50}},
  "round-pastry-base":    {logo:{x:.45,y:-.02,s:8},       text:{x:-.04,y:.38,s:40}},
  "triangle-pastry-base": {logo:{x:.45,y:.06,s:8},        text:{x:.25,y:.04,s:34,r:-90}},
  "white-paper-container":{logo:{x:0,y:.08,s:26},         text:{x:0,y:.36,s:44}}
};

/* restart a one-shot CSS animation class on an element */
export const replay=(el,cls)=>{if(!el)return;el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls)};

/* smooth horizontal glide for a scrolling tab strip (always=true: glide even with reduced motion) */
export function glideStrip(tl,to,always){to=Math.max(0,Math.min(tl.scrollWidth-tl.clientWidth,to));cancelAnimationFrame(tl._g);if(REDUCE()&&!always){tl.scrollLeft=to;return}
  const from=tl.scrollLeft,d=to-from,T=Math.min(900,450+Math.abs(d)*.6),t0=performance.now();if(Math.abs(d)<1)return;tl.style.scrollSnapType="none";
  const step=now=>{const k=Math.min(1,(now-t0)/T),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;tl.scrollLeft=from+d*e;if(k<1)tl._g=requestAnimationFrame(step);else tl.style.scrollSnapType=""};tl._g=requestAnimationFrame(step)}

/* arrow / Home / End keys for a role="tablist" */
export function tabKey(e,count,current,pick){const k={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];let n=null;
  if(k)n=(current+k+count)%count;if(e.key==="Home")n=0;if(e.key==="End")n=count-1;
  if(n!=null){e.preventDefault();pick(n);const t=e.currentTarget.querySelectorAll('[role="tab"]')[n];t&&t.focus()}}
