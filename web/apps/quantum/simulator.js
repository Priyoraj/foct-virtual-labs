// The simulator: all 2^n amplitudes of n qubits. Qubit 0 is the lowest bit of a state's number, as in Qiskit.
export class State {
  constructor(n) { this.n = n; this.re = new Float64Array(2 ** n); this.im = new Float64Array(2 ** n); this.re[0] = 1; }
  copy() { const s = Object.create(State.prototype); s.n = this.n; s.re = this.re.slice(); s.im = this.im.slice(); return s; }

  /** A matrix on the qubits "targets" (the first one is the lower bit), where the controls have the pattern's values */
  apply(matrix, targets, controls = [], pattern = []) {
    const { re, im } = this, size = re.length, k = targets.length, dim = 1 << k;
    let mask = 0, want = 0, moved = 0;
    controls.forEach((q, i) => { mask |= 1 << q; if (pattern[i] !== 0) want |= 1 << q; });
    for (const q of targets) moved |= 1 << q;
    if (k === 0) { const [a, b] = matrix[0][0]; for (let i = 0; i < size; i++) if ((i & mask) === want) { const x = re[i], y = im[i]; re[i] = a * x - b * y; im[i] = a * y + b * x; } return this; }
    if (k === 1) {
      const bit = moved, [[[ar, ai], [br, bi]], [[cr, ci], [dr, di]]] = matrix;
      for (let from = 0; from < size; from += 2 * bit) for (let i = from, to = from + bit; i < to; i++) {
        if ((i & mask) !== want) continue;
        const j = i | bit, x = re[i], y = im[i], u = re[j], v = im[j];
        re[i] = ar * x - ai * y + br * u - bi * v; im[i] = ar * y + ai * x + br * v + bi * u;
        re[j] = cr * x - ci * y + dr * u - di * v; im[j] = cr * y + ci * x + dr * v + di * u;
      }
      return this;
    }
    const at = new Array(dim), x = new Float64Array(dim), y = new Float64Array(dim), offset = Array.from({ length: dim }, (_, m) => targets.reduce((s, q, b) => s | (m >> b & 1) << q, 0));
    for (let i = 0; i < size; i++) {
      if (i & moved || (i & mask) !== want) continue;
      for (let m = 0; m < dim; m++) { const j = at[m] = i | offset[m]; x[m] = re[j]; y[m] = im[j]; }
      for (let m = 0; m < dim; m++) { let a = 0, b = 0; for (let l = 0; l < dim; l++) { const [p, q] = matrix[m][l]; a += p * x[l] - q * y[l]; b += p * y[l] + q * x[l]; } re[at[m]] = a; im[at[m]] = b; }
    }
    return this;
  }
  /** One op of the parser; gates of the program run their parts, each with the controls of the whole */
  run(op, controls = [], pattern = []) {
    const c = [...controls, ...op.qubits.slice(0, op.controls)], p = [...pattern, ...op.pattern];
    if (op.parts) for (const part of op.parts) this.run(part, c, p); else this.apply(op.matrix, op.qubits.slice(op.controls), c, p);
    return this;
  }
  /** How likely a measurement of this qubit gives 1 */
  one(q) { const bit = 1 << q; let p = 0; for (let i = 0; i < this.re.length; i++) if (i & bit) p += this.re[i] ** 2 + this.im[i] ** 2; return p; }
  /** The state after a measurement of the qubit gave this value */
  collapse(q, value) {
    const bit = 1 << q, p = value ? this.one(q) : 1 - this.one(q), f = p > 0 ? 1 / Math.sqrt(p) : 0;
    for (let i = 0; i < this.re.length; i++) if (((i & bit) !== 0) === !!value) { this.re[i] *= f; this.im[i] *= f; } else this.re[i] = this.im[i] = 0;
    return this;
  }
  flip(q) { const bit = 1 << q, { re, im } = this; for (let i = 0; i < re.length; i++) if (!(i & bit)) { const j = i | bit; [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } return this; }
  /** The arrow of one qubit in the Bloch sphere: shorter than 1 when it is entangled with others */
  bloch(q) {
    const bit = 1 << q, { re, im } = this;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < re.length; i++) if (!(i & bit)) { const j = i | bit; x += 2 * (re[i] * re[j] + im[i] * im[j]); y += 2 * (re[i] * im[j] - im[i] * re[j]); z += re[i] ** 2 + im[i] ** 2 - re[j] ** 2 - im[j] ** 2; }
    return [x, y, z];
  }
}

/** Runs the ops with chance where they measure. pick(p) → 0 or 1; each(state, bits, index) after every op */
export function walk(circuit, pick, each, upto = circuit.ops.length) {
  const s = new State(circuit.qubits.length), bits = new Array(circuit.bits.length).fill(0);
  for (let k = 0; k < upto; k++) { step(circuit.ops[k], s, bits, pick); each?.(s, bits, k); }
  return { state: s, bits };
}
function step(op, s, bits, pick) {
  if (op.cond && !op.cond.every(([b, v]) => bits[b] === v)) return;
  if (op.type === "measure") { const v = pick(s.one(op.qubits[0]), op); s.collapse(op.qubits[0], v); bits[op.bit] = v; }
  else if (op.type === "reset") { const v = pick(s.one(op.qubits[0]), op); s.collapse(op.qubits[0], v); if (v) s.flip(op.qubits[0]); }
  else if (op.type === "gate" || op.type === "phase") s.run(op);
}

/** Only measurements at the end: one state has all the answers. The chance of every number that the bits can show. */
function atOnce(circuit) {
  const touched = new Set(), quiet = circuit.ops.every((o) => { if (o.cond || o.type === "reset") return false; if (o.type === "measure") { touched.add(o.qubits[0]); return true; } return o.type === "barrier" || !o.qubits.some((q) => touched.has(q)); });
  if (!quiet) return null;
  const s = new State(circuit.qubits.length), where = [], size = 2 ** circuit.bits.length;
  for (const o of circuit.ops) if (o.type === "gate" || o.type === "phase") s.run(o); else if (o.type === "measure") where.push([o.qubits[0], o.bit]);
  const list = size <= 2 ** 21 ? new Float64Array(size) : new Map();
  for (let i = 0; i < s.re.length; i++) {
    const p = s.re[i] ** 2 + s.im[i] ** 2;
    if (p < 1e-14) continue;
    let key = 0;
    for (const [q, b] of where) key = i >> q & 1 ? key | 1 << b : key & ~(1 << b);
    if (list instanceof Map) list.set(key, (list.get(key) || 0) + p); else list[key] += p;
  }
  const keys = [], p = [];
  if (list instanceof Map) for (const [k, v] of list) { keys.push(k); p.push(v); } else for (let k = 0; k < size; k++) if (list[k] > 1e-12) { keys.push(k); p.push(list[k]); }
  return { keys, p };
}
const word = (key, n) => key.toString(2).padStart(n, "0");
/** Exact chances of the classical bits: every measurement splits the world in two. null when there are too many worlds. */
export function chances(circuit, limit = 600) {
  const { ops } = circuit, n = circuit.bits.length;
  if (!n || !ops.some((o) => o.type === "measure")) return null;
  const out = new Map(), count = (bits, p) => { if (p > 1e-12) { const key = bits.slice().reverse().join(""); out.set(key, (out.get(key) || 0) + p); } }, once = atOnce(circuit);
  if (once) { once.keys.forEach((k, i) => out.set(word(k, n), once.p[i])); return out; }
  let worlds = [{ s: new State(circuit.qubits.length), bits: new Array(n).fill(0), p: 1 }];
  for (const op of ops) {
    const next = [];
    for (const w of worlds) {
      if ((op.type === "measure" || op.type === "reset") && (!op.cond || op.cond.every(([b, v]) => w.bits[b] === v))) {
        const one = w.s.one(op.qubits[0]);
        for (const v of [0, 1]) { const p = v ? one : 1 - one; if (p < 1e-10) continue; const s = one > 1e-10 && one < 1 - 1e-10 && v === 0 ? w.s.copy() : w.s, bits = [...w.bits]; if (op.type === "measure") bits[op.bit] = v; next.push({ s, bits, p: w.p * p, v }); }
        for (const x of next.slice(-2)) if (x.v !== undefined) { x.s.collapse(op.qubits[0], x.v); if (op.type === "reset" && x.v) x.s.flip(op.qubits[0]); delete x.v; }
      } else { step(op, w.s, w.bits, () => 0); next.push(w); }
    }
    worlds = next;
    if (worlds.length > limit || worlds.length * worlds[0].s.re.length > 4e6) return null;
  }
  for (const w of worlds) count(w.bits, w.p);
  return out;
}

/** Throws the dice "shots" times: { counts: Map of bits → how often, exact: Map or null } */
export function shoot(circuit, shots, random = Math.random) {
  if (!circuit.ops.some((o) => o.type === "measure")) return { counts: new Map(), exact: null, shots: 0 };
  const counts = new Map(), n = circuit.bits.length, add = (k) => counts.set(k, (counts.get(k) || 0) + 1), once = atOnce(circuit), exact = once ? null : chances(circuit);
  if (once || exact) {
    const keys = once ? once.keys : [...exact.keys()], p = once ? once.p : [...exact.values()], steps = new Float64Array(p.length);
    let sum = 0;
    p.forEach((x, i) => { steps[i] = sum += x; });
    for (let i = 0; i < shots; i++) { const r = random() * sum; let a = 0, b = steps.length - 1; while (a < b) { const m = (a + b) >> 1; if (r < steps[m]) b = m; else a = m + 1; } add(once ? word(keys[a], n) : keys[a]); }
    return { counts, exact: exact || (keys.length <= 4096 ? new Map(keys.map((k, i) => [word(k, n), p[i]])) : null), shots };
  }
  const end = performance.now() + 4000;
  let done = 0;
  for (; done < shots && performance.now() < end; done++) add(walk(circuit, (p) => (random() < p ? 1 : 0)).bits.slice().reverse().join(""));
  return { counts, exact: null, shots: done };
}

/** The matrix of the whole circuit, a column for every basis state */
export function unitary(circuit) {
  const n = circuit.qubits.length, size = 2 ** n, columns = [];
  if (circuit.ops.some((o) => o.type === "measure" || o.type === "reset" || o.cond)) return null;
  for (let j = 0; j < size; j++) { const s = new State(n); s.re[0] = 0; s.re[j] = 1; for (const o of circuit.ops) if (o.type !== "barrier") s.run(o); columns.push(s); }
  return Array.from({ length: size }, (_, i) => columns.map((s) => [s.re[i], s.im[i]]));
}
