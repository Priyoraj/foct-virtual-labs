// Icarus Verilog 12 (iverilog-wasm) in a worker: compiles the design with its test bench and simulates it. Output comes
// while the simulation runs. One that never ends stops after some seconds, and keeps the waveforms that it has made so far.
import { planCompile } from "/runtimes/iverilog/driver.js";
import { OutputBatcher } from "./stdin.js";

const BASE = "/base", WORK = "/work";
const SIDE = ["vvp.conf", "include/constants.vams", "include/disciplines.vams"], VPI = ["system", "v2009", "vhdl_sys", "vhdl_textio", "v2005_math", "va_math"];
const LONGEST = 8000, LARGEST = 6 * 1024 * 1024;          // ms of a simulation, bytes that it may write
const enc = new TextEncoder(), dec = new TextDecoder();
let tools = null, side = null;

function load() {
  return (tools ||= (async () => {
    const at = (f) => "/runtimes/iverilog/wasm/" + f;
    const get = async (f) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
    let done = 0;
    const step = async (p) => { const v = await p; postMessage({ type: "progress", value: ++done / 6 }); return v; };
    const names = ["ivlpp", "ivl", "vvp"];
    const [glue, modules, files] = await Promise.all([
      Promise.all(names.map((n) => step(import(at(n + ".js"))))), Promise.all(names.map(async (n) => step(WebAssembly.compile(await get(n + ".wasm"))))), Promise.all(SIDE.map(get)),
    ]);
    side = Object.fromEntries(SIDE.map((f, i) => [f, files[i]]));
    return Object.fromEntries(names.map((n, i) => [n, { make: glue[i].default, module: modules[i] }]));
  })());
}

/** Runs one program in a new instance. put: files to write before; hooks: { out(byte), err(byte), write(bytes) }. */
async function tool(name, args, put, { stdin = null, out, err, write } = {}) {
  const { make, module } = (await load())[name], o = [], e = [];
  let pos = 0;
  const M = await make({
    stdout: (c) => { if (c !== null) (out ? out(c & 255) : o.push(c & 255)); }, stderr: (c) => { if (c !== null) (err ? err(c & 255) : e.push(c & 255)); },
    stdin: () => (stdin && pos < stdin.length ? stdin[pos++] : null),
    instantiateWasm(imports, ready) { WebAssembly.instantiate(module, imports).then((i) => ready(i, module)); return {}; },
  });
  const { FS } = M;
  const save = (path, data) => { FS.mkdirTree(path.slice(0, path.lastIndexOf("/")) || "/"); FS.writeFile(path, data); };
  FS.mkdirTree(WORK);
  for (const [f, data] of Object.entries(side)) save(`${BASE}/${f}`, data);
  if (name === "vvp") for (const m of VPI) save(`${BASE}/${m}.vpi`, new Uint8Array(0));
  for (const [p, data] of Object.entries(put)) save(p, data);
  FS.chdir(WORK);
  if (write) { const real = FS.write; FS.write = (stream, buffer, offset, length, ...rest) => { const n = real.call(FS, stream, buffer, offset, length, ...rest); write(stream, n); return n; }; }
  let code;
  try { code = M.callMain(args); } catch (x) {
    if (typeof x?.status === "number") code = x.status;
    else { code = -1; (err ? [...enc.encode(`\n${x?.message ?? x}\n`)].forEach(err) : e.push(...enc.encode(`\n${x?.message ?? x}\n`))); }
  }
  return { code, FS, out: new Uint8Array(o), err: dec.decode(new Uint8Array(e)) };
}

async function compile(files, sources, flags) {
  const plan = planCompile({ sources, flags }), put = {};
  for (const [n, d] of Object.entries(files)) put[`${WORK}/${n}`] = d;
  for (const [p, s] of Object.entries(plan.configFiles)) put[p] = enc.encode(s);
  const pre = await tool("ivlpp", plan.ivlppArgs, put);
  if (pre.code !== 0) return { ok: false, log: pre.err };
  const r = await tool("ivl", plan.ivlArgs, put, { stdin: pre.out });
  let program = null;
  try { program = r.code === 0 ? r.FS.readFile(`${WORK}/out.vvp`) : null; } catch { /* no program */ }
  return { ok: !!program, log: pre.err + r.err + dec.decode(r.out), program };
}

async function run({ files, sources, preset }) {
  const post = (m) => postMessage(m), t0 = performance.now();
  const data = Object.fromEntries(files.map((f) => [f.name, f.data]));
  // SystemVerilog first; a file that uses one of its new words (logic, bit, byte ...) as a name is older Verilog
  const wanted = ["-Wimplicit", "-Wportbind", "-Wselect-range", "-Winfloop"];
  let c = await compile(data, sources, ["-g2012", ...wanted]);
  if (!c.ok && sources.every((n) => n.endsWith(".v"))) { const old = await compile(data, sources, ["-g2005", "-gno-xtypes", ...wanted]); if (old.ok) c = old; }
  post({ type: "compiled", ok: c.ok, log: c.log, ms: Math.round(performance.now() - t0) });
  if (!c.ok) return;

  const batch = new OutputBatcher(post), line = { stdout: [], stderr: [] };
  const flush = (s) => { if (line[s].length) { batch.push(s, dec.decode(new Uint8Array(line[s]))); line[s] = []; } };
  const started = performance.now();
  let written = 0, stopped = "", calls = 0;
  const limit = () => {
    if (stopped) return;
    if (written > LARGEST) stopped = "size"; else if (!(++calls & 63) && performance.now() - started > LONGEST) stopped = "time";
    if (stopped) throw { status: 124 };
  };
  const byte = (s) => (b) => { line[s].push(b); if (b === 10 || line[s].length > 4000) { flush(s); limit(); } };
  const put = { [`${WORK}/out.vvp`]: c.program };
  for (const [n, d] of Object.entries(data)) put[`${WORK}/${n}`] = d;
  const r = await tool("vvp", ["-M", BASE, "-n", `${WORK}/out.vvp`], put, { stdin: preset ? enc.encode(preset) : null, out: byte("stdout"), err: byte("stderr"), write: (stream, n) => { if (stream.path?.startsWith(WORK)) written += n; limit(); } });
  flush("stdout"); flush("stderr"); batch.flush();
  const made = [];
  const walk = (dir) => {
    for (const n of r.FS.readdir(dir)) {
      if (n === "." || n === "..") continue;
      const p = `${dir}/${n}`, name = p.slice(WORK.length + 1);
      if (r.FS.isDir(r.FS.stat(p).mode)) { walk(p); continue; }
      if (name === "out.vvp") continue;
      const d = r.FS.readFile(p), was = data[name];
      if (!was || was.length !== d.length || !was.every((b, i) => b === d[i])) made.push({ name, data: d.slice() });
    }
  };
  walk(WORK);
  post({ type: "exit", code: stopped ? 124 : r.code, stopped, ms: Math.round(performance.now() - started), files: made });
}

onmessage = async (e) => {
  try {
    if (e.data.type === "init") { await load(); postMessage({ type: "ready" }); } else await run(e.data);
  } catch (x) { postMessage({ type: "fatal", message: String((x && x.message) || x) }); }
};
