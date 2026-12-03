#!/usr/bin/env node
// ساخت places-mashhad.json: فهرست محله‌ها و معابر فرعی برای جست‌وجوی آدرس.
//   node tools/build_places.js places-mashhad.json listings.xlsx [rent.xlsx ...]
// منبع: ستون «عنوان‌های kt-info-row__title» آگهی‌ها («۳ روز پیش در مشهد، جاهد شهر، خ محمدیه سیزدهم») و مختصات همان آگهی.
// خروجی فقط نام + مرکز (میانه‌ی مختصات) + تعداد است؛ عنوان، لینک و قیمت آگهی‌ها در آن نیست.
"use strict";
const fs = require("fs"), path = require("path");
const [,, out, ...inputs] = process.argv;
if(!out || !inputs.length){ console.error("usage: node tools/build_places.js out.json listings.xlsx [more.xlsx ...]"); process.exit(1); }
const XLSX = require(path.join(__dirname,"..","vendor","xlsx.full.min.js"));
const B = {south:36.10, north:36.50, west:59.35, east:59.85};
const clean = s => String(s==null?"":s).replace(/[‌‏‎]/g," ").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\s+/g," ").trim();
const med = a => { a = [...a].sort((x,y)=>x-y); const n = a.length; return n%2 ? a[(n-1)/2] : (a[n/2-1]+a[n/2])/2; };
const pct = (a,p) => { a = [...a].sort((x,y)=>x-y); return a[Math.min(a.length-1, Math.max(0, Math.round((a.length-1)*p)))]; };
const GENERIC = /BRT|مسیر ویژه|خط یک|بزرگراه|آزادراه|کنارگذر/i;                      // نام‌های کلی که به یک محل مشخص اشاره نمی‌کنند (بزرگراه‌ها از فایل معابر می‌آیند)
const hoods = new Map(), streets = new Map(); let nRows = 0, nUsed = 0;
for(const f of inputs){
  const wb = XLSX.read(fs.readFileSync(f),{type:"buffer"}), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:null,raw:true});
  if(!rows.length) continue;
  const keys = Object.keys(rows[0]), kT = keys.find(k=>k.includes("kt-info-row__title")), kLat = keys.find(k=>clean(k).toLowerCase()==="latitude"), kLng = keys.find(k=>clean(k).toLowerCase()==="longitude");
  if(!kT || !kLat || !kLng){ console.error("ستون لازم در", path.basename(f), "نیست؛ رد شد."); continue; }
  for(const r of rows){
    nRows++; const t = r[kT], la = Number(r[kLat]), ln = Number(r[kLng]);
    if(!t || r[kLat]==null || r[kLat]==="" || !isFinite(la) || !isFinite(ln) || la<B.south || la>B.north || ln<B.west || ln>B.east) continue;
    const m = String(t).match(/\sدر\s+مشهد[،,]?\s*(.+)$/); if(!m) continue;
    const segs = m[1].split(/[،,]/).map(clean).filter(Boolean); if(!segs.length || segs.length>3) continue;
    const hood = segs[0], street = segs.length>=2 ? segs[1] : null; nUsed++;
    if(!hoods.has(hood)) hoods.set(hood,{la:[],ln:[]}); hoods.get(hood).la.push(la); hoods.get(hood).ln.push(ln);
    if(street && !GENERIC.test(street) && street!==hood){ const k = hood+"\u0001"+street; if(!streets.has(k)) streets.set(k,{hood,street,la:[],ln:[]}); streets.get(k).la.push(la); streets.get(k).ln.push(ln); }
  }
}
const hoodList = [...hoods].filter(([,v])=>v.la.length>=3).sort((a,b)=>b[1].la.length-a[1].la.length);
const hoodIdx = new Map(hoodList.map(([n],i)=>[n,i]));
const r4 = x => Math.round(x*1e4)/1e4;
const H = hoodList.map(([n,v])=>[n, r4(med(v.la)), r4(med(v.ln)), v.la.length, r4(pct(v.la,.1)), r4(pct(v.ln,.1)), r4(pct(v.la,.9)), r4(pct(v.ln,.9))]);
// معبر فرعی: اگر دو آگهی یا بیشتر دارد، یا اسمش نشان می‌دهد معبر واقعی است (خ/بلوار/میدان/کوچه…). مختصات = میانه‌ی آگهی‌ها (حتی اگر مختصات خود آگهی تقریبی باشد، نقطه به همان محل نزدیک است)
const REAL = /^(خ|خیابان|بلوار|بولوار|میدان|کوچه|ک|فرعی|چهارراه|بن\s*بست)\s/;
const S = [...streets.values()].filter(v=>hoodIdx.has(v.hood) && (v.la.length>=2 || REAL.test(v.street)))
  .map(v=>[v.street, hoodIdx.get(v.hood), r4(med(v.la)), r4(med(v.ln)), v.la.length]).sort((a,b)=>b[4]-a[4]);
fs.writeFileSync(out, JSON.stringify({v:1, built:new Date().toISOString().slice(0,10), hoods:H, streets:S}));
console.log(`rows ${nRows} (used ${nUsed}) | hoods ${H.length} | streets ${S.length} of ${streets.size} | ${(fs.statSync(out).size/1024).toFixed(0)} KB`);
