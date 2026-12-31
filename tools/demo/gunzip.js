
// FoCT Virtual Labs online version: Octave waits while its packages are loaded, and the browser's own unpacker answers only
// later. So this unpacks a gzip file at once (RFC 1951 and 1952).
function gunzip(b) {
  let p = 10, o = 0, bit = 0, have = 0;
  if (b[3] & 4) p += 2 + b[p] + b[p + 1] * 256;
  for (const f of [8, 16]) if (b[3] & f) while (b[p++]);
  if (b[3] & 2) p += 2;
  const n = b.length, out = new Uint8Array((b[n - 4] | b[n - 3] << 8 | b[n - 2] << 16 | b[n - 1] << 24) >>> 0);
  const bits = (c) => { while (have < c) { bit |= b[p++] << have; have += 8; } const v = bit & ((1 << c) - 1); bit >>>= c; have -= c; return v; };
  const code = (lengths) => {
    const count = new Uint16Array(17), at = new Uint16Array(17), symbol = new Uint16Array(lengths.length);
    for (const l of lengths) if (l) count[l]++;
    for (let i = 1; i < 16; i++) at[i + 1] = at[i] + count[i];
    lengths.forEach((l, s) => { if (l) symbol[at[l]++] = s; });
    return { count, symbol };
  };
  const next = ({ count, symbol }) => {
    let c = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      if (!have) { bit = b[p++]; have = 8; }
      c |= bit & 1; bit >>>= 1; have--;
      const k = count[l];
      if (c - k < first) return symbol[index + c - first];
      index += k; first = (first + k) << 1; c <<= 1;
    }
    throw new Error("a damaged file");
  };
  const table = (extra, start) => { let v = start; return extra.map((e) => { const x = v; v += 1 << e; return x; }); };
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], LB = table(LE, 3), DE = Array.from({ length: 30 }, (_, i) => Math.max(0, (i >> 1) - 1)), DB = table(DE, 1);
  LB[28] = 258;
  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (!type) { bit = have = 0; const size = b[p] | b[p + 1] << 8; p += 4; out.set(b.subarray(p, p + size), o); o += size; p += size; continue; }
    let lengths = [], a = 288, d = 30;
    if (type === 1) lengths = [...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8), ...Array(30).fill(5)]; else {
      a = bits(5) + 257; d = bits(5) + 1;
      const m = bits(4) + 4, small = Array(19).fill(0);
      for (let i = 0; i < m; i++) small[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = bits(3);
      const c = code(small);
      while (lengths.length < a + d) { const s = next(c); if (s < 16) lengths.push(s); else { const v = s === 16 ? lengths[lengths.length - 1] : 0; for (let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); r; r--) lengths.push(v); } }
    }
    const letters = code(lengths.slice(0, a)), ways = code(lengths.slice(a, a + d));
    for (;;) {
      const s = next(letters);
      if (s < 256) { out[o++] = s; continue; }
      if (s === 256) break;
      let size = LB[s - 257] + bits(LE[s - 257]);
      const w = next(ways), back = DB[w] + bits(DE[w]);
      for (; size; size--, o++) out[o] = out[o - back];
    }
  }
  return out;
}
