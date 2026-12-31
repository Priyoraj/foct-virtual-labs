// Git needs SHA-1. Over plain HTTP browsers have no crypto.subtle, so here are SHA-1 and SHA-256 for that case.
const rol = (x, n) => (x << n) | (x >>> (32 - n)), ror = (x, n) => (x >>> n) | (x << (32 - n));
function blocks(data) {
  const size = (data.length + 9 + 63) >> 6 << 6, all = new Uint8Array(size), view = new DataView(all.buffer);
  all.set(data);
  all[data.length] = 0x80;
  view.setUint32(size - 8, Math.floor(data.length / 0x20000000));
  view.setUint32(size - 4, (data.length << 3) >>> 0);
  return view;
}
function result(state) {
  const out = new DataView(new ArrayBuffer(state.length * 4));
  state.forEach((v, i) => out.setInt32(i * 4, v));
  return out.buffer;
}
export function sha1(data) {
  const view = blocks(data), w = new Int32Array(80), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0].map((x) => x | 0);
  for (let at = 0; at < view.byteLength; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? ((b & c) | (~b & d)) + 0x5a827999 : i < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : i < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc : (b ^ c ^ d) + 0xca62c1d6;
      const t = (rol(a, 5) + f + e + w[i]) | 0;
      e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return result(h);
}
const primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const part = (x) => ((x - Math.floor(x)) * 4294967296) | 0, K = primes.map((p) => part(Math.cbrt(p))), H = primes.slice(0, 8).map((p) => part(Math.sqrt(p)));
export function sha256(data) {
  const view = blocks(data), w = new Int32Array(64), h = [...H];
  for (let at = 0; at < view.byteLength; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4);
    for (let i = 16; i < 64; i++) w[i] = ((ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16]) | 0;
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const s = (k + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t = (s + (ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + s) | 0; d = c; c = b; b = a; a = t;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return result(h);
}
if (!crypto.subtle) {
  const digest = async (name, data) => {
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), kind = (name.name || name).toUpperCase();
    if (kind === "SHA-1") return sha1(bytes);
    if (kind === "SHA-256") return sha256(bytes);
    throw new Error(`${kind} is not available`);
  };
  Object.defineProperty(crypto, "subtle", { value: { digest }, configurable: true });
}
