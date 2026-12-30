// FoCT Virtual Labs - Linux Lab: Linux administration (users, permissions, rpm, services, networking, RAID, LVM,
// NFS, FTP, DHCP ...) on a machine of one's own, station1.example.com, with a second one beside it on the same network,
// client.example.com. Both run in this browser tab (machine.js); the lab server only sends the files.
//
// - Three terminals: station1 as root, station1's login prompt, and the client as root.
// - The practicals of the course (practicals.js), each with a hint and "Check my work", which looks at the machine
//   itself (checks.txt), and worked examples (examples.js) whose commands a click types into the right terminal.
// - The machine is kept in this browser and is as it was left when the page is opened again. During an exam there is
//   a new machine for the exam, no hints, checks or examples (the lab server sends those files empty), and the work
//   goes to the teacher with the other labs' drafts (exam.js): the answers in Notes, a report of the machine (users,
//   network, disks, services, the commands typed ...) and the text of the terminals.
import { Terminal } from "/runtimes/oslab/xterm/xterm.mjs";
import { FitAddon } from "/runtimes/oslab/xterm/addon-fit.mjs";
import {
  toast, modal, downloadBlob, toggleTheme, escapeHtml, tryExample, teacherMenu, watchTeacherExamples, exampleKey,
  examplesHidden,
} from "/assets/js/foct.js";
import { Machine, forget } from "./machine.js";
import { PRACTICALS } from "./practicals.js";
import { EXAMPLES } from "./examples.js";

const $ = (id) => document.getElementById(id);
const LAB = "linux";
const LOADED = Date.now();
const PORTS = [
  { name: "station1 · root", file: "terminal-station1-root.txt" },
  { name: "station1 · log in", file: "terminal-station1-login.txt" },
  { name: "client.example.com", file: "terminal-client.txt" },
];
const NOTES_KEY = "foct.linux.notes";       // the notes, outside exams
const TABS_KEY = "foct.linux.tabs";         // an exam's work, which exam.js sends: answers, report, terminals
const DONE_KEY = "foct.linux.done";         // the practicals checked as done, for each machine
const TRANSCRIPT_MAX = 150 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};

let machine = null, key = "", active = 0, current = null, checks = { lib: "", parts: {} };
const examState = () => { try { const s = window.__foctExam; return s && s.on && s.id ? s : null; } catch { return null; } };
const inExam = () => !!examState();

// ---------------------------------------------------------------- the terminals
const terms = PORTS.map((p, i) => {
  const t = new Terminal({
    fontFamily: '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace', fontSize: 14, cursorBlink: true, scrollback: 5000,
    theme: { background: "#12111f", foreground: "#e9e7ff", cursor: "#f6c400" },
  });
  const fit = new FitAddon();
  t.loadAddon(fit);
  t.open($(`term${i}`));
  t.onData((d) => machine?.input(i, d));
  t.attachCustomKeyEventHandler((e) => {      // Ctrl+Shift+C copies what is selected (Ctrl+C is the terminal's)
    if (e.type === "keydown" && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "c") {
      const s = t.getSelection();
      if (s) navigator.clipboard?.writeText(s).catch(() => {});
      return false;
    }
    return true;
  });
  return { t, fit, pending: [], timer: 0 };
});

function output(i, bytes) {
  const x = terms[i];
  if (!x.timer) x.timer = setTimeout(() => flush(i), 15);   // (a timer: animation frames stop while the tab is hidden)
  x.pending.push(bytes);
}
function flush(i) {
  const x = terms[i];
  x.timer = 0;
  const n = x.pending.reduce((s, b) => s + b.length, 0), all = new Uint8Array(n);
  let at = 0;
  for (const b of x.pending) { all.set(b, at); at += b.length; }
  x.pending = [];
  x.t.write(all);
}
function clearTerms() {
  if (inExam()) keepTranscripts(true);
  for (const x of terms) { clearTimeout(x.timer); x.timer = 0; x.pending = []; x.t.reset(); }
}
function fitAll() {
  for (const x of terms) { try { x.fit.fit(); } catch { /* not laid out yet */ } }
  const t = terms[active].t;
  if (machine?.state === "on") machine.resize(t.cols, t.rows);
}
new ResizeObserver(() => fitAll()).observe($("terms"));

function showTerm(i, focus = true) {
  active = i;
  document.querySelectorAll("#termTabs button").forEach((b) => b.classList.toggle("on", Number(b.dataset.term) === i));
  terms.forEach((x, n) => $(`term${n}`).classList.toggle("on", n === i));
  fitAll();
  if (focus) terms[i].t.focus();
}
$("termTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-term]");
  if (b) showTerm(Number(b.dataset.term));
});

/** The text of a terminal, scrollback included. */
function screenText(i) {
  const b = terms[i].t.buffer.active, lines = [];
  for (let n = 0; n < b.length; n++) {
    const l = b.getLine(n);
    if (!l) continue;
    const s = l.translateToString(true);
    if (l.isWrapped && lines.length) lines[lines.length - 1] += s; else lines.push(s);
  }
  return lines.join("\n").replace(/\n+$/, "") + "\n";
}

// ---------------------------------------------------------------- the machine
function chip(kind, text) {
  $("chip").className = "chip " + kind;
  $("chipText").textContent = text;
}
const CHIPS = { load: ["warn", "Loading…"], boot: ["warn", "Starting Linux…"], hold: ["warn", "Almost ready…"], on: ["ok", "Linux ready"],
                off: ["", "Switched off"], bad: ["bad", "Not running"], away: ["", "In another tab"] };

function onState(state, text) {
  chip(...(CHIPS[state] || ["", state]));
  $("status").textContent = text || "";
  cover(state, text);
  if (state === "boot" && /first time/.test(text) && !onState.told) {
    onState.told = true;
    terms[0].t.write("\x1b[90mStarting Linux. The first time on this PC takes about 35 seconds; after that a few seconds.\x1b[0m\r\n");
  }
  if (state === "on") {
    onState.told = false;
    fitAll();
    notice();
    if (inExam()) setTimeout(examReport, 3000);
  }
}

function cover(state, text) {
  const box = $("cover"), btns = $("coverBtns");
  const actions = {
    off: [["Switch it on", () => machine.power()]],
    away: [["Use it here", () => machine.power()]],
    bad: [["Start it again", () => machine.power()], ["Reset the machine…", reset]],
  }[state];
  box.hidden = !actions;
  if (!actions) return;
  $("coverText").textContent = state === "away"
    ? "This machine is open in another tab of this browser. It runs in one tab at a time."
    : text || "The machine is not running.";
  btns.replaceChildren(...actions.map(([label, f], n) => {
    const b = document.createElement("button");
    b.className = n ? "btn" : "btn btn-primary";
    b.textContent = label;
    b.onclick = f;
    return b;
  }));
}

function notice() {
  const n = $("notice");
  if (inExam()) {
    n.innerHTML = "<b>Exam.</b> This is a new machine for the exam. Your teacher receives your answers (Notes), a report of " +
      "the machine with the commands you typed, and the text of the terminals.";
    n.hidden = false;
  } else if (machine?.older) {
    n.innerHTML = "This machine was made by an earlier version of the Linux Lab. It works as it is; <i>Reset the machine</i> " +
      "gives you a new one (what you did on this one is lost). <button class=\"btn btn-sm\">Reset…</button>";
    n.querySelector("button").onclick = reset;
    n.hidden = false;
  } else n.hidden = true;
}

async function useMachine(k) {
  if (machine && key === k) return;
  const old = machine;
  machine = null;
  key = k;
  if (old) await old.close();
  for (const x of terms) { clearTimeout(x.timer); x.timer = 0; x.pending = []; x.t.reset(); }   // (not into the new one's text)
  if (k.startsWith("exam-")) await forget((x) => String(x).startsWith("exam-") && x !== k);   // earlier exams' machines
  machine = new Machine(k, { output, state: onState, clear: clearTerms });
  window.linuxlab.machine = machine;
  loadNotes();
  renderPracticals();
  notice();
  machine.start();
}

function watchExam() {                    // exam.js's state: an exam has its own machine
  const s = examState(), k = s ? `exam-${s.id}` : "home";
  if (k !== key) {
    toast(s ? "Exam mode: a new machine for the exam is starting." : "Exam mode has ended: back to your own machine.");
    useMachine(k);
  }
}

async function restart() {
  if (machine?.state !== "on") { machine?.power(); return; }
  try { await machine.run("(sleep 0.3; /sbin/reboot) >/dev/null 2>&1 &", 8000); }
  catch { machine.power(); }
}

async function reset() {
  const ok = await modal({
    title: "Reset the machine?",
    html: "<p>You get a new machine, as it was the first time. Everything done on this one (users, files, disks, services) is lost.</p>",
    actions: [{ label: "Cancel", value: false }, { label: "Reset", value: true, primary: true }],
  });
  if (!ok || !machine) return;
  const done = store.get(DONE_KEY, {}) || {};
  delete done[key];
  store.set(DONE_KEY, done);
  renderPracticals();
  machine.reset();
}

async function report() {
  if (machine?.state !== "on") { toast("The machine is not running yet."); return; }
  try {
    const r = await machine.run("/usr/sbin/foct-report", 60000);
    downloadBlob("linux-lab-report.txt", new Blob([r.out], { type: "text/plain" }));
  } catch (e) { toast("No report: " + e.message, "bad"); }
}

// ---------------------------------------------------------------- notes, and an exam's work
function examWork() {
  const s = examState();
  if (!s) return null;
  let w = store.get(TABS_KEY);
  const restored = w && !w.exam && w.at >= (s.since || 0) * 1000 - 120e3;   // put back by exam.js after signing in again
  if (!w || !Array.isArray(w.tabs) || (w.exam !== s.id && !restored)) {
    w = { exam: s.id, tabs: [{ name: "answers.txt", text: "", saved: "" }], active: "answers.txt", at: Date.now() };
  }
  w.exam = s.id;
  return w;
}
function putFile(name, text) {
  const w = examWork();
  if (!w) return;
  const t = w.tabs.find((x) => x.name === name);
  if (t && t.text === text) return;
  if (t) t.text = t.saved = text; else w.tabs.push({ name, text, saved: text });
  w.at = Date.now();
  if (!store.set(TABS_KEY, w)) console.warn("Linux Lab: the browser's storage is full");
}
function examFile(name) { return examWork()?.tabs.find((x) => x.name === name)?.text || ""; }

function loadNotes() {
  const exam = inExam();
  $("notesText").value = exam ? examFile("answers.txt") : String(store.get(NOTES_KEY, "") || "");
  $("notesIntro").textContent = exam
    ? "Your answers for the exam: they go to your teacher, with a report of the machine and the text of the terminals."
    : "Your notes and answers (an explanation a practical asks for, say). They are kept in this browser.";
  earlier = exam ? PORTS.map((p) => examFile(p.file)) : ["", "", ""];
}
let notesTimer = 0;
$("notesText").addEventListener("input", () => {
  clearTimeout(notesTimer);
  notesTimer = setTimeout(saveNotes, 400);
});
function saveNotes() {
  clearTimeout(notesTimer);
  const text = $("notesText").value;
  if (inExam()) putFile("answers.txt", text); else store.set(NOTES_KEY, text);
}
window.addEventListener("pagehide", () => { saveNotes(); if (inExam()) keepTranscripts(); });

let earlier = ["", "", ""];               // an exam's terminal text from before the page was opened, or before a restart
function keepTranscripts(restarting = false) {
  PORTS.forEach((p, i) => {
    const now = screenText(i).trim() ? screenText(i) : "";
    if (restarting && !now) return;
    let text = earlier[i] && now ? earlier[i].replace(/\n*$/, "\n") + "\n----- the machine restarted, or the page was opened again -----\n" + now : earlier[i] || now;
    if (text.length > TRANSCRIPT_MAX) text = text.slice(-TRANSCRIPT_MAX);
    putFile(p.file, text);
    if (restarting) earlier[i] = text;
  });
}
let reporting = false;
async function examReport() {             // (it takes the machine about 10 s: one at a time)
  if (!inExam() || machine?.state !== "on" || reporting) return;
  reporting = true;
  try { putFile("machine-report.txt", (await machine.run("/usr/sbin/foct-report", 60000)).out); } catch { /* next time */ }
  reporting = false;
}
setInterval(() => { if (inExam()) keepTranscripts(); }, 20000);
setInterval(examReport, 60000);

// ---------------------------------------------------------------- practicals and their checks
async function loadChecks() {
  try {
    const r = await fetch("checks.txt", { cache: "no-cache" });
    const text = r.ok ? (await r.text()).replace(/\r\n?/g, "\n") : "";      // (Git on Windows writes it with \r\n)
    const parts = {};
    for (const m of text.matchAll(/^### (\S+)\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)) parts[m[1]] = m[2];
    const lib = parts.lib || "";
    delete parts.lib;
    checks = { lib, parts: {}, hints: {} };
    for (const [id, body] of Object.entries(parts)) {
      const lines = body.split("\n");
      checks.hints[id] = lines.filter((l) => l.startsWith("#> ")).map((l) => l.slice(3)).join("\n");
      checks.parts[id] = lines.filter((l) => !l.startsWith("#> ")).join("\n");
    }
  } catch { checks = { lib: "", parts: {}, hints: {} }; }
}

const exampleId = (title) => (/^Practicals? (\d+)/.exec(title) || [])[1];
const solutionOf = (p) => EXAMPLES.find((e) => exampleId(e.title) === p.id);
const doneHere = () => (store.get(DONE_KEY, {}) || {})[key] || {};

function renderPracticals() {
  const box = $("practicals"), done = doneHere();
  if (!current) {
    box.innerHTML = `<p class="intro">The practicals of the Linux Administration course. Open one, do it in the terminals on the
      right${inExam() ? "" : ", then let <b>Check my work</b> look at the machine"}. The machine is laid out like Red Hat
      Enterprise Linux 5/6; a second machine, client.example.com, is on the same network for trying things from another
      computer, and <code>/dev/sdb</code> is a blank disk for RAID, LVM and quotas.</p>
      <ul class="plist">${PRACTICALS.map((p) => `<li><button data-open="${p.id}"><span class="num">${p.label}</span>
      <span>${escapeHtml(p.title)}</span>${done[p.id] && !inExam() ? '<span class="tick" title="Checked: done">&#10003;</span>' : ""}</button></li>`).join("")}</ul>`;
    return;
  }
  const i = PRACTICALS.indexOf(current), p = current, sol = solutionOf(p);
  const canCheck = !inExam() && checks.parts[p.id], hint = !inExam() && checks.hints[p.id];
  const showSol = sol && !inExam() && !examplesHidden(LAB, sol.title);
  box.innerHTML = `<div class="ptop"><button class="btn btn-sm btn-ghost" data-act="list">&larr; All practicals</button>
      <span class="spacer"></span>
      <button class="btn btn-sm btn-ghost" data-act="prev" ${i ? "" : "disabled"}>&lsaquo; Previous</button>
      <button class="btn btn-sm btn-ghost" data-act="next" ${i < PRACTICALS.length - 1 ? "" : "disabled"}>Next &rsaquo;</button></div>
    <h2 class="ptitle"><small>Practical ${p.label}</small>${escapeHtml(p.title)}${done[p.id] && !inExam() ? ' <span class="tick" style="color:var(--ok)">&#10003;</span>' : ""}</h2>
    <div class="task">${p.task}</div>
    <div class="pbtns">${canCheck ? '<button class="btn btn-run" data-act="check">Check my work</button>' : ""}
      ${hint ? '<button class="btn" data-act="hint">Hint</button>' : ""}
      ${showSol ? `<button class="btn" data-act="solution" data-foct-examples>Solution</button>` : ""}</div>
    ${hint ? `<div class="hint" id="hintBox" hidden>${hint}</div>` : ""}
    <div id="resultBox"></div>`;
  const solBtn = box.querySelector('[data-act="solution"]');
  if (solBtn) exampleKey(solBtn, sol.title);
}

$("practicals").addEventListener("click", (e) => {
  const open = e.target.closest("[data-open]");
  if (open) { current = PRACTICALS.find((p) => p.id === open.dataset.open); renderPracticals(); $("practicals").scrollTop = 0; return; }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  const i = PRACTICALS.indexOf(current);
  if (act === "list") current = null;
  else if (act === "prev") current = PRACTICALS[Math.max(0, i - 1)];
  else if (act === "next") current = PRACTICALS[Math.min(PRACTICALS.length - 1, i + 1)];
  else if (act === "hint") { const h = $("hintBox"); if (h) h.hidden = !h.hidden; return; }
  else if (act === "solution") { const s = solutionOf(current); if (s) openExample(s); return; }
  else if (act === "check") { check(current); return; }
  renderPracticals();
  $("practicals").scrollTop = 0;
});

async function check(p) {
  const box = $("resultBox"), btn = $("practicals").querySelector('[data-act="check"]');
  if (machine?.state !== "on") { toast("The machine is still starting: try again in a moment."); return; }
  btn.disabled = true;
  box.innerHTML = '<p class="intro">Looking at the machine&hellip;</p>';
  let results;
  try {
    results = await runCheck(p.id);
  } catch (e) {
    box.innerHTML = `<p class="intro">The check did not finish: ${escapeHtml(e.message)}</p>`;
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if (current !== p) return;
  const marks = { ok: "&#10003;", no: "&#10007;", note: "i" };
  const goals = results.filter((r) => r.kind !== "note"), good = goals.filter((r) => r.kind === "ok").length;
  const all = goals.length > 0 && good === goals.length;
  box.innerHTML = `<ul class="results">${results.map((r) => `<li class="${r.kind}"><span class="mark">${marks[r.kind]}</span><span>${escapeHtml(r.text)}</span></li>`).join("")}</ul>
    <p class="verdict ${all ? "ok" : ""}">${all ? `Done: practical ${p.label} is complete.` : `${good} of ${goals.length} done.`}</p>`;
  const done = store.get(DONE_KEY, {}) || {};
  done[key] = done[key] || {};
  if (all) done[key][p.id] = Date.now(); else delete done[key][p.id];
  store.set(DONE_KEY, done);
  if (all) renderTick(p);
}
function renderTick(p) {                  // the tick in the title, without losing the results
  const h = $("practicals").querySelector(".ptitle");
  if (h && !h.querySelector(".tick")) h.insertAdjacentHTML("beforeend", ' <span class="tick" style="color:var(--ok)">&#10003;</span>');
  if (current !== p) renderPracticals();
}

async function runCheck(id) {
  const script = `FOCT_NOW=${Math.floor(Date.now() / 1000)}\n${checks.lib}\n${checks.parts[id]}\ntrue\n`;
  const r = await machine.run(script, 110000);
  return r.out.split("\n").map((l) => /^(ok|no|note)\t(.*)$/.exec(l)).filter(Boolean).map((m) => ({ kind: m[1], text: m[2] }));
}

// ---------------------------------------------------------------- examples
/** An example's text as steps: what to say, which machine, and the commands (a heredoc is one command). */
export function steps(text) {
  const out = [], lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  let port = 0, say = [];
  const said = () => { if (say.length) out.push({ kind: "say", text: say.join("\n") }); say = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], s = line.trim();
    if (!s) { said(); continue; }
    const m = /^#@\s*(\S+)/.exec(s);
    if (m) {
      said();
      port = /^client/i.test(m[1]) ? 2 : /^login/i.test(m[1]) ? 1 : 0;
      out.push({ kind: "where", port });
      continue;
    }
    if (s.startsWith("#")) { say.push(s.replace(/^#\s?/, "")); continue; }
    said();
    const block = [line], h = /<<-?\s*['"]?(\w+)['"]?/.exec(line);
    if (h) {
      while (i + 1 < lines.length) { block.push(lines[++i]); if (lines[i].trim() === h[1]) break; }
    } else {
      while (block[block.length - 1].endsWith("\\") && i + 1 < lines.length) block.push(lines[++i]);
    }
    out.push({ kind: "cmd", text: block.join("\n"), port });
  }
  said();
  return out;
}

function openExample(ex) {
  if (inExam()) return;
  const box = $("example");
  const parts = [`<h2>${escapeHtml(ex.title)}</h2>`, ex.about ? `<p class="about">${escapeHtml(ex.about)}</p>` : "",
    '<p class="intro">Click a command (or &#9654;) to type it into the terminal. Read what it does first.</p>'];
  let n = 0;
  const cmds = [];
  for (const st of steps(ex.text)) {
    if (st.kind === "say") parts.push(`<p class="say">${escapeHtml(st.text)}</p>`);
    else if (st.kind === "where") parts.push(`<p class="where">On ${escapeHtml(st.port === 2 ? "client.example.com" : st.port === 1 ? "station1 (log in)" : "station1")}</p>`);
    else {
      cmds.push(st);
      parts.push(`<div class="cmd" data-cmd="${n++}"><pre>${escapeHtml(st.text)}</pre><button class="btn btn-sm" title="Type it into the terminal of ${escapeHtml(PORTS[st.port].name)}">&#9654;</button></div>`);
    }
  }
  box.innerHTML = parts.join("");
  box.onclick = (e) => {
    const el = e.target.closest("[data-cmd]");
    if (!el || (e.target.tagName === "PRE" && window.getSelection()?.toString())) return;   // (selecting text is not a click)
    const st = cmds[Number(el.dataset.cmd)];
    if (typeCommand(st.port, st.text)) el.classList.add("sent");
  };
  $("tabExample").hidden = false;
  showPane("example");
  box.scrollTop = 0;
}

function typeCommand(port, text) {
  if (machine?.state !== "on") { toast("The machine is still starting: try again in a moment."); return false; }
  showTerm(port, false);
  machine.input(port, text.replace(/\n/g, "\r") + "\r");
  terms[port].t.focus();
  return true;
}

function showPane(name) {
  document.querySelectorAll(".side .tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.pane === name));
  for (const p of ["practicals", "notes", "example"]) $(p).hidden = p !== name;
}
document.querySelector(".side .tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pane]");
  if (b) showPane(b.dataset.pane);
});

// ---------------------------------------------------------------- menus, help, layout
function help() {
  modal({
    title: "Linux Lab help",
    html: `<ul style="padding-left:18px;line-height:1.7;margin:0">
      <li>Your own Linux server, <b>station1.example.com</b> (192.168.0.1), runs inside this browser tab, laid out like Red Hat
        Enterprise Linux 5/6: <code>service</code>, <code>chkconfig</code>, <code>/etc/sysconfig</code>, runlevels,
        <code>rpm</code> (packages to install are on the CD, <code>/media/cdrom/Server</code>). A second machine,
        <b>client.example.com</b> (192.168.0.100), is on the same network, for trying services from another computer.</li>
      <li>The terminals: station1 as root, station1's login prompt (log in as root, password <code>foct123</code>, or as a user
        you made) and the client as root. <code>/dev/sdb</code> is a blank 1 GB disk for partitions, RAID, LVM and quotas.</li>
      <li><b>Practicals</b>: open one, do it, then <b>Check my work</b> looks at the machine and says what is done. <b>Hint</b>
        and <b>Solution</b> help when you are stuck. <b>Notes</b> is for your own notes and written answers.</li>
      <li>The machine is kept in this browser: users, files, disks and services are as you left them when you come back.
        <code>reboot</code> and <code>poweroff</code> work as on a real server. <i>Reset the machine</i> gives you a new one.
        On another PC, or in another browser, you have another machine.</li>
      <li>Not in this machine: a graphical desktop (X), and SELinux itself (<code>getenforce</code>, <code>setenforce</code> and
        <code>/etc/selinux/config</code> work, but the kernel does not enforce it). Everything else of the course works for
        real: users, ACLs, rpm, cron, the firewall, FTP, NFS, autofs, DHCP, DNS, Apache, Samba, mail, RAID, LVM and quotas.</li>
      <li>Copy in a terminal: select the text, then <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd>. <kbd>Ctrl</kbd>+<kbd>C</kbd>
        stops the program running in it.</li>
    </ul>`,
  });
}

function initMenu() {
  const menu = $("menu"), btn = $("btnMenu");
  const item = (ex) => {
    const b = document.createElement("button");
    b.textContent = ex.title;
    if (ex.about) b.title = ex.about;
    b.onclick = () => { menu.hidden = true; openExample(ex); };
    return b;
  };
  for (const ex of EXAMPLES) $("examples").appendChild(exampleKey(item(ex), ex.title));
  watchTeacherExamples(LAB, (list) => teacherMenu($("examples"), list.filter((x) => typeof x.text === "string"), item));
  btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.hidden = true; });
  menu.addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (!cmd) return;
    menu.hidden = true;
    ({ restart, reset, report, help, theme: toggleTheme })[cmd]?.();
  });
}

function initSplit() {
  const sp = $("vsplit"), side = document.querySelector(".side"), lab = document.querySelector(".lab");
  let drag = false;
  sp.addEventListener("pointerdown", (e) => { drag = true; sp.classList.add("drag"); sp.setPointerCapture(e.pointerId); });
  sp.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = lab.getBoundingClientRect(), vertical = matchMedia("(max-width: 860px)").matches;
    const pct = vertical ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
    side.style.flex = `0 0 ${Math.min(75, Math.max(18, pct))}%`;
  });
  sp.addEventListener("pointerup", () => { drag = false; sp.classList.remove("drag"); });
}

// For trying things from the browser console (and the lab's tests)
window.linuxlab = {
  machine: null, steps, screen: screenText, check: runCheck,
  type: (port, text) => machine?.input(port, text),
  open: (id) => { current = PRACTICALS.find((p) => p.id === String(id)) || null; renderPracticals(); showPane("practicals"); },
  example: (title) => { const ex = EXAMPLES.find((e) => e.title.startsWith(title)); if (ex) openExample(ex); return !!ex; },
  get key() { return key; },
};

async function boot() {
  initMenu();
  initSplit();
  await loadChecks();
  // exam.js answers within a second or two: wait for it, so an exam starts on its own machine and not on this PC's one
  while (window.__foctExamLoaded && Date.now() - LOADED < 2500 && !((window.__foctExam?.at || 0) >= LOADED - 100)) await sleep(100);
  const s = examState();
  await useMachine(s ? `exam-${s.id}` : "home");
  setInterval(watchExam, 2000);
  window.addEventListener("foct-examples", () => renderPracticals());     // the teacher hid or showed examples
  const tried = tryExample(LAB);          // the teacher trying an example from the server PC's examples page
  if (tried && typeof tried.text === "string") openExample({ title: tried.title || "Example", about: tried.about || "", text: tried.text });
}

boot().catch((e) => { console.error(e); chip("bad", "Could not start"); $("status").textContent = "The Linux Lab could not start: " + (e.message || e); });
