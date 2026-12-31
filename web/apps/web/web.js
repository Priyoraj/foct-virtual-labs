// FoCT Virtual Labs - Web Programming: HTML, CSS and JavaScript with a live page, and PHP with databases. The files of the
// site are the editor's tabs; site.js answers for them like a web server.
import { toast, modal, prompt, saveToDisk, pickFiles, downloadBlob, makeZip, escapeHtml, tryExample } from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { $, el, store, loadMonaco, makeEditor, panes, splitter, examplesMenu, keys, mayReplace, replaceTabs, setChip, status } from "/assets/js/lab.js";
import { EXAMPLES } from "./examples.js";
import { Site, HOST, extension } from "./site.js";

const TABS = "foct.web.tabs", STATE = "foct.web.site";
const EXT = /\.(html?|css|m?js|php|inc|json|xml|txt|csv|svg|sql|md)$/i;
const LANGUAGE = { html: "html", htm: "html", css: "css", js: "javascript", mjs: "javascript", php: "php", inc: "php", json: "json", xml: "xml", svg: "xml", sql: "sql", md: "markdown" };
const TEMPLATE = {
  html: (n) => `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${n}</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n\n  <h1>${n}</h1>\n\n  <script src="script.js"></script>\n</body>\n</html>\n`,
  css: () => "body {\n  font-family: sans-serif;\n}\n", js: () => "", php: () => "<?php\n\n?>\n",
};
const START = { "index.html": TEMPLATE.html("My page"), "style.css": "body {\n  font-family: sans-serif;\n  margin: 2em;\n}\n\nh1 {\n  color: darkblue;\n}\n", "script.js": 'console.log("Hello from script.js");\n' };

let monaco, editor, tabs, site, show;
let frame = null, frameId = "", now = null;         // the page that is shown: { url, method, type, body, name, php }
const past = [], future = [];
let assets = new Map();                                 // pictures and other files that are no text: name -> bytes

// ---------------------------------------------------------------- what stays in this browser: databases, pictures
const db = {
  open: null,
  get() {
    return (this.open ||= new Promise((resolve, reject) => {
      const r = indexedDB.open("foct-web", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("files"); r.result.createObjectStore("assets"); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.open = null; }; resolve(r.result); };
      r.onerror = () => reject(r.error);
    }));
  },
  async all(name) {
    try {
      const s = (await this.get()).transaction(name).objectStore(name), out = new Map();
      await new Promise((ok, no) => { const c = s.openCursor(); c.onsuccess = () => { const x = c.result; if (!x) return ok(); out.set(x.key, x.value); x.continue(); }; c.onerror = no; });
      return out;
    } catch { return new Map(); }
  },
  async put(name, entries) {                             // [[key, bytes or null]]
    try { const s = (await this.get()).transaction(name, "readwrite", { durability: "strict" }).objectStore(name); for (const [k, v] of entries) if (v) s.put(v, k); else s.delete(k); } catch { /* private window */ }
  },
};
const saveSite = () => store.set(STATE, { cookies: [...site.cookies], local: site.localStorage });

// ---------------------------------------------------------------- the console
let problems = 0;
function row(kind, text, where = null) {
  const con = $("con"), stick = con.scrollHeight - con.scrollTop - con.clientHeight < 40;
  con.querySelector(".empty")?.remove();
  const r = el("div", { class: `row ${kind}` }, el("span", { class: "t" }, text));
  if (where) r.append(el("button", { type: "button", class: "where", title: "Go to this line", onclick: () => goTo(where.file, where.line, where.col) }, `${where.file}:${where.line}`));
  con.append(r);
  while (con.childElementCount > 1000) con.firstElementChild.remove();
  if (stick) con.scrollTop = con.scrollHeight;
  if (kind === "error") { problems++; $("logBadge").hidden = false; $("logBadge").textContent = problems; }
  return r;
}
function clearConsole() {
  $("con").replaceChildren(el("div", { class: "empty" }, "What the page writes with console.log(), errors, and the requests to the server appear here."));
  problems = 0;
  $("logBadge").hidden = true;
  for (const t of tabs.tabs) monaco.editor.setModelMarkers(t.model, "foct", []);
}
function mark(file, line, col, message, warning = false) {
  const t = tabs.find(file), n = t && Math.min(Math.max(1, line), t.model.getLineCount());
  if (!t) return;
  const old = monaco.editor.getModelMarkers({ owner: "foct", resource: t.model.uri }), word = col && t.model.getWordAtPosition({ lineNumber: n, column: col });
  monaco.editor.setModelMarkers(t.model, "foct", [...old, { severity: warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error, message, startLineNumber: n, startColumn: word?.startColumn || t.model.getLineFirstNonWhitespaceColumn(n) || 1, endLineNumber: n, endColumn: word?.endColumn || t.model.getLineMaxColumn(n) }]);
}
function goTo(file, line, col = 1) {
  const t = tabs.find(file);
  if (!t) return;
  tabs.activate(t);
  editor.revealLineInCenter(line);
  editor.setPosition({ lineNumber: line, column: col || 1 });
  editor.focus();
}

/** PHP writes its errors into the page: they come to the console and the editor as well. */
function phpErrors(html) {
  const text = html.replace(/<\/?(b|br|i)\s*\/?>/gi, "").replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const m of text.matchAll(/(Warning|Notice|Deprecated|Fatal error|Parse error|Recoverable fatal error): {1,2}([\s\S]*?) in (?:\/www\/)?([\w.\- /]+?)(?::(\d+)| on line (\d+))/g)) {
    const file = m[3].split("/").pop(), line = +(m[4] || m[5]), message = `${m[1]}: ${m[2].replace(/^Uncaught /, "").split("\n")[0].replace(/\/www\//g, "")}`, soft = /Warning|Notice|Deprecated/.test(m[1]);
    row(soft ? "warn" : "error", message, { file, line });
    mark(file, line, 0, message, soft);
  }
}

// ---------------------------------------------------------------- the page
let turn = 0, liveTimer = 0;
async function open(q, { history = "push", scroll = 0, quiet = false } = {}) {
  const mine = ++turn;
  clearTimeout(liveTimer);
  if (!quiet) { clearConsole(); status("Loading…"); }
  tabs.saveNow();
  let a;
  try { a = await site.answer(q); } catch (e) { row("error", String(e.message || e)); status("The page could not be loaded"); return; }
  if (mine !== turn) return;
  if (a.outside) return outside(a.outside);
  const php = !!a.php;
  if (php) phpErrors(new TextDecoder().decode(a.body));
  frameId = `${Date.now()}.${mine}`;
  const html = await site.page(a, frameId, scroll);
  if (mine !== turn) return;
  if (history === "push" && now && (now.url !== a.url || now.method === "POST")) { past.push(now); future.length = 0; }
  now = { url: a.url, method: a.url === q.url ? q.method : "GET", type: q.type, body: a.url === q.url ? q.body : null, name: a.name, php: php || q.method === "POST" };
  const f = el("iframe", { title: "The page", sandbox: "allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads", allow: "geolocation; clipboard-write; fullscreen; autoplay" });
  f.srcdoc = html;
  $("stage").replaceChildren(f);
  frame = f;
  size();
  const u = new URL(a.url);
  if (document.activeElement !== $("path")) $("path").value = decodeURIComponent(u.pathname.slice(1) || a.name) + u.search;
  $("btnBack").disabled = !past.length;
  $("btnForward").disabled = !future.length;
  if (!quiet) status(`${a.name || u.pathname}: ${a.status} ${a.text}`);
  saveSite();
}
const reload = (options) => now && open({ url: now.url, method: now.method || "GET", type: now.type, body: now.body?.slice(0) }, { history: "none", ...options });

function outside(address) {
  row("info", `Leaves the site: ${address}`);
  if (document.documentElement.hasAttribute("data-foct-exam")) return;
  const w = window.open(address, "_blank", "noopener");
  void w;
}

function run() {
  const t = tabs.active, ext = extension(t.name);
  if (ext === "sql") { show("database"); $("dbSql").value = t.model.getValue(); return runSql(); }
  if (show.now !== "page" && show.now !== "console") show("page");
  if (/^(html?|php)$/.test(ext)) {
    const url = `${HOST}/${encodeURIComponent(t.name)}`;
    if (now && now.method !== "POST" && new URL(now.url).pathname === new URL(url).pathname) return reload();
    return open({ url, method: "GET" });
  }
  if (now) return reload();
  const first = tabs.find("index.html") || tabs.find("index.php") || tabs.tabs.find((x) => /\.(html?|php)$/i.test(x.name));
  if (first) return open({ url: `${HOST}/${encodeURIComponent(first.name)}`, method: "GET" });
  if (/^m?js$/.test(ext)) {                              // a script without a page: run it in an empty one
    show("console");
    return openText(`<!DOCTYPE html>\n<title>${escapeHtml(t.name)}</title>\n<script src="${escapeHtml(t.name)}"><\/script>`);
  }
  toast("Make a page first: + and a name such as index.html.", "bad");
}
async function openText(html) {
  clearConsole();
  frameId = `${Date.now()}.${++turn}`;
  const f = el("iframe", { title: "The page", sandbox: "allow-scripts allow-modals" });
  f.srcdoc = await site.page({ url: HOST + "/", name: "page", headers: [], body: new TextEncoder().encode(html) }, frameId);
  $("stage").replaceChildren(f);
  frame = f;
}

function changed(tab) {
  clearTimeout(liveTimer);
  if (!$("live").checked || !now || now.php || now.method === "POST" || !/\.(html?|css|svg)$/i.test(tab.name)) return;
  const all = [...projectFiles().values()].map((f) => (typeof f.data === "string" && /\.(html?|m?js)$/i.test(f.name) ? f.data : "")).join("\n");
  if (/\b(alert|prompt|confirm|print)\s*\(/.test(all)) return;            // they would ask at every key
  liveTimer = setTimeout(() => reload({ quiet: true, scroll: frame?.foctScroll || 0 }), 500);
}

window.addEventListener("message", async (e) => {
  if (!frame || e.source !== frame.contentWindow || !e.data || e.data.foct !== frameId) return;
  const m = e.data;
  switch (m.op) {
    case "log": return void row(m.kind, m.text);
    case "table": {
      const r = row("log", "");
      r.querySelector(".t").append(grid(m.head, m.rows));
      return;
    }
    case "clear": return clearConsole();
    case "error": row("error", m.message, m.line ? m : null); return mark(m.file, m.line, m.col, m.message);
    case "title": $("pageTitle").textContent = m.title || ""; return;
    case "scroll": frame.foctScroll = m.y; return;
    case "hash": if (now) now.url = now.url.split("#")[0] + m.hash; return;
    case "cookie": site.setCookie(m.text); return saveSite();
    case "storage": site[m.kind] = m.data; return saveSite();
    case "run": return run();
    case "history": return travel(m.by);
    case "go":
      if (m.outside) return outside(m.url);
      return open({ url: m.url, method: m.method || "GET", type: m.type, body: m.body, fields: m.fields, referer: now?.url }, { history: m.replace ? "none" : "push" });
    case "request": {
      const from = frame, a = await site.answer({ url: m.url, method: m.method, type: m.type, body: m.body, referer: now?.url, headers: { "X-Requested-With": "XMLHttpRequest" } });
      if (a.php) phpErrors(new TextDecoder().decode(a.body));
      saveSite();
      const body = a.body.slice().buffer;
      from.contentWindow?.postMessage({ foct: m.foct, op: "answer", n: m.n, status: a.status, text: a.text, headers: a.headers, url: a.url, body }, "*", [body]);
    }
  }
});

function travel(by) {
  const [from, to] = by < 0 ? [past, future] : [future, past];
  let q = null;
  for (let i = Math.abs(by); i && from.length; i--) { if (q || now) to.push(q || now); q = from.pop(); }
  if (q) { now = null; open({ url: q.url, method: q.method || "GET", type: q.type, body: q.body?.slice(0) }, { history: "none" }); }
}

function size() {
  const w = +$("size").value;
  $("stage").classList.toggle("sized", !!w);
  if (frame) frame.style.width = w ? `${w}px` : "";
}

// ---------------------------------------------------------------- the files of the site
function projectFiles() {
  const all = new Map();
  for (const [name, data] of assets) all.set(name, { name, data });
  for (const t of tabs.tabs) all.set(t.name, { name: t.name, data: t.model.getValue() });
  return all;
}

async function openFiles(list) {
  for (const f of list) {
    if (EXT.test(f.name) && f.file.size < 3e6 && !new Uint8Array(await f.file.slice(0, 4096).arrayBuffer()).includes(0)) { tabs.add(f.name, await f.file.text(), { handle: f.handle }); continue; }
    if (f.file.size > 20e6) { toast(`${f.name} is too large (over 20 MB).`, "bad"); continue; }
    const name = f.name.replace(/[^\w.\- ]+/g, "_"), data = new Uint8Array(await f.file.arrayBuffer());
    assets.set(name, data);
    db.put("assets", [[name, data]]);
    toast(`${name} belongs to the site now: <img src="${name}">`);
  }
  showFiles();
}

const human = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
function showFiles() {
  const button = (text, title, onclick) => el("button", { type: "button", class: "btn btn-sm", title, onclick }, text);
  const line = (name, data, ...b) => el("li", {}, el("span", { class: "nm" }, name), el("span", { class: "sz" }, human(data.length)), ...b);
  $("assetList").replaceChildren(...(assets.size ? [...assets].map(([n, d]) => line(n, d, button("Remove", "Take it out of the site", () => { assets.delete(n); db.put("assets", [[n, null]]); showFiles(); })))
    : [el("li", { class: "empty" }, "None yet: use Open. The lab has mountains.svg, sea.svg, forest.svg, city.svg and flower.svg.")]));
  const written = [...site.written].filter(([p]) => p.startsWith("/www/"));
  $("filesBadge").hidden = !written.length;
  $("filesBadge").textContent = written.length;
  $("writtenList").replaceChildren(...(written.length ? written.map(([p, d]) => {
    const name = p.slice(5), text = d.length < 2e6 && !d.subarray(0, 4096).includes(0);
    return line(name, d, ...(text ? [button("Open", "Open in the editor", () => tabs.add(name.split("/").pop(), new TextDecoder().decode(d)))] : []), button("Download", "Save to this computer", () => downloadBlob(name.split("/").pop(), new Blob([d]))),
      button("Delete", "Delete it", () => { site.written.delete(p); db.put("files", [[p, null]]); site.php.stop(); showFiles(); }));
  }) : [el("li", { class: "empty" }, "None yet.")]));
}

async function save(saveAs = false) {
  const t = tabs.active, r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "File of a web site" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
function zip() {
  downloadBlob("website.zip", makeZip([...projectFiles().values()].map((f) => ({ name: f.name, data: f.data }))));
  for (const t of tabs.tabs) t.saved = t.model.getValue();
  tabs.render();
  tabs.saveNow();
}
async function reset() {
  const ok = await modal({ title: "Reset the site?", html: "<p>This deletes the site's cookies, sessions, localStorage, databases, and the files that PHP scripts wrote. Your own files stay.</p>", actions: [{ label: "Cancel", value: false }, { label: "Reset", value: true, danger: true }] });
  if (!ok) return;
  site.cookies.clear();
  site.localStorage = {};
  site.sessionStorage = {};
  await db.put("files", [...site.written.keys()].map((k) => [k, null]));
  site.written.clear();
  site.php.stop();
  saveSite();
  showFiles();
  if (show.now === "database") listDatabases();
  toast("The site starts from zero.");
}

// ---------------------------------------------------------------- databases
const grid = (head, rows) => el("table", { class: "grid-table" }, el("thead", {}, el("tr", {}, head.map((h) => el("th", {}, h)))), el("tbody", {}, rows.map((r) => el("tr", {}, r.map((v) => (v === null ? el("td", {}, el("span", { class: "null" }, "NULL")) : el("td", {}, v)))))));
let databases = [];
async function listDatabases(choose) {
  setChip("warn", site.php.ready ? "PHP 8.4 ready" : "Starting PHP…");
  try { databases = await site.admin("list"); setChip("ok", "PHP 8.4 ready"); } catch (e) { setChip("bad", "PHP failed"); $("dbOut").replaceChildren(el("p", { class: "err" }, e.message)); return; }
  const old = choose || $("dbSelect").value;
  $("dbSelect").replaceChildren(...databases.map((d) => el("option", { value: d.id }, d.id.replace(/^mysql:/, "").replace(/^sqlite:/, "SQLite: "))));
  if (databases.some((d) => d.id === old)) $("dbSelect").value = old;
  $("dbList").replaceChildren(...(databases.length ? databases.flatMap((d) => [el("h4", {}, d.id.replace(":", ": ")), ...(d.tables.length ? d.tables.map((t) => el("button", { type: "button", title: t.columns.map((c) => c.join(" ")).join("\n"), onclick: () => { $("dbSelect").value = d.id; $("dbSql").value = `SELECT * FROM ${t.name};`; runSql(); } }, t.name, el("span", { class: "n" }, t.count))) : [el("div", { class: "hint" }, "no tables yet")])])
    : [el("p", { class: "hint" }, "No database yet. New makes one for MySQL; a PHP program makes the one that it connects to.")]));
}
async function runSql() {
  const sql = $("dbSql").value.trim();
  if (!sql) return;
  if (!$("dbSelect").value) { await listDatabases(); if (!$("dbSelect").value) { await newDatabase("test"); } }
  const out = $("dbOut");
  try {
    const r = await site.admin("sql", { db: $("dbSelect").value, sql });
    out.replaceChildren(...(r.results || []).flatMap((x) => (x.head ? [grid(x.head, x.rows), el("p", { class: "ok" }, `${x.rows.length} row(s)${x.rows.length === 500 ? " (the first 500)" : ""}`)] : [el("p", { class: "ok" }, x.info)])), ...(r.error ? [el("p", { class: "err" }, r.error)] : []));
    await listDatabases(r.db);
  } catch (e) { out.replaceChildren(el("p", { class: "err" }, e.message)); }
}
async function newDatabase(name) {
  name ||= await prompt("New MySQL database", "college", "Name");
  if (!name) return;
  if (!/^[\w$-]{1,40}$/.test(name)) return toast("Use letters, digits and _ for the name.", "bad");
  const r = await site.admin("sql", { db: `mysql:${name}`, sql: `CREATE DATABASE IF NOT EXISTS ${name}; USE ${name}` }).catch((e) => ({ error: e.message }));
  if (r.error) toast(r.error, "bad");
  await listDatabases(`mysql:${name.toLowerCase()}`);
}

// ---------------------------------------------------------------- examples and help
async function loadExample(ex) {
  const files = ex.files || {};
  if (!Object.keys(files).length || !(await mayReplace(tabs, ex.title, files))) return;
  now = null;
  past.length = future.length = 0;
  replaceTabs(tabs, files);
  editor.setPosition({ lineNumber: 1, column: 1 });
  show("page");
  const first = Object.keys(files).find((n) => n === ex.open) || Object.keys(files).find((n) => /^index\./.test(n)) || Object.keys(files).find((n) => /\.(html?|php)$/i.test(n));
  if (first) open({ url: `${HOST}/${encodeURIComponent(first)}`, method: "GET" });
  toast(`Loaded example “${ex.title}”.`);
}

function help() {
  modal({ title: "Web Programming: help", html: `<ul style="padding-left:18px;line-height:1.7;margin:0">
    <li>Each tab is a file of one web site: <code>index.html</code>, <code>style.css</code>, <code>script.js</code>, <code>login.php</code> &hellip; <b>+</b> (or <kbd>Alt</kbd>+<kbd>N</kbd>) makes a new one, a double-click renames it.
      Pages find the other files by their names, as on a web server: <code>&lt;script src="script.js"&gt;</code>, links, forms, <code>fetch("data.json")</code>. Folders do not count.</li>
    <li><b>Run</b> (<kbd>Ctrl</kbd>+<kbd>Enter</kbd> or <kbd>F5</kbd>) shows the page of the open tab. With <b>Live</b>, changes of HTML and CSS show while you type.</li>
    <li><b>Console</b> shows <code>console.log()</code>, errors with their line (click it), and the requests that reach the server. Its last line runs JavaScript in the page.</li>
    <li><b>Pictures:</b> <b>Open</b> them; then <code>&lt;img src="photo.jpg"&gt;</code> works. The lab has <code>mountains.svg</code>, <code>sea.svg</code>, <code>forest.svg</code>, <code>city.svg</code> and <code>flower.svg</code>.</li>
    <li><b>jQuery, Bootstrap, AngularJS, Vue and React</b> work without the internet: write the usual address, such as <code>https://code.jquery.com/jquery-3.7.1.min.js</code>. Other addresses need the internet.</li>
    <li><b>PHP 8.4</b> runs <code>.php</code> files: forms with <code>$_GET</code>, <code>$_POST</code> and <code>$_FILES</code>, sessions, cookies, files, <code>include</code>. <code>mail()</code> sends nothing.</li>
    <li><b>MySQL:</b> <code>mysqli_connect("localhost", "root", "", "college")</code> and <code>new PDO("mysql:host=localhost;dbname=college", "root", "")</code> work with any password; a database that is not there is made.
      The <b>Database</b> panel makes databases, runs SQL and shows the tables. Behind it is SQLite: stored procedures and triggers in MySQL's language do not work.</li>
    <li>Databases, cookies and your files stay in this browser until you <b>reset the site</b> (menu) or clear your lab data. Nothing is stored on the lab server. Save your files with <b>Save</b>, or all with <b>Download all files</b>.</li></ul>` });
}

// ---------------------------------------------------------------- start
async function boot() {
  const [m, files, pictures] = await Promise.all([loadMonaco(), db.all("files"), db.all("assets")]);
  monaco = m;
  assets = pictures;
  editor = makeEditor(monaco, $("editor"), { tabSize: 2 });
  show = panes((name) => { if (name === "database") listDatabases(); if (name === "files") showFiles(); });
  site = new Site({
    files: () => (tabs ? projectFiles() : new Map()),
    on: {
      changed(texts, all) {
        for (const [name, text] of texts) { const t = tabs.find(name); if (t && t.model.getValue() !== text) t.model.setValue(text); }
        db.put("files", all.filter(([p]) => !texts.some(([n]) => p === "/www/" + n)));
        showFiles();
      },
      log({ method, url, status: code, ms, fields }) {
        const r = row("net", "");
        r.querySelector(".t").append(el("b", {}, method), ` ${url} `, el("span", { class: code >= 400 ? "error" : "" }, code), ` ${ms} ms`, ...(fields?.length ? [`\n   ${fields.map(([k, v]) => `${k}=${/pass|pwd/i.test(k) ? "•".repeat(Math.min(8, v.length)) : v}`).join("   ")}`] : []));
      },
      php(state, error) { setChip({ busy: site.php.ready ? "ok" : "warn", ready: "ok", bad: "bad" }[state], state === "bad" ? "PHP stopped" : state === "ready" || site.php.ready ? "PHP 8.4 ready" : "Starting PHP…"); if (error) row("error", error); },
    },
  });
  site.written = files;
  const kept = store.get(STATE, {});
  site.cookies = new Map(kept.cookies || []);
  site.localStorage = kept.local || {};

  tabs = new EditorTabs({
    monaco, editor, bar: $("tabs"), key: TABS, language: (name) => LANGUAGE[extension(name)] || "plaintext", ext: ".html", exts: EXT, base: "index", tabSize: 2,
    template: (name) => (TEMPLATE[extension(name)] || (() => ""))(name.replace(/\.\w+$/, "")), onChange: () => {},
  });
  const first = Object.values(EXAMPLES)[0], had = store.get(TABS, null)?.tabs?.length;
  tabs.restore((first?.files || START)["index.html"]);
  if (!had) for (const [n, t] of Object.entries(first?.files || START)) if (n !== "index.html") tabs.add(n, t, { activate: false });
  editor.onDidChangeModelContent(() => changed(tabs.active));

  clearConsole();
  keys({ monaco, editor, run, save, open: async () => openFiles(await pickFiles({ accept: ".html,.htm,.css,.js,.mjs,.php,.json,.xml,.txt,.csv,.svg,.sql,.png,.jpg,.jpeg,.gif,.webp,.ico,.mp3,.wav,.mp4,.webm,.pdf,.woff2", multiple: true })) });
  $("btnRun").onclick = run;
  $("btnNew").onclick = () => tabs.newTab();
  $("btnSave").onclick = () => save();
  $("btnOpen").onclick = async () => openFiles(await pickFiles({ accept: ".html,.htm,.css,.js,.mjs,.php,.json,.xml,.txt,.csv,.svg,.sql,.png,.jpg,.jpeg,.gif,.webp,.ico,.mp3,.wav,.mp4,.webm,.pdf,.woff2", multiple: true }));
  $("btnBack").onclick = () => travel(-1);
  $("btnForward").onclick = () => travel(1);
  $("btnReload").onclick = () => (now ? reload() : run());
  $("size").onchange = size;
  $("btnBig").onclick = () => { const big = $("right").classList.toggle("big"); $("btnBig").textContent = big ? "Normal size" : "Enlarge"; };
  $("address").onsubmit = (e) => { e.preventDefault(); open({ url: new URL($("path").value.replace(/^(https?:\/\/)?localhost\/?/i, "").replace(/^\/+/, "") || "/", HOST + "/").href, method: "GET" }); $("path").blur(); };
  $("evalForm").onsubmit = (e) => { e.preventDefault(); const code = $("evalText").value.trim(); if (!code || !frame) return; row("in", "› " + code); $("evalText").value = ""; frame.contentWindow.postMessage({ foct: frameId, op: "eval", code }, "*"); };
  $("dbRun").onclick = runSql;
  $("dbNew").onclick = () => newDatabase();
  $("dbSql").addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); e.stopPropagation(); runSql(); } });
  examplesMenu({ lab: "web", groups: groups(), load: loadExample, commands: { zip, reset, help } });
  splitter("foct.web.split");
  showFiles();
  const area = document.querySelector(".left");
  area.addEventListener("dragover", (e) => e.preventDefault());
  area.addEventListener("drop", (e) => { e.preventDefault(); openFiles([...e.dataTransfer.files].map((f) => ({ name: f.name, file: f }))); });
  $("stage").append(el("div", { class: "placeholder" }, "Press Run to see the page."));
  editor.focus();
  if (tabs.tabs.some((t) => /\.php$/i.test(t.name))) site.php.start();
  const tried = tryExample("web");
  if (tried) loadExample(tried); else run();
}

/** The examples by their kind: "PHP: sessions" stands under PHP. */
function groups() {
  const by = new Map();
  for (const [title, ex] of Object.entries(EXAMPLES)) { const g = title.split(":")[0]; if (!by.has(g)) by.set(g, []); by.get(g).push({ title, ...ex }); }
  return [...by];
}

boot().catch((e) => { console.error(e); status("Could not start: " + (e.message || e)); });
