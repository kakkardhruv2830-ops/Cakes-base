/* =====================================================================
   DATA — names, descriptions, sizes, colours and "from" prices carried
   over unchanged from the existing storefront / 2026–27 catalogue.
   ===================================================================== */
export const COLOURS={gold:{n:"Gold",c:"radial-gradient(circle at 30% 30%,#f2d68a,#c39535)",note:"Foil top"},white:{n:"White",c:"#f3f1ec"},black:{n:"Black",c:"#17171a"},natural:{n:"Natural",c:"#cdae88"},
  silver:{n:"Silver",c:"radial-gradient(circle at 30% 30%,#f2f3f5,#a3a7b0)"},rosegold:{n:"Rose gold",c:"radial-gradient(circle at 30% 30%,#e2b5b7,#a66e78)"},kraft:{n:"Kraft",c:"#b8895a"},
  mixed:{n:"Mixed colours",c:"conic-gradient(#e2b5b7 0 25%,#c39535 0 50%,#a3a7b0 0 75%,#f3f1ec 0)"}};
export const A="assets/";
export const P=[
 {id:"round-cake-base",cat:"Cake Bases",name:"Round Cake Base",short:"Firm MDF round base with a smooth, food-safe top.",
  desc:"A firm MDF board with a gold, white, black or natural top. Light enough to box, strong enough to carry a full cake. Set the cake on the base and box it straight away.",
  range:"5\" – 18\" (13–46 cm)",sizes:[["5\"","13 cm"],["6\"","15 cm"],["8\"","20 cm"],["10\"","25 cm"],["12\"","30 cm"],["14\"","36 cm"],["16\"","41 cm"],["18\"","46 cm"]],
  colours:["gold","white","black","natural"],from:4,logo:true,shape:"round",material:"MDF board",more:[["round-gold-table","Gold round base, real photo",1],["round-black-logo","Black base with a printed customer logo",1],["round-gold-sizes","Gold round bases in different sizes",1],["mdf-round", "Gold, white and black bases together"], ["mdf-round-gold", "Gold base at an angle"], ["mdf-round-white", "White base at an angle"], ["mdf-round-black", "Black base at an angle"], ["base-gold-stack", "Gold bases stacked"]],img:{gold:"mdf-disc-gold",white:"mdf-disc-white",black:"mdf-disc-black",natural:"mdf-disc-natural"}},
 {id:"square-cake-base",cat:"Cake Bases",name:"Square Cake Base",short:"Square MDF base with softly rounded corners.",desc:"Square MDF base with softly rounded corners.",
  range:"5\" – 18\" (13–46 cm)",sizes:[["5\"","13 cm"],["18\"","46 cm"]],colours:["gold","white","black","natural"],from:5,logo:true,shape:"square",material:"MDF board",
  more:[["square-gold-logo","Gold square base with a printed customer logo",1],["mdf-square-fan", "Gold, black and white square bases"], ["mdf-square", "Gold and black square bases"]],img:{gold:"mdf-square-gold",white:"mdf-square-white",black:"mdf-square-black"}},
 {id:"cake-base-with-handle",cat:"Cake Bases",name:"Cake Base with Handle",short:"MDF base with a side handle to lift and slide the cake.",desc:"MDF base with a side handle to lift and slide the cake.",
  range:"6\" – 10\"",sizes:[["6\"",""],["10\"",""]],colours:["gold","white","black"],from:8,logo:true,shape:"round",material:"MDF board",more:[["mdf-handle", "Gold and black bases with handle"], ["mdf-hdisc-gold", "Gold base with handle, top view"]],img:{gold:"mdf-handle-gold",white:"mdf-handle-white",black:"mdf-handle-black"}},
 {id:"rectangle-pastry-base",cat:"Pastry Bases",name:"Rectangle Pastry Base",short:"For slices, bars & éclairs. Short handle for clean lifting.",desc:"For slices, bars & éclairs. Short handle for clean lifting.",
  range:"100 × 50 mm – 120 × 60 mm",sizes:[["100×50","mm"],["120×60","mm"]],colours:["gold","white","black"],from:3,logo:true,shape:"square",more:[["rect-pastry-cake","Gold rectangle pastry bases, one with a cake",1],["pastry-rect", "Gold rectangle pastry base, full length"]],img:{gold:"pr-rect-gold",white:"pr-rect-white",black:"pr-rect-black"}},
 {id:"square-pastry-base",cat:"Pastry Bases",name:"Square Pastry Base",short:"For mousse cakes & entremets.",desc:"For mousse cakes & entremets.",
  range:"80 × 80 mm – 100 × 100 mm",sizes:[["80×80","mm"],["100×100","mm"]],colours:["gold","white","black"],from:3,logo:true,shape:"square",more:[["pastry-square2", "Gold square pastry base"]],img:{gold:"pastry-square"}},
 {id:"round-pastry-base",cat:"Pastry Bases",name:"Round Pastry Base",short:"For tarts & mini cakes. Short handle for clean lifting.",desc:"For tarts & mini cakes. Short handle for clean lifting.",
  range:"Ø 80 mm – Ø 100 mm",sizes:[["Ø 80","mm"],["Ø 100","mm"]],colours:["gold","white","black"],from:3,logo:true,shape:"round",more:[["round-pastry-white-table","White round pastry base, real photo",1],["pastry-round", "Gold round pastry base, top view"], ["pastry-round2", "Gold round pastry base at an angle"]],img:{gold:"pr-round-gold",white:"pr-round-white",black:"pr-round-black"}},
 {id:"triangle-pastry-base",cat:"Pastry Bases",name:"Triangle Pastry Base",short:"For cake slices & cheesecake. Short handle for clean lifting.",desc:"For cake slices & cheesecake. Short handle for clean lifting.",
  range:"110 × 75 mm – 130 × 85 mm",sizes:[["110×75","mm"],["130×85","mm"]],colours:["gold","white","black"],from:3,logo:true,shape:"square",more:[["tri-pastry-set","Gold, black and white triangle bases",1],["pastry-tri", "Triangle pastry base"]],img:{gold:"pr-tri-gold",white:"pr-tri-white",black:"pr-tri-black"}},
 {id:"cake-drum-board",cat:"Drum Boards",name:"Cake Drum Board",short:"Thick, sturdy board for heavy, tall and tiered cakes.",desc:"Thick, sturdy board for heavy, tall and tiered cakes, with a foil top that wraps over the edge.",
  range:"20 cm – 40 cm",sizes:[["20 cm",""],["25 cm",""],["30 cm",""],["35 cm",""],["40 cm",""]],colours:["rosegold","gold","silver","white"],mixed:true,from:35,logo:false,more:[["drum-gold-pair","Gold drum boards",1],["drum-silver-sizes","Silver drum boards in different sizes",1],["drum-rosegold-stack", "Rose gold drum boards stacked"], ["drum-silver-angle", "Silver drum board at an angle"], ["drum-white-angle", "White drum board at an angle"], ["drum-rosegold2", "Rose gold drum board"]],img:{rosegold:"drum-rosegold",gold:"drum-gold",silver:"drum-silver",white:"drum-white"}},
 {id:"kraft-paper-container",cat:"Paper Containers",name:"Kraft Paper Container",short:"Natural brown kraft bowl with a clear lid.",desc:"Natural brown kraft paper containers with clear lids. Made for takeaway and delivery of salads, rice bowls, noodles and curries.",
  range:"750 ml – 1250 ml",sizes:[["750 ml","25 oz"],["1250 ml","42 oz"]],colours:["kraft"],from:10,logo:false,more:[["kraft-table","Kraft containers with clear lids, real photo",1],["kraft-poke", "Kraft container with a salad bowl"], ["kraft-group", "Kraft containers with food, stacked with lids"], ["kraft-ever", "Kraft containers with clear lids"], ["kraft-pair", "Kraft container and lid"], ["kraft-bowl-lid", "Kraft containers with lids"]],img:{kraft:"kraft-bowl-clear"}},
 {id:"white-paper-container",cat:"Paper Containers",name:"White Paper Container",short:"Clean white container with a matching lid. Logo-ready.",desc:"Clean white paper containers with a matching lid — for dips, sides, dal, raita, curries, biryani and desserts. Logo-ready.",
  range:"250 ml – 750 ml",sizes:[["250 ml","8 oz"],["350 ml","12 oz"],["500 ml","16 oz"],["750 ml","25 oz"]],colours:["white"],from:5,logo:true,shape:"round",more:[["white-table","White containers in different sizes, real photo",1],["white-bowl", "White paper container"], ["white-soup", "White paper container, tall"], ["white-cup", "White paper container, open"], ["white-bowl2", "White paper container, open"]],img:{white:"white-bowl-lid"}}
];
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

export const byId=id=>P.find(p=>p.id===id);
/* extra genuine catalogue photos per product (angles, stacks, sets, food in the containers): more:[[file, caption, fill?]]; fill=1 for full-frame photos with their own background (owner photos, confirmed 15 Dec 2026) */
export const imgOf=(p,c)=>A+(p.img[c]||Object.values(p.img)[0])+".webp";
export const inr=n=>"₹"+n.toLocaleString("en-IN");
export const defOf=p=>({size:p.sizes[p.sizes.length>4?3:0][0],colour:p.mixed?"mixed":p.colours[0]});
const FORCE=new URLSearchParams(location.search).has("motion");
/* Owner's choice: full motion everywhere, including the scroll-driven hero video, even when the
   device asks for reduced motion. Set to true to bring back the still, reduced-motion layout. */
export const RESPECT_REDUCED_MOTION=false;
export const REDUCE=()=>RESPECT_REDUCED_MOTION&&!FORCE&&matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Order quantities (owner, Dec 2026): cake and pastry bases are ordered in pieces, in these
   fixed minimum-quantity steps; anything bigger is a bulk order by phone. Other products are counted in pieces (min. 2).
   Sample prices (Dec 2026) are per piece at the starting size, from Indian wholesale listings
   (IndiaMART, Hyperpure/ITC Ecobyte, The Baking Tools); see REDESIGN-NOTES v5.6. Still SAMPLE. */
export const MOQ={"Cake Bases":[100,500,1000,1500],"Pastry Bases":[50,100,200,500]};
export const tiersOf=p=>MOQ[p.cat]||null;
export const unitOf=(p,n=2)=>n===1?"piece":"pieces";
export const perOf=()=>"piece";
export const startQty=p=>tiersOf(p)?tiersOf(p)[0]:2;
export const fixQty=(p,v)=>{const t=tiersOf(p);if(!t)return Math.max(2,+v||2);v=+v||0;return t.includes(v)?v:t[0]};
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
export const PHONE="+91 98118 64847",TEL="tel:+919811864847",EMAIL="balajiagroinds@gmail.com";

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
