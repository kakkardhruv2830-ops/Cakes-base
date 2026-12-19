import { PrismaClient } from "@prisma/client"; import crypto from "node:crypto"; import net from "node:net"; import fs from "node:fs";
if (!/shop_test/.test(process.env.DATABASE_URL)) throw new Error("not the test database");
const db=new PrismaClient(),out=process.argv[2],email="track-test@example.test",adm="admin-mail-test@example.test";
const ses=async(u,kind)=>{const t=crypto.randomBytes(32).toString("hex");await db.session.create({data:{tokenHash:crypto.createHash("sha256").update(t).digest("hex"),userId:u.id,kind,expiresAt:new Date(Date.now()+36e5)}});return t};
const keep=await db.setting.findMany({where:{key:{in:["smtp","emails"]}}});fs.writeFileSync(out+"/keep.json",JSON.stringify(keep));
const u=await db.user.create({data:{email,name:"A Test",emailVerifiedAt:new Date()}}),a=await db.user.create({data:{email:adm,name:"Test Admin",role:"OWNER",emailVerifiedAt:new Date()}});
const C=await ses(u,"customer"),A=await ses(a,"admin");fs.writeFileSync(out+"/admin.tok",A);
const got=[];net.createServer(s=>{let data=false,buf="",msg="",to="";s.write("220 x\r\n");s.on("error",()=>{});s.on("data",d=>{buf+=d.toString("latin1");let i;while((i=buf.indexOf("\r\n"))>=0){const l=buf.slice(0,i);buf=buf.slice(i+2);if(data){if(l==="."){data=false;got.push({to,msg});msg="";s.write("250 ok\r\n")}else msg+=l+"\r\n"}else if(/^EHLO/i.test(l))s.write("250 x\r\n");else if(/^RCPT/i.test(l)){to=l.slice(8);s.write("250 ok\r\n")}else if(/^DATA/i.test(l)){data=true;s.write("354 go\r\n")}else if(/^QUIT/i.test(l)){s.write("221 bye\r\n");s.end()}else s.write("250 ok\r\n")}})}).listen(2526,"127.0.0.1");
const call=async(who,m,p,b)=>{const r=await fetch("http://127.0.0.1:4312/api/"+p,{method:m,headers:{cookie:who===A?"sb_aid="+A:"sb_sid="+C,"content-type":"application/json"},body:b&&JSON.stringify(b)});const j=await r.json().catch(()=>({}));if(!r.ok)console.log("!!",m,p,r.status,JSON.stringify(j).slice(0,200));return j};
const W=ms=>new Promise(r=>setTimeout(r,ms));
const subj=m=>{const x=m.msg.match(/^Subject: ((?:.|\r\n )*)/m)[1].replace(/\r\n /g," ");return x.replace(/=\?UTF-8\?Q\?(.*?)\?=\s?/gi,(_,q)=>Buffer.from(q.replace(/_/g," ").replace(/=([0-9A-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16))),"latin1").toString())};
const show=t=>{const l=got.splice(0);console.log(t,"→",l.length?l.map(m=>`${m.to.includes("track-test")?"CUSTOMER":"ADMIN"} "${subj(m)}" pdf:${/application\/pdf/.test(m.msg)} photo:${/image\/jpeg/.test(m.msg)}`).join(" | "):"no email");return l};
await call(A,"PUT","admin/settings-smtp",{enabled:true,host:"127.0.0.1",port:2526,encryption:"NONE",user:"",fromName:"HAWK",fromEmail:"shop@example.test",replyTo:""});
const base={order_confirmed:true,order_in_progress:true,order_out_for_delivery:true,order_delivered:true,order_updates:true,admin_orders:false};
await call(A,"PUT","admin/settings/emails",base);
const ad=(await call(C,"POST","account/addresses",{type:"HOME",name:"A Test",phone:"9000000001",line1:"12 Sample Street",city:"Jaipur",state:"Rajasthan",pincode:"302029"})).address;
const place=async()=>{const c=await call(C,"POST","checkout",{source:"BUY_NOW",items:[{id:"round-cake-base",size:'5"',colour:"gold",qty:50}]});const id=c.checkout.id;await call(C,"POST",`checkout/${id}/address`,{addressId:ad.id});const r=await call(C,"POST",`checkout/${id}/cod`,{});await W(700);return db.order.findUnique({where:{number:r.number}})};
const run=async(label,paid)=>{console.log("==",label);const o=await place();show("placed");
 if(paid)await db.order.update({where:{id:o.id},data:{status:"CONFIRMED",paymentStatus:"PAID",freightStatus:"FINAL"}});else await db.order.update({where:{id:o.id},data:{freightStatus:"FINAL"}});
 if(paid){const{orderMail}=await import("./src/orderMails.js");const m=await orderMail("order_confirmed",await db.order.findUnique({where:{id:o.id},include:{items:true}}),{inline:true});fs.writeFileSync(out+"/paid.html",m.html);console.log(m.text)}
 for(const[s,d]of[["IN_PROGRESS"],["DISPATCHED"],["IN_TRANSIT",{carrier:"Sample Courier",number:"TRK123",url:"https://example.com/TRK123",expectedDeliveryAt:"2026-12-24"}],["DELIVERED"]]){const r=await call(A,"POST",`admin/orders/${o.id}/stage`,{stage:s,dispatch:d});await W(200);console.log("  ",r.message);show("  "+s)}return o};
await run("all on, pay on delivery",false);await run("all on, already paid",true);
await call(A,"PUT","admin/settings/emails",Object.fromEntries(Object.keys(base).map(k=>[k,false])));await run("all off",false);
await call(A,"PUT","admin/settings/emails",base);
for(const t of["order_confirmed","order_in_progress","order_out_for_delivery","order_delivered"]){const p=await call(A,"GET",`admin/settings-emails/${t}/preview`);console.log(t,p.subject,/per piece/i.test(p.html)?"PER PIECE!":"")}
await call(A,"POST","admin/settings-emails/order_confirmed/test",{to:"x@example.test"});await W(300);show("test copy");
await call(A,"GET","admin/settings-emails/constructor/preview");await call(C,"GET","admin/settings-emails/order_confirmed/preview");
await db.$disconnect();process.exit();
