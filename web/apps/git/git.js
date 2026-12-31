// The Git lab: a terminal with real repositories (shell.js), the history as a picture (graph.js), files, commits and the
// inside of .git. Everything stays in this browser.
import { toast, modal, downloadBlob, makeZip, pickFiles, tryExample, examOn } from "/assets/js/foct.js";
import { $, store, el, loadMonaco, makeEditor, panes, splitter, examplesMenu, setChip, status } from "/assets/js/lab.js";
import { Shell, HOME, SERVER, api, refsOf, object, pretty, quote } from "./shell.js";
import { Terminal, paint } from "./terminal.js";
import { history, draw } from "./graph.js";
import { unzip } from "./unzip.js";
import { EXAMPLES } from "./examples.js";

const STATE = "foct.git.state", SPLIT = "foct.git.split", HSPLIT = "foct.git.hsplit";
let shell, term, show, monaco, editor, stop = null;
let here = { top: null, branch: "", state: "" };                                    // the repository of the terminal's folder
let guide = null, log = [], picked = null, looking = null, chosen = "", files = new Map(), current = null, writing = 0;

// ---------------------------------------------------------------- the terminal
const promptParts = () => [el("span", { class: "n" }, "student@foct"), ":", el("span", { class: "d" }, shell.short(shell.cwd)), ...(here.branch ? [el("span", { class: "n" }, ` (${here.branch}${here.state ? "|" + here.state : ""})`)] : []), "$ "];
const UNFINISHED = /unexpected (EOF|end of (file|input))|unterminated|unclosed|missing closing/i;
async function run(line) {
  await flush();
  const doc = /<<-?\s*(['"]?)(\w+)\1/.exec(line);
  if (doc && !line.split("\n").slice(1).some((l) => l.trim() === doc[2])) return true;                             // the text of a here-document is still coming
  if (/(^|[^\\])\\$/.test(line)) return true;
  const control = new AbortController(), wait = setTimeout(() => { $("btnStop").hidden = false; }, 300);
  stop = () => control.abort();
  let r;
  try { r = await shell.run(line, control.signal); } catch (e) { r = { stdout: "", stderr: control.signal.aborted ? "^C\n" : `${e.message}\n`, exitCode: 130 }; } finally { stop = null; clearTimeout(wait); $("btnStop").hidden = true; }
  if (r.exitCode === 2 && !r.stdout && UNFINISHED.test(r.stderr)) return true;
  if (control.signal.aborted) r.stderr = r.stderr.replace(/bash: execution aborted\n?/, "^C\n");
  if (/^\s*clear\s*$/.test(line)) term.clear();
  term.output(line, r.stdout);
  term.output(line, r.stderr);
  log.push([line, clip(r.stdout + r.stderr), r.exitCode]);
  if (log.length > 400) log.splice(0, 100);
  done(line);
  await refresh();
  return false;
}
const clip = (t) => { t = t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[^\n]*\r(?!\n)/g, ""); return t.length > 3000 ? `${t.slice(0, 3000)}\n…` : t; };

const COMMON = "git ls cat echo mkdir rm mv cp touch cd pwd nano clear history grep head tail tree wc diff sort find printf help".split(" ");
const GIT = "add bisect blame branch cat-file checkout cherry-pick clean clone commit config describe diff fetch gc grep hash-object help init log ls-files ls-remote ls-tree merge merge-base mv pull push rebase reflog remote reset restore rev-parse revert rm shortlog show show-ref stash status switch tag worktree".split(" ");
const BRANCHY = /^(branch|checkout|switch|merge|rebase|cherry-pick|log|show|diff|reset|revert|push|pull|fetch|tag|describe|restore)$/;
const options = new Map();
async function complete(text) {
  const start = /[^\s'"=|;&]*$/.exec(text).index, word = text.slice(start), before = text.slice(0, start).split(/[|;&]+/).pop().trim(), parts = before.split(/\s+/).filter(Boolean);
  let list = [];
  if (!parts.length) list = COMMON;
  else if (parts[0] === "git" && parts.length === 1) list = GIT;
  else if (parts[0] === "git" && word.startsWith("-")) {
    if (!options.has(parts[1])) options.set(parts[1], [...new Set([...(await shell.query([parts[1], "--help"])).stdout.matchAll(/(?<=[\s,])--?[a-zA-Z][\w-]*/g)].map((m) => m[0]))]);
    list = options.get(parts[1]);
  } else {
    if (parts[0] === "git" && BRANCHY.test(parts[1])) {
      const repo = await shell.open(shell.cwd);
      if (repo) list = [...(await refsOf(repo)).map(([n]) => n.replace(/^refs\/(heads|remotes|tags)\//, "")).filter((n) => !n.startsWith("refs/")), "HEAD", ...(/^(push|pull|fetch)$/.test(parts[1]) ? (await shell.query(["remote"])).stdout.split("\n").filter(Boolean) : [])];
    }
    const slash = word.lastIndexOf("/") + 1, dir = shell.resolve(word.slice(0, slash) || "."), out = [];
    if (await shell.exists(dir)) for (const n of await shell.fs.readdir(dir)) if (!n.startsWith(".") || word.slice(slash).startsWith(".")) out.push(word.slice(0, slash) + n + ((await shell.fs.stat(shell.resolve(n, dir))).isDirectory ? "/" : ""));
    list = [...new Set([...list, ...(parts[0] === "cd" ? out.filter((n) => n.endsWith("/")) : out)])];
  }
  return { start, list: list.filter((n) => n.startsWith(word)).sort() };
}
/** Buttons that change or lose something only write the command: Enter runs it. */
function suggest(line) { term.input.value = line; term.focus(); toast("The command is in the terminal: press Enter to run it."); }

// ---------------------------------------------------------------- after every command
async function refresh() {
  const repo = await shell.open(shell.cwd), top = repo ? repo.workTree || repo.gitDir : null, head = repo && await api.readHead(repo).catch(() => null), is = async (n) => shell.exists(`${repo.gitDir}/${n}`);
  here = { top, repo, branch: !repo ? "" : head?.branch || (head?.hash ? head.hash.slice(0, 7) : (await shell.query(["branch", "--show-current"])).stdout.trim() || "main"), detached: repo && !head?.branch && head?.hash, state: "" };
  if (repo) here.state = await is("rebase-merge") || await is("foct-rebase") ? "REBASE" : await is("MERGE_HEAD") ? "MERGING" : await is("CHERRY_PICK_HEAD") ? "CHERRY-PICKING" : await is("REVERT_HEAD") ? "REVERTING" : await is("BISECT_LOG") ? "BISECTING" : "";
  await reload();
  await Promise.all([graph(), areas()]);
  if (show.now === "inside") await inside();
  if (show.now === "commit") await commit();
  statusLine();
  save();
}
async function statusLine() {
  if (!here.top) { status("No repository in this folder: git init makes one"); return; }
  const first = (await shell.query(["status", "-sb"])).stdout.split("\n")[0].replace(/^## /, ""), far = /^(.*?)\.\.\.(\S+)(?: \[(.*)\])?$/.exec(first);
  status(`${shell.short(here.top)}  ·  ${here.detached ? `detached at ${here.branch}` : far ? `${far[1]}, ${far[3] ? `${far[3].replace("gone", "without")} ${far[3].includes("ahead") && !far[3].includes("behind") ? "of" : ""} ${far[2]}`.replace(/  +/g, " ") : `same as ${far[2]}`}` : first.replace(/^No commits yet on /, "no commits yet on ")}${here.state ? `  ·  ${here.state.toLowerCase()}` : ""}`);
}

let saving = 0, unsaved = false;
function save(now = false) {
  clearTimeout(saving);
  unsaved = true;
  const go = async () => {
    if (examOn()) try { localStorage.setItem("foct.git.report", await reportText()); } catch { /* full: the state goes first */ }
    const state = { computer: await shell.save(), log: log.slice(-250), commands: term.history.slice(-200), guide: guide && { title: guide.title, text: guide.text, dir: guide.dir, done: [...guide.done] }, open: [...files.keys()], current, chosen };
    try { localStorage.setItem(STATE, JSON.stringify(state)); full = unsaved = false; } catch { if (!full) toast("This folder is too big to be kept in the browser. Download it from the menu (.zip) before you leave.", "warn", 9000); full = true; }
  };
  if (now) return go();
  saving = setTimeout(go, 150);
}
let full = false;

// ---------------------------------------------------------------- History
async function graph() {
  const box = $("graph"), sel = $("repo"), repos = await shell.repositories();
  if (chosen && !repos.includes(chosen)) chosen = "";
  sel.replaceChildren(el("option", { value: "" }, here.top ? `${shell.short(here.top)} (the terminal's folder)` : "the terminal's folder"), ...repos.filter((r) => r !== here.top).map((r) => el("option", { value: r }, r.startsWith(SERVER) ? `${r.slice(SERVER.length + 1)} on the server` : shell.short(r))));
  sel.value = chosen;
  const repo = chosen ? await shell.open(chosen) : here.repo;
  if (!repo) { box.replaceChildren(el("p", { class: "placeholder" }, "There is no repository in this folder yet. ", el("code", {}, "git init"), " makes one; every commit then appears here.")); return; }
  const data = await history(repo);
  if (!$("lost").checked) data.commits = data.commits.filter((c) => !c.lost);
  if (!data.commits.length) { box.replaceChildren(el("p", { class: "placeholder" }, "The repository has no commits yet. ", el("code", {}, "git add"), " puts files into the staging area, ", el("code", {}, "git commit -m \"…\""), " makes the first commit.")); return; }
  draw(box, data, { key: chosen || here.top, selected: picked, pick: (h) => { picked = h; show("commit"); graph(); } });
}

// ---------------------------------------------------------------- Commit
async function commit() {
  const box = $("commit"), repo = chosen ? await shell.open(chosen) : here.repo, c = picked && repo && await api.readCommit(repo, picked).catch(() => null);
  if (!c) { box.replaceChildren(el("p", { class: "placeholder" }, "Click a commit in the history above: its message, author, parents and changes appear here.")); return; }
  const short = picked.slice(0, 7), link = (h) => el("button", { type: "button", class: "link", onclick: () => { picked = h; commit(); graph(); } }, h.slice(0, 7)), when = (p) => `${p.name} <${p.email}>, ${new Date(p.timestamp * 1000).toLocaleString()}`;
  const patch = (await shell.query(["show", "--format=", picked], chosen || shell.cwd)).stdout.replace(/^\n+/, ""), b = (text, line) => el("button", { type: "button", class: "btn btn-sm", title: "Writes the command into the terminal", onclick: () => suggest(line) }, text);
  box.replaceChildren(el("div", { class: "c-head" }, el("b", { style: "white-space:pre-wrap" }, c.message.trim()),
    el("table", {}, ...[["commit", picked], ["tree", c.tree], [c.parents.length > 1 ? "parents" : "parent", c.parents.length ? c.parents.flatMap((p, i) => [i ? "  " : "", link(p)]) : "none: the first commit"], ["author", when(c.author)], ["committed", when(c.committer)]].map(([k, v]) => el("tr", {}, el("td", {}, k), el("td", {}, ...(Array.isArray(v) ? v : [v]))))),
    chosen ? null : el("div", { class: "c-do" }, b("switch to it", `git switch --detach ${short}`), b("new branch here", `git branch NAME ${short}`), b("cherry-pick", `git cherry-pick ${short}`), b("revert", `git revert ${short}`), b("reset to it", `git reset --hard ${short}`))),
    el("pre", { class: "g-paint" }, ...(patch ? paint("git show", patch) : [c.parents.length > 1 ? "A merge without changes of its own." : "No changes."])));
}

// ---------------------------------------------------------------- Files: the working folder, the staging area and the last commit
async function areas() {
  const box = $("files"), badge = $("nChanged");
  if (!here.top || !here.repo.workTree) {
    badge.hidden = true;
    const list = [];
    for (const n of await shell.fs.readdir(shell.cwd)) if (!n.startsWith(".")) list.push([n, (await shell.fs.stat(shell.resolve(n))).isDirectory]);
    box.replaceChildren(el("p", { class: "placeholder" }, `The folder ${shell.short(shell.cwd)} is not in a repository.`), el("ul", { class: "file-list" }, ...list.map(([n, dir]) => el("li", {}, el("span", { class: "nm" }, n + (dir ? "/" : "")), el("button", { type: "button", class: "btn btn-sm", onclick: () => (dir ? term.type(`cd ${quote(n)}`) : edit(shell.resolve(n))) }, dir ? "cd" : "Edit")))));
    $("version").textContent = "";
    return;
  }
  const top = here.top, rows = new Map(), r = await shell.query(["status", "--porcelain", "--untracked-files=all"], top), un = (n) => (n.startsWith('"') ? JSON.parse(n) : n);
  for (const f of (await shell.query(["ls-files"], top)).stdout.split("\n").filter(Boolean)) rows.set(un(f), "  ");
  for (const l of r.stdout.split("\n").filter(Boolean)) { const [from, to] = l.slice(3).split(" -> "); if (to) rows.delete(un(from)); rows.set(un(to || from), l.slice(0, 2)); }
  const changed = [...rows.values()].filter((s) => s !== "  ").length;
  badge.hidden = !changed; badge.textContent = changed;
  if (!rows.size) { box.replaceChildren(el("p", { class: "placeholder" }, "The working folder is empty. ", el("code", {}, "nano notes.txt"), " or ", el("code", {}, "echo \"Hello\" > notes.txt"), " makes a file.")); $("version").textContent = ""; return; }
  const v = (file, area, label, cls = "") => el("button", { type: "button", class: `v ${cls}${looking && looking.file === file && looking.area === area ? " on" : ""}`, title: "Show this version", onclick: () => { looking = { file, area }; version(); areas(); } }, label), none = el("span", { class: "v" }, "–");
  const cmd = (text, line, ask) => el("button", { type: "button", class: "btn", title: line, onclick: () => (ask ? suggest(line) : term.type(line)) }, text), rel = (f) => quote(shell.cwd === top ? f : shell.cwd.startsWith(top + "/") ? "../".repeat(shell.cwd.slice(top.length + 1).split("/").length) + f : f);
  box.replaceChildren(el("table", { class: "areas" }, el("tr", {}, ...["File", "Working folder", "Staging area", "Last commit", ""].map((h) => el("th", {}, h))), ...[...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([f, s]) => {
    const [x, y] = s, clash = /^(DD|AU|UD|UA|DU|AA|UU)$/.test(s), q = rel(f);
    return el("tr", {}, el("td", {}, f),
      el("td", {}, s === "??" ? v(f, "work", "new", "red") : clash ? v(f, "work", "conflict", "red") : y === "M" ? v(f, "work", "changed", "red") : y === "D" || (x === "D" && y === " ") ? el("span", { class: `v ${y === "D" ? "red" : ""}` }, "deleted") : v(f, "work", "same")),
      el("td", {}, s === "??" ? none : clash ? el("span", { class: "v red" }, "both sides") : x === "A" ? v(f, "index", "new", "green") : x === "M" ? v(f, "index", "changed", "green") : x === "R" ? v(f, "index", "renamed", "green") : x === "D" ? el("span", { class: "v green" }, "deleted") : v(f, "index", "same")),
      el("td", {}, s === "??" || x === "A" || x === "R" ? none : v(f, "head", clash ? "mine" : "yes")),
      el("td", {}, el("div", { class: "do" }, y === "D" ? null : el("button", { type: "button", class: "btn", onclick: () => edit(`${top}/${f}`) }, "edit"), s === "??" || y === "M" || y === "D" || clash ? cmd("add", `git add ${q}`) : null, /[MADR]/.test(x) && !clash ? cmd("unstage", `git restore --staged ${q}`) : null, y === "M" || y === "D" ? cmd("discard", `git restore ${q}`, true) : null)));
  })));
  await version();
}
async function version() {
  const box = $("version");
  if (!looking || !here.repo) { box.textContent = ""; return; }
  const { file, area } = looking, names = { work: "in the working folder", index: "in the staging area", head: "in the last commit" };
  let text = null, changes = "";
  if (area === "work") { const p = `${here.top}/${file}`; if (await shell.exists(p)) text = await shell.text(p); changes = (await shell.query(["diff", "--", file], here.top)).stdout; }
  if (area === "index") { const m = /^\d+ ([\da-f]+) 0\t/m.exec((await shell.query(["ls-files", "-s", "--", file], here.top)).stdout); if (m) text = await api.readBlobText(here.repo, m[1]); changes = (await shell.query(["diff", "--cached", "--", file], here.top)).stdout; }
  if (area === "head") { const h = await api.revParse(here.repo, "HEAD").catch(() => null); if (h) text = await api.readFileAtCommit(here.repo, h, file); }
  if (text === null) { box.textContent = ""; return; }
  box.replaceChildren(el("div", { class: "v-head" }, `${file} ${names[area]}${changes ? ", with what is different " + (area === "work" ? "from the staging area" : "from the last commit") : ""}`), el("pre", { class: "g-paint" }, ...(changes ? paint("git diff", changes) : [/[\0]/.test(text) ? "(not a text)" : text || "(empty)"])));
}

// ---------------------------------------------------------------- Editor: what is typed goes into the file at once
async function edit(path, front = true) {
  if (!files.has(path)) {
    const model = monaco.editor.createModel(await shell.text(path), undefined, monaco.Uri.file(path + "." + Math.random().toString(36).slice(2, 8) + "/" + path.split("/").pop()));
    files.set(path, { model, dirty: false });
    model.onDidChangeContent(() => { const f = files.get(path); if (!f || f.quiet) return; f.dirty = true; clearTimeout(writing); writing = setTimeout(async () => { await flush(); await Promise.all([areas(), statusLine()]); save(); }, 350); });
  }
  current = path;
  if (front) show("editor");
  openFiles();
}
async function flush() {
  clearTimeout(writing);
  for (const [path, f] of files) if (f.dirty) { f.dirty = false; if (await shell.exists(path.replace(/\/[^/]*$/, "") || "/")) await shell.fs.writeFile(path, f.model.getValue()); }
}
/** A command may have changed or deleted the files that are open. */
async function reload() {
  for (const [path, f] of [...files]) {
    if (!await shell.exists(path)) { shut(path); continue; }
    const text = await shell.text(path);
    if (text !== f.model.getValue()) { f.quiet = true; f.model.pushEditOperations([], [{ range: f.model.getFullModelRange(), text }], () => null); f.quiet = false; }
  }
}
function shut(path) { files.get(path)?.model.dispose(); files.delete(path); if (current === path) current = [...files.keys()].pop() || null; openFiles(); }
function openFiles() {
  $("openFiles").replaceChildren(...(files.size ? [...files.keys()].map((p) => el("button", { type: "button", class: p === current ? "on" : "", onclick: () => { current = p; openFiles(); editor.focus(); }, onauxclick: () => shut(p) }, `${shell.short(p)} `, el("span", { title: "Close", onclick: (e) => { e.stopPropagation(); flush().then(() => shut(p)); } }, "×"))) : [el("span", { class: "hint" }, "No file is open: click edit in Files, or type nano notes.txt")]));
  editor.setModel(current ? files.get(current).model : null);
  editor.updateOptions({ readOnly: !current });
}

// ---------------------------------------------------------------- Inside .git
async function inside() {
  const box = $("objects"), repo = here.repo;
  $("object").replaceChildren();
  if (!repo) { box.replaceChildren(el("p", { class: "placeholder" }, "No repository in this folder.")); return; }
  const dir = repo.gitDir, line = (kind, name, size, act) => el("button", { type: "button", class: kind, onclick: async (e) => { box.querySelector(".on")?.classList.remove("on"); e.currentTarget.classList.add("on"); const [t, body] = await act(); $("object").replaceChildren(el("div", { class: "v-head" }, t), el("pre", { class: "g-paint" }, body)); } }, el("span", { class: "k" }, kind), el("span", {}, name), size === null ? null : el("span", { class: "sz" }, String(size)));
  const file = (n) => async () => [n, await shell.exists(`${dir}/${n}`) ? await shell.text(`${dir}/${n}`) || "(empty)" : "(not there)"], refs = await refsOf(repo);
  const loose = shell.fs.getAllPaths().filter((p) => p.startsWith(`${dir}/objects/`) && /\/[\da-f]{2}\/[\da-f]{38}$/.test(p)), packs = shell.fs.getAllPaths().filter((p) => p.startsWith(`${dir}/objects/pack/`) && p.endsWith(".pack")), all = [];
  for (const p of loose.slice(-400)) { const o = await object(repo, p.slice(-41).replace("/", "")).catch(() => null); if (o) all.push(o); }
  all.sort((a, b) => "commit tag tree blob".indexOf(a.type) - "commit tag tree blob".indexOf(b.type));
  box.replaceChildren(el("h3", {}, "Where you are"), line("file", "HEAD", null, file("HEAD")), ...(await shell.exists(`${dir}/config`) ? [line("file", "config", null, file("config"))] : []), line("index", "the staging area", null, async () => ["index, as git ls-files --stage shows it", (await shell.query(["ls-files", "--stage"], here.top)).stdout || "(empty)"]), ...(await shell.exists(`${dir}/logs/HEAD`) ? [line("file", "logs/HEAD", null, file("logs/HEAD"))] : []),
    el("h3", {}, "Branches and tags: names for commits"), ...(refs.length ? refs.map(([n, h]) => line("ref", n.replace(/^refs\//, ""), null, async () => [n, `${h}\n`])) : [el("p", { class: "hint" }, "none yet")]),
    el("h3", {}, `Objects: ${all.length}${packs.length ? `, more in ${packs.length} pack file${packs.length > 1 ? "s" : ""}` : ""}`), ...all.map((o) => line(o.type, o.hash.slice(0, 10), o.data.length, async () => [`${o.type} ${o.hash}, ${o.data.length} bytes (git cat-file -p ${o.hash.slice(0, 7)})`, await pretty(repo, o)])));
}

// ---------------------------------------------------------------- Guide: text, commands to click or type, checks
/** "@ folder", "! command" prepares, "$ command" is a step, "? text :: command" a check, "# " a heading; the rest is text */
function parseGuide(title, text) {
  const g = { title, text, dir: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "work", prepare: [], parts: [], checks: [], done: new Set() };
  let para = [];
  const flushPara = () => { if (para.length) g.parts.push({ text: para.join(" ") }); para = []; };
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const m = /^([@!$?#]) ?(.*)$/.exec(line);
    if (!m) { if (line.trim()) para.push(line.trim()); else flushPara(); continue; }
    if (m[1] !== "@" && m[1] !== "!") flushPara();
    if (m[1] === "@") g.dir = m[2].trim(); else if (m[1] === "!") g.prepare.push(m[2]); else if (m[1] === "$") g.parts.push({ command: m[2] }); else if (m[1] === "#") g.parts.push({ head: m[2] });
    else { const [t, c] = m[2].split(/ :: /); g.checks.push({ text: t, command: c }); if (!g.parts.some((p) => p.checks)) g.parts.push({ checks: true }); }
  }
  flushPara();
  return g;
}
const inline = (t) => t.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((x) => (x.startsWith("`") ? el("code", {}, x.slice(1, -1)) : x.startsWith("**") ? el("b", {}, x.slice(2, -2)) : x));
const same = (s) => s.trim().replace(/\s+/g, " ").replace(/"/g, "'");
function done(line) {
  if (!guide) return;
  const fits = (k) => guide.parts[k]?.command && same(guide.parts[k].command) === same(line), open = guide.parts.map((p, k) => k).filter((k) => fits(k) && !guide.done.has(k)), last = Math.max(-1, ...guide.done);
  const i = fits(clicked) ? clicked : open.find((k) => k > last) ?? open[0];                                     // the same command may be there twice
  clicked = -1;
  if (i !== undefined) { guide.done.add(i); drawGuide(); }
}
let clicked = -1;
function drawGuide() {
  const box = $("guide"), at = box.scrollTop;
  if (!guide) { box.replaceChildren(...welcome()); return; }
  const next = guide.parts.findIndex((p, k) => p.command && !guide.done.has(k));
  box.replaceChildren(el("h2", {}, guide.title), ...guide.parts.map((p, k) => {
    if (p.head) return el("h3", {}, ...inline(p.head));
    if (p.text) return el("p", {}, ...inline(p.text));
    if (p.checks) return el("div", {}, el("ul", { class: "checks" }, ...guide.checks.map((c) => el("li", { class: c.result === undefined ? "" : c.result ? "ok" : "bad" }, ...inline(c.text)))), el("button", { type: "button", class: "btn btn-primary", onclick: check }, "Check my work"));
    return el("button", { type: "button", class: `step${guide.done.has(k) ? " done" : k === next ? " next" : ""}`, title: "Type it in the terminal, or click here to run it", onclick: () => { clicked = k; term.type(p.command); } }, el("span", {}, p.command), el("i", {}, guide.done.has(k) ? "✔" : "run"));
  }), el("div", { class: "guide-end" }, el("button", { type: "button", class: "btn btn-sm", onclick: () => begin(guide.title, guide.text) }, "Start this from the beginning"), el("button", { type: "button", class: "btn btn-sm", onclick: () => { guide = null; drawGuide(); save(); } }, "Close the guide")));
  box.scrollTop = at;
  const button = box.querySelector(".step.next");
  if (button && (button.offsetTop + button.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = button.offsetTop - box.clientHeight / 2;
}
async function check() {
  await flush();
  const cwd = `${HOME}/${guide.dir}`;
  for (const c of guide.checks) c.result = (await shell.exists(cwd)) && (await shell.bash.exec(c.command, { cwd, env: { ...shell.env, PWD: cwd }, replaceEnv: true, rawScript: true }).catch(() => ({ exitCode: 1 }))).exitCode === 0;
  drawGuide();
  const good = guide.checks.every((c) => c.result);
  toast(good ? "All done. Well done!" : "Not everything yet: see the marks.", good ? "ok" : "warn");
}
/** Prepares the folder of a guide: the commands with "!" run quietly, their commits get times of the past days */
async function begin(title, text) {
  const g = parseGuide(title, text), dir = `${HOME}/${g.dir}`;
  await flush();
  if (await shell.exists(dir) && (await shell.fs.readdir(dir)).length && !(await modal({ title: `Load “${title}”?`, html: `<p>It uses the folder <code>~/${g.dir}</code>, which is there already. What is in it will be deleted.</p>`, actions: [{ label: "Cancel", value: false }, { label: "Load it", value: true, primary: true }] }))) return false;
  for (const p of [...files.keys()]) if (p.startsWith(dir + "/")) shut(p);
  if (await shell.exists(dir)) await shell.fs.rm(dir, { recursive: true, force: true });
  await shell.fs.mkdir(dir, { recursive: true });
  shell.cwd = dir; shell.env.PWD = dir;
  if (g.prepare.length || !/git config --global/.test(text)) for (const [k, v] of [["user.name", "Student"], ["user.email", "student@example.com"]]) if (!(await shell.query(["config", k])).stdout.trim() && !shell.defaults[k]) await shell.run(`git config --global ${k} "${v}"`);
  let time = Math.floor(Date.now() / 1000) - 3 * 86400;
  const zone = -new Date().getTimezoneOffset(), tz = `${zone < 0 ? "-" : "+"}${String(Math.floor(Math.abs(zone) / 60)).padStart(2, "0")}${String(Math.abs(zone) % 60).padStart(2, "0")}`;
  for (const line of g.prepare) {
    shell.env.GIT_AUTHOR_DATE = shell.env.GIT_COMMITTER_DATE = `${time} ${tz}`;
    time += 1500 + Math.floor(Math.random() * 2400);
    const r = await shell.run(line);
    if (r.exitCode && !/^\s*(git merge|git rebase|git cherry-pick)/.test(line)) console.warn(`guide: ${line}\n${r.stdout}${r.stderr}`);
  }
  delete shell.env.GIT_AUTHOR_DATE; delete shell.env.GIT_COMMITTER_DATE;
  guide = g; picked = looking = null; chosen = "";
  await refresh();
  term.print(el("span", { class: "t-say" }, `${title}: this happens in the folder ~/${g.dir}. Follow the guide on the right: type its commands here, or click them.`));
  term.show();
  show("guide"); drawGuide();
  $("guide").scrollTop = 0;
  term.focus();
  return true;
}
const loadExample = (ex) => begin(ex.title, ex.guide || ex.code || Object.values(ex.files || {})[0] || "");

function welcome() {
  const c = (t) => el("code", {}, t);
  return [el("h2", {}, "A terminal with Git"),
    el("p", {}, "Type Git commands on the left. Your repositories are real: they have the same objects, hashes and messages as on any computer, but they live in this browser."),
    el("p", { "data-foct-examples": "" }, el("b", {}, "Examples"), " (above) has guided exercises, from the first commit to rebase, with commands to click or type."),
    el("p", {}, "To start on your own: ", c("git config --global user.name \"Your Name\""), ", ", c("git config --global user.email you@example.com"), ", then ", c("mkdir project"), ", ", c("cd project"), ", ", c("git init"), "."),
    el("p", {}, c("nano notes.txt"), " opens a file in the editor here; ", c("ls"), ", ", c("cat"), ", ", c("mkdir"), ", ", c("rm"), ", ", c("echo \"text\" > file"), " and the other usual commands work too. The key ", el("kbd", {}, "Tab"), " completes names, ", el("kbd", {}, "↑"), " brings back earlier commands.")];
}
const HELP = `<ul style="padding-left:18px;line-height:1.7;margin:0">
  <li><b>History</b> draws every commit of the repository in the terminal's folder. Green names are branches, the filled one is where you are (<code>HEAD</code>); red ones are branches of the server as you last saw them. Pale commits were left behind by <code>reset</code>, <code>rebase</code> or <code>--amend</code>: <code>git reflog</code> still finds them.</li>
  <li><b>Files</b> compares the three places of a file: the working folder, the staging area and the last commit. A click shows that version.</li>
  <li><b>Editor</b> writes into the file while you type. For a conflict: open the file, keep the right lines, delete <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code>, <code>=======</code> and <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code>, then <code>git add</code> and <code>git commit</code>.</li>
  <li><b>A server</b> is part of the lab, for <code>clone</code>, <code>push</code>, <code>fetch</code> and <code>pull</code>: any address such as <code>https://github.com/foct/notes.git</code> leads to it, the first <code>git push -u origin main</code> makes the repository there. Nothing leaves this computer.</li>
  <li><code>git commit</code> without <code>-m</code>, <code>git rebase -i</code> and <code>git tag -a</code> open a window for the text. <code>git help</code> lists the commands, <code>git commit --help</code> the options of one.</li>
  <li>Everything is kept in this browser. <b>Download the folder with its .git</b> gives a .zip that Git on any computer understands.</li></ul>`;

/** The window for a commit message or the list of git rebase -i */
function message(title, text) {
  const box = el("textarea", { class: "message-box", spellcheck: false, value: text, onkeydown: (e) => { if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); box.closest(".foct-modal").querySelector(".btn-primary").click(); } } });
  setTimeout(() => { box.setSelectionRange(0, 0); box.scrollTop = 0; });
  return modal({ title, body: box, actions: [{ label: "Cancel", value: null }, { label: "Save and close", value: () => box.value, primary: true }] }).then((v) => v ?? null);
}

// ---------------------------------------------------------------- menu
async function zip() {
  const top = here.top || shell.cwd, name = top === HOME ? "home" : top.split("/").pop().replace(/\.git$/, ""), list = [];
  await flush();
  for (const p of shell.fs.getAllPaths()) if (p.startsWith(top + "/") && !(await shell.fs.stat(p)).isDirectory) list.push({ name: `${name}/${p.slice(top.length + 1)}`, data: await shell.fs.readFileBuffer(p) });
  if (!list.length) { toast("This folder is empty."); return; }
  downloadBlob(`${name}.zip`, makeZip(list));
  toast(`${name}.zip has the files and the whole history (.git).`);
}
async function openZip() {
  for (const f of await pickFiles({ accept: ".zip", multiple: false })) {
    try {
      const list = (await unzip(new Uint8Array(await f.file.arrayBuffer()))).filter((x) => !x.name.endsWith("/")), roots = new Set(list.map((x) => x.name.split("/")[0])), one = roots.size === 1 && list.every((x) => x.name.includes("/"));
      let name = (one ? [...roots][0] : f.name.replace(/\.zip$/i, "")).replace(/[^\w.-]+/g, "-") || "folder", n = 2;
      const base = name;
      while (await shell.exists(`${HOME}/${name}`)) name = `${base}-${n++}`;
      for (const x of list) { const p = `${HOME}/${name}/${one ? x.name.split("/").slice(1).join("/") : x.name}`; await shell.fs.mkdir(p.replace(/\/[^/]*$/, ""), { recursive: true }); await shell.fs.writeFile(p, x.data); }
      await windowsLines(`${HOME}/${name}`);
      await term.type(`cd ~/${name}`);
      toast(`${f.name} is in ~/${name} now.`);
    } catch (e) { toast(`${f.name}: ${e.message}`, "bad", 6000); }
  }
}
/** Git on Windows writes the lines of its files with CR LF and keeps them with LF: here they are as they are kept. */
async function windowsLines(top) {
  const repo = await shell.exists(`${top}/.git`) && await shell.open(top);
  if (!repo) return;
  for (const m of (await shell.query(["ls-files", "-s"], top)).stdout.matchAll(/^\d+ ([\da-f]+) 0\t(.*)$/gm)) {
    const p = `${top}/${m[2]}`, text = await shell.exists(p) ? await shell.text(p) : "";
    if (text.includes("\r\n") && !text.includes("\0") && !(await api.readBlobText(repo, m[1])).includes("\r\n")) await shell.fs.writeFile(p, text.replace(/\r\n/g, "\n"));
  }
}
async function reportText() {
  const out = ["FoCT Virtual Labs - Git Lab", new Date().toLocaleString(), ""];
  for (const r of await shell.repositories()) {
    const q = async (...a) => (await shell.query(a, r)).stdout.trimEnd();
    out.push("=".repeat(70), shell.short(r), "=".repeat(70), await q("log", "--graph", "--all", "--decorate", "--date=iso", "--format=%h %ad %an%d %s") || "(no commits)", "");
    if (r.startsWith(SERVER)) continue;
    out.push(await q("status"), "");
    for (const f of (await q("ls-files", "-c", "-o", "--exclude-standard")).split("\n").filter(Boolean)) if (await shell.exists(`${r}/${f}`)) out.push(`--- ${f}`, clip(await shell.text(`${r}/${f}`)).trimEnd(), "");
  }
  out.push("=".repeat(70), "What was typed in the terminal", "=".repeat(70));
  for (const [line, text, code] of log) out.push(`$ ${line}`, ...(text.trim() ? [text.trimEnd()] : []), ...(code ? [`(exit code ${code})`] : []));
  return out.join("\n") + "\n";
}
async function empty() {
  if (!(await modal({ title: "Start with an empty home folder?", html: "<p>All repositories and files of this lab are deleted, also those on its server.</p>", actions: [{ label: "Cancel", value: false }, { label: "Delete everything", value: true, danger: true }] }))) return;
  for (const p of [...files.keys()]) shut(p);
  await shell.reset();
  guide = picked = looking = null; chosen = ""; log = [];
  term.clear(); term.history.length = 0; term.at = 0;
  drawGuide();
  await refresh();
  term.show();
}

function heightSplit() {
  const bar = $("hsplit"), top = $("top"), right = document.querySelector(".right"), set = (p) => { top.style.flexBasis = `${Math.min(82, Math.max(12, p))}%`; };
  const saved = store.get(HSPLIT, null);
  if (saved) set(saved);
  let drag = false;
  bar.onpointerdown = (e) => { drag = true; bar.classList.add("drag"); bar.setPointerCapture(e.pointerId); };
  bar.onpointermove = (e) => { if (!drag) return; const r = right.getBoundingClientRect(), p = ((e.clientY - r.top) / r.height) * 100; set(p); store.set(HSPLIT, Math.round(p)); };
  bar.onpointerup = () => { drag = false; bar.classList.remove("drag"); };
  bar.onkeydown = (e) => { const by = { ArrowUp: -4, ArrowDown: 4 }[e.key]; if (by) { const p = (parseFloat(top.style.flexBasis) || 46) + by; set(p); store.set(HSPLIT, Math.round(p)); } };
}

async function boot() {
  const saved = store.get(STATE, null);
  monaco = await loadMonaco();
  editor = makeEditor(monaco, $("editor"), { fontSize: 14, minimap: { enabled: false } });
  shell = new Shell({ edit, message, files: () => show("files") });
  if (saved?.computer) await shell.load(saved.computer); else await shell.reset();
  show = panes((name) => { if (name === "inside") inside(); if (name === "commit") commit(); if (name === "editor") editor.focus(); });
  term = new Terminal($("terminal"), { prompt: promptParts, run, complete, stop: () => stop?.() });
  if (saved) {
    log = saved.log || []; term.history = saved.commands || []; term.at = term.history.length; chosen = saved.chosen || "";
    if (saved.guide && !examOn()) { guide = parseGuide(saved.guide.title, saved.guide.text); guide.dir = saved.guide.dir; guide.done = new Set(saved.guide.done); }
    for (const [line, text] of log.slice(-60)) { term.print([el("span", { class: "t-prompt" }, "$ "), el("span", { class: "t-in" }, line)]).classList.add("t-old"); if (text.trim()) { term.output(line, text); term.out.lastChild.classList.add("t-old"); } }
    for (const p of saved.open || []) if (await shell.exists(p)) await edit(p, false);
    if (saved.current && files.has(saved.current)) current = saved.current;
  }
  openFiles();
  $("btnClear").onclick = () => { term.clear(); term.focus(); };
  $("btnStop").onclick = () => term.interrupt();
  $("repo").onchange = () => { chosen = $("repo").value; picked = null; graph(); save(); };
  $("lost").onchange = graph;
  examplesMenu({ lab: "git", groups: [["Guided", EXAMPLES.filter((e) => !e.exercise)], ["Exercises that are checked", EXAMPLES.filter((e) => e.exercise)]], load: loadExample, commands: { zip, unzip: openZip, report: async () => downloadBlob("git-report.txt", new Blob([await reportText()], { type: "text/plain" })), reset: empty, help: () => modal({ title: "Git lab: quick help", html: HELP }) } });
  splitter(SPLIT); heightSplit();
  drawGuide();
  await refresh();
  term.show(); term.focus();
  setChip("ok", "Git ready");
  addEventListener("pagehide", () => { if (unsaved || [...files.values()].some((f) => f.dirty)) flush().then(() => save(true)); });
  const tried = tryExample("git");
  if (tried) loadExample(tried);
}
boot().catch((e) => { console.error(e); status("Could not start: " + (e.message || e)); setChip("bad", "Git did not start"); });
