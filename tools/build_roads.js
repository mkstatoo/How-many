#!/usr/bin/env node
// ساخت roads-mashhad.json (فشرده) از GeoJSON معابر شهری (OSM/Geofabrik: LineString با fclass, name, bridge, tunnel).
//   node tools/build_roads.js wayofMashhad.json roads-mashhad.json [south,north,west,east]
// خروجی برای دو کار است: (۱) zones.js: معابر به‌عنوان مرز محدوده‌ی انتخاب، (۲) جست‌وجوی آدرس (نام معابر).
"use strict";
const fs = require("fs");
const [,, inp, out, bb] = process.argv;
if(!inp || !out){ console.error("usage: node tools/build_roads.js in.geojson out.json [south,north,west,east]"); process.exit(1); }
const B = (bb||"36.05,36.55,59.30,59.90").split(",").map(Number), [S,N,W,E] = B;     // کمی بزرگ‌تر از bounds اپ (حاشیه‌ی شعاع جست‌وجو)
const Q = 1e5;                                                                      // واحد مختصات: ۱e-۵ درجه (≈ ۱ متر)
const LNG0 = Math.round(W*Q), LAT0 = Math.round(S*Q);
// کلاس‌های مانع: همه‌ی خیابان‌های شریانی و لینک‌هایشان. پله، مسیر پیاده و جاده‌ی خاکی مانع نیستند.
const CLS = {motorway:0,motorway_link:0,trunk:0,trunk_link:0,primary:1,primary_link:1,secondary:2,secondary_link:2,tertiary:3,tertiary_link:3};
const gj = JSON.parse(fs.readFileSync(inp,"utf8"));
const names = [""], nameId = new Map();
const nid = s => { s = (s||"").trim().replace(/\s+/g," "); if(!s) return 0; if(!nameId.has(s)){ nameId.set(s,names.length); names.push(s); } return nameId.get(s); };
// Douglas–Peucker روی مختصات متری محلی (تلورانس ۲٫۵ متر)
const KX = 111320*Math.cos(36.3*Math.PI/180), KY = 110570;
function dp(pts, eps){
  if(pts.length<3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length-1] = 1; const st = [[0,pts.length-1]];
  while(st.length){
    const [a,b] = st.pop(); let md = 0, mi = -1; const ax = pts[a][0]*KX, ay = pts[a][1]*KY, bx = pts[b][0]*KX, by = pts[b][1]*KY, dx = bx-ax, dy = by-ay, L2 = dx*dx+dy*dy;
    for(let i=a+1;i<b;i++){
      const px = pts[i][0]*KX-ax, py = pts[i][1]*KY-ay, t = L2 ? Math.max(0,Math.min(1,(px*dx+py*dy)/L2)) : 0, ex = px-t*dx, ey = py-t*dy, d = Math.hypot(ex,ey);
      if(d>md){ md = d; mi = i; }
    }
    if(md>eps && mi>0){ keep[mi] = 1; st.push([a,mi],[mi,b]); }
  }
  return pts.filter((_,i)=>keep[i]);
}
const lines = []; let nIn = 0, nVertIn = 0, nVertOut = 0;
for(const f of gj.features){
  const p = f.properties||{}, c = CLS[p.fclass]; if(c===undefined || !f.geometry || f.geometry.type!=="LineString") continue;
  nIn++; let co = f.geometry.coordinates; nVertIn += co.length;
  if(!co.some(([x,y])=>x>=W&&x<=E&&y>=S&&y<=N)) continue;                           // کاملاً بیرون از محدوده
  co = dp(co,2.5); if(co.length<2) continue;
  const flags = (p.bridge==="T"?1:0) | (p.tunnel==="T"?2:0);
  const row = [c, flags, nid(p.name)]; let px = 0, py = 0;
  co.forEach(([x,y],i)=>{ const ix = Math.round(x*Q)-LNG0, iy = Math.round(y*Q)-LAT0; row.push(i? ix-px : ix, i? iy-py : iy); px = ix; py = iy; });
  nVertOut += co.length; lines.push(row);
}
const o = {v:1, q:Q, lng0:LNG0, lat0:LAT0, bounds:{south:S,north:N,west:W,east:E}, classes:["motorway/trunk","primary","secondary","tertiary"], names, lines};
fs.writeFileSync(out, JSON.stringify(o));
console.log(`lines ${lines.length}/${nIn} | vertices ${nVertIn} → ${nVertOut} | names ${names.length-1} | ${(fs.statSync(out).size/1024).toFixed(0)} KB`);
