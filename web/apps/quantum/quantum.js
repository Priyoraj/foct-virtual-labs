// The Quantum lab: a circuit as a drawing and as an OpenQASM program, both can be changed; what comes out on the right.
import { toast, modal, saveToDisk, pickFiles, tryExample, downloadBlob } from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { $, store, el, loadMonaco, makeEditor, panes, splitter, examplesMenu, keys, status } from "/assets/js/lab.js";
import { parse } from "./qasm.js";
import { GATES, matrixOf } from "./gates.js";
import { walk, shoot, unitary, chances, State } from "./simulator.js";
import { Drawing, layout, tile, describe } from "./drawing.js";
import * as edits from "./edits.js";
import { histogram, table, spheres, matrix, amplitude } from "./results.js";
import { qiskit } from "./qiskit.js";
import { EXAMPLES } from "./examples.js";

const TABS = "foct.quantum.tabs", SPLIT = "foct.quantum.split", HSPLIT = "foct.quantum.hsplit", SHOTS = "foct.quantum.shots";
const START = `OPENQASM 3.0;\ninclude "stdgates.inc";\nqubit[2] q;\nbit[2] c;\n\nh q[0];\ncx q[0], q[1];\nc = measure q;\n`;
let monaco, editor, tabs, show, drawing, circuit = parse(""), columns = 0, step = null, chosen = null, luck = [], shown = null, timer = 0, lineMark = null;

// ---------------------------------------------------------------- from the text to everything else
const source = () => tabs.active.model.getValue();
function update() {
  clearTimeout(timer);
  const text = source(), at = chosen && circuit.ops.indexOf(chosen);
  circuit = parse(text);
  columns = layout(circuit);
  if (step !== null && step > columns) step = null;
  chosen = chosen && circuit.ops[at] && circuit.ops[at].name === chosen.name ? circuit.ops[at] : null;
  while (luck.length < circuit.ops.length) luck.push(Math.random());
  problems(circuit.errors);
  $("size").textContent = `${circuit.qubits.length} qubit${circuit.qubits.length === 1 ? "" : "s"} · ${circuit.ops.filter((o) => o.type === "gate").length} gates · depth ${columns}`;
  if (circuit.errors.length) status(circuit.errors.length === 1 ? "One mistake in the program" : `${circuit.errors.length} mistakes in the program`);
  else status(circuit.qubits.length ? "Ready" : "No qubits yet: qubit[2] q; makes two");
  redraw();
  if (!circuit.errors.length && circuit.qubits.length <= 17) run(false); else shown = null;
  render();
}
const soon = () => { clearTimeout(timer); timer = setTimeout(update, 220); };
function problems(list) {
  const box = $("problems");
  box.hidden = !list.length;
  box.replaceChildren(...list.map((e) => el("button", { type: "button", title: "Go to this line", onclick: () => { editor.setPosition({ lineNumber: e.line, column: e.col }); editor.revealLineInCenter(e.line); editor.focus(); } }, `Line ${e.line}: ${e.message}`)));
  const m = tabs.active.model;
  monaco.editor.setModelMarkers(m, "foct", list.map((e) => { const a = m.getPositionAt(e.at), b = m.getPositionAt(e.end ?? e.at + 1); return { severity: monaco.MarkerSeverity.Error, message: e.message, startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: Math.max(b.column, a.column + 1) }; }));
}

/** The state after the columns before the yellow line. Where something is measured, chance has decided (luck). */
function state() {
  const upto = step ?? columns, ops = circuit.ops.map((o, k) => ({ o, k })).filter(({ o }) => o.col < upto).sort((a, b) => a.o.col - b.o.col || a.k - b.k);
  let at = 0;
  return { ...walk({ ...circuit, ops: ops.map((x) => x.o) }, (p) => (luck[ops[at].k] < p ? 1 : 0), () => { at++; }), measured: ops.some(({ o }) => o.type === "measure" || o.type === "reset") };
}
function redraw() { drawing.draw(circuit, columns, { selected: chosen, step: step ?? columns }); bar(); $("where").textContent = columns ? `${step === null || step === columns ? "The end" : step ? `After column ${step} of ${columns}` : "The start"}` : ""; }

function run(again = true) {
  if (circuit.errors.length || !circuit.qubits.length) { shown = null; if (again) toast(circuit.errors.length ? "The program has a mistake: see below it." : "The circuit has no qubits yet.", "warn"); return; }
  const shots = +$("shots").value, t0 = performance.now(), any = circuit.ops.some((o) => o.type === "measure");
  if (any) shown = { ...shoot(circuit, shots), names: circuit.bits };
  else {
    const s = new State(circuit.qubits.length), exact = new Map();
    for (const o of circuit.ops) if (o.type === "gate" || o.type === "phase") s.run(o);
    for (let i = 0; i < s.re.length; i++) { const p = s.re[i] ** 2 + s.im[i] ** 2; if (p > 1e-9) exact.set(i.toString(2).padStart(s.n, "0"), p); }
    shown = { counts: new Map(), exact, shots: 0, names: circuit.qubits, sure: true };
  }
  if (again) { luck = luck.map(() => Math.random()); const ms = performance.now() - t0; status(any ? `${shown.shots.toLocaleString("en")} shot${shown.shots === 1 ? "" : "s"} in ${ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(1)} s`}${shown.shots < shots ? " (stopped after 4 seconds)" : ""}` : "Nothing is measured"); if (show.now === "gates" || show.now === "qiskit") show("results"); else render(); }
}

function render() {
  const now = show.now, box = $(now), n = circuit.qubits.length, bad = circuit.errors.length > 0, none = (t) => box.replaceChildren(el("p", { class: "placeholder" }, t));
  if (now === "gates") { if (!box.children.length) reference(box); return; }
  if (!n) { none(bad ? "The program has a mistake: see below it." : "Write a circuit on the left, put gates into the drawing, or open one from Examples."); return; }
  if (bad) { none("The program has a mistake: see below it. The results come back when it is corrected."); return; }
  if (now === "results") { if (!shown) run(false); if (shown) histogram(box, shown, { names: shown.names, sure: shown.sure }); return; }
  if (now === "qiskit") { const code = qiskit(circuit); box.replaceChildren(el("p", { class: "r-head" }, "The same circuit in Python, for a computer with Qiskit (pip install qiskit qiskit-aer). ", el("button", { type: "button", class: "btn btn-sm", onclick: () => copy(code) }, "Copy")), el("pre", {}, code)); return; }
  if (now === "matrix") { const clean = { ...circuit, ops: circuit.ops.filter((o) => o.type !== "measure" && !o.cond) }, no = circuit.ops.some((o) => o.type === "reset" || o.cond) ? "A circuit with reset or with conditions is not one matrix." : n > 6 ? `With ${n} qubits the matrix has ${(2 ** n).toLocaleString("en")} rows: too many to show. It is drawn for up to 6 qubits.` : null; matrix(box, no ? null : unitary(clean), n, no); return; }
  if (n > 17 && step === null && !shown) { none("Press Run: with so many qubits this takes a moment."); return; }
  const { state: s, bits, measured } = state(), where = step === null || step === columns ? "The state at the end." : step ? `The state after column ${step} (the yellow line).` : "The state at the start.";
  const note = `${where}${measured ? ` Chance decided at the measurement${bits.length ? `: ${circuit.bits.map((b, k) => `${b} = ${bits[k]}`).slice(0, 8).join(", ")}` : ""}.` : ""}`;
  if (now === "state") table(box, s, circuit.qubits, note); else spheres(box, s, circuit.qubits);
  if (measured) box.querySelector(".r-head").append(" ", el("button", { type: "button", class: "btn btn-sm", onclick: () => { luck = luck.map(() => Math.random()); render(); } }, "Measure again"));
}
function copy(t) {
  const done = () => toast("Copied."), old = () => { const x = el("textarea", { value: t }); document.body.append(x); x.select(); document.execCommand("copy"); x.remove(); done(); };       // (plain HTTP has no clipboard object)
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, old); else old();
}

// ---------------------------------------------------------------- changes in the drawing change the text
function write(next) {
  const m = tabs.active.model, old = m.getValue();
  if (next === old) return;
  let a = 0, b = 0;
  while (a < old.length && old[a] === next[a]) a++;
  while (b < old.length - a && b < next.length - a && old[old.length - 1 - b] === next[next.length - 1 - b]) b++;
  editor.pushUndoStop();
  m.pushEditOperations([], [{ range: monaco.Range.fromPositions(m.getPositionAt(a), m.getPositionAt(old.length - b)), text: next.slice(a, next.length - b) }], () => null);
  editor.pushUndoStop();
  update();
}
function attempt(fn) { try { if (circuit.errors.length) throw new Error("Correct the mistake in the program first."); fn(); } catch (e) { toast(e.message, "warn", 5000); } }
const FIRST = { rx: ["pi/2"], ry: ["pi/2"], rz: ["pi/2"], p: ["pi/4"], cp: ["pi/2"], crx: ["pi/2"], cry: ["pi/2"], crz: ["pi/2"], rxx: ["pi/2"], ryy: ["pi/2"], rzz: ["pi/2"], rzx: ["pi/2"], u: ["pi/2", "0", "pi"], cu3: ["pi/2", "0", "pi"], cu: ["pi/2", "0", "pi", "0"], u2: ["0", "pi"] };
function place(name, q, col) {
  attempt(() => {
    let text = source(), c = circuit;
    if (!c.qubits.length) { text = edits.declare(text, c, "qubit", 2); c = parse(text); layout(c); }
    const n = c.qubits.length;
    if (q === null) {                                                                 // a click: at the end of the first wire that is free
      const used = Array(n).fill(0);
      for (const o of c.ops) for (const k of o.qubits) used[k] = Math.max(used[k], o.col + 1);
      const looked = new Set(c.ops.filter((o) => o.type === "measure").map((o) => o.qubits[0]));
      q = name === "measure" ? Math.max(0, [...Array(n).keys()].find((k) => !looked.has(k)) ?? 0) : 0;
      col = 1e6;
    }
    let line;
    const w = edits.wires(name, q, n);
    if (name === "measure") {
      if (c.bits.length <= q) { text = c.bits.length ? edits.resize(text, c, "bit", q + 1 - c.bits.length) : edits.declare(text, c, "bit", n); c = parse(text); layout(c); }
      line = edits.three(c) ? `${c.bits[q]} = measure ${c.qubits[q]};` : `measure ${c.qubits[q]} -> ${c.bits[q]};`;
    } else if (name === "barrier") line = edits.text({ type: "barrier", qubits: w }, c);
    else if (name === "reset") line = `reset ${c.qubits[q]};`;
    else line = `${name}${FIRST[name] ? `(${FIRST[name].join(", ")})` : ""} ${w.map((k) => c.qubits[k]).join(", ")};`;
    const next = edits.insert(text, line, c, name === "measure" ? [q, n - 1] : w, col, columns), made = parse(next);
    write(next);
    const seen = new Set(c.ops.map((o) => edits.text(o, c) + o.col));
    chosen = circuit.ops.filter((o) => !/^(barrier|measure|reset)$/.test(o.type) && o.name === (GATES[name]?.alias || name) && o.qubits.join() === w.join()).find((o) => !seen.has(edits.text(o, made) + o.col)) || null;
    redraw();
  });
}
function move(op, q, col, part) {
  attempt(() => {
    const list = [...op.qubits], other = list.indexOf(q), text = source();
    if (op.type === "barrier") return;
    if (other >= 0) list[other] = list[part];
    list[part] = q;
    const next = { ...op, qubits: list };
    if (op.type === "measure" && circuit.bits[q]) next.bit = q;
    if (col === op.col || op.qubits.length > 1 && q !== op.qubits[part]) { chosen = { ...next, name: op.name }; write(edits.replace(text, op, circuit, next)); chosen = circuit.ops.find((o) => o.from === op.from && o.name === op.name) || null; redraw(); return; }
    const prefix = /^if\s*\([^)]*\)\s*/.exec(text.slice(op.from, op.to))?.[0] || "", line = prefix + edits.text({ ...next, cond: null }, circuit) + (circuit.ops.filter((o) => o.from === op.from).length === 1 ? edits.comment(text, op) : ""), without = edits.remove(text, op, circuit), c = parse(without), wide = layout(c);
    write(edits.insert(without, line, c, op.type === "measure" || op.cond ? [...list, circuit.qubits.length - 1] : list, col, wide));
    chosen = null; redraw();
  });
}
function erase(op) { attempt(() => { chosen = null; write(edits.remove(source(), op, circuit)); }); }
function select(op) {
  chosen = op;
  redraw();
  lineMark?.clear();
  if (op) { const a = tabs.active.model.getPositionAt(op.from), b = tabs.active.model.getPositionAt(op.to); lineMark = editor.createDecorationsCollection([{ range: new monaco.Range(a.lineNumber, 1, b.lineNumber, 1), options: { isWholeLine: true, className: "q-line" } }]); editor.revealLineInCenterIfOutsideViewport(a.lineNumber); $("drawing").focus({ preventScroll: true }); }
}
/** Beside the steps: what the chosen gate is, and its wires and angles to change */
function bar() {
  const box = $("gateBar"), op = chosen;
  if (!op) { box.replaceChildren(); return; }
  const c = circuit, change = (next) => attempt(() => { const from = op.from, name = op.name; write(edits.replace(source(), op, c, { ...op, ...next })); chosen = circuit.ops.find((o) => o.from === from && o.name === name) || null; redraw(); });
  const wire = (k) => el("select", { title: k < op.controls ? "Control" : "Qubit", "aria-label": k < op.controls ? "Control" : "Qubit", onchange: (e) => { const list = [...op.qubits], q = +e.target.value, other = list.indexOf(q); if (other >= 0) list[other] = list[k]; list[k] = q; change({ qubits: list }); } }, ...c.qubits.map((n, q) => el("option", { value: q, selected: q === op.qubits[k] }, n)));
  const parts = [el("b", {}, op.type === "gate" ? op.name : op.type)];
  if (op.type === "gate") op.params.forEach((p, k) => parts.push(el("input", { type: "text", value: edits.angle(p), title: "Angle: pi/2, 3*pi/4, 0.5 …", "aria-label": "Angle", spellcheck: false, onchange: (e) => { const v = parse(`qubit z; rz(${e.target.value}) z;`); if (v.errors.length) { toast("Write the angle as pi/2, 3*pi/4 or 0.5", "warn"); return; } change({ params: op.params.map((x, j) => (j === k ? v.ops[0].params[0] : x)) }); } })));
  if (op.type !== "barrier") parts.push(...op.qubits.map((_, k) => wire(k)));
  if (op.type === "measure") parts.push("→", el("select", { "aria-label": "Bit", onchange: (e) => change({ bit: +e.target.value }) }, ...c.bits.map((n, b) => el("option", { value: b, selected: b === op.bit }, n))));
  if (op.inner) parts.push(el("span", {}, `(line ${op.line})`)); else parts.push(el("button", { type: "button", class: "btn btn-sm", title: "Take it out (Delete)", onclick: () => erase(op) }, "Delete"));
  box.replaceChildren(...parts);
}

// ---------------------------------------------------------------- palette and list of gates
const PALETTE = [["h", "x", "y", "z", "s", "t", "sx"], ["rx", "ry", "rz", "p", "u"], ["cx", "cz", "ccx", "cp", "swap"], ["measure", "reset", "barrier"]];
const NAMES = { cz: "CZ", cp: "CP", measure: "", reset: "", barrier: "" }, ABOUT = { measure: "Measurement: the qubit decides for 0 or 1, the result goes into a bit", reset: "Puts the qubit back to |0⟩", barrier: "Keeps gates before it and after it apart (for the eye only)" };
function palette() {
  const box = $("palette");
  PALETTE.forEach((group, k) => {
    if (k) box.append(el("span", { class: "gap" }));
    for (const name of group) {
      const label = NAMES[name] ?? GATES[name].label, b = el("button", { type: "button", class: "p-gate", title: `${name}: ${ABOUT[name] || GATES[name].about}\nDrag it into the drawing, or click`, "aria-label": name }, tile(name, label));
      b.addEventListener("pointerdown", (e) => { if (!e.button) drawing.carry(e, name, el("div", {}, tile(name, label))); });
      b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); place(name, null, null); } });
      box.append(b);
    }
  });
  const size = (label, title, what, by) => el("button", { type: "button", class: "btn btn-sm", title, onclick: () => attempt(() => { if (by < 0) { const last = circuit.qubits.length - 1; if (circuit.ops.some((o) => o.type !== "barrier" && o.qubits.includes(last))) throw new Error(`There are gates on ${circuit.qubits[last]}: take them out first`); } write(edits.resize(source(), circuit, what, by)); }) }, label);
  box.append(el("span", { class: "spacer" }), size("+ qubit", "One qubit more", "qubit", 1), size("− qubit", "One qubit fewer", "qubit", -1));
}
function reference(box) {
  const m = (g) => { const A = matrixOf(g.name, [Math.PI / 2, Math.PI / 4, Math.PI / 8, 0].slice(0, g.params)); return A.length > 2 ? "" : A.map((r) => r.map((v) => amplitude(...v).padStart(9)).join(" ")).join("\n"); };
  box.replaceChildren(el("p", { class: "hint" }, "A click puts the gate at the end of the circuit. Before any gate: ctrl @, negctrl @, inv @ and pow(2) @ make new ones from it."), el("table", { class: "g-list" }, ...Object.values(GATES).filter((g) => !g.alias && g.name !== "id").map((g) => { const angles = ["θ", "φ", "λ", "γ"].slice(0, g.params), t = tile(g.name, g.controls && !/^(cx|ccx)$/.test(g.name) ? `C${g.label}`.slice(0, 4) : g.label.slice(0, 5)); return el("tr", { onclick: () => place(g.name, null, null) }, el("td", {}, t), el("td", {}, el("code", {}, `${g.name}${angles.length ? `(${angles.join(", ")})` : ""} ${["a", "b", "c", "d", "e"].slice(0, g.qubits).join(", ")};`)), el("td", {}, g.about), el("td", { class: "m" }, g.params ? "" : m(g))); })));
}

// ---------------------------------------------------------------- the language in the editor
function language() {
  monaco.languages.register({ id: "openqasm", extensions: [".qasm"] });
  monaco.languages.setLanguageConfiguration("openqasm", { comments: { lineComment: "//", blockComment: ["/*", "*/"] }, brackets: [["{", "}"], ["[", "]"], ["(", ")"]], autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }, { open: "\"", close: "\"" }] });
  monaco.languages.setMonarchTokensProvider("openqasm", {
    keywords: ["OPENQASM", "include", "qreg", "creg", "qubit", "bit", "gate", "opaque", "measure", "reset", "barrier", "if", "else", "for", "in", "const", "int", "uint", "float", "angle", "bool", "ctrl", "negctrl", "inv", "pow", "true", "false"], gates: Object.keys(GATES),
    tokenizer: { root: [[/\/\/.*$/, "comment"], [/\/\*/, "comment", "@block"], [/"[^"]*"/, "string"], [/\d+\.?\d*(e[-+]?\d+)?/i, "number"], [/[a-zA-Zπθφλ_][\wπθφλ]*/, { cases: { "@keywords": "keyword", "@gates": "type", "pi|tau|euler|π": "number", "@default": "identifier" } }], [/->|[-+*/^=<>!@]+/, "operator"]], block: [[/\*\//, "comment", "@pop"], [/./, "comment"]] },
  });
  monaco.languages.registerHoverProvider("openqasm", { provideHover(model, at) { const w = model.getWordAtPosition(at), g = w && Object.hasOwn(GATES, w.word) && GATES[w.word]; return g ? { contents: [{ value: `**${w.word}${g.params ? `(${["θ", "φ", "λ", "γ"].slice(0, g.params).join(", ")})` : ""}**: ${g.about}` }] } : null; } });
  monaco.languages.registerCompletionItemProvider("openqasm", {
    provideCompletionItems(model, at) {
      const w = model.getWordUntilPosition(at), range = new monaco.Range(at.lineNumber, w.startColumn, at.lineNumber, w.endColumn), K = monaco.languages.CompletionItemKind, S = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, wires = (n) => Array.from({ length: n }, (_, k) => `q[\${${k + 1}:${k}}]`).join(", ");
      return { suggestions: [
        ...Object.entries(GATES).map(([n, g]) => ({ label: n, kind: K.Function, detail: g.about, insertText: `${n}${g.params ? `(${["\${7:pi/2}", "\${8:0}", "\${9:pi}", "0"].slice(0, g.params).join(", ")})` : ""} ${wires(g.qubits)};`, insertTextRules: S, range })),
        ...Object.entries({ measure: "c[${1:0}] = measure q[${1:0}];", "measure all": "c = measure q;", reset: "reset q[${1:0}];", barrier: "barrier q;", if: "if (c[${1:0}] == 1) ${2:x} q[${3:1}];", for: "for int ${1:i} in [0:${2:3}] {\n  ${3:h} q[${1:i}];\n}", gate: "gate ${1:name} ${2:a, b} {\n  ${3:cx a, b;}\n}", qubit: "qubit[${1:2}] q;", bit: "bit[${1:2}] c;", ctrl: "ctrl @ ", inv: "inv @ " }).map(([n, t]) => ({ label: n, kind: K.Keyword, insertText: t, insertTextRules: S, range })) ] };
    },
  });
}

// ---------------------------------------------------------------- files, start
async function save(saveAs = false) {
  const t = tabs.active, r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "OpenQASM program" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() { for (const f of await pickFiles({ accept: ".qasm,.txt", multiple: true })) tabs.add(f.name, await f.file.text(), { handle: f.handle }); }
function loadExample(ex) {
  if (typeof ex.code !== "string") return;
  const words = ex.title.replace(/:.*$/, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length > 1 && words.join("-").length > 28) words.pop();
  step = null; chosen = null;
  tabs.add(words.join("-") + ".qasm", ex.code);
  editor.setPosition({ lineNumber: 1, column: 1 }); editor.setScrollTop(0);
  update();
  if (show.now === "gates" || show.now === "qiskit") show("results");
}
function picture() {
  const s = drawing.svg.cloneNode(true), css = [];
  for (const sheet of document.styleSheets) { try { for (const r of sheet.cssRules) if (/^\.(g-|c-|circuit)/.test(r.selectorText || "")) css.push(r.cssText); } catch { /* another site's */ } }
  const live = [...drawing.svg.querySelectorAll("*")], look = getComputedStyle(document.documentElement), vars = ["--surface", "--border-strong", "--faint", "--muted", "--gold", "--mono", "--font", "--text"].map((v) => `${v}:${look.getPropertyValue(v)}`).join(";");
  s.querySelectorAll(".c-step,.c-stephead,.c-tick,.c-tickline,title,[fill=transparent]").forEach((x) => x.remove());
  s.setAttribute("style", `${vars};background:${look.getPropertyValue("--surface")}`);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style"); style.textContent = css.join("\n"); s.prepend(style);
  if (live.length) downloadBlob(tabs.active.name.replace(/\.\w+$/, "") + ".svg", new Blob([new XMLSerializer().serializeToString(s)], { type: "image/svg+xml" }));
}
const HELP = `<ul style="padding-left:18px;line-height:1.7;margin:0">
  <li><b>Drawing and program are the same circuit.</b> Drag gates into the drawing or click them; drag a gate, a control or a target to another wire; click a gate to change its angle and wires, <kbd>Delete</kbd> takes it out. Or write the program: <code>h q[0];</code>, <code>cx q[0], q[1];</code>, <code>rx(pi/2) q[0];</code></li>
  <li><b>The yellow line</b> is where you look: click above a column, or use the arrows. <b>State</b> and <b>Bloch spheres</b> show the qubits at this point.</li>
  <li><b>Run</b> (<kbd>F5</kbd>) runs the circuit as often as “shots” says and counts what was measured. The first qubit is the last digit, as in Qiskit.</li>
  <li>The language is <b>OpenQASM</b> 2 or 3: <code>qubit[2] q;</code> <code>bit[2] c;</code> <code>c[0] = measure q[0];</code> <code>if (c[0] == 1) x q[1];</code> <code>for int i in [0:3] { h q[i]; }</code> <code>gate bell a, b { h a; cx a, b; }</code> <code>ctrl @ h q[0], q[1];</code> <code>inv @ s q[0];</code></li>
  <li>Up to 20 qubits. <b>Qiskit</b> has the same circuit as a Python program, for other computers and IBM's machines.</li></ul>`;

function heightSplit() {
  const line = $("hsplit"), top = $("drawing"), left = document.querySelector(".left"), set = (p) => { top.style.flexBasis = `${Math.min(75, Math.max(12, p))}%`; }, saved = store.get(HSPLIT, null);
  if (saved) set(saved);
  let from = null;
  line.onpointerdown = (e) => { from = [e.clientY, top.offsetHeight]; line.classList.add("drag"); line.setPointerCapture(e.pointerId); };
  line.onpointermove = (e) => { if (!from) return; const p = ((from[1] + e.clientY - from[0]) / left.offsetHeight) * 100; set(p); store.set(HSPLIT, Math.round(p)); };
  line.onpointerup = () => { from = null; line.classList.remove("drag"); };
  line.onkeydown = (e) => { const by = { ArrowUp: -4, ArrowDown: 4 }[e.key]; if (by) { const p = (top.offsetHeight / left.offsetHeight) * 100 + by; set(p); store.set(HSPLIT, Math.round(p)); } };
}
const go = (to) => { step = Math.max(0, Math.min(columns, to)); if (step === columns) step = null; redraw(); if (/^(state|bloch)$/.test(show.now)) render(); else show("state"); };

async function boot() {
  monaco = await loadMonaco();
  language();
  editor = makeEditor(monaco, $("editor"), { tabSize: 2 });
  drawing = new Drawing($("drawing"), { select, move, place, step: go, open: (op) => { const p = tabs.active.model.getPositionAt(op.from); editor.setPosition(p); editor.revealLineInCenter(p.lineNumber); editor.focus(); } });
  $("drawing").tabIndex = 0;
  $("drawing").addEventListener("keydown", (e) => { if ((e.key === "Delete" || e.key === "Backspace") && chosen) { e.preventDefault(); erase(chosen); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go((step ?? columns) + (e.key === "ArrowRight" ? 1 : -1)); } else if (e.key === "Escape") select(null); });
  show = panes(() => { if (tabs) render(); });
  $("shots").value = String(store.get(SHOTS, 1024));
  if (!$("shots").value) $("shots").value = "1024";
  tabs = new EditorTabs({ monaco, editor, bar: $("tabs"), key: TABS, language: () => "openqasm", ext: ".qasm", exts: /\.(qasm|txt)$/i, base: "circuit", tabSize: 2, template: () => START, onChange: () => { if (tabs) { step = null; chosen = null; lineMark?.clear(); update(); } } });
  tabs.restore(START);
  editor.onDidChangeModelContent(() => { lineMark?.clear(); soon(); });
  palette();
  keys({ monaco, editor, run: () => { update(); run(); }, save, open });
  $("btnRun").onclick = () => { update(); run(); };
  $("btnNew").onclick = () => tabs.newTab(); $("btnOpen").onclick = open; $("btnSave").onclick = () => save();
  $("shots").onchange = () => { store.set(SHOTS, +$("shots").value); run(); };
  $("toStart").onclick = () => go(0); $("back").onclick = () => go((step ?? columns) - 1); $("next").onclick = () => go((step ?? columns) + 1); $("toEnd").onclick = () => go(columns);
  examplesMenu({ lab: "quantum", groups: [["", Object.entries(EXAMPLES).map(([title, code]) => ({ title, code }))]], load: loadExample, commands: { picture, help: () => modal({ title: "Quantum circuits: quick help", html: HELP }) } });
  splitter(SPLIT); heightSplit();
  update();
  editor.focus();
  const tried = tryExample("quantum");
  if (tried) loadExample(tried);
}
boot().catch((e) => { console.error(e); status("Could not start: " + (e.message || e)); });
