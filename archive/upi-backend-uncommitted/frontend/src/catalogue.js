/* =====================================================================
   CATALOGUE — the pure product data (no browser code), shared by the
   website (via data.js) and the backend, which checks every enquiry
   against it. Names, sizes, colours and "from" prices are carried over
   unchanged from the 2026–27 catalogue. Prices are SAMPLE data.
   ===================================================================== */
export const COLOURS={gold:{n:"Gold",c:"radial-gradient(circle at 30% 30%,#f2d68a,#c39535)",note:"Foil top"},white:{n:"White",c:"#f3f1ec"},black:{n:"Black",c:"#17171a"},natural:{n:"Natural",c:"#cdae88"},
  silver:{n:"Silver",c:"radial-gradient(circle at 30% 30%,#f2f3f5,#a3a7b0)"},rosegold:{n:"Rose gold",c:"radial-gradient(circle at 30% 30%,#e2b5b7,#a66e78)"},kraft:{n:"Kraft",c:"#b8895a"},
  mixed:{n:"Mixed colours",c:"conic-gradient(#e2b5b7 0 25%,#c39535 0 50%,#a3a7b0 0 75%,#f3f1ec 0)"}};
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
/* Order quantities (owner, Dec 2026): cake and pastry bases are ordered in pieces, in these
   fixed minimum-quantity steps; anything bigger is a bulk order by phone. Other products are counted in pieces (min. 2).
   Sample prices (Dec 2026) are per piece at the starting size, from Indian wholesale listings
   (IndiaMART, Hyperpure/ITC Ecobyte, The Baking Tools); see REDESIGN-NOTES v5.6. Still SAMPLE. */
export const MOQ={"Cake Bases":[100,500,1000,1500],"Pastry Bases":[50,100,200,500]};
export const byId=id=>P.find(p=>p.id===id);
export const tiersOf=p=>MOQ[p.cat]||null;
export const fixQty=(p,v)=>{const t=tiersOf(p);if(!t)return Math.max(2,+v||2);v=+v||0;return t.includes(v)?v:t[0]};
export const PHONE="+91 98118 64847",TEL="tel:+919811864847",EMAIL="balajiagroinds@gmail.com";
export const SELLER={name:"Shree Balaji Agro Industries",address:["Plot No. 452, Industrial Estate, HSIDC, Phase-1,","Sec-38, Food Park, Rai, Dist. Sonipat – 131029,","Haryana (India)"],phone:PHONE,email:EMAIL};

/* =====================================================================
   PRICING — one formula for the cart, product pages, the server and invoices.
   All amounts are in paise (integers). `pricing` comes from the server
   (GET /api/pricing): per-size prices, a logo-print charge per piece and a GST rate,
   all set by the owner in the inbox. Until a size has its own price it uses the
   product's SAMPLE "from" price. Everything stays SAMPLE until the owner sets real rates.
   ===================================================================== */
export const DEFAULT_PRICING={prices:{},logoCharge:0,gstRate:0,sample:true};
export const unitPaise=(pricing,id,size,custom)=>{const p=byId(id);if(!p)return 0;const pr=pricing||DEFAULT_PRICING;
  const base=pr.prices?.[id]?.[size];return (Number.isInteger(base)&&base>0?base:p.from*100)+(custom?(pr.logoCharge||0):0)};
/* lines: [{id,size,custom,qty}] → priced lines and totals */
export function priceLines(pricing,lines){const pr=pricing||DEFAULT_PRICING;
  /* as on the tax invoice: tax per line (to the paisa), then the total rounded to the rupee ("Round off") */
  const gstRate=pr.gstRate||0;
  const items=lines.map(l=>{const unit=unitPaise(pr,l.id,l.size,l.custom),line=unit*l.qty;return{...l,unit,line,tax:Math.round(line*gstRate/100)}});
  const subtotal=items.reduce((s,i)=>s+i.line,0),gst=items.reduce((s,i)=>s+i.tax,0),exact=subtotal+gst,total=Math.round(exact/100)*100;
  return{items,subtotal,gstRate,gst,roundOff:total-exact,total}}
export const rupees=paise=>"₹"+(paise/100).toLocaleString("en-IN",{minimumFractionDigits:paise%100?2:0,maximumFractionDigits:2});
/* lowest price over a product's sizes, for "from" labels */
export const fromPaise=(pricing,p)=>Math.min(...p.sizes.map(([s])=>unitPaise(pricing,p.id,s,false)));
