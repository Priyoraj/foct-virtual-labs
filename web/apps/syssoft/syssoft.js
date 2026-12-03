// FoCT Virtual Labs - System Software Lab (system programming): assemblers, macro processors, loaders and linkers,
// lexical analysis, x86 assembly, libraries, make and gdb, on the OS Lab's Linux (Alpine, in v86, in this tab).
//
// - Like the OS Lab: the editor's tabs are the files of Linux's home folder, both ways, and the terminal is beside them.
//   Its own snapshot of a freshly started Linux (IndexedDB "foct-syssoft") makes later starts take a second.
// - Practicals (practicals.js) with "Check my work" (checks.js): the page sends a script to Linux on its second
//   console (/sbin/foct-agent), which builds the student's program and runs it on test inputs; what it prints is
//   compared with the reference tools (tools.js). Those tools are also a panel of their own.
// - Exams: the tasks stay, the hints, checks, solutions and tools go (the lab server sends those files empty), and the
//   student starts with files of the exam's own, which exam.js sends to the teacher; the practice files come back after.
import { V86 } from "/runtimes/oslab/v86/libv86.mjs";
import { Terminal } from "/runtimes/oslab/xterm/xterm.mjs";
import { FitAddon } from "/runtimes/oslab/xterm/addon-fit.mjs";
import {
  toast, modal, saveToDisk, pickFiles, downloadBlob, makeZip, toggleTheme, currentTheme, escapeHtml, tryExample,
  teacherMenu, watchTeacherExamples, exampleKey, examplesHidden,
} from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { EXAMPLES } from "./examples.js";
import { PRACTICALS, inputsOf } from "./practicals.js";
import { CHECKS } from "./checks.js";

const $ = (id) => document.getElementById(id);
const LAB = "syssoft";
const R = "/runtimes/oslab";
const HOME = "/root/";
const TABS_KEY = "foct.syssoft.tabs";          // the files (exam.js sends each one during an exam)
const HOME_KEY = "foct.syssoft.home";          // the practice files, kept aside during an exam
const EXAM_KEY = "foct.syssoft.exam";          // the exam whose files are in TABS_KEY
const DONE_KEY = "foct.syssoft.done";
const TOOL_KEY = "foct.syssoft.tool";
const PROMPT = /root@syslab:[^\n]*# $/;
const MEMORY = 384 * 1024 * 1024;
const CMDLINE = "console=ttyS0,115200 quiet loglevel=3 tsc=reliable mitigations=off random.trust_cpu=on foct.host=syslab";
const SETTINGS = `${MEMORY}|${CMDLINE}`;
const SOURCE = /^[\w.\- ]+\.(c|h|cc|cpp|cxx|hpp|py|sh|txt|md|csv|asm|s|obj|l|lex|y|yacc|mk|in|out|dat|json|log)$|^(Makefile|makefile)$/i;
const TEXT_MAX = 200 * 1024;
const LOADED = Date.now();
const FIRST = `/* System Software Lab: your programs are the editor's tabs, and the files of Linux's home folder (~).
   Open a practical on the left: "Sample input" adds its input files, Run builds and runs the open file,
   and "Check my work" tries your program on inputs you have not seen. */
#include <stdio.h>

int main(int argc, char *argv[]) {
    printf("Hello from the System Software Lab\\n");
    return 0;
}
`;
const EXAM_FIRST = `/* Exam: write each answer in a file of its own (+ above, or Alt+N). Every file goes to your teacher. */
#include <stdio.h>

int main(int argc, char *argv[]) {
    return 0;
}
`;
// The commands Run types for a practical's programs (after building the open file)
const RUN = {
  symtab: "./symtab < commands.txt", pass1: "./pass1 input.asm", pass2: "tcc -o pass1 pass1.c -lm && ./pass1 input.asm > pass1.out && ./pass2",
  assembler: "./assembler input.asm", macro1: "./macro1 macro.asm", macro2: "tcc -o macro1 macro1.c && ./macro1 macro.asm > macro1.out && ./macro2",
  macro: "./macro macro.asm", sicpass1: "./sicpass1 copy.asm",
  sicpass2: "tcc -o sicpass1 sicpass1.c && ./sicpass1 copy.asm > sicpass1.out && ./sicpass2", sicasm: "./sicasm copy.asm",
  onepass: "./onepass copy.asm", absloader: "./absloader abs.obj", relocloader: "./relocloader reloc.obj 4000",
  linkloader: "./linkloader link.obj 4000", lexer: "./lexer test.c", average: "./average", editor: "./editor notes.txt",
};
const enc = new TextEncoder(), dec = new TextDecoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked or full */ } },
  raw(k) { try { return localStorage.getItem(k); } catch { return null; } },
  put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } },
};
const examState = () => { try { const s = window.__foctExam; return s && s.on && s.id ? s : null; } catch { return null; } };
const inExam = () => !!examState();

let monaco, editor, tabs, current = null, checking = false;
let emulator = null, linux = false, readying = false, t0 = 0, tail = "", pending = [], snapKey = "", restored = false;

// ---------------------------------------------------------------- the terminal
const term = new Terminal({
  fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 14, cursorBlink: true,
  scrollback: 5000, theme: { background: "#12111f", foreground: "#e9e7ff", cursor: "#f6c400" },
});
const fit = new FitAddon();
term.loadAddon(fit);
term.open($("term"));
term.attachCustomKeyEventHandler((e) => {      // Ctrl+Shift+C copies what is selected (Ctrl+C is the terminal's)
  if (e.type === "keydown" && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "c") {
    const s = term.getSelection();
    if (s) navigator.clipboard?.writeText(s).catch(() => {});
    return false;
  }
  return true;
});
function consoleSend(text) { if (emulator) emulator.bus.send("virtio-console0-input-bytes", enc.encode(text)); }
function fitTerminal() {
  try { fit.fit(); } catch { return; }
  if (emulator && linux) emulator.bus.send("virtio-console0-resize", [term.cols, term.rows]);
}
new ResizeObserver(() => fitTerminal()).observe($("term"));
term.onData(consoleSend);
function chip(kind, text) { $("chip").className = "chip " + kind; $("chipText").textContent = text; }
function flush() {
  if (!pending.length) return;
  const n = pending.reduce((s, b) => s + b.length, 0), bytes = new Uint8Array(n);
  let at = 0;
  for (const b of pending) { bytes.set(b, at); at += b.length; }
  pending = [];
  term.write(bytes);
  tail = (tail + dec.decode(bytes)).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").slice(-200);
  if (!readying && !restored && PROMPT.test(tail)) ready(`Linux started in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

// ---------------------------------------------------------------- the page's line into Linux (console 2)
let agentId = 0, agentBuf = "", agentWaiting = new Map(), agentQueue = Promise.resolve();
function agentOutput(bytes) {
  agentBuf += String.fromCharCode(...bytes);
  for (;;) {
    const a = agentBuf.indexOf("\x02"), z = agentBuf.indexOf("\x03", a);
    if (a < 0 || z < 0) return;
    const [id, rc, b64] = agentBuf.slice(a + 1, z).split(" ");
    agentBuf = agentBuf.slice(z + 1);
    const w = agentWaiting.get(id);
    if (!w) continue;
    agentWaiting.delete(id);
    clearTimeout(w.timer);
    w.resolve({ rc: Number(rc), out: dec.decode(Uint8Array.from(atob(b64 || ""), (c) => c.charCodeAt(0))) });
  }
}
/** Runs a bash script as root in Linux -> { rc, out }. */
function agentRun(script, ms = 170000) {
  return new Promise((resolve, reject) => {
    if (!emulator || !linux) { reject(new Error("Linux is not running yet.")); return; }
    const em = emulator, id = "s" + (++agentId);
    const timer = setTimeout(() => { agentWaiting.delete(id); reject(new Error("Linux did not answer in time.")); }, ms);
    agentWaiting.set(id, { resolve, timer });
    let bin = "";
    for (const b of enc.encode(script)) bin += String.fromCharCode(b);
    const bytes = enc.encode(`${id} ${btoa(bin)}\n`);
    agentQueue = agentQueue.then(() => new Promise((done) => {   // a little at a time: Linux drops what overflows
      let at = 0;
      const step = () => {
        if (em !== emulator) { done(); return; }
        const q = em.v86.cpu.devices.virtio_console.virtio.queues[4];
        while (at < bytes.length && q.has_request()) { em.bus.send("virtio-console1-input-bytes", bytes.subarray(at, at + 1024)); at += 1024; }
        if (at < bytes.length) setTimeout(step, 4); else done();
      };
      step();
    }));
  });
}

// ---------------------------------------------------------------- a snapshot of the freshly started Linux
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("foct-syssoft", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("snapshots");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function snapshotGet(key) {
  try {
    const d = await db();
    return await new Promise((resolve) => {
      const q = d.transaction("snapshots").objectStore("snapshots").get(key);
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => resolve(null);
    });
  } catch { return null; }
}
async function snapshotPut(key, buffer) {
  try {
    const d = await db();
    const tx = d.transaction("snapshots", "readwrite");
    tx.objectStore("snapshots").clear();
    tx.objectStore("snapshots").put(buffer, key);
    await new Promise((resolve) => { tx.oncomplete = tx.onerror = tx.onabort = resolve; });
  } catch { /* a private window or no space: the next start boots again */ }
}

// ---------------------------------------------------------------- the files: editor tabs = Linux's home folder
const synced = new Map();
let pushing = Promise.resolve(), pulling = false;
async function writeFile(name, text) {
  await emulator.create_file(HOME + name, enc.encode(text));
  const fs = emulator.fs9p, p = fs.SearchPath(HOME + name);
  if (p && p.id >= 0) fs.GetInode(p.id).mode = 0o100000 | (/\.(sh|bash)$/i.test(name) || text.startsWith("#!") ? 0o755 : 0o644);
}
function pushFiles(files) {
  if (!linux) return pushing;
  const em = emulator;
  pushing = pushing.then(async () => {
    if (em !== emulator) return;
    const names = new Set(files.map((f) => f.name));
    for (const f of files) {
      if (synced.get(f.name) === f.text) continue;
      await writeFile(f.name, f.text);
      synced.set(f.name, f.text);
    }
    for (const name of [...synced.keys()]) {
      if (names.has(name)) continue;
      try { emulator.fs9p.DeleteNode(HOME + name); } catch { /* already gone */ }
      synced.delete(name);
    }
  }).catch((e) => console.warn("System Software Lab: could not write a file into Linux", e));
  return pushing;
}
async function pullFiles() {
  if (!linux || pulling || checking) return;
  pulling = true;
  try {
    const fs = emulator.fs9p;
    const names = (fs.read_dir(HOME) || []).filter((n) => SOURCE.test(n));
    const here = new Set();
    for (const n of names) {
      const p = fs.SearchPath(HOME + n);
      if (!p || p.id < 0 || fs.IsDirectory(p.id) || fs.GetInode(p.id).size > TEXT_MAX) continue;
      const bytes = await emulator.read_file(HOME + n);
      if (bytes.subarray(0, 8192).includes(0)) continue;
      here.add(n);
      const text = dec.decode(bytes);
      if (text === synced.get(n)) continue;
      const tab = tabs.find(n);
      if (tab && synced.has(n) && tab.model.getValue() !== synced.get(n)) continue;
      synced.set(n, text);
      if (!tab) tabs.add(n, text, { activate: false });
      else if (tab.model.getValue() !== text) tab.model.setValue(text);
    }
    for (const n of [...synced.keys()]) {
      if (here.has(n) || names.includes(n)) continue;
      const tab = tabs.find(n);
      if (tab && tab.model.getValue() === synced.get(n)) tabs.drop(tab);
      synced.delete(n);
    }
  } catch (e) {
    console.warn("System Software Lab: could not read the home folder", e);
  } finally {
    pulling = false;
  }
}
setInterval(pullFiles, 1500);

// ---------------------------------------------------------------- Linux
async function ready(how) {
  readying = true;
  if (!restored && snapKey) {
    $("status").textContent = how + " · saving it for a quick start next time…";
    await snapshotPut(snapKey, await emulator.save_state());
  }
  linux = true;
  synced.clear();
  chip("ok", "Linux ready");
  $("status").textContent = how;
  fitTerminal();
  tabs.saveNow();
  await pushing;
}

async function start() {
  if (emulator) { linux = false; emulator.destroy(); }
  for (const w of agentWaiting.values()) { clearTimeout(w.timer); }
  agentWaiting = new Map();
  agentBuf = "";
  readying = false;
  term.reset();
  t0 = performance.now();
  tail = "";
  pending = [];
  chip("warn", "Starting Linux…");
  $("status").textContent = "Loading…";
  let version = "";
  try { version = (await (await fetch(`${R}/linux/version.txt`)).text()).trim(); } catch { /* boot without a snapshot */ }
  snapKey = version ? `${version}|${SETTINGS}` : "";
  const snapshot = snapKey ? await snapshotGet(snapKey) : null;
  restored = !!snapshot;
  if (!restored) term.write("\x1b[90mStarting Linux. The first time on this PC takes about 15 seconds; after that it starts at once.\x1b[0m\r\n");
  emulator = new V86({
    wasm_path: `${R}/v86/v86.wasm`, memory_size: MEMORY, vga_memory_size: 2 * 1024 * 1024,
    bios: { url: `${R}/v86/seabios.bin` }, vga_bios: { url: `${R}/v86/vgabios.bin` },
    bzimage: { url: `${R}/linux/vmlinuz-virt` }, initrd: { url: `${R}/linux/initramfs.gz` }, cmdline: CMDLINE,
    filesystem: { basefs: `${R}/linux/fs.json`, baseurl: `${R}/linux/flat/` },
    initial_state: snapshot ? { buffer: snapshot } : undefined,
    virtio_console: true, autostart: true, disable_keyboard: true, disable_mouse: true, disable_speaker: true, acpi: false,
  });
  emulator.add_listener("virtio-console0-output-bytes", (bytes) => {
    if (!pending.length) setTimeout(flush, 15);
    pending.push(bytes);
  });
  emulator.add_listener("virtio-console1-output-bytes", agentOutput);
  emulator.add_listener("download-progress", (e) => {
    if (!linux && e.file_name && e.lengthComputable) $("status").textContent = `Loading ${e.file_name.split("/").pop()}: ${Math.round(e.loaded / 1024)} KB`;
  });
  emulator.add_listener("download-error", (e) => { chip("bad", "Could not load Linux"); $("status").textContent = String(e && e.file_name || e); });
  emulator.add_listener("emulator-started", () => {
    if (!restored) { $("status").textContent = "Starting Linux (the first time takes about 15 s)…"; return; }
    term.write("\x1b[1;33mFoCT System Software Lab\x1b[0m: a real Linux, running in your browser.\r\nYour files are the editor's tabs, here in ~ (home).\r\n");
    ready(`Linux ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`).then(() => setTimeout(() => {
      flush();
      if (!PROMPT.test(tail)) consoleSend("\n");
    }, 500));
  });
}

// ---------------------------------------------------------------- Run
function command(name) {
  const stem = name.replace(/\.[^.]+$/, ""), q = (s) => (/^[\w.\-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
  const then = RUN[stem] || `./${q(stem)}`;
  if (/\.c$/i.test(name)) return `tcc -Wall -o ${q(stem)} ${q(name)} -lm && ${then}`;
  if (/\.(cc|cpp|cxx)$/i.test(name)) return `g++ -Wall -o ${q(stem)} ${q(name)} && ${then}`;
  if (/\.py$/i.test(name)) return `python3 ${q(name)}`;
  if (/\.(sh|bash)$/i.test(name)) return `bash ${q(name)}`;
  if (/\.asm$/i.test(name)) return `nasm -f elf32 ${q(name)} -o ${q(stem)}.o && ld -m elf_i386 ${q(stem)}.o -o ${q(stem)} && ./${q(stem)}; echo "exit status $?"`;
  if (/\.(l|lex|y|yacc)$/i.test(name)) {
    const l = tabs.tabs.find((t) => /\.(l|lex)$/i.test(t.name))?.name, y = tabs.tabs.find((t) => /\.(y|yacc)$/i.test(t.name))?.name;
    if (l && y) { const ys = y.replace(/\.[^.]+$/, ""); return `bison -d ${q(y)} && flex ${q(l)} && tcc -o ${q(ys)} ${q(ys)}.tab.c lex.yy.c -lm && ./${q(ys)}`; }
    if (l) return `flex ${q(l)} && tcc -o ${q(stem)} lex.yy.c -lm && ./${q(stem)}`;
    return `bison ${q(y)} && tcc -o ${q(stem)} ${q(stem)}.tab.c -lm && ./${q(stem)}`;
  }
  if (/^makefile$/i.test(name) || /\.mk$/i.test(name)) return "make";
  return "";
}
async function run() {
  const t = tabs.active, cmd = command(t.name);
  if (!cmd) { toast("Run builds and runs .c, .cpp, .py, .sh, .asm, lex and yacc files, and Makefiles. For other files, type a command in the terminal."); return; }
  if (!linux) { toast("Linux is still starting. Run works in a moment."); return; }
  tabs.saveNow();
  await pushing;
  if (!PROMPT.test(tail)) { consoleSend("\x03"); await sleep(300); }
  consoleSend("\x15cd ~ && " + cmd + "\n");
  term.focus();
}

// ---------------------------------------------------------------- files
async function save(saveAs = false) {
  const t = tabs.active;
  const r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "Program" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() {
  const files = await pickFiles({ accept: ".c,.h,.cpp,.py,.sh,.txt,.asm,.obj,.l,.y,.mk", multiple: true });
  for (const f of files || []) {
    if (f.file.size > TEXT_MAX) { toast(`${f.name} is too large to open here.`, "bad"); continue; }
    tabs.add(f.name, await f.file.text(), { handle: f.handle });
  }
}
/** Puts files into tabs; asks before replacing a tab that holds something else. */
async function putFiles(files, what) {
  const clash = Object.entries(files).filter(([n, t]) => tabs.find(n) && tabs.find(n).model.getValue() !== t).map(([n]) => n);
  if (clash.length) {
    const yes = await modal({
      title: `Replace ${clash.length === 1 ? clash[0] : "these files"}?`,
      html: `<p>${escapeHtml(what)} has ${clash.map((n) => `<code>${escapeHtml(n)}</code>`).join(", ")}, and so do your tabs. Replace yours with ${escapeHtml(what.toLowerCase())}'s?</p>`,
      actions: [{ label: "Cancel", value: false }, { label: "Replace", value: true, primary: true }],
    });
    if (!yes) return false;
  }
  let last = null;
  for (const [name, text] of Object.entries(files)) {
    const t = tabs.find(name);
    if (t) { if (t.model.getValue() !== text) t.model.setValue(text); last = t; }
    else last = tabs.add(name, text, { activate: false }) || tabs.find(name);
  }
  if (last) tabs.activate(tabs.find(Object.keys(files)[0]) || last);
  tabs.saveNow();
  return true;
}

// ---------------------------------------------------------------- practicals and checks
const exampleOf = (p) => EXAMPLES.find((e) => new RegExp(`^Practicals? ${p.id}:`).test(e.title));
const doneMarks = () => store.get(DONE_KEY, {}) || {};

function renderPracticals() {
  const box = $("practicals"), done = doneMarks(), exam = inExam();
  if (!current) {
    let html = `<p class="intro">Practicals from the system software (system programming) labs of SPPU, Mumbai, GTU, Anna
      University, KTU, VTU and Delhi University, and the systems labs of the IITs. Open one: <b>Sample input</b> adds its
      input files to your tabs, <b>Run</b> builds and runs the open file${exam ? "" : ", and <b>Check my work</b> tries your program on inputs you have not seen"}.</p>`;
    for (const group of [...new Set(PRACTICALS.map((p) => p.group))]) {
      html += `<div class="group">${escapeHtml(group)}</div><ul class="plist">`;
      for (const p of PRACTICALS.filter((x) => x.group === group)) {
        html += `<li><button data-open="${p.id}"><span class="num">${p.id}</span><span>${escapeHtml(p.title)}</span>${done[p.id] && !exam ? '<span class="tick" title="Checked: done">&#10003;</span>' : ""}</button></li>`;
      }
      html += "</ul>";
    }
    box.innerHTML = html;
    return;
  }
  const p = current, i = PRACTICALS.indexOf(p), sol = exampleOf(p), c = CHECKS[p.id];
  const canCheck = !exam && c && typeof c.run === "function", hint = !exam && c?.hint;
  const showSol = sol && !exam && !examplesHidden(LAB, sol.title), inputs = Object.keys(p.inputs || {});
  box.innerHTML = `<div class="ptop"><button class="btn btn-sm btn-ghost" data-act="list">&larr; All practicals</button>
      <span class="spacer"></span>
      <button class="btn btn-sm btn-ghost" data-act="prev" ${i ? "" : "disabled"}>&lsaquo; Previous</button>
      <button class="btn btn-sm btn-ghost" data-act="next" ${i < PRACTICALS.length - 1 ? "" : "disabled"}>Next &rsaquo;</button></div>
    <h2 class="ptitle"><small>Practical ${p.id}</small>${escapeHtml(p.title)}${done[p.id] && !exam ? ' <span class="tick" style="color:var(--ok)">&#10003;</span>' : ""}</h2>
    <div class="task">${p.task}</div>
    <div class="pbtns">${inputs.length ? `<button class="btn" data-act="inputs" title="${escapeHtml(inputs.join(", "))}">Sample input</button>` : ""}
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
  if (openBtn) { current = PRACTICALS.find((p) => p.id === openBtn.dataset.open); renderPracticals(); $("practicals").scrollTop = 0; return; }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  const i = PRACTICALS.indexOf(current);
  if (act === "list") current = null;
  else if (act === "prev") current = PRACTICALS[Math.max(0, i - 1)];
  else if (act === "next") current = PRACTICALS[Math.min(PRACTICALS.length - 1, i + 1)];
  else if (act === "hint") { const h = $("hintBox"); if (h) h.hidden = !h.hidden; return; }
  else if (act === "inputs") {
    const files = inputsOf(current), fresh = Object.fromEntries(Object.entries(files).filter(([n]) => !tabs.find(n)));
    if (!Object.keys(fresh).length) { toast(`You have ${Object.keys(files).join(" and ")} already.`); tabs.activate(tabs.find(Object.keys(files)[0])); return; }
    await putFiles(fresh, "The sample input");
    toast(`${Object.keys(fresh).join(", ")}: in your tabs, and in ~ for your program.`);
    return;
  } else if (act === "solution") {
    const sol = exampleOf(current);
    if (sol && await putFiles(sol.files, "The solution")) toast(`The solution is in ${Object.keys(sol.files).join(", ")}. Read it before you run it.`);
    return;
  } else if (act === "check") { check(current); return; }
  renderPracticals();
  $("practicals").scrollTop = 0;
});

async function check(p) {
  const box = $("resultBox"), btn = $("practicals").querySelector('[data-act="check"]');
  if (!linux) { toast("Linux is still starting: try again in a moment."); return; }
  btn.disabled = true;
  checking = true;
  box.innerHTML = '<p class="intro">Building your program and trying it on test inputs&hellip;</p>';
  let r;
  try {
    tabs.saveNow();
    await pushing;
    r = await CHECKS[p.id].run({ run: agentRun });
  } catch (e) {
    box.innerHTML = `<p class="intro">The check did not finish: ${escapeHtml(e.message || String(e))}</p>`;
    return;
  } finally {
    btn.disabled = false;
    checking = false;
  }
  if (current !== p) return;
  const marks = { ok: "&#10003;", no: "&#10007;", note: "i" };
  const goals = r.results.filter((x) => x.kind !== "note"), good = goals.filter((x) => x.kind === "ok").length;
  const all = goals.length > 0 && good === goals.length;
  const built = Object.values(r.raw?.builds || {}).some((b) => b === "ok");
  const printed = !built ? "" : (r.raw?.tests || []).map((t, k) => t ? Object.entries(t.files).filter(([n]) => !/^\.out1$/.test(n))
    .map(([n, text]) => `--- test ${k}: ${n === ".out" ? "what it printed" : n}\n${text.slice(0, 4000)}`).join("\n") : "").filter(Boolean).join("\n");
  box.innerHTML = `<ul class="results">${r.results.map((x) => `<li class="${x.kind}"><span class="mark">${marks[x.kind]}</span><span>${escapeHtml(x.text)}</span></li>`).join("")}</ul>
    <p class="verdict ${all ? "ok" : ""}">${all ? `Done: practical ${p.id} is complete.` : `${good} of ${goals.length} right.`}</p>
    ${printed ? `<details class="raw"><summary>What your program printed in the tests</summary><pre>${escapeHtml(printed)}</pre></details>` : ""}`;
  const done = doneMarks();
  if (all) done[p.id] = Date.now(); else delete done[p.id];
  store.set(DONE_KEY, done);
  if (all) {
    const h = $("practicals").querySelector(".ptitle");
    if (h && !h.querySelector(".tick")) h.insertAdjacentHTML("beforeend", ' <span class="tick" style="color:var(--ok)">&#10003;</span>');
  }
}

// ---------------------------------------------------------------- the tools
let T = null, toolId = (store.get(TOOL_KEY + ".id") || "pseudo"), machine = null, loaded = null;
const TOOLS = [
  { id: "pseudo", name: "Assembler (hypothetical machine)", sample: () => inputsOf(PRACTICALS[1])["input.asm"] },
  { id: "macro", name: "Macro processor", sample: () => inputsOf(PRACTICALS[3])["macro.asm"] },
  { id: "sic", name: "SIC / SIC/XE assembler", sample: () => inputsOf(PRACTICALS[5])["copy.asm"] },
  { id: "loader", name: "Loaders and the SIC/XE machine", sample: () => inputsOf(PRACTICALS[10])["link.obj"] },
];
const XE_LOOK = /^[^.\n]*\s[+#@]|^[^.\n]*\s(BASE|NOBASE|CLEAR|COMPR|TIXR|LDB|LDT|LDS|STB|STT|STS|RMO|ADDR|SUBR|MULR|DIVR|SHIFTL|SHIFTR|EXTDEF|EXTREF|CSECT|LTORG)\b|=[CX]'/im;   // SIC/XE features
const hx = (n, w) => (n < 0 ? n + 2 ** (4 * w) : n).toString(16).toUpperCase().padStart(w, "0").slice(-w);
const table = (heads, rows, cls = () => "") => `<div class="tablewrap"><table class="t"><tr>${heads.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>${rows.map((r, k) => `<tr class="${cls(r, k)}">${r.map((c) => `<td>${escapeHtml(c ?? "")}</td>`).join("")}</tr>`).join("")}</table></div>`;
const errorsHtml = (errs) => (errs?.length ? `<ul class="errors">${errs.map((e) => `<li>${e.line ? `Line ${e.line}: ` : ""}${escapeHtml(e.message)}</li>`).join("")}</ul>` : "");

async function showTools() {
  const box = $("tools");
  if (inExam()) { box.innerHTML = '<p class="intro">The tools are not available during the exam.</p>'; return; }
  if (!T) {
    try { T = await import("./tools.js"); } catch { T = {}; }
    if (!T.assemblePseudo) { box.innerHTML = '<p class="intro">The tools are not available now.</p>'; return; }
  }
  const tool = TOOLS.find((t) => t.id === toolId) || TOOLS[0];
  const input = store.get(`${TOOL_KEY}.${tool.id}`) ?? tool.sample();
  const opts = store.get(`${TOOL_KEY}.opts`, {}) || {};
  box.innerHTML = `<div class="toolpick">${TOOLS.map((t) => `<button data-tool="${t.id}" class="${t.id === tool.id ? "on" : ""}">${escapeHtml(t.name)}</button>`).join("")}</div>
    <p class="intro">${{
      pseudo: "Pass I and Pass II of a two-pass assembler for Dhamdhere's hypothetical machine: what your <code>pass1</code> and <code>pass2</code> should produce.",
      macro: "A two-pass macro processor: MNT, MDT, PNTAB, KPDTAB, the intermediate code, APTAB and the expansion. Both MACRO on its own line (Dhamdhere) and <code>NAME MACRO &amp;A</code> (Beck) work.",
      sic: "Beck's two-pass assembler for SIC or SIC/XE: literals, BASE, EQU, ORG and control sections (CSECT, EXTDEF, EXTREF), the listing and the object program.",
      loader: "Load an object program (absolute, relocating or linking loader), see ESTAB and memory, then run it on the SIC/XE machine one instruction at a time.",
    }[tool.id]}</p>
    <textarea id="toolIn" spellcheck="false" aria-label="Input">${escapeHtml(input)}</textarea>
    <div class="row">
      <button class="btn btn-run btn-sm" data-t="go">${tool.id === "loader" ? "Load" : "Run"}</button>
      <button class="btn btn-sm" data-t="from" title="The open tab's text into the box">From the open file</button>
      <button class="btn btn-sm" data-t="sample">Sample</button>
      ${tool.id === "sic" ? `<label>Machine <select id="optXe">${[["auto", "from the program"], ["xe", "SIC/XE"], ["sic", "SIC"]].map(([v, l]) => `<option value="${v}" ${(opts.machine || "auto") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
      ${tool.id === "loader" ? `<label>Loader <select id="optKind">${["absolute", "relocating", "linking"].map((k) => `<option ${(opts.kind || "linking") === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>
        <label>at <input type="text" id="optAt" size="7" value="${escapeHtml(opts.at || "4000")}" title="Load address (hex)"></label>` : ""}
    </div>
    <div id="toolOut"></div>`;
  runTool();
}

function runTool() {
  const tool = toolId, text = $("toolIn").value, out = $("toolOut");
  store.set(`${TOOL_KEY}.${tool}`, text);
  const opts = store.get(`${TOOL_KEY}.opts`, {}) || {};
  if ($("optXe")) opts.machine = $("optXe").value;
  if ($("optKind")) { opts.kind = $("optKind").value; opts.at = $("optAt").value.trim(); }
  store.set(`${TOOL_KEY}.opts`, opts);
  try {
    if (tool === "pseudo") {
      const r = T.assemblePseudo(text);
      out.innerHTML = errorsHtml(r.errors) +
        `<h3>Pass I (intermediate code) and Pass II (machine code)</h3>` +
        table(["LC", "Statement", "Intermediate code", "Machine code"], r.rows.map((x) => [x.lc ?? "", x.source, x.ic, x.code])) +
        `<h3>SYMTAB</h3>` + table(["#", "Symbol", "Address"], r.symtab.map((s) => [s.index, s.name, s.address ?? "?"])) +
        `<h3>LITTAB</h3>` + (r.littab.length ? table(["#", "Literal", "Address"], r.littab.map((l) => [l.index, l.literal, l.address ?? "?"])) : '<p class="none">No literals.</p>') +
        `<h3>POOLTAB</h3>` + table(["#", "First literal"], r.pooltab.map((p, k) => [k + 1, `#${p}`]));
    } else if (tool === "macro") {
      const r = T.macroProcess(text);
      out.innerHTML = errorsHtml(r.errors) +
        `<h3>MNT</h3>` + (r.mnt.length ? table(["#", "Name", "#PP", "#KP", "MDTP", "KPDTP"], r.mnt.map((m) => [m.index, m.name, m.pp, m.kp, m.mdtp, m.kpdtp || "-"])) : '<p class="none">No macros.</p>') +
        `<h3>PNTAB</h3>` + table(["Macro", "Parameters (P,1) (P,2) ..."], Object.entries(r.pntab).map(([k, v]) => [k, v.map((p, i) => `${i + 1}:${p}`).join("  ")])) +
        `<h3>KPDTAB</h3>` + (r.kpdtab.length ? table(["#", "Keyword", "Default"], r.kpdtab.map((k) => [k.index, k.name, k.default])) : '<p class="none">No keyword parameters.</p>') +
        `<h3>MDT</h3>` + table(["#", "Model statement"], r.mdt.map((m) => [m.index, m.text])) +
        `<h3>Intermediate code (Pass I's output)</h3><pre class="out">${escapeHtml(r.ic.join("\n"))}</pre>` +
        r.calls.map((c) => `<h3>APTAB of ${escapeHtml(c.line)}</h3>` + table(["#", "Parameter", "Actual"], c.aptab.map((a) => [a.index, a.parameter, a.value]))).join("") +
        `<h3>Expanded program (Pass II's output)</h3><pre class="out">${escapeHtml(r.expanded.join("\n"))}</pre>`;
    } else if (tool === "sic") {
      const xe = opts.machine === "xe" || (opts.machine !== "sic" && XE_LOOK.test(text));
      const r = T.assembleSic(text, { xe });
      out.innerHTML = errorsHtml(r.errors) +
        `<p class="intro">Assembled for ${xe ? "SIC/XE" : "SIC"}.</p><h3>Listing</h3>` + table(["Section", "LOC", "Label", "Op", "Operand", "Object code"], r.listing.map((l) => [l.section, l.loc == null ? "" : hx(l.loc, 4), l.label, l.op, l.operand, l.obj])) +
        r.sections.map((s) => `<h3>SYMTAB${r.sections.length > 1 ? " of " + escapeHtml(s.name) : ""} (start ${hx(s.start, 4)}, length ${hx(s.length, 4)})</h3>` +
          table(["Symbol", "Address", ""], s.symtab.map((x) => [x.name, hx(x.value, 4), x.rel ? "" : "absolute"])) +
          (s.littab.length ? `<h3>LITTAB${r.sections.length > 1 ? " of " + escapeHtml(s.name) : ""}</h3>` + table(["Literal", "Hex", "Length", "Address"], s.littab.map((l) => [l.name, l.hex, l.length, l.address == null ? "?" : hx(l.address, 4)])) : "")).join("") +
        `<h3>Object program</h3><pre class="out">${escapeHtml(r.object)}</pre><div class="row"><button class="btn btn-sm" data-t="toload">Load and run it</button>
          <button class="btn btn-sm" data-t="tofile">Into a file (object.obj)</button></div>`;
      out.dataset.object = r.object;
    } else {
      const at = parseInt(opts.at || "0", 16) || 0;
      loaded = T.loadObject(text, { kind: opts.kind || "linking", address: at });
      machine = null;
      out.innerHTML = errorsHtml(loaded.errors) +
        (loaded.estab.length ? `<h3>${opts.kind === "linking" ? "ESTAB" : "Control sections"}</h3>` + table(["Section", "Symbol", "Address", "Length"], loaded.estab.map((e) => [e.section === e.name ? e.name : "", e.section === e.name ? "" : e.name, hx(e.address, 6), e.length == null ? "" : hx(e.length, 4)])) : "") +
        (loaded.log.length ? `<h3>Modifications</h3><pre class="out">${escapeHtml(loaded.log.join("\n"))}</pre>` : "") +
        `<h3>Memory</h3><pre class="out">${escapeHtml(T.dump(loaded.memory) || "(nothing loaded)")}</pre>` +
        (loaded.start != null && loaded.memory.size ? `<h3>Run it on the SIC/XE machine (from ${hx(loaded.start, 6)})</h3>
          <div class="row"><label>Device F1 (input), a line a record</label></div>
          <textarea id="devIn" spellcheck="false" style="min-height:60px">${escapeHtml(store.get(`${TOOL_KEY}.dev`) ?? "HELLO WORLD\nSECOND LINE")}</textarea>
          <div class="row"><button class="btn btn-sm" data-t="step">Step</button><button class="btn btn-sm btn-run" data-t="run">Run</button><button class="btn btn-sm" data-t="reset">Reset</button></div>
          <div id="machineOut"></div>` : "");
    }
  } catch (e) {
    out.innerHTML = `<ul class="errors"><li>${escapeHtml(e.message || String(e))}</li></ul>`;
  }
}

function machineStep(all) {
  if (!loaded) return;
  if (!machine) {
    const dev = $("devIn")?.value ?? "";
    store.set(`${TOOL_KEY}.dev`, dev);
    machine = new T.SicMachine(loaded.memory, loaded.start, { input: { F1: dev } });
    machine.trace = [];
  }
  if (all) machine.run(200000);
  else { const s = machine.step(); if (s) machine.trace.push(s); }
  const R = machine.reg;
  $("machineOut").innerHTML = `<div class="regs">${["A", "X", "L", "B", "S", "T", "PC"].map((r) => `<span>${r} ${hx(R[r], 6)}</span>`).join("")}<span>CC ${machine.cc < 0 ? "&lt;" : machine.cc > 0 ? "&gt;" : "="}</span><span>${machine.steps} steps</span></div>` +
    (machine.trace.length ? `<pre class="out">${escapeHtml(machine.trace.slice(-8).map((s) => `${hx(s.at, 6)}  ${s.text}`).join("\n"))}</pre>` : "") +
    (machine.halted ? `<p class="intro">${escapeHtml(machine.halted)}.</p>` : "") +
    Object.keys(machine.output).map((d) => `<h3>Device ${escapeHtml(d)} (output)</h3><pre class="out">${escapeHtml(machine.outputText(d))}</pre>`).join("");
}

$("tools").addEventListener("click", (e) => {
  const pick = e.target.closest("[data-tool]");
  if (pick) { store.set(TOOL_KEY + ".id", pick.dataset.tool); toolId = pick.dataset.tool; showTools(); return; }
  const t = e.target.closest("[data-t]")?.dataset.t;
  if (!t) return;
  if (t === "go") runTool();
  else if (t === "from") { $("toolIn").value = tabs.active.model.getValue(); runTool(); }
  else if (t === "sample") { $("toolIn").value = TOOLS.find((x) => x.id === toolId).sample(); runTool(); }
  else if (t === "toload") {
    const obj = $("toolOut").dataset.object;
    store.set(`${TOOL_KEY}.loader`, obj);
    const o = store.get(`${TOOL_KEY}.opts`, {}) || {};
    const lines = obj.split("\n");                // several sections: linking; M records: relocating; else where it is
    o.kind = lines.filter((l) => l.startsWith("H")).length > 1 ? "linking" : lines.some((l) => l.startsWith("M")) ? "relocating" : "absolute";
    o.at = o.at || "4000";
    store.set(`${TOOL_KEY}.opts`, o);
    toolId = "loader";
    store.set(TOOL_KEY + ".id", toolId);
    showTools();
  } else if (t === "tofile") { putFiles({ "object.obj": $("toolOut").dataset.object + "\n" }, "The object program"); }
  else if (t === "step") machineStep(false);
  else if (t === "run") machineStep(true);
  else if (t === "reset") { machine = null; machineStep(false); }
});
$("tools").addEventListener("change", (e) => { if (e.target.matches("select, input")) runTool(); });

function showPane(name) {
  document.querySelectorAll(".side .tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.pane === name));
  for (const p of ["practicals", "tools"]) $(p).hidden = p !== name;
  if (name === "tools") showTools();
}
document.querySelector(".side .tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pane]");
  if (b) showPane(b.dataset.pane);
});

// ---------------------------------------------------------------- menus, help, layout
function help() {
  modal({
    title: "System Software Lab help",
    html: `<ul style="padding-left:18px;line-height:1.7;margin:0">
      <li>This lab is the system software, or system programming, course: assemblers, macro processors, loaders and
        linkers, lexical analysis, lex and yacc, and on the real machine x86 assembly, libraries, make and gdb. It runs
        on a real Linux in your browser, the OS Lab's, with <code>gcc</code>, <code>tcc</code>, <code>g++</code>,
        <code>python3</code>, <code>flex</code>, <code>bison</code>, <code>nasm</code>, <code>ld</code>,
        <code>objdump</code>, <code>readelf</code>, <code>nm</code>, <code>ar</code>, <code>make</code> and <code>gdb</code>.</li>
      <li><b>Your files</b> are the editor's tabs, and also the files of Linux's home folder (<code>~</code>). Files your
        program writes there appear as tabs too. They are kept in this browser.</li>
      <li><b>Practicals</b>: open one, add its <b>Sample input</b>, write the program, and <b>Run</b>
        (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>) builds and runs it on that input. <b>Check my work</b> runs it on inputs you have
        not seen and compares what it prints with what is right: the layout of your tables is up to you.</li>
      <li><b>Tools</b> work out the right answer for any input of your own: the tables and code of both assemblers, the
        macro processor's tables and expansion, the loaders' ESTAB and memory, and a SIC/XE machine to run a program on.</li>
      <li>In an exam the tasks stay, without hints, checks, solutions or tools, and you start with files of the exam's
        own; each one goes to your teacher. Your practice files come back after the exam.</li>
      <li>Copy in the terminal: select, then <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd>. <i>Restart Linux</i> gives a
        fresh Linux with your files (compiled programs are not kept).</li>
    </ul>`,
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
      if (files && await putFiles(files, "The example")) toast(`${Object.keys(files).join(", ")}: in your tabs.`);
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
    ({ zip: () => downloadBlob("system-software-lab.zip", makeZip(tabs.tabs.map((t) => ({ name: t.name, data: t.model.getValue() })))),
       restart: start, help, theme: toggleTheme })[cmd]?.();
  });
}

function initSplits() {
  const drag = (el, target, vertical) => {
    let on = false;
    el.addEventListener("pointerdown", (e) => { on = true; el.classList.add("drag"); el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => {
      if (!on) return;
      const r = target.parentElement.getBoundingClientRect();
      const pct = vertical ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
      target.style.flex = `0 0 ${Math.min(80, Math.max(15, pct))}%`;
    });
    el.addEventListener("pointerup", () => { on = false; el.classList.remove("drag"); });
  };
  drag($("vsplit"), document.querySelector(".side"), false);
  drag($("hsplit"), document.querySelector(".edit"), true);
}

function languageOf(name) {
  if (/\.(c|h|l|y|lex|yacc)$/i.test(name)) return "c";
  if (/\.(cc|cpp|cxx|hpp)$/i.test(name)) return "cpp";
  if (/\.py$/i.test(name)) return "python";
  if (/\.(sh|bash)$/i.test(name)) return "shell";
  if (/\.(asm|s)$/i.test(name)) return "mips";
  if (/^makefile$/i.test(name)) return "plaintext";
  return "plaintext";
}
function template(name) {
  if (/\.c$/i.test(name)) return "#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\nint main(int argc, char *argv[]) {\n    \n    return 0;\n}\n";
  if (/\.asm$/i.test(name)) return "section .text\nglobal _start\n_start:\n        mov     eax, 1          ; exit\n        mov     ebx, 0\n        int     0x80\n";
  if (/\.py$/i.test(name)) return `# ${name}\n\n`;
  if (/\.(sh|bash)$/i.test(name)) return `#!/bin/bash\n# ${name}\n\n`;
  return "";
}
function loadMonaco() {
  return new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
  });
}

// ---------------------------------------------------------------- exams: files of their own
async function settleExam() {
  while (window.__foctExamLoaded && Date.now() - LOADED < 2500 && !((window.__foctExam?.at || 0) >= LOADED - 100)) await sleep(100);
  const s = examState(), mine = store.raw(EXAM_KEY);
  if (s && mine !== s.id) {
    const now = store.get(TABS_KEY);
    const putBack = now && !mine && now.at >= (s.since || 0) * 1000 - 120e3 && store.raw(HOME_KEY) != null;   // (exam.js, after signing in again)
    if (!putBack) {
      if (!mine) store.put(HOME_KEY, store.raw(TABS_KEY) || "");
      store.set(TABS_KEY, { tabs: [{ name: "q1.c", text: EXAM_FIRST, saved: EXAM_FIRST }], active: "q1.c", at: Date.now() });
    }
    store.put(EXAM_KEY, s.id);
  } else if (!s && mine) {
    const home = store.raw(HOME_KEY);
    store.put(TABS_KEY, home || null);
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

async function boot() {
  initMenu();
  initSplits();
  await settleExam();
  monaco = await loadMonaco();
  editor = monaco.editor.create($("editor"), {
    model: null, theme: currentTheme() === "dark" ? "vs-dark" : "vs", automaticLayout: true,
    fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 15, minimap: { enabled: false },
    scrollBeyondLastLine: false, fixedOverflowWidgets: true,
  });
  tabs = new EditorTabs({ monaco, editor, bar: $("tabs"), key: TABS_KEY, language: languageOf, ext: ".c", exts: SOURCE,
    base: "main", template, tabSize: 4, onSaved: pushFiles });
  tabs.restore(inExam() ? EXAM_FIRST : FIRST);
  window.addEventListener("foct-theme", () => monaco.editor.setTheme(currentTheme() === "dark" ? "vs-dark" : "vs"));
  editor.onDidChangeCursorPosition((e) => { $("cursor").textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, run);
  editor.addCommand(monaco.KeyCode.F5, run);
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save());
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, open);
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if ((ctrl && !e.shiftKey && k === "enter") || e.key === "F5") { e.preventDefault(); e.stopPropagation(); run(); }
    else if (ctrl && !e.shiftKey && k === "s") { e.preventDefault(); e.stopPropagation(); save(); }
    else if (ctrl && !e.shiftKey && k === "o") { e.preventDefault(); e.stopPropagation(); open(); }
  }, true);
  $("btnRun").onclick = run;
  $("btnNew").onclick = () => tabs.newTab();
  $("btnOpen").onclick = open;
  $("btnSave").onclick = () => save();
  renderPracticals();
  window.addEventListener("foct-examples", () => renderPracticals());
  setInterval(watchExam, 2000);
  start();
  const tried = tryExample(LAB);
  if (tried && typeof tried.text === "string") putFiles({ [tried.name || "example.c"]: tried.text }, "The example");
}

// For trying things from the browser console (and the lab's tests)
window.syssoft = {
  run: agentRun, check: (id) => CHECKS[id].run({ run: agentRun }), open: (id) => { current = PRACTICALS.find((p) => p.id === String(id)) || null; renderPracticals(); showPane("practicals"); },
  screen(lines = 30) {
    const b = term.buffer.active, out = [];
    for (let i = Math.max(0, b.length - 300); i < b.length; i++) out.push(b.getLine(i).translateToString(true));
    return out.filter((l) => l.trim()).slice(-lines).join("\n");
  },
  get tabs() { return tabs; }, get linux() { return linux; }, get emulator() { return emulator; }, putFiles,
};

boot().catch((e) => { console.error(e); chip("bad", "Could not start"); $("status").textContent = "The System Software Lab could not start: " + (e.message || e); });
