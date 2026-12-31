// OpenQASM: version 2, and of version 3 what circuits need (qubit, bit, c = measure q, if, for, const, gate, ctrl @ inv @ pow @).
// parse(text) → { qubits: [name], bits, ops, errors, warnings, ... }. An op knows the statement (from, to, line) it comes from.
import { GATES, matrixOf, dagger, power } from "./gates.js";

export class QasmError extends Error { constructor(message, at, end) { super(message); this.at = at; this.end = end; } }
const MAX_QUBITS = 20, MAX_BITS = 30, MAX_OPS = 20000;

function lex(text) {
  const out = [], re = /\s+|\/\/[^\n]*|\/\*[^]*?\*\/|"[^"\n]*"|'[^'\n]*'|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-zπτθφλ_][\wπτθφλ]*)|(->|==|!=|<=|>=|&&|\|\||\*\*|\+\+|[-+*/^%(){}\[\];:,=<>@!#.])/gy;
  let at = 0;
  while (at < text.length) {
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m) throw new QasmError(`This character does not belong into a program: ${text[at]}`, at, at + 1);
    if (m[1] !== undefined) out.push({ kind: "number", value: +m[1], text: m[0], at, end: re.lastIndex });
    else if (m[2] !== undefined) out.push({ kind: "name", text: m[2], at, end: re.lastIndex });
    else if (m[3] !== undefined) out.push({ kind: "sign", text: m[3], at, end: re.lastIndex });
    else if (/^["']/.test(m[0])) out.push({ kind: "text", text: m[0].slice(1, -1), at, end: re.lastIndex });
    at = re.lastIndex;
  }
  out.push({ kind: "end", text: "the end", at: text.length, end: text.length });
  return out;
}

const FUNCTIONS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log, sqrt: Math.sqrt, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, asin: Math.asin, acos: Math.acos, atan: Math.atan, floor: Math.floor, ceiling: Math.ceil, abs: Math.abs, mod: (a, b) => a % b, pow: Math.pow };
const TYPES = /^(int|uint|float|angle|bool|const|complex|duration)$/;

const inside = (text, at) => { let deep = 0; for (const m of text.slice(0, at).matchAll(/\/\/[^\n]*|\/\*[^]*?\*\/|[{}]/g)) deep += m[0] === "{" ? 1 : m[0] === "}" ? -1 : 0; return deep > 0; };
export function parse(text) {
  const result = { qubits: [], bits: [], qregs: new Map(), cregs: new Map(), ops: [], gates: new Map(), errors: [], warnings: [], version: null, statements: [] };
  let t, i = 0;
  const line = (at) => { let n = 1; for (let k = text.indexOf("\n"); k >= 0 && k < at; k = text.indexOf("\n", k + 1)) n++; return n; };
  const fail = (message, token = t[i], end = token.end) => { throw new QasmError(message, token.at, Math.max(end, token.at + 1)); };
  const is = (s) => t[i].text === s && t[i].kind !== "text", eat = (s) => is(s) && (i++, true), need = (s, what) => { if (!eat(s)) { const before = t[i - 1]; if (s === ";" && before) throw new QasmError("A ; is missing here", before.end - 1, before.end); fail(`${what || `“${s}”`} is expected here, not ${t[i].text === "the end" ? "the end of the program" : `“${t[i].text}”`}`); } return t[i - 1]; };
  const name = (what) => { if (t[i].kind !== "name") fail(`${what} is expected here`); return t[i++]; };

  // ---- numbers: small functions of the names known when they run
  function expression(level = 0) {
    const order = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"]];
    if (level === order.length) return unary();
    let a = expression(level + 1);
    while (t[i].kind === "sign" && order[level].includes(t[i].text)) {
      const s = t[i++].text, x = a, y = expression(level + 1);
      a = { "||": (v) => +(x(v) || y(v)), "&&": (v) => +(x(v) && y(v)), "==": (v) => +(x(v) === y(v)), "!=": (v) => +(x(v) !== y(v)), "<": (v) => +(x(v) < y(v)), ">": (v) => +(x(v) > y(v)), "<=": (v) => +(x(v) <= y(v)), ">=": (v) => +(x(v) >= y(v)), "+": (v) => x(v) + y(v), "-": (v) => x(v) - y(v), "*": (v) => x(v) * y(v), "/": (v) => x(v) / y(v), "%": (v) => x(v) % y(v) }[s];
    }
    return a;
  }
  function unary() { if (eat("-")) { const x = unary(); return (v) => -x(v); } if (eat("+")) return unary(); if (eat("!")) { const x = unary(); return (v) => +!x(v); } const a = atom(); if (eat("^") || eat("**")) { const b = unary(); return (v) => a(v) ** b(v); } return a; }
  function atom() {
    const k = t[i];
    if (k.kind === "number") { i++; return () => k.value; }
    if (eat("(")) { const x = expression(); need(")"); return x; }
    if (k.kind === "name") {
      i++;
      if (k.text === "pi" || k.text === "π") return () => Math.PI;
      if (k.text === "tau" || k.text === "τ") return () => 2 * Math.PI;
      if (k.text === "euler") return () => Math.E;
      if (k.text === "true" || k.text === "false") return () => +(k.text === "true");
      if (eat("(")) { const f = FUNCTIONS[k.text]; if (!f) { i--; fail(`There is no function ${k.text}`, k); } const args = [expression()]; while (eat(",")) args.push(expression()); need(")"); return (v) => f(...args.map((a) => a(v))); }
      return (v) => { const x = v.get(k.text); if (typeof x !== "number") fail(`${k.text} has no value`, k); return x; };
    }
    return fail("A number is expected here");
  }

  // ---- qubits and bits: q, q[0], q[i], q[0:2]
  function operand(what = "A qubit") { const n = name(what); let index = null; if (eat("[")) { const a = expression(); index = [a]; if (eat(":")) { index.push(expression()); if (eat(":")) index.push(expression()); } need("]"); } return { n, index, end: t[i - 1].end }; }
  function resolve({ n, index, end }, scope, regs, what) {
    const local = scope.qubits?.get(n.text);
    if (local !== undefined) { if (index) fail(`${n.text} is a single qubit inside of a gate`, n, end); return [local]; }
    const r = regs.get(n.text);
    if (!r) { const other = regs === result.qregs ? result.cregs : result.qregs; fail(other.has(n.text) ? `${n.text} is made of ${regs === result.qregs ? "bits, not qubits" : "qubits, not bits"}` : `There is no ${what} ${n.text}. ${regs === result.qregs ? "qreg q[2]; or qubit[2] q; makes qubits" : "creg c[2]; or bit[2] c; makes bits"}`, n); }
    if (!index) return r.single ? [r.start] : Array.from({ length: r.size }, (_, k) => r.start + k);
    const v = index.map((f) => f(scope.values)), pick = v.length === 1 ? [v[0]] : [];
    if (v.length > 1) { const [a, b] = v.length === 2 ? [v[0], v[1]] : [v[0], v[2]], by = v.length === 3 ? v[1] : 1; for (let k = a; by > 0 ? k <= b : k >= b; k += by) pick.push(k); }
    return pick.map((k) => { if (k < 0) k += r.size; if (!Number.isInteger(k) || k < 0 || k >= r.size) fail(`${n.text} has only ${r.size} ${what}${r.size === 1 ? "" : "s"}: ${n.text}[0]${r.size > 1 ? ` to ${n.text}[${r.size - 1}]` : ""}`, n, end); return r.start + k; });
  }
  const push = (op, st) => { if (result.ops.length >= MAX_OPS) fail(`More than ${MAX_OPS} gates`, t[i - 1]); op.from = st.from; op.to = st.to; op.line = st.line; op.inner = st.inner; result.ops.push(op); return op; };

  // ---- applying a gate
  function modifiers() {
    const list = [];
    for (;;) {
      const k = t[i];
      if (/^(ctrl|negctrl|inv|pow)$/.test(k.text)) { i++; let n = null; if (eat("(")) { n = expression(); need(")"); } need("@"); list.push({ kind: k.text, n, k }); } else return list;
    }
  }
  function call() {
    const mods = modifiers(), g = name("The name of a gate"), params = [];
    if (eat("(")) { if (!is(")")) { params.push(expression()); while (eat(",")) params.push(expression()); } need(")"); }
    const args = [];
    if (!is(";")) { args.push(operand()); while (eat(",")) args.push(operand()); }
    return { mods, g, params, args };
  }
  /** Ops of a call for the given qubits. Gates that the program defines stay one op, with their parts inside. */
  function apply({ mods, g, params, args }, scope, st, out) {
    const def = result.gates.get(g.text), gate = def || GATES[g.text] || (g.text === "gphase" ? { params: 1, qubits: 0 } : null);
    if (!gate) fail(`There is no gate ${g.text}${/^(measure|reset|barrier)$/.test(g.text.toLowerCase()) ? `: write ${g.text.toLowerCase()}` : ""}`, g);
    const v = params.map((p) => p(scope.values)), wires = args.map((a) => resolve(a, scope, result.qregs, "qubit"));
    if (v.length !== gate.params) fail(`${g.text} takes ${gate.params ? `${gate.params} number${gate.params > 1 ? "s" : ""}: ${g.text}(${["θ", "φ", "λ", "γ"].slice(0, gate.params).join(", ")})` : "no numbers"}`, g);
    let controls = 0;
    const pattern = [];
    for (const m of mods) if (m.kind === "ctrl" || m.kind === "negctrl") { const n = m.n ? m.n(scope.values) : 1; controls += n; for (let k = 0; k < n; k++) pattern.push(m.kind === "ctrl" ? 1 : 0); }
    let all = gate.qubits + controls;
    if (g.text === "mcx" && wires.length >= 2) all = wires.length + controls;                                      // as many controls as are named
    if (wires.length !== all) fail(`${g.text} works on ${all} qubit${all === 1 ? "" : "s"}, here ${wires.length === 1 ? "is" : "are"} ${wires.length}`, g);
    const size = Math.max(1, ...wires.map((w) => w.length));
    if (wires.some((w) => w.length !== 1 && w.length !== size)) fail("These registers have different sizes", g);
    for (let k = 0; k < size; k++) {
      const q = wires.map((w) => (w.length === 1 ? w[0] : w[k]));
      if (new Set(q).size !== q.length) fail(`${g.text} needs different qubits`, g);
      let op;
      if (g.text === "gphase") op = { type: "phase", name: "gphase", params: v, qubits: q, controls, pattern, matrix: [[[Math.cos(v[0]), Math.sin(v[0])]]] };
      else if (def) {
        const inner = [], local = { values: new Map([...scope.values, ...def.names.map((n, j) => [n, v[j]])]), qubits: new Map(def.wires.map((w, j) => [w, q[controls + j]])) };
        for (const part of def.body) apply(part, local, st, inner);
        op = { type: "gate", name: g.text, own: true, params: v, qubits: q, controls, pattern, parts: inner, label: g.text };
      } else { const own = g.text === "mcx" ? wires.length - controls - 1 : gate.controls; op = { type: "gate", name: gate.alias || g.text, params: v, qubits: q, controls: controls + own, pattern: [...pattern, ...Array(own).fill(1)], matrix: matrixOf(g.text, v), label: gate.label }; }
      for (const m of [...mods].reverse()) {
        if (m.kind === "inv" || m.kind === "pow") {
          const n = m.kind === "inv" ? -1 : m.n(scope.values);
          op.changed = true;
          op.label = m.kind === "inv" ? `${op.label}†` : `${op.label}^${+n.toFixed(3)}`;
          if (op.parts) { if (!Number.isInteger(n)) fail("A gate of your own can only have a whole number as its power", m.k); const back = (list) => [...list].reverse().map((o) => (o.parts ? { ...o, parts: back(o.parts) } : { ...o, matrix: dagger(o.matrix) })); const one = n < 0 ? back(op.parts) : op.parts; op.parts = Array.from({ length: Math.abs(n) }, () => one).flat(); } else { try { op.matrix = power(op.matrix, n); } catch (e) { fail(e.message, m.k); } }
        }
      }
      op.mods = mods.map((m) => ({ kind: m.kind, n: m.n ? m.n(scope.values) : 1 }));
      if (out) out.push(op); else push(op, st);
    }
  }

  // ---- statements
  const top = { values: new Map() };
  function declare(map, list, n, size, single, what) {
    if (map.has(n.text) || (map === result.qregs ? result.cregs : result.qregs).has(n.text)) fail(`There is a register ${n.text} already`, n);
    if (!Number.isInteger(size) || size < 1) fail(`A register needs a size of 1 or more`, n);
    if (what === "qubit" && list.length + size > MAX_QUBITS) fail(`This lab simulates up to ${MAX_QUBITS} qubits: every one more doubles the work`, n);
    if (what === "bit" && list.length + size > MAX_BITS) fail(`Up to ${MAX_BITS} bits, please`, n);
    map.set(n.text, { start: list.length, size, single, at: n.at });
    for (let k = 0; k < size; k++) list.push(single ? n.text : `${n.text}[${k}]`);
  }
  function measure(targets, sources, st, k, cond) {
    if (targets.length !== sources.length) fail(`${sources.length} qubit${sources.length === 1 ? "" : "s"} cannot go into ${targets.length} bit${targets.length === 1 ? "" : "s"}`, k);
    sources.forEach((q, j) => push({ type: "measure", name: "measure", qubits: [q], bit: targets[j], cond }, st));
  }
  /** (c == 3), (c[0] == 1), (c[0]), (!c[0]), several with && → [[bit, value], ...] */
  function condition(scope) {
    const list = [];
    do {
      const no = eat("!"), a = operand("A bit"), bits = resolve(a, scope, result.cregs, "bit");
      let value = bits.length === 1 ? 1 : null;
      if (eat("==")) value = t[i].kind === "text" ? parseInt(t[i++].text.replace(/_/g, ""), 2) : unary()(scope.values);
      else if (eat("!=")) { value = unary()(scope.values); if (bits.length !== 1) fail("!= works with a single bit here", a.n); value = 1 - value; }
      if (value === null) fail(`${a.n.text} has ${bits.length} bits: compare it with a number, if (${a.n.text} == 1)`, a.n);
      if (no) value = 1 - value;
      bits.forEach((b, k) => list.push([b, Math.floor(value / 2 ** k) % 2]));
    } while (eat("&&"));
    return list;
  }
  function statement(scope, inner = null, cond = null) {
    const first = t[i], st = inner || { from: first.at, line: line(first.at), to: 0 }, startOps = result.ops.length;
    const close = () => { const e = need(";").end; if (!inner) { st.to = e; for (let k = startOps; k < result.ops.length; k++) result.ops[k].to = e; result.statements.push({ from: st.from, to: e, line: st.line, first: startOps, last: result.ops.length, kind: first.text }); } };
    if (eat("OPENQASM")) { const v = t[i++]; result.version = v.text; if (!/^[23](\.\d+)?$/.test(v.text)) fail("The versions are 2.0 and 3.0", v); return close(); }
    if (eat("include")) { const f = t[i++]; if (f.kind !== "text") fail("include needs a file name in quotes", f); if (!/^(qelib1|stdgates)\.inc$/.test(f.text)) fail(`Only "qelib1.inc" and "stdgates.inc" can be included; their gates are built in`, f); return close(); }
    if (is("qreg") || is("creg")) { const q = t[i++].text === "qreg", n = name("A name"); let size = 1; if (eat("[")) { size = expression()(scope.values); need("]"); } declare(q ? result.qregs : result.cregs, q ? result.qubits : result.bits, n, size, false, q ? "qubit" : "bit"); return close(); }
    if (is("qubit") || is("bit")) {
      const q = t[i++].text === "qubit"; let size = 1, single = true;
      if (eat("[")) { size = expression()(scope.values); need("]"); single = false; }
      const n = name("A name");
      declare(q ? result.qregs : result.cregs, q ? result.qubits : result.bits, n, size, single, q ? "qubit" : "bit");
      if (!q && eat("=")) { const k = need("measure", "measure"); measure(resolve({ n, index: null }, scope, result.cregs, "bit"), resolve(operand(), scope, result.qregs, "qubit"), st, k, cond); }
      return close();
    }
    if (is("gate") || is("opaque")) {
      const opaque = t[i++].text === "opaque", n = name("A name for the gate"), names = [], wires = [], body = [];
      if (eat("(")) { if (!is(")")) { names.push(name("A name").text); while (eat(",")) names.push(name("A name").text); } need(")"); }
      wires.push(name("A qubit").text); while (eat(",")) wires.push(name("A qubit").text);
      if (opaque) return close();
      need("{");
      const def = { names, wires, body, params: names.length, qubits: wires.length }, before = result.gates.get(n.text);
      while (!is("}")) { if (t[i].kind === "end") fail(`The } of the gate ${n.text} is missing`, n); if (eat("barrier")) { while (!is(";")) i++; need(";"); continue; } const c = call(); if (c.g.text === n.text && !before && !GATES[n.text]) fail("A gate cannot use itself", c.g); body.push(c); need(";"); }
      const last = need("}");
      result.gates.set(n.text, def);
      // try it once, so that mistakes inside show at once
      apply({ mods: [], g: n, params: names.map(() => () => 1), args: wires.map((w) => ({ n: { ...n, text: w }, index: null, end: n.end })) }, { values: new Map(scope.values), qubits: new Map(wires.map((w, k) => [w, k])) }, st, []);
      result.statements.push({ from: st.from, to: last.end, line: st.line, first: startOps, last: startOps, kind: "gate" });
      return undefined;
    }
    if (TYPES.test(first.text)) {
      while (TYPES.test(t[i].text)) { i++; if (eat("[")) { expression(); need("]"); } }
      const n = name("A name"); need("=", "A value: ="); scope.values.set(n.text, expression()(scope.values)); return close();
    }
    if (eat("barrier")) { const list = []; if (is(";")) list.push(...result.qubits.map((_, k) => k)); else do list.push(...resolve(operand(), scope, result.qregs, "qubit")); while (eat(",")); push({ type: "barrier", name: "barrier", qubits: [...new Set(list)] }, st); return close(); }
    if (eat("reset")) { for (const q of resolve(operand(), scope, result.qregs, "qubit")) push({ type: "reset", name: "reset", qubits: [q], cond }, st); return close(); }
    if (is("measure")) { const k = t[i++], q = resolve(operand(), scope, result.qregs, "qubit"); if (!eat("->")) fail("Where does the result go? measure q[0] -> c[0];", k); measure(resolve(operand("A bit"), scope, result.cregs, "bit"), q, st, k, cond); return close(); }
    if (eat("if")) {
      const wrap = inner || { ...st, inner: "if" };
      need("("); const c = condition(scope); need(")");
      const all = [...(cond || []), ...c], from = result.ops.length;
      block(scope, wrap, all);
      const other = result.ops.length;
      if (eat("else")) { if (c.length !== 1) fail("else works after a condition on one bit", first); block(scope, wrap, [...(cond || []), [c[0][0], 1 - c[0][1]]]); }
      if (!inner) finishBlock(st, wrap, from, other === result.ops.length && result.ops.length - from === 1);
      return undefined;
    }
    if (eat("for")) {
      const wrap = inner || { ...st, inner: "for" }, from = result.ops.length;
      if (TYPES.test(t[i].text)) i++;
      if (eat("[")) { expression(); need("]"); }
      const n = name("A name"); need("in", "in");
      const values = [];
      if (eat("[")) { const p = [expression()]; while (eat(":")) p.push(expression()); need("]"); const v = p.map((f) => f(scope.values)), [a, by, b] = v.length === 3 ? v : [v[0], 1, v[1]]; if (!by || !Number.isFinite(a + b)) fail("A range is written [0:3] or [0:2:8]", n); for (let k = a; by > 0 ? k <= b : k >= b; k += by) { values.push(k); if (values.length > 10000) fail("This loop is too long", n); } } else { need("{"); do values.push(expression()(scope.values)); while (eat(",")); need("}"); }
      const start = i, had = scope.values.get(n.text);
      if (!values.length) { skipBlock(); }
      for (const v of values) { i = start; scope.values.set(n.text, v); block(scope, wrap, cond); }
      if (had === undefined) scope.values.delete(n.text); else scope.values.set(n.text, had);
      if (!inner) finishBlock(st, wrap, from, false);
      return undefined;
    }
    if (/^(while|def|return|switch|extern|box|delay|let|input|output|array)$/.test(first.text) && t[i + 1].text !== ";") fail(`${first.text}: not in this lab`, first);
    // c = measure q;  c[0] = measure q[0];
    if (first.kind === "name" && (result.cregs.has(first.text) || scope.values.has(first.text))) {
      if (!result.cregs.has(first.text)) { i++; need("="); scope.values.set(first.text, expression()(scope.values)); return close(); }
      const a = operand("A bit"); need("="); const k = t[i]; if (!eat("measure")) fail("A bit gets its value from a measurement: c[0] = measure q[0];", k);
      measure(resolve(a, scope, result.cregs, "bit"), resolve(operand(), scope, result.qregs, "qubit"), st, k, cond);
      return close();
    }
    if (first.kind === "end") return undefined;
    const c = call(), from = result.ops.length;
    apply(c, scope, st);
    if (cond) for (let k = from; k < result.ops.length; k++) result.ops[k].cond = cond;
    return close();
  }
  function block(scope, st, cond) { if (eat("{")) { while (!is("}")) { if (t[i].kind === "end") fail("A } is missing"); statement(scope, st, cond); } need("}"); } else statement(scope, st, cond); }
  function skipBlock() { if (!eat("{")) { while (!is(";")) i++; i++; return; } let deep = 1; while (deep) { if (is("{")) deep++; if (is("}")) deep--; if (t[i].kind === "end") fail("A } is missing"); i++; } }
  function finishBlock(st, wrap, from, single) { const to = t[i - 1].end; for (let k = from; k < result.ops.length; k++) { result.ops[k].to = to; if (single) result.ops[k].inner = null; } result.statements.push({ from: st.from, to, line: st.line, first: from, last: result.ops.length, kind: wrap.inner, single }); }

  try {
    t = lex(text);
    while (t[i].kind !== "end") {
      try { statement(top); } catch (e) {
        if (!(e instanceof QasmError)) throw e;
        result.errors.push(e);
        if (result.errors.length > 20) break;
        if (inside(text, e.at)) break;                                      // inside of { }: what follows would only confuse
        const stuck = i;                                                              // go on after the next ;
        while (t[i].kind !== "end" && !is(";") && !(i > stuck && t[i].kind !== "end" && line(t[i].at) > line(t[i - 1].at))) i++;
        if (is(";")) i++;
      }
    }
  } catch (e) { if (!(e instanceof QasmError)) throw e; result.errors.push(e); }
  for (const e of result.errors) { e.line = line(e.at); e.col = e.at - text.lastIndexOf("\n", e.at - 1); }
  return result;
}
