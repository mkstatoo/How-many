/*
 * جست‌وجوی آدرس بدون سرویس بیرونی: نام معابر شریانی (roads-mashhad.json + هندسه‌شان)، محله‌ها و معابر فرعی (places-mashhad.json).
 * هم در مرورگر (window.GeoSearch) و هم در Node.
 *
 *   const G = GeoSearch.create({zones: Z, roads, places});
 *   G.search("بلوار وکیل آباد", 8)   → [{kind:"road"|"hood"|"street"|"cross", label, sub, lat, lng, bounds?:[[s,w],[n,e]]}]
 *   G.search("وکیل آباد و فردوسی")   → اگر دو معبر نزدیک هم باشند، «تقاطع» هم پیشنهاد می‌شود
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const TYPES = new Set(['بلوار', 'خیابان', 'میدان', 'کوچه', 'بزرگراه', 'چهارراه', 'محله', 'فلکه', 'جاده', 'شهرک', 'آزادراه', 'بن', 'بست']);
  /** هم‌ارزی نوشتاری: ارقام فارسی/عربی، ی/ک عربی، نیم‌فاصله، اعراب، «بولوار»، «خ»، «ک» */
  function norm(s) {
    s = String(s == null ? '' : s).replace(/[۰-۹]/g, c => FA.indexOf(c)).replace(/[٠-٩]/g, c => AR.indexOf(c))
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[آأإ]/g, 'ا').replace(/[ً-ٰٟـ]/g, '').replace(/[‌‏‎]/g, ' ')
      .replace(/[()\[\]{}\-–—_.,;:'"«»/\\]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    return s.split(' ').map(t => t === 'بولوار' ? 'بلوار' : (t === 'خ' ? 'خیابان' : (t === 'ک' ? 'کوچه' : t))).join(' ');
  }
  const core = toks => toks.filter(t => !TYPES.has(t));

  function create(src) {
    const Z = src.zones, roads = src.roads, places = src.places;
    const E = [];                                                                   // مدخل‌های جست‌وجو
    const mid = pts => pts[pts.length >> 1];
    const hoods = places ? places.hoods.map(h => ({ name: h[0], lat: h[1], lng: h[2], n: h[3], b: [[h[4], h[5]], [h[6], h[7]]] })) : [];
    const CENTER = [36.29, 59.60], central = (lat, lng) => 1.4 * Math.exp(-Math.hypot((lat - CENTER[0]) * 110.57, (lng - CENTER[1]) * 89.7) / 12);   // معبر نزدیک مرکز شهر کمی ارجح
    const nearestHood = (lat, lng) => { let best = null, bd = 1e9; for (const h of hoods) { const d = Math.hypot((h.lat - lat) * 110570, (h.lng - lng) * 89700); if (d < bd) { bd = d; best = h; } } return bd < 3500 ? best : null; };

    // --- ۱) معابر شریانی: هم‌نام‌ها را به خوشه‌های مکانی (فاصله‌ی حداکثر ۳۰۰ متر) تقسیم می‌کنیم
    if (Z && roads) {
      const byName = new Map();
      Z.lines.forEach((l, i) => { if (!l.name) return; (byName.get(l.name) || byName.set(l.name, []).get(l.name)).push(i); });
      const CL = 300;
      for (const [nameId, idxs] of byName) {
        const parent = idxs.map((_, k) => k), find = k => { while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; } return k; };
        const cellOf = new Map();
        idxs.forEach((li, k) => { for (const p of Z.lines[li].pts) { const key = Math.floor(p[0] / CL) + ',' + Math.floor(p[1] / CL); (cellOf.get(key) || cellOf.set(key, []).get(key)).push([k, p]); } });
        for (const [key, arr] of cellOf) {
          const [cx, cy] = key.split(',').map(Number);
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const nb = cellOf.get((cx + dx) + ',' + (cy + dy)); if (!nb) continue;
            for (const [k1, p1] of arr) for (const [k2, p2] of nb) if (k1 !== k2 && find(k1) !== find(k2) && Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) <= CL) parent[find(k1)] = find(k2);
          }
        }
        const groups = new Map(); idxs.forEach((li, k) => { const r = find(k); (groups.get(r) || groups.set(r, []).get(r)).push(li); });
        const clusters = [...groups.values()].map(lis => {
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, len = 0, sx = 0, sy = 0, np = 0, cls = 9;
          for (const li of lis) { const L = Z.lines[li]; cls = Math.min(cls, L.cls);
            L.pts.forEach((p, i) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); sx += p[0]; sy += p[1]; np++; if (i) len += Math.hypot(p[0] - L.pts[i - 1][0], p[1] - L.pts[i - 1][1]); }); }
          const cx = sx / np, cy = sy / np; let bp = null, bd = 1e18;                  // نقطه‌ی نمایندگی: نزدیک‌ترین رأس به مرکز (روی خود معبر)
          for (const li of lis) for (const p of Z.lines[li].pts) { const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; if (d < bd) { bd = d; bp = p; } }
          return { lis, lenKm: len / 1000, bp, bounds: [[Z.toLat(y0), Z.toLng(x0)], [Z.toLat(y1), Z.toLng(x1)]], cls };
        });
        const label = roads.names[nameId], same = clusters.length > 1;
        for (const c of clusters) {
          const lat = Z.toLat(c.bp[1]), lng = Z.toLng(c.bp[0]), h = same ? nearestHood(lat, lng) : null;
          E.push({ kind: 'road', label, tk: norm(label).split(' '), lat, lng, bounds: c.bounds, w: 3 + Math.log(1 + c.lenKm) - c.cls * 0.15 + central(lat, lng), lenKm: c.lenKm, lis: c.lis, same, hint: h ? 'نزدیک محله‌ی ' + h.name : '' });
        }
      }
    }
    // --- ۲) محله‌ها و ۳) معابر فرعی
    for (const h of hoods) E.push({ kind: 'hood', label: h.name, tk: norm(h.name).split(' '), lat: h.lat, lng: h.lng, w: 2.6 + Math.log(1 + h.n) * 0.25, n: h.n,
      bounds: [[h.b[0][0] - 0.0008, h.b[0][1] - 0.001], [h.b[1][0] + 0.0008, h.b[1][1] + 0.001]] });
    if (places) {
      const roadKeys = E.filter(e => e.kind === 'road').map(e => ({ k: core(e.tk).join(' '), lat: e.lat, lng: e.lng }));
      for (const s of places.streets) {
        const tk = norm(s[0]).split(' '), key = core(tk).join(' '), lat = s[2], lng = s[3];
        if (roadKeys.some(r => r.k === key && Math.hypot((r.lat - lat) * 110570, (r.lng - lng) * 89700) < 600)) continue;   // معبر شریانی همنام در همان نزدیکی: همان را نشان بده
        E.push({ kind: 'street', label: s[0], tk, lat, lng, w: 1.2 + Math.log(1 + s[4]) * 0.3, hint: places.hoods[s[1]] ? 'محله‌ی ' + places.hoods[s[1]][0] : '' });
      }
    }
    E.forEach(e => { e.core = core(e.tk); e.ck = e.core.join(' '); });
    // اگر چند معبر هم‌نام هست و محله‌ای نزدیکشان نیست: نزدیک‌ترین معبر دیگر (فقط برای نتایجی که نمایش داده می‌شود محاسبه می‌شود)
    const hintFor = e => {
      if (e.hint || e.kind !== 'road' || !e.same || !Z) return e.hint || '';
      const x = Z.toX(e.lng), y = Z.toY(e.lat); let best = 2000, name = '';
      Z.lines.forEach((L, i) => { if (!L.name || e.lis.includes(i)) return; for (const p of L.pts) { const d = Math.abs(p[0] - x) + Math.abs(p[1] - y); if (d < best * 1.3 && Math.hypot(p[0] - x, p[1] - y) < best) { best = Math.hypot(p[0] - x, p[1] - y); name = roads.names[L.name]; } } });
      return name && name !== e.label ? 'نزدیک ' + name : '';
    };

    function score(e, qt) {
      const qc = core(qt), cq = qc.length ? qc : qt, ec = e.core.length ? e.core : e.tk;
      let hit = 0, pos = 0;
      for (const t of cq) {
        let found = false;
        for (let i = 0; i < ec.length; i++) { const w = ec[i]; if (/^\d+$/.test(t) ? w === t : w.startsWith(t)) { found = true; if (w === t) hit += 1.2; else hit += 0.6; pos += i === 0 ? 0.3 : 0; break; } }
        if (!found) return -1;                                                      // همه‌ی کلمه‌ها باید پیدا شوند (ترتیب مهم نیست)
      }
      let s = e.w + hit * 2 + pos - Math.max(0, ec.length - cq.length) * 0.6;
      if (cq.join(' ') === ec.join(' ')) s += 4;                                    // تطابق کامل
      const qType = qt.find(t => TYPES.has(t)); if (qType && e.tk.includes(qType)) s += 1.5;
      if (qType === 'محله' && e.kind === 'hood') s += 2;
      return s;
    }
    // نزدیک‌ترین فاصله‌ی دو معبر: رأس‌های هر طرف تا پاره‌خط‌های طرف دیگر (پس از ساده‌سازی هندسه، رأس‌ها ممکن است صدها متر از هم دور باشند)
    const segPt = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0; return [a[0] + t * dx, a[1] + t * dy]; };
    const polys = e => e.lis.map(li => Z.lines[li].pts);
    const minDist = (A, B) => {
      let best = 1e18, pa = null, pb = null;
      const scan = (P, Q, swap) => { for (const pl of P) for (const p of pl) for (const ql of Q) for (let k = 0; k + 1 < ql.length; k++) {
        const c = segPt(p, ql[k], ql[k + 1]), d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (d < best) { best = d; pa = swap ? c : p; pb = swap ? p : c; } } };
      scan(A, B, false); scan(B, A, true); return { d: Math.sqrt(best), pa, pb };
    };
    const ptsOf = e => polys(e);

    function search(q, limit) {
      limit = limit || 8; const nq = norm(q); if (!nq) return [];
      const out = [];
      // تقاطع: «الف و ب» / «الف با ب» / «الف ب» (بدون جداکننده)
      const stripX = t => t.replace(/(^|\s)(تقاطع|چهارراه)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
      const topRoads = p => { const qt = p.split(' '); return E.filter(e => e.kind === 'road').map(e => [score(e, qt), e]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).slice(0, 10).map(x => x[1]); };
      const farApart = (a, b) => { const dy = Math.max(0, Math.max(a.bounds[0][0], b.bounds[0][0]) - Math.min(a.bounds[1][0], b.bounds[1][0])) * 110570, dx = Math.max(0, Math.max(a.bounds[0][1], b.bounds[0][1]) - Math.min(a.bounds[1][1], b.bounds[1][1])) * 89700; return Math.hypot(dx, dy) > 350; };
      const crossOf = (pa, pb) => {
        if (!pa || !pb) return null; const A = topRoads(pa), B = topRoads(pb); let best = null;
        for (const a of A) for (const b of B) { if (a === b || a.label === b.label || farApart(a, b)) continue; const m = minDist(ptsOf(a), ptsOf(b)); if (m.d <= 350 && (!best || m.d < best.m.d)) best = { a, b, m }; }
        return best && { kind: 'cross', label: 'تقاطع ' + best.a.label + ' و ' + best.b.label, sub: 'تقاطع', lat: Z.toLat((best.m.pa[1] + best.m.pb[1]) / 2), lng: Z.toLng((best.m.pa[0] + best.m.pb[0]) / 2), z: 17 };
      };
      const qt = stripX(nq).split(' ').filter(Boolean);
      if (!qt.length) return out;
      const find = toks => { const h = []; for (const e of E) { const sc = score(e, toks); if (sc >= 0) h.push([sc, e]); } return h.sort((a, b) => b[0] - a[0] || a[1].label.length - b[1].label.length); };
      const push = (hits, cap) => {
        const seen = new Set(out.map(o => o.kind + '|' + o.label + '|' + (o.hint || '')));
        let n = 0;
        for (const [, e] of hits) {
          const hint = hintFor(e), key = e.kind + '|' + e.label + '|' + (e.hint || hint || ''); if (seen.has(key)) continue; seen.add(key);
          out.push({ kind: e.kind, label: e.label, lat: e.lat, lng: e.lng, bounds: e.bounds, z: e.kind === 'street' ? 17 : undefined, hint: e.hint || hint,
            sub: e.kind === 'road' ? (e.lenKm >= 0.1 ? Math.round(e.lenKm * 10) / 10 + ' کیلومتر' : 'معبر') + (hint ? ' · ' + hint : '') : e.kind === 'hood' ? 'محله' : (e.hint || 'معبر') });
          if (++n >= cap || out.length >= limit) break;
        }
      };
      const hits = find(qt);
      // ۱) دو نام صریح («الف و ب»، «الف / ب»، «تقاطع الف و ب»): تقاطع؛ اگر نبود، نتیجه‌ی هر نام جدا
      let parts = Z ? String(q).split(/\s+(?:و|با|تقاطع|و تقاطع)\s+|\s*[\/،,|]\s*/).map(t => stripX(norm(t))).filter(Boolean) : [];
      if (Z && parts.length === 2) {
        const x = crossOf(parts[0], parts[1]); if (x) out.push(x);
        push(find(parts[0].split(' ')), 3); push(find(parts[1].split(' ')), 3);
        return out.slice(0, limit);
      }
      // ۲) نتیجه‌ی مستقیم دارد: همان
      if (hits.length) { push(hits, limit); return out.slice(0, limit); }
      // ۳) هیچ نتیجه‌ای نیست: شاید دو معبر پشت هم نوشته شده («وکیل آباد فردوسی»): تقاطع؛ وگرنه کوتاه‌ترین پیشوند کلمه‌ها که چیزی پیدا کند
      if (Z && qt.length >= 2 && qt.length <= 6) for (let i = 1; i < qt.length; i++) { const x = crossOf(qt.slice(0, i).join(' '), qt.slice(i).join(' ')); if (x) { out.push(x); return out.slice(0, limit); } }
      for (let n = qt.length - 1; n >= 1; n--) { const h = find(qt.slice(0, n)); if (h.length) { push(h, limit); break; } }
      return out.slice(0, limit);
    }
    return { search, size: E.length, norm };
  }
  return { create, norm };
});
