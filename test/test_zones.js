// تست ناحیه‌ی محصور بین معابر روی شبکه‌ی مصنوعی: node test/test_zones.js
"use strict";
const Zones = require("../zones.js");
let fails = 0; const ok = (c,m)=>{ if(c) console.log("  ✓",m); else { console.log("  ✗",m); fails++; } };
const Q = 1e5, LNG0 = Math.round(59.30*Q), LAT0 = Math.round(36.05*Q);
// polylines به متر (مبدأ ۳۶٫۳۰، ۵۹٫۵۵) → ساختار فشرده‌ی roads-mashhad.json
function mkRoads(lines){
  return {q:Q, lng0:LNG0, lat0:LAT0, names:["", "A"], lines: lines.map(({pts,cls=3,flags=0})=>{
    const row=[cls,flags,0]; let px=0, py=0;
    pts.forEach(([x,y],i)=>{ const ix=Math.round((Zones.LNG0+x/Zones.KX)*Q)-LNG0, iy=Math.round((Zones.LAT0+y/Zones.KY)*Q)-LAT0; row.push(i?ix-px:ix, i?iy-py:iy); px=ix; py=iy; });
    return row; })};
}
const toLL = (x,y)=>[Zones.LAT0+y/Zones.KY, Zones.LNG0+x/Zones.KX];
const grid = (extra=[])=>{ const L=[]; for(const v of [-1000,0,1000,2000]){ L.push({pts:[[v,-1000],[v,2000]]}); L.push({pts:[[-1000,v],[2000,v]]}); } return mkRoads(L.concat(extra)); };
const region = (Z,x,y,o)=>{ const [la,ln]=toLL(x,y); return Z.region(la,ln,Object.assign({radiusM:1800},o)); };

console.log("بلوک بین چهار معبر (۱۰۰۰×۱۰۰۰ متر)");
{ const Z = Zones.create(grid()), R = region(Z,500,500);
  ok(R.hasXY(300,700) && R.hasXY(900,100),"نقطه‌های داخل بلوک در ناحیه‌اند");
  ok(!R.hasXY(1500,500) && !R.hasXY(500,1500) && !R.hasXY(-500,500),"بلوک‌های همسایه بیرون‌اند");
  ok(R.areaKm2>0.85 && R.areaKm2<1.0,"مساحت ≈ ۱ کیلومتر مربع ("+R.areaKm2.toFixed(2)+")");
  ok(!R.onRoad,"کلیک داخل بلوک روی معبر نیست"); }

console.log("کلیک روی خود معبر");
{ const Z = Zones.create(grid()), R = region(Z,1000,500);
  ok(R.onRoad,"onRoad تشخیص داده می‌شود");
  ok(R.hasXY(500,500) && R.hasXY(1500,500),"دو سوی معبر در ناحیه‌اند");
  ok(!R.hasXY(500,1500) && !R.hasXY(1500,1500),"بلوک‌های بالایی بیرون‌اند"); }

console.log("شکاف و نشت");
{ const mk = gap => mkRoads([{pts:[[500,-1000],[500,500-gap/2]]},{pts:[[500,500+gap/2],[500,2000]]},{pts:[[-1000,0],[2000,0]]},{pts:[[-1000,1000],[2000,1000]]},{pts:[[-1000,-1000],[-1000,2000]]},{pts:[[2000,-1000],[2000,2000]]}]);
  let R = region(Zones.create(mk(20)),250,500);
  ok(!R.hasXY(750,500),"شکاف ۲۰ متری محل اتصال بسته می‌ماند (نشت نمی‌کند)");
  R = region(Zones.create(mk(100)),250,500);
  ok(R.hasXY(750,500),"شکاف ۱۰۰ متری واقعاً باز است و عبور می‌دهد (شاهد: آزمون حساس است)"); }

console.log("تونل و پل");
{ const wall = f => grid([{pts:[[500,0],[500,1000]],flags:f}]);
  ok(region(Zones.create(wall(0)),250,500).hasXY(750,500)===false,"معبر عادی مانع است");
  ok(region(Zones.create(wall(2)),250,500).hasXY(750,500)===true,"تونل مانع نیست");
  ok(region(Zones.create(wall(1),{bridges:true}),250,500).hasXY(750,500)===false,"پل: مانع (پیش‌فرض)");
  ok(region(Zones.create(wall(1),{bridges:false}),250,500).hasXY(750,500)===true,"پل: با bridges:false مانع نیست"); }

console.log("کلاس معبر");
{ const Z = Zones.create(grid([{pts:[[500,0],[500,1000]],cls:3}]),{maxClass:2});
  ok(region(Z,250,500).hasXY(750,500)===true,"با maxClass=2 معبر کلاس ۳ مانع نیست"); }

console.log("شعاع و کارایی");
{ const Z = Zones.create(mkRoads([{pts:[[-5000,-5000],[-5000,-4000]]}])), R = region(Z,0,0,{radiusM:600});   // بدون مانع: ناحیه = دیسک
  ok(R.hasXY(500,0) && !R.hasXY(700,0),"ناحیه از شعاع بیرون نمی‌رود");
  ok(Math.abs(R.diskFrac-1)<0.02,"بدون مانع، ناحیه = کل دیسک");
  const t=Date.now(); for(let i=0;i<20;i++) region(Zones.create(grid()),500,500); ok((Date.now()-t)/20<150,"ساخت موتور + ناحیه کمتر از ۱۵۰ میلی‌ثانیه ("+Math.round((Date.now()-t)/20)+")"); }

console.log(fails ? "\n"+fails+" آزمون ناموفق" : "\nهمه‌ی آزمون‌ها گذشتند"); process.exit(fails?1:0);
