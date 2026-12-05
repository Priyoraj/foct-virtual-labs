// FoCT Virtual Labs - IoT Lab: programs written here run on emulated boards wired to parts that respond (parts.js,
// modules.js, chips.js, circuit.js): Arduino sketches on the Uno (build.js, avr-gcc in WebAssembly; uno.js, avr8js) and on
// the ESP32 (esp32build.js, clang; esp32.js), Python on the Raspberry Pi (pi.js, Pyodide with gpiozero and friends) and
// MicroPython on the Pico (pico.js, rp2040js with the real firmware). Boards on the network reach the lab cloud
// (cloud.js: channels and MQTT). The experiments are in examples.js, the practicals in practicals.js with their checks.
// Everything runs in this browser; the lab server serves the files and hosts the lab cloud.
import { Uno } from "./uno.js";
import { FREQ, INPUT, PULLUP, OUTPUT } from "./board.js";
import { BOARDS } from "./boards.js";
import { ENGINES } from "./engines.js";
import { PARTNER_TAB } from "./partner.js";
import { CloudView } from "./cloudview.js";
import { WebView } from "./webview.js";
import { Circuit } from "./circuit.js";
import { PARTS } from "./parts.js";
import { EXAMPLES } from "./examples.js";
import { PRACTICALS } from "./practicals.js";
import { CHECKS } from "./checks.js";
import { Tester } from "./check.js";
import {
  toast, modal, saveToDisk, pickFiles, downloadBlob, toggleTheme, currentTheme, escapeHtml as esc, teacherMenu, watchTeacherExamples, examplesHidden,
  tryExample,
} from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";

const $ = (id) => document.getElementById(id);
const TABS_KEY = "foct.iot.tabs", CIRCUITS_KEY = "foct.iot.circuits", PREFS_KEY = "foct.iot.prefs";
const FIRST = `// Blink: the Uno's own LED (L, on pin 13) on for a second, off for a second.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(1000);
  digitalWrite(LED_BUILTIN, LOW);
  delay(1000);
}
`;
const NEW_SKETCH = `void setup() {
  // runs once, when the Uno starts

}

void loop() {
  // runs again and again

}
`;

const NEW_PY = `# A Python program: choose its board above the circuit.
#   Raspberry Pi: gpiozero or RPi.GPIO, e.g.  from gpiozero import LED
#   Pico: MicroPython, e.g.  from machine import Pin
from time import sleep

while True:
    sleep(1)
`;

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } },
  raw(k) { try { return localStorage.getItem(k); } catch { return null; } },
  put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } },
};
const LAB = "iot", HOME_KEY = "foct.iot.home", HOME_CIRCUITS_KEY = "foct.iot.home.circuits", EXAM_KEY = "foct.iot.exam", LOADED = Date.now();
const EXAM_FIRST = `// Exam: write each answer in a file of its own (+ above): .ino for the Uno or the ESP32, .py for the
// Raspberry Pi or the Pico (choose the board above the circuit). Every file goes to your teacher.

void setup() {

}

void loop() {

}
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prefs = Object.assign({ view: "serial", sound: true, baud: 9600, eol: "\\n" }, store.get(PREFS_KEY) || {});   // eol as the menu writes it: \n, \r, \r\n or nothing
const savePrefs = () => store.set(PREFS_KEY, prefs);

const lab = window.iot = {
  board: null, boards: {}, circuit: null, running: false, powered: false, hex: null, hexKey: "", sound: prefs.sound,
  example: null, tabs: null, editor: null, monaco: null,
};
Object.defineProperty(lab, "uno", { get: () => lab.board });   // (the lab's tests call it that)
/** The board of a kind, made once: its serial output goes to the monitor whichever board it is. */
function boardOf(id) {
  if (!lab.boards[id]) {
    const def = BOARDS[id] || BOARDS.uno;
    const b = def.engine === "avr" ? new Uno(def) : ENGINES[def.engine].make(def, lab);
    b.on("serial", (byte) => serial.bytes.push(byte));
    b.on("baud", () => checkBaud());
    b.on("note", (text) => monitorLine("[lab] " + text));
    lab.boards[id] = b;
  }
  return lab.boards[id];
}
/** Put the sketch on a board: the circuit is drawn again for it. */
function setBoard(id) {
  const b = boardOf(id);
  if (lab.board === b) return;
  if (lab.running) stop();
  lab.board = b;
  lab.hexKey = "";
  boardMenu();
}
function boardMenu() {
  const t = sketchTab(), lang = t && /\.py$/i.test(t.name) ? "py" : "ino";
  const sel = $("boardSel");
  sel.innerHTML = Object.values(BOARDS).filter((d) => d.lang === lang).map((d) => `<option value="${d.id}" ${lab.board && lab.board.def.id === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("");
  sel.title = lab.board ? lab.board.def.about : "";
  const def = lab.board ? lab.board.def : BOARDS.uno, name = def.name.replace(/^Arduino /, "");
  $("monInput").placeholder = `Type here and press Enter to send it to the ${name}`;
  document.querySelector('[data-view="pins"]').title = `Every pin of the ${name}: mode, level, PWM, voltage`;
  document.querySelector('[data-view="i2c"]').title = `The traffic on the ${name}'s I2C bus (${def.i2c.sda}, ${def.i2c.scl})`;
  $("readout").title = `Time on the ${name}, and how fast this PC runs it compared to a real one`;
  document.querySelector('[data-cmd="hex"]').hidden = def.id !== "uno";
}
let monaco, editor, tabs, worker, jobs = 0, building = null, lastBuild = null, audio = null;

function status(t) { $("status").textContent = t; }
function chip(kind, t) { $("chip").className = "chip " + kind; $("chipText").textContent = t; }
function buildbar(kind, t, title = "") { const b = $("buildbar"); b.className = "buildbar " + kind; b.textContent = t; b.title = title; }

// ---------------------------------------------------------------------------------------------- building
function compile(files, main) {
  if (!worker) {
    worker = new Worker("build.js", { type: "module" });
    worker.onmessage = (e) => { const j = building; if (!j || e.data.id !== j.id) return; if (e.data.progress) buildbar("busy", e.data.progress); else { building = null; e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data.result); } };
    worker.onerror = (e) => { const j = building; building = null; worker = null; if (j) j.reject(new Error(e.message || "the compiler stopped")); };
  }
  return new Promise((resolve, reject) => {
    building = { id: ++jobs, resolve, reject };
    worker.postMessage({ id: jobs, job: { files, main } });
  });
}
/** The sketch to build: the open .ino tab (or, from an .h or .cpp tab, the last .ino used). */
function sketchTab() {
  const t = tabs.active;
  const main = (x) => /\.(ino|py)$/i.test(x.name) && x.name.toLowerCase() !== PARTNER_TAB.toLowerCase();   // (the second Uno's is not the board's)
  if (t && main(t)) { lab.lastIno = t.name; return t; }
  return tabs.find(lab.lastIno) || tabs.tabs.find(main) || tabs.tabs.find((x) => /\.(ino|py)$/i.test(x.name)) || null;
}
function sources() { return Object.fromEntries(tabs.tabs.map((t) => [t.name, t.model.getValue()])); }

async function build() {
  const t = sketchTab();
  if (!t) { toast("Open a sketch (an .ino tab) to run.", "bad"); return null; }
  const files = sources();
  const key = t.name + "\0" + JSON.stringify(files);
  if (key === lab.hexKey && lab.hex) return lab.hex;
  chip("warn", "Compiling");
  buildbar("busy", "Compiling…");
  const t0 = performance.now();
  let r;
  try { r = await compile(files, t.name); } catch (e) {
    chip("bad", "Compiler failed"); buildbar("bad", "The compiler could not run: " + e.message);
    out([`The compiler could not run: ${e.message}`, "", "If this lab was just installed, run:  python tools/setup.py --only iot"], "e");
    return null;
  }
  lastBuild = r;
  markers(r.diagnostics || []);
  const log = (r.log || []).slice(0, 400);
  if (!r.ok) {
    const first = (r.diagnostics || []).find((d) => d.severity === "error");
    const msg = r.stage === "size" ? `Too big: the sketch needs ${r.size.flash} bytes, and the Uno has ${r.size.flashMax}.`
      : r.stage === "link" ? (r.help && r.help[0]) || "The sketch could not be linked: see Build output."
      : first ? `${first.file}:${first.line}: ${first.message}` : "The sketch did not compile: see Build output.";
    chip("bad", "Error");
    buildbar("bad", msg, "Click to see the compiler's messages");
    out([...log, ...(r.help || []).map((h) => "→ " + h)], "e");
    if (first) { const ft = tabs.find(first.file); if (ft) { tabs.activate(ft); editor.revealLineInCenter(first.line); editor.setPosition({ lineNumber: first.line, column: first.col }); } }
    showView("output");
    return null;
  }
  const s = r.size, ms = Math.round(performance.now() - t0);
  const summary = `Sketch uses ${s.flash} bytes (${Math.round(100 * s.flash / s.flashMax)}%) of program storage space. Maximum is ${s.flashMax} bytes.\n` +
    `Global variables use ${s.ram} bytes (${Math.round(100 * s.ram / s.ramMax)}%) of dynamic memory, leaving ${s.ramMax - s.ram} bytes for local variables. Maximum is ${s.ramMax} bytes.`;
  out([...log, summary, `Compiled in ${(ms / 1000).toFixed(1)} s.`], log.length ? "w" : "ok");
  buildbar("ok", `Compiled: ${s.flash} bytes of 32,256 flash, ${s.ram} bytes of 2,048 RAM (${(ms / 1000).toFixed(1)} s).${(r.diagnostics || []).some((d) => d.severity === "warning") ? " With warnings: see Build output." : ""}`);
  if (s.ram > 1600) toast(`The sketch's variables take ${s.ram} of the Uno's 2048 bytes of RAM: little is left for the stack.`, "warn", 6000);
  lab.hex = r.hex; lab.hexKey = key;
  return r.hex;
}
function markers(diags) {
  for (const t of tabs.tabs) {
    const mine = diags.filter((d) => d.file === t.name);
    const lines = t.model.getLineCount();
    monaco.editor.setModelMarkers(t.model, "avr-gcc", mine.map((d) => ({
      severity: d.severity === "error" ? monaco.MarkerSeverity.Error : d.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Info,
      message: d.message, startLineNumber: Math.min(d.line, lines), endLineNumber: Math.min(d.line, lines), startColumn: d.col, endColumn: 400,
    })));
  }
}
function out(lines, kind) {
  $("out").innerHTML = lines.map((l) => {
    const k = /\berror\b/.test(l) ? "e" : /\bwarning\b/.test(l) ? "w" : /^Sketch uses|^Global variables|^Compiled/.test(l) ? "ok" : "";
    return `<span class="${k}">${esc(l)}</span>`;
  }).join("\n");
}

// ---------------------------------------------------------------------------------------------- running
/** Build the open sketch for its board: the Uno's HEX, the ESP32's WebAssembly, or the Python program itself. */
async function buildFor(board) {
  if (board.def.engine === "avr") return build();
  if (!board.build) { toast(`${board.def.name}: this board cannot run programs here yet.`, "bad"); return null; }
  const t = sketchTab();
  if (!t) { toast("Open a program (an .ino or .py tab) to run.", "bad"); return null; }
  return board.build(sources(), t.name, {
    progress: (text) => { chip("warn", "Preparing"); buildbar("busy", text); },
    done: (r) => buildDone(r, t.name),
  });
}
/** A second Uno in the circuit runs the tab Uno2.ino: its sketch is built after the board's (false: it did not compile). */
async function buildPartners() {
  const parts = lab.circuit.parts.filter((p) => p.type === "uno2");
  if (!parts.length) return true;
  const t = tabs.tabs.find((x) => x.name.toLowerCase() === PARTNER_TAB.toLowerCase());
  if (!t) { for (const p of parts) { p.hex = null; p.error = `Add a tab named ${PARTNER_TAB}: the second Uno runs it.`; } return true; }
  const files = sources(), key = t.name + "\0" + JSON.stringify(files);
  if (lab.partnerKey !== key || !lab.partnerHex) {
    const before = $("buildbar").textContent;
    buildbar("busy", `Compiling ${t.name} for the second Uno…`);
    let r;
    try { r = await compile(files, t.name); } catch (e) { r = { ok: false, log: [`The compiler could not run: ${e.message}`] }; }
    if (!r.ok) {
      markers(r.diagnostics || []);
      const first = (r.diagnostics || []).find((d) => d.severity === "error");
      chip("bad", "Error");
      buildbar("bad", first ? `${first.file}:${first.line}: ${first.message}` : `${t.name} (the second Uno's sketch) did not compile: see Build output.`, "Click to see the compiler's messages");
      out(r.log || [r.message || "Failed"], "e");
      showView("output");
      return false;
    }
    lab.partnerHex = r.hex; lab.partnerKey = key;
    buildbar("ok", `${before} The second Uno: ${r.size.flash} bytes.`);
  }
  for (const p of parts) { p.hex = lab.partnerHex; p.error = null; }
  return true;
}
/** The outcome of a build other than the Uno's: { ok, log, diagnostics, summary, size } */
function buildDone(r, name) {
  markers(r.diagnostics || []);
  if (!r.ok) {
    const first = (r.diagnostics || []).find((d) => d.severity === "error");
    chip("bad", "Error");
    buildbar("bad", first ? `${first.file}:${first.line}: ${first.message}` : r.message || "The program could not be built: see Build output.", "Click to see the messages");
    out(r.log || [r.message || "Failed"], "e");
    if (first) { const ft = tabs.find(first.file); if (ft) { tabs.activate(ft); editor.revealLineInCenter(first.line); editor.setPosition({ lineNumber: first.line, column: first.col || 1 }); } }
    showView("output");
    return;
  }
  out([...(r.log || []), ...(r.summary ? [r.summary] : [])], "ok");
  buildbar("ok", r.summary || `${name} is ready.`);
}
async function run() {
  if (lab.running) return stop();
  const board = lab.board, stepped = ENGINES[board.def.engine].stepped;
  $("btnRun").disabled = true;
  let program = null;
  try {
    program = await buildFor(board);
    if (program && !(await buildPartners())) program = null;
  } catch (e) { console.error(e); chip("bad", "Error"); buildbar("bad", String(e.message || e)); }
  $("btnRun").disabled = false;
  if (!program || lab.board !== board) return;
  ensureAudio();
  monitorReset();
  const name = sketchTab().name;
  if (lab.lastRun !== name) { $("monitor").textContent = ""; serial.lines = 0; serial.lineStart = true; }   // another sketch: a clean monitor
  else monitorLine(`── ${name} again ──`);
  lab.lastRun = name;
  lab.running = true;
  lab.powered = true;
  lab.ratio = 1;
  lab.lastTs = performance.now();
  if (board.def.engine === "avr") board.load(program);
  else board.powerOn();
  lab.circuit.powerOn();
  lab.circuit.resetParts();
  const token = lab.runToken = (lab.runToken || 0) + 1;     // (what an earlier run says as it stops is not this run's)
  if (board.def.engine !== "avr") {
    const mine = () => lab.board === board && lab.running && lab.runToken === token;
    board.start(program).then((how) => { if (mine()) ended(how); }, (e) => { if (mine()) ended(e); });
  }
  readout();
  $("btnRun").classList.add("running");
  $("btnRun").querySelector("span").textContent = "Stop";
  $("btnRun").title = `Stop the ${board.def.name} (Shift+F5)`;
  chip("ok", "Running");
  status(`Running on the ${board.def.name}. Work the parts in the circuit; what the program prints is in the Serial Monitor.`);
  requestAnimationFrame(loop);
}
/** A program that finished by itself (a Python script's end), or stopped with an error. */
function ended(how) {
  const failed = how instanceof Error && how.message !== "stopped";
  if (failed || (!(how instanceof Error) && how && how.message)) monitorLine(how.message);
  stop(false);
  if (failed) {
    chip("bad", "Stopped with an error");
    status("The program stopped: " + (how.summary || how.message.split(/\n/)[0]));
    if (how.file && how.line) {               // a Python error: its line in the editor
      markers([{ file: how.file, line: how.line, col: 1, severity: "error", message: how.summary || how.message }]);
      const t = tabs.find(how.file);
      if (t) { tabs.activate(t); editor.revealLineInCenter(how.line); }
    }
  } else if (how instanceof Error) { chip("ok", "Stopped"); status("Stopped. Run starts the program again from the beginning."); }
  else { chip("ok", "Finished"); status("The program finished. Run starts it again."); }
}
function stop(quiet) {
  lab.running = false;
  lab.powered = false;
  if (lab.board.halt) lab.board.halt();
  $("btnRun").classList.remove("running");
  $("btnRun").querySelector("span").textContent = "Run";
  $("btnRun").title = "Build and run (F5)";
  if (quiet !== false) { chip("ok", "Stopped"); status("Stopped. Run starts the program again from the beginning."); }
  silence();
  lab.circuit.frame(lab.board.cycles, 0);
}
lab.resetBoard = () => {
  if (lab.board.def.engine !== "avr") { if (lab.running) { stop(); run(); } else run(); return; }
  if (!lab.board.program) return toast("Run a sketch first.");
  lab.board.reset();
  lab.circuit.resetParts();
  monitorLine("── reset ──");
  if (!lab.running) run();
};

/** Run the Uno for dt seconds of its time, for at most budget ms of this PC's: false if it crashed. */
function simulate(dt, budget) {
  if (!ENGINES[lab.board.def.engine].stepped) { lab.board.sync(); lab.ratio = 1; return true; }   // it runs by itself: catch its clock up
  const uno = lab.board, want = dt * FREQ, t0 = performance.now();
  let done = 0;
  try {
    while (done < want) {
      const n = Math.min(want - done, 50000);
      uno.run(n);
      done += n;
      if (performance.now() - t0 > budget) break;
    }
  } catch (e) {
    console.error(e);
    stop();
    chip("bad", "Crashed");
    status(`The ${uno.def.name} stopped: ` + (e.message || e));
    return false;
  }
  if (want > 0) lab.ratio = lab.ratio * 0.92 + 0.08 * Math.min(1, done / want);
  return true;
}
function loop(ts) {
  if (!lab.running) return;
  const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - lab.lastTs) / 1000));
  lab.lastTs = now;
  if (!simulate(dt, 13)) return;
  const uno = lab.board;
  lab.circuit.frame(uno.cycles, dt);
  sound();
  flushSerial();
  if (++lab.frames % 12 === 0) { readout(); if (prefs.view === "pins") pinsView(); if (prefs.view === "i2c") i2cView(); }
  uno.endFrame();
  requestAnimationFrame(loop);
}
lab.frames = 0;
// A hidden or covered page gets no animation frames, but a real Uno does not stop when nobody looks at it: keep its
// time going (the serial output too) and draw again once the page is in view.
setInterval(() => {
  if (!lab.running || lab.manual) return;
  const now = performance.now();
  if (now - lab.lastTs < 300) return;
  const dt = Math.min(1, (now - lab.lastTs) / 1000);
  lab.lastTs = now;
  if (!simulate(dt, 150)) return;
  silence();
  flushSerial();
  readout();
  lab.board.endFrame();
}, 250);
function readout() {
  const s = lab.board.seconds, r = lab.ratio;
  $("readout").textContent = `t = ${s < 60 ? s.toFixed(1) + " s" : Math.floor(s / 60) + " min " + Math.floor(s % 60) + " s"}  ·  ${r > 0.97 ? "real time" : Math.round(r * 100) + "% of real time"}`;
}

// ---------------------------------------------------------------------------------------------- sound
function ensureAudio() {
  if (audio || !window.AudioContext) return;
  try { audio = { ctx: new AudioContext(), voices: new Map() }; } catch { audio = null; }
}
function sound() {
  if (!audio) return;
  for (const p of lab.circuit.parts) {
    if (p.sound === undefined) continue;
    let v = audio.voices.get(p.id);
    if (!v) {
      const osc = audio.ctx.createOscillator(), gain = audio.ctx.createGain();
      osc.type = "square"; gain.gain.value = 0;
      osc.connect(gain).connect(audio.ctx.destination); osc.start();
      v = { osc, gain }; audio.voices.set(p.id, v);
    }
    const f = lab.sound && lab.running ? p.sound : 0;
    if (f) v.osc.frequency.setTargetAtTime(Math.min(12000, f), audio.ctx.currentTime, 0.005);
    v.gain.gain.setTargetAtTime(f ? 0.035 : 0, audio.ctx.currentTime, 0.008);
  }
}
function silence() { if (audio) for (const v of audio.voices.values()) v.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.01); }
lab.click = () => {
  if (!audio || !lab.sound) return;
  const n = audio.ctx.createBufferSource(), b = audio.ctx.createBuffer(1, 800, audio.ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 90) * 0.3;
  n.buffer = b; n.connect(audio.ctx.destination); n.start();
};

// ---------------------------------------------------------------------------------------------- the Serial Monitor and Plotter
const serial = { bytes: [], dec: new TextDecoder(), lineStart: true, lines: 0, plotBuf: "", series: new Map(), dirty: false };
function monitorReset() { serial.dec = new TextDecoder(); serial.plotBuf = ""; serial.series.clear(); serial.dirty = true; $("baudwarn").hidden = true; }
const BAUDS = [300, 600, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000];
function checkBaud() {
  const b = lab.board.baud, m = Number($("baud").value);
  const bad = b && Math.abs(b - m) / m > 0.03;
  $("baudwarn").hidden = !bad;
  if (bad) {
    // the chip divides its clock, so 9600 comes out as 9615: name the rate the sketch asked for
    const asked = BAUDS.reduce((a, x) => (Math.abs(x - b) < Math.abs(a - b) ? x : a), BAUDS[0]);
    const n = Math.abs(asked - b) / asked < 0.035 ? asked : Math.round(b);
    $("baudwarn").textContent = `The sketch sends at ${n} baud (Serial.begin(${n})), but the monitor is set to ${m}: the characters come out garbled. Choose ${n} above.`;
  }
  return bad;
}
const GARBLE = "ÿøðþ¿§¶ÆØ×ÞßåæçèéñóõùûüýÿÐ";
function flushSerial() {
  if (!serial.bytes.length) return;
  const bytes = serial.bytes.splice(0);
  let text;
  if (checkBaud()) text = bytes.map((b) => GARBLE[(b * 7 + 3) % GARBLE.length]).join("");
  else { text = serial.dec.decode(new Uint8Array(bytes), { stream: true }); feedPlot(text); }
  monitorAppend(text);
}
function monitorAppend(text) {
  const mon = $("monitor");
  let html = "";
  for (let ch of text) {
    if (ch === "\n" && serial.cr) { serial.cr = false; continue; }   // the LF of a CR LF (println), even in the next frame
    serial.cr = ch === "\r";
    if (ch === "\r") ch = "\n";
    if (serial.lineStart && $("stamps").checked) html += `<span class="ts">${stamp()} -&gt; </span>`;
    html += ch === "\n" ? "\n" : esc(ch);
    serial.lineStart = ch === "\n";
    if (ch === "\n") serial.lines++;
  }
  mon.insertAdjacentHTML("beforeend", html);
  if (serial.lines > 3000) { mon.textContent = mon.textContent.split("\n").slice(-2000).join("\n"); serial.lines = 2000; }
  if ($("autoscroll").checked) mon.scrollTop = mon.scrollHeight;
}
function monitorLine(text) {
  if (!serial.lineStart) monitorAppend("\n");
  $("monitor").insertAdjacentHTML("beforeend", `<span class="sent">${esc(text)}</span>\n`);
  serial.lineStart = true;
  if ($("autoscroll").checked) $("monitor").scrollTop = $("monitor").scrollHeight;
}
function stamp() { const s = lab.board.seconds; const ms = Math.floor(s * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`; }
function send(e) {
  e.preventDefault();
  const v = $("monInput").value;
  if (!lab.running) { toast("Run the sketch first: it reads what you send while it runs."); return; }
  const eol = $("eol").value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
  const bytes = [...new TextEncoder().encode(v + eol)];
  lab.board.send(bytes);
  if (!lab.board.echoes) monitorLine("sent: " + v);   // (MicroPython echoes what it gets)
  $("monInput").value = "";
}

// The plotter takes lines of numbers: "12 34", "12,34", or with labels "temp:23.5 hum:60"
const PLOT_COLORS = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00acc1", "#6d4c41", "#d81b60"];
function feedPlot(text) {
  serial.plotBuf += text;
  const lines = serial.plotBuf.split(/\r?\n/);
  serial.plotBuf = lines.pop();
  for (const line of lines) {
    const parts = line.trim().split(/[\s,;]+/).filter(Boolean);
    let i = 0;
    for (const part of parts) {
      const m = /^(?:([^:]+):)?(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)$/.exec(part);
      if (!m) continue;
      const name = m[1] || `value ${++i}`;
      if (!serial.series.has(name)) serial.series.set(name, []);
      const s = serial.series.get(name);
      s.push(Number(m[2]));
      if (s.length > 500) s.shift();
      serial.dirty = true;
    }
  }
  if (serial.dirty && prefs.view === "plot") drawPlot();
}
function drawPlot() {
  serial.dirty = false;
  const c = $("plot"), r = c.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
  const g = c.getContext("2d"), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const all = [...serial.series.values()].flat();
  const dark = currentTheme() === "dark";
  g.font = `${11 * dpr}px system-ui, sans-serif`;
  if (!all.length) { g.fillStyle = dark ? "#9aa0a6" : "#6b7280"; g.fillText("Print numbers with Serial.println() to plot them; several on a line separated by spaces or commas, or as name:value.", 10 * dpr, 20 * dpr); $("legend").innerHTML = ""; return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const L = 48 * dpr, T = 8 * dpr, B = H - 14 * dpr, Rt = W - 8 * dpr;
  g.strokeStyle = dark ? "#2c333b" : "#e3e7eb"; g.fillStyle = dark ? "#9aa0a6" : "#6b7280"; g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const y = T + (B - T) * k / 4, v = hi - (hi - lo) * k / 4;
    g.beginPath(); g.moveTo(L, y); g.lineTo(Rt, y); g.stroke();
    g.fillText(Math.abs(v) >= 1000 ? v.toFixed(0) : +v.toFixed(2) + "", 4 * dpr, y + 4 * dpr);
  }
  let k = 0;
  for (const [, s] of serial.series) {
    g.strokeStyle = PLOT_COLORS[k++ % PLOT_COLORS.length]; g.lineWidth = 1.6 * dpr;
    g.beginPath();
    s.forEach((v, i) => { const x = L + (Rt - L) * i / 499, y = B - (B - T) * (v - lo) / (hi - lo); i ? g.lineTo(x, y) : g.moveTo(x, y); });   // fills from the left, then scrolls
    g.stroke();
  }
  $("legend").innerHTML = [...serial.series.keys()].map((n, i) => `<span><i style="background:${PLOT_COLORS[i % PLOT_COLORS.length]}"></i>${esc(n)}: ${serial.series.get(n).at(-1)}</span>`).join("");
}

// ---------------------------------------------------------------------------------------------- the pins and the I2C bus
function pinsView() {
  const uno = lab.board, now = uno.cycles, by = {};
  for (const p of lab.circuit.parts) for (const [id, label] of p.def.pins) if (p.pins[id]) (by[p.pins[id]] ||= []).push(`${p.def.name} ${label}`);
  const live = uno.live;
  const rows = uno.pins.filter((p) => uno.def.holes[p.name] || by[p.name]).map((p) => {
    const mode = !live ? "–" : p.mode === OUTPUT ? "OUTPUT" : p.mode === PULLUP ? "INPUT_PULLUP" : p.mode === 3 ? "INPUT_PULLDOWN" : "INPUT";
    const d = live ? uno.duty(p, now) : 0;
    const pwm = p.mode === OUTPUT && d > 0.005 && d < 0.995 ? `${Math.round(d * 100)}%` : "";
    const floating = uno.floating(p) && by[p.name];
    return `<tr><td><b>${p.name}</b></td><td>${mode}</td><td class="${p.level ? "hi" : ""}">${live ? (p.level ? "HIGH" : "LOW") : "–"}</td><td>${pwm}</td><td>${p.voltage != null ? p.voltage.toFixed(2) + " V" : ""}</td>
      <td class="${floating ? "warn" : ""}">${esc((by[p.name] || []).join(", "))}${floating ? " — floating: nothing pulls it HIGH or LOW (use INPUT_PULLUP?)" : ""}</td></tr>`;
  }).join("");
  $("vPins").innerHTML = `<table class="pins"><tr><th>Pin</th><th>Mode</th><th>Level</th><th>PWM</th><th>Analog</th><th>Wired to</th></tr>${rows}</table>`;
}
function i2cView() {
  const log = lab.board.i2cLog, i2c = lab.board.def.i2c;
  $("vI2c").innerHTML = log.length ? `<pre class="i2clog">${esc(log.slice(-60).map((e) => `${(e.t / FREQ).toFixed(4).padStart(9)} s  ${e.text}`).join("\n"))}</pre>`
    : `<div class="hint">Nothing on the I2C bus yet. Parts like the I2C LCD and the OLED talk over it (SDA = ${i2c.sda}, SCL = ${i2c.scl}); each transfer shows here: START, the address, the bytes, ACK or NACK, STOP.</div>`;
}

// ---------------------------------------------------------------------------------------------- views, splits, menus
function showView(v) {
  prefs.view = v; savePrefs();
  document.querySelectorAll("#dock .tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  for (const [k, id] of Object.entries({ serial: "vSerial", plot: "vPlot", cloud: "vCloud", web: "vWeb", pins: "vPins", i2c: "vI2c", output: "vOutput" })) $(id).hidden = k !== v;
  for (const [k, view] of Object.entries(lab.views || {})) if (k === v) view.show(); else view.hide();
  if (v === "plot") requestAnimationFrame(drawPlot);
  if (v === "pins") pinsView();
  if (v === "i2c") i2cView();
}
function initSplits() {
  const drag = (bar, target, vertical, inverse) => {
    let on = false, start = 0, size = 0;
    bar.addEventListener("pointerdown", (e) => { on = true; bar.setPointerCapture(e.pointerId); start = vertical ? e.clientY : e.clientX; size = vertical ? target.getBoundingClientRect().height : target.getBoundingClientRect().width; bar.classList.add("drag"); });
    bar.addEventListener("pointermove", (e) => { if (!on) return; const d = (vertical ? e.clientY : e.clientX) - start; target.style.flex = `0 0 ${Math.max(vertical ? 60 : 160, size + (inverse ? -d : d))}px`; });
    bar.addEventListener("pointerup", () => { on = false; bar.classList.remove("drag"); });
  };
  drag($("vsplit"), $("side"), false);
  drag($("vsplit2"), $("code"), false);
  drag($("hsplit"), $("dock"), true, true);
}
function initMenus() {
  const toggle = (btn, menu) => {
    btn.addEventListener("click", (e) => { e.stopPropagation(); const open = menu.hidden; document.querySelectorAll(".menu").forEach((m) => (m.hidden = true)); menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); });
  };
  toggle($("btnMenu"), $("menu"));
  toggle($("btnAdd"), $("addMenu"));
  document.addEventListener("click", () => document.querySelectorAll(".menu").forEach((m) => (m.hidden = true)));
  $("menu").addEventListener("click", (e) => {
    const c = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (c === "theme") toggleTheme();
    if (c === "hex") downloadHex();
    if (c === "libs") libraries();
  });
  const groups = {};
  for (const [type, def] of Object.entries(PARTS)) (groups[def.group] ||= []).push([type, def]);
  $("addMenu").innerHTML = Object.entries(groups).map(([g, list]) => `<div class="menu-label">${esc(g)}</div>${list.map(([t, d]) => `<button data-part="${t}" title="${esc(d.about || "")}">${esc(d.name)}</button>`).join("")}`).join("");
  $("addMenu").addEventListener("click", (e) => { const t = e.target.closest("[data-part]")?.dataset.part; if (t) lab.circuit.add(t); });
}
async function downloadHex() {
  const hex = await build();
  if (!hex) return;
  const t = sketchTab();
  downloadBlob(t.name.replace(/\.ino$/i, "") + ".ino.hex", new Blob([hex], { type: "text/plain" }));
  toast("The program is in your Downloads folder: a real Uno takes it through avrdude or XLoader.");
}
const LIBRARIES = {
  uno: `<p>Include them as in the Arduino IDE. They come compiled for the Uno (or, the lab's own, as headers).</p>
      <ul><li><code>Servo.h</code>, <code>Wire.h</code> (I2C), <code>SPI.h</code>, <code>EEPROM.h</code>, <code>SoftwareSerial.h</code></li>
      <li><code>LiquidCrystal.h</code> and <code>LiquidCrystal_I2C.h</code> (character LCDs)</li>
      <li><code>Adafruit_SSD1306.h</code> and <code>Adafruit_GFX.h</code> (the OLED)</li>
      <li><code>DHT.h</code> (DHT11 / DHT22), <code>Keypad.h</code>, <code>Stepper.h</code></li>
      <li><code>RTClib.h</code> (DS3231 / DS1307), <code>MFRC522.h</code> (RFID), <code>IRremote.h</code></li>
      <li><code>Adafruit_MPU6050.h</code> or <code>MPU6050.h</code>, <code>Adafruit_BMP085.h</code>, <code>VL53L0X.h</code>, <code>Firmata.h</code></li></ul>
      <p>Functions of the Arduino core work as on the board: <code>pinMode</code>, <code>digitalWrite</code>, <code>analogRead</code>, <code>analogWrite</code>, <code>tone</code>, <code>pulseIn</code>, <code>shiftOut</code>, <code>attachInterrupt</code>, <code>millis</code>, <code>Serial</code> &hellip; and so do the chip's registers (<code>PORTB</code>, <code>TCCR1A</code> &hellip;). The Uno has no Wi-Fi: an ESP-01 module (AT commands on <code>SoftwareSerial</code>) takes it to the network.</p>`,
  esp32: `<p>Include them as in the Arduino IDE with the ESP32 boards installed.</p>
      <ul><li><code>WiFi.h</code>, <code>WiFiClient.h</code>, <code>WiFiServer.h</code>, <code>HTTPClient.h</code>, <code>WebServer.h</code> (its pages open in <b>Web page</b>)</li>
      <li><code>PubSubClient.h</code> (MQTT) and <code>ThingSpeak.h</code>: the lab cloud answers for <code>api.thingspeak.com</code> and any MQTT broker's name</li>
      <li><code>Wire.h</code>, <code>SPI.h</code>, <code>EEPROM.h</code>, <code>Preferences.h</code>, <code>ESP32Servo.h</code></li>
      <li><code>LiquidCrystal.h</code>, <code>LiquidCrystal_I2C.h</code>, <code>Adafruit_SSD1306.h</code> and <code>Adafruit_GFX.h</code></li>
      <li><code>DHT.h</code>, <code>Keypad.h</code>, <code>Stepper.h</code>, <code>RTClib.h</code>, <code>MFRC522.h</code>, <code>IRremote.h</code>, <code>Adafruit_MPU6050.h</code>, <code>MPU6050.h</code>, <code>Adafruit_BMP085.h</code></li></ul>
      <p>The ESP32's pins are 3.3 V; <code>analogRead</code> gives 0 to 4095, PWM is <code>analogWrite</code> or <code>ledcAttach</code> and <code>ledcWrite</code>. Wi-Fi joins the lab's network under any name.</p>`,
  pi: `<p>Python 3 with these, as on Raspberry Pi OS:</p>
      <ul><li><code>gpiozero</code> (LED, PWMLED, RGBLED, Button, MotionSensor, DistanceSensor, Buzzer, TonalBuzzer, Servo, AngularServo, Motor, LEDBoard, TrafficLights, MCP3008 &hellip;) and <code>RPi.GPIO</code></li>
      <li><code>smbus</code> and <code>smbus2</code> (I2C), <code>spidev</code> (SPI), <code>RPLCD</code> (LCDs), <code>adafruit_dht</code> and <code>Adafruit_DHT</code></li>
      <li><code>mpu6050</code>, <code>Adafruit_BMP</code>, <code>mfrc522</code> (RFID)</li>
      <li><code>requests</code>, <code>paho-mqtt</code> and <code>Flask</code> (its pages open in <b>Web page</b>), with the lab cloud</li>
      <li><code>time</code>, <code>threading</code> and the rest of Python's own modules, and numpy and the other packages of the lab's Python</li></ul>
      <p>Pins are BCM numbers (GPIO17 is <code>17</code>). The Pi has no analog inputs: the lab's Pi has an MCP3008 on SPI (CE0), channels CH0-CH7.</p>`,
  pico: `<p>MicroPython 1.29, the real firmware of the Raspberry Pi Pico:</p>
      <ul><li><code>machine</code>: <code>Pin</code>, <code>PWM</code>, <code>ADC</code>, <code>I2C</code>, <code>SoftI2C</code>, <code>SPI</code>, <code>UART</code>, <code>Timer</code>, <code>time_pulse_us</code></li>
      <li><code>time</code> (<code>sleep</code>, <code>sleep_ms</code>, <code>ticks_ms</code> &hellip;), <code>dht</code>, <code>framebuf</code>, <code>micropython</code></li>
      <li>modules of your own: write one in another <code>.py</code> tab (such as <code>lcd.py</code>) and <code>import</code> it</li></ul>
      <p>The Pico's own LED is <code>Pin("LED")</code> (GP25). The ADC is on GP26-GP28: <code>read_u16()</code> gives 0 to 65535. The plain Pico has no Wi-Fi.</p>`,
};
function libraries() {
  const id = lab.board ? lab.board.def.id : "uno";
  modal({ title: `Libraries you can use on the ${BOARDS[id].name}`, html: LIBRARIES[id] || LIBRARIES.uno });
}

// ---------------------------------------------------------------------------------------------- experiments and circuits
function circuits() { return store.get(CIRCUITS_KEY) || {}; }
lab.saveCircuit = () => { const t = sketchTab(); if (!t) return; const all = circuits(); all[t.name] = { board: lab.board.def.id, parts: lab.circuit.toSpec() }; store.set(CIRCUITS_KEY, all); };
lab.circuitChanged = () => { if (lab.running) { /* parts changed while running: the sketch carries on with the new wiring */ lab.circuit.powerOn(); } };
function loadCircuitFor(tab) {
  if (!tab || !/\.(ino|py)$/i.test(tab.name)) return;
  if (lab.circuitTab === tab.name) return;
  if (lab.running) stop();
  lab.circuitTab = tab.name;
  let saved = circuits()[tab.name];
  if (Array.isArray(saved)) saved = { board: "uno", parts: saved };       // kept before the lab had other boards
  const ex = EXAMPLES.find((e) => e.file === tab.name);
  const py = /\.py$/i.test(tab.name);
  let id = (saved && saved.board) || (ex && ex.board) || (py ? "pi" : "uno");
  if (!BOARDS[id] || (BOARDS[id].lang === "py") !== py) id = py ? "pi" : "uno";
  setBoard(id);
  boardMenu();
  lab.circuit.load(saved ? saved.parts : ex ? ex.parts : []);
  showInfo(ex || null);
  lab.hexKey = "";
}
function showInfo(ex) {
  lab.example = ex;
  document.querySelectorAll(".ex").forEach((b) => b.classList.toggle("on", !!ex && b.dataset.id === ex.id));
  const box = $("exinfo");
  if (!ex) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<button class="x" title="Hide">&times;</button><b>${ex.n ? `${esc(ex.n)}. ` : ""}${esc(ex.title)}</b>${ex.aim ? ` &mdash; ${esc(ex.aim)}` : ""}${ex.try ? `<div class="try">Try: ${esc(ex.try)}</div>` : ""}`;
  box.querySelector(".x").onclick = () => { box.hidden = true; };
}
function renderExamples() {
  const q = $("find").value.trim().toLowerCase();
  let html = "", group = "";
  for (const ex of EXAMPLES) {
    if (q && !(`${ex.title} ${ex.aim} ${ex.group}`.toLowerCase().includes(q))) continue;
    if (ex.group !== group) { group = ex.group; html += `<div class="exgroup" data-foct-examples>${esc(group)}</div>`; }
    html += `<button class="ex${lab.example && lab.example.id === ex.id ? " on" : ""}" data-id="${ex.id}" data-foct-examples data-foct-ex="b:${esc(ex.title)}"><span class="n">${ex.n}.</span>${esc(ex.title)}<small>${esc(ex.parts.map((p) => PARTS[p.type]?.name).filter((n, i, a) => n && a.indexOf(n) === i).join(", ") || `the ${BOARDS[ex.board || "uno"].name} alone`)}</small></button>`;
  }
  $("exlist").innerHTML = html || `<div class="hint">${EXAMPLES.length ? "No experiment matches." : inExam() ? "No experiments during an exam: the tasks are under Practicals." : "No experiments here."}</div>`;
  teacherMenu($("exlist"), lab.teacherList || [], teacherItem);     // the teacher's own, below
}
async function openExample(ex) {
  if (!ex) return;
  const files = { [ex.file]: ex.code, ...(ex.extra || {}) };
  const clash = Object.entries(files).filter(([n, t]) => tabs.find(n) && tabs.find(n).model.getValue() !== t).map(([n]) => n);
  if (clash.length) {
    const yes = await modal({
      title: `Replace ${clash[0]}?`, html: `<p>A tab of yours is called <code>${esc(clash[0])}</code> and has other text in it. Put the experiment's sketch in it instead?</p>`,
      actions: [{ label: "Cancel", value: false }, { label: "Replace", value: true, primary: true }],
    });
    if (!yes) return;
  }
  for (const [name, text] of Object.entries(files)) { const t = tabs.find(name); if (t) { if (t.model.getValue() !== text) t.model.setValue(text); } else tabs.add(name, text, { activate: false }); }
  const all = circuits(), own = EXAMPLES.includes(ex);
  if (own) delete all[ex.file];                             // the lab's own: its circuit comes from examples.js
  else all[ex.file] = { board: ex.board, parts: ex.parts };   // a teacher's: the circuit goes with the file
  store.set(CIRCUITS_KEY, all);
  lab.circuitTab = null;
  tabs.activate(tabs.find(ex.file));
  loadCircuitFor(tabs.find(ex.file));
  if (!own) showInfo(ex);
  tabs.saveNow();
}

// ---------------------------------------------------------------------------------------------- practicals and checks
// The practicals (practicals.js): a task, its board and circuit, and a start file. "Check my work" (checks.js) runs the
// student's program on the practical's circuit, on a clock the check drives (check.js), and says what is right.
const DONE_KEY = "foct.iot.done";
const examState = () => { try { const s = window.__foctExam; return s && s.on && s.id ? s : null; } catch { return null; } };
const inExam = () => !!examState();
let checking = false;
const partsText = (parts, board) => parts.map((p) => PARTS[p.type]?.name).filter((n, i, a) => n && a.indexOf(n) === i).join(", ") || `the ${BOARDS[board].name} alone`;

function sideView(v) {
  prefs.side = v; savePrefs();
  document.querySelectorAll("[data-side]").forEach((b) => { b.classList.toggle("on", b.dataset.side === v); b.setAttribute("aria-selected", String(b.dataset.side === v)); });
  $("exlist").hidden = v !== "ex";
  $("plist").hidden = v !== "pr";
  $("find").hidden = v !== "ex";
  if (v === "pr") renderPracticals();
}
function renderPracticals() {
  const box = $("plist"), done = store.get(DONE_KEY) || {}, exam = inExam(), p = lab.practical;
  if (!p) {
    let html = `<p class="intro">Build the program yourself: <b>Start file</b> sets up the practical's circuit and a sketch to complete${exam ? "" : "; <b>Check my work</b> runs yours on that circuit, works its parts (buttons, knobs, cards &hellip;) and tells you what is right"}.</p>`;
    let group = "";
    for (const x of PRACTICALS) {
      if (x.group !== group) { group = x.group; html += `<div class="exgroup">${esc(group)}</div>`; }
      html += `<button class="ex" data-open="${x.id}"><span class="n">${x.n}.</span>${esc(x.title)}${done[x.id] && !exam ? '<span class="tick" title="Checked: done">&#10003;</span>' : ""}<small>${esc(BOARDS[x.board].name)} · ${esc(partsText(x.parts, x.board))}</small></button>`;
    }
    box.innerHTML = html;
    return;
  }
  const i = PRACTICALS.indexOf(p), c = CHECKS[p.id], ex = EXAMPLES.find((e) => e.id === p.ex);
  const canCheck = !exam && c && typeof c.run === "function", hint = !exam && c && c.hint;
  const showSol = ex && !exam && !lab.examplesHidden?.(ex);
  box.innerHTML = `<div class="ptop"><button class="btn btn-sm btn-ghost" data-act="list">&larr; All practicals</button><span class="spacer"></span>
      <button class="btn btn-sm btn-ghost" data-act="prev" ${i ? "" : "disabled"} title="The practical before">&lsaquo;</button>
      <button class="btn btn-sm btn-ghost" data-act="next" ${i < PRACTICALS.length - 1 ? "" : "disabled"} title="The next practical">&rsaquo;</button></div>
    <h2 class="ptitle"><small>Practical ${p.n} · ${esc(p.group)}</small>${esc(p.title)}${done[p.id] && !exam ? ' <span style="color:var(--ok)" title="Checked: done">&#10003;</span>' : ""}</h2>
    <div class="task">${p.task}</div>
    <div class="pboard">${esc(BOARDS[p.board].name)} · ${esc(partsText(p.parts, p.board))}</div>
    <div class="pbtns"><button class="btn btn-sm" data-act="start" title="${esc(p.file)}: the circuit, and a program to complete">Start file</button>
      ${canCheck ? '<button class="btn btn-sm btn-run" data-act="check">Check my work</button>' : ""}
      ${hint ? '<button class="btn btn-sm" data-act="hint">Hint</button>' : ""}
      ${showSol ? '<button class="btn btn-sm" data-act="solution" data-foct-examples>Solution</button>' : ""}</div>
    ${hint ? `<div class="hint" id="hintBox" hidden>${c.hint}</div>` : ""}
    <div id="resultBox"></div>`;
}
async function practicalAct(act) {
  const p = lab.practical, i = PRACTICALS.indexOf(p);
  if (act === "list") lab.practical = null;
  else if (act === "prev") lab.practical = PRACTICALS[Math.max(0, i - 1)];
  else if (act === "next") lab.practical = PRACTICALS[Math.min(PRACTICALS.length - 1, i + 1)];
  else if (act === "hint") { const h = $("hintBox"); if (h) h.hidden = !h.hidden; return; }
  else if (act === "start") { await startFile(p); return; }
  else if (act === "check") { await checkPractical(p); return; }
  else if (act === "solution") {
    const ex = EXAMPLES.find((e) => e.id === p.ex);
    if (ex) { await openExample(ex); toast(`The solution is the experiment "${ex.title}" (${ex.file}): read it before you run it.`, "ok", 5000); }
    return;
  }
  renderPracticals();
  $("plist").scrollTop = 0;
}
/** The practical's start file in a tab, with the practical's circuit. */
async function startFile(p) {
  const t = tabs.find(p.file);
  if (t && t.model.getValue() !== p.start) {
    const yes = await modal({
      title: `Start ${p.file} again?`, html: `<p>You have a <code>${esc(p.file)}</code> already. Put the start file in it again (what you wrote in it goes)?</p>`,
      actions: [{ label: "Keep mine", value: false }, { label: "Start again", value: true, primary: true }],
    });
    if (!yes) { tabs.activate(t); return; }
  }
  const all = circuits(); all[p.file] = { board: p.board, parts: p.parts }; store.set(CIRCUITS_KEY, all);
  if (t) t.model.setValue(p.start); else tabs.add(p.file, p.start, { activate: false });
  for (const [name, text] of Object.entries(p.extra || {})) if (!tabs.find(name)) tabs.add(name, text, { activate: false });
  lab.circuitTab = null;
  tabs.activate(tabs.find(p.file));
  loadCircuitFor(tabs.find(p.file));
  tabs.saveNow();
  toast(`${p.file}: complete it, run it, then press Check my work.`, "ok", 4000);
}
/** Check my work: the open program, on the practical's board and circuit. */
async function checkPractical(p) {
  if (checking) return null;
  const box = $("resultBox"), btn = $("plist").querySelector('[data-act="check"]'), t = sketchTab();
  const py = BOARDS[p.board].lang === "py";
  if (!t || py !== /\.py$/i.test(t.name)) { toast(`Open your ${py ? "Python program (a .py tab)" : "sketch (an .ino tab)"} first: the check runs it.`, "bad"); return null; }
  checking = true;
  if (btn) btn.disabled = true;
  if (lab.running) stop();
  if (box) box.innerHTML = '<p class="intro">Building your program and running it on the practical&rsquo;s circuit&hellip;</p>';
  const keep = { board: lab.board.def.id, parts: lab.circuit.toSpec() };
  let results;
  try { results = await runCheck(p); } catch (e) { console.error(e); results = [{ kind: "no", text: "The check did not finish: " + (e.message || e) }]; } finally {
    checking = false;
    if (btn) btn.disabled = false;
    setBoard(keep.board);                 // back to the student's own circuit
    lab.circuit.load(keep.parts);
  }
  const marks = { ok: "&#10003;", no: "&#10007;", note: "i" };
  const goals = results.filter((x) => x.kind !== "note"), good = goals.filter((x) => x.kind === "ok").length;
  const all = goals.length > 0 && good === goals.length;
  const done = store.get(DONE_KEY) || {};
  if (all) done[p.id] = Date.now(); else delete done[p.id];
  store.set(DONE_KEY, done);
  if (lab.practical === p && $("resultBox")) {
    $("resultBox").innerHTML = `<ul class="results">${results.map((x) => `<li class="${x.kind}"><span class="mark">${marks[x.kind]}</span><span>${esc(x.text)}</span></li>`).join("")}</ul>
      <p class="verdict ${all ? "ok" : ""}">${all ? `Done: practical ${p.n} is complete.` : `${good} of ${goals.length} right.`}</p>`;
  }
  return results;
}
async function runCheck(p) {
  setBoard(p.board);
  lab.circuit.load(p.parts);
  const board = lab.board, engine = ENGINES[board.def.engine];
  let program = await buildFor(board);
  if (program && !(await buildPartners())) program = null;
  if (!program) return [{ kind: "no", text: "Your program does not build: Build output says why." }];
  const t = new Tester(lab, board, engine.stepped);
  monitorReset();
  $("monitor").textContent = ""; serial.lines = 0; serial.lineStart = true;
  lab.lastRun = null;
  lab.manual = true; lab.running = true; lab.powered = true;
  chip("warn", "Checking");
  status(`Checking: your program runs on the ${board.def.name}, on the practical's circuit, as fast as this PC can.`);
  if (board.def.engine === "avr") board.load(program);
  else { if (board.setFast) board.setFast(true); board.powerOn(); }
  lab.circuit.powerOn();
  lab.circuit.resetParts();
  if (board.def.engine !== "avr") board.start(program).then((how) => { t.ended = how || { message: "ended" }; }, (e) => { t.ended = e instanceof Error ? e : new Error(String(e)); });
  try {
    await CHECKS[p.id].run(t);
    if (t.ended instanceof Error && t.ended.message !== "stopped") t.note("Your program stopped: " + (t.ended.summary || t.ended.message.split("\n")[0]));
    else if (t.ended) t.note("Your program ended by itself: a board's program runs for ever (a loop, or pause()).");
  } catch (e) {
    const m = String((e && e.message) || e);
    t.no(m.charAt(0).toUpperCase() + m.slice(1) + ".");
  } finally {
    t.close();
    flushSerial();
    lab.running = false; lab.powered = false; lab.manual = false;
    if (board.halt) board.halt();
    if (board.setFast) board.setFast(false);
    chip("ok", "Ready");
    status("The check has finished: its results are in Practicals. What your program printed is in the Serial Monitor.");
  }
  return t.results;
}

// ---------------------------------------------------------------------------------------------- files
async function save() {
  const t = tabs.active;
  const r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, mime: "text/plain", description: "Arduino sketch" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() {
  const files = await pickFiles({ accept: ".ino,.py,.h,.cpp,.c,.txt", multiple: true });
  for (const f of files || []) {
    if (f.file.size > 300 * 1024) { toast(`${f.name} is too large to open here.`, "bad"); continue; }
    tabs.add(f.name, await f.file.text(), { handle: f.handle });
  }
}

// ---------------------------------------------------------------------------------------------- the editor
function loadMonaco() {
  return new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
  });
}
const DOCS = {
  pinMode: "pinMode(pin, mode): makes a pin an OUTPUT, an INPUT, or an INPUT_PULLUP (an input held HIGH by the chip's own resistor).",
  digitalWrite: "digitalWrite(pin, value): puts an output pin at HIGH (5 V) or LOW (0 V).",
  digitalRead: "digitalRead(pin): HIGH or LOW, the level on an input pin.",
  analogRead: "analogRead(pin): the voltage on A0-A5 as 0 to 1023 (0 to 5 V, about 4.9 mV a step).",
  analogWrite: "analogWrite(pin, value): PWM on pins 3, 5, 6, 9, 10, 11; value 0 (always LOW) to 255 (always HIGH).",
  delay: "delay(ms): waits so many milliseconds (nothing else runs meanwhile, except interrupts).",
  delayMicroseconds: "delayMicroseconds(us): waits so many microseconds.",
  millis: "millis(): milliseconds since the Uno started (an unsigned long).",
  micros: "micros(): microseconds since the Uno started, in steps of 4.",
  tone: "tone(pin, frequency [, duration]): a square wave on the pin, for a buzzer. noTone(pin) stops it.",
  noTone: "noTone(pin): stops the tone() on a pin.",
  pulseIn: "pulseIn(pin, HIGH or LOW [, timeout]): how long the next pulse on the pin lasts, in microseconds (0 if none came in time).",
  shiftOut: "shiftOut(dataPin, clockPin, MSBFIRST or LSBFIRST, value): sends 8 bits, one clock pulse each (for a 74HC595).",
  attachInterrupt: "attachInterrupt(digitalPinToInterrupt(2 or 3), function, RISING / FALLING / CHANGE / LOW): runs the function the moment the pin changes.",
  map: "map(value, fromLow, fromHigh, toLow, toHigh): scales a number from one range to another (whole numbers).",
  constrain: "constrain(x, a, b): x, kept between a and b.",
  random: "random(max) or random(min, max): a pseudo-random number.",
  Serial: "Serial: the Uno's serial port (pins 0 and 1, and USB): begin(baud), print(), println(), available(), read(), parseInt() …",
  begin: "Serial.begin(baud): starts the serial port; the Serial Monitor must use the same baud rate.",
  println: "println(x): prints x and a new line.",
  print: "print(x [, format]): prints a number or text; print(x, HEX), print(x, BIN), print(f, 3) for 3 decimals.",
  available: "available(): how many received bytes wait to be read.",
  HIGH: "HIGH: 1, a pin at 5 V.", LOW: "LOW: 0, a pin at 0 V.",
  INPUT_PULLUP: "INPUT_PULLUP: an input with the chip's 20-50 kΩ pull-up: it reads HIGH until something pulls it LOW (a button to GND).",
  LED_BUILTIN: "LED_BUILTIN: 13, the pin of the Uno's own LED, L.",
};
function language() {
  monaco.languages.registerHoverProvider("cpp", {
    provideHover(model, pos) {
      const w = model.getWordAtPosition(pos);
      if (!w || !DOCS[w.word]) return null;
      return { range: new monaco.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn), contents: [{ value: DOCS[w.word] }] };
    },
  });
  const words = ["pinMode", "digitalWrite", "digitalRead", "analogRead", "analogWrite", "delay", "delayMicroseconds", "millis", "micros", "tone", "noTone", "pulseIn", "shiftOut", "shiftIn",
    "attachInterrupt", "detachInterrupt", "digitalPinToInterrupt", "map", "constrain", "random", "randomSeed", "Serial.begin", "Serial.print", "Serial.println", "Serial.available", "Serial.read",
    "Serial.parseInt", "Serial.parseFloat", "Serial.readStringUntil", "Serial.write", "HIGH", "LOW", "INPUT", "OUTPUT", "INPUT_PULLUP", "LED_BUILTIN", "RISING", "FALLING", "CHANGE", "MSBFIRST", "LSBFIRST"];
  monaco.languages.registerCompletionItemProvider("cpp", {
    provideCompletionItems(model, pos) {
      const w = model.getWordUntilPosition(pos);
      const range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
      return { suggestions: words.map((k) => ({ label: k, kind: /^[A-Z_]+$/.test(k) ? monaco.languages.CompletionItemKind.Constant : monaco.languages.CompletionItemKind.Function, insertText: k.includes(".") ? k.split(".")[1] : k, documentation: DOCS[k.split(".").pop()] || "", range })) };
    },
  });
}

// ---------------------------------------------------------------------------------------------- exams: files of their own
// During an exam the lab starts with files of the exam's own (each tab goes to the teacher, exam.js); after it, the
// student's own files come back.
async function settleExam() {
  while (window.__foctExamLoaded && Date.now() - LOADED < 2500 && !((window.__foctExam?.at || 0) >= LOADED - 100)) await sleep(100);
  const s = examState(), mine = store.raw(EXAM_KEY);
  if (s && mine !== s.id) {
    const now = store.get(TABS_KEY);
    const putBack = now && !mine && now.at >= (s.since || 0) * 1000 - 120e3 && store.raw(HOME_KEY) != null;
    if (!putBack) {
      if (!mine) { store.put(HOME_KEY, store.raw(TABS_KEY) || ""); store.put(HOME_CIRCUITS_KEY, store.raw(CIRCUITS_KEY) || ""); }
      store.set(TABS_KEY, { tabs: [{ name: "Q1.ino", text: EXAM_FIRST, saved: EXAM_FIRST }], active: "Q1.ino", at: Date.now() });
      store.put(CIRCUITS_KEY, null);         // the circuits go aside with the files (and come back with them)
    }
    store.put(EXAM_KEY, s.id);
  } else if (!s && mine) {
    store.put(TABS_KEY, store.raw(HOME_KEY) || null);
    const homeCircuits = store.raw(HOME_CIRCUITS_KEY);
    if (homeCircuits != null) store.put(CIRCUITS_KEY, homeCircuits || null);
    store.put(HOME_KEY, null);
    store.put(HOME_CIRCUITS_KEY, null);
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
/** A teacher's example (examples.py): { name, text, board, parts, about }, opened as an experiment is. */
function teacherItem(x) {
  const b = document.createElement("button");
  b.className = "ex";
  const ex = teacherExample(x);
  b.innerHTML = `${esc(ex.title)}<small>${esc(partsText(ex.parts, ex.board))}</small>`;
  b.onclick = () => openExample(ex);
  return b;
}
function teacherExample(x) {
  const py = /\.py$/i.test(x.name || "");
  let board = BOARDS[x.board] ? x.board : py ? "pi" : "uno";
  if ((BOARDS[board].lang === "py") !== py) board = py ? "pi" : "uno";
  return { id: "t:" + (x.id || x.name), title: x.title || x.name, aim: x.about || "", file: x.name, code: x.text, board, parts: partsFrom(x.parts) };
}
/** A circuit from outside the lab (a teacher's example): the lab's parts only, each setting one of the part's own choices. */
function partsFrom(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && PARTS[s.type]).map((s) => {
    const def = PARTS[s.type], props = {};
    for (const [k, v] of Object.entries(s.props || {})) {
      const opts = def.props && def.props[k] && def.props[k][1], want = String(v).toLowerCase();
      if (opts) {
        const m = opts.find((o) => o.toLowerCase() === want) || opts.find((o) => o.toLowerCase().startsWith(want));
        if (m) props[k] = m;
      } else if (def.defaults && typeof def.defaults[k] === "number" && Number.isFinite(Number(v))) props[k] = Number(v);
    }
    const pins = {};
    for (const [k, v] of Object.entries(s.pins || {})) if (typeof v === "string") pins[k] = v;
    return { type: s.type, pins, props };
  });
}

// ---------------------------------------------------------------------------------------------- start
async function boot() {
  await settleExam();
  initSplits();
  initMenus();
  lab.board = boardOf("uno");
  lab.circuit = new Circuit($("circuit"), lab);
  lab.views = { cloud: new CloudView($("vCloud"), lab), web: new WebView($("vWeb"), lab) };
  monaco = lab.monaco = await loadMonaco();
  language();
  editor = lab.editor = monaco.editor.create($("editor"), {
    model: null, theme: currentTheme() === "dark" ? "vs-dark" : "vs", automaticLayout: true,
    fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 14, minimap: { enabled: false },
    scrollBeyondLastLine: false, fixedOverflowWidgets: true, tabSize: 2, insertSpaces: true,
  });
  tabs = lab.tabs = new EditorTabs({
    monaco, editor, bar: $("tabs"), key: TABS_KEY, ext: ".ino",
    language: (n) => (/\.py$/i.test(n) ? "python" : /\.(ino|h|hpp|cpp|c)$/i.test(n) ? "cpp" : "plaintext"),
    exts: /\.(ino|py|h|hpp|cpp|c|txt)$/i, base: "sketch", template: (n) => (/\.ino$/i.test(n) ? NEW_SKETCH : /\.py$/i.test(n) ? NEW_PY : ""), tabSize: 2,
    onChange: (t) => { loadCircuitFor(t); },
  });
  tabs.restore(inExam() ? EXAM_FIRST : FIRST);
  setInterval(watchExam, 2000);
  window.addEventListener("foct-examples", () => { renderExamples(); renderPracticals(); });
  window.addEventListener("foct-theme", () => { monaco.editor.setTheme(currentTheme() === "dark" ? "vs-dark" : "vs"); drawPlot(); });
  editor.onDidChangeCursorPosition((e) => { $("cursor").textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (k === "F5" && e.shiftKey) { e.preventDefault(); if (lab.running) stop(); }
    else if (k === "F5") { e.preventDefault(); if (!lab.running) run(); else { stop(); run(); } }
    else if (ctrl && !e.shiftKey && k.toLowerCase() === "s") { e.preventDefault(); save(); }
    else if (ctrl && !e.shiftKey && k.toLowerCase() === "o") { e.preventDefault(); open(); }
  }, true);
  $("btnRun").onclick = run;
  $("btnReset").onclick = lab.resetBoard;
  $("boardSel").onchange = () => { setBoard($("boardSel").value); lab.circuit.render(); lab.saveCircuit(); status(lab.board.def.about); };
  $("btnSound").setAttribute("aria-pressed", String(lab.sound));
  $("btnSound").onclick = () => { lab.sound = prefs.sound = !lab.sound; savePrefs(); $("btnSound").setAttribute("aria-pressed", String(lab.sound)); ensureAudio(); if (!lab.sound) silence(); };
  $("btnNew").onclick = () => tabs.newTab();
  $("btnOpen").onclick = open;
  $("btnSave").onclick = save;
  $("buildbar").onclick = () => { if ($("buildbar").classList.contains("bad")) showView("output"); };
  $("monSend").addEventListener("submit", send);
  $("monClear").onclick = () => { $("monitor").textContent = ""; serial.lines = 0; serial.lineStart = true; serial.series.clear(); drawPlot(); };
  $("baud").value = String(prefs.baud);
  $("baud").onchange = () => { prefs.baud = Number($("baud").value); savePrefs(); checkBaud(); };
  $("eol").value = prefs.eol;
  if ($("eol").selectedIndex < 0) $("eol").value = "\\n";
  $("eol").onchange = () => { prefs.eol = $("eol").value; savePrefs(); };
  document.querySelector("#dock .tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) showView(b.dataset.view); });
  $("find").addEventListener("input", renderExamples);
  $("exlist").addEventListener("click", (e) => { const b = e.target.closest(".ex[data-id]"); if (b) openExample(EXAMPLES.find((x) => x.id === b.dataset.id)); });
  document.querySelector(".seg").addEventListener("click", (e) => { const b = e.target.closest("[data-side]"); if (b) sideView(b.dataset.side); });
  $("plist").addEventListener("click", (e) => {
    const o = e.target.closest("[data-open]");
    if (o) { lab.practical = PRACTICALS.find((x) => x.id === o.dataset.open); renderPracticals(); $("plist").scrollTop = 0; return; }
    const a = e.target.closest("[data-act]");
    if (a) practicalAct(a.dataset.act);
  });
  new ResizeObserver(() => { if (prefs.view === "plot") drawPlot(); }).observe($("vPlot"));
  watchTeacherExamples(LAB, (list) => { lab.teacherList = (list || []).filter((x) => typeof x.text === "string" && x.name); renderExamples(); });
  lab.examplesHidden = (ex) => examplesHidden(LAB, ex.title);
  renderExamples();
  sideView(prefs.side === "pr" ? "pr" : "ex");
  showView(prefs.view);
  loadCircuitFor(sketchTab());
  boardMenu();
  if (!lab.circuit.spec.length && tabs.active && tabs.active.name === "sketch.ino") showInfo(null);
  chip("ok", "Ready");
  status("Choose an experiment or a practical on the left, or write a program; Run (F5) runs it on the board above the circuit.");
  const tried = tryExample(LAB);           // the teacher trying an example from the server PC's examples page
  if (tried && typeof tried.text === "string" && tried.name) await openExample(teacherExample({ ...tried, id: "try" }));
  lab.frames = 0;
}

Object.assign(lab, { checkPractical: (id) => checkPractical(PRACTICALS.find((p) => p.id === id)), startPractical: (id) => startFile(PRACTICALS.find((p) => p.id === id)), sideView,
  run, stop, build, compile, showView, setBoard: (id) => { setBoard(id); lab.circuit.render(); }, openExample: (id) => openExample(EXAMPLES.find((e) => e.id === id || e.n === id)), sources, flushSerial });
boot().catch((e) => { console.error(e); chip("bad", "Could not start"); status("The IoT lab could not start: " + (e.message || e)); });
