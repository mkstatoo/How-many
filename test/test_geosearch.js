// تست جست‌وجوی آدرس روی معابر و محله‌های واقعی ریپو: node test/test_geosearch.js
"use strict";
const fs = require("fs"), path = require("path"), Zones = require("../zones.js"), GS = require("../geosearch.js");
let fails = 0; const ok = (c,m)=>{ if(c) console.log("  ✓",m); else { console.log("  ✗",m); fails++; } };
const roads = JSON.parse(fs.readFileSync(path.join(__dirname,"..","roads-mashhad.json"),"utf8")), places = JSON.parse(fs.readFileSync(path.join(__dirname,"..","places-mashhad.json"),"utf8"));
const Z = Zones.create(roads), G = GS.create({zones:Z, roads, places});
console.log("هم‌ارزی نوشتاری");
ok(GS.norm("بولوار ۱۲ وكيل آباد")===GS.norm("بلوار 12 وکیل اباد"),"ارقام فارسی، ی/ک عربی، «آ/ا» و «بولوار/بلوار» یکی‌اند");
ok(GS.norm("خ.سناباد")==="خیابان سناباد","«خ.» = خیابان");
const labels = q => G.search(q,8).map(r=>r.label);
console.log("نتایج");
ok(labels("الهیه").some(l=>/الهیه/.test(l)) && G.search("الهیه")[0].kind==="road","«الهیه»: بلوار الهیه اول و محله هم هست");
ok(G.search("الهیه").some(r=>r.kind==="hood"),"محله‌ی الهیه پیشنهاد می‌شود");
ok(JSON.stringify(labels("وکیل آباد"))===JSON.stringify(labels("وکیل اباد")),"املای «آباد/اباد» نتیجه را عوض نمی‌کند");
ok(G.search("محمدیه سیزدهم").some(r=>r.kind==="street" && /محمدیه/.test(r.label)),"معبر فرعی از فهرست آگهی‌ها پیدا می‌شود");
{ const r = G.search("وکیل آباد و دانشجو")[0]; ok(r && r.kind==="cross" && /وکیل آباد/.test(r.label) && /دانشجو/.test(r.label),"تقاطع دو معبر پیدا می‌شود (فاصله‌ی نقطه تا پاره‌خط)"); }
ok(G.search("وکیل آباد").every(r=>r.kind!=="cross"),"نام تکی تقاطع کاذب نمی‌سازد");
ok(G.search("zzzxq").length===0 && G.search("   ").length===0 && G.search("a").length===0,"ورودی بی‌معنی/خالی/یک‌حرفی: بدون نتیجه");
{ const t=process.hrtime.bigint(); for(let i=0;i<20;i++) G.search("بلوار وکیل آباد"); const ms=Number(process.hrtime.bigint()-t)/1e6/20; ok(ms<60,"هر جست‌وجو کمتر از ۶۰ میلی‌ثانیه ("+ms.toFixed(1)+")"); }
for(const r of G.search("هفت تیر",8)) if(!(r.lat>36.1&&r.lat<36.5&&r.lng>59.3&&r.lng<59.9)){ ok(false,"مختصات نتیجه داخل مشهد نیست: "+r.label); }
console.log(fails ? "\n"+fails+" آزمون ناموفق" : "\nهمه‌ی آزمون‌ها گذشتند"); process.exit(fails?1:0);
