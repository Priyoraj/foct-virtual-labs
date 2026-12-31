// FoCT Virtual Labs - the frame of a lab with an editor on the left and panels on the right (/assets/css/lab.css): the
// editor, the panels, the splitter, the Examples menu and the keys. Used by the Web, Assembly and Blockchain labs.
import { currentTheme, toggleTheme, escapeHtml, teacherMenu, watchTeacherExamples, exampleKey, modal } from "/assets/js/foct.js";

export const $ = (id) => document.getElementById(id);

export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked or full */ } },
};

export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k === "class") e.className = v; else if (k.startsWith("on")) e[k] = v; else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v);
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

export function loadMonaco() {
  return new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
  });
}

const theme = () => (currentTheme() === "dark" ? "vs-dark" : "vs");
export function makeEditor(monaco, box, options = {}) {
  const editor = monaco.editor.create(box, {
    model: null, theme: theme(), automaticLayout: true, fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, "DejaVu Sans Mono", monospace', fontSize: 15,
    minimap: { enabled: false }, scrollBeyondLastLine: false, fixedOverflowWidgets: true, padding: { top: 8 }, tabCompletion: "on", mouseWheelZoom: true, ...options,
  });
  window.addEventListener("foct-theme", () => monaco.editor.setTheme(theme()));
  if ($("cursor")) editor.onDidChangeCursorPosition((e) => { $("cursor").textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  return editor;
}

/** The panels on the right: .rtab[data-pane] buttons and .rbody > [data-pane]. Returns show(name). */
export function panes(onShow) {
  const show = (name) => {
    for (const b of document.querySelectorAll(".rtab")) { b.classList.toggle("active", b.dataset.pane === name); b.setAttribute("aria-selected", String(b.dataset.pane === name)); }
    for (const p of document.querySelectorAll(".rbody > [data-pane]")) p.hidden = p.dataset.pane !== name;
    show.now = name;
    onShow?.(name);
  };
  for (const b of document.querySelectorAll(".rtab")) b.addEventListener("click", () => show(b.dataset.pane));
  show.now = document.querySelector(".rtab.active")?.dataset.pane;
  return show;
}

export function splitter(key) {
  const sp = $("vsplit"), left = document.querySelector(".left"), lab = document.querySelector(".lab");
  const set = (pct) => { left.style.flex = `0 0 ${Math.min(80, Math.max(15, pct))}%`; };
  const saved = store.get(key, null);
  if (saved) set(saved);
  let drag = false;
  sp.addEventListener("pointerdown", (e) => { drag = true; sp.classList.add("drag"); sp.setPointerCapture(e.pointerId); lab.classList.add("dragging"); });
  sp.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = lab.getBoundingClientRect(), down = matchMedia("(max-width: 860px)").matches;
    const pct = down ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
    set(pct);
    store.set(key, Math.round(pct));
  });
  sp.addEventListener("pointerup", () => { drag = false; sp.classList.remove("drag"); lab.classList.remove("dragging"); });
  sp.addEventListener("keydown", (e) => {
    const now = parseFloat(left.style.flex.split(" ")[2]) || 46, by = { ArrowLeft: -3, ArrowUp: -3, ArrowRight: 3, ArrowDown: 3 }[e.key];
    if (by) { set(now + by); store.set(key, Math.round(now + by)); }
  });
}

/** The Examples menu: groups [[label, [example with a title, ...]], ...], the teacher's examples, and commands. */
export function examplesMenu({ lab, groups, load, commands = {} }) {
  const menu = $("menu"), btn = $("btnMenu"), box = $("examples");
  const item = (ex) => el("button", { type: "button", onclick: () => { close(); load(ex); } }, ex.title);
  const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  for (const [label, list] of groups) {
    if (!list.length) continue;
    if (label) box.append(el("div", { class: "menu-label" }, label));
    for (const ex of list) box.append(exampleKey(item(ex), ex.title));
  }
  watchTeacherExamples(lab, (list) => teacherMenu(box, list, item));
  btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.contains(e.target)) close(); });
  window.addEventListener("blur", close);                                       // a click into a frame
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  menu.addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (!cmd) return;
    close();
    ({ theme: toggleTheme, ...commands })[cmd]?.();
  });
}

/** Ctrl+Enter and F5 run, Ctrl+S saves (with Shift: save as), Ctrl+O opens; more: { "ctrl+.": fn }. In the editor too. */
export function keys({ monaco, editor, run, save, open, more = {} }) {
  const { KeyMod, KeyCode } = monaco;
  editor.addCommand(KeyMod.CtrlCmd | KeyCode.Enter, run);
  editor.addCommand(KeyCode.F5, run);
  editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => save(false));
  editor.addCommand(KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyS, () => save(true));
  editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyO, open);
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, name = `${ctrl ? "ctrl+" : ""}${e.shiftKey ? "shift+" : ""}${k}`;
    const what = (ctrl && k === "enter") || k === "f5" ? run : ctrl && k === "s" ? () => save(e.shiftKey) : ctrl && k === "o" ? open : more[name];
    if (what) { e.preventDefault(); what(); }
  });
}

/** Loading an example of several files closes the other files: ask when that loses work. */
export async function mayReplace(tabs, title, files) {
  const losing = tabs.tabs.filter((t) => t.model.getValue() !== t.saved && t.model.getValue().trim() && files[t.name] !== t.model.getValue());
  if (!losing.length) return true;
  return modal({
    title: `Load the example “${title}”?`,
    html: `<p>It closes ${losing.map((t) => `<code>${escapeHtml(t.name)}</code>`).join(", ")}, which ${losing.length > 1 ? "have" : "has"} changes that are not saved to your computer.</p>`,
    actions: [{ label: "Cancel", value: false }, { label: "Load the example", value: true, primary: true }],
  });
}
export function replaceTabs(tabs, files) {
  const names = Object.keys(files);
  for (const n of names) tabs.add(n, files[n], { activate: false });
  tabs.activate(tabs.find(tabs.clean(names[0])));
  const keep = new Set(names.map((n) => tabs.clean(n)));
  for (const t of [...tabs.tabs]) if (!keep.has(t.name)) tabs.drop(t);
}

export function setChip(state, text) {
  $("engineChip").className = "chip " + state;
  $("engineText").textContent = text;
}
export const status = (text) => { $("status").textContent = text; };
