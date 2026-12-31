// The functions of Octave's image package that are written in C++ there: morphology, labels, distances, spatial filters, edges and
// lines. Pictures are Float64Arrays in Octave's order (down the columns), m rows and n columns. octave-packages.m calls them.

/** Every place of the picture whose neighbour at (dr, dc) is inside too: f(own place, the neighbour's place). */
function pairs(m, n, dr, dc, f) {
  const r0 = Math.max(0, -dr), r1 = Math.min(m, m - dr), c0 = Math.max(0, -dc), c1 = Math.min(n, n - dc), step = dr + dc * m;
  for (let c = c0; c < c1; c++) for (let k = c * m + r0, e = c * m + r1; k < e; k++) f(k, k + step);
}
/** Offsets of the neighbours that a matrix (p x q, its middle in the middle) marks. */
function around(mask, p, q, middle = false) {
  const out = [], cr = p >> 1, cc = q >> 1;
  for (let c = 0; c < q; c++) for (let r = 0; r < p; r++) if (mask[r + c * p] && (middle || r !== cr || c !== cc)) out.push([r - cr, c - cc]);
  return out;
}

const F = {
  /** erode (kind 0) and dilate (1): se is p x q, heights beside it */
  morph(d, m, n, planes, p, q, kind) {
    const N = m * n, all = N * planes, se = d.subarray(all, all + p * q), high = d.subarray(all + p * q, all + 2 * p * q), out = new Float64Array(all).fill(kind ? -Infinity : Infinity), cr = (p - 1) >> 1, cc = (q - 1) >> 1;
    for (let t = 0; t < planes; t++) {
      const A = d.subarray(t * N, (t + 1) * N), B = out.subarray(t * N, (t + 1) * N);
      for (let c = 0; c < q; c++) for (let r = 0; r < p; r++) {
        if (!se[r + c * p]) continue;
        const h = high[r + c * p];
        if (kind) pairs(m, n, cr - r, cc - c, (k, o) => { const v = A[o] + h; if (v > B[k]) B[k] = v; }); else pairs(m, n, r - cr, c - cc, (k, o) => { const v = A[o] - h; if (v < B[k]) B[k] = v; });
      }
    }
    return out;
  },

  /** __spatial_filtering__: the picture is padded already; what: 0 ordered, 1 range, 2 median, 3 std, 4 entropy */
  spatial(d, m, n, planes, p, q, what, arg) {
    const N = m * n, dom = d.subarray(N * planes, N * planes + p * q), add = d.subarray(N * planes + p * q, N * planes + 2 * p * q), M = m - p + 1, W = n - q + 1, out = new Float64Array(M * W * planes), at = [], plus = [];
    for (let c = 0; c < q; c++) for (let r = 0; r < p; r++) if (dom[r + c * p]) { at.push(r + c * m); plus.push(add[r + c * p]); }
    const k = at.length, v = new Float64Array(k), mid = k >> 1;
    for (let t = 0, o = 0; t < planes; t++) for (let c = 0; c < W; c++) for (let r = 0; r < M; r++, o++) {
      const from = t * N + r + c * m;
      for (let i = 0; i < k; i++) v[i] = d[from + at[i]] + plus[i];
      if (what === 0 || what === 2) { v.sort(); out[o] = what ? (k % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2) : v[Math.min(k, Math.max(1, arg)) - 1]; } else if (what === 1) { let a = Infinity, b = -Infinity; for (const x of v) { if (x < a) a = x; if (x > b) b = x; } out[o] = b - a; } else if (what === 3) {
        let s = 0, z = 0; for (const x of v) s += x; s /= k; for (const x of v) z += (x - s) * (x - s); out[o] = Math.sqrt(z / (arg || k - 1));
      } else { const h = new Map(); for (const x of v) h.set(Math.trunc(x), (h.get(Math.trunc(x)) || 0) + 1); let e = 0; for (const c1 of h.values()) e -= c1 / k * Math.log2(c1 / k); out[o] = e; }
    }
    return out;
  },

  /** Labels 1, 2 ... of connected parts, in the order of their first pixels; the last number is how many. */
  label(d, m, n, p, q) {
    const N = m * n, near = around(d.subarray(N), p, q), L = new Float64Array(N + 1), stack = [];
    let count = 0;
    for (let s = 0; s < N; s++) {
      if (!d[s] || L[s]) continue;
      L[s] = ++count;
      stack.push(s);
      while (stack.length) { const k = stack.pop(), r = k % m, c = (k - r) / m; for (const [dr, dc] of near) { const y = r + dr, x = c + dc; if (y < 0 || y >= m || x < 0 || x >= n) continue; const o = y + x * m; if (d[o] && !L[o]) { L[o] = count; stack.push(o); } } }
    }
    L[N] = count;
    return L;
  },

  /** Fills from seeds (numbers from 1) through the zeros of the picture. */
  fill(d, m, n, p, q, seeds) {
    const N = m * n, near = around(d.subarray(N), p, q), out = Float64Array.from(d.subarray(0, N)), stack = [];
    for (let i = 0; i < seeds; i++) { const s = d[N + p * q + i] - 1; if (!out[s]) { out[s] = 1; stack.push(s); } }
    while (stack.length) { const k = stack.pop(), r = k % m, c = (k - r) / m; for (const [dr, dc] of near) { const y = r + dr, x = c + dc; if (y < 0 || y >= m || x < 0 || x >= n) continue; const o = y + x * m; if (!out[o]) { out[o] = 1; stack.push(o); } } }
    return out;
  },

  /** Grey reconstruction of the mask from the marker (both N numbers). */
  reconstruct(d, m, n, p, q) {
    const N = m * n, J = Float64Array.from(d.subarray(0, N)), I = d.subarray(N, 2 * N), near = around(d.subarray(2 * N), p, q), queue = [];
    const ok = (r, c) => r >= 0 && r < m && c >= 0 && c < n, before = near.filter(([a, b]) => b < 0 || (b === 0 && a < 0)), after = near.filter(([a, b]) => b > 0 || (b === 0 && a > 0));
    const pass = (k, list) => { const r = k % m, c = (k - r) / m; let v = J[k]; for (const [a, b] of list) if (ok(r + a, c + b)) v = Math.max(v, J[r + a + (c + b) * m]); J[k] = Math.min(v, I[k]); };
    for (let k = 0; k < N; k++) pass(k, before);
    for (let k = N - 1; k >= 0; k--) { pass(k, after); const r = k % m, c = (k - r) / m; for (const [a, b] of after) if (ok(r + a, c + b)) { const o = r + a + (c + b) * m; if (J[o] < J[k] && J[o] < I[o]) { queue.push(k); break; } } }
    for (let h = 0; h < queue.length; h++) { const k = queue[h], r = k % m, c = (k - r) / m; for (const [a, b] of near) if (ok(r + a, c + b)) { const o = r + a + (c + b) * m; if (J[o] < J[k] && I[o] !== J[o]) { J[o] = Math.min(J[k], I[o]); queue.push(o); } } }
    return J;
  },

  /** Distance to the nearest pixel that is not zero, and its number. how: 0 euclidean, 1 cityblock, 2 chessboard, 3 quasi-euclidean */
  distance(d, m, n, how) {
    const N = m * n, near = new Float64Array(N).fill(-1), D = new Float64Array(N).fill(Infinity);
    const far = (k, s) => { const a = Math.abs(k % m - s % m), b = Math.abs(Math.floor(k / m) - Math.floor(s / m)); return how === 0 ? a * a + b * b : how === 1 ? a + b : how === 2 ? Math.max(a, b) : a > b ? a + (Math.SQRT2 - 1) * b : (Math.SQRT2 - 1) * a + b; };
    if (how === 0) {                                                               // exact: first along the columns, then parabolas along the rows
      const g = new Float64Array(N).fill(Infinity), src = new Float64Array(N).fill(-1);
      for (let c = 0; c < n; c++) { let last = -1; for (let r = 0; r < m; r++) { const k = r + c * m; if (d[k]) last = r; if (last >= 0) { g[k] = (r - last) ** 2; src[k] = last + c * m; } } last = -1; for (let r = m - 1; r >= 0; r--) { const k = r + c * m; if (d[k]) last = r; if (last >= 0 && (last - r) ** 2 < g[k]) { g[k] = (last - r) ** 2; src[k] = last + c * m; } } }
      const v = new Int32Array(n), z = new Float64Array(n + 1);
      for (let r = 0; r < m; r++) {
        let k = -1;
        for (let c = 0; c < n; c++) { const f = g[r + c * m]; if (f === Infinity) continue; let s = -Infinity; while (k >= 0) { const p = v[k]; s = ((f + c * c) - (g[r + p * m] + p * p)) / (2 * c - 2 * p); if (s <= z[k]) k--; else break; } if (k < 0) s = -Infinity; v[++k] = c; z[k] = s; z[k + 1] = Infinity; }
        if (k < 0) continue;
        for (let c = 0, j = 0; c < n; c++) { while (z[j + 1] < c) j++; const p = v[j]; D[r + c * m] = Math.sqrt((c - p) ** 2 + g[r + p * m]); near[r + c * m] = src[r + p * m]; }
      }
    } else {                                                                       // two sweeps, each asking the neighbours that were before
      for (let k = 0; k < N; k++) if (d[k]) { D[k] = 0; near[k] = k; }
      const ask = (k, r, c, list) => { for (const [a, b] of list) { const y = r + a, x = c + b; if (y < 0 || y >= m || x < 0 || x >= n) continue; const s = near[y + x * m]; if (s < 0) continue; const e = far(k, s); if (e < D[k]) { D[k] = e; near[k] = s; } } };
      for (let turn = 0; turn < 2; turn++) {
        for (let c = 0; c < n; c++) { for (let r = 0; r < m; r++) ask(r + c * m, r, c, [[-1, 0], [-1, -1], [0, -1], [1, -1]]); for (let r = m - 1; r >= 0; r--) ask(r + c * m, r, c, [[1, 0]]); }
        for (let c = n - 1; c >= 0; c--) { for (let r = m - 1; r >= 0; r--) ask(r + c * m, r, c, [[1, 0], [1, 1], [0, 1], [-1, 1]]); for (let r = 0; r < m; r++) ask(r + c * m, r, c, [[-1, 0]]); }
      }
    }
    return Float64Array.from([...D, ...near].map((x) => x));
  },

  hough(d, m, n, angles) {
    const N = m * n, bins = 2 * Math.ceil(Math.sqrt((m - 1) ** 2 + (n - 1) ** 2)) + 1, first = 1 - Math.ceil(bins / 2), J = new Float64Array(bins * angles), on = [];
    for (let k = 0; k < N; k++) if (d[k] === 1) on.push(k);
    for (let a = 0; a < angles; a++) { const cT = Math.cos(d[N + a]), sT = Math.sin(d[N + a]); for (const k of on) { const r = k % m, b = Math.floor(cT * r + sT * ((k - r) / m) + 0.5) - first; if (b > 0 && b < bins) J[b + a * bins]++; } }
    return J;
  },

  /** Canny's thinning of edges, with the two thresholds if use is 1 */
  thin(d, m, n, use) {
    const N = m * n, S = d.subarray(0, N), O = Float64Array.from(d.subarray(N, 2 * N)), low = d[2 * N], high = d[2 * N + 1], In = new Float64Array(N), stack = [], turn = [m, m - 1, 1, 1 + m];
    for (let r = 1; r < m - 1; r++) for (let c = 1; c < n - 1; c++) {
      const k = r + c * m;
      let best = 0, dist = Math.PI;
      for (let i = 0; i < 4; i++) { let t = O[k] - i * Math.PI / 4; if (t > 0.5 * Math.PI) t -= Math.PI; t = Math.abs(t); if (t < dist) { dist = t; best = i; } }
      O[k] = best;
      if (S[k] > S[k - turn[best]] && S[k] > S[k + turn[best]]) In[k] = S[k];
      if (use && In[k] > high) stack.push(k);
    }
    if (!use) return In;
    const out = new Float64Array(N), along = [1, 1 + m, m, m - 1];
    while (stack.length) { const k = stack.pop(); if (k < 0 || k >= N || out[k]) continue; out[k] = 1; const s = along[O[k]]; if (In[k - s] > low) stack.push(k - s); if (In[k + s] > low) stack.push(k + s); }
    return out;
  },

  /** The border of one object, once around: rows, then columns */
  border(d, m0, n0, conn) {
    const m = m0 + 2, n = n0 + 2, R = new Uint8Array(m * n);
    for (let c = 0; c < n0; c++) for (let r = 0; r < m0; r++) R[r + 1 + (c + 1) * m] = d[r + c * m0] ? 1 : 0;
    const start = R.indexOf(1);
    if (start < 0) return new Float64Array(0);
    const b = [start];
    if (R.indexOf(1, start + 1) < 0) b.push(start); else {
      const mr = conn === 4 ? [-1, 0, 1, 0] : [-1, -1, 0, 1, 1, 1, 0, -1], mc = conn === 4 ? [0, 1, 0, -1] : [0, 1, 1, 1, 0, -1, -1, -1], back = conn === 4 ? [3, 0, 1, 2] : [7, 7, 1, 1, 3, 3, 5, 5], mi = mr.map((r, i) => r + m * mc[i]);
      let finish = 0, at = start, i = 1;
      for (const s of mi) if (R[start + s]) finish = start + s;
      for (;;) { const cp = at + mi[i]; if (!R[cp]) { i = (i + 1) % mi.length; continue; } b.push(cp); if (at === finish && cp === start) break; at = cp; i = back[i]; }
    }
    return Float64Array.from([...b.map((k) => k % m), ...b.map((k) => Math.floor(k / m))]);
  },

  /** Watershed by flooding from the regional minima; lines between the basins are 0 */
  watershed(d, m, n, p, q) {
    const N = m * n, near = around(d.subarray(N), p, q), L = new Float64Array(N), seen = new Uint8Array(N), heap = [];
    let order = 0, count = 0;
    const less = (a, b) => a.v < b.v || (a.v === b.v && a.o < b.o), push = (k) => { const x = { v: d[k], o: order++, k }; let i = heap.push(x) - 1; while (i) { const u = (i - 1) >> 1; if (!less(x, heap[u])) break; heap[i] = heap[u]; i = u; } heap[i] = x; };
    const pop = () => { const top = heap[0], x = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], x)) break; heap[i] = heap[c]; i = c; } heap[i] = x; } return top.k; };
    const each = (k, f) => { const r = k % m, c = (k - r) / m; for (const [a, b] of near) { const y = r + a, x = c + b; if (y >= 0 && y < m && x >= 0 && x < n) f(y + x * m); } };
    const flat = new Uint8Array(N);
    for (let s = 0; s < N; s++) {                                                    // regional minima become the markers
      if (flat[s]) continue;
      const part = [s]; flat[s] = 1; let low = true;
      for (let i = 0; i < part.length; i++) each(part[i], (o) => { if (d[o] < d[s]) low = false; else if (d[o] === d[s] && !flat[o]) { flat[o] = 1; part.push(o); } });
      if (low) { count++; for (const k of part) { L[k] = count; seen[k] = 1; } }
    }
    for (let k = 0; k < N; k++) if (L[k]) each(k, (o) => { if (!seen[o]) { seen[o] = 1; push(o); } });
    while (heap.length) { const k = pop(); let l = 0, many = false; each(k, (o) => { if (L[o]) { if (l && L[o] !== l) many = true; l = L[o]; } }); if (!many) { L[k] = l; each(k, (o) => { if (!seen[o]) { seen[o] = 1; push(o); } }); } }
    return L;
  },

  bilateral(d, m, n, planes, sd, sr, s) {
    const w = 2 * s + 1, M = Math.max(0, m - 2 * s), W = Math.max(0, n - 2 * s), N = m * n, out = new Float64Array(M * W * planes), K = new Float64Array(w * w), f = -0.5 / (sr * sr);
    for (let r = 0; r < w; r++) for (let c = 0; c < w; c++) K[r + c * w] = Math.exp(-0.5 * ((r - s) ** 2 + (c - s) ** 2) / (sd * sd));
    for (let c = 0; c < W; c++) for (let r = 0; r < M; r++) {
      const mid = r + s + (c + s) * m, sum = new Float64Array(planes);
      let k = 0;
      for (let kc = 0; kc < w; kc++) for (let kr = 0; kr < w; kr++) { const o = r + kr + (c + kc) * m; let e = 0; for (let t = 0; t < planes; t++) e += (d[o + t * N] - d[mid + t * N]) ** 2; const g = K[kr + kc * w] * Math.exp(e * f); k += g; for (let t = 0; t < planes; t++) sum[t] += g * d[o + t * N]; }
      for (let t = 0; t < planes; t++) out[r + c * M + t * M * W] = sum[t] / k;
    }
    return out;
  },
};

export const imageWord = (name, args, numbers) => F[name](numbers, ...args);
