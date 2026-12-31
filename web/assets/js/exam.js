/* FoCT Virtual Labs - exam mode.
   The lab server puts this script at the top of every page it sends, the labs' own pages and
   the third-party ones (Jupyter, Office, draw.io ...). The teacher switches exam mode on the
   server PC (http://localhost:8080/__exam/control). While it is on, each page:
     - blocks copy, cut and paste (keyboard, menus, the async clipboard API) and dropping text or
       files, in the page and in its frames;
     - shows a red frame and a watermark with the exam title, the student, this PC's address and
       the time, and a countdown when the exam has a time limit;
     - hides every lab's examples, its own and the ones the teacher added (the parts of a page marked
       data-foct-examples); the server does not send them to the students' PCs either;
     - with the teacher's options: blocks opening files, the right-click menu, developer-tools and
       view-source keys and printing; notices leaving the exam window, leaving full screen, large
       insertions in an editor and a second screen;
     - checks itself every few seconds: developer tools open, or a protection removed, locks the
       exam on this PC until everything is back to normal (or the teacher lets the student back in);
     - shows "not part of the exam" on labs the teacher did not choose, "time is up" at the end,
       and messages from the teacher;
     - if students sign in: asks for name, enrolment number (and the Exam PIN), then sends their
       work to the server: lab drafts changed during the exam (C, C++, Java, Python, R, Lex & Yacc,
       SQL, MongoDB, SPICE, NetSim, Jupyter, OS Lab, Linux Lab, System Software), every file saved or downloaded from a lab, and files
       handed in with Submit files.
   The server enforces its part itself (which labs are served, and only to signed-in PCs that keep
   checking in and are not locked). What runs here stops casual cheating; someone who rewrites
   this script with developer tools could still get around it, so strict exams should also turn
   developer tools off with the browser policy DeveloperToolsAvailability = 2. */
(() => {
  "use strict";
  if (window.__foctExamLoaded) return;
  window.__foctExamLoaded = true;

  const POLL_MS = 8000;
  const SYNC_MS = 60000;
  const CHECK_MS = 3000;
  const KEY = "foct.exam";
  let isTop = false, canReadTop = false;
  try { isTop = window.top === window; void window.top.location.href; canReadTop = true; } catch { /* other origin */ }

  const store = (s) => ({
    get(k, d = null) { try { const v = s.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { s.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
    del(k) { try { s.removeItem(k); } catch { /* storage blocked */ } },
  });
  let ls, ss;
  try { ls = store(localStorage); ss = store(sessionStorage); } catch { ls = ss = store({ getItem: () => null, setItem() {}, removeItem() {} }); }

  // ------------------------------------------------------------ state
  // The top page asks the server; frames use the top page's answer (read at the moment it matters).
  let state = { on: false };
  const saved = ls.get(KEY);
  if (saved && Date.now() - saved.at < 12 * 3600e3) state = saved;          // until the first answer
  let skew = 0;                                                             // server clock - this PC's clock (ms)
  let me = null;                                                            // { token, name, enrolment, folder }
  let serverLock = null, localLock = null;
  let openedRefused = null;                                                 // see renderCurtain()
  const meKey = () => `foct.exam.me.${state.id}`;
  const loadMe = () => { me = state.id ? ls.get(meKey()) : null; };
  loadMe();
  const topState = () => { try { return window.top.__foctExam; } catch { return undefined; } };
  const S = () => (isTop || !canReadTop ? state : (topState() || state));
  const active = () => !!S().on;
  const opts = () => S().opts || {};
  if (isTop) window.__foctExam = state;
  const topApi = () => { try { return isTop ? null : window.top.__foctExamApi || null; } catch { return null; } };
  const collecting = () => {
    if (isTop || !canReadTop) return !!(state.on && state.register && me);
    const api = topApi();
    return !!(api && api.collecting());
  };
  const currentLock = () => serverLock || localLock;
  const serverNow = () => Date.now() + skew;
  // Several lab servers (cluster.js): it notices when this page's server stops answering, and moves the page
  const C = window.__foctCluster || null;
  const api = (path, opts) => (C ? C.api(path, opts) : fetch(path, opts));

  const UA = navigator.userAgent || "";
  const IS_FIREFOX = /Firefox\//.test(UA);
  const IS_CHROMIUM = /(Chrome|Chromium|Edg)\//.test(UA) && !IS_FIREFOX;     // Edge, Chrome (and other Chromium browsers)
  const browserOk = () => !(S().opts && S().opts.chromium_only) || IS_CHROMIUM;
  const CODE_LABS = ["c", "cpp", "java", "python", "r", "lex", "octave", "prolog", "verilog"];
  function labOf(pathname, search) {
    if (pathname.startsWith("/apps/code/")) {
      const l = new URLSearchParams(search || "").get("lang");
      return CODE_LABS.includes(l) ? l : "c";
    }
    const m = /^\/apps\/(notebook|sql|mongo|cdtools|spice|circuit|netsim|packets|oslab|linux|syssoft|i8086|iot|drawio|office|web|git|asm|chain|quantum)\//.exec(pathname);
    return m ? (m[1] === "notebook" ? "jupyter" : m[1]) : null;
  }
  const PAGE_LAB = labOf(location.pathname, location.search);
  const labAllowed = (lab) => !lab || !S().labs || S().labs.includes(lab);

  // The exam helper (exam-helper.vbs) opens the exam in its own full-screen Edge with ?foctk=<key>;
  // the key shows the server that this is the helper's browser (needed to sign in).
  const KKEY = "foct.exam.kiosk";
  if (isTop) {
    try {
      const u = new URL(location.href);
      const k = u.searchParams.get("foctk");
      if (k) { ls.set(KKEY, k); u.searchParams.delete("foctk"); history.replaceState(history.state, "", u); }
    } catch { /* old browser */ }
  }
  const kioskKey = () => ls.get(KKEY) || "";
  let agent = { ok: true, ready: true, kiosk: true, problem: "" };
  const helperOk = () => !(state.opts && state.opts.helper) || (agent.ok && agent.ready && agent.kiosk);

  async function poll() {
    const token = me ? me.token : null;
    const headers = { "X-FoCT-Kiosk": kioskKey() };
    if (token) headers["X-FoCT-Token"] = token;
    try {
      const r = await api("/__exam", { cache: "no-store", headers });
      if (r.ok) apply(await r.json(), token);
    } catch { /* server not reachable: keep the last state (cluster.js carries on with another server) */ }
  }

  let known = null, knownDeclined = false;
  function apply(s, token) {
    const wasOn = !!state.on, wasId = state.id, wasUp = !!state.timeup;
    skew = s.now * 1000 - Date.now();
    state = { on: !!s.on, title: String(s.title || ""), since: s.since || null, id: s.id || null,
              register: !!s.register, collect: s.collect || 0, client: String(s.client || ""),
              labs: Array.isArray(s.labs) ? s.labs : null, code: !!s.code, ends_at: s.ends_at || null,
              timeup: !!s.timeup, opts: s.opts || {}, message: s.message || null, at: Date.now(),
              examples: s.examples || null, skew };
    if (isTop) window.__foctExam = state;
    ls.set(KEY, state);
    if (state.id !== wasId || !me) loadMe();
    if (me && token === me.token && state.on && state.register && !s.you) {
      if (me.sig) resume();                               // a lab server this page moved to, that has not heard of us yet
      else { ls.del(meKey()); me = null; }                // the server no longer knows us
    }
    if (me && s.you) { me.saved = s.you.saved; serverLock = s.you.locked || null; }
    if (!state.on) { serverLock = localLock = null; }
    agent = s.agent || { ok: true, ready: true, kiosk: true, problem: "" };
    known = s.known || null;
    if (openedRefused === null) { const c = curtainFor(); openedRefused = c ? c.kind !== "fullscreen" : !!(s.you && s.you.refused); }
    if (C && isTop) C.update(s.cluster || null);          // the lab's other servers, should this one stop
    render();
    if (isTop && wasOn !== state.on) {
      toast(state.on ? "Exam mode is on: copy and paste are turned off." : "Exam mode has ended.");
    }
    if (!isTop) return;
    if (state.on && state.timeup && !wasUp) toast("Time is up.");
    if (state.on && state.register && !me && !state.timeup && labAllowed(PAGE_LAB) && helperOk() && browserOk()) {
      if (known && !knownDeclined) continueAs(known); else signIn();
    } else closeSignIn();
    if (collecting()) {
      const k = `foct.exam.collected.${state.id}`;
      if (state.collect > (ls.get(k) || 0)) {          // the teacher is collecting: send everything now
        ls.set(k, state.collect);
        syncWork(state.collect);
      }
    }
    showMessage();
  }

  // ------------------------------------------------------------ reporting incidents
  const blockedCounts = {};
  function countBlocked(what) {
    if (!isTop) { const api = topApi(); if (api) api.count(what); return; }
    blockedCounts[what] = (blockedCounts[what] || 0) + 1;
  }
  async function report(kind, detail = "", extra = {}) {   // -> the lock the server now has for us
    if (!isTop) { const api = topApi(); return api ? api.report(kind, detail, extra) : null; }
    if (!me || !state.on) return null;
    try {
      const r = await api("/__exam/event", {
        method: "POST", headers: { "Content-Type": "application/json", "X-FoCT-Token": me.token },
        body: JSON.stringify({ kind, detail, ...extra }),
      });
      if (r.ok) { serverLock = (await r.json()).locked || null; render(); }
    } catch { /* reported again next time */ }
    return serverLock;
  }
  function flushBlocked() {
    for (const [what, count] of Object.entries(blockedCounts)) {
      delete blockedCounts[what];
      if (me) report("blocked", what, { count });
    }
  }

  // ------------------------------------------------------------ clipboard, dropping, dragging
  const hasSelection = (e) => {
    const t = e.target;
    if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) {
      try { return t.selectionEnd > t.selectionStart; } catch { return false; }
    }
    const sel = document.getSelection();
    return !!(sel && String(sel).length);
  };
  function block(e, say, what) {
    if (!active()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.__foctCanary) return;                        // our own self-test
    if (what) countBlocked(what);
    if (say) toast(say === true ? "Copy and paste are turned off during the exam." : say);
  }
  // Capture listeners on window run before any editor (Monaco, CodeMirror, ONLYOFFICE) sees the event.
  window.addEventListener("copy", (e) => { const s = hasSelection(e); block(e, s, s && "copy"); }, true);
  window.addEventListener("cut", (e) => { const s = hasSelection(e); block(e, s, s && "copy"); }, true);
  window.addEventListener("paste", (e) => block(e, true, "paste"), true);
  window.addEventListener("beforeinput", (e) => {
    if (/^insertFrom(Paste|Drop|YankPaste)/.test(e.inputType || "")) block(e, true, "paste");
  }, true);
  window.addEventListener("drop", (e) => block(e, true, "drop"), true);
  window.addEventListener("dragover", (e) => {
    if (active()) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "none"; }
  }, true);
  window.addEventListener("dragstart", (e) => {
    const types = Array.from((e.dataTransfer && e.dataTransfer.types) || []);
    if (types.includes("text/plain") || types.includes("text/html")) block(e, false);
  }, true);
  // The async Clipboard API (secure pages only) does not fire events, so wrap it.
  const cbWrapped = {};
  const cb = navigator.clipboard;
  if (cb) {
    for (const m of ["read", "readText", "write", "writeText"]) {
      if (typeof cb[m] !== "function") continue;
      const original = cb[m].bind(cb);
      try {
        cb[m] = cbWrapped[m] = (...args) => (active()
          ? Promise.reject(new DOMException("The clipboard is turned off during the exam.", "NotAllowedError"))
          : original(...args));
      } catch { /* read-only in this browser */ }
    }
  }

  // ------------------------------------------------------------ opening files, examples, keys, printing
  const OPEN_MSG = "Opening files is turned off during the exam. Use Submit files to hand in a file.";
  const blockOpen = () => active() && opts().block_open;
  const blockKeys = () => active() && opts().block_keys;
  // Firefox has more developer-tools keys: Ctrl+Shift+K (console), +E (network), +M (responsive view),
  // +Z (debugger), Shift+F5/F7/F9. Inside an editor the Ctrl+Shift ones belong to the editor (Monaco
  // deletes a line with Ctrl+Shift+K; editors redo with Ctrl+Shift+Z), so they are left to it there;
  // if the developer tools open anyway, the self-check below still catches them.
  const editable = (t) => !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || "")
    || (t.closest && t.closest(".monaco-editor, .cm-editor, .CodeMirror, #area_id, .xterm"))));
  function firefoxTools(e, k, ctrl) {
    if (ctrl && e.shiftKey && ["k", "e", "m", "z"].includes(k)) return !editable(e.target);
    return e.shiftKey && !ctrl && !e.altKey && ["F5", "F7", "F9"].includes(e.key);
  }
  const inputClick = HTMLInputElement.prototype.click;
  function ourInputClick(...args) {
    if (this.type === "file" && !this.__foctSubmit && blockOpen()) { countBlocked("open"); toast(OPEN_MSG); return undefined; }
    return inputClick.apply(this, args);
  }
  HTMLInputElement.prototype.click = ourInputClick;
  for (const fn of ["showOpenFilePicker", "showDirectoryPicker"]) {
    if (typeof window[fn] !== "function") continue;
    const original = window[fn].bind(window);
    window[fn] = (...args) => {
      if (!blockOpen()) return original(...args);
      countBlocked("open");
      toast(OPEN_MSG);
      return Promise.reject(new DOMException("Opening files is turned off during the exam.", "AbortError"));
    };
  }
  // Examples are never available during an exam, whatever the options: the parts of a page marked data-foct-examples
  // are hidden (the style below) and do nothing when clicked; the server sends the labs' example files empty.
  // Outside exams the teacher decides on the examples page (server/examples.py), and every page gets those choices
  // with exam mode's state: all examples hidden, this lab's hidden, or single ones (marked data-foct-ex="b:<title>"
  // for a lab's own, "t:<id>" for the teacher's). They disappear at once, also in pages that are already open.
  const exStyle = document.createElement("style");
  exStyle.textContent = "html.foct-exam [data-foct-examples],html.foct-noex [data-foct-examples],[data-foct-ex-hidden]{display:none!important}";
  (document.head || document.documentElement).appendChild(exStyle);
  let exHidden = new Set(), lastExV = null;
  const examplesOff = () => active() || document.documentElement.classList.contains("foct-noex");
  function markEx(el) {
    const h = exHidden.has(el.getAttribute("data-foct-ex"));
    if (h !== el.hasAttribute("data-foct-ex-hidden")) el.toggleAttribute("data-foct-ex-hidden", h);
    if (el.tagName === "OPTION" && el.disabled !== h) el.disabled = h;
  }
  function applyExamples() {
    const ex = S().examples || {};
    document.documentElement.classList.toggle("foct-noex", !!ex.off || !!(PAGE_LAB && (ex.labs_off || []).includes(PAGE_LAB)));
    exHidden = new Set(((ex.hidden || {})[PAGE_LAB]) || []);
    document.querySelectorAll("[data-foct-ex]").forEach(markEx);
    if (isTop && ex.v != null) {
      if (lastExV != null && ex.v !== lastExV) {             // the teacher changed something: labs re-read their lists
        try { window.dispatchEvent(new CustomEvent("foct-examples", { detail: ex })); } catch { /* old browser */ }
      }
      lastExV = ex.v;
    }
  }
  new MutationObserver((muts) => {                           // menus built or refilled after the last check
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.hasAttribute("data-foct-ex")) markEx(n);
        if (n.firstElementChild) n.querySelectorAll("[data-foct-ex]").forEach(markEx);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    if ((examplesOff() && t.closest("[data-foct-examples]")) || t.closest("[data-foct-ex-hidden]")) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (active()) countBlocked("example");
      toast(active() ? "Examples are not available during the exam." : "Your teacher has hidden this example.");
      return;
    }
    if (!active() || !blockOpen()) return;
    if (t.tagName === "INPUT" && t.type === "file" && !t.__foctSubmit) {
      e.preventDefault(); e.stopImmediatePropagation(); countBlocked("open"); toast(OPEN_MSG);
    }
  }, true);
  window.addEventListener("keydown", (e) => {
    const cover = coverEl();
    if (cover && !cover.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!blockKeys()) return;
    const k = (e.key || "").toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    const devtools = e.key === "F12" || (ctrl && e.shiftKey && ["i", "j", "c"].includes(k))
      || (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k)) || (e.ctrlKey && !e.shiftKey && !e.altKey && k === "u")
      || (IS_FIREFOX && firefoxTools(e, k, ctrl));
    const print = ctrl && !e.shiftKey && k === "p";
    if (!devtools && !print) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    countBlocked(print ? "print" : "devtoolskey");
    toast(print ? "Printing is turned off during the exam." : "Developer tools are turned off during the exam.");
  }, true);
  window.addEventListener("contextmenu", (e) => {        // the browser's menu (with Inspect) goes; the labs' own menus stay
    if (blockKeys()) { e.preventDefault(); countBlocked("rightclick"); }
  }, true);
  const origPrint = window.print;
  window.print = function () {
    if (blockKeys()) { countBlocked("print"); toast("Printing is turned off during the exam."); return undefined; }
    return origPrint.call(window);
  };

  // ------------------------------------------------------------ sending work to the teacher
  // cyrb53: a quick hash, to send only what changed.
  const hash = (str) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };

  // Drafts the labs keep in this browser (all labs share this site's storage).
  const CODE = { c: "C", cpp: "C++", java: "Java", python: "Python", r: "R", lex: "Lex & Yacc", octave: "Octave", prolog: "Prolog", verilog: "Verilog" };
  // The SQL, MongoDB, SPICE and OS labs keep their files in tabs as well (assets/js/tabs.js): one file per tab. The
  // Linux Lab keeps an exam's work the same way: the answers, a report of the machine and the terminals' text.
  const TABBED = { "foct.sql.tabs": "SQL", "foct.mongo.tabs": "MongoDB", "foct.spice.tabs": "SPICE", "foct.oslab.tabs": "OS Lab",
                   "foct.linux.tabs": "Linux Lab", "foct.syssoft.tabs": "System Software",
                   "foct.i8086.tabs": "8086 Lab", "foct.iot.tabs": "IoT Lab", "foct.web.tabs": "Web", "foct.asm.tabs": "Assembly",
                   "foct.chain.tabs": "Blockchain", "foct.quantum.tabs": "Quantum" };
  // The Git Lab keeps its whole little computer, and writes a report for the teacher during an exam (history, files, what
  // was typed); the Blockchain Lab a list of the transactions.
  const GIT = "foct.git.state", GIT_FILE = "computer.json", CHAIN_LIST = "transactions.txt";
  // The IoT Lab keeps the circuit of each program apart from its tab ({ fileName: { board, parts } }): the circuits of
  // the exam's files go with them, as "IoT Lab/circuits.json".
  const IOT_CIRCUITS = "foct.iot.circuits", IOT_CIRCUITS_FILE = "circuits.json";
  // Their single script from before they had tabs, until the lab is opened again and moves it into a tab.
  const TEXT = { "foct.sql.draft": ["SQL", "query.sql"], "foct.mongo.draft": ["MongoDB", "script.js"],
                 "foct.spice.draft": ["SPICE", "circuit.cir"] };
  function readDrafts() {        // -> { storageKey: [{ path, data }] }
    const out = {};
    const raw = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const tabFiles = (key, dir) => {
      const d = ls.get(key);
      if (d && Array.isArray(d.tabs)) {
        out[key] = d.tabs.filter((t) => t && t.name).map((t) => ({ path: `${dir}/${t.name}`, data: String(t.text ?? "") }));
      }
    };
    for (const [id, dir] of Object.entries(CODE)) tabFiles(`foct.code.${id}`, dir);
    for (const [key, dir] of Object.entries(TABBED)) tabFiles(key, dir);
    if (out["foct.iot.tabs"]) {
      const all = ls.get(IOT_CIRCUITS) || {}, mine = {};
      for (const f of out["foct.iot.tabs"]) {
        const name = f.path.slice(f.path.indexOf("/") + 1);
        if (all[name] && name !== IOT_CIRCUITS_FILE) mine[name] = all[name];
      }
      if (Object.keys(mine).length) {
        out["foct.iot.tabs"] = out["foct.iot.tabs"].filter((f) => f.path !== `IoT Lab/${IOT_CIRCUITS_FILE}`);
        out["foct.iot.tabs"].push({ path: `IoT Lab/${IOT_CIRCUITS_FILE}`, data: JSON.stringify(mine, null, 1) });
      }
    }
    if ((ls.get(GIT)?.log || []).length) out[GIT] = [...(raw("foct.git.report") ? [{ path: "Git/report.txt", data: raw("foct.git.report") }] : []), { path: `Git/${GIT_FILE}`, data: raw(GIT) }];
    if (out["foct.chain.tabs"] && raw("foct.chain.report")) {
      out["foct.chain.tabs"] = out["foct.chain.tabs"].filter((f) => f.path !== `Blockchain/${CHAIN_LIST}`);
      out["foct.chain.tabs"].push({ path: `Blockchain/${CHAIN_LIST}`, data: raw("foct.chain.report") });
    }
    for (const [k, [dir, name]] of Object.entries(TEXT)) {
      const v = raw(k);
      if (v != null) out[k] = [{ path: `${dir}/${name}`, data: v }];
    }
    const net = ls.get("foct.netsim.draft");
    if (net && net.net) out["foct.netsim.draft"] = [{ path: `Network/${net.name || "network.foctnet"}`, data: JSON.stringify(net.net, null, 1) }];
    return out;
  }
  const draftHash = (files) => hash(files.map((f) => f.path + "\0" + f.data).join("\0\0"));

  // Signing in again on the same PC (after a restart, say): the server sends back the lab work it has,
  // and it goes back into the labs that have nothing in this browser, so newer work here is never
  // replaced. Returns the labs that got their work back.
  function putBack(files) {
    if (!Array.isArray(files)) return [];
    const has = (k) => { try { return localStorage.getItem(k) != null; } catch { return true; } };
    const code = {}, tabbed = {}, back = new Set();
    for (const f of files) {
      if (!f || typeof f.path !== "string" || typeof f.data !== "string") continue;
      const i = f.path.indexOf("/"), dir = f.path.slice(0, i), name = f.path.slice(i + 1);
      const id = Object.keys(CODE).find((k) => CODE[k] === dir);
      const key = Object.keys(TABBED).find((k) => TABBED[k] === dir);
      if (key === "foct.iot.tabs" && name === IOT_CIRCUITS_FILE) {
        if (!has("foct.iot.tabs")) {            // the circuits go back with the files (only into a lab with nothing)
          try { ls.set(IOT_CIRCUITS, { ...(ls.get(IOT_CIRCUITS) || {}), ...JSON.parse(f.data) }); } catch { /* not circuits */ }
        }
      } else if (dir === "Git") {
        if (name === "report.txt" && !has("foct.git.report")) { try { localStorage.setItem("foct.git.report", f.data); } catch { /* full */ } }
        if (name === GIT_FILE && !has(GIT)) { try { ls.set(GIT, JSON.parse(f.data)); back.add("Git"); } catch { /* not the Git Lab's */ } }
      } else if (key === "foct.chain.tabs" && name === CHAIN_LIST) {
        // the chain itself starts anew; its list is for the teacher, until there is a new one
        if (!has("foct.chain.report")) { try { localStorage.setItem("foct.chain.report", f.data); } catch { /* full */ } }
      } else if (id) {
        (code[id] = code[id] || []).push({ name, text: f.data, saved: f.data });
      } else if (key) {
        (tabbed[key] = tabbed[key] || []).push({ name, text: f.data, saved: f.data });
      } else if (dir === "Network" && !has("foct.netsim.draft")) {
        try { ls.set("foct.netsim.draft", { name, net: JSON.parse(f.data) }); back.add("NetSim"); } catch { /* not a network */ }
      }
    }
    for (const [id, tabs] of Object.entries(code)) {
      if (!has(`foct.code.${id}`)) {
        ls.set(`foct.code.${id}`, { tabs, active: tabs[0].name, at: Date.now() });
        back.add(CODE[id]);
      }
    }
    for (const [key, tabs] of Object.entries(tabbed)) {
      const old = Object.keys(TEXT).find((k) => TEXT[k][0] === TABBED[key]);
      if (!has(key) && !has(old)) {             // nothing of that lab in this browser
        ls.set(key, { tabs, active: tabs[0].name, at: Date.now() });
        back.add(TABBED[key]);
      }
    }
    return [...back];
  }

  // The records of a store in one of this browser's databases, or the one with that key. Looking does not make a database.
  const opened = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function stored(name, store, key) {
    try {
      if (!indexedDB.databases || !(await indexedDB.databases()).some((d) => d.name === name)) return [];
      const db = await opened(indexedDB.open(name));
      try {
        return db.objectStoreNames.contains(store) ? await opened(db.transaction(store, "readonly").objectStore(store).getAll(key)) || [] : [];
      } finally {
        db.close();
      }
    } catch {
      return [];
    }
  }
  const examStart = () => (state.since || 0) * 1000 - skew;

  // Jupyter notebooks live in IndexedDB; take the ones changed since the exam started.
  async function readNotebooks() {
    const files = [];
    for (const f of await stored("JupyterLite Storage - /apps/notebook/", "files")) {
      if (!f || f.type === "directory" || !f.path || Date.parse(f.last_modified || 0) < examStart()) continue;
      let data;
      try {
        if (f.type === "notebook") data = JSON.stringify(f.content, null, 1) + "\n";
        else if (f.format === "base64") data = Uint8Array.from(atob(f.content || ""), (c) => c.charCodeAt(0));
        else data = typeof f.content === "string" ? f.content : JSON.stringify(f.content, null, 1);
      } catch { continue; }
      files.push({ path: `Jupyter/${f.path}`, data });
    }
    return files;
  }

  // Files that are open in Office or draw.io and not saved yet: Office's copies (tools/office/copies.js), draw.io's drafts.
  // tag: when each was made. The ones that were sent already are left out.
  async function readCopies(sent) {
    const files = [], names = new Set();
    const path = (folder, name) => {              // two new documents have the same name
      const dot = name.lastIndexOf("."), at = dot > 0 ? dot : name.length;
      let p = `${folder}/${name}`;
      for (let n = 2; names.has(p.toLowerCase()); n++) p = `${folder}/${name.slice(0, at)} (${n})${name.slice(at)}`;
      names.add(p.toLowerCase());
      return p;
    };
    const copies = (await stored("foct-office", "copies")).filter((c) => c.at >= examStart());
    for (const c of copies.sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const p = path("Office", c.name), tag = `${c.id} ${c.at}`;
      if (sent[p] === tag) continue;
      const [f] = await stored("foct-office", "files", c.id);
      if (f) files.push({ path: p, tag, data: f.file });
    }
    const drafts = [];
    for (const d of await stored("database", "objects")) {
      if (!d || !String(d.key).startsWith(".draft_")) continue;
      try { drafts.push({ key: d.key, ...JSON.parse(d.data) }); } catch { /* not a draft */ }
    }
    for (const d of drafts.filter((x) => x.modified >= examStart()).sort((a, b) => a.created - b.created)) {
      const p = path("Diagrams", `${String(d.title || "Untitled Diagram").replace(/(\.(drawio|xml|svg|png|html))+$/i, "")}.drawio`), tag = `${d.key} ${d.modified}`;
      if (sent[p] !== tag) files.push({ path: p, tag, data: String(d.data || "") });
    }
    return files;
  }

  // After signing in again, those files go back to where the two labs keep them, and each offers them when it opens (like the
  // other labs: only where this browser has nothing of its own from this exam).
  async function storeIn(name, version, stores, records) {      // stores: { name: its key }, records: { store: [record] }
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => {
      for (const [s, keyPath] of Object.entries(stores)) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath });
    };
    const db = await opened(r);
    try {
      await new Promise((res, rej) => {
        const t = db.transaction(Object.keys(records), "readwrite");
        for (const [s, list] of Object.entries(records)) for (const x of list) t.objectStore(s).put(x);
        t.oncomplete = () => res();
        t.onabort = () => rej(t.error);
      });
    } finally {
      db.close();
    }
  }
  async function putCopiesBack(files) {
    const back = [], now = Date.now();
    const from = (folder, kind) => (Array.isArray(files) ? files : []).filter((f) => f && typeof f.path === "string" && f.path.startsWith(folder) && typeof f[kind] === "string");
    try {
      const office = from("Office/", "base64");
      if (office.length && !(await stored("foct-office", "copies")).some((c) => c.at >= examStart())) {
        const copies = office.map((f, i) => ({ id: `${now + i}-back`, name: f.path.slice(7), at: now }));
        await storeIn("foct-office", 1, { copies: "id", files: "id" }, { copies,
          files: copies.map((c, i) => ({ id: c.id, at: now, file: Uint8Array.from(atob(office[i].base64), (x) => x.charCodeAt(0)) })) });
        back.push("Office");
      }
      const diagrams = from("Diagrams/", "data");
      if (diagrams.length && !(await stored("database", "objects")).some((d) => String(d.key).startsWith(".draft_") && JSON.parse(d.data).modified >= examStart())) {
        await storeIn("database", 2, { objects: "key", files: "title", filesInfo: "title" }, { objects: diagrams.map((f, i) => ({ key: `.draft_${now + i}-back`,
          data: JSON.stringify({ type: "draft", created: now + i, modified: now, data: f.data, title: f.path.slice(9) }) })) });
        back.push("Diagrams");
      }
    } catch { /* this browser stores nothing */ }
    return back;
  }

  async function send(path, body, again = true) {
    const r = await api("/__exam/upload", {
      method: "POST",
      headers: { "X-FoCT-Token": me.token, "X-FoCT-Path": encodeURIComponent(path), "Content-Type": "application/octet-stream" },
      body, timeout: 180000,
    });
    if (!r.ok) {
      let msg = r.statusText;
      try { msg = (await r.json()).error || msg; } catch { /* not JSON */ }
      if (r.status === 403 && again && me && me.sig && await resume()) return send(path, body, false);
      if (r.status === 403) { ls.del(meKey()); me = null; poll(); }
      throw new Error(msg);
    }
  }

  // ------------------------------------------------------------ carrying on with another lab server (cluster.js)
  // The page moved to another server of the exam (its own stopped answering, or the teacher handed its PCs to the
  // others) and that server has not heard of this student yet: the sign-in's signature, which every server of the
  // lab cluster can check, lets the student carry on there without signing in again.
  let resuming = null;
  function resume() {
    if (!me) return Promise.resolve(false);
    if (resuming) return resuming;
    resuming = (async () => {
      try {
        const r = await api("/__exam/resume", {
          method: "POST", headers: { "Content-Type": "application/json", "X-FoCT-Token": me.token },
          body: JSON.stringify({ exam: state.id, token: me.token, name: me.name, enrolment: me.enrolment, folder: me.folder, sig: me.sig || "" }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (r.status === 409) { ls.del(meKey()); me = null; render(); poll(); }      // that server cannot take us: sign in there
          return false;
        }
        if (j.sig) { me.sig = j.sig; ls.set(meKey(), me); }
        ls.del(`foct.exam.sent.${state.id}`);              // send everything once more, so that it has all of it
        syncWork(0);
        return true;
      } catch { return false; } finally { resuming = null; }
    })();
    return resuming;
  }
  // Before the page moves to another server (cluster.js): send the latest work while this server still answers.
  const beforeMove = () => (collecting() ? Promise.race([syncWork(0), new Promise((r) => setTimeout(r, 4000))]) : null);

  let syncing = null;
  function syncWork(collect) {      // send changed drafts, notebooks and unsaved files; tell the server when a collection is done
    if (!collecting()) return Promise.resolve();
    const run = (syncing || Promise.resolve()).then(async () => {
      if (!collecting()) return;
      const baseKey = `foct.exam.base.${state.id}`, sentKey = `foct.exam.sent.${state.id}`;
      const base = ls.get(baseKey, {}) || {};
      const sent = ls.get(sentKey, {}) || {};
      const files = [];
      for (const [k, list] of Object.entries(readDrafts())) {
        if (draftHash(list) !== base[k]) files.push(...list);           // changed during this exam
      }
      files.push(...await readNotebooks());
      if (window.__foctKeep) await Promise.race([window.__foctKeep(), new Promise((r) => setTimeout(r, 8000))]);   // Office: a new copy
      files.push(...await readCopies(sent));
      let ok = true, count = 0;
      for (const f of files) {
        const h = f.tag || (typeof f.data === "string" ? hash(f.data) : hash(Array.from(f.data.subarray(0, 4096)).join(",") + f.data.length));
        if (sent[f.path] === h) continue;
        try {
          await send(f.path, f.data);
          sent[f.path] = h;
          count++;
        } catch {
          ok = false;
          if (!me) return;
        }
      }
      ls.set(sentKey, sent);
      if (ok && (count || collect)) markSent();
      if (!ok) setStatus("Not sent yet · retrying", true);
      if (collect && me) {
        try {
          await api("/__exam/done", { method: "POST", headers: { "Content-Type": "application/json", "X-FoCT-Token": me.token },
                                        body: JSON.stringify({ collect }) });
        } catch { /* the server will see us next time */ }
      }
    });
    syncing = run.catch(() => {});
    return run;
  }

  // Files saved or downloaded from any lab during the exam also go to the teacher.
  function capture(name, data) {
    if (!collecting() || !name) return;
    if (!isTop && canReadTop) { const api = topApi(); if (api) api.capture(name, data); return; }   // the top page sends it
    const path = `Saved files/${String(name).split(/[\\/]/).pop()}`;
    Promise.resolve(data).then((d) => send(path, d)).then(markSent).catch(() => setStatus("A saved file was not sent", true));
  }
  // Files that a page writes to the disk itself (Edge and Chrome, in secure mode): the labs' own Save, and draw.io's.
  // Not those in the browser's private file system, where some programs keep data of their own.
  const createWritable = window.FileSystemFileHandle && FileSystemFileHandle.prototype.createWritable;
  async function ourCreateWritable(...args) {
    const file = this, stream = await createWritable.apply(file, args), close = stream.close.bind(stream);
    stream.close = async () => {
      await close();
      if (!collecting()) return;
      const own = await navigator.storage.getDirectory().then((root) => root.resolve(file)).catch(() => null);
      if (!own) capture(file.name, file.getFile());
    };
    return stream;
  }
  if (createWritable) FileSystemFileHandle.prototype.createWritable = ourCreateWritable;
  function captureAnchor(a) {
    if (!collecting() || a.__foctTaken) return;
    const href = a.href || "";
    if (!/^(blob:|data:)/.test(href) || !(a.hasAttribute("download") || href.startsWith("blob:"))) return;
    a.__foctTaken = true;
    setTimeout(() => { a.__foctTaken = false; }, 0);
    // Read the file now: pages often revoke the blob URL right after the click.
    capture(a.getAttribute("download") || "download", fetch(href).then((r) => r.blob()));
  }
  // Over plain HTTP, Chrome and Edge hold back every file a page saves ("insecure download") until the student keeps it
  // in the browser's own download list. Said on every page, Jupyter, draw.io and Office included: the first three
  // times on this PC, then once a visit.
  let keepAt = 0;
  function tellKeep(a) {
    if (window.isSecureContext || !IS_CHROMIUM || !/^(blob:|data:)/.test(a.href || "") || !a.hasAttribute("download")) return;
    const n = ls.get("foct.keep", 0);
    if (Date.now() - keepAt < 2000 || (keepAt && n >= 3)) return;       // the same click, or said already
    keepAt = Date.now();
    ls.set("foct.keep", n + 1);
    toast("If the browser holds the file back as not secure: open its download list (top right) and choose Keep.", 9000);
  }
  const anchorClick = HTMLAnchorElement.prototype.click;
  function ourAnchorClick(...args) {
    try { captureAnchor(this); tellKeep(this); } catch { /* never block a download */ }
    return anchorClick.apply(this, args);
  }
  HTMLAnchorElement.prototype.click = ourAnchorClick;
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (a) { captureAnchor(a); tellKeep(a); }
  }, true);

  // ------------------------------------------------------------ leaving the exam, full screen, editors, screens
  // Every lab tab on this PC notes when it has the focus, so moving between lab tabs is not "leaving".
  const FOCUS = "foct.exam.focus", AWAY = "foct.exam.away";
  const tabId = Math.random().toString(36).slice(2);
  const watching = () => isTop && collecting() && !state.timeup;
  function markFocus() { if (isTop && document.hasFocus() && !document.hidden) ls.set(FOCUS, { tab: tabId, at: Date.now() }); }
  let awayTimer = 0;
  function maybeLeft() {
    if (!watching()) return;
    clearTimeout(awayTimer);
    awayTimer = setTimeout(() => {
      if (document.hasFocus() && !document.hidden) return;                // back already
      const f = ls.get(FOCUS);
      if (f && f.tab !== tabId && Date.now() - f.at < 2500) return;      // another lab tab has the focus
      if (!ls.get(AWAY)) ls.set(AWAY, { since: Date.now() - 1500, exam: state.id });
    }, 1500);
  }
  async function back() {
    markFocus();
    const a = ls.get(AWAY);
    if (!a || !watching()) return;
    ls.del(AWAY);
    if (a.exam !== state.id) return;
    const secs = (Date.now() - a.since) / 1000;
    if (secs < 2) return;
    const n = (ls.get(`foct.exam.left.${state.id}`) || 0) + 1;
    ls.set(`foct.exam.left.${state.id}`, n);
    await report("left", `${Math.round(secs)} s away`, { secs });
    if (opts().leave !== "log" && !currentLock()) {
      banner("warn", `You left the exam window (${n === 1 ? "once" : n + " times"}). This is reported to your teacher.`
        + (opts().leave === "lock" ? ` After ${opts().leave_limit || 3} times the exam is paused on this PC.` : ""));
    }
  }
  window.addEventListener("blur", maybeLeft);
  window.addEventListener("focus", back);
  document.addEventListener("visibilitychange", () => (document.hidden ? maybeLeft() : back()));
  if (isTop) setInterval(markFocus, 1000);

  const fsNeeded = () => isTop && active() && opts().fullscreen && !state.timeup && (!state.register || !!me);
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && fsNeeded()) report("fullscreen", "left full screen");
    render();
  });

  let monacoHooked = false;
  function hookMonaco() {                                // text that appears 200+ characters at once
    const m = window.monaco;
    if (monacoHooked || !m || !m.editor || !m.editor.onDidCreateModel) return;
    monacoHooked = true;
    const watch = (model) => model.onDidChangeContent((e) => {
      if (!active() || e.isFlush || e.isUndoing || e.isRedoing) return;
      const big = Math.max(0, ...e.changes.map((c) => (c.text || "").length));
      if (big >= 200) report("bigins", `${big} characters at once`);
    });
    m.editor.getModels().forEach(watch);
    m.editor.onDidCreateModel(watch);
  }

  let twoScreens = false;
  function checkScreens() {                              // only offered by browsers on secure (HTTPS) pages
    if (!isTop || !("isExtended" in screen) || !collecting()) return;
    const ext = !!screen.isExtended;
    if (ext && !twoScreens) report("screen2", "a second screen is connected");
    twoScreens = ext;
  }
  try { if (screen.addEventListener) screen.addEventListener("change", checkScreens); } catch { /* not supported */ }

  // ------------------------------------------------------------ self-checks: developer tools and removed protections
  // A paused "debugger" statement takes measurable time - it pauses only while developer tools are open.
  const trap = (() => { try { return new Function("debugger"); } catch { return null; } })();   // eslint-disable-line no-new-func
  function devtoolsOpen() {
    if (!trap) return false;
    const t = performance.now();
    trap();
    return performance.now() - t > 120;
  }
  let canaryEl = null;
  function brokenProtection() {        // -> what was changed, or ""
    if (!canaryEl) { canaryEl = document.createElement("div"); canaryEl.hidden = true; canaryEl.setAttribute("aria-hidden", "true"); }
    mount(canaryEl);
    for (const type of ["paste", "copy", "drop"]) {
      let ev;
      try { ev = type === "drop" ? new DragEvent("drop", { bubbles: true, cancelable: true }) : new ClipboardEvent(type, { bubbles: true, cancelable: true }); } catch { continue; }
      ev.__foctCanary = true;
      canaryEl.dispatchEvent(ev);
      if (!ev.defaultPrevented) return `${type} protection removed`;
    }
    if (cbWrapped.readText && navigator.clipboard && navigator.clipboard.readText !== cbWrapped.readText) return "clipboard protection replaced";
    if (HTMLAnchorElement.prototype.click !== ourAnchorClick) return "download capture replaced";
    if (createWritable && FileSystemFileHandle.prototype.createWritable !== ourCreateWritable) return "save capture replaced";
    if (HTMLInputElement.prototype.click !== ourInputClick) return "file-open protection replaced";
    if (isTop) {
      for (const [el, what] of [[markEl, "watermark"], [frameEl, "exam frame"]]) {
        if (!el || !el.__foctShown) continue;
        if (!el.isConnected) return `${what} removed`;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.5
            || (el === markEl && !/svg/.test(cs.backgroundImage))) return `${what} hidden`;
      }
      if (styleEl && styleEl.__foctShown && (!styleEl.isConnected || styleEl.disabled || (styleEl.sheet && styleEl.sheet.disabled))) {
        return "exam styles removed";
      }
    }
    return "";
  }
  let lastTamper = "", normalStreak = 0;
  async function tamper(kind, detail) {
    if (!isTop) { const api = topApi(); if (api) api.tamper(kind, detail); return; }
    const sig = kind + detail;
    if (sig === lastTamper) return;                      // reported already
    lastTamper = sig;
    if (me && state.register) await report(kind, detail);
    else if (opts().tamper_lock) localLock = { reason: kind === "devtools" ? "Developer tools were opened" : `Exam protection changed (${detail})`, auto: true };
    render();
  }
  async function backToNormal() {
    lastTamper = "";
    if (localLock) { localLock = null; render(); }
    if (serverLock && serverLock.auto && me) {
      try {
        const r = await api("/__exam/ok", { method: "POST", headers: { "X-FoCT-Token": me.token } });
        if (r.ok) serverLock = (await r.json()).locked || null;
      } catch { /* try again on the next check */ }
      render();
    }
  }
  function runChecks() {
    if (!active() || (state.register && !me && isTop)) { normalStreak = 0; return; }
    if (isTop) hookMonaco();
    const dt = isTop && devtoolsOpen();
    const broken = brokenProtection();
    if (broken && isTop) render();                       // put the watermark back
    if (dt) tamper("devtools", "");
    else if (broken) tamper("tamper", broken);
    if (dt || broken) { normalStreak = 0; return; }
    if (isTop && lastTamper && !currentLock()) lastTamper = "";
    const L = isTop && currentLock();
    if (L && L.auto && ++normalStreak >= 3) { normalStreak = 0; backToNormal(); }
  }

  // ------------------------------------------------------------ look
  const CSS = `
.foct-exam-mark { position: fixed; inset: 0; z-index: 2147483645; pointer-events: none; background-repeat: repeat; }
.foct-exam-frame { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; box-shadow: inset 0 0 0 4px rgba(220, 38, 38, .9); }
.foct-exam-badge, .foct-exam-toast, .foct-exam-bar { position: fixed; z-index: 2147483647;
  font: 600 12px/1.25 "Segoe UI", Roboto, Arial, sans-serif; color: #fff; border-radius: 999px; }
.foct-exam-badge { right: 14px; bottom: 34px; padding: 7px 12px; letter-spacing: .05em; font-weight: 700; pointer-events: none;
  background: rgba(220, 38, 38, .92); box-shadow: 0 4px 14px rgba(0, 0, 0, .25); }
.foct-exam-bar { right: 14px; bottom: 34px; display: flex; align-items: center; gap: 10px; padding: 5px 5px 5px 12px; max-width: calc(100vw - 28px);
  background: rgba(185, 28, 28, .95); box-shadow: 0 4px 16px rgba(0, 0, 0, .3); }
.foct-exam-bar .who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 360px; font-weight: 700; }
.foct-exam-bar .left { white-space: nowrap; font-weight: 700; font-variant-numeric: tabular-nums; }
.foct-exam-bar .left.soon { color: #fde68a; }
.foct-exam-bar .st { white-space: nowrap; opacity: .85; font-weight: 500; }
.foct-exam-bar .st.warn { opacity: 1; color: #fde68a; }
.foct-exam-bar button { font: inherit; font-weight: 700; color: #b91c1c; background: #fff; border: 0; border-radius: 999px; padding: 5px 12px; cursor: pointer; }
.foct-exam-bar button:hover { background: #fee2e2; }
.foct-exam-toast { left: 50%; bottom: 84px; transform: translate(-50%, 8px); padding: 10px 18px; font-size: 14px; pointer-events: none;
  background: rgba(30, 27, 60, .94); box-shadow: 0 8px 24px rgba(0, 0, 0, .3); opacity: 0; transition: opacity .2s, transform .2s; }
.foct-exam-toast.show { opacity: 1; transform: translate(-50%, 0); }
.foct-exam-signin, .foct-exam-curtain { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; padding: 16px;
  background: rgba(20, 16, 40, .72); backdrop-filter: blur(3px); font: 15px/1.45 "Segoe UI", Roboto, Arial, sans-serif; }
.foct-exam-curtain { background: rgba(20, 16, 40, .9); }
.foct-exam-signin form, .foct-exam-curtain .card { width: min(460px, 100%); background: #fff; color: #1d1b33; border-radius: 16px; padding: 24px 24px 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, .4); border-top: 6px solid #dc2626; }
.foct-exam-signin .k, .foct-exam-curtain .k, .foct-exam-msg .k { font-size: 12px; font-weight: 700; letter-spacing: .08em; color: #dc2626; text-transform: uppercase; }
.foct-exam-signin h2, .foct-exam-curtain h2 { font-size: 20px; margin: 4px 0 6px; line-height: 1.25; }
.foct-exam-signin p, .foct-exam-curtain p { margin: 0 0 14px; color: #55527a; font-size: 14px; }
.foct-exam-signin label { display: block; font-weight: 600; font-size: 13px; margin: 12px 0 4px; }
.foct-exam-signin input { width: 100%; box-sizing: border-box; font: inherit; padding: 9px 11px; border: 1px solid #c9c6e0; border-radius: 9px; color: #1d1b33; background: #fff; }
.foct-exam-signin input:focus { outline: 2px solid #dc2626; outline-offset: 1px; }
.foct-exam-signin button, .foct-exam-curtain button, .foct-exam-curtain a.btn { display: block; box-sizing: border-box; margin-top: 18px; width: 100%; font: inherit; font-weight: 700;
  color: #fff; background: #dc2626; border: 0; border-radius: 10px; padding: 11px; cursor: pointer; text-align: center; text-decoration: none; }
.foct-exam-curtain a.btn { background: #342e6c; }
.foct-exam-signin button:disabled { opacity: .6; cursor: default; }
.foct-exam-signin .err { color: #b91c1c; font-size: 13px; min-height: 18px; margin-top: 8px; }
.foct-exam-msg { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2147483647; width: min(560px, calc(100vw - 28px));
  background: #fff; color: #1d1b33; border-radius: 14px; padding: 14px 16px; box-shadow: 0 16px 50px rgba(0, 0, 0, .35); border-left: 6px solid #dc2626;
  font: 14px/1.45 "Segoe UI", Roboto, Arial, sans-serif; display: flex; gap: 14px; align-items: flex-start; }
.foct-exam-msg.warn { border-left-color: #f59e0b; }
.foct-exam-msg .txt { flex: 1; white-space: pre-wrap; }
.foct-exam-msg button { font: inherit; font-weight: 700; color: #fff; background: #342e6c; border: 0; border-radius: 9px; padding: 7px 16px; cursor: pointer; }
.foct-exam-off { opacity: .35 !important; filter: grayscale(1); pointer-events: none !important; }
html.foct-exam .foct-bar { box-shadow: inset 0 0 0 9999px rgba(220, 38, 38, .10); }
html.foct-exam .foct-toasts { bottom: 80px; }   /* the labs' own messages stay above the exam bar */
html.foct-exam .foct-bar::after { background: linear-gradient(90deg, #dc2626, #f59e0b); }
@media print {
  .foct-exam-toast, .foct-exam-bar button, .foct-exam-signin, .foct-exam-msg { display: none; }
  html.foct-exam.foct-exam-noprint body { display: none !important; }
  html.foct-exam.foct-exam-noprint::after { content: "Printing is turned off during the exam."; display: block; padding: 40px; font: 20px sans-serif; }
}`;
  let styleEl, markEl, frameEl, badgeEl, barEl, toastEl, signEl, curtainEl, toastTimer, clockTimer;
  let lastToast = "", lastToastAt = 0;
  const make = (cls, tag = "div") => { const d = document.createElement(tag); d.className = cls; return d; };
  const mount = (el) => { if (!el.isConnected) document.documentElement.appendChild(el); };
  const coverEl = () => (curtainEl && curtainEl.isConnected ? curtainEl : signEl && signEl.isConnected ? signEl : null);
  function addStyle() {
    if (!styleEl) { styleEl = document.createElement("style"); styleEl.textContent = CSS; }
    if (!styleEl.isConnected) (document.head || document.documentElement).appendChild(styleEl);
    styleEl.__foctShown = true;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hhmm = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const pad = (n) => String(n).padStart(2, "0");
  const clock = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  };
  const timeLeft = () => (state.ends_at && !state.timeup ? state.ends_at * 1000 - serverNow() : null);

  function watermark() {
    const now = new Date();
    const when = now.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) + " " + hhmm(now);
    const line1 = state.title || "EXAM MODE";
    const who = me ? `${me.name} (${me.enrolment})` : "";
    const line2 = [state.title ? "EXAM MODE" : "", who, state.client, when].filter(Boolean).join("  ·  ");
    const size = Math.max(14, Math.min(30, Math.floor(1000 / Math.max(1, line1.length))));
    const size2 = Math.max(11, Math.min(16, Math.floor(900 / Math.max(1, line2.length))));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="320">`
      + `<g transform="rotate(-24 280 160)" text-anchor="middle" font-family="Segoe UI, Roboto, Arial, sans-serif" fill="#dc2626" fill-opacity="0.12">`
      + `<text x="280" y="152" font-size="${size}" font-weight="700">${esc(line1)}</text>`
      + `<text x="280" y="184" font-size="${size2}" font-weight="600">${esc(line2)}</text></g></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  let status = { text: "", warn: false };
  function setStatus(text, warn = false) {
    status = { text, warn };
    if (barEl) { const st = barEl.querySelector(".st"); st.textContent = text; st.classList.toggle("warn", warn); }
  }
  function markSent() { setStatus(`Work sent ${hhmm(Date.now())}`); }

  // which blocking screen this page needs now, or null
  function curtainFor() {
    if (!isTop || !state.on) return null;
    if (!labAllowed(PAGE_LAB)) {
      return { kind: "notlab", title: "This lab is not part of the exam", home: true,
               text: "Your teacher has chosen which labs can be used during this exam." };
    }
    if (state.timeup) {
      return { kind: "timeup", title: "Time is up",
               text: me ? "Your work has been sent to your teacher. You can stop now." : "The time for this exam is over." };
    }
    if (!browserOk()) {
      return { kind: "browser", title: "Use Microsoft Edge or Google Chrome",
               text: "This exam needs Microsoft Edge or Google Chrome, which support every exam safeguard. Open the lab address in one of them." };
    }
    if (state.opts && state.opts.helper) {
      if (!agent.ok) {
        return { kind: "helper", title: "Run the exam helper first", download: true,
                 text: "This exam needs the FoCT exam helper on this PC. Open “FoCT exam helper” (your teacher may have put it on the desktop), "
                     + "or download it below and open it. It closes other programs and opens the exam in its own full-screen window." };
      }
      if (!agent.ready) {
        return { kind: "helper", title: "The exam helper is starting", text: agent.problem || "Wait a moment; the exam opens in its own full-screen window." };
      }
      if (!agent.kiosk) {
        return { kind: "kiosk", title: "Use the exam window",
                 text: "The exam helper has opened the exam in its own full-screen window. Close this browser and use that one." };
      }
    }
    if (state.register && !me) return null;               // the sign-in card shows instead
    const L = currentLock();
    if (L) {
      return { kind: "lock", title: "Exam paused on this PC",
               text: `${L.reason}. ` + (L.auto ? "Close the developer tools and undo any changes. This screen unlocks by itself when everything is back to normal."
                                               : "Your teacher will let you back in.")
                     + (me ? " Your teacher has been notified. Work you did before this is safe." : "") };
    }
    if (fsNeeded() && !document.fullscreenElement) {
      return { kind: "fullscreen", title: "The exam runs in full screen", button: "Continue in full screen",
               text: "Leaving full screen is reported to your teacher." };
    }
    return null;
  }
  function renderCurtain() {
    const c = curtainFor();
    // A page that was opened while the server refused the lab's files (exam paused, time up, no helper yet, another lab,
    // or this PC had not checked in for a while) is empty: when the exam goes on, or is over, it loads again.
    if (!c && openedRefused) { openedRefused = false; location.reload(); return; }
    if (!c) { if (curtainEl) { curtainEl.remove(); curtainEl = null; } return; }
    addStyle();
    const sig = c.kind + "|" + c.text;
    if (!curtainEl || curtainEl.dataset.sig !== sig) {
      if (!curtainEl) { curtainEl = make("foct-exam-curtain"); curtainEl.setAttribute("role", "alertdialog"); curtainEl.setAttribute("aria-modal", "true"); }
      curtainEl.dataset.sig = sig;
      curtainEl.innerHTML = `<div class="card"><div class="k">Exam &middot; ${esc(state.title || "FoCT Virtual Labs")}</div>
        <h2>${esc(c.title)}</h2><p>${esc(c.text)}</p>
        ${c.button ? `<button type="button">${esc(c.button)}</button>` : ""}${c.home ? '<a class="btn" href="/">Back to the labs</a>' : ""}
        ${c.download ? '<a class="btn" href="/exam-helper.vbs">Download the exam helper</a>' : ""}</div>`;
      const b = curtainEl.querySelector("button");
      if (b) b.onclick = () => { document.documentElement.requestFullscreen().catch(() => toast("Press F11 or allow full screen.")); };
      setTimeout(() => { const f = curtainEl && curtainEl.querySelector("button, a"); if (f) f.focus(); }, 0);
    }
    const put = () => mount(curtainEl);
    if (document.body) put(); else document.addEventListener("DOMContentLoaded", put, { once: true });
  }

  function render() {
    if (!exStyle.isConnected) (document.head || document.documentElement).appendChild(exStyle);
    applyExamples();
    document.documentElement.classList.toggle("foct-exam", active());
    document.documentElement.classList.toggle("foct-exam-noprint", blockKeys());
    if (!isTop) return;
    renderCurtain();
    markPortal();
    if (!state.on) {
      for (const el of [markEl, frameEl, badgeEl, barEl]) if (el) { el.remove(); el.__foctShown = false; }
      clearInterval(clockTimer);
      clockTimer = null;
      return;
    }
    addStyle();
    if (!markEl) {
      markEl = make("foct-exam-mark"); frameEl = make("foct-exam-frame"); badgeEl = make("foct-exam-badge");
      for (const el of [markEl, frameEl, badgeEl]) el.setAttribute("aria-hidden", "true");
    }
    markEl.style.backgroundImage = watermark();
    [markEl, frameEl].forEach((el) => { mount(el); el.__foctShown = true; });
    if (collecting()) {
      badgeEl.remove();
      if (!barEl) {
        barEl = make("foct-exam-bar");
        barEl.innerHTML = '<span class="who"></span><span class="left"></span><span class="st"></span><button type="button">Submit files</button>';
        barEl.querySelector("button").onclick = submitFiles;
      }
      barEl.querySelector(".who").textContent = `EXAM · ${me.name} · ${me.enrolment}`;
      if (!status.text && me.saved) setStatus(`Work sent ${hhmm(me.saved * 1000 - skew)}`);
      setStatus(status.text || "Your work is sent to your teacher automatically", status.warn);
      mount(barEl);
    } else {
      if (barEl) barEl.remove();
      mount(badgeEl);
    }
    tickClock();
    if (!clockTimer) clockTimer = setInterval(tickClock, 1000);
  }

  let warned = {};
  function tickClock() {
    if (!state.on) return;
    const left = timeLeft();
    const text = left == null ? "" : `${clock(left)} left`;
    if (barEl && barEl.isConnected) {
      const el = barEl.querySelector(".left");
      el.textContent = text;
      el.classList.toggle("soon", left != null && left < 10 * 60e3);
    } else if (badgeEl) {
      badgeEl.textContent = "EXAM MODE · copy & paste off" + (text ? ` · ${text}` : "");
    }
    if (left != null) {
      for (const [mins, msg] of [[10, "10 minutes left. Save your work."], [1, "1 minute left."]]) {
        const k = `${state.id}:${mins}`;
        if (left <= mins * 60e3 && left > (mins * 60e3 - 60e3) && !warned[k]) { warned[k] = true; banner("warn", msg); }
      }
      if (left <= 0) poll();                             // the server confirms "time is up"
    }
    if (Date.now() % 30000 < 1000 && markEl) markEl.style.backgroundImage = watermark();
  }

  function markPortal() {                                // grey out the labs that are not part of the exam
    if (location.pathname !== "/" && location.pathname !== "/index.html") return;
    const grey = () => document.querySelectorAll("a[href^='/apps/']").forEach((a) => {
      const u = new URL(a.getAttribute("href"), location.origin);
      const off = active() && !labAllowed(labOf(u.pathname, u.search));
      a.classList.toggle("foct-exam-off", off);
      if (off) a.title = "Not part of this exam";
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", grey, { once: true }); else grey();
  }

  function toast(msg, ms = 3200) {
    if (!isTop) { const api = topApi(); if (api) api.toast(msg, ms); return; }
    if (msg === lastToast && Date.now() - lastToastAt < 2000) return;
    lastToast = msg;
    lastToastAt = Date.now();
    addStyle();
    if (!toastEl) { toastEl = make("foct-exam-toast"); toastEl.setAttribute("role", "status"); }
    toastEl.textContent = msg;
    mount(toastEl);
    void toastEl.offsetWidth;            // restart the fade-in
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  let bannerEl = null;
  function banner(kind, text, onOk) {                    // a notice at the top with an OK button
    if (!isTop) return;
    addStyle();
    if (bannerEl) bannerEl.remove();
    bannerEl = make(`foct-exam-msg ${kind === "warn" ? "warn" : ""}`);
    bannerEl.setAttribute("role", "alert");
    bannerEl.innerHTML = `<div class="txt"><div class="k">${kind === "warn" ? "Exam" : "Message from your teacher"}</div>${esc(text)}</div><button type="button">OK</button>`;
    const el = bannerEl;
    el.querySelector("button").onclick = () => { el.remove(); if (bannerEl === el) bannerEl = null; if (onOk) onOk(); };
    const put = () => mount(el);
    if (document.body) put(); else document.addEventListener("DOMContentLoaded", put, { once: true });
  }
  function showMessage() {
    const m = state.message;
    if (!isTop || !state.on || !m || !m.text) return;
    const k = `foct.exam.msg.${state.id}`;
    if (ls.get(k) === m.id || (bannerEl && bannerEl.dataset.msg === m.id)) return;
    banner("msg", m.text, () => ls.set(k, m.id));
    bannerEl.dataset.msg = m.id;
  }

  // ------------------------------------------------------------ sign in and hand in
  function signIn() {
    if (signEl && signEl.isConnected) return;
    addStyle();
    signEl = make("foct-exam-signin");
    signEl.setAttribute("role", "dialog");
    signEl.setAttribute("aria-modal", "true");
    signEl.innerHTML = `<form novalidate>
      <div class="k">Exam &middot; FoCT Virtual Labs</div>
      <h2>${esc(state.title || "Exam")}</h2>
      <p>Enter your name and enrolment number to start. Your work in the labs is sent to your teacher automatically.</p>
      <label for="foctExamName">Full name</label>
      <input id="foctExamName" name="name" autocomplete="off" maxlength="80" required>
      <label for="foctExamEnrol">Enrolment no.</label>
      <input id="foctExamEnrol" name="enrolment" autocomplete="off" maxlength="40" required>
      ${state.code ? '<label for="foctExamCode">Exam PIN (on the board)</label><input id="foctExamCode" name="code" autocomplete="off" inputmode="numeric" maxlength="12" required>' : ""}
      <div class="err" role="alert"></div>
      <button type="submit">Start exam</button>
    </form>`;
    const form = signEl.querySelector("form"), err = signEl.querySelector(".err"), btn = signEl.querySelector("button");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = form.name.value.trim(), enrolment = form.enrolment.value.trim(), code = form.code ? form.code.value.trim() : "";
      if (name.length < 2) { err.textContent = "Please enter your full name."; form.name.focus(); return; }
      if (enrolment.length < 2) { err.textContent = "Please enter your enrolment number."; form.enrolment.focus(); return; }
      if (form.code && !code) { err.textContent = "Please enter the Exam PIN."; form.code.focus(); return; }
      btn.disabled = true;
      err.textContent = "";
      try {
        const r = await api("/__exam/register", { method: "POST", headers: { "Content-Type": "application/json" },
                                                     body: JSON.stringify({ exam: state.id, name, enrolment, code, kiosk: kioskKey() }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Could not sign in. Ask your teacher.");
        await finishSignIn(j);
      } catch (ex) {
        err.textContent = ex.message || "Could not sign in.";
        btn.disabled = false;
      }
    };
    // keep the keyboard inside the dialog
    signEl.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key !== "Tab") return;
      const f = Array.from(form.querySelectorAll("input, button"));
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }, true);
    const mountSign = () => { mount(signEl); setTimeout(() => form.name.focus(), 0); };
    if (document.body) mountSign(); else document.addEventListener("DOMContentLoaded", mountSign, { once: true });
  }
  function closeSignIn() { if (signEl) { signEl.remove(); signEl = null; } }

  // Signed in (or carrying on): the work the server sends back goes into the labs that have nothing in this browser.
  async function finishSignIn(j) {
    // What is already in this browser does not count as this exam's work, unless this browser
    // signed in to this exam before: then that first count stands, so work done since is sent.
    const baseKey = `foct.exam.base.${state.id}`;
    if (!ls.get(baseKey)) {
      const base = {};
      for (const [k, list] of Object.entries(readDrafts())) base[k] = draftHash(list);
      ls.set(baseKey, base);
    }
    const back = [...putBack(j.restore), ...await putCopiesBack(j.restore)];     // after the base: work put back counts as this exam's work
    // The server keeps what it had in "Earlier work until ...": send the latest of everything again.
    ls.del(`foct.exam.sent.${state.id}`);
    me = { token: j.token, name: j.name, enrolment: j.enrolment, folder: j.folder, saved: null, sig: j.sig || "" };
    ls.set(meKey(), me);
    ss.set("foct.exam.welcome", j.name);
    if (back.length) ss.set("foct.exam.back", back);
    location.reload();          // the labs load now that the server knows this PC
  }

  // A page without a sign-in on a PC where a student is taking the exam (a new browser window, or the address of
  // another lab server after this PC's one stopped): carry on as that student, with their work, without signing in.
  function continueAs(k) {
    if (signEl && signEl.isConnected) return;
    addStyle();
    signEl = make("foct-exam-signin");
    signEl.setAttribute("role", "dialog");
    signEl.setAttribute("aria-modal", "true");
    signEl.innerHTML = `<form novalidate>
      <div class="k">Exam &middot; FoCT Virtual Labs</div>
      <h2>${esc(state.title || "Exam")}</h2>
      <p>Carry on with this exam as <b>${esc(k.name)}</b> (${esc(k.enrolment)})? The work you sent comes back into the labs.</p>
      <div class="err" role="alert"></div>
      <button type="submit">Continue the exam</button>
      <button type="button" data-other style="background:transparent;color:inherit;border:1px solid currentColor;margin-top:8px">I am someone else</button>
    </form>`;
    const form = signEl.querySelector("form"), err = signEl.querySelector(".err"), btn = signEl.querySelector("button[type=submit]");
    signEl.querySelector("[data-other]").onclick = () => { knownDeclined = true; closeSignIn(); signIn(); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      btn.disabled = true;
      err.textContent = "";
      try {
        const r = await api("/__exam/resume-ip", { method: "POST", headers: { "Content-Type": "application/json" },
                                                   body: JSON.stringify({ exam: state.id, kiosk: kioskKey() }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Could not carry on. Sign in instead.");
        await finishSignIn(j);
      } catch (ex) {
        err.textContent = ex.message || "Could not carry on.";
        btn.disabled = false;
      }
    };
    signEl.addEventListener("keydown", (e) => e.stopPropagation(), true);
    const put = () => { mount(signEl); setTimeout(() => btn.focus(), 0); };
    if (document.body) put(); else document.addEventListener("DOMContentLoaded", put, { once: true });
  }

  function submitFiles() {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.__foctSubmit = true;
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      setStatus(`Sending ${files.length} file${files.length > 1 ? "s" : ""}…`);
      let sent = 0;
      for (const f of files) {
        try { await send(`Submitted files/${f.name}`, f); sent++; } catch (e) { toast(`${f.name}: ${e.message}`); }
      }
      if (sent) { markSent(); toast(`${sent} file${sent > 1 ? "s" : ""} sent to your teacher.`); }
      else setStatus("Files not sent", true);
    };
    input.click();
  }

  // other tabs on this PC signed in, or the identity was cleared
  window.addEventListener("storage", (e) => {
    if (e.key && e.key.startsWith("foct.exam.me.")) { loadMe(); if (me) location.reload(); else render(); }
  });

  if (isTop) window.__foctExamApi = { capture, collecting, count: countBlocked, report, tamper, toast, beforeMove };

  // ------------------------------------------------------------ start
  render();
  if (isTop) {
    const welcome = ss.get("foct.exam.welcome"), back = ss.get("foct.exam.back");
    if (welcome) {
      ss.del("foct.exam.welcome");
      ss.del("foct.exam.back");
      const text = Array.isArray(back) && back.length
        ? `Welcome back, ${welcome}. Your earlier work is back in: ${back.join(", ")}.`
        : `Welcome, ${welcome}. Your work is sent to your teacher automatically.`;
      setTimeout(() => toast(text), 400);
    }
  }
  if (isTop || !canReadTop) {
    poll();
    setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) poll();
      else if (collecting()) syncWork(0);      // the student is leaving this page: send what changed
    });
  }
  if (isTop) {
    setInterval(() => { if (collecting() && !document.hidden) syncWork(0); }, SYNC_MS);
    setInterval(flushBlocked, 15000);
    setInterval(checkScreens, 20000);
    setTimeout(checkScreens, 3000);
    // Watch the editor as soon as it appears, so a large insertion right after it opens is noticed
    // too; the regular checks below keep looking for a lab that loads it later.
    const hookUntil = Date.now() + 60e3;
    const hookTimer = setInterval(() => {
      hookMonaco();
      if (monacoHooked || Date.now() > hookUntil) clearInterval(hookTimer);
    }, 200);
  }
  setInterval(runChecks, CHECK_MS);
})();
