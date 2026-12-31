// FoCT Virtual Labs - OS Lab: a real Linux (Alpine 3.24, 32-bit) running in this browser tab in v86, an x86 PC
// emulator compiled to WebAssembly, next to an editor. Nothing runs on the lab server: it only sends the files
// (tools/make_oslab.py builds them), and Linux fetches each one the first time it reads it.
//
// - The first start boots Linux (about 15 s) and keeps a snapshot of the freshly started machine in this browser
//   (IndexedDB). Later starts, and Restart, restore the snapshot in under a second.
// - The editor's tabs are the student's files. They are kept in this browser (localStorage, like the other labs:
//   exam mode sends each one) and are the files of Linux's home folder: the editor writes them there, and files
//   made or changed in the terminal (nano, cp, a program writing a file) come back into the editor.
// - The shell runs on the virtio console, which tells Linux the terminal's size (for nano, htop and less).
import { V86 } from "/runtimes/oslab/v86/libv86.mjs";
import { Terminal } from "/runtimes/oslab/xterm/xterm.mjs";
import { FitAddon } from "/runtimes/oslab/xterm/addon-fit.mjs";
import {
  toast, modal, saveToDisk, pickFiles, downloadBlob, makeZip, toggleTheme, currentTheme, escapeHtml, tryExample,
  teacherMenu, watchTeacherExamples, exampleKey,
} from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { EXAMPLES } from "./examples.js";

const $ = (id) => document.getElementById(id);
const R = "/runtimes/oslab";
const HOME = "/root/";
const TABS_KEY = "foct.oslab.tabs";            // the student's files (exam.js sends each one)
const CC_KEY = "foct.oslab.cc";
const PROMPT = /root@oslab:[^\n]*# $/;
const MEMORY = 384 * 1024 * 1024;
const CMDLINE = "console=ttyS0,115200 quiet loglevel=3 tsc=reliable mitigations=off random.trust_cpu=on";
const SETTINGS = `${MEMORY}|${CMDLINE}`;      // a snapshot only fits the machine it was taken of
// The files of the home folder that are the student's: text files with these names (programs are left out).
const SOURCE = /^[\w.\- ]+\.(c|h|cc|cpp|cxx|hpp|hh|py|sh|bash|txt|md|csv|dat|in|out|java|s|asm|l|y|awk|sed|mk|json|log)$|^(Makefile|makefile)$/i;
const TEXT_MAX = 200 * 1024;
const FIRST = `/* Your C program. Press Run (Ctrl+Enter), or type in the terminal on the right:
       gcc main.c -o main && ./main
   A new file: + above (Alt+N). Example programs: Examples & more. */
#include <stdio.h>
#include <unistd.h>

int main(void) {
    printf("Hello from process %d\\n", getpid());
    return 0;
}
`;
const enc = new TextEncoder(), dec = new TextDecoder();

let monaco, editor, tabs;
let emulator = null, linux = false, readying = false, t0 = 0, tail = "", pending = [], snapKey = "", restored = false;
let useTcc = false;
try { useTcc = localStorage.getItem(CC_KEY) === "tcc"; } catch { /* storage blocked */ }

// ---------------------------------------------------------------- the terminal
const term = new Terminal({
  fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 14, cursorBlink: true,
  scrollback: 5000, theme: { background: "#12111f", foreground: "#e9e7ff", cursor: "#f6c400" },
});
const fit = new FitAddon();
term.loadAddon(fit);
term.open($("term"));

function consoleSend(text) {
  if (emulator) emulator.bus.send("virtio-console0-input-bytes", enc.encode(text));
}
function fitTerminal() {
  try { fit.fit(); } catch { return; }
  if (emulator && linux) emulator.bus.send("virtio-console0-resize", [term.cols, term.rows]);
}
new ResizeObserver(() => fitTerminal()).observe($("term"));
term.onData(consoleSend);

function chip(kind, text) {
  $("chip").className = "chip " + kind;
  $("chipText").textContent = text;
}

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

// ---------------------------------------------------------------- a snapshot of the freshly started Linux
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("foct-oslab", 1);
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
    const tx = d.transaction("snapshots", "readwrite", { durability: "strict" });
    tx.objectStore("snapshots").clear();                 // one snapshot: the current Linux's
    tx.objectStore("snapshots").put(buffer, key);
    await new Promise((resolve) => { tx.oncomplete = tx.onerror = tx.onabort = resolve; });
  } catch { /* a private window or no space: the next start boots again */ }
}

// ---------------------------------------------------------------- the files: editor tabs = Linux's home folder
const synced = new Map();      // name -> text known to be the same in the editor and in Linux
let pushing = Promise.resolve(), pulling = false;

async function writeFile(name, text) {
  await emulator.create_file(HOME + name, enc.encode(text));
  const fs = emulator.fs9p, p = fs.SearchPath(HOME + name);
  if (p && p.id >= 0) fs.GetInode(p.id).mode = 0o100000 | (/\.(sh|bash)$/i.test(name) || text.startsWith("#!") ? 0o755 : 0o644);
}

function pushFiles(files) {             // editor -> Linux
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
  }).catch((e) => console.warn("OS Lab: could not write a file into Linux", e));
  return pushing;
}

async function pullFiles() {            // Linux -> editor: files made or changed in the terminal
  if (!linux || pulling) return;
  pulling = true;
  try {
    const fs = emulator.fs9p;
    const names = (fs.read_dir(HOME) || []).filter((n) => SOURCE.test(n));
    const here = new Set();
    for (const n of names) {
      const p = fs.SearchPath(HOME + n);
      if (!p || p.id < 0 || fs.IsDirectory(p.id) || fs.GetInode(p.id).size > TEXT_MAX) continue;
      const bytes = await emulator.read_file(HOME + n);
      if (bytes.subarray(0, 8192).includes(0)) continue;               // not text
      here.add(n);
      const text = dec.decode(bytes);
      if (text === synced.get(n)) continue;
      const tab = tabs.find(n);
      if (tab && synced.has(n) && tab.model.getValue() !== synced.get(n)) continue;   // changed on both sides: the editor wins
      synced.set(n, text);
      if (!tab) tabs.add(n, text, { activate: false });                 // a new file, made in the terminal
      else if (tab.model.getValue() !== text) tab.model.setValue(text); // changed in the terminal
    }
    for (const n of [...synced.keys()]) {
      if (here.has(n) || names.includes(n)) continue;
      const tab = tabs.find(n);
      if (tab && tab.model.getValue() === synced.get(n)) tabs.drop(tab); // deleted in the terminal
      synced.delete(n);
    }
  } catch (e) {
    console.warn("OS Lab: could not read the home folder", e);
  } finally {
    pulling = false;
  }
}
setInterval(pullFiles, 1500);

// ---------------------------------------------------------------- Linux
async function ready(how) {
  readying = true;
  if (!restored && snapKey) {           // a clean snapshot first, before the student's files go in
    $("status").textContent = how + " · saving it for a quick start next time…";
    await snapshotPut(snapKey, await emulator.save_state());
  }
  linux = true;
  synced.clear();
  chip("ok", "Linux ready");
  $("status").textContent = how;
  window.oslab.startSeconds = (performance.now() - t0) / 1000;
  fitTerminal();
  tabs.saveNow();                       // -> pushFiles: the tabs become the home folder's files
  await pushing;
}

async function start() {
  if (emulator) { linux = false; emulator.destroy(); }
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
    wasm_path: `${R}/v86/v86.wasm`,
    memory_size: MEMORY,
    vga_memory_size: 2 * 1024 * 1024,
    bios: { url: `${R}/v86/seabios.bin` },
    vga_bios: { url: `${R}/v86/vgabios.bin` },
    bzimage: { url: `${R}/linux/vmlinuz-virt` },
    initrd: { url: `${R}/linux/initramfs.gz` },
    cmdline: CMDLINE,
    filesystem: { basefs: `${R}/linux/fs.json`, baseurl: `${R}/linux/flat/` },
    initial_state: snapshot ? { buffer: snapshot } : undefined,
    virtio_console: true,
    autostart: true,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
    acpi: false,
  });
  emulator.add_listener("virtio-console0-output-bytes", (bytes) => {
    if (!pending.length) setTimeout(flush, 15);      // (a timer: animation frames stop while the tab is hidden)
    pending.push(bytes);
  });
  emulator.add_listener("download-progress", (e) => {
    if (!linux && e.file_name && e.lengthComputable) $("status").textContent = `Loading ${e.file_name.split("/").pop()}: ${Math.round(e.loaded / 1024)} KB`;
  });
  emulator.add_listener("download-error", (e) => { chip("bad", "Could not load Linux"); $("status").textContent = String(e && e.file_name || e); });
  emulator.add_listener("emulator-started", () => {
    if (!restored) { $("status").textContent = "Starting Linux (the first time takes about 15 s)…"; return; }
    term.write("\x1b[1;33mFoCT OS Lab\x1b[0m: a real Linux, running in your browser.\r\nYour files are the editor's tabs, here in ~ (home).\r\n");
    ready(`Linux ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`).then(() => setTimeout(() => {
      flush();                            // the new terminal size makes bash draw its prompt again;
      if (!PROMPT.test(tail)) consoleSend("\n");   // if it did not, ask for a fresh one
    }, 500));
  });
}

// ---------------------------------------------------------------- Run, files, menus
function command(name) {
  const stem = name.replace(/\.[^.]+$/, "");
  const q = (s) => /^[\w.\-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;
  if (/\.c$/i.test(name)) return `${useTcc ? "tcc" : "gcc"} -Wall -pthread -o ${q(stem)} ${q(name)} -lm && ./${q(stem)}`;
  if (/\.(cc|cpp|cxx)$/i.test(name)) return `g++ -Wall -pthread -o ${q(stem)} ${q(name)} && ./${q(stem)}`;
  if (/\.py$/i.test(name)) return `python3 ${q(name)}`;
  if (/\.(sh|bash)$/i.test(name)) return `bash ${q(name)}`;
  return "";
}

async function run() {
  const t = tabs.active, cmd = command(t.name);
  if (!cmd) { toast("Run works for .c, .cpp, .py and .sh files. For other files, type a command in the terminal."); return; }
  if (!linux) { toast("Linux is still starting. Run works in a moment."); return; }
  tabs.saveNow();
  await pushing;
  if (!PROMPT.test(tail)) {             // a program is still running, or a command is half typed
    consoleSend("\x03");
    await new Promise((r) => setTimeout(r, 300));
  }
  consoleSend("\x15cd ~ && " + cmd + "\n");
  term.focus();
}

async function save(saveAs = false) {
  const t = tabs.active;
  const r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "Program" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}

async function open() {
  const files = await pickFiles({ accept: ".c,.h,.cpp,.cc,.hpp,.py,.sh,.txt,.md,.csv,.java,.mk", multiple: true });
  for (const f of files || []) {
    if (f.file.size > TEXT_MAX) { toast(`${f.name} is too large to open here.`, "bad"); continue; }
    tabs.add(f.name, await f.file.text(), { handle: f.handle });
  }
}

function downloadAll() {
  downloadBlob("os-lab-files.zip", makeZip(tabs.tabs.map((t) => ({ name: t.name, data: t.model.getValue() }))));
}

function setTcc(on) {
  useTcc = on;
  try { localStorage.setItem(CC_KEY, on ? "tcc" : "gcc"); } catch { /* storage blocked */ }
  $("cmdTcc").classList.toggle("on", on);
}

function help() {
  modal({
    title: "OS Lab help",
    html: `<ul style="padding-left:18px;line-height:1.7;margin:0">
      <li>This is a real Linux (Alpine 3.24) running inside your browser, on your PC. Everything an operating systems course
        uses works: <code>fork</code>, <code>exec</code>, <code>wait</code>, pipes, shared memory, message queues, signals,
        threads, mutexes and semaphores, and the tools <code>ps</code>, <code>top</code>, <code>htop</code>, <code>pstree</code>,
        <code>kill</code>, <code>ipcs</code>, <code>strace</code> and <code>man</code> (try <code>man 2 fork</code>).</li>
      <li><b>Your files</b> are the editor's tabs, and they are also the files of Linux's home folder (<code>~</code>): edit
        them on the left, compile them on the right. Files you make in the terminal (<code>nano q3.c</code>, or a program
        writing a file) appear as tabs too. They are kept in this browser between visits.</li>
      <li><b>Run</b> (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>) types the command for the open file into the terminal:
        <code>gcc</code> for C, <code>g++</code> for C++, <code>python3</code> and <code>bash</code>. Or type your own:
        <code>gcc q1.c -o q1 -pthread && ./q1</code>. <code>tcc</code> compiles C much faster than <code>gcc</code>
        (<i>Examples &amp; more</i> lets Run use it).</li>
      <li>One question per file: <b>+</b> (or <kbd>Alt</kbd>+<kbd>N</kbd>) adds a tab, a double-click renames it. In an
        exam, each file reaches your teacher.</li>
      <li>The emulated PC has one CPU and switches threads only between steps of a program, so a race condition needs a
        little work between reading and writing shared data to show (see the <i>race.c</i> example). Run it a few times.</li>
      <li><b>Restart Linux</b> gives a fresh Linux with your files. Compiled programs are not kept: compile again.
        Copying and pasting in the terminal: <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd>.</li>
    </ul>`,
  });
}

function initMenu() {
  const menu = $("menu"), btn = $("btnMenu");
  const item = (ex) => {
    const b = document.createElement("button");
    b.innerHTML = `${escapeHtml(ex.title)}<small>${escapeHtml(ex.name)}</small>`;
    b.onclick = () => { menu.hidden = true; openExample(ex); };
    return b;
  };
  for (const ex of EXAMPLES) $("examples").appendChild(exampleKey(item(ex), ex.title));
  watchTeacherExamples("oslab", (list) => teacherMenu($("examples"), list, item));
  btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.hidden = true; });
  menu.addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (!cmd) return;
    menu.hidden = true;
    ({ zip: downloadAll, tcc: () => setTcc(!useTcc), restart: start, help, theme: toggleTheme })[cmd]?.();
  });
}

function initSplit() {
  const sp = $("vsplit"), edit = document.querySelector(".edit"), lab = document.querySelector(".lab");
  let drag = false;
  sp.addEventListener("pointerdown", (e) => { drag = true; sp.classList.add("drag"); sp.setPointerCapture(e.pointerId); });
  sp.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = lab.getBoundingClientRect(), vertical = matchMedia("(max-width: 860px)").matches;
    const pct = vertical ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
    edit.style.flex = `0 0 ${Math.min(80, Math.max(20, pct))}%`;
  });
  sp.addEventListener("pointerup", () => { drag = false; sp.classList.remove("drag"); });
}

function languageOf(name) {
  if (/\.(c|h)$/i.test(name)) return "c";
  if (/\.(cc|cpp|cxx|hpp|hh)$/i.test(name)) return "cpp";
  if (/\.py$/i.test(name)) return "python";
  if (/\.(sh|bash)$/i.test(name)) return "shell";
  if (/\.java$/i.test(name)) return "java";
  if (/\.md$/i.test(name)) return "markdown";
  return "plaintext";
}

function template(name) {
  if (/\.py$/i.test(name)) return `# ${name}\n\n`;
  if (/\.(sh|bash)$/i.test(name)) return `#!/bin/bash\n# ${name}\n\n`;
  if (/\.(cc|cpp|cxx)$/i.test(name)) return "#include <iostream>\nusing namespace std;\nint main() {\n    \n    return 0;\n}\n";
  if (/\.c$/i.test(name)) return "#include <stdio.h>\n#include <stdlib.h>\n#include <unistd.h>\nint main(void) {\n    \n    return 0;\n}\n";
  return "";
}

function loadMonaco() {
  return new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
  });
}

async function boot() {
  monaco = await loadMonaco();
  editor = monaco.editor.create($("editor"), {
    model: null,
    theme: currentTheme() === "dark" ? "vs-dark" : "vs",
    automaticLayout: true,
    fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace',
    fontSize: 15,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fixedOverflowWidgets: true,
  });
  tabs = new EditorTabs({ monaco, editor, bar: $("tabs"), key: TABS_KEY, language: languageOf, ext: ".c", exts: SOURCE,
    base: "main", template, tabSize: 4, onSaved: pushFiles });
  tabs.restore(FIRST);
  window.addEventListener("foct-theme", () => monaco.editor.setTheme(currentTheme() === "dark" ? "vs-dark" : "vs"));
  editor.onDidChangeCursorPosition((e) => { $("cursor").textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, run);
  editor.addCommand(monaco.KeyCode.F5, run);
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save());
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, open);
  // Also when the terminal has the focus (Ctrl+S would otherwise stop the terminal's output, as XOFF).
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && k === "enter" || e.key === "F5") { e.preventDefault(); e.stopPropagation(); run(); }
    else if (ctrl && !e.shiftKey && k === "s") { e.preventDefault(); e.stopPropagation(); save(); }
    else if (ctrl && !e.shiftKey && k === "o") { e.preventDefault(); e.stopPropagation(); open(); }
  }, true);
  $("btnRun").onclick = run;
  $("btnNew").onclick = () => tabs.newTab();
  $("btnOpen").onclick = open;
  $("btnSave").onclick = () => save();
  setTcc(useTcc);
  initMenu();
  initSplit();
  start();
  const tried = tryExample("oslab");                // the teacher trying an example from the server PC's examples page
  if (tried && tried.name && typeof tried.text === "string") openExample(tried);
}

function openExample(ex) {
  tabs.add(ex.name, ex.text);
  toast(`${ex.name} is in its own tab. Press Run.`);
}

// For trying things out from the browser console: oslab.run("ls -l"), oslab.screen()
window.oslab = {
  run: (cmd) => consoleSend(cmd + "\n"),
  screen(lines = 30) {           // the terminal's last lines, as text
    const b = term.buffer.active, out = [];
    for (let i = Math.max(0, b.length - 300); i < b.length; i++) out.push(b.getLine(i).translateToString(true));
    return out.filter((l) => l.trim()).slice(-lines).join("\n");
  },
  get emulator() { return emulator; },
  get tabs() { return tabs; },
  get linux() { return linux; },
  startSeconds: 0,
};

boot().catch((e) => { console.error(e); chip("bad", "Could not start"); $("status").textContent = "The OS Lab could not start: " + (e.message || e); });
