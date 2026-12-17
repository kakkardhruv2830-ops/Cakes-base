#!/usr/bin/env node
/* =====================================================================
   Step 1 of the container-animation pipeline: lossless frame extraction.
   FFmpeg is not required — the browser's own video decoder is used.

     node tools/container-frames/extract-server.mjs [--src <dir>] [--fps 24] [--port 5180]

   then open http://127.0.0.1:5180 in any Chromium browser. The page seeks
   through each clip at the chosen fps, draws every frame to a canvas and
   posts it back as PNG; this server writes them to
     tools/container-frames/.work/raw/<clip>/0001.png …   (plus meta.json)
   Originals are only read, never modified.
   Step 2: python tools/container-frames/build_sequence.py
   ===================================================================== */
import { createServer } from "node:http";
import { createReadStream, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SRC = resolve(arg("src", join(here, "../../assets/design-references")));
const FPS = +arg("fps", 24), PORT = +arg("port", 5180);
const OUT = join(here, ".work/raw");
const CLIPS = ["01-hero-focus", "02-overhead-seal", "03-product-landing"];

const page = `<!doctype html><meta charset=utf-8><title>Frame extractor</title>
<body style="font:14px system-ui;margin:20px"><h3>Extracting ${CLIPS.length} clips at ${FPS} fps…</h3><pre id=log></pre>
<video id=v muted playsinline preload=auto style="max-width:480px"></video>
<script>
const log=m=>{document.getElementById('log').textContent+=m+'\\n'};
const v=document.getElementById('v');
const wait=(el,ev)=>new Promise(r=>el.addEventListener(ev,r,{once:true}));
async function nativeFps(){ /* play ~1.2 s and read decoded frame times */
  if(!v.requestVideoFrameCallback) return null;
  const ts=[];v.currentTime=0;await wait(v,'seeked');
  await new Promise(res=>{const cb=(n,m)=>{ts.push(m.mediaTime);if(ts.length<30)v.requestVideoFrameCallback(cb);else res()};v.requestVideoFrameCallback(cb);v.play();setTimeout(res,2500)});
  v.pause();const d=[];for(let i=1;i<ts.length;i++){const x=ts[i]-ts[i-1];if(x>0.001)d.push(x)}d.sort((a,b)=>a-b);
  return d.length?Math.round(1/d[Math.floor(d.length/2)]*100)/100:null;
}
async function run(){
  const meta={fps:${FPS},clips:{}};
  for(const c of ${JSON.stringify(CLIPS)}){
    v.src='/video/'+c+'.mp4';await wait(v,'loadedmetadata');
    const W=v.videoWidth,H=v.videoHeight,D=v.duration,nf=await nativeFps();
    const n=Math.floor(D*${FPS}+1e-6);log(c+': '+W+'x'+H+', '+D.toFixed(3)+' s, native ~'+nf+' fps → '+n+' frames');
    const cv=new OffscreenCanvas(W,H),cx=cv.getContext('2d');
    for(let i=0;i<n;i++){
      const t=Math.min(D-0.001,(i+0.5)/${FPS});v.currentTime=t;await wait(v,'seeked');
      if(v.requestVideoFrameCallback) await new Promise(r=>{v.requestVideoFrameCallback(()=>r());setTimeout(r,120)});
      cx.drawImage(v,0,0,W,H);
      const b=await cv.convertToBlob({type:'image/png'});
      await fetch('/frame?clip='+c+'&i='+(i+1),{method:'POST',body:b});
      if(i%24===0)log('  '+c+' '+(i+1)+'/'+n);
    }
    meta.clips[c]={width:W,height:H,duration:D,nativeFps:nf,frames:n};
  }
  await fetch('/meta',{method:'POST',body:JSON.stringify(meta,null,2)});log('DONE');document.title='DONE';
}
run().catch(e=>{log('ERROR '+e);document.title='ERROR'});
</script>`;

createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "GET" && u.pathname === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end(page); }
  if (req.method === "GET" && u.pathname.startsWith("/video/")) {
    const name = u.pathname.slice(7).replace(/[^\w.-]/g, ""), f = join(SRC, name);
    let size; try { size = statSync(f).size; } catch { res.writeHead(404); return res.end(); }
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (m) {
      const a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : size - 1;
      res.writeHead(206, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": `bytes ${a}-${b}/${size}`, "content-length": b - a + 1 });
      return createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": size });
    return createReadStream(f).pipe(res);
  }
  if (req.method === "POST") {
    const chunks = []; req.on("data", c => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      if (u.pathname === "/frame") {
        const clip = (u.searchParams.get("clip") || "").replace(/[^\w-]/g, ""), i = +u.searchParams.get("i");
        const d = join(OUT, clip); mkdirSync(d, { recursive: true });
        writeFileSync(join(d, String(i).padStart(4, "0") + ".png"), body);
      } else if (u.pathname === "/meta") { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, "meta.json"), body); console.log("meta written — done"); }
      res.writeHead(204); res.end();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(PORT, "127.0.0.1", () => console.log(`Frame extractor: http://127.0.0.1:${PORT}  (source: ${SRC}, ${FPS} fps)`));
