import { setBrand } from "./logo.jsx";
import { ROOT } from "./api.js";
/* =====================================================================
   DATA — names, descriptions, sizes, colours and "from" prices carried
   over unchanged from the existing storefront / 2026–27 catalogue.
   ===================================================================== */
export const COLOURS={gold:{n:"Gold",c:"radial-gradient(circle at 30% 30%,#efb93f,#d09112)",note:"Foil top"},white:{n:"White",c:"#f3f1ec"},black:{n:"Black",c:"#17171a"},natural:{n:"Natural",c:"#cdae88"},
  silver:{n:"Silver",c:"radial-gradient(circle at 30% 30%,#f2f3f5,#a3a7b0)"},rosegold:{n:"Rose gold",c:"radial-gradient(circle at 30% 30%,#e2b5b7,#a66e78)"},kraft:{n:"Kraft",c:"#b8895a"},
  mixed:{n:"Mixed colours",c:"conic-gradient(#e2b5b7 0 25%,#c39535 0 50%,#a3a7b0 0 75%,#f3f1ec 0)"}};
export const A="/assets/";
/* The catalogue now comes from the API (storefront/backend): loadCatalog() fills P, CATS, SF,
   CAT_L and COLOURS before the app renders, so admin edits show on the site. */
export const P=[];
export const CATS=["All"];
/* web addresses of the categories, and the search texts of the public pages */
const SLUG={};export const PAGES={};
/* the heading, introduction, size table and questions of each category (backend/src/content.js) */
export const CAT_X={};
/* the questions on the home page */
export const HOME_FAQ=[];
export const catSlug=name=>SLUG[name];export const catName=slug=>CATS.find(c=>SLUG[c]===slug);
export const FACTS=[["Food-grade board","Made for direct contact with food."],["Strong & rigid","Stays flat under heavy and tiered cakes."],["Custom printing","Your bakery’s logo on cake bases."],["Bulk supply","Wholesale quantities for trade buyers."]];
/* home: tabbed families — every line is taken from the product data above */
export const RANGE=[
 {label:"Cake Bases",meta:"3 PRODUCTS · LOGO PRINT",desc:"MDF bases in gold, white and black — round, square, and round with a thumb, all 6″–16″.",img:"hw-square-pair-foil",bg:"#F5EEDF",thumbs:["hw-round-gold-foil","hw-round-black-flat","hw-handle-gold","hw-square-gold-foil"],href:"/categories/cake-bases"},
 {label:"Pastry Bases",meta:"4 SHAPES",desc:"Small boards for slices, tarts and mini cakes — rectangle, square, round and triangle.",img:"hw-pround-gold-front",bg:"#F6F0D9",thumbs:["hw-prect-white-front","hw-psquare-gold-front","hw-pround-gold-front","hw-ptri-black"],href:"/categories/pastry-bases"},
 {label:"Drum Boards",meta:"20 – 40 CM · FOIL TOP",desc:"Thick, sturdy boards for heavy, tall and tiered cakes, with a foil top that wraps over the edge. Supplied in mixed colours.",img:"hw-drum-silver",bg:"#F2E6EA",thumbs:["hw-drum-rosegold","hw-drum-gold","hw-drum-silver"],href:"/categories/drum-boards"},
 {label:"Kraft Containers",meta:"750 · 1250 ML · TRANSPARENT LID",desc:"Kraft paper containers with transparent lids for takeaway and delivery of salads, rice bowls, noodles and curries.",img:"hw-kraft-open",bg:"#F2E7D6",thumbs:["hw-kraft-closed","hw-kraft-large"],href:"/products/kraft-paper-container"},
 {label:"White Containers",meta:"250 – 750 ML · TRANSPARENT LID",desc:"Clean white paper containers with a transparent lid — for dips, sides, dal, raita, curries, biryani and desserts.",img:"hw-white-low-1",bg:"#E6EFF4",thumbs:["hw-white-tall-lid","hw-white-range"],href:"/products/white-paper-container"}];
export const CMP={kraft:{id:"kraft-paper-container",name:"Kraft Paper Container",short:"kraft",img:"hw-kraft-closed",bg:"#F5EFE6",sizes:"750 ml · 1250 ml",lid:"Transparent Lid",use:"Salads, rice & noodle bowls, curries",logo:"No"},
 white:{id:"white-paper-container",name:"White Paper Container",short:"white",img:"hw-white-wide-1",zoom:1.25,bg:"#EEF4F7",sizes:"250 · 350 · 500 · 750 ml",lid:"Transparent Lid",use:"Dips, sides, dal, raita, biryani, desserts",logo:"No"}};
export const TILTS=[["gold","Gold round","tilt-gold-round"],["black-sq","Black square","tilt-black-square"],["handle","Gold with thumb","tilt-gold-handle"],["gold-sq","Gold square","tilt-gold-square"]];
/* how large each size is drawn on the product page, so a bigger container also looks bigger (owner, 24 Dec 2026) */
export const SIZE_SCALE={"white-paper-container":{"250 ml":.62,"350 ml":.71,"500 ml":.77,"750 ml":1}};
export const CARD_BG={"Cake Bases":"#F7F3EA","Pastry Bases":"#F7F3EA","Drum Boards":"#F4F1F3","kraft-paper-container":"#F5EFE6","white-paper-container":"#F3F6F9"};

export const CAT_L={};
export const SF=[["All","All"]];

export const byId=id=>P.find(p=>p.id===id);
/* renamed web addresses: old links and carts saved in a browser move to the new one */
const RENAMED={"cake-base-with-handle":"cake-base-with-thumb"};
export const newId=id=>RENAMED[id]||id;
/* extra genuine catalogue photos per product (angles, stacks, sets, food in the containers): more:[[file, caption, fill?]]; fill=1 for full-frame photos with their own background (owner photos, confirmed 15 Dec 2026) */
/* a photo reference: bare catalogue name → assets/<name>.webp; uploaded photos come as /uploads/<file> */
/* the address of a picture with what it shows as its name (backend/src/seo.js, photoPath) */
const FILES={};
export const src=n=>!n?"":FILES[n]||(/^(\/|https?:)/.test(n)?n:A+n+".webp");
/* a size with its own photos shows its first one (admin → product → photos) */
export const imgOf=(p,c,size)=>src(refOf(p,c,size));
const refOf=(p,c,size)=>p.bySize?.[size]?.find(m=>!m[3]||m[3]===c)?.[0]||p.img[c]||Object.values(p.img)[0];
/* the server makes smaller copies of every photo (backend/src/photos.js). pic() gives an <img> all of them, and the browser
   takes the one that fits: sizes = how wide the photo is drawn. A photo without copies (just uploaded) is used as it is. */
const PH={};let AVIF=false;
const avifOk=()=>new Promise(r=>{const i=new Image();i.onload=()=>r(i.width===1);i.onerror=()=>r(false);i.src="data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAAImlsb2MAAAAAREAAAQABAAAAAAD6AAEAAAAAAAAAFQAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAdbWRhdBIACgc4AAYQENBpMggfkAAAQACv5g=="});
export function pic(n,sizes){const url=src(n),h=n&&PH[n];if(!h)return{src:url||undefined};const[w,ht,id,ws,av]=h,at=x=>`${ROOT}img/${id}-${x}.${av&&AVIF?"avif":"webp"} ${x}w`;
  return{src:url,width:w,height:ht,...(ws.length?{srcSet:[...ws.map(at),`${url} ${w}w`].join(", "),sizes}:{})}}
/* what a photo shows (made by the server from the product data, or written by the owner) */
export const altOf=(p,c,size)=>p.alt?.[refOf(p,c,size)]||p.name;
export const picOf=(p,c,size,sizes)=>pic(refOf(p,c,size),sizes);
/* rupees: whole numbers stay whole, anything with paise shows two decimals */
export const inr=n=>{n=Math.round(n*100)/100;return "₹"+n.toLocaleString("en-IN",Number.isInteger(n)?undefined:{minimumFractionDigits:2,maximumFractionDigits:2})};
export const inr2=n=>(n<0?"−":"")+"₹"+(Math.abs(Math.round(n*100))/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
/* the colour each product starts in, so the range shows a mix of white, gold and black (owner, 19 Dec 2026).
   The card photo, quick add and the product page all use it. The product's first colour is used instead when
   this one is missing, switched off, or colours have their own prices (the card price is the first colour's). */
const START={"round-cake-base":"gold","square-cake-base":"white","cake-base-with-thumb":"black","rectangle-pastry-base":"white","square-pastry-base":"gold","round-pastry-base":"gold","triangle-pastry-base":"black"};
export const defOf=p=>{const size=(p.entry?.size)||p.sizes[p.tiered||p.sizes.length<=4?0:3][0],c=START[p.id];
  return{size,colour:p.mixed?"mixed":c&&p.colours.includes(c)&&p.img[c]&&!p.vp&&!isOffline(p,size,c)?c:p.colours[0]}};
const FORCE=new URLSearchParams(location.search).has("motion");
/* Owner's choice: full motion everywhere, including the scroll-driven hero video, even when the
   device asks for reduced motion. Set to true to bring back the still, reduced-motion layout. */
export const RESPECT_REDUCED_MOTION=false;
export const REDUCE=()=>RESPECT_REDUCED_MOTION&&!FORCE&&matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Prices live on the server (storefront/backend). The site only learns the quantity steps for each
   size (p.steps) and asks the API for the cost of the size and quantity the customer picked, so the
   full price list is never sent to the browser (owner, Dec 2026). Products the owner has not priced
   yet keep their SAMPLE label (p.sample). */
export const isReal=p=>!p.sample;
/* delivery badge. GST is not in the badge but beside the price (gstText), only where the owner confirmed it (p.gstIncl);
   "Free delivery" when the server folded the delivery zone's freight into the price ("incl"; owner, 24 Dec 2026) */
export const inclText=(p,delivery)=>delivery==="incl"?"Free delivery":"";
/* small text right beside the price (owner, 24 Dec 2026): ₹4,000 (Incl. GST) */
export const gstText=p=>isReal(p)&&p.gstIncl?"(Incl. GST)":"";
/* quantity steps for a product and size (null = free piece count, min p.minQty); logo / text printed boards come in
   one quantity only (p.logoQty, owner, 26 Dec 2026) */
export const tiersOf=(p,size,custom)=>{if(custom&&p.logoQty)return[p.logoQty];const s=p.steps||{};return s[size]??s[defOf(p).size]??null};
export const unitOf=(p,n=2)=>n===1?"piece":"pieces";
export const minOf=p=>p.minQty||2;
export const startQty=(p,size)=>{const t=tiersOf(p,size??defOf(p).size);return t&&t.length?t[0]:minOf(p)};
/* a valid quantity: an exact step, else the biggest step below it, else the first step */
export const fixQty=(p,v,size,custom)=>{const t=tiersOf(p,size,custom);if(!t||!t.length)return Math.max(minOf(p),Math.min(100000,Math.round(+v)||minOf(p)));v=+v||0;return t.includes(v)?v:(t.filter(x=>x<=v).pop()||t[0])};
/* the customer's delivery location (asked on the first visit; owner, 21 Dec 2026): {pin, place, state, zone, zoneName}.
   Prices then include delivery to that zone (server: /api/price?zone=). Kept in localStorage. */
export let LOC=(()=>{try{const v=JSON.parse(localStorage.getItem("sb-loc")||"null");return v&&v.zone?v:null}catch{return null}})();
const LOC_SUBS=new Set();
export const onLoc=f=>{LOC_SUBS.add(f);return()=>LOC_SUBS.delete(f)};
export function setLoc(v){if(LOC&&v&&LOC.zone===v.zone&&LOC.pin===v.pin)return;LOC=v&&v.zone?v:null;try{LOC?localStorage.setItem("sb-loc",JSON.stringify(LOC)):localStorage.removeItem("sb-loc")}catch{/* private mode */}
  PERR.clear();LOC_SUBS.forEach(f=>f());SUBS.forEach(f=>f())}
/* per-piece price cache, filled by /api/price; flat (sample) prices are known straight away.
   PD: whether that price includes delivery ("incl"), or delivery is quoted separately ("quote") */
const PC=new Map(),PEND=new Map(),SUBS=new Set(),PD=new Map();
/* why the server refused a price (e.g. "Only 25 pieces … are in stock."), shown instead of a price that
   never arrives; asked again after 30 s so a restock or price change shows up */
const PERR=new Map(),ERR_TTL=30000;
const fresh=k=>{const e=PERR.get(k);return e&&Date.now()-e.at<ERR_TTL?e:null};
/* p.vp: some sizes/colours have their own price set in the admin panel, so ask the server like tiered prices */
const asks=p=>p.tiered||p.vp;
export const priceKey=(p,size,n,colour)=>`${p.id}|${size}|${n}${p.vp&&colour?"|"+colour:""}|${LOC?.zone||""}`;
export const deliveryOf=(p,size,n,colour)=>p&&asks(p)?PD.get(priceKey(p,size,n,colour)):undefined;
export const unitPrice=(p,size,n,colour)=>asks(p)?PC.get(priceKey(p,size,n,colour)):p.from;
export function fetchPrice(p,size,n,colour){const k=priceKey(p,size,n,colour);if(!asks(p)||PC.has(k)||isOffline(p,size,colour)||fresh(k))return Promise.resolve(unitPrice(p,size,n,colour));
  const fail=msg=>{PEND.delete(k);PERR.set(k,{msg,at:Date.now()});SUBS.forEach(f=>f())};
  if(!PEND.has(k))PEND.set(k,fetch(`/api/price?id=${encodeURIComponent(p.id)}&size=${encodeURIComponent(size)}&qty=${n}${p.vp&&colour?"&colour="+encodeURIComponent(colour):""}${LOC?.zone?"&zone="+LOC.zone:""}`,{credentials:"same-origin"})
    .then(r=>r.json().catch(()=>({})).then(j=>{
      if(r.ok&&j.unit!=null){PEND.delete(k);PERR.delete(k);PC.set(k,j.unit);if(j.delivery)PD.set(k,j.delivery);SUBS.forEach(f=>f());return j.unit}
      fail(j.error||"Price not available for this choice — please ask us for a quote.")}))
    .catch(()=>fail("Couldn’t load the price. Check your connection and try again.")));
  return PEND.get(k)}
export const onPrice=f=>{SUBS.add(f);return()=>SUBS.delete(f)};
/* the reason there is no price for this choice, or "" (price known, still loading, or not asked) */
export const priceErr=(p,size,n,colour)=>!p?"":isOffline(p,size,colour)?"Unavailable right now":asks(p)&&!PC.has(priceKey(p,size,n,colour))?PERR.get(priceKey(p,size,n,colour))?.msg||"":"";
/* the starting choice on cards: the size the server picks (cake bases 8", others the smallest) at the minimum quantity */
export const entryOf=p=>p.entry||{size:defOf(p).size,n:startQty(p),u:p.from,total:(p.from||0)*startQty(p)};
/* load the live catalogue from the API into the shared arrays above */
export async function loadCatalog(){
  const site=loadSite(),avif=avifOk();
  const r=await fetch("/api/catalog",{credentials:"same-origin"});if(!r.ok)throw new Error("catalog "+r.status);
  const j=await r.json();
  Object.assign(COLOURS,j.colours);
  P.splice(0,P.length,...j.products);Object.assign(PH,j.photos);AVIF=await avif;
  CATS.splice(0,CATS.length,"All",...j.categories.map(c=>c.name));
  for(const c of j.categories){CAT_L[c.name]=c.label;SLUG[c.name]=c.slug;CAT_X[c.name]=c;}Object.assign(FILES,j.files);HOME_FAQ.splice(0,HOME_FAQ.length,...(j.homeFaq||[]));Object.assign(PAGES,j.pages);Object.assign(RENAMED,j.moved);
  SF.splice(0,SF.length,["All","All"],...j.categories.map(c=>[c.name,c.label]));
  if(!LOC)for(const p of P)if(p.entry&&asks(p))PC.set(priceKey(p,p.entry.size,p.entry.n),p.entry.u);
  await site;
  return j;
}
/* fixed print spot and size per base (owner, Dec 2026): bottom on round, bottom-right on square,
   on the handle/tab where there is one; text sits next to the logo. Not movable in the designer.
   x/y: offset from the photo centre as a fraction of its width/height; s: width in % of the photo; r: degrees. */
export const LOGO_SPOT={
  "round-cake-base":     {logo:{x:0,y:.24,s:18},         text:{x:0,y:.37,s:36}},
  "square-cake-base":    {logo:{x:.3,y:.24,s:16},         text:{x:.3,y:.37,s:28}},
  "cake-base-with-thumb": {logo:{x:.35,y:.335,s:9,r:-50}, text:{x:-.04,y:.25,s:32}}
};
/* Contact details: these defaults are replaced at start-up by the ones saved in Admin › Settings › General
   (GET /api/site). WHATSAPP is digits only ("" = not set). */
export let PHONE="+91 98118 64847",TEL="tel:+919811864847",EMAIL="info@papyron.co.in",WHATSAPP="";
export const SITE={};
/* Theme colours from Admin › Settings › Appearance. Only colours the owner has changed from the defaults
   (which equal styles.css :root) are applied, so the site looks exactly as designed until then. */
const THEME_VAR={primary:["--g","#184735"],primaryDark:["--g-d","#0f3326"],secondary:["--g-l","#cfe6dc"],surface:["--mint-2","#f6fafc"],text:["--ink","#15241e"]};
export async function loadSite(){
  try{const r=await fetch("/api/site",{credentials:"same-origin"});if(!r.ok)return;const j=await r.json();Object.assign(SITE,j);setBrand(j);
    const b=j.business||{};
    if(b.phone&&/\d{6}/.test(b.phone.replace(/\D/g,""))){PHONE=b.phone;TEL="tel:"+b.phone.replace(/[^\d+]/g,"")}
    if(b.email&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email))EMAIL=b.email;
    WHATSAPP=(b.whatsapp||"").replace(/\D/g,"");
    const t=j.theme||{};for(const k in THEME_VAR){const v=t[k],[cv,def]=THEME_VAR[k];if(/^#[0-9a-f]{6}$/i.test(v||"")&&v.toLowerCase()!==def)document.documentElement.style.setProperty(cv,v)}
  }catch{/* keep the built-in details */}
}
/* a product, or one size/colour of it, switched off in the admin panel (Inventory › On website) */
export function isOffline(p,size,colour){if(!p||p.available===false)return true;if(size==null)return false;
  const off=new Set(p.off||[]),cs=p.mixed?["mixed"]:p.colours||[];
  if(colour!=null)return off.has(`${size}|${p.mixed?"mixed":colour}`);
  return cs.length>0&&cs.every(c=>off.has(`${size}|${c}`))}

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
