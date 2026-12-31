// Changes of a program that come from the drawing: they touch only the statements that are meant, so comments stay.
import { GATES } from "./gates.js";

const PI = Math.PI;
/** 1.5707963… → pi/2 (or π/2 for the drawing) */
export function angle(x, pretty = false) {
  if (Math.abs(x) < 1e-12) return "0";
  const p = pretty ? "π" : "pi";
  for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 32, 64, 128, 256]) {
    const n = (x / PI) * d, k = Math.round(n);
    if (k && Math.abs(n - k) < 1e-9 && Math.abs(k) <= 4 * d + 8) return `${k < 0 ? "-" : ""}${Math.abs(k) === 1 ? "" : Math.abs(k) + (pretty ? "" : "*")}${p}${d === 1 ? "" : `/${d}`}`;
  }
  return pretty ? String(+x.toFixed(2)) : String(+x.toPrecision(12));
}
export const three = (c) => /^3/.test(c.version || "") || [...c.statements].some((s) => s.kind === "qubit" || s.kind === "bit");

export function text(op, c) {
  const q = op.qubits.map((k) => c.qubits[k]).join(", "), when = op.cond ? (three(c) || op.cond.length === 1 && c.bits.length === 1 ? `if (${op.cond.map(([b, v]) => `${c.bits[b]} == ${v}`).join(" && ")}) ` : whole(op.cond, c)) : "";
  if (op.type === "measure") return `${when}${three(c) ? `${c.bits[op.bit]} = measure ${q};` : `measure ${q} -> ${c.bits[op.bit]};`}`;
  if (op.type === "reset") return `${when}reset ${q};`;
  if (op.type === "barrier") return `barrier ${op.qubits.length === c.qubits.length && c.qregs.size === 1 ? [...c.qregs.keys()][0] : q};`;
  const before = (op.mods || []).map((m) => (m.kind === "inv" ? "inv @ " : m.kind === "pow" ? `pow(${m.n}) @ ` : `${m.kind}${m.n > 1 ? `(${m.n})` : ""} @ `)).join("");
  return `${when}${before}${op.name}${op.params.length ? `(${op.params.map((p) => angle(p)).join(", ")})` : ""} ${q};`;
}
/** OpenQASM 2 compares a whole register: if (c == 2) */
function whole(cond, c) {
  for (const [name, r] of c.cregs) if (cond.length === r.size && cond.every(([b]) => b >= r.start && b < r.start + r.size)) return `if (${name} == ${cond.reduce((s, [b, v]) => s + v * 2 ** (b - r.start), 0)}) `;
  return `if (${cond.map(([b, v]) => `${c.bits[b]} == ${v}`).join(" && ")}) `;
}

const lineEnd = (t, at) => { const n = t.indexOf("\n", at); return n < 0 ? t.length : n; }, lineStart = (t, at) => t.lastIndexOf("\n", at - 1) + 1;
/** Takes a statement out, with its line when nothing else is on it */
function cut(t, from, to) {
  const a = lineStart(t, from), b = lineEnd(t, to), rest = t.slice(a, from) + t.slice(to, b);
  if (!rest.replace(/\/\/.*$/, "").trim()) return t.slice(0, a) + t.slice(Math.min(b + 1, t.length));
  return t.slice(0, from) + t.slice(to).replace(/^[ \t]/, "");
}
/** The comment behind a statement that has its line for itself: it moves with it */
export function comment(t, op) { const m = /^\s*(\/\/.*)$/.exec(t.slice(op.to, lineEnd(t, op.to))); return m && !t.slice(lineStart(t, op.from), op.from).trim() ? `  ${m[1]}` : ""; }
const siblings = (op, c) => c.ops.filter((o) => o.from === op.from && o.to === op.to);
/** Without this op. When its statement does more (h q; on a register), the others are written one by one. */
export function remove(t, op, c) {
  if (op.inner) throw new Error(`This gate comes from the ${op.inner === "for" ? "loop" : "block"} in line ${op.line}: change it in the program`);
  const all = siblings(op, c);
  if (all.length < 2) return cut(t, op.from, op.to);
  return t.slice(0, op.from) + all.filter((o) => o !== op).map((o) => text(o, c)).join(" ") + t.slice(op.to);
}
export function replace(t, op, c, next) {
  if (op.inner) throw new Error(`This gate comes from the ${op.inner === "for" ? "loop" : "block"} in line ${op.line}: change it in the program`);
  const all = siblings(op, c), prefix = /^if\s*\([^)]*\)\s*/.exec(t.slice(op.from, op.to))?.[0], line = prefix && all.length === 1 ? prefix + text({ ...next, cond: null }, c) : null;
  return t.slice(0, op.from) + (line ?? all.map((o) => text(o === op ? next : o, c)).join(" ")) + t.slice(op.to);
}
/** Puts a statement where a gate on these qubits in this column belongs */
export function insert(t, line, c, qubits, col, columns) {
  const touch = (o) => { const a = Math.min(...o.qubits), b = o.type === "measure" || o.cond ? c.qubits.length - 1 : Math.max(...o.qubits), x = Math.min(...qubits), y = Math.max(...qubits); return a <= y && x <= b; };
  let after = null, before = null;
  for (const o of c.ops) if (touch(o)) { if (o.col < col) after = o; else if (!before) before = o; }
  if (!after && !before && col >= (columns ?? 0)) after = c.ops.at(-1) || null;
  if (!after && !before && c.ops.length) { const earlier = c.ops.filter((o) => o.col < col); after = earlier.at(-1) || null; before = after ? null : c.ops[0]; }
  if (after) { const e = lineEnd(t, after.to); return t.slice(0, e) + "\n" + indent(t, after.from) + line + t.slice(e); }
  if (before) { const s = lineStart(t, before.from); return t.slice(0, s) + indent(t, before.from) + line + "\n" + t.slice(s); }
  const last = c.statements.at(-1), e = last ? lineEnd(t, last.to) : t.length;
  return t.slice(0, e) + (e && t[e - 1] !== "\n" ? "\n" : "") + line + (e === t.length ? "\n" : "") + t.slice(e);
}
const indent = (t, at) => /^[ \t]*/.exec(t.slice(lineStart(t, at)))[0];

/** One qubit (or bit) more or fewer: changes the size in the declaration of the last register */
export function resize(t, c, what, by) {
  const regs = what === "qubit" ? c.qregs : c.cregs, last = [...regs].pop();
  if (!last) return declare(t, c, what, Math.max(1, by));
  const [name, r] = last, st = c.statements.find((s) => s.from <= r.at && s.to >= r.at);
  if (r.size + by < 1) throw new Error(what === "qubit" ? "One qubit has to stay" : "One bit has to stay");
  const now = t.slice(st.from, st.to), re = /\[\s*\d+\s*\]/;
  const next = r.single ? now.replace(/^(qubit|bit)/, `$1[${1 + by}]`) : re.test(now) ? now.replace(re, `[${r.size + by}]`) : null;
  if (!next) throw new Error(`The size of ${name} is calculated: change it in the program`);
  let out = t.slice(0, st.from) + next + t.slice(st.to);
  if (r.single) out = out.replace(new RegExp(`\\b${name}\\b(?!\\s*\\[)`, "g"), (m, at) => (at > st.from + next.length ? `${name}[0]` : m));
  return out;
}
export function declare(t, c, what, size) {
  const line = three(c) ? `${what}[${size}] ${what === "qubit" ? "q" : "c"};` : `${what === "qubit" ? "qreg q" : "creg c"}[${size}];`;
  const decl = c.statements.filter((s) => /^(OPENQASM|include|qreg|creg|qubit|bit)$/.test(s.kind)).at(-1), e = decl ? lineEnd(t, decl.to) : 0;
  return e ? `${t.slice(0, e)}\n${line}${t.slice(e)}` : `OPENQASM 2.0;\ninclude "qelib1.inc";\n${line}\n${t}`;
}
/** The usual wires for a new gate dropped on qubit q: its other qubits below, or above at the bottom */
export function wires(name, q, n) {
  const g = GATES[name], need = name === "barrier" ? n : g ? g.qubits : 1;
  if (name === "barrier") return Array.from({ length: n }, (_, k) => k);
  if (need > n) throw new Error(`${name} needs ${need} qubits: add one with “+ qubit”`);
  const list = [q];
  for (let k = q + 1; list.length < need && k < n; k++) list.push(k);
  for (let k = q - 1; list.length < need; k--) list.push(k);
  return list;
}
