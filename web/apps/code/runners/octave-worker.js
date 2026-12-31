// GNU Octave (WebAssembly) in a worker: one interpreter that keeps its variables. The page sends the program, then every
// line typed at the >> prompt. Octave's side of it is octave-lab.m; both talk through the device /dev/foct.
import { OutputBatcher, StdinSource } from "./stdin.js";
import { unfinished, fromTexinfo, namesIn } from "./octave-text.js";
import { fft, delaunay, linearProgram } from "./octave-math.js";
import { imageWord } from "./octave-image.js";
import { startFull, startSmall, unpack } from "./octave-engines.js";

const WORK = "/work", enc = new TextEncoder(), dec = new TextDecoder();
const post = (m, transfer) => postMessage(m, transfer || []);
const batch = new OutputBatcher(post);
let E = null, starting = null, stdin = null, typedLine = null, turn = 0;
let packages = [];                                                                  // { name, version, depends, title, functions }
const loaded = new Set();
let python = null;

// ---- what Octave prints
const bytes = { stdout: [], stderr: [] }, text = { stdout: new TextDecoder(), stderr: new TextDecoder() };
function flush(stream) {
  const b = bytes[stream];
  if (!b.length) return;
  batch.push(stream, text[stream].decode(new Uint8Array(b), { stream: true }));
  b.length = 0;
}
const put = (stream) => (c) => { if (c === null) return; bytes[stream].push(c & 255); if (c === 10 || bytes[stream].length > 4000) { flush(stream === "stdout" ? "stderr" : "stdout"); flush(stream); batch.tick(); } };
const flushAll = () => { flush("stdout"); flush("stderr"); batch.flush(); };

// ---- what Octave reads: a line at a time from the console (or the Input tab)
let line = null, at = 0;
const readChar = () => {
  if (line && at < line.length) return line[at++];
  if (line !== null) { line = null; return null; }                                   // the end of a line ends a read; undefined: end of input
  flushAll();
  line = stdin ? stdin.readSync() : null;
  at = 0;
  return line === null ? null : line[at++];
};

// ---- messages from octave-lab.m: one line each, "word rest of the line"
const words = {
  clear() { flushAll(); post({ type: "clear" }); },
  figure(name) { const data = E.FS.readFile("/tmp/" + name); E.FS.unlink("/tmp/" + name); flushAll(); post({ type: "figure", data: data.buffer }, [data.buffer]); },
  figures(list) { post({ type: "figures", list: list.trim().split(" ").filter(Boolean).map(Number) }); },
  print(args) { const [fig, dpi, ...name] = args.split(" "); flushAll(); post({ type: "print", figure: +fig, dpi: +dpi, name: name.join(" ").replace(/^\/work\//, "") }); },
  help(format) { const t = dec.decode(E.FS.readFile("/tmp/help")); batch.push("stdout", format.trim().toLowerCase() === "texinfo" ? fromTexinfo(t) : t.replace(/\n*$/, "\n")); },
  texinfo() { E.FS.writeFile("/tmp/help", fromTexinfo(dec.decode(E.FS.readFile("/tmp/help")))); },
  python() { E.FS.writeFile("/tmp/python", python ? python.globals.get("_foct_run")(dec.decode(E.FS.readFile("/tmp/python"))) : "NO PYTHON"); },
  sleep(s) { nap = Math.max(0, +s * 1000); flushAll(); },
  sound(args) { const [n, channels, rate] = args.split(" ").map(Number), data = Float32Array.from(numbers()); post({ type: "sound", n, channels, rate, data }, [data.buffer]); },
  pkg(name) {                                                                         // pkg load: Octave waits, so the files come synchronously
    const read = (file, type) => { const x = new XMLHttpRequest(); x.open("GET", `/runtimes/octavepkg/${file}`, false); if (type) x.responseType = type; x.send(); if (x.status !== 200) throw new Error(`${file}: HTTP ${x.status}`); return x.response; };
    const list = JSON.parse(read(`${name}.json`)), base = `/packages/${name}`, own = `/lab/pkg/${name}`;
    unpack(E.FS, `${base}/`, list, read(`${name}.data`, "arraybuffer"));
    const folders = [...new Set(list.filter(([p]) => /\.m$/.test(p)).map(([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))).replace(/(^|\/)([@+]|private(\/|$)).*$/, "")))].filter((d) => !/(^|\/)(shadow\d+|deprecated)$/.test(d)).map((d) => (d ? `${base}/${d}` : base));
    const copy = (from, to) => { for (const f of E.FS.readdir(from)) if (f !== "." && f !== "..") { if (E.FS.isDir(E.FS.stat(`${from}/${f}`).mode)) { E.FS.mkdirTree(`${to}/${f}`); copy(`${from}/${f}`, `${to}/${f}`); } else E.FS.writeFile(`${to}/${f}`, E.FS.readFile(`${from}/${f}`)); } };
    if (E.FS.analyzePath(`${own}/replace`).exists) copy(`${own}/replace`, base);          // private functions of the package itself
    if (E.FS.analyzePath(own).exists) folders.unshift(own);
    E.FS.writeFile("/tmp/folders", folders.join("\n"));
    loaded.add(name);
  },
  redrawn() { answer(Float64Array.of(E.redrawn())); },
  fft(args) { const [n, columns, inverse] = args.split(" ").map(Number), d = numbers(); fft(d, n, columns, !!inverse); answer(d); },
  image(args) { const [name, ...n] = args.split(" "); answer(imageWord(name, n.map(Number), numbers())); },
  delaunay(args) { const n = +args, d = numbers(); answer(Float64Array.from(delaunay(d.subarray(0, n), d.subarray(n)).flat())); },
  glpk(args) {
    const [m, n] = args.split(" ").map(Number), d = numbers(), take = ((at) => (k) => Array.from(d.subarray(at, at += k)))(0), c = take(n), all = take(m * n), b = take(m), types = take(m).map((t) => String.fromCharCode(t)), lb = take(n), ub = take(n), whole = take(n).map(Boolean);
    const r = linearProgram({ c, A: b.map((_, i) => c.map((__, j) => all[i + j * m])), b, types, lb, ub, whole }), none = (k) => new Array(k).fill(NaN);
    answer(Float64Array.from([{ ok: 5, infeasible: 110, unbounded: 6, limit: 1 }[r.status], r.value ?? NaN, ...(r.x || none(n)), ...(r.lambda || none(m)), ...(r.redcosts || none(n))]));
  },
  vars(name) { const t = dec.decode(E.FS.readFile("/tmp/" + name)); post({ type: "vars", list: t.split("\n").filter(Boolean).map((l) => l.split("\t")) }); },
  error(name) { post({ type: "problem", ...JSON.parse(dec.decode(E.FS.readFile("/tmp/" + name))) }); },
  exit(code) { flushAll(); post({ type: "exit", code: +code || 0 }); },
};
const numbers = () => { const b = E.FS.readFile("/tmp/numbers"); return new Float64Array(b.buffer, b.byteOffset, b.length >> 3).slice(); };
const answer = (d) => E.FS.writeFile("/tmp/numbers", new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
let note = "", nap = 0;                                                              // nap: how long the next read of the device takes (pause)
const device = {
  open() {}, close() {}, llseek: () => 0,
  read() { const end = performance.now() + nap; nap = 0; while (performance.now() < end) { /* a worker that cannot be suspended */ } return 0; },
  write(stream, buffer, offset, length) {
    note += dec.decode(buffer.slice(offset, offset + length));
    for (let i; (i = note.indexOf("\n")) >= 0;) { const l = note.slice(0, i), k = l.indexOf(" "); note = note.slice(i + 1); words[k < 0 ? l : l.slice(0, k)]?.(k < 0 ? "" : l.slice(k + 1)); }
    return length;
  },
};

const get = async (url, as) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r[as](); };

/** Common to both engines: the lab's own functions, the device, the folder. */
function prepare(FS, lab) {
  for (const d of ["/lab/small", WORK, "/tmp", "/home"]) try { FS.mkdirTree(d); } catch { /* there */ }
  for (const part of lab.split(/^%%%% /m).slice(1)) {
    const n = part.indexOf("\n"), name = "/lab/" + part.slice(0, n).trim();
    FS.mkdirTree(name.slice(0, name.lastIndexOf("/")));
    FS.writeFile(name, part.slice(n + 1));
  }
  FS.writeFile("/tmp/packages", packages.map((p) => [p.name, p.version, p.depends.join(" "), p.title].join("\t")).join("\n") + "\n");
  const dev = FS.makedev(77, 0);
  FS.registerDevice(dev, device);
  FS.mkdev("/dev/foct", dev);
  FS.chdir(WORK);
}

async function nextLine() {
  flushAll();
  const b = stdin ? await stdin.readAsync() : null;
  line = b === null ? undefined : b;
  at = 0;
}

function start(engine, jspi) {
  return (starting ||= (async () => {
    const [own, more, list] = await Promise.all([get(new URL("octave-lab.m", import.meta.url), "text"), get(new URL("octave-packages.m", import.meta.url), "text"), get("/runtimes/octavepkg/index.json", "json").catch(() => [])]);
    const lab = own + more.replace(/^[^]*?(?=^%%%% |$(?![^]))/m, "").replace(/^%%%% /gm, "%%%% pkg/");       // (without the introduction)
    packages = list;
    const io = { jspi, post, get, output: put, readChar, prepare: (FS) => prepare(FS, lab), hasLine: () => line && at < line.length, nextLine, nap: () => { const ms = nap; nap = 0; return ms; } };
    E = await (engine === "small" ? startSmall : startFull)(io);
    await E.eval('warning ("off", "Octave:shadowed-function"); addpath ("/lab"); __foct_start__ ();');
    flushAll();
    return E;
  })());
}

// ---- the session: the program, then what is typed
const quietly = (code) => E.eval(`try, ${code}; catch, end`);
let known = new Map();                                                               // the files of the folder as the page knows them

async function command(t) {
  E.FS.writeFile("/tmp/command", t);
  await E.eval("__foct_run__ ();");
  flushAll();
  const list = [];
  for (const name of E.FS.readdir(WORK)) {
    const p = `${WORK}/${name}`;
    if (name === "." || name === ".." || !E.FS.isFile(E.FS.stat(p).mode)) continue;
    const now = E.FS.readFile(p), was = known.get(name);
    if (!was || was.length !== now.length || !was.every((b, i) => b === now[i])) { list.push({ name, data: now }); known.set(name, now); }
  }
  if (list.length) post({ type: "files", files: list });
}

/** Python with SymPy, for the package symbolic: started before the command that wants it, for Octave itself cannot wait for it. */
async function startPython() {
  if (python) return;
  post({ type: "note", text: "Starting Python with SymPy for symbolic mathematics: a few seconds, once …" });
  const at = new URL("/runtimes/pyodide/", self.location.href).href, { loadPyodide } = await import(`${at}pyodide.mjs`), py = await loadPyodide({ indexURL: at, stdout() {}, stderr() {} });
  await py.loadPackage("sympy", { messageCallback() {}, errorCallback() {} });
  py.runPython(`import io, sys, traceback
_foct_names = {"__name__": "__main__"}
def _foct_run(code):
    old, sys.stdout = sys.stdout, io.StringIO()
    try:
        exec(compile(code, "<octave>", "exec"), _foct_names)
    except BaseException:
        print(traceback.format_exc())
    finally:
        text, sys.stdout = sys.stdout.getvalue(), old
    return text`);
  python = py;
}

/** MATLAB has its toolboxes always at hand, Octave wants "pkg load": so packages whose functions a program uses are loaded for it. */
async function packagesFor(texts) {
  const names = new Set(texts.flatMap((t) => [...namesIn(t)])), at = E.FS.readdir(WORK).filter((n) => n.endsWith(".m")).map((n) => n.slice(0, -2));
  for (const n of at) names.delete(n);
  if (packages.some((p) => p.name === "symbolic" && !loaded.has(p.name) && (p.functions.some((f) => names.has(f)) || texts.some((t) => /^[^%#\n]*\bpkg\b.*\bsymbolic\b/m.test(t))))) await startPython();
  for (const p of packages) {
    const uses = loaded.has(p.name) ? null : p.functions.find((f) => names.has(f) && !packages.some((q) => loaded.has(q.name) && q.functions.includes(f)));
    if (!uses) continue;
    const before = new Set(loaded);
    await quietly(`pkg ("load", "${p.name}")`);
    flushAll();
    post({ type: "note", text: `${uses} belongs to a package: pkg load ${p.name}${[...loaded].filter((x) => x !== p.name && !before.has(x)).map((x) => ` (with ${x})`).join("")}` });
  }
}
/** The program and those of the other files that it mentions. */
function textsOf(files, text) {
  const all = new Map(files.filter((f) => /\.m$/i.test(f.name)).map((f) => [f.name.slice(0, -2), dec.decode(f.data)])), out = [text], seen = new Set();
  for (const t of out) for (const [n, body] of all) if (!seen.has(n) && new RegExp(`(^|\\W)${n.replace(/\W/g, "\\$&")}(\\W|$)`).test(t)) { seen.add(n); out.push(body); }
  return out;
}

const ask = (prompt, more) => new Promise((resolve) => { typedLine = resolve; post({ type: "ask", prompt, more }); });

async function session(m) {
  const mine = ++turn;
  stdin = new StdinSource(m.stdin, post);
  line = null;
  // a fresh start: no old figures and functions, and no old variables unless they are to stay
  await quietly(`close ("all", "force"); clear ${m.keep ? "-functions" : "-all"}; fclose ("all"); format short; cd ${WORK}`);
  for (const name of known.keys()) if (!m.files.some((f) => f.name === name)) try { E.FS.unlink(`${WORK}/${name}`); } catch { /* gone */ }
  known = new Map(m.files.map((f) => [f.name, f.data]));
  for (const f of m.files) E.FS.writeFile(`${WORK}/${f.name}`, f.data);
  if (m.first) { E.FS.writeFile("/tmp/first", m.first); await quietly('evalin ("base", fileread ("/tmp/first"))'); }
  await packagesFor(textsOf(m.files, m.text));
  await command(m.text);
  for (;;) {
    let all = "", more = false;
    do {
      const l = await ask(more ? "   " : ">> ", more);
      if (mine !== turn) return;
      if (l === null) { post({ type: "exit", code: 0 }); return; }                       // Ctrl+D
      all += l;
    } while ((more = unfinished(all)));
    if (all.trim()) { await packagesFor([all]); await command(all); }
  }
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === "stdin") stdin?.deliver(m.data);
    else if (m.type === "line") { const go = typedLine; typedLine = null; go?.(m.text); }
    else if (m.type === "file") for (const f of m.files) { E.FS.writeFile(`${WORK}/${f.name}`, f.data); known.set(f.name, f.data); }
    else if (m.type === "init") { await start(m.engine, m.jspi); post({ type: "ready" }); }
    else if (m.type === "run") { typedLine = null; await session(m); }
  } catch (e) { flushAll(); post({ type: "fatal", message: String((e && e.stack) || e) }); }
};
