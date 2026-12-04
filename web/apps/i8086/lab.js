// FoCT Virtual Labs - 8086 Microprocessor Lab. Write MASM / TASM programs for the 8086 and run them on a simulated
// 8086 that shows what it does: the registers and flags change colour, the next instruction is explained, the last one
// is taken apart step by step (and animated inside the 8086's block diagram), the stack, the variables and memory, the
// program's screen and keyboard, and the boards a trainer kit drives (LEDs, 7-segment display, stepper motor, traffic
// lights, DAC, ADC, keypad, LCD, and the 8253, 8259, 8279 and 8251). Step, step over, step back, breakpoints, any speed
// from one instruction a second to faster than a real 8086.
//
// - Trainer kit (kit.js): the same machine with a kit's hex keypad and 7-segment display (EB, EW, ER, GO, SS, IB, OB).
// - DOS machine (dos.js): real DOS (FreeDOS) in the v86 emulator, with MASM and LINK (JWasm), DEBUG and EDIT; its
//   programs drive the same boards.
// - Practicals (practicals.js) with "Check my work" (checks.js: the program runs on hidden data in this simulator).
// - Exams: the tasks stay, the hints, checks and solutions go, and the student starts with files of the exam's own.
import { assemble, listingText } from "./asm.js";
import { Machine, PSP } from "./machine.js";
import { Bench, PRESETS } from "./devices.js";
import { CpuView, ScreenView, MemoryView, IoView, explain, fmtTime, DESC } from "./views.js";
import { disasm } from "./disasm.js";
import { hex2, hex4, hex5 } from "./cpu.js";
import { BenchView } from "./boards.js";
import { InsideView } from "./inside.js";
import { DebugView } from "./debug.js";
import {
  toast, modal, saveToDisk, pickFiles, downloadBlob, makeZip, toggleTheme, currentTheme, escapeHtml, tryExample,
  teacherMenu, watchTeacherExamples, exampleKey, examplesHidden,
} from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { EXAMPLES } from "./examples.js";
import { PRACTICALS } from "./practicals.js";
import { CHECKS } from "./checks.js";

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;
const LAB = "i8086";
const TABS_KEY = "foct.i8086.tabs", HOME_KEY = "foct.i8086.home", EXAM_KEY = "foct.i8086.exam", DONE_KEY = "foct.i8086.done", PREF_KEY = "foct.i8086.prefs";
const SOURCE = /^[\w.\- ]+\.(asm|inc|txt|lst|dat|bat|mac)$/i;
const LOADED = Date.now();
const SPEEDS = [
  { label: "1 a second", ips: 1 }, { label: "2 a second", ips: 2 }, { label: "5 a second", ips: 5 }, { label: "20 a second", ips: 20 },
  { label: "100 a second", ips: 100 }, { label: "2000 a second", ips: 2000 }, { label: "real", real: true }, { label: "Fastest", max: true },
];
const FIRST = `; 8086 Microprocessor Lab: write a program here, then Run (F5) or Step (F8) through it.
; Add two 16-bit numbers. The registers, flags and memory on the right change as it runs.

        .MODEL SMALL
        .STACK 100H
        .DATA
NUM1    DW      1234H
NUM2    DW      5678H
SUM     DW      ?
        .CODE
MAIN    PROC
        MOV     AX, @DATA       ; DS = the data segment
        MOV     DS, AX
        MOV     AX, NUM1        ; AX = 1234H
        ADD     AX, NUM2        ; AX = AX + 5678H
        MOV     SUM, AX         ; store the sum
        MOV     AH, 4CH         ; back to DOS
        INT     21H
MAIN    ENDP
        END     MAIN
`;
const EXAM_FIRST = `; Exam: write each answer in a file of its own (+ above, or Alt+N). Every file goes to your teacher.
        .MODEL SMALL
        .STACK 100H
        .DATA
        .CODE
MAIN    PROC
        MOV     AX, @DATA
        MOV     DS, AX

        MOV     AH, 4CH
        INT     21H
MAIN    ENDP
        END     MAIN
`;
const NEW_FILE = `        .MODEL SMALL
        .STACK 100H
        .DATA

        .CODE
MAIN    PROC
        MOV     AX, @DATA
        MOV     DS, AX

        MOV     AH, 4CH
        INT     21H
MAIN    ENDP
        END     MAIN
`;
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked or full */ } },
  raw(k) { try { return localStorage.getItem(k); } catch { return null; } },
  put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } },
};
const examState = () => { try { const s = window.__foctExam; return s && s.on && s.id ? s : null; } catch { return null; } };
const inExam = () => !!examState();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------- the lab's state
const prefs = Object.assign({ speed: 6, clock: 5, view: "screen", preset: "kit", boards: ["leds", "seg7"] }, store.get(PREF_KEY, {}) || {});
const bench = new Bench();
bench.setPreset(prefs.preset);
(prefs.boards || []).forEach((b, j) => { if (b) bench.plug(j, b); });

export const lab = {
  bench,
  machine: new Machine({ bench, clock: prefs.clock * 1e6 }),
  asm: null, loadedText: null, loadedName: null, state: "idle", running: false, lastTrace: null,
  lineOf: new Map(), addrOf: new Map(), labels: new Map(), breakpoints: new Map(), editLines: null,
  mode: "sim", views: {}, monaco: null, editor: null, tabs: null, current: null, animate: null,
};
window.i8086 = lab;

let monaco, editor, tabs, decorations = [], asmTimer = 0, checking = false;

function chip(kind, text) { $("chip").className = "chip " + kind; $("chipText").textContent = text; }
function status(text) { $("status").textContent = text; }
function savePrefs() { store.set(PREF_KEY, prefs); }

lab.canEdit = () => {
  if (lab.running) { toast("Pause the program first."); return false; }
  return true;
};

// ---------------------------------------------------------------------------------------------- assembling
function programTab() {
  const t = tabs.active;
  if (t && /\.(asm)$/i.test(t.name)) return t;
  return tabs.tabs.find((x) => /\.asm$/i.test(x.name)) || t;
}
function otherFiles() {
  const out = {};
  for (const t of tabs.tabs) out[t.name] = t.model.getValue();
  return out;
}
function assembleTab(t = programTab()) {
  const r = assemble(t.model.getValue(), { files: otherFiles() });
  r.name = t.name;
  return r;
}
function markers(t, r) {
  if (!monaco || !t) return;
  const ms = [];
  const lines = t.model.getLineCount();
  for (const e of r.errors) ms.push({ severity: monaco.MarkerSeverity.Error, message: e.message, startLineNumber: Math.max(1, Math.min(e.line || 1, lines)), endLineNumber: Math.max(1, Math.min(e.line || 1, lines)), startColumn: 1, endColumn: 400 });
  for (const e of r.warnings) ms.push({ severity: monaco.MarkerSeverity.Warning, message: e.message, startLineNumber: Math.max(1, Math.min(e.line || 1, lines)), endLineNumber: Math.max(1, Math.min(e.line || 1, lines)), startColumn: 1, endColumn: 400 });
  monaco.editor.setModelMarkers(t.model, "asm8086", ms);
  const bar = $("asmbar");
  if (r.errors.length) {
    const e = r.errors[0];
    bar.className = "asmbar bad";
    bar.textContent = `${r.errors.length} error${r.errors.length > 1 ? "s" : ""}: line ${e.line}: ${e.message}`;
    bar.onclick = () => { editor.revealLineInCenter(e.line || 1); editor.setPosition({ lineNumber: e.line || 1, column: 1 }); editor.focus(); };
  } else {
    const size = r.kind === "kit" ? r.sparse.length : r.kind === "com" ? Math.max(0, r.image.length - 0x100) : r.image.length;
    bar.className = "asmbar ok";
    bar.textContent = `${t.name}: assembled, ${size} bytes (${{ exe: ".EXE program", com: ".COM program", kit: "trainer-kit program at 0000:" + hex4(r.entry ? r.entry.off : 0x1000) }[r.kind]})${r.warnings.length ? ` · ${r.warnings.length} note${r.warnings.length > 1 ? "s" : ""}: ${r.warnings[0].message}` : ""}`;
    bar.onclick = null;
  }
}
function assembleSoon() {
  clearTimeout(asmTimer);
  asmTimer = setTimeout(() => {
    const t = programTab();
    if (!t || !/\.(asm|inc)$/i.test(t.name)) { $("asmbar").textContent = ""; return; }
    const r = assembleTab(t);
    markers(t, r);
    if (!lab.asm || lab.state === "idle") renderSide(r);
  }, 350);
}

// ---------------------------------------------------------------------------------------------- loading and running
function changedSinceLoad() {
  const t = programTab();
  return !lab.asm || !t || t.name !== lab.loadedName || t.model.getValue() !== lab.loadedText;
}
/** Assembles and loads the program. false when it has errors. */
function load({ quiet = false } = {}) {
  const t = programTab();
  if (!t || !/\.asm$/i.test(t.name)) { toast("Open an .ASM file (a program) first."); return false; }
  const r = assembleTab(t);
  markers(t, r);
  if (!r.ok) {
    renderSide(r);
    chip("bad", "Errors");
    status(`${r.errors.length} error(s): fix them, then run again.`);
    const e = r.errors[0];
    editor.revealLineInCenter(e.line || 1);
    if (!quiet) toast(`Line ${e.line}: ${e.message}`, "bad", 6000);
    return false;
  }
  stopLoop();
  const m = lab.machine;
  m.clock = prefs.clock * 1e6;
  m.load(r);
  lab.asm = r; lab.loadedText = t.model.getValue(); lab.loadedName = t.name;
  mapLines(r);
  m.cpu.undo = SPEEDS[prefs.speed].ips ? [] : null;
  lab.lastTrace = null;
  lab.state = "ready";
  if (lab.views.screen) lab.views.screen.draw(true);
  renderSide(r);
  chip("ok", "Ready");
  status(`${t.name} loaded at ${hex4(m.cpu.s[1])}:${hex4(m.cpu.ip)}. Run (F5) or Step (F8).`);
  refresh();
  return true;
}
function mapLines(r) {
  const m = lab.machine, seg = (name) => r.segments.find((s) => s.name === name);
  lab.lineOf = new Map(); lab.addrOf = new Map(); lab.labels = new Map();
  for (const l of r.lines) {
    const s = seg(l.seg);
    const a = r.kind === "kit" ? l.off : m.addr(s ? s.frame : 0, l.off);
    if (!lab.lineOf.has(a)) lab.lineOf.set(a, l.line);
    if (!lab.addrOf.has(l.line)) lab.addrOf.set(l.line, a);
  }
  for (const sym of r.symbols) {
    if ((sym.kind === "label" || sym.kind === "proc") && sym.seg != null) {
      const s = seg(sym.seg);
      lab.labels.set(r.kind === "kit" ? sym.off : m.addr(s ? s.frame : 0, sym.off), sym.name);
    }
  }
}
lab.labelAt = (a) => lab.labels.get(a) || "";
lab.variables = () => {
  const r = lab.asm;
  if (!r) return [];
  const m = lab.machine, out = [];
  for (const s of r.symbols) {
    if (s.kind !== "var" || s.seg == null || !(s.type > 0)) continue;
    const seg = r.segments.find((x) => x.name === s.seg);
    if (seg && seg.at != null) continue;
    const segv = r.kind === "kit" ? 0 : r.kind === "com" ? PSP : PSP + 0x10 + (seg ? seg.frame : 0);
    out.push({ name: s.name, type: s.type, lengthof: s.lengthof || 1, seg: segv, off: s.off, addr: ((segv << 4) + s.off) & 0xFFFFF });
  }
  return out;
};
lab.symbolAddress = (name) => { const v = lab.variables().find((x) => x.name === name.toUpperCase()); return v ? v.addr : null; };

function stopLoop() { lab.running = false; cancelAnimationFrame(lab.raf); updateButtons(); }

function breakpointAddrs() {
  const out = new Set();
  for (const line of lab.breakpoints.keys()) { const a = lab.addrOf.get(line); if (a != null) out.add(a); }
  return out;
}

async function run() {
  if (lab.mode !== "sim") return;
  if (lab.running) { pause(); return; }
  if (lab.state === "idle" || lab.state === "ended" || lab.state === "fault" || changedSinceLoad()) { if (!load()) return; }
  start();
}
function start() {
  const sp = SPEEDS[prefs.speed];
  lab.machine.cpu.undo = sp.ips ? lab.machine.cpu.undo || [] : null;
  lab.running = true; lab.state = "running"; lab.first = true; lab.lastT = performance.now(); lab.acc = 0.99;
  chip("warn", "Running");
  status(sp.max ? "Running as fast as it can…" : sp.real ? `Running at the speed of a real ${prefs.clock} MHz 8086…` : `Running ${sp.label}…`);
  lab.views.screen.waiting(false);
  updateButtons();
  lab.raf = requestAnimationFrame(frame);
}
function pause(why) {
  stopLoop();
  if (lab.state === "running") lab.state = "paused";
  chip("warn", "Paused");
  if (why !== "quiet") status("Paused. Step (F8), Run (F5) to go on, or Reset.");
  refresh(true);
}
function frame(t) {
  if (!lab.running) return;
  const m = lab.machine, sp = SPEEDS[prefs.speed];
  const dt = Math.min(100, Math.max(0, t - lab.lastT));
  lab.lastT = t;
  let stop = null;
  try {
    if (sp.ips) {
      lab.acc += (dt * sp.ips) / 1000;
      let n = Math.floor(lab.acc);
      lab.acc -= n;
      if (n > 50) n = 50;
      while (n-- > 0 && !stop) stop = stepOne(true);
    } else if (sp.real) {
      stop = asStop(m.run(Math.max(1, Math.floor((dt * m.clock) / 1000)), breakpointAddrs(), lab.first));
      lab.first = false;
    } else {
      const t0 = performance.now();
      const bps = breakpointAddrs();
      do { stop = asStop(m.run(300000, bps, lab.first)); lab.first = false; } while (!stop && performance.now() - t0 < 14);
    }
  } catch (e) {
    console.error(e);
    stop = { reason: "fault", text: "The simulator stopped: " + (e.message || e) };
  }
  refresh(!!sp.ips && sp.ips <= 20);
  if (stop) { handleStop(stop); return; }
  lab.raf = requestAnimationFrame(frame);
}
const asStop = (s) => (s.reason === "budget" ? null : s);

/** One instruction, remembering what it did (for the views). */
function stepOne(animated) {
  const m = lab.machine, cpu = m.cpu;
  if (!lab.first && lab.breakpoints.size && breakpointAddrs().has(cpu.lin(cpu.s[1], cpu.ip))) return { reason: "break" };
  lab.first = false;
  const before = { r: Array.from(cpu.r), s: Array.from(cpu.s), f: cpu.flags };
  const ip0 = cpu.ip, at = cpu.lin(cpu.s[1], cpu.ip), d = disasm((a) => m.mem[a], cpu.s[1], cpu.ip), c0 = cpu.cycles;
  cpu.trace = [];
  const s = m.step();
  const events = cpu.trace;
  cpu.trace = null;
  lab.lastTrace = { ...explain(m, before, events, `${hex4(before.s[1])}:${hex4(ip0)} ${d.text}`, cpu.cycles - c0), events, before, at, d, ip0 };
  if (lab.views.inside && animated !== false) lab.views.inside.show(lab.lastTrace, SPEEDS[prefs.speed].ips || 0);
  if (s.reason === "step") return null;
  return s;
}

function handleStop(s) {
  stopLoop();
  const m = lab.machine;
  switch (s.reason) {
    case "break": lab.state = "paused"; chip("warn", "Breakpoint"); status(`Stopped at the breakpoint on line ${lab.lineOf.get(m.cpu.lin(m.cpu.s[1], m.cpu.ip)) ?? "?"}. Step or Run to go on.`); break;
    case "input":
      lab.state = "waiting"; chip("warn", "Waiting for a key");
      status("The program waits for the keyboard: click the Screen and type.");
      showView("screen");
      lab.views.screen.waiting(true);
      lab.views.screen.focus();
      break;
    case "end": lab.state = "ended"; chip("ok", "Ended"); status(`${s.text} ${m.cpu.count} instructions, ${m.cpu.cycles.toLocaleString()} clocks = ${fmtTime(m.cpu.cycles / m.clock)} on a ${prefs.clock} MHz 8086.`); if (m.transcript) showView("screen"); break;
    case "halt": lab.state = "ended"; chip("ok", "Halted"); status(`${s.text} ${m.cpu.count} instructions, ${fmtTime(m.cpu.cycles / m.clock)} on a ${prefs.clock} MHz 8086.`); break;
    case "int3": lab.state = "paused"; chip("warn", "INT 3"); status("Stopped at INT 3 (a breakpoint in the program). Step or Run to go on."); break;
    default: lab.state = "fault"; chip("bad", "Stopped"); status(s.text || "The program stopped."); toast(s.text || "The program stopped.", "bad", 7000);
  }
  for (const n of m.notes.splice(0)) toast(n, "", 6000);
  refresh(true);
}

lab.keyIn = (ascii, scan) => {
  const m = lab.machine;
  m.key(ascii, scan);
  if (lab.state === "waiting") { lab.views.screen.waiting(false); start(); }
};

function step() {
  if (lab.mode !== "sim") return;
  if (lab.running) { pause(); return; }
  if (lab.state === "idle" || lab.state === "ended" || lab.state === "fault" || changedSinceLoad()) {
    if (!load()) return;
    status("Loaded: the arrow is at the first instruction. Step (F8) runs it.");
    return;
  }
  if (lab.state === "waiting") { showView("screen"); lab.views.screen.focus(); toast("The program waits for a key: type on the Screen."); return; }
  if (!lab.machine.cpu.undo) lab.machine.cpu.undo = [];
  lab.first = true;
  const s = stepOne(true);
  lab.state = "paused";
  chip("warn", "Paused");
  if (s) handleStop(s);
  else { status(lab.lastTrace ? `Ran ${lab.lastTrace.d.text} (${lab.lastTrace.cycles} clocks).` : ""); refresh(true); }
}
function stepOver() {
  if (lab.running) { pause(); return; }
  if (lab.state === "idle" || changedSinceLoad() || lab.state === "ended" || lab.state === "fault") { step(); return; }
  const m = lab.machine, cpu = m.cpu, d = disasm((a) => m.mem[a], cpu.s[1], cpu.ip);
  if (!/^(CALL|INT|LOOP|REP)/.test(d.text)) { step(); return; }
  const target = cpu.lin(cpu.s[1], (cpu.ip + d.len) & 0xFFFF), sp = cpu.r[4];
  const bps = breakpointAddrs();
  bps.add(target);
  cpu.undo = cpu.undo || [];
  const t0 = performance.now();
  let s;
  for (;;) {
    s = m.run(100000, bps, true);
    if (s.reason === "break" && cpu.lin(cpu.s[1], cpu.ip) === target && cpu.r[4] < sp) { continue; }
    if (s.reason !== "budget" || performance.now() - t0 > 3000) break;
  }
  lab.lastTrace = null;
  if (s.reason === "break" && cpu.lin(cpu.s[1], cpu.ip) === target) { lab.state = "paused"; chip("warn", "Paused"); status(`Stepped over ${d.text}.`); refresh(true); return; }
  if (s.reason === "budget") { lab.state = "paused"; status(`${d.text} is still running (3 s): press Run to let it go on.`); refresh(true); return; }
  handleStop(s);
}
function stepBack() {
  if (lab.running) pause("quiet");
  const cpu = lab.machine.cpu;
  if (!cpu.undo || !cpu.undo.length) { toast(SPEEDS[prefs.speed].ips ? "Nothing to undo yet." : "Step back remembers instructions run step by step or at the slower speeds."); return; }
  cpu.stepBack();
  lab.lastTrace = null;
  if (lab.state === "ended" || lab.state === "fault" || lab.state === "waiting") lab.state = "paused";
  chip("warn", "Paused");
  status(`Stepped back to ${hex4(cpu.s[1])}:${hex4(cpu.ip)} (${cpu.undo.length} more can be undone). The boards keep their state.`);
  lab.machine.video = true;
  refresh(true);
}
function reset() {
  if (!lab.asm) { load(); return; }
  stopLoop();
  load();
}

function updateButtons() {
  const b = $("btnRun");
  b.classList.toggle("running", lab.running);
  b.querySelector("span").textContent = lab.running ? "Pause" : lab.state === "paused" || lab.state === "waiting" ? "Continue" : "Run";
  b.title = lab.running ? "Pause (F5)" : "Assemble and run (F5)";
  $("btnBack").disabled = lab.running;
}

// ---------------------------------------------------------------------------------------------- the views
let lastRefresh = 0;
function refresh(full = true) {
  const m = lab.machine, now = performance.now();
  if (!full && now - lastRefresh < 30) return;
  lastRefresh = now;
  lab.views.cpu.update(m, lab.running && !SPEEDS[prefs.speed].ips ? null : lab.lastTrace);
  lab.views.screen.draw();
  lab.views.memory.update();
  lab.views.io.update();
  if (lab.views.bench) lab.views.bench.update();
  if (lab.views.inside && !lab.running) lab.views.inside.idle();
  $("readout").textContent = `${m.cpu.count.toLocaleString()} instructions · ${m.cpu.cycles.toLocaleString()} clocks · ${fmtTime(m.cpu.cycles / m.clock)} at ${prefs.clock} MHz`;
  highlight(!lab.running || SPEEDS[prefs.speed].ips);
  if (lab.mode === "kit" && lab.views.kit) lab.views.kit.update();
  updateButtons();
}
lab.refresh = () => refresh(true);

function highlight(show) {
  if (!editor) return;
  const m = lab.machine, cpu = m.cpu, t = tabs.active;
  const dec = [];
  for (const [line] of lab.breakpoints) {
    if (t && t.name === lab.breakpoints.get(line)) dec.push({ range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: "bp-glyph", glyphMarginHoverMessage: { value: "Breakpoint: click to remove" } } });
  }
  let line = null;
  if (show && lab.state !== "idle" && t && t.name === lab.loadedName && !changedSinceLoad()) {
    line = lab.lineOf.get(cpu.lin(cpu.s[1], cpu.ip)) ?? null;
    if (line) {
      dec.push({ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: "cur-line", glyphMarginClassName: lab.breakpoints.has(line) ? "bp-glyph cur-glyph" : "cur-glyph" } });
      const vr = editor.getVisibleRanges()[0];
      if (vr && (line < vr.startLineNumber || line > vr.endLineNumber)) editor.revealLineInCenter(line);
    }
  }
  decorations = editor.deltaDecorations(decorations, dec);
  const lst = $("listing").querySelector(".ln.cur");
  if (lst) lst.classList.remove("cur");
  if (line) { const el = $("listing").querySelector(`.ln[data-line="${line}"]`); if (el) el.classList.add("cur"); }
}

function showView(name) {
  document.querySelectorAll("#bottom .tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  for (const v of ["screen", "memory", "inside", "bench", "io", "debug"]) $("v" + v[0].toUpperCase() + v.slice(1)).hidden = v !== name;
  prefs.view = name; savePrefs();
  if (name === "screen") lab.views.screen.draw(true);
  if (name === "memory") lab.views.memory.update(true);
  if (name === "io") lab.views.io.update();
  if (name === "inside") lab.views.inside.redraw();
  if (name === "bench") lab.views.bench.update(true);
  if (name === "debug") lab.views.debug.focus();
}
lab.showView = showView;

// ---------------------------------------------------------------------------------------------- the side: listing and symbols
function renderSide(r) {
  if (!r) return;
  const lst = listingText(r).split("\n");
  const body = r.listing.length ? lst : [];
  let html = `<div class="paneTools"><button class="btn btn-sm" data-act="print">Print the listing</button><button class="btn btn-sm" data-act="copy">Copy</button></div>
    <p class="intro">Address and machine code of every line (R: the loader adds the program's segment there).${r.kind === "kit" ? " A trainer-kit program: key these bytes in at these addresses." : ""}</p><pre class="lst">`;
  let k = 0;
  for (const l of r.listing) {
    const text = body[k++];
    if (text == null) break;
    if (l.depth && /^\s*$/.test(l.text)) continue;
    const m = /^(.{4})  (.{20})(.*)$/.exec(text) || [null, "", "", text];
    html += `<span class="ln" data-line="${l.line}"><span class="a">${esc(m[1])}</span>  <span class="b">${esc(m[2])}</span>${esc(m[3])}</span>`;
  }
  html += "</pre>";
  if (r.errors.length) html += `<p class="intro" style="color:var(--bad)">${r.errors.length} error(s): ${r.errors.map((e) => `line ${e.line}: ${esc(e.message)}`).join("<br>")}</p>`;
  $("listing").innerHTML = html;
  const syms = r.symbols.filter((s) => s.kind !== "group");
  const kind = (s) => s.kind === "equ" ? "Number" : s.kind === "seg" ? "Segment" : s.type === -1 ? "Near label" : s.type === -2 ? "Far label" : { 1: "Byte", 2: "Word", 4: "Double word" }[s.type] || s.kind;
  $("symbols").innerHTML = syms.length ? `<table class="t"><tr><th>Name</th><th>Type</th><th>Segment:offset or value</th><th>Size</th></tr>${syms.map((s) => `<tr><td>${esc(s.name)}</td><td>${kind(s)}</td><td>${s.kind === "equ" ? hex4(s.value) + "H = " + s.value : s.seg != null ? `${esc(s.seg || "(program)")}:${hex4(s.off)}` : s.kind === "seg" ? frameOf(r, s.name) : ""}</td><td>${s.kind === "var" ? `${s.lengthof} x ${s.type}` : ""}</td></tr>`).join("")}</table>` : `<p class="intro">No symbols yet.</p>`;
}
function frameOf(r, name) { const s = r.segments.find((x) => x.name === name); return s ? (s.at != null ? `AT ${hex4(s.at)}H` : `paragraph ${hex4(s.frame)}H of the program`) : ""; }

$("listing").addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "print") { printListing(); return; }
  if (act === "copy") { const r = lab.asm || assembleTab(); navigator.clipboard?.writeText(listingText(r)).then(() => toast("Listing copied.")).catch(() => {}); return; }
  const ln = e.target.closest(".ln");
  if (ln && editor) { const n = Number(ln.dataset.line); editor.revealLineInCenter(n); editor.setPosition({ lineNumber: n, column: 1 }); editor.focus(); }
});
document.querySelector(".side .tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pane]");
  if (!b) return;
  document.querySelectorAll(".side .tabbar button").forEach((x) => x.classList.toggle("on", x === b));
  for (const p of ["practicals", "listing", "symbols"]) $(p).hidden = p !== b.dataset.pane;
  if (b.dataset.pane !== "practicals") renderSide(lab.asm && !changedSinceLoad() ? lab.asm : assembleTab());
});

function printListing() {
  const r = lab.asm && !changedSinceLoad() ? lab.asm : assembleTab();
  const t = programTab();
  const w = window.open("", "_blank", "noopener=no");
  if (!w) { toast("The browser blocked the print window."); return; }
  w.document.write(`<!doctype html><title>${esc(t.name)} - listing</title><style>body{font-family:Consolas,monospace;font-size:12px;margin:24px}pre{white-space:pre}h1{font:600 16px sans-serif}</style><h1>${esc(t.name)}: 8086 listing</h1><pre>${esc(listingText(r))}</pre>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}

// ---------------------------------------------------------------------------------------------- files
async function save(saveAs = false) {
  const t = tabs.active;
  const r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "8086 program" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() {
  const files = await pickFiles({ accept: ".asm,.inc,.txt,.lst", multiple: true });
  for (const f of files || []) {
    if (f.file.size > 300 * 1024) { toast(`${f.name} is too large to open here.`, "bad"); continue; }
    tabs.add(f.name.toUpperCase().replace(/\.([^.]+)$/, (m) => m.toUpperCase()), await f.file.text(), { handle: f.handle });
  }
}
/** Puts files into tabs; asks before replacing a tab that holds something else. */
async function putFiles(files, what) {
  const clash = Object.entries(files).filter(([n, t]) => tabs.find(n) && tabs.find(n).model.getValue() !== t).map(([n]) => n);
  if (clash.length) {
    const yes = await modal({
      title: `Replace ${clash.length === 1 ? clash[0] : "these files"}?`,
      html: `<p>${esc(what)} has ${clash.map((n) => `<code>${esc(n)}</code>`).join(", ")}, and so do your tabs. Replace yours?</p>`,
      actions: [{ label: "Cancel", value: false }, { label: "Replace", value: true, primary: true }],
    });
    if (!yes) return false;
  }
  for (const [name, text] of Object.entries(files)) {
    const t = tabs.find(name);
    if (t) { if (t.model.getValue() !== text) t.model.setValue(text); } else tabs.add(name, text, { activate: false });
  }
  tabs.activate(tabs.find(Object.keys(files)[0]));
  tabs.saveNow();
  return true;
}
lab.putFiles = (f, w) => putFiles(f, w);
lab.openDiskFile = async (name) => {
  const data = lab.machine.disk.get(name);
  if (!data) return;
  const text = new TextDecoder("latin1").decode(data);
  const act = await modal({ title: name, html: `<pre style="max-height:50vh;overflow:auto;font-family:var(--mono);font-size:.84rem;white-space:pre-wrap">${esc(text.slice(0, 20000))}</pre>`, actions: [{ label: "Close", value: 0 }, { label: "Download", value: 1 }, { label: "Open as a tab", value: 2, primary: true }] });
  if (act === 1) downloadBlob(name, new Blob([data]));
  if (act === 2) putFiles({ [name]: text }, "The file");
};

/** The program as a DOS file: .EXE (with its relocations) or .COM. */
function programFile(r) {
  if (r.kind === "com") return { name: ".COM", bytes: r.image.slice(0x100) };
  if (r.kind === "kit") return null;
  const hdr = 0x1C + r.fixups.length * 4, hdrPar = Math.ceil(hdr / 16), size = hdrPar * 16 + r.image.length;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out[0] = 0x4D; out[1] = 0x5A;
  v.setUint16(2, size % 512, true); v.setUint16(4, Math.ceil(size / 512), true); v.setUint16(6, r.fixups.length, true);
  v.setUint16(8, hdrPar, true); v.setUint16(10, 0, true); v.setUint16(12, 0xFFFF, true);
  v.setUint16(14, r.stack ? r.stack.frame : 0, true); v.setUint16(16, r.stack ? r.stack.off & 0xFFFF : 0, true);
  v.setUint16(20, r.entry ? r.entry.off : 0, true); v.setUint16(22, r.entry ? r.entry.frame : 0, true); v.setUint16(24, 0x1C, true);
  r.fixups.forEach((f, k) => { v.setUint16(0x1C + k * 4, f & 15, true); v.setUint16(0x1E + k * 4, f >> 4, true); });
  out.set(r.image, hdrPar * 16);
  return { name: ".EXE", bytes: out };
}
lab.programFile = programFile;

// ---------------------------------------------------------------------------------------------- practicals and checks
const exampleOf = (p) => EXAMPLES.find((e) => new RegExp(`^Practical ${p.id}:`).test(e.title));
const doneMarks = () => store.get(DONE_KEY, {}) || {};

function renderPracticals() {
  const box = $("practicals"), done = doneMarks(), exam = inExam(), p = lab.current;
  if (!p) {
    let html = `<p class="intro">The practicals of the 8086 microprocessor lab. Open one: <b>Start file</b> gives you a program to complete${exam ? "" : ", and <b>Check my work</b> runs yours on data you have not seen"}. The ones marked <i>board</i> use the interfacing boards.</p>`;
    for (const group of [...new Set(PRACTICALS.map((x) => x.group))]) {
      html += `<div class="group">${esc(group)}</div><ul class="plist">`;
      for (const x of PRACTICALS.filter((y) => y.group === group)) {
        html += `<li><button data-open="${x.id}"><span class="num">${x.id}</span><span>${esc(x.title)}</span>${done[x.id] && !exam ? '<span class="tick" title="Checked: done">&#10003;</span>' : x.boards ? '<span class="tag">board</span>' : ""}</button></li>`;
      }
      html += "</ul>";
    }
    box.innerHTML = html;
    return;
  }
  const i = PRACTICALS.indexOf(p), sol = exampleOf(p), c = CHECKS[p.id];
  const canCheck = !exam && c && typeof c.run === "function", hint = !exam && c?.hint;
  const showSol = sol && !exam && !examplesHidden(LAB, sol.title);
  box.innerHTML = `<div class="ptop"><button class="btn btn-sm btn-ghost" data-act="list">&larr; All practicals</button><span class="spacer"></span>
      <button class="btn btn-sm btn-ghost" data-act="prev" ${i ? "" : "disabled"}>&lsaquo; Previous</button>
      <button class="btn btn-sm btn-ghost" data-act="next" ${i < PRACTICALS.length - 1 ? "" : "disabled"}>Next &rsaquo;</button></div>
    <h2 class="ptitle"><small>Practical ${p.id}</small>${esc(p.title)}${done[p.id] && !exam ? ' <span class="tick" style="color:var(--ok)">&#10003;</span>' : ""}</h2>
    <div class="task">${p.task}</div>
    <div class="pbtns">${p.start ? `<button class="btn" data-act="start" title="${esc(p.file)}">Start file</button>` : ""}
      ${p.boards ? `<button class="btn" data-act="boards">Plug in the board${p.boards.filter(Boolean).length > 1 ? "s" : ""}</button>` : ""}
      ${canCheck ? '<button class="btn btn-run" data-act="check">Check my work</button>' : ""}
      ${hint ? '<button class="btn" data-act="hint">Hint</button>' : ""}
      ${showSol ? '<button class="btn" data-act="solution" data-foct-examples>Solution</button>' : ""}</div>
    ${hint ? `<div class="hint" id="hintBox" hidden>${c.hint}</div>` : ""}
    <div id="resultBox"></div>`;
  const solBtn = box.querySelector('[data-act="solution"]');
  if (solBtn) exampleKey(solBtn, sol.title);
}

$("practicals").addEventListener("click", async (e) => {
  const openBtn = e.target.closest("[data-open]");
  if (openBtn) { lab.current = PRACTICALS.find((p) => p.id === openBtn.dataset.open); renderPracticals(); $("practicals").scrollTop = 0; return; }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  const i = PRACTICALS.indexOf(lab.current);
  if (act === "list") lab.current = null;
  else if (act === "prev") lab.current = PRACTICALS[Math.max(0, i - 1)];
  else if (act === "next") lab.current = PRACTICALS[Math.min(PRACTICALS.length - 1, i + 1)];
  else if (act === "hint") { const h = $("hintBox"); if (h) h.hidden = !h.hidden; return; }
  else if (act === "start") { if (await putFiles({ [lab.current.file]: lab.current.start }, "The start file")) toast(`${lab.current.file}: complete the program, then Run.`); return; }
  else if (act === "boards") { plugFor(lab.current); return; }
  else if (act === "solution") {
    const sol = exampleOf(lab.current);
    if (sol && await putFiles(sol.files, "The solution")) toast(`The solution is in ${Object.keys(sol.files).join(", ")}. Read it before you run it.`);
    return;
  } else if (act === "check") { check(lab.current); return; }
  renderPracticals();
  $("practicals").scrollTop = 0;
});

function plugFor(p) {
  if (!p.boards) return;
  p.boards.forEach((b, j) => { if (b) bench.plug(j, b); });
  prefs.boards = bench.boards.map((b) => (b ? b.kind : null)); savePrefs();
  if (lab.views.bench) lab.views.bench.rebuild();
  if (lab.mode === "sim") showView("bench");
  toast(`Plugged in: ${p.boards.map((b, j) => (b ? `J${j + 1} ${b}` : "")).filter(Boolean).join(", ")}.`);
}

async function check(p) {
  const box = $("resultBox"), btn = $("practicals").querySelector('[data-act="check"]');
  const t = programTab();
  if (!t || !/\.asm$/i.test(t.name)) { toast("Open your program (an .ASM tab) first."); return; }
  if (checking) return;
  checking = true; btn.disabled = true;
  if (lab.running) pause("quiet");
  box.innerHTML = '<p class="intro">Assembling your program and running it on test data&hellip;</p>';
  await sleep(30);
  let r;
  try {
    const src = t.model.getValue();
    const res = assemble(src, { files: otherFiles() });
    if (!res.ok) r = { results: [{ kind: "no", text: `The program does not assemble: line ${res.errors[0].line}: ${res.errors[0].message}` }] };
    else r = await CHECKS[p.id].run({ asm: res, source: src, assemble: (s) => assemble(s, { files: otherFiles() }), Machine, Bench, preset: bench.preset });
  } catch (e) {
    console.error(e);
    r = { results: [{ kind: "no", text: "The check did not finish: " + (e.message || e) }] };
  } finally { checking = false; btn.disabled = false; }
  if (lab.current !== p) return;
  const marks = { ok: "&#10003;", no: "&#10007;", note: "i" };
  const goals = r.results.filter((x) => x.kind !== "note"), good = goals.filter((x) => x.kind === "ok").length;
  const all = goals.length > 0 && good === goals.length;
  box.innerHTML = `<ul class="results">${r.results.map((x) => `<li class="${x.kind}"><span class="mark">${marks[x.kind]}</span><span>${esc(x.text)}</span></li>`).join("")}</ul>
    <p class="verdict ${all ? "ok" : ""}">${all ? `Done: practical ${p.id} is complete.` : `${good} of ${goals.length} right.`}</p>`;
  const done = doneMarks();
  if (all) done[p.id] = Date.now(); else delete done[p.id];
  store.set(DONE_KEY, done);
}

// ---------------------------------------------------------------------------------------------- modes
async function setMode(mode) {
  if (mode === lab.mode) return;
  if (lab.running) pause("quiet");
  const old = lab.mode;
  if (old === "kit" && lab.views.kit) lab.views.kit.leave();
  if (old === "dos" && lab.views.dos) lab.views.dos.leave();
  lab.mode = mode;
  $("lab").dataset.mode = mode;
  document.querySelectorAll(".modes button").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
  $("stageKit").hidden = mode !== "kit";
  $("stageDos").hidden = mode !== "dos";
  if (mode === "sim") {
    $("editPane").parentElement !== $("simgrid") && $("simgrid").prepend($("editPane"));
    lab.views.bench.moveTo($("vBench"));
    showView(prefs.view || "screen");
    chip("ok", lab.state === "idle" ? "Ready" : "Paused");
  } else if (mode === "kit") {
    if (!lab.views.kit) { const { KitView } = await import("./kit.js"); lab.views.kit = new KitView($("stageKit"), lab); }
    lab.views.kit.enter();
  } else {
    if (!lab.views.dos) { const { DosView } = await import("./dos.js"); lab.views.dos = new DosView($("stageDos"), lab); }
    lab.views.dos.enter();
  }
  prefs.mode = mode; savePrefs();
}
lab.setMode = setMode;
document.querySelector(".modes").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });

// ---------------------------------------------------------------------------------------------- menus, help, layout
async function portsDialog() {
  const p = PRESETS[bench.preset], h = (v) => hex4(v) + "H";
  const row = (name, key, regs) => `<tr><td>${name}</td><td><code>${regs.map((r, k) => `${r} ${h(p[key][0] + k * p[key][1])}`).join(", ")}</code></td></tr>`;
  const v = await modal({
    title: "I/O port addresses",
    html: `<p>The chips of the bench answer at these ports. Programs use <code>MOV DX, port</code> then <code>OUT DX, AL</code> or <code>IN AL, DX</code> (port numbers above 255 must be in DX).</p>
      <p><label>Address map <select id="presetSel">${Object.entries(PRESETS).map(([k, x]) => `<option value="${k}" ${k === bench.preset ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label></p>
      <table class="t">${row("8255 PPI-1 (J1)", "ppi1", ["A", "B", "C", "Control"])}${row("8255 PPI-2 (J2)", "ppi2", ["A", "B", "C", "Control"])}${row("8253 timer", "pit", ["C0", "C1", "C2", "Control"])}${row("8259 PIC", "pic", ["A0=0", "A0=1"])}${row("8279", "kdc", ["Data", "Command/status"])}${row("8251 USART", "usart", ["Data", "Control/status"])}</table>
      <p class="intro">8253: CLK 1.5 MHz on all three counters; OUT0 goes to the 8259's IR0, OUT1 to the speaker, OUT2 to the 8251's clock. 8259: IR1 is the 8279's interrupt, IR2 the 8251's RxRDY; the others are buttons on the Boards view.</p>`,
    actions: [{ label: "Close", value: false }, { label: "Use this map", value: true, primary: true }],
  });
  if (v) {
    const sel = document.getElementById("presetSel");
    if (sel && sel.value !== bench.preset) { bench.setPreset(sel.value); prefs.preset = sel.value; savePrefs(); toast(`Ports: ${PRESETS[sel.value].label}.`); if (lab.views.bench) lab.views.bench.rebuild(); }
  }
}

function help() {
  modal({
    title: "8086 Microprocessor Lab help",
    html: `<div class="help"><ul>
      <li><b>Simulator</b>: write a program (MASM or TASM syntax) and press <b>Run</b> (<kbd>F5</kbd>) or <b>Step</b> (<kbd>F8</kbd>). <b>Over</b> (<kbd>F10</kbd>) runs a whole CALL, INT or LOOP; <b>Back</b> (<kbd>Shift</kbd>+<kbd>F8</kbd>) undoes instructions. Click left of a line number for a breakpoint. The speed goes from 1 instruction a second to the speed of a real 8086 and faster.</li>
      <li>On the right: the <b>registers</b> and <b>flags</b> (click one to change it), the <b>next instruction</b> and what the last one did step by step, and the <b>stack</b>. Below the program: the program's <b>Screen</b> (click it to type), <b>Memory</b> (its variables, as bars for byte arrays, and a hex dump), <b>Inside the 8086</b> (the instruction moving through the BIU and the EU), the <b>Boards</b>, the <b>I/O</b> ports it used, and <b>Debug</b> (DEBUG's commands).</li>
      <li><b>Programs</b>: with <code>.MODEL SMALL</code> or <code>SEGMENT</code>s they are DOS .EXE programs (end with <code>MOV AH, 4CH</code> / <code>INT 21H</code>); <code>ORG 100H</code> without segments is a .COM program; without segments they are <b>trainer-kit programs</b> in segment 0000 at their ORG (1000H if none), ending with <code>HLT</code> or <code>INT 3</code>. BIOS and DOS services: INT 21H (keys, text, strings, files, time), INT 10H (text and mode 13H graphics), INT 16H, INT 1AH.</li>
      <li><b>Trainer kit</b>: a kit's keypad and display on the same 8086: EB / EW to key in bytes or words, ER for the registers, GO to run, SS to single-step, IB / OB for the ports. <b>Load the program</b> puts the assembled program into the kit's memory.</li>
      <li><b>DOS machine</b>: real DOS (FreeDOS) with <code>MASM</code>, <code>LINK</code> (JWasm), <code>DEBUG</code> and <code>EDIT</code>. Your tabs are its files, and its programs drive the same boards.</li>
      <li><b>Practicals</b>: <b>Start file</b> gives a program to complete, <b>Check my work</b> runs yours on data you have not seen. In an exam the tasks stay, without hints, checks or solutions, and each file goes to your teacher.</li>
      <li>The <b>listing</b> (on the left) has the address and machine code of every line, for the lab record: <i>Print the listing</i> in the menu.</li></ul></div>`,
  });
}

function initMenu() {
  const menu = $("menu"), btn = $("btnMenu");
  const item = (ex) => {
    const b = document.createElement("button");
    b.textContent = ex.title;
    if (ex.about) b.title = ex.about;
    b.onclick = async () => {
      menu.hidden = true;
      const files = ex.files || (ex.name ? { [ex.name]: ex.text } : null);
      if (files && await putFiles(files, "The example")) { toast(`${Object.keys(files).join(", ")}: in your tabs.`); if (ex.boards) plugFor(ex); }
    };
    return b;
  };
  for (const ex of EXAMPLES) $("examples").appendChild(exampleKey(item(ex), ex.title));
  watchTeacherExamples(LAB, (list) => teacherMenu($("examples"), list.filter((x) => typeof x.text === "string" && x.name), item));
  btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.hidden = true; });
  menu.addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (!cmd) return;
    menu.hidden = true;
    ({
      zip: () => downloadBlob("8086-lab.zip", makeZip(tabs.tabs.map((t) => ({ name: t.name, data: t.model.getValue() })))),
      listing: printListing, help, theme: toggleTheme, ports: portsDialog,
      exe: () => {
        const r = assembleTab();
        if (!r.ok) { toast("The program has errors."); return; }
        const f = programFile(r);
        if (!f) { toast("A trainer-kit program is not a DOS file: key it in on the trainer kit, or Load it there."); return; }
        downloadBlob(programTab().name.replace(/\.[^.]+$/, "") + f.name, new Blob([f.bytes]));
      },
    })[cmd]?.();
  });
}

function initSplits() {
  const drag = (el, target, vertical, invert = false) => {
    let on = false;
    el.addEventListener("pointerdown", (e) => { on = true; el.classList.add("drag"); el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => {
      if (!on) return;
      const r = target.parentElement.getBoundingClientRect();
      if (vertical) { const pct = ((e.clientY - r.top) / r.height) * 100; target.style.flex = `0 0 ${Math.min(85, Math.max(15, pct))}%`; }
      else if (invert) { const px = r.right - e.clientX; target.style.flex = `0 0 ${Math.min(r.width * 0.5, Math.max(200, px))}px`; }
      else { const pct = ((e.clientX - r.left) / r.width) * 100; target.style.flex = `0 0 ${Math.min(60, Math.max(12, pct))}%`; }
    });
    el.addEventListener("pointerup", () => { on = false; el.classList.remove("drag"); });
  };
  drag($("vsplit"), $("side"), false);
  drag($("vsplit2"), $("cpu"), false, true);
  drag($("hsplit"), $("editPane"), true);
}

// ---------------------------------------------------------------------------------------------- the editor
function loadMonaco() {
  return new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
  });
}
function language() {
  const mn = ["AAA", "AAD", "AAM", "AAS", "ADC", "ADD", "AND", "CALL", "CBW", "CLC", "CLD", "CLI", "CMC", "CMP", "CMPSB", "CMPSW", "CMPS", "CWD", "DAA", "DAS", "DEC", "DIV", "HLT", "IDIV", "IMUL", "IN", "INC", "INT", "INTO", "IRET",
    "JA", "JAE", "JB", "JBE", "JC", "JCXZ", "JE", "JG", "JGE", "JL", "JLE", "JMP", "JNA", "JNAE", "JNB", "JNBE", "JNC", "JNE", "JNG", "JNGE", "JNL", "JNLE", "JNO", "JNP", "JNS", "JNZ", "JO", "JP", "JPE", "JPO", "JS", "JZ",
    "LAHF", "LDS", "LEA", "LES", "LOCK", "LODSB", "LODSW", "LODS", "LOOP", "LOOPE", "LOOPNE", "LOOPNZ", "LOOPZ", "MOV", "MOVSB", "MOVSW", "MOVS", "MUL", "NEG", "NOP", "NOT", "OR", "OUT", "POP", "POPF", "PUSH", "PUSHF",
    "RCL", "RCR", "REP", "REPE", "REPNE", "REPNZ", "REPZ", "RET", "RETF", "RETN", "ROL", "ROR", "SAHF", "SAL", "SAR", "SBB", "SCASB", "SCASW", "SCAS", "SHL", "SHR", "STC", "STD", "STI", "STOSB", "STOSW", "STOS", "SUB", "TEST", "WAIT", "XCHG", "XLAT", "XLATB", "XOR"];
  const regs = ["AX", "BX", "CX", "DX", "SI", "DI", "SP", "BP", "AL", "AH", "BL", "BH", "CL", "CH", "DL", "DH", "CS", "DS", "SS", "ES"];
  const dirs = ["SEGMENT", "ENDS", "ASSUME", "PROC", "ENDP", "END", "DB", "DW", "DD", "DQ", "DT", "DUP", "EQU", "ORG", "EVEN", "ALIGN", "LABEL", "MACRO", "ENDM", "LOCAL", "REPT", "IRP", "IRPC", "IF", "IFE", "IFDEF", "IFNDEF", "ELSE", "ENDIF",
    "INCLUDE", "PUBLIC", "EXTRN", "GROUP", "OFFSET", "SEG", "PTR", "BYTE", "WORD", "DWORD", "NEAR", "FAR", "SHORT", "TYPE", "LENGTH", "SIZE", "HIGH", "LOW", "MOD", "SHL", "SHR", "NOT", "AND", "OR", "XOR", "TITLE", "PAGE", "NOTHING", "THIS", "AT", "PARA", "STACK", "PUBLIC", "COMMON"];
  monaco.languages.register({ id: "asm8086", extensions: [".asm", ".inc"] });
  monaco.languages.setLanguageConfiguration("asm8086", { comments: { lineComment: ";" }, brackets: [["[", "]"], ["(", ")"]], autoClosingPairs: [{ open: "[", close: "]" }, { open: "(", close: ")" }, { open: "'", close: "'" }, { open: '"', close: '"' }] });
  monaco.languages.setMonarchTokensProvider("asm8086", {
    ignoreCase: true, mn, regs, dirs,
    tokenizer: {
      root: [
        [/;.*$/, "comment"],
        [/'([^']|'')*'|"([^"]|"")*"/, "string"],
        [/\b[0-9][0-9a-fA-F]*[hH]\b/, "number.hex"],
        [/\b[01]+[bByY]\b/, "number.binary"],
        [/\b[0-9]+[dDtT]?\b/, "number"],
        [/^\s*[a-zA-Z_@$?][\w@$?]*(?=:)/, "type.identifier"],
        [/\.[a-zA-Z][\w?]*/, "keyword.control"],
        [/[a-zA-Z_@$?][\w@$?]*/, { cases: { "@regs": "variable.predefined", "@mn": "keyword", "@dirs": "keyword.control", "@default": "identifier" } }],
      ],
    },
  });
  monaco.languages.registerHoverProvider("asm8086", {
    provideHover(model, pos) {
      const w = model.getWordAtPosition(pos);
      if (!w) return null;
      const word = w.word.toUpperCase();
      const range = new monaco.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn);
      if (DESC[word]) return { range, contents: [{ value: `**${word}**: ${DESC[word]}` }] };
      const n = /^([0-9][0-9A-F]*)H$/.exec(word) ? parseInt(word, 16) : /^[01]+B$/.test(word) ? parseInt(word, 2) : /^[0-9]+$/.test(word) ? parseInt(word, 10) : null;
      if (n != null && !Number.isNaN(n) && n < 0x100000000) return { range, contents: [{ value: `\`${n}\` = \`${n.toString(16).toUpperCase()}H\` = \`${n.toString(2).replace(/\B(?=(\d{4})+(?!\d))/g, " ")}B\`` }] };
      const r = lab.asm && lab.loadedName === tabs.active?.name ? lab.asm : null;
      const s = r && r.symbols.find((x) => x.name === word);
      if (s) return { range, contents: [{ value: s.kind === "equ" ? `**${word}** = ${hex4(s.value)}H (${s.value})` : `**${word}**: ${s.kind}${s.seg != null ? ` at ${s.seg || "0000"}:${hex4(s.off)}` : ""}` }] };
      return null;
    },
  });
}

// ---------------------------------------------------------------------------------------------- exams: files of their own
async function settleExam() {
  while (window.__foctExamLoaded && Date.now() - LOADED < 2500 && !((window.__foctExam?.at || 0) >= LOADED - 100)) await sleep(100);
  const s = examState(), mine = store.raw(EXAM_KEY);
  if (s && mine !== s.id) {
    const now = store.get(TABS_KEY);
    const putBack = now && !mine && now.at >= (s.since || 0) * 1000 - 120e3 && store.raw(HOME_KEY) != null;
    if (!putBack) {
      if (!mine) store.put(HOME_KEY, store.raw(TABS_KEY) || "");
      store.set(TABS_KEY, { tabs: [{ name: "Q1.ASM", text: EXAM_FIRST, saved: EXAM_FIRST }], active: "Q1.ASM", at: Date.now() });
    }
    store.put(EXAM_KEY, s.id);
  } else if (!s && mine) {
    store.put(TABS_KEY, store.raw(HOME_KEY) || null);
    store.put(HOME_KEY, null);
    store.put(EXAM_KEY, null);
  }
}
function watchExam() {
  const s = examState(), mine = store.raw(EXAM_KEY);
  if ((s && s.id !== mine) || (!s && mine)) {
    tabs.saveNow();
    toast(s ? "Exam mode: the lab starts again with the exam's files." : "Exam mode has ended: your own files come back.");
    setTimeout(() => location.reload(), 1500);
  }
}

// ---------------------------------------------------------------------------------------------- start
async function boot() {
  initMenu();
  initSplits();
  lab.views.cpu = new CpuView($("cpu"), lab);
  lab.views.screen = new ScreenView($("vScreen"), lab);
  lab.views.memory = new MemoryView($("vMemory"), lab);
  lab.views.io = new IoView($("vIo"), lab);
  lab.views.bench = new BenchView($("vBench"), lab);
  lab.views.inside = new InsideView($("vInside"), lab);
  lab.views.debug = new DebugView($("vDebug"), lab);
  $("speed").value = String(prefs.speed);
  $("clock").value = String(prefs.clock);
  const speedText = () => { const s = SPEEDS[prefs.speed]; $("speedText").textContent = s.real ? `${prefs.clock} MHz` : s.label; };
  speedText();
  $("speed").oninput = () => {
    prefs.speed = Number($("speed").value); savePrefs(); speedText();
    const s = SPEEDS[prefs.speed];
    lab.machine.cpu.undo = s.ips ? lab.machine.cpu.undo || [] : null;
    if (lab.running) { lab.acc = 0; status(s.max ? "Running as fast as it can…" : s.real ? `Running at the speed of a real ${prefs.clock} MHz 8086…` : `Running ${s.label}…`); }
  };
  $("clock").onchange = () => { prefs.clock = Number($("clock").value); lab.machine.clock = prefs.clock * 1e6; savePrefs(); speedText(); refresh(); };
  await settleExam();
  monaco = await loadMonaco();
  lab.monaco = monaco;
  language();
  editor = monaco.editor.create($("editor"), {
    model: null, theme: currentTheme() === "dark" ? "vs-dark" : "vs", automaticLayout: true, glyphMargin: true,
    fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 15, minimap: { enabled: false },
    scrollBeyondLastLine: false, fixedOverflowWidgets: true, tabSize: 8, insertSpaces: true,
  });
  lab.editor = editor;
  tabs = new EditorTabs({
    monaco, editor, bar: $("tabs"), key: TABS_KEY, language: (n) => (/\.(asm|inc|mac)$/i.test(n) ? "asm8086" : "plaintext"), ext: ".ASM",
    exts: SOURCE, base: "PROG", template: (n) => (/\.asm$/i.test(n) ? NEW_FILE : ""), tabSize: 8,
    onChange: () => { assembleSoon(); refresh(); },
  });
  lab.tabs = tabs;
  tabs.restore(inExam() ? EXAM_FIRST : FIRST);
  window.addEventListener("foct-theme", () => monaco.editor.setTheme(currentTheme() === "dark" ? "vs-dark" : "vs"));
  editor.onDidChangeCursorPosition((e) => { $("cursor").textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  editor.onDidChangeModelContent(() => { assembleSoon(); if (lab.state !== "idle" && changedSinceLoad() && !lab.running) highlight(false); });
  editor.onMouseDown((e) => {
    if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && e.target.type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS) return;
    if (e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS && !e.event.altKey) return;
    const line = e.target.position.lineNumber;
    if (lab.breakpoints.has(line)) lab.breakpoints.delete(line); else lab.breakpoints.set(line, tabs.active.name);
    highlight(!lab.running);
  });
  const keys = (e) => {
    if (e.defaultPrevented) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (document.activeElement && document.activeElement.id === "scr") return;
    if (lab.mode !== "sim" && ["F5", "F8", "F10"].includes(k)) return;
    if (k === "F5" && ctrl && e.shiftKey) { e.preventDefault(); reset(); }
    else if (k === "F5") { e.preventDefault(); run(); }
    else if (k === "F8" && e.shiftKey) { e.preventDefault(); stepBack(); }
    else if (k === "F8" || k === "F11") { e.preventDefault(); step(); }
    else if (k === "F10") { e.preventDefault(); stepOver(); }
    else if (ctrl && !e.shiftKey && k.toLowerCase() === "s") { e.preventDefault(); save(); }
    else if (ctrl && !e.shiftKey && k.toLowerCase() === "o") { e.preventDefault(); open(); }
  };
  window.addEventListener("keydown", keys, true);
  $("btnRun").onclick = run;
  $("btnStep").onclick = step;
  $("btnOver").onclick = stepOver;
  $("btnBack").onclick = stepBack;
  $("btnReset").onclick = reset;
  $("btnNew").onclick = () => tabs.newTab();
  $("btnOpen").onclick = open;
  $("btnSave").onclick = () => save();
  document.querySelector("#bottom .tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) showView(b.dataset.view); });
  renderPracticals();
  window.addEventListener("foct-examples", () => renderPracticals());
  setInterval(watchExam, 2000);
  showView(prefs.view || "screen");
  assembleSoon();
  refresh();
  chip("ok", "Ready");
  status("Write a program, then Run (F5) or Step (F8).");
  const tried = tryExample(LAB);
  if (tried && typeof tried.text === "string") putFiles({ [(tried.name || "EXAMPLE.ASM").toUpperCase()]: tried.text }, "The example");
  if (prefs.mode && prefs.mode !== "sim" && !inExam()) setMode(prefs.mode);
}

// For trying things from the browser console (and the lab's tests)
Object.assign(lab, {
  run, step, stepOver, stepBack, reset, load, setSpeed(i) { prefs.speed = i; $("speed").value = String(i); $("speed").oninput(); },
  open: (id) => { lab.current = PRACTICALS.find((p) => p.id === String(id)) || null; renderPracticals(); },
  check: (id) => check(PRACTICALS.find((p) => p.id === String(id))), assembleTab, programTab, prefs, SPEEDS,
});

boot().catch((e) => { console.error(e); chip("bad", "Could not start"); status("The 8086 lab could not start: " + (e.message || e)); });
