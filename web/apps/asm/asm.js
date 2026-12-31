// FoCT Virtual Labs - Assembly lab: MIPS (MARS) and RISC-V (RARS) programs, step by step, with registers, memory, machine
// code, the datapath and the pipeline.
import { toast, modal, prompt, saveToDisk, pickFiles, tryExample, downloadBlob } from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { $, el, store, loadMonaco, makeEditor, panes, splitter, examplesMenu, keys, status } from "/assets/js/lab.js";
import { Console } from "/apps/code/console.js";
import { EXAMPLES } from "./examples.js";
import { Machine, ARCHS, REASON, guess } from "./machine.js";
import { decode, pipeline, takes, hex } from "./decode.js";
import { Datapath } from "./datapath.js";

const TABS = "foct.asm.tabs", ARCH = "foct.asm.arch";
const START = {
  mips: "# Adds two numbers\n.data\ntext:   .asciiz \"The sum is \"\n\n.text\n.globl main\nmain:\n    li   $t0, 25\n    li   $t1, 17\n    add  $t2, $t0, $t1\n\n    li   $v0, 4            # system call 4: print a string\n    la   $a0, text\n    syscall\n    li   $v0, 1            # 1: print an integer\n    move $a0, $t2\n    syscall\n    li   $v0, 10           # 10: end\n    syscall\n",
  rv: "# Adds two numbers\n.data\ntext:   .asciz \"The sum is \"\n\n.text\n.globl main\nmain:\n    li   t0, 25\n    li   t1, 17\n    add  t2, t0, t1\n\n    li   a7, 4             # system call 4: print a string\n    la   a0, text\n    ecall\n    li   a7, 1             # 1: print an integer\n    mv   a0, t2\n    ecall\n    li   a7, 10            # 10: end\n    ecall\n",
};
const EMPTY = { mips: ".data\n\n.text\n.globl main\nmain:\n\n    li   $v0, 10\n    syscall\n", rv: ".data\n\n.text\n.globl main\nmain:\n\n    li   a7, 10\n    ecall\n" };
const TRACE = 5000;                                       // steps that are kept for the pipeline

let monaco, editor, tabs, con, show, path;
let machine = null, built = "";                          // the program in the machine: architecture and text of the tab
let running = false, stop = false, waiting = false, started = false;
let before = null, trace = [], mark = null, view = { at: null, follow: "data" };
const breaks = new Map();                                 // tab -> Set of lines
const arch = () => $("arch").value;
const family = () => (arch() === "mips" ? "mips" : "rv");

// ---------------------------------------------------------------- assembling
const io = {
  print: (t) => con.write(t),
  async line() { waiting = true; status("The program waits for input: type below"); buttons(); const t = await con.readLine(); waiting = false; buttons(); return t === null ? null : t.replace(/\r?\n$/, ""); },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  async ask(text) { con.write(text + " "); return io.line(); },
  files: {
    made: new Map(),
    read(name) { const t = tabs.find(name); return this.made.get(name) || (t ? new TextEncoder().encode(t.model.getValue()) : null); },
    write(name, data) {
      this.made.set(name, data);
      if (!this.told?.has(name)) { (this.told ||= new Set()).add(name); con.html(el("button", { type: "button", class: "btn btn-sm", onclick: () => downloadBlob(name.split(/[\\/]/).pop(), new Blob([this.made.get(name)])) }, `Download ${name}`)); }
    },
  },
};

async function build() {
  const t = tabs.active, text = t.model.getValue(), is = guess(text);
  if (is && is !== arch() && !(is === "rv32" && arch() === "rv64")) { $("arch").value = is; store.set(ARCH, is); language(); toast(`This is a ${ARCHS[is].name} program.`); }
  const sign = `${arch()}|${t.name}|${tabs.tabs.map((x) => x.name + x.model.getValue()).join("|")}`;
  if (machine && built === sign && !machine.dead) return true;
  machine?.kill();
  machine = null;
  status("Assembling…");
  for (const x of tabs.tabs) monaco.editor.setModelMarkers(x.model, "foct", []);
  const m = new Machine(arch(), io);
  let problems;
  try { problems = await m.assemble(Object.fromEntries(tabs.tabs.map((x) => [x.name, x.model.getValue()])), t.name); } catch (e) { problems = [{ file: t.name, line: 1, col: 1, message: String(e.message || e) }]; m.ok = false; }
  if (problems.length) report(problems);
  if (!m.ok) { con.exit(`✖ ${problems.filter((p) => !p.warning).length} error(s): click one to go to its line.`, false); status("The program has errors"); render(); return false; }
  machine = m;
  built = sign;
  view = { at: null, follow: "data" };
  fresh();
  if ($("set").dataset.arch !== arch()) instructionSet();
  return true;
}

function report(problems) {
  const by = new Map();
  for (const p of problems) {
    con.html(el("span", { class: `diag ${p.warning ? "k-warn" : "k-err"}`, onclick: () => goTo(p.file, p.line, p.col) }, `${p.file}:${p.line}: ${p.warning ? "warning" : "error"}: ${p.message}\n`));
    if (!by.has(p.file)) by.set(p.file, []);
    by.get(p.file).push(p);
  }
  for (const t of tabs.tabs) {
    monaco.editor.setModelMarkers(t.model, "foct", (by.get(t.name) || []).map((p) => {
      const line = Math.min(Math.max(1, p.line), t.model.getLineCount());
      return { severity: p.warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error, message: p.message, startLineNumber: line, startColumn: t.model.getLineFirstNonWhitespaceColumn(line) || 1, endLineNumber: line, endColumn: t.model.getLineMaxColumn(line) };
    }));
  }
}
function goTo(file, line, col = 1) {
  const t = tabs.find(file);
  if (!t) return;
  tabs.activate(t);
  editor.revealLineInCenterIfOutsideViewport(line);
  editor.setPosition({ lineNumber: line, column: Math.max(1, col) });
  editor.focus();
}

/** The machine stands at the first instruction again. */
function fresh() {
  before = null;
  trace = [];
  started = false;
  render();
}
function reset() {
  if (!machine) return;
  if (waiting || machine.dead) { machine.kill(); machine = null; built = ""; con.cancelInput(); return build(); }
  machine.reset();
  fresh();
  status("At the start");
}

// ---------------------------------------------------------------- running
function breakpoints() {
  const out = [];
  for (const [name, lines] of breaks) for (const line of lines) { const s = machine.statements.find((x) => x.file === name && x.line >= line); if (s) out.push(s.address); }
  return out;
}

/** One instruction, remembered for the pipeline. */
async function one() {
  const m = machine, s = m.next();
  if (!s) return m.step();
  const d = decode(arch(), s.word, s.address, m.names), r = await m.step();
  if (trace.length < TRACE) trace.push({ d, text: s.basic, taken: !m.done && m.pc !== s.address + 4 });
  return r;
}

function ended(reason) {
  if (machine.core.getStopReason() !== REASON.END && (reason === REASON.EXIT || machine.done)) { con.exit(`✔ The program ended${machine.core.exitCode ? ` with code ${machine.core.exitCode}` : ""}.`, true); status("The program ended"); } else {
    con.exit(`The program ran past its last instruction. End it with a system call: ${arch() === "mips" ? "li $v0, 10 and syscall" : "li a7, 10 and ecall"}.`, false);
    status("The program ran past its end");
  }
}
function failed(e) {
  if (machine) con.write("\n");
  const line = e.line;
  con.html(el("span", { class: "diag k-err", onclick: () => line && goTo(e.sourcePath || tabs.active.name, line) }, `${line ? `${e.sourcePath || tabs.active.name}:${line}: ` : ""}${String(e.message || e).replace(/^Runtime exception at (0x\w+): /, "")}${e.address !== undefined ? ` (at ${hex(e.address)})` : ""}\n`));
  if (/no more input/.test(e.message)) con.system("The input ended with Ctrl+D.");
  status("The program stopped with an error");
}

async function run() {
  if (running) return;
  if (!machine || machine.done || started === "over") { con.clear(); io.files.made.clear(); io.files.told?.clear(); }
  if (!(await build())) return;
  if (machine.done || started === "over") { machine.reset(); fresh(); }
  const m = machine, speed = +$("speed").value, stops = breakpoints();
  running = started = true;
  stop = false;
  buttons();
  status("Running…");
  const rest = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  try {
    let reason = await one(), n = 1;
    while (!stop && !m.done && m === machine) {
      if (stops.includes(m.pc)) { status("At a breakpoint"); break; }
      if (reason === REASON.END || !m.next()) break;
      if (speed) { render(); await io.sleep(1000 / speed); if (stop) break; reason = await one(); continue; }
      if (n < TRACE) { reason = await one(); if (!(++n % 500)) { status(`Running… ${m.count.toLocaleString("en")} instructions`); await rest(); } } else {
        reason = await m.run(stops, 50000);
        if (reason === REASON.BREAKPOINT) { status("At a breakpoint"); break; }
        if (reason !== REASON.LIMIT) break;
        status(`Running… ${m.count.toLocaleString("en")} instructions`);
        await rest();
      }
    }
    if (m === machine && !m.dead) {
      if (m.done || reason === REASON.END || !m.next()) { started = "over"; ended(m.done ? REASON.EXIT : REASON.END); } else if (stop) status("Stopped");
    }
  } catch (e) { if (m === machine && !m.dead) { started = "over"; failed(e); } }
  running = false;
  buttons();
  render();
}

async function step() {
  if (running) return;
  if (!machine || built === "" || started === "over") { if (started === "over" || !machine) { con.clear(); } if (started === "over" && machine) { machine.reset(); fresh(); return; } }
  const was = built;
  if (!(await build())) return;
  if (was !== built) { status("Assembled: the first instruction is marked"); return; }
  if (machine.done) { machine.reset(); fresh(); return; }
  const m = machine;
  running = started = true;
  buttons();
  before = snapshot();
  try {
    const reason = await one();
    if (m === machine && !m.dead) { if (m.done || !m.next()) { started = "over"; ended(m.done ? REASON.EXIT : REASON.END); } else status(`${m.count} instruction${m.count === 1 ? "" : "s"}`); void reason; }
  } catch (e) { if (m === machine && !m.dead) { started = "over"; failed(e); } }
  running = false;
  buttons();
  render();
}

function back() {
  if (running || !machine) return;
  before = snapshot();
  if (!machine.back()) { toast("There is nothing to go back to."); return; }
  trace.pop();
  started = true;
  status("One instruction back");
  render();
}
function halt() {
  stop = true;
  if (waiting) { machine.kill(); machine = null; built = ""; con.cancelInput(); running = waiting = false; con.exit("■ Stopped.", false); status("Stopped"); buttons(); render(); }
}
function buttons() {
  $("btnRun").hidden = running;
  $("btnStop").hidden = !running;
  $("btnStep").disabled = running;
  $("btnReset").disabled = !machine || (running && !waiting);
  $("btnBack").disabled = running || !machine || !machine.canUndo;
}

// ---------------------------------------------------------------- the panels
const snapshot = () => ({ regs: machine.registers(), special: machine.special(), floats: machine.floats(), memory: view.bytes, at: view.at });
const number = (v, wide) => {
  const n = wide ? 64 : 32;
  switch ($("radix").value) {
    case "dec": return String(BigInt.asIntN(n, v));
    case "uns": return String(v);
    case "bin": return v.toString(2).padStart(n, "0").replace(/(.{8})(?=.)/g, "$1 ");
    default: return "0x" + v.toString(16).padStart(n / 4, "0");
  }
};

function render() {
  const s = machine && !machine.dead ? machine.next() : null, edited = machine && !built.startsWith(`${arch()}|${tabs.active.name}|`);
  $("now").replaceChildren(...(s ? [`Next: ${hex(s.address)}  `, el("b", {}, s.basic), `   ${s.source !== s.basic ? "(line " + s.line + ": " + s.source.replace(/\s+/g, " ") + ")" : ""}`] : [machine ? "The program has ended. Run or Step starts it again." : "Run assembles the program and starts it; Step goes one instruction at a time."]));
  $("count").textContent = machine && machine.count ? `${machine.count.toLocaleString("en")} instructions` : "";
  const t = s && tabs.find(s.file);
  mark?.clear();
  if (t && t === tabs.active && !edited) {
    mark = editor.createDecorationsCollection([{ range: new monaco.Range(s.line, 1, s.line, 1), options: { isWholeLine: true, className: "asm-now", linesDecorationsClassName: "asm-now-mark" } }]);
    if (started && started !== "over") editor.revealLineInCenterIfOutsideViewport(s.line);
  }
  ({ registers: drawRegisters, memory: drawMemory, program: drawProgram, datapath: drawDatapath, pipeline: drawPipeline })[show.now]?.();
  buttons();
}

function drawRegisters() {
  const box = $("regs"), wide = machine?.wide;
  box.className = `regs ${$("radix").value === "bin" ? "bin" : wide ? "wide" : ""}`;
  if (!machine || machine.dead) { box.replaceChildren(el("p", { class: "placeholder" }, "The registers appear here when a program is assembled.")); $("floats").replaceChildren(); return; }
  const now = machine.registers(), cell = (name, small, v, old, set) => el("div", { class: `reg${old !== undefined && old !== v ? " changed" : ""}${v === 0n ? " zero" : ""}`, title: `${name}: ${BigInt.asIntN(wide ? 64 : 32, v)} = 0x${v.toString(16)}${set ? ". Double-click to change it." : ""}`, ondblclick: set || null }, el("b", {}, name), el("i", {}, small), el("span", {}, number(v, wide)));
  const change = (i) => async () => {
    const t = await prompt(`New value of ${machine.names[i]}`, String(BigInt.asIntN(wide ? 64 : 32, now[i])), "A number, such as 25, -3 or 0x1f");
    if (t === null || !/^\s*-?(0x[\da-f]+|\d+)\s*$/i.test(t)) return;
    before = snapshot();
    machine.setRegister(i, t.trim().startsWith("-") ? -BigInt(t.trim().slice(1)) : BigInt(t.trim()));
    render();
  };
  box.replaceChildren(...now.map((v, i) => cell(machine.names[i], (machine.mips ? "$" : "x") + i, v, before?.regs[i], i && !running ? change(i) : null)),
    cell("pc", "", BigInt(machine.pc >>> 0), undefined), ...machine.special().map(([n, v], i) => cell(n, "", v, before?.special[i]?.[1])));
  $("floats").className = "regs";
  if ($("floatsBox").open) $("floats").replaceChildren(...machine.floats().map(([n, single, dbl], i) => el("div", { class: `reg${before && before.floats[i]?.join() !== [n, single, dbl].join() ? " changed" : ""}`, title: dbl ? `double: ${dbl}` : "" }, el("b", {}, n), el("span", {}, single || dbl))));
}

const ROWS = 16;
function drawMemory() {
  const box = $("memory");
  if (!machine || machine.dead) { box.replaceChildren(el("p", { class: "placeholder" }, "Run or step a program first.")); return; }
  if (view.at === null || (view.follow === "stack" && started)) view.at = view.follow === "stack" ? (machine.stack & ~15) - 32 : view.follow === "text" ? 0x400000 : 0x10010000;
  view.at >>>= 0;
  const bytes = machine.memory(view.at, ROWS * 16), old = before?.at === view.at ? before.memory : null, labels = new Map(machine.labels().map((l) => [l.address, l.name])), radix = $("radix").value;
  view.bytes = bytes;
  if (document.activeElement !== $("address")) $("address").value = hex(view.at);
  const sp = machine.stack, rows = [];
  for (let r = 0; r < ROWS; r++) {
    const at = (view.at + r * 16) >>> 0, cells = [];
    for (let w = 0; w < 4; w++) {
      const i = r * 16 + w * 4, v = BigInt((bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16 | bytes[i + 3] << 24) >>> 0), changed = old && [0, 1, 2, 3].some((k) => old[i + k] !== bytes[i + k]);
      cells.push(el("td", { class: `${changed ? "changed" : v === 0n ? "dim" : ""}`, title: `${hex(at + w * 4)}${at + w * 4 === sp ? " (the stack pointer)" : ""}` }, (at + w * 4 === sp ? "sp→ " : "") + number(v).replace(radix === "bin" ? / (?=.{8} .{8}$)/ : /$^/, " ")));
    }
    const names = [0, 4, 8, 12].map((k) => labels.get(at + k)).concat([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map((k) => labels.get(at + k))).filter(Boolean);
    rows.push(el("tr", {}, el("td", { class: "dim" }, hex(at)), cells, el("td", {}, bytes.slice(r * 16, r * 16 + 16).map((b) => (b > 31 && b < 127 ? String.fromCharCode(b) : "·")).join("")), el("td", { class: "label" }, names.join(", "))));
  }
  box.replaceChildren(el("table", { class: "sheet" }, el("thead", {}, el("tr", {}, ["Address", "+0", "+4", "+8", "+12", "Text", "Labels"].map((h) => el("th", {}, h)))), el("tbody", {}, rows)));
}
function seek(where) {
  if (!machine) return;
  if (where === "up" || where === "down") { view.follow = ""; view.at += where === "up" ? -128 : 128; } else if (["data", "stack", "text"].includes(where)) { view.follow = where; view.at = null; } else {
    const label = machine.labels().find((l) => l.name === where), n = label ? label.address : /^(0x[\da-f]+|\d+)$/i.test(where) ? Number(where) : NaN;
    if (Number.isNaN(n)) return toast("Type an address such as 0x10010000, or a label of the program.", "bad");
    view.follow = "";
    view.at = n - (n % 16);
  }
  if (view.at === null && view.follow === "stack") view.at = (machine.stack & ~15) - 32;
  drawMemory();
}

function drawProgram() {
  const box = $("program");
  if (!machine || machine.dead) { box.replaceChildren(el("p", { class: "placeholder" }, "The machine code appears here when a program is assembled.")); return; }
  const now = machine.pc, stops = new Set(breakpoints()), labels = new Map(machine.labels().map((l) => [l.address, l.name]));
  box.replaceChildren(el("table", { class: "sheet" }, el("thead", {}, el("tr", {}, ["", "Address", "Code", "Instruction", "Line", "Source"].map((h) => el("th", {}, h)))),
    el("tbody", {}, machine.statements.slice(0, 3000).map((s) => el("tr", { class: `at${s.address === now ? " on" : ""}`, onclick: () => goTo(s.file, s.line) }, el("td", { class: "bp" }, stops.has(s.address) ? "●" : ""), el("td", { class: "dim" }, hex(s.address)), el("td", {}, hex(s.word)), el("td", {}, s.basic), el("td", { class: "dim" }, s.line),
      el("td", {}, labels.has(s.address) ? el("span", { class: "label" }, labels.get(s.address) + ": ") : "", s.source.replace(/^\s*[\w.$]+:\s*/, "").replace(/\s+/g, " ")))))));
  box.querySelector("tr.on")?.scrollIntoView({ block: "nearest" });
}

function drawDatapath() {
  const s = machine && !machine.dead && machine.next();
  if (!s) { $("fields").replaceChildren(el("p", { class: "placeholder" }, "Step through a program: its next instruction appears here, taken apart, and lights up the parts of the processor that it uses.")); $("datapath").hidden = true; return; }
  $("datapath").hidden = false;
  const d = decode(arch(), s.word, s.address, machine.names), regs = machine.registers(), wide = machine.wide;
  d.isTaken = takes(d, regs, wide ? 64 : 32);
  $("fields").replaceChildren(el("span", { class: "fmt" }, `${d.format}-type`), ...d.fields.map((f) => el("div", { class: "field" }, el("div", { class: "n" }, `${f.name} ${f.from}–${f.to}`), el("div", { class: "v" }, f.value.toString(2).padStart(f.from - f.to + 1, "0")), el("div", { class: "t" }, f.note))));
  path ||= new Datapath($("datapath"));
  path.show({ d, pc: s.address, regs, names: machine.names, wide, read: (a) => { const n = /^(lb|lbu)\b/.test(s.basic) ? 1 : /^(lh|lhu)\b/.test(s.basic) ? 2 : /^ld\b/.test(s.basic) ? 8 : 4; const v = machine.memory(a, n).reduce((x, b, i) => x | BigInt(b) << BigInt(8 * i), 0n); return /u\b/.test(s.basic.split(" ")[0]) ? v : BigInt.asUintN(wide ? 64 : 32, BigInt.asIntN(8 * n, v)); } });
}

function drawPipeline() {
  const p = pipeline(trace, $("forwarding").checked), last = p.rows.slice(-24), box = $("pipeline");
  if (!last.length) { $("pipeInfo").textContent = ""; box.replaceChildren(el("p", { class: "placeholder" }, "Step through a program or run it: its instructions appear here as they go through a processor with five stages.")); return; }
  const n = trace.length;
  $("pipeInfo").textContent = `${n}${n === TRACE ? " (the first)" : ""} instructions, ${p.cycles} cycles, ${p.stalls} waiting, ${p.lost} lost after jumps: ${(p.cycles / n).toFixed(2)} cycles per instruction`;
  const from = last[0].IF, to = last[last.length - 1].WB;
  const cell = (r, c) => {
    const at = c < r.IF ? "" : c < r.ID ? "IF" : c < r.EX ? "ID" : c === r.EX ? "EX" : c === r.MEM ? "MEM" : c === r.WB ? "WB" : "";
    return el("td", { class: at ? `${at}${(at === "IF" && c > r.IF) || (at === "ID" && c > r.ID) ? " wait" : ""}` : "", title: at === "ID" && c > r.ID ? `waits for ${machine ? machine.names[r.waits] : "a register"}` : "" }, at);
  };
  const cycles = Array.from({ length: Math.min(80, to - from + 1) }, (_, i) => from + i);
  box.replaceChildren(el("table", { class: "pipe" }, el("thead", {}, el("tr", {}, el("th", {}, ""), cycles.map((c) => el("th", {}, c)))), el("tbody", {}, last.map((r) => el("tr", {}, el("td", { class: "ins" }, r.text), cycles.map((c) => cell(r, c)))))));
  box.scrollLeft = box.scrollWidth;
}

function instructionSet() {
  if (!machine) return;
  const list = machine.instructionSet(), box = $("set");
  box.dataset.arch = arch();
  instructionSet.list = list;
  const draw = () => {
    const q = $("find").value.trim().toLowerCase(), all = $("pseudo").checked;
    const found = list.filter((i) => (all || !i.pseudo) && (!q || i.name.toLowerCase().startsWith(q) || (q.length > 2 && `${i.example} ${i.about}`.toLowerCase().includes(q)))).slice(0, 300);
    box.replaceChildren(el("table", { class: "sheet" }, el("tbody", {}, found.map((i) => el("tr", {}, el("td", { class: "label" }, i.name), el("td", {}, i.example), el("td", { class: "wrap" }, i.about + (i.pseudo ? " (pseudo-instruction)" : "")))))));
  };
  $("find").oninput = draw;
  $("pseudo").onchange = draw;
  draw();
}

// ---------------------------------------------------------------- the editor
const WORDS = { mips: ".data .text .globl .word .half .byte .asciiz .ascii .space .align .float .double .eqv .macro .end_macro .include .extern .ktext .kdata", rv: ".data .text .globl .global .word .half .byte .dword .asciz .string .ascii .space .align .float .double .eqv .macro .end_macro .include .section" };
function register() {
  for (const id of ["asm-mips", "asm-rv"]) {
    monaco.languages.register({ id });
    monaco.languages.setLanguageConfiguration(id, { comments: { lineComment: "#" }, brackets: [["(", ")"]], autoClosingPairs: [{ open: "(", close: ")" }, { open: '"', close: '"' }], wordPattern: /[.$]?[A-Za-z_][\w.]*|\$?\d+/ });
    monaco.languages.setMonarchTokensProvider(id, { tokenizer: { root: [
      [/#.*$/, "comment"], [/"(?:\\.|[^"\\])*"/, "string"], [/'(?:\\.|[^'\\])'/, "string"], [/^\s*[\w.$]+:/, "type.identifier"], [/\.[a-z]\w*/, "keyword.directive"],
      ...(id === "asm-mips" ? [[/\$[a-z]*\d*/, "variable.predefined"]] : [[/\b(zero|ra|sp|gp|tp|fp|[tsa]\d+|x\d+|f[tsa]?\d+)\b/, "variable.predefined"]]),
      [/-?0x[\da-fA-F]+|-?\d+(\.\d+)?/, "number"], [/^\s*[a-z][\w.]*/, "keyword"], [/[a-z][\w.]*(?=\s)/, { cases: { "@default": "identifier" } }],
    ] } });
    const info = () => instructionSet.list || [];
    monaco.languages.registerHoverProvider(id, { provideHover(model, pos) {
      const w = model.getWordAtPosition(pos), found = w ? info().filter((i) => i.name === w.word.toLowerCase()) : [];
      return found.length ? { contents: found.slice(0, 4).map((i) => ({ value: `**\`${i.example}\`**${i.pseudo ? " (pseudo-instruction)" : ""}\n\n${i.about}` })) } : null;
    } });
    monaco.languages.registerCompletionItemProvider(id, { triggerCharacters: ["."], provideCompletionItems(model, pos) {
      const w = model.getWordUntilPosition(pos), range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn }, K = monaco.languages.CompletionItemKind;
      const names = [...new Map(info().map((i) => [i.name, i])).values()], labels = [...new Set([...model.getValue().matchAll(/^\s*([A-Za-z_][\w.]*):/gm)].map((m) => m[1]))];
      return { suggestions: [...names.map((i) => ({ label: i.name, insertText: i.name, detail: i.example, documentation: i.about, kind: K.Function, range })), ...WORDS[id === "asm-mips" ? "mips" : "rv"].split(" ").map((d) => ({ label: d, insertText: d, kind: K.Keyword, range })), ...labels.map((l) => ({ label: l, insertText: l, kind: K.Reference, range }))] };
    } });
  }
}
const languageOf = (text) => (guess(text) || arch()) === "mips" ? "asm-mips" : "asm-rv";
function language() { for (const t of tabs.tabs) monaco.editor.setModelLanguage(t.model, languageOf(t.model.getValue())); }

function toggleBreak(line) {
  const name = tabs.active.name, set = breaks.get(name) || new Set();
  if (!set.delete(line)) set.add(line);
  breaks.set(name, set);
  drawBreaks();
  if (show.now === "program") drawProgram();
}
let dots = null;
function drawBreaks() {
  dots?.clear();
  dots = editor.createDecorationsCollection([...(breaks.get(tabs.active.name) || [])].map((l) => ({ range: new monaco.Range(l, 1, l, 1), options: { glyphMarginClassName: "asm-bp", glyphMarginHoverMessage: { value: "Breakpoint" }, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } })));
}

async function save(saveAs = false) {
  const t = tabs.active, r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "Assembly program" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() {
  for (const f of await pickFiles({ accept: ".asm,.s,.S,.txt,.inc", multiple: true })) tabs.add(f.name, await f.file.text(), { handle: f.handle });
  language();
}
function loadExample(ex) {
  if (typeof ex.code !== "string") return;
  const is = guess(ex.code) || (/^RISC/.test(ex.title) ? "rv32" : "mips");
  $("arch").value = is;
  store.set(ARCH, is);
  const words = ex.title.replace(/^[^:]*:\s*/, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length > 1 && words.join("-").length > 28) words.pop();
  tabs.add(words.join("-") + (is === "mips" ? ".asm" : ".s"), ex.code);
  language();
  editor.setPosition({ lineNumber: 1, column: 1 });
  con.clear();
  machine?.kill();
  machine = null;
  built = "";
  build().then((ok) => ok && status(`Loaded “${ex.title}”: Run, or go through it with Step`));
}

function help() {
  const row = (n, what, inn, out) => `<tr><td><b>${n}</b></td><td>${what}</td><td>${inn}</td><td>${out}</td></tr>`, m = arch() === "mips", A = m ? "$a0" : "a0", V = m ? "$v0" : "a0", F = m ? "$f12" : "fa0", F0 = m ? "$f0" : "fa0";
  modal({ title: `Assembly lab: ${ARCHS[arch()].name}`, html: `<ul style="padding-left:18px;line-height:1.7;margin:0">
    <li><b>Run</b> (<kbd>F5</kbd>) assembles the open tab and runs it, at full speed or slowly; <b>Step</b> (<kbd>F10</kbd>) goes one instruction on, <b>Back</b> (<kbd>F9</kbd>) one back. A click left of the line numbers sets a breakpoint.</li>
    <li><b>Registers</b> and <b>Memory</b> mark what the last step changed; double-click a register to change it. <b>Program</b> shows the machine code. <b>Datapath</b> takes the next instruction apart and shows its way through the processor; <b>Pipeline</b> shows waiting cycles, with and without forwarding.</li>
    <li>MIPS programs run in MARS, RISC-V programs in RARS: their pseudo-instructions, directives, macros and system calls work. The lab sees by the registers which processor a program is for. Branches have no delay slot.</li>
    <li>System calls: the number goes into <code>${m ? "$v0" : "a7"}</code>, then <code>${m ? "syscall" : "ecall"}</code>.</li></ul>
    <table style="font-size:.88rem;border-collapse:collapse;margin-top:8px" cellpadding="4"><tr><th>No.</th><th>Does</th><th>Gets</th><th>Gives</th></tr>
    ${row(1, "print an integer", A, "")}${row(2, "print a float", F, "")}${row(3, "print a double", F, "")}${row(4, "print a string", `address in ${A}`, "")}${row(5, "read an integer", "", V)}${row(6, "read a float", "", F0)}${row(7, "read a double", "", F0)}${row(8, "read a string", `buffer ${A}, length ${m ? "$a1" : "a1"}`, "")}
    ${row(9, "get memory (heap)", `bytes in ${A}`, `address in ${V}`)}${row(10, "end the program", "", "")}${row(11, "print a character", A, "")}${row(12, "read a character", "", V)}${row(34, "print in hexadecimal", A, "")}${row(35, "print in binary", A, "")}${row(m ? 17 : 93, "end with a code", A, "")}</table>` });
}

async function boot() {
  monaco = await loadMonaco();
  register();
  $("arch").value = store.get(ARCH, "mips");
  editor = makeEditor(monaco, $("editor"), { glyphMargin: true, tabSize: 4, lineNumbersMinChars: 3 });
  con = new Console($("console"));
  $("console").addEventListener("click", () => con.focusInput());
  show = panes((name) => { document.querySelector(".right").classList.toggle("at-datapath", name === "datapath"); render(); });
  tabs = new EditorTabs({ monaco, editor, bar: $("tabs"), key: TABS, language: () => "asm-mips", ext: ".asm", exts: /\.(asm|s|inc|txt)$/i, base: "program", template: () => EMPTY[family()], onChange: () => { if (tabs) { drawBreaks(); render(); } } });
  tabs.restore(START[family()]);
  language();
  editor.onMouseDown((e) => { if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS) toggleBreak(e.target.position.lineNumber); });
  editor.onDidChangeModelContent(() => { mark?.clear(); });
  keys({ monaco, editor, run, save, open, more: { f10: step, f9: back, f2: reset, "ctrl+.": halt } });
  for (const [k, fn] of [["F10", step], ["F9", back], ["F2", reset]]) editor.addCommand(monaco.KeyCode[k], fn);
  $("arch").onchange = () => { store.set(ARCH, arch()); if (!tabs.tabs.some((t) => t.model.getValue().trim() && t.model.getValue() !== START.mips && t.model.getValue() !== START.rv)) tabs.active.model.setValue(START[family()]); language(); };
  $("btnRun").onclick = run;
  $("btnStop").onclick = halt;
  $("btnStep").onclick = step;
  $("btnBack").onclick = back;
  $("btnReset").onclick = reset;
  $("btnNew").onclick = () => tabs.newTab();
  $("btnOpen").onclick = open;
  $("btnSave").onclick = () => save();
  $("btnClear").onclick = () => con.clear();
  $("radix").value = store.get("foct.asm.radix", "hex");
  $("radix").onchange = () => { store.set("foct.asm.radix", $("radix").value); render(); };
  $("forwarding").onchange = drawPipeline;
  $("floatsBox").ontoggle = () => drawRegisters();
  for (const b of document.querySelectorAll("[data-mem]")) b.onclick = () => seek(b.dataset.mem);
  $("address").onkeydown = (e) => { if (e.key === "Enter") seek($("address").value.trim()); };
  const by = new Map();
  for (const [title, code] of Object.entries(EXAMPLES)) { const g = title.split(":")[0]; if (!by.has(g)) by.set(g, []); by.get(g).push({ title, code }); }
  examplesMenu({ lab: "asm", groups: [...by], load: loadExample, commands: { help } });
  splitter("foct.asm.split");
  await build();
  status("Ready: Run, or go through the program with Step");
  editor.focus();
  const tried = tryExample("asm");
  if (tried) loadExample(tried);
}
boot().catch((e) => { console.error(e); status("Could not start: " + (e.message || e)); });
