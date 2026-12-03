/*
 * محدوده‌ی همگن حول یک نقطه: ناحیه‌ای که با معابر شهری (roads-mashhad.json) محصور شده است.
 * هم در مرورگر (window.Zones) و هم در Node کار می‌کند؛ بدون وابستگی.
 *
 *   const Z = Zones.create(roadsJson);                       // یک‌بار
 *   const R = Z.region(lat, lng, {radiusM: 1000});           // برای هر نقطه‌ی انتخابی
 *   R.has(lat, lng)  → آیا این نقطه داخل همان ناحیه‌ی محصور (و در شعاع) است؟
 *   R.hasXY(xm, ym)  → همین با مختصات متریِ مبدأ (36.30, 59.55) (همان تصویر pricing.js، ضرب در ۱۰۰۰)
 *
 * روش: معابر روی یک شبکه‌ی محلی (پیش‌فرض ۱۲ متر) به‌صورت خط ضخیم مانع می‌شوند و از نقطه‌ی کلیک flood-fill می‌شود.
 * خط‌های ضخیم شده (۳ سلول) شکاف‌های کوچک محل اتصال معابر را می‌بندند تا ناحیه نشت نکند.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Zones = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LAT0 = 36.30, LNG0 = 59.55;
  const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110570;             // متر بر درجه (با pricing.js یکی)
  const toX = lng => (lng - LNG0) * KX, toY = lat => (lat - LAT0) * KY;
  const toLng = x => x / KX + LNG0, toLat = y => y / KY + LAT0;
  const BUCKET = 600;                                                            // متر؛ شبکه‌ی شاخص مکانی پاره‌خط‌ها

  /** roads: خروجی tools/build_roads.js. opt: {bridges:true|false (پل‌ها مانع حساب شوند؟)، minClass} */
  function create(roads, opt) {
    opt = opt || {};
    const useBridges = opt.bridges !== false;                                    // تونل هرگز مانع نیست
    const maxCls = opt.maxClass === undefined ? 3 : opt.maxClass;                // ۳ = تا tertiary
    const q = roads.q, sx0 = [], sy0 = [], sx1 = [], sy1 = [], segLine = [], lines = [];
    roads.lines.forEach((row, li) => {
      const cls = row[0], flags = row[1], name = row[2]; let ix = 0, iy = 0; const pts = [];
      for (let i = 3; i + 1 < row.length; i += 2) {
        ix += row[i]; iy += row[i + 1];
        pts.push([toX((roads.lng0 + ix) / q), toY((roads.lat0 + iy) / q)]);
      }
      lines.push({ cls, flags, name, pts });
      if (cls > maxCls || (flags & 2) || ((flags & 1) && !useBridges)) return;   // مانع نیست
      for (let i = 0; i + 1 < pts.length; i++) { sx0.push(pts[i][0]); sy0.push(pts[i][1]); sx1.push(pts[i + 1][0]); sy1.push(pts[i + 1][1]); segLine.push(li); }
    });
    const nSeg = sx0.length, buckets = new Map(), bk = (bx, by) => (bx + 1000) * 4000 + (by + 1000);
    for (let s = 0; s < nSeg; s++) {
      const x0 = Math.min(sx0[s], sx1[s]), x1 = Math.max(sx0[s], sx1[s]), y0 = Math.min(sy0[s], sy1[s]), y1 = Math.max(sy0[s], sy1[s]);
      for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++)
        for (let by = Math.floor(y0 / BUCKET); by <= Math.floor(y1 / BUCKET); by++) {
          const k = bk(bx, by); let a = buckets.get(k); if (!a) buckets.set(k, a = []); a.push(s);
        }
    }

    function region(lat, lng, o) {
      o = o || {};
      const R = o.radiusM || 1000, cell = o.cellM || 12, cx = toX(lng), cy = toY(lat);
      const half = R + cell * 2, N = Math.ceil(2 * half / cell), ox = cx - half, oy = cy - half;
      const grid = new Uint8Array(N * N);                                         // ۰ آزاد، ۱ مانع، ۲ دیده‌شده (درون ناحیه)
      // --- مانع‌ها
      const seen = new Set();
      for (let bx = Math.floor(ox / BUCKET); bx <= Math.floor((ox + 2 * half) / BUCKET); bx++)
        for (let by = Math.floor(oy / BUCKET); by <= Math.floor((oy + 2 * half) / BUCKET); by++) {
          const arr = buckets.get(bk(bx, by)); if (!arr) continue;
          for (const s of arr) { if (seen.has(s)) continue; seen.add(s); stamp(s); }
        }
      function stamp(s) {
        let ax = (sx0[s] - ox) / cell, ay = (sy0[s] - oy) / cell, bx = (sx1[s] - ox) / cell, by = (sy1[s] - oy) / cell;
        const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(len * 2));
        for (let t = 0; t <= steps; t++) {
          const u = Math.floor(ax + (bx - ax) * t / steps), v = Math.floor(ay + (by - ay) * t / steps);
          for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) {
            if (du && dv) continue;                                                // ضربدری (+) نه مربع: خط ضخامت ≈ ۳ سلول
            const a = u + du, b = v + dv; if (a >= 0 && b >= 0 && a < N && b < N) grid[b * N + a] = 1;
          }
        }
      }
      // --- دیسک شعاع: بیرون آن دیوار است
      const ci = Math.floor((cx - ox) / cell), cj = Math.floor((cy - oy) / cell), R2 = (R / cell) * (R / cell);
      const inDisk = (i, j) => { const dx = i + 0.5 - (cx - ox) / cell, dy = j + 0.5 - (cy - oy) / cell; return dx * dx + dy * dy <= R2; };
      // --- نقطه‌های شروع: اگر روی خود خیابان کلیک شده، دو طرف آن
      let onRoad = grid[cj * N + ci] === 1; const seeds = [];
      if (!onRoad) seeds.push([ci, cj]);
      else {
        const SR = 4;                                                              // ≈ ۴۸ متر دورتر از مرکز، اولین سلول‌های آزاد
        for (let dj = -SR; dj <= SR; dj++) for (let di = -SR; di <= SR; di++) {
          const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= N || b >= N || grid[b * N + a] !== 0) continue;
          if (di * di + dj * dj <= SR * SR && inDisk(a, b)) seeds.push([a, b]);
        }
      }
      // --- flood fill (۴-همسایگی؛ خط ۸-همبند راه نمی‌دهد)
      const queue = new Int32Array(N * N); let qh = 0, qt = 0, count = 0;
      for (const [a, b] of seeds) { const k = b * N + a; if (grid[k] === 0) { grid[k] = 2; queue[qt++] = k; } }
      while (qh < qt) {
        const k = queue[qh++], i = k % N, j = (k - i) / N; count++;
        if (i > 0 && grid[k - 1] === 0 && inDisk(i - 1, j)) { grid[k - 1] = 2; queue[qt++] = k - 1; }
        if (i < N - 1 && grid[k + 1] === 0 && inDisk(i + 1, j)) { grid[k + 1] = 2; queue[qt++] = k + 1; }
        if (j > 0 && grid[k - N] === 0 && inDisk(i, j - 1)) { grid[k - N] = 2; queue[qt++] = k - N; }
        if (j < N - 1 && grid[k + N] === 0 && inDisk(i, j + 1)) { grid[k + N] = 2; queue[qt++] = k + N; }
      }
      let diskCells = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (inDisk(i, j)) diskCells++;
      const hasXY = (x, y) => { const i = Math.floor((x - ox) / cell), j = Math.floor((y - oy) / cell); return i >= 0 && j >= 0 && i < N && j < N && grid[j * N + i] === 2; };
      return {
        hasXY, has: (la, ln) => hasXY(toX(ln), toY(la)),
        onRoad, cells: count, areaKm2: count * cell * cell / 1e6, diskFrac: count / Math.max(1, diskCells), radiusM: R,
        // برای نمایش روی نقشه: بوم شفاف با پر و حاشیه‌ی ناحیه + مرزهای جغرافیایی تصویر
        bounds: [[toLat(oy), toLng(ox)], [toLat(oy + N * cell), toLng(ox + N * cell)]],
        /** radiusM (اختیاری): فقط بخشی از ناحیه که در این شعاع از نقطه‌ی انتخابی است رسم می‌شود. خروجی: تعداد سلول رسم‌شده. */
        paint(canvas, fill, edge, radiusM) {
          canvas.width = N; canvas.height = N; const g = canvas.getContext('2d'), im = g.createImageData(N, N), f = fill || [230, 184, 92, 70], e = edge || [230, 184, 92, 235];
          const rr = (radiusM || R) / cell, ccx = (cx - ox) / cell, ccy = (cy - oy) / cell, inR = (i, j) => (i + 0.5 - ccx) ** 2 + (j + 0.5 - ccy) ** 2 <= rr * rr;
          let drawn = 0;
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            if (grid[j * N + i] !== 2 || !inR(i, j)) continue; drawn++;
            const edgeCell = i === 0 || j === 0 || i === N - 1 || j === N - 1 || grid[j * N + i - 1] !== 2 || grid[j * N + i + 1] !== 2 || grid[(j - 1) * N + i] !== 2 || grid[(j + 1) * N + i] !== 2 || !inR(i - 1, j) || !inR(i + 1, j) || !inR(i, j - 1) || !inR(i, j + 1);
            const c = edgeCell ? e : f, p = ((N - 1 - j) * N + i) * 4;               // محور y بوم وارونه است
            im.data[p] = c[0]; im.data[p + 1] = c[1]; im.data[p + 2] = c[2]; im.data[p + 3] = c[3];
          }
          g.putImageData(im, 0, 0); return drawn;
        }
      };
    }
    return { region, lines, nSeg, toX, toY, toLat, toLng };
  }
  return { create, LAT0, LNG0, KX, KY };
});
