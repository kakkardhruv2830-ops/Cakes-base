/* ---------- hero → kraft scroll track: 3 chained clips scrubbed by scroll ----------
   Ported unchanged from the original page: it drives inline transforms on the hero,
   section 2 and the video stage every frame, so it stays imperative on purpose.
   startScrollTrack(trackEl) starts it and returns a cleanup function. */
import { REDUCE } from "../data.js";

export const SCR = (window.SCR = { on: false });

export function startScrollTrack(track) {
  if (!track) return () => {};
  const $ = s => track.querySelector(s), $$ = s => [...track.querySelectorAll(s)];
  const offs = [];
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
  const root=document.documentElement,scn=$("#scn"),stage=$("#stage");
  const vids=[...stage.querySelectorAll("video")],SPLIT=[0,.38,.72,1];
  const heroL=$("#hero"),kraftL=$("#s-kraft"),heroCopy=$(".hero .copy"),heroVis=$(".hero-vis"),disc=$(".hero-vis .disc"),tags=$$(".hero-vis .tagp,.hero-vis .infoc"),cue=$(".hero .cue");
  const kBox=$(".k-box"),kSlot=$(".k-box>div"),kFloat=$$("#s-kraft .badge,#s-kraft .floatc"),kTx=[...$(".k-tx").children],kTxBox=$(".k-tx");
  let q=0,target=0,raf=0,geo=null,active=-1,loaded=false,dead=false;
  const cl=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),seg=(p,a,b)=>cl((p-a)/(b-a)),ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,glide=t=>-(Math.cos(Math.PI*t)-1)/2,lerp=(a,b,t)=>a+(b-a)*t;
  const wanted=()=>!dead&&!REDUCE()&&innerHeight>=480;
  // clip 3, measured frame by frame: [local time, bowl centre x, centre y, bowl width] as fractions of the frame
  // clip 3, measured every 1/48 of the clip: [local time, bowl centre x, centre y, bowl width] as fractions of the frame.
  // The camera cuts between .583 and .604, so the table steps there instead of blending across the cut.
  const C3=[[0,.5,.467,.4],[.042,.497,.461,.406],[.083,.497,.478,.419],[.125,.5,.489,.425],[.167,.5,.489,.438],[.208,.497,.494,.444],[.25,.497,.489,.469],[.292,.497,.494,.481],[.333,.494,.505,.5],[.375,.497,.511,.506],[.417,.497,.522,.519],[.458,.497,.522,.531],[.5,.5,.528,.537],[.542,.497,.533,.544],[.583,.497,.544,.544],[.595,.497,.544,.544],[.596,.331,.55,.4],[.607,.329,.547,.398],[.625,.328,.544,.394],[.667,.316,.539,.381],[.708,.309,.533,.369],[.729,.306,.528,.362],[1,.306,.528,.362]];
  let shown3=-1;  /* clip 3 time (0–1) of the frame actually on screen */
  const c3=L=>{let i=0;while(i<C3.length-2&&L>C3[i+1][0])i++;const a=C3[i],b=C3[i+1],t=cl((L-a[0])/(b[0]-a[0]));return[lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(a[3],b[3],t)]};
  function measure(){
    const r=scn.getBoundingClientRect();if(!r.width){geo=null;return}
    const rel=el=>{let x=0,y=0,n=el;while(n&&n!==scn){x+=n.offsetLeft;y+=n.offsetTop;n=n.offsetParent}return{x,y,w:el.offsetWidth,h:el.offsetHeight}};
    const hv=rel(heroVis),ks=rel(kSlot),mob=r.width<768;
    // each target = the 16:9 stage's width + the frame point that should sit at the slot centre
    // one compact size the whole way: the bowl is drawn at the width it will have inside section 2's card
    const bC=Math.min(ks.w*(mob?.62:.6),ks.h*(mob?.66:.62));            /* bowl width inside section 2's card */
    const bH=Math.max(bC,Math.min(hv.w*(mob?.84:.9),hv.h*(mob?.9:.86))),wS=bH/.4;  /* bigger in the hero while it fills; overhead bowl ≈ 40 % of the frame width */
    const hc=rel(heroCopy),kt=rel($(".k-tx"));
    const w0=Math.min(wS,hv.w*(mob?1.05:1.15),hv.h*(mob?1.15:1.25)*16/9);  /* clip 1 opens with the whole stack inside the slot */
    geo={A:{cx:hv.x+hv.w/2,cy:hv.y+hv.h/2,w:wS,w0,b:bH},C:{cx:ks.x+ks.w/2,cy:ks.y+ks.h/2,b:bC},mob,W:r.width,
      hOut:hc.y+hc.h+24,                         /* hero travels up until its text has left the top */
      kIn:Math.max(0,r.height-kt.y+16)};         /* section 2 starts with its text just below the fold, so there is never a blank gap */
  }
  const fade=(el,o,dy=0)=>{el.style.opacity=o;el.style.transform=dy?`translateY(${dy}px)`:"";el.style.visibility=o<.02?"hidden":""};
  function seek(v,t){if(!v.duration)return;t=cl(t,0,v.duration-.04);if(Math.abs(v.currentTime-t)<.012)return;if(v.seeking){v._p=t;return}v.currentTime=t}
  function paint(p){
    // video: 0–35 % clip1, 35–70 % clip2, 70–100 % clip3
    const i=p<SPLIT[1]?0:p<SPLIT[2]?1:2,loc=seg(p,SPLIT[i],SPLIT[i+1]);
    if(i!==active){vids.forEach((v,k)=>{v.classList.toggle("on",k===i);if(k<i)seek(v,1e3);if(k>i)seek(v,0)});active=i}
    const L=i===2&&loc>.583&&loc<.607?(loc<.595?.583:.607):loc;   /* never park on clip 3's camera cut (blended frames) */
    seek(vids[i],L*(vids[i].duration||4));
    // 0–72 %: bowl stays in the hero's right slot (stack → bowl → pour). 72–100 %: lid seals while the hero slides up,
    // section 2 slides in, and the bowl travels one straight diagonal from the hero slot into the card.
    const e=glide(seg(p,.72,1)),hO=geo?geo.hOut:scn.offsetHeight,kI=geo?geo.kIn:scn.offsetHeight;
    heroL.style.transform=`translate3d(0,${(-hO*e).toFixed(1)}px,0)`;heroL.style.visibility=e>.999?"hidden":"";
    kraftL.style.transform=`translate3d(0,${(kI*(1-e)).toFixed(1)}px,0)`;kraftL.style.visibility=e<.001?"hidden":"";
    if(geo){const {A,C}=geo;let w,cx,cy,fx,fy;
      if(p<.72){w=lerp(A.w0,A.w,ease(seg(p,geo.mob?.24:.14,.38)));  /* phones: zoom only once the stack has narrowed to one bowl (clip 1 ≥ 63 %), so it never spills past the screen */cx=A.cx;cy=A.cy;fx=.5;fy=p<.38?.52:.5}   /* grows as the stack becomes the bowl */
      else{const [bx,by,bw]=c3(active===2&&shown3>=0?shown3:seg(p,.72,1));
        w=lerp(A.b,C.b,e)/bw;fx=bx;fy=by;                              /* shrinks from hero size to card size along the glide; clip 3's reframing cancelled */
        cx=geo.mob?geo.W/2:lerp(A.cx,C.cx,e);                          /* phones: straight up, no sideways move */
        cy=lerp(A.cy,C.cy,e)}
      const h=w*9/16;
      stage.style.transform=`translate3d(${(cx-fx*w).toFixed(1)}px,${(cy-fy*h).toFixed(1)}px,0) scale(${(w/1000).toFixed(4)})`}
    const tg=1-seg(p,.04,.12);tags.forEach(el=>fade(el,tg));if(cue)fade(cue,1-seg(p,.02,.1));if(disc)disc.style.opacity=.55*(1-seg(p,.45,.55));
    kFloat.forEach((el,k)=>{const o=seg(p,.92+k*.02,.99);fade(el,o,(1-o)*14)});
    steam(p>.95&&track.getBoundingClientRect().bottom>innerHeight*.35&&!document.hidden);
  }
  const hdrPx=()=>parseFloat(getComputedStyle(scn).top)||0;

  /* steam: soft wisps rise from the docked soup while the visitor stays on the section */
  const cv=$(".steam"),sx=cv&&cv.getContext("2d");let parts=[],sRaf=0,sOn=false,sLast=0,em=null;
  function sizeSteam(){if(!cv)return;const d=Math.min(devicePixelRatio||1,1.5);cv.width=Math.round(cv.offsetWidth*d);cv.height=Math.round(cv.offsetHeight*d);sx.setTransform(d,0,0,d,0,0);
    const m=cv.parentElement,ox=cv.offsetLeft,oy=cv.offsetTop;let x=0,y=0,n=kSlot;while(n&&n!==m){x+=n.offsetLeft;y+=n.offsetTop;n=n.offsetParent}
    const bb=geo&&geo.C.b||kSlot.offsetWidth*.6;em={x:x-ox+kSlot.offsetWidth*.5,y:y-oy+kSlot.offsetHeight*.5-bb*.42,spread:bb*.3,rise:Math.max(120,kSlot.offsetHeight*.55),scale:Math.max(.6,Math.min(1.4,kSlot.offsetWidth/420))}}
  function puff(){const a=Math.random();return{x:em.x+(Math.random()-.5)*2*em.spread,y:em.y+(Math.random()-.5)*10,age:0,life:2.6+Math.random()*2.2,r0:(10+Math.random()*10)*em.scale,seed:Math.random()*6.28,drift:(Math.random()-.5)*12,v:(18+Math.random()*16)*em.scale*(em.rise/220)}}
  function steamFrame(now){sRaf=0;if(!sOn)return;const dt=Math.min(.05,sLast?(now-sLast)/1000:.016);sLast=now;
    if(!em)sizeSteam();while(parts.length<34)parts.push(puff());
    sx.clearRect(0,0,cv.width,cv.height);sx.globalCompositeOperation="source-over";
    for(const pt of parts){pt.age+=dt;if(pt.age>pt.life){Object.assign(pt,puff())}
      const k=pt.age/pt.life;pt.y-=pt.v*dt;pt.x+=(Math.sin(now/900+pt.seed)*10+pt.drift)*dt;
      const r=pt.r0*(1+k*2.6),a=.24*Math.sin(Math.PI*Math.min(1,k*1.15))*(1-k*.35);if(a<=0)continue;
      const g=sx.createRadialGradient(pt.x,pt.y,0,pt.x,pt.y,r);g.addColorStop(0,`rgba(128,138,145,${a})`);g.addColorStop(.5,`rgba(150,158,165,${a*.5})`);g.addColorStop(1,"rgba(180,186,190,0)");
      sx.fillStyle=g;sx.beginPath();sx.ellipse(pt.x,pt.y,r*.75,r,0,0,6.283);sx.fill()}
    sRaf=requestAnimationFrame(steamFrame)}
  function steam(on){if(!cv||on===sOn)return;sOn=on;cv.classList.toggle("on",on);if(on){sizeSteam();parts=[];for(let i=0;i<34;i++){const p0=puff();p0.age=Math.random()*p0.life;p0.y-=p0.v*p0.age;parts.push(p0)}sLast=0;if(!sRaf)sRaf=requestAnimationFrame(steamFrame)}}
  function progress(){const r=track.getBoundingClientRect(),hdr=hdrPx(),len=track.offsetHeight-scn.offsetHeight;return len>0?cl((hdr-r.top)/len):0}
  let last=0;
  function tick(now){raf=0;if(!SCR.on)return;if(!geo||!geo.C.b||!geo.A.w)measure();target=progress();const dt=Math.min(64,last?now-last:16);last=now;q=target; /* 1:1 with the scrollbar, no damping */paint(q);if(q!==target)raf=requestAnimationFrame(tick);else last=0}
  const kick=()=>{if(SCR.on&&!raf)raf=requestAnimationFrame(tick)};
  const t600=setTimeout(()=>{if(SCR.on){measure();paint(q)}},600);offs.push(()=>clearTimeout(t600));
  vids[2].addEventListener("seeked",()=>{const v=vids[2];shown3=v.duration?v.currentTime/v.duration:-1;if(SCR.on&&active===2)paint(q)});
  vids.forEach(v=>{v.addEventListener("seeked",()=>{if(v._p!=null){const t=v._p;v._p=null;v.currentTime=t}});
    v.addEventListener("error",()=>{dead=true;sync()},{once:true})});
  vids.forEach(v=>v.addEventListener("loadedmetadata",()=>{v.pause();if(v.currentTime<.001)v.currentTime=.001;if(SCR.on){active=-1;paint(q)}},{once:true}));
  vids[0].addEventListener("loadeddata",()=>root.classList.add("vid-ok"),{once:true});
  let unlocked=false;
  const unlock=()=>{if(unlocked||!SCR.on)return;unlocked=true;
    vids.forEach(v=>{const pr=v.play();if(pr&&pr.then)pr.then(()=>{v.pause();active=-1;paint(q)}).catch(()=>{});else v.pause()})};
  ["touchstart","pointerdown","scroll","wheel","keydown"].forEach(e=>on(window,e,unlock,{passive:true}));
  function enable(){
    if(!loaded){vids.forEach(v=>{v.src=v.dataset.src;v.load()});loaded=true}
    root.classList.add("scr-on");SCR.on=true;
    [heroCopy,heroVis,kBox,...kTx,$(".k-media")].forEach(el=>{el.classList.add("in")});
    measure();q=target=progress();active=-1;paint(q);
  }
  function disable(){
    steam(false);[heroL,kraftL].forEach(el=>{el.style.transform="";el.style.visibility="";el.style.opacity="";el.style.pointerEvents=""});if(kTxBox)kTxBox.style.transform="";root.classList.remove("scr-on");SCR.on=false;
    [heroCopy,kBox,...kTx,...kFloat,...tags,cue].forEach(el=>{if(el){el.style.opacity="";el.style.transform="";el.style.visibility=""}});
    if(disc)disc.style.opacity="";stage.style.transform="";vids.forEach(v=>v.pause());
  }
  function sync(){wanted()?(SCR.on?(measure(),kick()):enable()):SCR.on&&disable()}
  SCR.state=()=>({q,target,seeking:vids.some(v=>v.seeking)});  /* read-only, for testing */
  SCR.toEnd=()=>{const top=track.getBoundingClientRect().top+scrollY-hdrPx();scrollTo(0,top+track.offsetHeight-scn.offsetHeight+2)};
  on(window,"scroll",kick,{passive:true});
  on(window,"resize",()=>{sync();if(SCR.on){measure();paint(q)}});
  if("ResizeObserver" in window){const ro=new ResizeObserver(()=>{if(SCR.on){measure();em=null;paint(q)}});ro.observe(scn);offs.push(()=>ro.disconnect())}
  on(document,"visibilitychange",()=>{if(SCR.on)paint(q)});
  on(matchMedia("(prefers-reduced-motion: reduce)"),"change",sync);
  document.fonts&&document.fonts.ready.then(()=>{if(SCR.on){measure();paint(q)}});
  sync();
  return () => {
    offs.forEach(f => f());
    if (SCR.on) disable();
    cancelAnimationFrame(raf);
    SCR.on = false;
  };
}
