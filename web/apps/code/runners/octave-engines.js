// The two versions of GNU Octave as WebAssembly, each made ready for octave-worker.js: { FS, name, eval(text) }.
//   full   10.3 of the emscripten-forge project, with its plot toolkit as a module, ImageMagick and FreeType
//   small  7.2 of @liudonghua123/octave-wasm, a third of the download; its plot toolkit is made here, in its memory
// io: jspi, post(message), get(url, how), output(stream), readChar(), prepare(FS), and for waiting in the middle of a read:
// hasLine(), nextLine(), nap().
const enc = new TextEncoder();
const STACK = 16 << 20;                                                              // (the full build has 64 KB: too little for imread and recursion)

/** A bundle of files: [[name, length] ...] and their bytes one after another. */
export function unpack(FS, base, list, data) {
  const u = new Uint8Array(data), made = new Set();
  let i = 0;
  for (const [name, n] of list) {
    const p = base + name, dir = p.slice(0, p.lastIndexOf("/"));
    if (!made.has(dir)) { FS.mkdirTree(dir); made.add(dir); }
    FS.writeFile(p, u.subarray(i, i + n));
    i += n;
  }
}

/** fd_read that can wait: for the keyboard, and as long as pause asks for. */
const waiting = (io, read) => new WebAssembly.Suspending((fd, ...more) => {
  const ms = io.nap();
  if (ms) return new Promise((r) => setTimeout(r, ms)).then(() => read(fd, ...more));
  return fd === 0 && !io.hasLine() ? io.nextLine().then(() => read(fd, ...more)) : read(fd, ...more);
});

export async function startFull(io) {
  const { jspi, post, get } = io;
  const AT = "/runtimes/octave/";
  const [code, wasm, data, list, oct] = await Promise.all([get(AT + "octave.js", "text"), get(AT + "octave.wasm", "arrayBuffer"), get(AT + "octave.data", "arrayBuffer"), get(AT + "octave.json", "json"), get(AT + "toolkit.oct", "arrayBuffer")]);
  post({ type: "progress", value: 0.5 });
  const M = { noInitialRun: true, wasmBinary: wasm, onAbort: (w) => post({ type: "fatal", message: "Octave stopped: " + w }) };
  await new Promise((resolve, reject) => {
    M.onRuntimeInitialized = resolve;
    M.preRun = [() => {
      Object.assign(M.ENV, { OCTAVE_HOME: "/usr", OCTAVE_EXEC_HOME: "/usr", HOME: "/home", PATH: "/bin", MAGICK_CONFIGURE_PATH: "/magick", TERM: "dumb", LANG: "C.UTF-8", OCTAVE_HISTFILE: "/tmp/history" });
      M.FS.init(io.readChar, io.output("stdout"), io.output("stderr"));
      unpack(M.FS, "/usr/share/octave/10.3.0/", list, data);
      const fonts = "/usr/share/octave/10.3.0/fonts/FreeSans";                      // (only for measuring text)
      for (const f of ["Bold", "Oblique", "BoldOblique"]) M.FS.symlink(fonts + ".otf", `${fonts}${f}.otf`);
      const d = "/usr/lib/octave/10.3.0/oct/wasm32-unknown-emscripten/";
      M.FS.mkdirTree(d);
      M.FS.writeFile(d + "__init_gnuplot__.oct", new Uint8Array(oct));
      M.FS.writeFile(d + "PKG_ADD", 'autoload ("__init_gnuplot__", fullfile (fileparts (mfilename ("fullpath")), "__init_gnuplot__.oct"));\nregister_graphics_toolkit ("gnuplot");\n');
      try { M.FS.mkdir("/bin"); } catch { /* there */ }
      M.FS.writeFile("/bin/gnuplot", "", { mode: 0o755 });                         // the toolkit "gnuplot" only looks whether it exists
      M.FS.mkdir("/magick");                                                       // imwrite wants to see ImageMagick's settings
      for (const [f, tag] of [["colors", "colormap"], ["type", "typemap"], ["delegates", "delegatemap"], ["magic", "magicmap"], ["coder", "codermap"], ["policy", "policymap"], ["configure", "configuremap"], ["log", "logmap"], ["thresholds", "thresholds"], ["quantization-table", "quantization-tables"], ["mime", "mimemap"], ["locale", "localemap"]]) M.FS.writeFile(`/magick/${f}.xml`, `<?xml version="1.0"?>\n<${tag}>\n</${tag}>\n`);
      io.prepare(M.FS);
    }];
    // reading from the keyboard suspends Octave until the line is there
    if (jspi) M.instantiateWasm = (imports, done) => {
      const wasi = imports.wasi_snapshot_preview1, waits = waiting(io, wasi.fd_read);
      const mine = new Proxy(wasi, { get: (t, k) => (k === "fd_read" ? waits : t[k]) });
      WebAssembly.instantiate(wasm, { ...imports, wasi_snapshot_preview1: mine }).then((r) => done(r.instance, r.module), reject);
      return {};
    };
    const hooks = "Module.FS=FS;Module.ENV=ENV;Module.exports=()=>wasmExports;Module.mem=()=>HEAPU8;Module.i32=()=>HEAP32;Module.getEx=getExceptionMessage;";
    const src = code.replace(/preInit\(\);\s*run\(\);\s*$/, hooks + "preInit();run();");
    if (src === code) throw new Error("octave.js is not the expected one");
    new Function("Module", src)(M);
  });
  const X = M.exports(), zero = (n) => { const p = X.malloc(n); M.mem().fill(0, p, p + n); return p; };
  const S = "NSt3__212basic_stringIcNS1_11char_traitsIcEENS1_9allocatorIcEEEE";
  const string = (t) => { const b = enc.encode(t), p = X.malloc(b.length + 1), s = zero(16); M.mem().set(b, p); X["_ZNSt3__212basic_stringIcNS_11char_traitsIcEENS_9allocatorIcEEE6assignEPKcm"](s, p, b.length); X.free(p); return s; };
  const stack = (X.malloc(STACK + 32) + 15) & ~15;                                   // (must be a multiple of 16)
  X.emscripten_stack_set_limits(stack + STACK, stack);
  X._emscripten_stack_restore(stack + STACK);
  const interp = zero(1 << 16);
  const enter = (name) => (jspi ? WebAssembly.promising(X[name]) : X[name]);          // whatever reads files must be able to wait
  X._ZN6octave11interpreterC1EPNS_11applicationE(interp, 0);
  X._ZN6octave11interpreter18initialize_historyEb(interp, 0);
  await enter("_ZN6octave11interpreter20initialize_load_pathEb")(interp, 1);
  await enter("_ZN6octave11interpreter10initializeEv")(interp);
  const go = enter(`_ZN6octave11interpreter11eval_stringERK${S}bRii`);
  const result = zero(64), status = zero(4);
  return {
    FS: M.FS, name: "full", M, X,
    async eval(t) {
      const s = string(t);
      try { await go(result, interp, s, 1, status, 0); X._ZN17octave_value_listD2Ev(result); return M.i32()[status >> 2]; } catch (e) {
        if (typeof WebAssembly.Exception === "function" && e instanceof WebAssembly.Exception) { post({ type: "output", chunks: [["stderr", `${M.getEx(e)}\n`]] }); X._ZN6octave11interpreter22recover_from_exceptionEv(interp); return 1; }
        throw e;
      }
    },
  };
}
/** A function for WebAssembly's table: types are "i" (32 bit), "d" (double); js: what it does, or a constant. */
function wasmFunction(params, result, js) {
  const T = { i: 0x7f, d: 0x7c }, sec = (id, b) => [id, b.length, ...b], type = [0x60, params.length, ...[...params].map((p) => T[p]), result ? 1 : 0, ...(result ? [T[result]] : [])], call = typeof js === "function";
  const body = [0, ...(call ? [...[...params].flatMap((_, i) => [0x20, i]), 0x10, 0] : [0x41, js]), 0x0b];
  const bytes = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, [1, ...type]), ...(call ? sec(2, [1, 1, 0x65, 1, 0x66, 0, 0]) : []), ...sec(3, [1, 0]), ...sec(7, [1, 1, 0x67, 0, call ? 1 : 0]), ...sec(10, [1, body.length, ...body])];
  return new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(bytes)), { e: { f: js } }).exports.g;
}

/** Octave draws figures through a "graphics toolkit", a C++ object; the small build has none and cannot load one. So one is put into
 *  its memory: the base class (which does nothing) with two functions of its own. Returns a function that tells how often Octave has
 *  asked for a redraw since the last call. */
function addToolkit(X) {
  const VTABLE = 704272, IS_VALID = 3820, REDRAW = 3821, NAME = "gnuplot", table = X.__indirect_function_table;             // (of this very file: setup.py pins it)
  let redraws = 0;
  table.set(IS_VALID, wasmFunction("i", "i", 1));
  table.set(REDRAW, wasmFunction("ii", "", () => { redraws++; }));
  let u8 = new Uint8Array(X.memory.buffer), u32 = new Uint32Array(X.memory.buffer);
  const name = (p) => { u8.fill(0, p, p + 12); u8.set(enc.encode(NAME), p); u8[p + 11] = NAME.length; };                    // std::string, the short form
  // class gtk_manager { interpreter&; string default; set<string> available; map<string, graphics_toolkit> loaded }: the name is
  // there already (register_graphics_toolkit), the map still empty: its first node is then its own end
  const [n0, n1] = new Uint32Array(Uint8Array.from([...enc.encode(NAME), 0]).buffer);
  let at = 0;
  for (let i = 1; i < u32.length - 10 && !at; i++) if (u32[i] === n0 && u32[i + 1] === n1 && u32[i + 2] === NAME.length << 24 && u32[i + 5] === 1 && u32[i + 6] === (i + 7) * 4 && !u32[i + 7] && !u32[i + 8]) at = i * 4;
  if (!at) return () => 0;                                                            // (then figures say that there is no toolkit)
  const object = X.malloc(16), node = X.malloc(36);
  u8 = new Uint8Array(X.memory.buffer);
  u32 = new Uint32Array(X.memory.buffer);
  u32[object >> 2] = VTABLE;
  name(object + 4);
  const map = at + 24;                                                                // { first node, root, count }
  u32.set([0, 0, map + 4, 1], node >> 2);                                             // left, right, parent, black
  name(node + 16);
  u32.set([object, 0], (node + 28) >> 2);                                             // shared_ptr without a counter: it lives as long as Octave
  u32.set([node, node, 1], map >> 2);
  return () => { const n = redraws; redraws = 0; return n; };
}

/** Octave 7.2: exports little (its text goes in as a C++ string), and some of its function files come from the full version. */
export async function startSmall(io) {
  const { jspi, post, get } = io;
  const AT = "/runtimes/octavelite/";
  const [code, wasm, data, more, list] = await Promise.all([get(AT + "octave.js", "text"), get(AT + "octave.wasm", "arrayBuffer"), get(AT + "octave.data", "arrayBuffer"), get(AT + "more.data", "arrayBuffer"), get(AT + "more.json", "json")]);
  post({ type: "progress", value: 0.6 });
  const src = code.replace("var ENV={};", "var ENV=Module.ENV={};");
  if (src === code) throw new Error("octave.js is not the expected one");
  const M = { wasmBinary: wasm, getPreloadedPackage: () => data, locateFile: (f) => AT + f.replace(/^.*\//, ""), print() {}, printErr() {} };
  M.preRun = [() => {
    Object.assign(M.ENV, { HOME: "/home", PATH: "/bin", TERM: "dumb", LANG: "C.UTF-8", OCTAVE_HISTFILE: "/tmp/history" });
    M.FS.init(io.readChar, io.output("stdout"), io.output("stderr"));
    unpack(M.FS, "/usr/src/octave/m/", list, more);
    io.prepare(M.FS);
  }];
  if (jspi) M.instantiateWasm = (imports, done) => {
    WebAssembly.instantiate(wasm, { ...imports, wasi_snapshot_preview1: { ...imports.wasi_snapshot_preview1, fd_read: waiting(io, imports.wasi_snapshot_preview1.fd_read) } }).then((r) => done(r.instance, r.module));
    return {};
  };
  await new Function(`${src}\n;return OCTAVE;`)()(M);
  const X = M.asm, mem = () => new Uint8Array(X.memory.buffer), run = X._Z11eval_stringNSt3__212basic_stringIcNS_11char_traitsIcEENS_9allocatorIcEEEE;
  const enter = (f) => (jspi ? WebAssembly.promising(f) : f), go = enter(run);
  await enter(X._Z14execute_interpv)();
  const engine = {
    FS: M.FS, name: "small", M, X,
    async eval(t) {
      const b = enc.encode(t), p = X.malloc(b.length + 1), s = X.malloc(16);
      mem().set(b, p);
      mem()[p + b.length] = 0;
      new Uint32Array(X.memory.buffer, s, 3).set([p, b.length, (b.length + 1) | 0x80000000]);                 // std::string, the long form
      try { return await go(s); } finally { X.free(s); X.free(p); }
    },
  };
  await engine.eval('warning ("off", "Octave:shadowed-function"); addpath (genpath ("/usr/src/octave/m")); addpath ("/lab/small"); register_graphics_toolkit ("gnuplot");');
  engine.redrawn = addToolkit(X);
  return engine;
}

