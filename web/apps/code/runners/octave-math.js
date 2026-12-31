// Numerical libraries that this Octave was built without, in JavaScript: the fast Fourier transform (FFTW), Delaunay
// triangulation (Qhull) and linear programming with whole numbers (GLPK). octave-lab.m has the functions that call them.

/** cos and sin of 2 pi k / n, exact where they are 0, 1/2 or 1. */
function turn(k, n) {
  k = ((k % n) + n) % n;
  if (4 * k % n === 0) return [[1, 0], [0, 1], [-1, 0], [0, -1]][4 * k / n];
  if (8 * k % n === 0) return [[1, 1], [-1, 1], [-1, -1], [1, -1]][(8 * k / n - 1) / 2].map((s) => s * Math.SQRT1_2);
  if (12 * k % n === 0) { const q = 12 * k / n, c = [1, Math.sqrt(3) / 2, 0.5, 0, -0.5, -Math.sqrt(3) / 2, -1, -Math.sqrt(3) / 2, -0.5, 0, 0.5, Math.sqrt(3) / 2]; return [c[q], c[(q + 9) % 12]]; }
  const a = 2 * Math.PI * k / n;
  return [Math.cos(a), Math.sin(a)];
}
const tables = new Map();
function table(n) {
  if (!tables.has(n)) { if (tables.size > 24) tables.clear(); const c = new Float64Array(n), s = new Float64Array(n); for (let k = 0; k < n; k++) [c[k], s[k]] = turn(k, n); tables.set(n, [c, s]); }
  return tables.get(n);
}

/** In place, forward (sign -1) or backward (+1), without scaling. n is a power of two. */
function radix2(re, im, sign) {
  const n = re.length, [c, s] = table(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, step = n / size;
    for (let at = 0; at < n; at += size) for (let k = 0; k < half; k++) {
      const wr = c[k * step], wi = sign * s[k * step], a = at + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}

function transform(re, im, sign) {
  const n = re.length;
  if ((n & (n - 1)) === 0) { radix2(re, im, sign); return; }
  if (n <= 64) {                                                          // short ones directly: exact to the last digit
    const [c, s] = table(n), r = re.slice(), i = im.slice();
    for (let k = 0; k < n; k++) { let a = 0, b = 0; for (let j = 0, q = 0; j < n; j++, q = (q + k) % n) { const wr = c[q], wi = sign * s[q]; a += r[j] * wr - i[j] * wi; b += r[j] * wi + i[j] * wr; } re[k] = a; im[k] = b; }
    return;
  }
  let m = 1;                                                               // any other length: Bluestein's way over a power of two
  while (m < 2 * n - 1) m *= 2;
  const [c, s] = table(2 * n), ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m), sq = new Int32Array(n);
  for (let k = 0, q = 0; k < n; k++) { sq[k] = q; q = (q + 2 * k + 1) % (2 * n); }                       // k * k mod 2n
  for (let k = 0; k < n; k++) { const wr = c[sq[k]], wi = sign * s[sq[k]]; ar[k] = re[k] * wr - im[k] * wi; ai[k] = re[k] * wi + im[k] * wr; br[k] = wr; bi[k] = -wi; if (k) { br[m - k] = wr; bi[m - k] = -wi; } }
  radix2(ar, ai, -1); radix2(br, bi, -1);
  for (let k = 0; k < m; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
  radix2(ar, ai, 1);
  for (let k = 0; k < n; k++) { const wr = c[sq[k]], wi = sign * s[sq[k]], r = ar[k] / m, i = ai[k] / m; re[k] = r * wr - i * wi; im[k] = r * wi + i * wr; }
}

/** data: real parts, then imaginary parts, of several columns of length n; transformed in place. */
export function fft(data, n, columns, inverse) {
  const N = n * columns;
  for (let c = 0; c < columns; c++) {
    const re = data.subarray(c * n, (c + 1) * n), im = data.subarray(N + c * n, N + (c + 1) * n);
    let real = true, mirror = inverse;                                      // real in: a symmetric result; symmetric in: a real one
    for (let k = 0; k < n && (real || mirror); k++) { if (im[k] !== 0) real = false; const o = (n - k) % n; if (re[k] !== re[o] || im[k] !== -im[o]) mirror = false; }
    transform(re, im, inverse ? 1 : -1);
    if (inverse) for (let k = 0; k < n; k++) { re[k] /= n; im[k] /= n; }
    if (mirror) im.fill(0);
    if (real) { im[0] = 0; for (let k = 1; 2 * k <= n; k++) { const o = n - k; if (o === k) im[k] = 0; else { re[o] = re[k]; im[o] = -im[k]; } } }
  }
}

/** Triangles (indices from 0) of the points in the plane: Bowyer and Watson's way. */
export function delaunay(x, y) {
  const n = x.length, order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a] - x[b] || y[a] - y[b]), lo = [Math.min(...x), Math.min(...y)], hi = [Math.max(...x), Math.max(...y)], d = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1, cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
  const X = Float64Array.from({ length: n + 3 }, (_, i) => (i < n ? (x[i] - cx) / d : [-30, 30, 0][i - n])), Y = Float64Array.from({ length: n + 3 }, (_, i) => (i < n ? (y[i] - cy) / d : [-20, -20, 30][i - n]));
  const circle = (a, b, c) => { const ax = X[b] - X[a], ay = Y[b] - Y[a], bx = X[c] - X[a], by = Y[c] - Y[a], e = ax * ax + ay * ay, f = bx * bx + by * by, g = 2 * (ax * by - ay * bx); if (Math.abs(g) < 1e-14) return null; const ux = (by * e - ay * f) / g, uy = (ax * f - bx * e) / g; return { a, b, c, x: X[a] + ux, y: Y[a] + uy, r: ux * ux + uy * uy }; };
  let open = [circle(n, n + 1, n + 2)];
  const done = [];
  let last = -1;
  for (const p of order) {
    if (last >= 0 && X[p] === X[last] && Y[p] === Y[last]) continue;
    last = p;
    const edges = new Map(), keep = [];
    for (const t of open) {
      const dx = X[p] - t.x;
      if (dx > 0 && dx * dx > t.r * (1 + 1e-12)) { done.push(t); continue; }                    // no later point can reach this circle
      if (dx * dx + (Y[p] - t.y) ** 2 > t.r * (1 + 1e-12)) { keep.push(t); continue; }
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const k = u < v ? u * (n + 3) + v : v * (n + 3) + u; if (edges.has(k)) edges.set(k, null); else edges.set(k, [u, v]); }
    }
    open = keep;
    for (const e of edges.values()) if (e) { const t = circle(e[0], e[1], p); if (t) open.push(t); }
  }
  return [...done, ...open].filter((t) => t.a < n && t.b < n && t.c < n).map(({ a, b, c }) => ((X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a]) > 0 ? [a, b, c] : [a, c, b]));
}

/** Smallest c x with rows A x (type U: <= b, S: = b, L: >= b), lb <= x <= ub; whole numbers where asked for.
 *  { status: "ok" | "infeasible" | "unbounded" | "limit", x, value, lambda, redcosts } */
export function linearProgram({ c, A, b, types, lb, ub, whole }) {
  const best = { value: Infinity, x: null }, first = simplex(c, A, b, types, lb, ub);
  if (first.status !== "ok" || !whole.some(Boolean)) return first;
  const stack = [[lb, ub, first]];
  let nodes = 0;
  while (stack.length) {                                                      // branch and bound
    if (++nodes > 20000) return best.x ? { status: "ok", ...best } : { status: "limit" };
    const [l, u, known] = stack.pop(), r = known || simplex(c, A, b, types, l, u);
    if (r.status !== "ok" || r.value >= best.value - 1e-9) continue;
    let at = -1, far = 1e-7;
    r.x.forEach((v, i) => { const f = Math.abs(v - Math.round(v)); if (whole[i] && f > far) { far = f; at = i; } });
    if (at < 0) { best.value = r.value; best.x = r.x.map((v, i) => (whole[i] ? Math.round(v) : v)); continue; }
    const down = u.slice(), up = l.slice();
    down[at] = Math.floor(r.x[at]); up[at] = Math.ceil(r.x[at]);
    stack.push(...(r.x[at] - Math.floor(r.x[at]) > 0.5 ? [[l, down], [up, u]] : [[up, u], [l, down]]));
  }
  return best.x ? { status: "ok", ...best } : { status: "infeasible" };
}

function simplex(c, A, b, types, lb, ub) {
  // x = shift + sign * y with y >= 0; a variable without any limit becomes the difference of two
  const cols = [], rows = [], rhs = [], kind = [];
  c.forEach((_, j) => { if (lb[j] > ub[j]) kind.bad = true; if (lb[j] > -Infinity) cols.push({ j, s: 1, at: lb[j] }); else if (ub[j] < Infinity) cols.push({ j, s: -1, at: ub[j] }); else cols.push({ j, s: 1, at: 0 }, { j, s: -1, at: 0 }); });
  if (kind.bad) return { status: "infeasible" };
  const base = c.map((_, j) => (lb[j] > -Infinity ? lb[j] : ub[j] < Infinity ? ub[j] : 0));
  A.forEach((row, i) => { if (types[i] === "F") return; rows.push(cols.map(({ j, s }) => row[j] * s)); rhs.push(b[i] - row.reduce((a, v, j) => a + v * base[j], 0)); kind.push(types[i]); });
  cols.forEach(({ j, s }, k) => { if (s === 1 && lb[j] > -Infinity && ub[j] < Infinity) { rows.push(cols.map((_, q) => (q === k ? 1 : 0))); rhs.push(ub[j] - lb[j]); kind.push("U"); } });
  const m = rows.length, n = cols.length, extra = kind.filter((t) => t !== "S").length, W = n + extra + m + 1, T = rows.map(() => new Float64Array(W)), basis = [];
  let sl = n;
  rows.forEach((r, i) => {
    const flip = rhs[i] < 0 ? -1 : 1;
    r.forEach((v, j) => { T[i][j] = v * flip; });
    if (kind[i] !== "S") T[i][sl++] = (kind[i] === "U" ? 1 : -1) * flip;
    T[i][n + extra + i] = 1;
    T[i][W - 1] = rhs[i] * flip;
    basis.push(n + extra + i);
  });
  const run = (cost, usable) => {
    const z = new Float64Array(W);
    cost.forEach((v, j) => { z[j] = v; });
    basis.forEach((q, i) => { const f = cost[q] || 0; if (f) for (let j = 0; j < W; j++) z[j] -= f * T[i][j]; });
    for (let turns = 0; turns < 50000; turns++) {
      let q = -1, low = -1e-9;
      for (let j = 0; j < usable; j++) if (z[j] < low) { q = j; if (turns > 2000) break; low = z[j]; }          // (later the first one: no circles)
      if (q < 0) return z;
      let p = -1, ratio = Infinity;
      for (let i = 0; i < m; i++) if (T[i][q] > 1e-9) { const r = T[i][W - 1] / T[i][q]; if (r < ratio - 1e-12 || (r < ratio + 1e-12 && basis[i] < basis[p])) { ratio = r; p = i; } }
      if (p < 0) return null;
      const d = T[p][q];
      for (let j = 0; j < W; j++) T[p][j] /= d;
      for (let i = 0; i < m; i++) if (i !== p && T[i][q]) { const f = T[i][q]; for (let j = 0; j < W; j++) T[i][j] -= f * T[p][j]; }
      const f = z[q];
      for (let j = 0; j < W; j++) z[j] -= f * T[p][j];
      basis[p] = q;
    }
    return z;
  };
  const art = new Float64Array(W - 1);
  art.fill(1, n + extra);
  run(art, n + extra);
  if (basis.reduce((a, q, i) => a + (q >= n + extra ? T[i][W - 1] : 0), 0) > 1e-7) return { status: "infeasible" };
  basis.forEach((q, i) => { if (q < n + extra) return; for (let j = 0; j < n + extra; j++) if (Math.abs(T[i][j]) > 1e-9) { const d = T[i][j]; for (let k = 0; k < W; k++) T[i][k] /= d; for (let r = 0; r < m; r++) if (r !== i && T[r][j]) { const f = T[r][j]; for (let k = 0; k < W; k++) T[r][k] -= f * T[i][k]; } basis[i] = j; break; } });
  const cost = new Float64Array(W - 1);
  cols.forEach(({ j, s }, k) => { cost[k] = c[j] * s; });
  const z = run(cost, n + extra);
  if (!z) return { status: "unbounded" };
  const y = new Float64Array(n + extra), x = base.slice();
  basis.forEach((q, i) => { if (q < y.length) y[q] = T[i][W - 1]; });
  cols.forEach(({ j, s }, k) => { x[j] += s * y[k]; });
  const lambda = A.map(() => 0);
  let at = 0;
  types.forEach((t, i) => { if (t === "F") return; lambda[i] = -z[n + extra + at] * (rhs[at] < 0 ? -1 : 1); at++; });
  const redcosts = c.map((v, j) => v - A.reduce((a, r, i) => a + r[j] * lambda[i], 0));
  return { status: "ok", x: x.map((v) => (Math.abs(v - Math.round(v)) < 1e-11 ? Math.round(v) : v)), value: x.reduce((a, v, j) => a + v * c[j], 0), lambda, redcosts };
}
