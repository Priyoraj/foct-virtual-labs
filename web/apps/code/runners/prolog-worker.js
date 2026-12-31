// SWI-Prolog (WebAssembly) in a worker: loads the program, then answers the queries that are typed at the ?- prompt.
// The page sends { type: "line", text } for every { type: "ask" } of a query, a read/1 or the "more answers?" question.
import { OutputBatcher } from "./stdin.js";

const AT = "/runtimes/swipl/", WORK = "/work";
let prolog = null, FS = null, starting = null, answerLine = null;
const batch = new OutputBatcher((m) => postMessage(m));
const bytes = { stdout: [], stderr: [] }, text = { stdout: new TextDecoder(), stderr: new TextDecoder() };
let catching = null;                                     // while the program loads: its messages

function flush(stream) {
  const b = bytes[stream];
  if (!b.length) return;
  const t = text[stream].decode(new Uint8Array(b), { stream: true }).replace(/\x1b\[[0-9;]*m/g, "");
  b.length = 0;
  if (stream === "stderr" && catching !== null) catching += t; else batch.push(stream, t);
}
const put = (stream) => (c) => { if (c === null) return; bytes[stream].push(c & 255); if (c === 10 || bytes[stream].length > 4000) { flush(stream); batch.tick(); } };
const flushAll = () => { flush("stdout"); flush("stderr"); batch.flush(); };

function start() {
  return (starting ||= (async () => {
    const read = async (name) => { const r = await fetch(AT + name); if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r; };
    const [code, wasm, data, lab] = await Promise.all([read("swipl-web.js").then((r) => r.text()), read("swipl-web.wasm").then((r) => r.arrayBuffer()), read("swipl-web.data").then((r) => r.arrayBuffer()),
      fetch(new URL("prolog-lab.pl", import.meta.url)).then((r) => r.text())]);
    postMessage({ type: "progress", value: 0.6 });
    const SWIPL = new Function(`${code}\n;return SWIPL;`)();
    const M = await SWIPL({
      arguments: ["-q"], locateFile: (f) => (f.endsWith(".wasm") ? URL.createObjectURL(new Blob([wasm], { type: "application/wasm" })) : AT + f), getPreloadedPackage: () => data,
      preRun: [(m) => m.FS.init(() => null, put("stdout"), put("stderr"))],
    });
    ({ prolog } = M);
    self.window = self;                                  // where := looks for JavaScript functions
    FS = M.FS;
    FS.mkdirTree(WORK);
    FS.chdir(WORK);
    FS.writeFile("/lab.pl", lab);
    const r = prolog.query("load_files('/lab.pl', [silent(true)])").once();
    flushAll();
    if (!r.success) throw new Error("The Prolog lab could not start: " + JSON.stringify(r));
    return prolog.query("current_prolog_flag(version, V)").once().V;
  })());
}

// ---- called from prolog-lab.pl
const ask = (kind, prompt = "") => { flushAll(); return new Promise((resolve) => { answerLine = resolve; postMessage({ type: "ask", kind, prompt }); }); };
self.foctLine = async (prompt) => { const t = await ask("read", String(prompt)); return t === null ? false : new prolog.String(t); };
self.foctHalt = (code) => { flushAll(); postMessage({ type: "exit", code: Number(code) || 0 }); return new Promise(() => {}); };

/** A query that may wait in the middle (await/2), for a line that is typed. */
function question(goal, input) {
  const frame = prolog.bindings.PL_open_foreign_frame(), av = prolog.new_term_ref(3);
  prolog.put_chars(av, goal);
  prolog.toProlog(input, av + 1);
  return prolog.__query(prolog.MODULE_user, prolog.PL_Q_ALLOW_YIELD | prolog.PL_Q_CATCH_EXCEPTION, "wasm_call_string/3", av, (a) => prolog.toJSON(a + 2), frame);
}

/** Runs a query up to its next answer, waiting wherever it waits. */
async function step(q) {
  let r = q.next_yieldable();
  while (r.yield !== undefined) r = await new Promise((resolve) => { const more = r.resume((next) => resolve(next)); if (more) resolve(more); });
  return r;
}

/** A text up to the full stop at its end: from the lines that are typed. */
async function readQuery(first = null) {
  let all = "", prompt = "?- ";
  for (;;) {
    const line = first ?? await ask("query", prompt);
    first = null;
    if (line === null) return null;
    all += line;
    if (!all.trim()) return "";
    if (prolog.query("foct:(string_codes(T, C), clause_end(C, _, _))", { T: new prolog.String(all) }).once().success) return all;
    prompt = "|    ";
  }
}

/** Answers a query. Returns what was typed instead of ";" when that is another query, else null. */
async function answers(line) {
  const q = question("foct:solve(Text, Answer, More, Error)", { Text: new prolog.String(line) });
  try {
    for (;;) {
      const r = await step(q), v = r.value;
      flushAll();
      if (!v) { postMessage({ type: "answer", text: "false." }); return null; }
      if (String(v.Error) !== "false") { if (String(v.Error) !== "empty") postMessage({ type: "answer", text: "" }); return null; }
      const more = String(v.More) === "true";
      postMessage({ type: "answer", text: String(v.Answer) + (more ? " " : "."), more });
      if (!more) return null;
      const next = await ask("more");
      if (next === null || !next.trim()) return null;
      if (!/^\s*[;n ]/.test(next)) return next;                             // a new query
    }
  } finally { q.close(); }
}

async function run({ files, main }) {
  await start();
  const t0 = performance.now(), before = new Map();
  for (const f of files) { FS.writeFile(`${WORK}/${f.name}`, f.data); before.set(f.name, f.data); }
  catching = "";
  const q = question("foct:load(File)", { File: `${WORK}/${main}` });
  try { await step(q); } finally { q.close(); }
  flushAll();
  const log = catching;
  catching = null;
  postMessage({ type: "loaded", log, ms: Math.round(performance.now() - t0) });
  for (let typed = null; ;) {
    const line = await readQuery(typed);
    if (line === null) break;
    typed = line.trim() ? await answers(line) : null;
    changed(before);
  }
  flushAll();
  postMessage({ type: "exit", code: 0 });
}

/** Files that the program wrote. */
function changed(before) {
  const list = [];
  for (const name of FS.readdir(WORK)) {
    if (name === "." || name === ".." || !FS.isFile(FS.stat(`${WORK}/${name}`).mode)) continue;
    const now = FS.readFile(`${WORK}/${name}`), was = before.get(name);
    if (!was || was.length !== now.length || !was.every((b, i) => b === now[i])) { list.push({ name, data: now }); before.set(name, now); }
  }
  if (list.length) postMessage({ type: "files", files: list });
}

onmessage = async ({ data: m }) => {
  if (m.type === "line") { const go = answerLine; answerLine = null; go?.(m.text); return; }
  try {
    if (m.type === "init") postMessage({ type: "ready", version: await start() }); else if (m.type === "run") await run(m);
  } catch (e) { flushAll(); postMessage({ type: "fatal", message: String((e && e.message) || e) }); }
};
