// تست ادغام بدون تکرار داده‌ی فروش: node test/test_sale.js [listings.xlsx]
"use strict";
const fs = require("fs"), path = require("path");
const XLSX = require("../vendor/xlsx.full.min.js"), LC = require("../listings-core.js"), RC = require("../rent-core.js");
const C = {bounds:{south:36.10,north:36.50,west:59.35,east:59.85}, maxPriceMismatch:0.03};
let fails = 0; const ok = (c,m)=>{ if(c) console.log("  ✓",m); else { console.log("  ✗",m); fails++; } };
const merge = (a,b)=>RC.mergeRows(a,b,rows=>LC.idForRows(rows));

console.log("توکن لینک");
const T = LC.tokenOf;
ok(T("https://divar.ir/v/slug-a/gaBnfk6f")==="gaBnfk6f","لینک معمولی");
ok(T("//divar.ir/v/اسلاگ-دیگر/gaBnfk6f")==="gaBnfk6f","اسلاگ و پیشوند دیگر، توکن یکسان");
ok(T("https://divar.ir/v/x/gaBnfk6f/")==="gaBnfk6f" && T("https://divar.ir/v/x/gaBnfk6f?a=1#h")==="gaBnfk6f","اسلش پایانی، query و hash");
ok(T("")===null && T(null)===null && T("   ")===null,"خالی");

const mk = (tok, extra)=>Object.assign({"شناسه":"ad_1", URL:"https://divar.ir/v/s/"+tok, "عنوان":"آپارتمان "+tok, "اطلاعات":"۸۰ | ۱۴۰۵ | ۲ | آسانسور | پارکینگ", "قیمت":"۱۰,۰۰۰,۰۰۰,۰۰۰ تومان | ۱۲۵,۰۰۰,۰۰۰ تومان", latitude:36.30, longitude:59.60}, extra||{});
const A = ["a1","a2","a3","a4"].map(t=>mk(t)), B = ["a3","a4","a5","a6"].map(t=>mk(t));

console.log("ادغام");
{ const m = merge(A,B);
  ok(m.report.added===2 && m.report.dupExisting===2 && m.rows.length===6,"۲ جدید، ۲ تکراری، مجموع ۶");
  ok(m.rows.slice(0,4).every((r,i)=>r===A[i]),"ردیف‌های فعلی دست‌نخورده و به ترتیب");
  ok(merge(m.rows,B).report.added===0,"ادغام دوباره‌ی همان فایل چیزی اضافه نمی‌کند"); }
{ const m = merge(A,[mk("a1",{URL:"//divar.ir/v/اسلاگ-عوض-شد/a1"})]);
  ok(m.report.added===0,"همان آگهی با اسلاگ دیگر تکراری است"); }
{ const m = merge(A,[mk("n1",{"شناسه":"ad_1"}),mk("n2",{"شناسه":"ad_1"})]);
  ok(m.report.added===2,"ستون «شناسه» (ad_N) برای تشخیص تکراری استفاده نمی‌شود"); }
{ const m = merge(A,[mk("z1"),mk("z1"),mk("z2")]);
  ok(m.report.added===2 && m.report.inFileDup===1,"تکراری داخل خود فایل"); }
{ const x = mk("q1"); delete x.URL; const m = merge(A,[x,Object.assign({},x)]);
  ok(m.report.added===2,"ردیف بدون لینک همیشه جدید است"); }
{ const m = merge(A,[mk("c1",{"ستون تازه":"x"})]);
  ok(m.headers.includes("ستون تازه") && m.rows[4]["ستون تازه"]==="x","ستون جدید فایل به سرستون‌ها اضافه می‌شود"); }
{ const m = merge([],B); ok(m.rows.length===4 && m.report.added===4,"داده‌ی فعلی خالی = همه جدید"); }

console.log("ستون‌های لازم");
ok(LC.missingColumns(A).length===0,"فایل کامل");
{ const r = A.map(x=>{ const y=Object.assign({},x); delete y["قیمت"]; delete y.latitude; return y; });
  ok(LC.missingColumns(r).join()==="قیمت,latitude","ستون کم‌شده نام برده می‌شود"); }
ok(LC.missingColumns([]).length===4,"فایل بدون ردیف");

console.log("گزارش قابل استفاده");
{ const m = merge(A,B), before = LC.buildListings(A,C).stats.ok, after = LC.buildListings(m.rows,C).stats.ok;
  ok(before===4 && after===6,"قابل استفاده ۴ ← ۶"); }

console.log("رفت‌وبرگشت xlsx");
{ const m = merge(A,B), hdr = m.headers, wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(m.rows,{header:hdr}), "Sheet1");
  const back = XLSX.read(XLSX.write(wb,{type:"buffer",bookType:"xlsx"}),{type:"buffer"});
  const rows = XLSX.utils.sheet_to_json(back.Sheets[back.SheetNames[0]],{defval:null,raw:true});
  ok(rows.length===6 && LC.buildListings(rows,C).stats.ok===6 && merge(rows,B).report.added===0,"ذخیره و خواندن دوباره سالم است"); }

if(process.argv[2]){
  const f = process.argv[2]; console.log("فایل واقعی:",path.basename(f));
  const wb = XLSX.read(fs.readFileSync(f),{type:"buffer"}), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:null,raw:true});
  const full = LC.buildListings(rows,C).stats.ok, half = rows.slice(0, Math.floor(rows.length*0.6)), rest = rows.slice(Math.floor(rows.length*0.4));
  const t0 = Date.now(), m = merge(half, rest);
  const tokens = new Set(rows.map(r=>LC.tokenOf(r.URL)));
  const halfTok = new Set(half.map(r=>LC.tokenOf(r.URL)));
  const have = new Set(m.rows.map(r=>LC.tokenOf(r.URL))), added = m.rows.slice(half.length), addedTok = added.map(r=>LC.tokenOf(r.URL));
  ok(have.size===tokens.size,"اجتماع دو نیمه‌ی هم‌پوشان همه‌ی توکن‌های یکتا را دارد ("+have.size+")");
  ok(new Set(addedTok).size===addedTok.length && addedTok.every(t=>!halfTok.has(t)),"ردیف‌های اضافه‌شده نه با داده‌ی فعلی هم‌توکن‌اند نه با همدیگر");
  ok(m.rows.slice(0,half.length).every((r,i)=>r===half[i]),"ردیف‌های فعلی (حتی با توکن تکراریِ از قبل) دست نخورده‌اند");
  ok(merge(m.rows,rows).report.added===0,"ادغام دوباره با کل فایل چیزی اضافه نمی‌کند");
  console.log("  زمان ادغام:",Date.now()-t0,"ms | قابل استفاده در فایل کامل:",full);
}
console.log(fails ? "\n"+fails+" آزمون ناموفق" : "\nهمه‌ی آزمون‌ها گذشتند"); process.exit(fails?1:0);
