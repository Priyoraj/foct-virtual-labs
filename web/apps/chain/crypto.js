// The cryptography of Ethereum: Keccak-256, SHA-256, RIPEMD-160 and signatures on the curve secp256k1. (The browser's own
// crypto.subtle needs HTTPS and has neither Keccak nor this curve.)

export const hex = (b) => { let s = ""; for (const x of b) s += x.toString(16).padStart(2, "0"); return s; };
export function bytes(h) { h = h.replace(/^0x/i, ""); if (h.length % 2) h = "0" + h; const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }
export function concat(...list) { const b = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of list) { b.set(x, i); i += x.length; } return b; }
export const utf8 = (s) => new TextEncoder().encode(s);
export function word(v) { const b = new Uint8Array(32); for (let i = 31; i >= 0 && v; i--) { b[i] = Number(v & 255n); v >>= 8n; } return b; }
export function num(b) { let h = ""; for (const x of b) h += x.toString(16).padStart(2, "0"); return h ? BigInt("0x" + h) : 0n; }

// ---- Keccak-256: 25 lanes of 64 bits, here as pairs of low and high halves
const LOW = new Uint32Array(24), HIGH = new Uint32Array(24), TURN = [], PLACE = [];
for (let round = 0, R = 1, x = 1, y = 0; round < 24; round++) {
  [x, y] = [y, (2 * x + 3 * y) % 5];
  PLACE.push(2 * (5 * y + x));
  TURN.push((((round + 1) * (round + 2)) / 2) % 64);
  for (let j = 0; j < 7; j++) { R = ((R << 1) ^ ((R >> 7) * 0x71)) % 256; if (R & 2) { const bit = (1 << j) - 1; if (bit < 32) LOW[round] ^= 1 << bit; else HIGH[round] ^= 1 << (bit - 32); } }
}
function permute(s, C) {
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 10; x++) C[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
    for (let x = 0; x < 10; x += 2) {
      const a = C[(x + 2) % 10], b = C[(x + 3) % 10], lo = (a << 1 | b >>> 31) ^ C[(x + 8) % 10], hi = (b << 1 | a >>> 31) ^ C[(x + 9) % 10];
      for (let y = 0; y < 50; y += 10) { s[x + y] ^= lo; s[x + y + 1] ^= hi; }
    }
    let lo = s[2], hi = s[3];
    for (let t = 0; t < 24; t++) {
      const n = TURN[t], p = PLACE[t], a = n < 32 ? lo : hi, b = n < 32 ? hi : lo, k = n % 32, l = k ? a << k | b >>> (32 - k) : a, h = k ? b << k | a >>> (32 - k) : b;
      lo = s[p]; hi = s[p + 1]; s[p] = l; s[p + 1] = h;
    }
    for (let y = 0; y < 50; y += 10) { for (let x = 0; x < 10; x++) C[x] = s[y + x]; for (let x = 0; x < 10; x++) s[y + x] ^= ~C[(x + 2) % 10] & C[(x + 4) % 10]; }
    s[0] ^= LOW[round]; s[1] ^= HIGH[round];
  }
}
export function keccak(data) {
  const s = new Uint32Array(50), C = new Uint32Array(10), rate = 136, end = Math.floor(data.length / rate) * rate, last = new Uint8Array(rate);
  const absorb = (b, at) => { for (let i = 0; i < 34; i++) { const k = at + i * 4; s[i] ^= b[k] | b[k + 1] << 8 | b[k + 2] << 16 | b[k + 3] << 24; } permute(s, C); };
  for (let i = 0; i < end; i += rate) absorb(data, i);
  last.set(data.subarray(end));
  last[data.length - end] ^= 1;
  last[rate - 1] ^= 0x80;
  absorb(last, 0);
  return new Uint8Array(s.buffer.slice(0, 32));                                       // (little-endian, like every browser's computer)
}

// ---- SHA-256 and RIPEMD-160
const root = (n, p) => { const x = Math.pow(n, 1 / p); return ((x - Math.floor(x)) * 0x100000000) >>> 0; }, primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const K = Uint32Array.from(primes, (p) => root(p, 3)), H0 = primes.slice(0, 8).map((p) => root(p, 2));
function blocks(data, big) { const n = (data.length + 9 + 63) & ~63, b = new Uint8Array(n), v = new DataView(b.buffer); b.set(data); b[data.length] = 0x80; v.setUint32(n - (big ? 4 : 8), data.length * 8, !big); v.setUint32(n - (big ? 8 : 4), Math.floor(data.length / 0x20000000), !big); return v; }
export function sha256(data) {
  const v = blocks(data, true), H = Uint32Array.from(H0), w = new Uint32Array(64), r = (x, n) => x >>> n | x << (32 - n);
  for (let at = 0; at < v.byteLength; at += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? v.getUint32(at + i * 4) : w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10);
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) { const t = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i]) | 0, u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & b ^ a & c ^ b & c)) | 0; h = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0; }
    [a, b, c, d, e, f, g, h].forEach((x, i) => { H[i] += x; });
  }
  const out = new DataView(new ArrayBuffer(32));
  H.forEach((x, i) => out.setUint32(i * 4, x));
  return new Uint8Array(out.buffer);
}
const rl = [..."0123456789abcdef" + "74d1a6f3c0952eb8" + "3ae49f812706db5c" + "19ba08c4d37fe562" + "40597c2ae138b6fd"].map((c) => parseInt(c, 16)), rr = [..."5e7092b4d6f81a3c" + "6b370d5aef8c4912" + "f5137e69b8c2a04d" + "86413bf05c2d97ae" + "cfa4158762de039b"].map((c) => parseInt(c, 16));
const sl = [11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12, 11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5, 11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12, 9, 15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6];
const sr = [8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11, 9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5, 15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8, 8, 5, 12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11];
export function ripemd160(data) {
  const v = blocks(data, false), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0], rot = (x, n) => x << n | x >>> (32 - n), f = (j, x, y, z) => (j < 16 ? x ^ y ^ z : j < 32 ? x & y | ~x & z : j < 48 ? (x | ~y) ^ z : j < 64 ? x & z | y & ~z : x ^ (y | ~z));
  const kl = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e], kr = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0];
  for (let at = 0; at < v.byteLength; at += 64) {
    let [a, b, c, d, e] = h, [A, B, C, D, E] = h;
    for (let j = 0; j < 80; j++) {
      const q = j >> 4;
      let t = (rot((a + f(j, b, c, d) + v.getInt32(at + rl[j] * 4, true) + kl[q]) | 0, sl[j]) + e) | 0; a = e; e = d; d = rot(c, 10); c = b; b = t;
      t = (rot((A + f(79 - j, B, C, D) + v.getInt32(at + rr[j] * 4, true) + kr[q]) | 0, sr[j]) + E) | 0; A = E; E = D; D = rot(C, 10); C = B; B = t;
    }
    const t = (h[1] + c + D) | 0; h[1] = (h[2] + d + E) | 0; h[2] = (h[3] + e + A) | 0; h[3] = (h[4] + a + B) | 0; h[4] = (h[0] + b + C) | 0; h[0] = t;
  }
  const out = new DataView(new ArrayBuffer(20));
  h.forEach((x, i) => out.setInt32(i * 4, x, true));
  return new Uint8Array(out.buffer);
}

// ---- secp256k1: y^2 = x^3 + 7 over the field of P; points as X, Y, Z (Jacobian)
const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];
const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
export function power(b, e, m) { if (m === 0n) return 0n; let r = 1n % m; b %= m; for (; e > 0n; e >>= 1n) { if (e & 1n) r = r * b % m; b = b * b % m; } return r; }
function inverse(a, m) { let [r, s, x, y] = [m, mod(a, m), 0n, 1n]; while (s) { const q = r / s; [r, s] = [s, r - q * s]; [x, y] = [y, x - q * y]; } return mod(x, m); }
function twice([x, y, z]) { if (!y) return [0n, 1n, 0n]; const a = mod(x * x), b = mod(y * y), c = mod(b * b), d = mod(4n * x * b), e = 3n * a, f = mod(e * e - 2n * d); return [f, mod(e * (d - f) - 8n * c), mod(2n * y * z)]; }
function add(p, q) {
  if (!p[2]) return q; if (!q[2]) return p;
  const z1 = mod(p[2] * p[2]), z2 = mod(q[2] * q[2]), u1 = mod(p[0] * z2), u2 = mod(q[0] * z1), s1 = mod(p[1] * q[2] * z2), s2 = mod(q[1] * p[2] * z1);
  if (u1 === u2) return s1 === s2 ? twice(p) : [0n, 1n, 0n];
  const h = u2 - u1, r = s2 - s1, h2 = mod(h * h), h3 = mod(h2 * h), v = mod(u1 * h2), x = mod(r * r - h3 - 2n * v);
  return [x, mod(r * (v - x) - s1 * h3), mod(h * p[2] * q[2])];
}
function times(p, k) { let r = [0n, 1n, 0n]; for (; k > 0n; k >>= 1n) { if (k & 1n) r = add(r, p); p = twice(p); } return r; }
function flat([x, y, z]) { const i = inverse(z, P), i2 = mod(i * i); return [mod(x * i2), mod(y * i2 * i)]; }
const addressOf = ([x, y]) => hex(keccak(concat(word(x), word(y))).subarray(12));

export const addressOfKey = (key) => addressOf(flat(times(G, key)));
/** { v, r, s } for a hash of 32 bytes; the secret number follows from key and hash, so the same input gives the same signature */
export function sign(hash, key) {
  const z = num(hash);
  for (let n = 0; ; n++) {
    const k = mod(num(keccak(concat(word(key), hash, Uint8Array.of(n)))), N), [x, y] = flat(times(G, k)), r = mod(x, N);
    let s = mod(inverse(k, N) * (z + r * key), N), odd = y & 1n;
    if (!r || !s) continue;
    if (s > N / 2n) { s = N - s; odd ^= 1n; }
    return { v: 27n + odd, r, s };
  }
}
/** The address that signed, or null. */
export function recover(hash, v, r, s) {
  if ((v !== 27n && v !== 28n) || r <= 0n || r >= N || s <= 0n || s >= N) return null;
  const a = mod(r * r * r + 7n);
  let y = power(a, (P + 1n) / 4n, P);
  if (mod(y * y) !== a) return null;
  if ((y & 1n) !== v - 27n) y = P - y;
  const i = inverse(r, N), q = add(times(G, mod(-num(hash) * i, N)), times([r, y, 1n], mod(s * i, N)));
  return q[2] ? addressOf(flat(q)) : null;
}
