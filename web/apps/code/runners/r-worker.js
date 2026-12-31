// R (webR) in a Web Worker, for the R lab and the notebook (r-kernel.js): readline(), plots, packages and files. A program
// runs in r-boot.R; this is what is around it.
//
// webR's own worker script starts R. It is made to talk to webR's own page script: here, what it sends comes to fromWebR().
// A program runs in one call of R, so that it can wait for the keyboard in the middle of it: in secure mode on a
// SharedArrayBuffer, over plain HTTP by suspending R's WebAssembly (JSPI). See stdin.js.

(() => {                                     // a scope of its own: R's script puts hundreds of names into the global one
const WEBR = "/runtimes/webr/", WORK = "/home/web_user", LIBRARY = "/usr/lib/R/library/";
const MAX_PLOTS = 60;                       // of one run: each is a big picture
const JSPI = "Suspending" in WebAssembly;
// How much of R's stack (1 MB) functions inside functions may take, before R says that it is too much. Without its own
// check, which webR leaves off, endless recursion runs over it, or over the browser's own stack, and R is broken after
// that. Chrome's own is full when R's has about 1 MB on it in JSPI mode, and 0.55 MB otherwise; Firefox's never earlier.
const STACK = { jspi: 800_000, other: 400_000 };

const toPage = self.postMessage.bind(self);
let out = null, stdin = null, mode = "batch";
let interrupt = null, told = false;         // secure mode: the page asks R to stop
let stop = false;                           // the same, while R waits for the keyboard: then a message is enough
const stopping = () => stop || (!!interrupt && Atomics.load(interrupt, 0) !== 0);
let functions = null;                       // those of r-boot.R
let prompt = null;                          // in a notebook: the question that readline() asks. The page puts it at the input box

// ------------------------------------------------------------------ starting R
let started;
const start = new Promise((resolve) => { started = resolve; });
function fromWebR(m) {
  if (m.type === "resolve") started();
  else if (m.type === "system" && m.data.type === "console.error") console.error(m.data.data);
}
self.postMessage = fromWebR;
let toWebR = null;
try {
  importScripts(WEBR + "webr-worker.js");
  toWebR = self.onmessage;
} catch (e) { console.warn(e); }

let StdinSource, OutputBatcher, isSame, R_INSTEAD, rPackages, rPackagesNow;
async function init(cfg) {
  interrupt = cfg.interrupt;
  try {
    if (!toWebR) {
      throw new Error("its files did not come from the server. Check the network and reload the page. If that does not " +
                      "help, tell your teacher.");
    }
    ({ StdinSource, OutputBatcher, isSame } = await import("./stdin.js"));
    ({ R_INSTEAD, rPackages, rPackagesNow } = await import("./r-packages.js"));
    if (JSPI) watchForR();
    toWebR({ data: { type: "init", data: { channelType: 3, config: {
      RArgs: ["--interactive", "--no-save", "--no-restore", "--no-site-file", "--no-init-file", "--quiet"],
      // Compiled R code is slower in a browser than the plain one: packages load twice as fast without it
      REnv: { R_HOME: "/usr/lib/R", FONTCONFIG_PATH: "/etc/fonts", R_ENABLE_JIT: "0", R_DISABLE_BYTECODE: "1", WEBR: "1",
              LANG: "en_US.UTF-8" },
      baseUrl: WEBR, repoUrl: "", homedir: WORK, interactive: true, createLazyFilesystem: true, downloadTimeout: 0,
    } } } });
    self.Module.stdin = nextByte;
    const boot = fetch(new URL("r-boot.R", self.location.href)).then((r) => r.text());       // maybe with Windows' "\r\n"
    await start;
    hook();
    fixLoader();
    functions = self.Module.webr.evalR((await boot).replaceAll("\r", ""));
    self.Module._R_PreserveObject(functions.ptr);
    clean(WORK);                            // R leaves a file there when it starts
    toPage({ type: "ready", version: self.Module.webr.evalR("as.character(getRversion())").toString() });
  } catch (e) {
    toPage({ type: "fatal", message: "R could not start: " + (e && e.message || e) });
  }
}

/** R's output, prompts, keyboard and Stop, which webR would send to its page script. */
function hook() {
  const M = self.Module;
  const texts = [new TextDecoder(), new TextDecoder()];
  const write = M.addFunction((buf, n, err) => {
    const text = texts[err ? 1 : 0].decode(M.HEAPU8.subarray(buf, buf + n), { stream: true });
    out?.push(err ? style || "stderr" : "stdout", text);
  }, "viii");
  for (const not of [M._R_Outputfile, M._R_Consolefile, M._ptr_R_WriteConsole]) M.setValue(not, 0, "*");
  M.setValue(M._ptr_R_WriteConsoleEx, write, "*");
  M.webr.setPrompt = (text) => {
    if (prompt !== null) prompt = text;
    else if (!rest || rest.fresh) out?.push("stdout", text);
  };
  M.webr.readConsole = readConsole;
  M.webr.handleEvents = () => {                                     // R comes here often while it calculates
    out?.tick();
    if (stopping() && !told) { told = true; M._Rf_onintr(); }
  };
  Object.defineProperty(M, "canvasCtx", { get: useCanvas, set: setCanvas });
  M.setValue(M._R_CStackStart, M._emscripten_stack_get_base(), "i32");
}

/** Packages with compiled code are libraries, and R.js, which loads them, has one table of names (GOT) for all of them. */
function fixLoader() {
  const { GOT, loadWebAssemblyModule, resolveGlobalSymbol } = self;
  // So a package gets the functions of an earlier one where both use a name: kernlab those of e1071, and R breaks down, or
  // counts wrong. With an empty table, each finds its own first, then R's, as on a PC
  self.Module.GOT = { ...GOT };              // webR finds functions of its own there
  self.loadWebAssemblyModule = (...library) => {
    for (const name of Object.keys(GOT)) delete GOT[name];
    return loadWebAssemblyModule(...library);
  };
  // And RSQLite names two functions of OpenSSL, which are nowhere, but which it never calls. R.js refuses that. Now their
  // address is 0
  self.resolveGlobalSymbol = (name, direct) => {
    const found = resolveGlobalSymbol(name, direct);
    if (!found.sym && GOT[name]) GOT[name].required = false;
    return found;
  };
}

let style = "";                             // of what r-boot.R writes to stderr: err, warn or info
self.foctStyle = (name) => { style = name; };

// ------------------------------------------------------------------ keyboard
// readline(), scan() and readLines() ask R's console, a line at a time; file("stdin") reads bytes.
let rest = null;                            // text that is typed (or in the Input tab) and not read yet
let bytes = null, at = 0, given = false;

function line(text) {                       // -> the next line of the text at hand, or null when there is none
  if (text) rest = { text: (rest ? rest.text : "") + text, fresh: true };
  if (!rest || !rest.text) return null;
  let n = rest.text.indexOf("\n") + 1 || rest.text.length;
  const long = n > 1000;                    // R's console takes 4096 bytes at once
  if (long) n = 1000;
  const part = rest.text.slice(0, n);
  rest = { text: rest.text.slice(n), fresh: !long };
  return part;
}
const toC = (text) => (text === null ? 0 : self.Module.allocateUTF8(text));

function readConsole() {
  out.flush();
  const have = line();
  if (have !== null) return toC(have);
  if (mode !== "jspi") return toC(line(stdin.readLineSync()));
  return stdin.readLineAsync().then((text) => toC(line(text)));
}

function nextByte() {                       // for file("stdin"): undefined ends one read, null the input
  if (bytes && at < bytes.length) { given = true; return bytes[at++]; }
  if (given) { given = false; return undefined; }
  const text = line() ?? (mode === "jspi" ? null : line(stdin.readLineSync()));
  if (text === null) return null;
  bytes = new TextEncoder().encode(text);
  at = 1;
  given = true;
  return bytes[0];
}

async function waitForBytes() {             // before R's WebAssembly reads file("stdin"), in JSPI mode
  if (!(bytes && at < bytes.length) && !(rest && rest.text)) {
    const text = await stdin.readLineAsync();
    if (text) rest = { text, fresh: true };
  }
}

// JSPI: R waits while a promise that its WebAssembly gets from JavaScript is open. Only for the two calls that read the
// keyboard, and only while a program runs, so a small module stands between R and the browser's functions:
//   (func (export "const") (param $code i32) ... (if (i32.and $on (i32.eq $code $readConsole)) $line else $const))
//   (func (export "read")  (param $fd i32)   ... (if (i32.and $on (i32.eq $fd $keys))          $wait else $read))
const on = JSPI ? new WebAssembly.Global({ value: "i32", mutable: true }, 0) : null;
const keys = JSPI ? new WebAssembly.Global({ value: "i32", mutable: true }, 0) : null;    // file("stdin"): R's copy of 0
const SWITCH = Uint8Array.from(atob(
  "AGFzbQEAAAABEAJgA39/fwF/YAR/f39/AX8CQgcBZQJvbgN/AQFlBGNvZGUDfwABZQRrZXlzA38BAWUFY29uc3QAAAFlBGxpbmUAAAFlBHJlYWQA" +
  "AQFlBHdhaXQAAQMDAgABBxACBWNvbnN0AAQEcmVhZAAFCkMCHgAjACAAIwFGcQR/IAAgASACEAEFIAAgASACEAALCyIAIwAgACMCRnEEfyAAIAEgAiADEAMFIAAgASACIAMQAgsL"),
  (c) => c.charCodeAt(0));
let R = null;                               // the functions of R's WebAssembly

function watchForR() {
  const real = WebAssembly.instantiateStreaming;
  WebAssembly.instantiateStreaming = async (response, imports) => {
    WebAssembly.instantiateStreaming = real;
    const env = imports.env, plain = env.emscripten_asm_const_int, read = env.fd_read;
    const { __syscall_dup: copy, fd_close: close } = env;
    const isKeyboard = (fd) => self.FS.getStream(fd)?.path === "/dev/stdin";
    const code = +Object.entries(self.ASM_CONSTS).find(([, f]) => /readConsole/.test(f))[0];
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(SWITCH), { e: {
      on, code, keys, const: plain, read,
      line: new WebAssembly.Suspending(readConsole),
      wait: new WebAssembly.Suspending((fd, ...more) => (isKeyboard(fd) ? waitForBytes().then(() => read(fd, ...more)) : read(fd, ...more))),
    } });
    env.emscripten_asm_const_int = exports.const;
    env.fd_read = exports.read;
    env.__syscall_dup = (fd) => {
      const n = copy(fd);
      if (n >= 0 && isKeyboard(n)) keys.value = n;
      return n;
    };
    env.fd_close = (fd) => {                  // the next file may get this number
      if (fd === keys.value) keys.value = 0;
      return close(fd);
    };
    const result = await real.call(WebAssembly, response, imports);
    R = result.instance.exports;
    return result;
  };
}

// ------------------------------------------------------------------ plots
// webR draws each page on a canvas of its own, always through Module.canvasCtx: so every use of it marks the page as
// changed. A page is shown when the next one begins, after each statement (foctShow, from r-boot.R), and at the end;
// lines(), legend() and so on, in later statements, change the picture that is there.
let page = null, plots = 0;
const pages = new Map();
const spare = new OffscreenCanvas(1, 1).getContext("2d");       // before the first page: some functions measure text first
function useCanvas() {
  if (!page) return spare;
  page.changed = true;
  return page.ctx;
}
function setCanvas(ctx) {
  if (page && page.ctx !== ctx) showPage();
  page = pages.get(ctx);
  if (!page) pages.set(ctx, page = { ctx, id: ++plots, changed: false });
}
function showPage() {
  if (!page.changed) return;
  page.changed = false;
  if (page.id > MAX_PLOTS) {
    if (page.id === MAX_PLOTS + 1) out.push("info", `(only the first ${MAX_PLOTS} plots of a run are shown)\n`);
    return;
  }
  out.flush();
  const { width, height } = page.ctx.canvas, { data } = page.ctx.getImageData(0, 0, width, height);
  toPage({ type: "plot", id: page.id, width, height, data }, [data.buffer]);
}
self.foctShow = () => {                     // -> whether the program is to stop
  if (page) showPage();
  return stopping();
};

self.foctTable = () => {                    // in a notebook: a data frame, which r-boot.R has written as a table
  const read = (type) => self.Module.FS.readFile(`/tmp/foct-table.${type}`, { encoding: "utf8" }).trimEnd();
  out.flush();
  toPage({ type: "display", data: { "text/html": read("html"), "text/plain": read("txt") } });
};

// ------------------------------------------------------------------ packages
// Each is one file on the server, which webR shows as a folder in R's library. The list says what each needs.
let list = null;
const here = new Set();                     // R's own, and those that are loaded
const file = (name) => `${list.from}${name}_${list.packages[name][0]}.tgz`;
let fresh = true, coming = 0;               // libraries, the compiled part of packages, that a program may load now
const present = (name) => here.has(name) || (self.Module.FS.analyzePath(LIBRARY + name).exists && !!here.add(name));

function missing(names) {                   // the packages of these names that are not here, and what they need
  const found = new Set();
  const look = (name) => {
    if (found.has(name) || present(name) || !list.packages[name]) return;
    found.add(name);
    for (const need of list.packages[name][1]) look(need);
  };
  for (const name of names) if (!(list.far && name in R_INSTEAD)) look(name);
  return [...found];
}

/** Puts a package's files into R's library: data is its .tgz, unpacked; the last 16 bytes say where its list of files is. */
function place(name, data) {
  const { FS } = self.Module, end = new DataView(data, data.byteLength - 16);
  const index = new Uint8Array(data, 512 * end.getInt32(8), end.getInt32(12)), made = new Set();
  for (const { filename, start, end } of JSON.parse(new TextDecoder().decode(index)).files) {
    const n = filename.lastIndexOf("/") + 1, folder = LIBRARY + name + filename.slice(0, n);
    if (!made.has(folder)) { FS.mkdirTree(folder); made.add(folder); }
    FS.createDataFile(folder, filename.slice(n), new Uint8Array(data, start, end - start), true, false, true);
    if (filename.endsWith(".so")) coming++;
  }
  here.add(name);
}

/** Before a program runs: the packages that it names, several at a time. */
async function fetchPackages(code) {
  const names = [/\b(?:library|require|requireNamespace)\s*\(\s*["'`]?([A-Za-z][\w.]*)/g, /\b([A-Za-z][\w.]*):::?[\w.`]/g,
                 /\bpackage\s*=\s*["']([\w.]+)["']/g].flatMap((re) => [...code.replace(/#.*$/gm, "").matchAll(re)].map((m) => m[1]));
  if (names.every(present)) return;
  try { list ||= await rPackages(); } catch (e) { return console.warn(e); }        // no connection: R says what it misses
  const want = missing(names);
  if (!want.length) return;
  const named = want.filter((n) => names.includes(n)), more = want.length - named.length;
  const text = `Loading ${named.join(", ")}${more ? `, and ${more} that ${named.length > 1 ? "they need" : "it needs"}` : ""}\n`;
  if (prompt === null) { out.push("info", text); out.flush(); } else toPage({ type: "loading", text });
  const queue = [...want];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let name; (name = queue.shift());) {
      try {
        const r = await fetch(file(name));
        if (r.ok) place(name, await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      } catch (e) { console.warn(e); }
    }
  }));
  if (prompt !== null) toPage({ type: "loaded" });
}

/** While it runs: a package that R looks for (r-boot.R). -> whether it is there */
self.foctPackage = (name) => {
  if (present(name)) return true;
  const M = self.Module;
  try { list ||= rPackagesNow(); } catch (e) { console.warn(e); return false; }
  for (const n of missing([name])) {
    M.FS.mkdir(LIBRARY + n);
    try {
      M.mountImageUrl(file(n), LIBRARY + n);            // R is waiting: webR downloads and unpacks it in one go
      here.add(n);
    } catch (e) {
      console.warn(e);
      M.FS.rmdir(LIBRARY + n);
    }
  }
  return present(name);
};

// ------------------------------------------------------------------ files
function walk(folder, found = []) {
  const { FS } = self.Module;
  for (const name of FS.readdir(folder)) {
    if (name.startsWith(".")) continue;
    const path = `${folder}/${name}`, stat = FS.stat(path);
    if (FS.isDir(stat.mode)) walk(path, found);
    else found.push([path, +stat.mtime]);
  }
  return found;
}

function clean(folder) {
  const { FS } = self.Module;
  for (const name of FS.readdir(folder)) {
    if (name === "." || name === "..") continue;
    const path = `${folder}/${name}`;
    if (FS.isDir(FS.stat(path).mode)) { clean(path); FS.rmdir(path); } else FS.unlink(path);
  }
}

// ------------------------------------------------------------------ one program, or one cell of a notebook
const beside = new Set();                   // the files beside the notebook

async function run(m) {
  const cell = m.type === "cell";           // it goes on where the cells before it ended
  const M = self.Module, { FS } = M, t0 = performance.now(), begun = Date.now() - 1;
  out = new OutputBatcher(toPage);
  prompt = cell ? "" : null;
  stdin = new StdinSource(m.stdin, cell ? (question) => { toPage({ ...question, prompt }); prompt = ""; } : toPage);
  stdin.beforeWait = () => out.flush();
  mode = m.stdin.mode;
  rest = bytes = page = null;
  at = plots = 0;
  given = told = stop = false;
  pages.clear();
  let status = 1, broken = false;
  const inputs = new Map(m.files.map((f) => [f.name, f]));
  try {
    if (!cell) clean(WORK);
    for (const f of m.files) {
      const path = `${WORK}/${f.name}`;
      FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
      FS.writeFile(path, f.data || f.text);
      if (cell) beside.add(f.name);
    }
    coming = 0;
    await fetchPackages(cell ? m.code : m.files.filter((f) => /\.r$/i.test(f.name)).map((f) => f.text).join("\n"));
    // R can have 100 libraries at once, and does not unload them. So before it is full, the program gets a new R
    if (!cell && !fresh && Object.keys(self.LDSO.loadedLibsByName).length + coming > 90) return toPage({ type: "full" });
    fresh = false;
    const call = new self.RCall(cell ? [functions.get("cell"), m.code, m.name]
      : [functions.get("program"), m.main, m.files.map((f) => f.name)]);
    M._R_PreserveObject(call.ptr);
    const failed = M._malloc(4), top = M.getValue(M._R_GlobalEnv, "*");
    M.setValue(M._R_CStackLimit, STACK[mode] || STACK.other, "i32");
    let value;
    if (mode === "jspi") {
      on.value = 1;
      value = await WebAssembly.promising(R.R_tryEval)(call.ptr, top, failed);
    } else value = M._R_tryEval(call.ptr, top, failed);
    if (!M.getValue(failed, "i32")) status = self.RObject.wrap(value).toNumber();
    M._free(failed);
    M._R_ReleaseObject(call.ptr);
  } catch (e) {                             // R's own errors do not come here
    out.push("stderr", `R broke down: ${e && e.message || e}\n`);
    broken = true;
  } finally {
    if (on) on.value = 0;
  }
  out.flush();
  const files = [], gone = [];              // what the program has made or changed, and deleted
  for (const [path, time] of walk(WORK)) {
    if (time < begun) continue;
    const name = path.slice(WORK.length + 1), data = FS.readFile(path);
    if (inputs.has(name) && isSame(inputs.get(name), data)) continue;
    files.push({ name, data });
    if (cell) beside.add(name);
  }
  for (const name of beside) if (!FS.analyzePath(`${WORK}/${name}`).exists && beside.delete(name)) gone.push(name);
  toPage({ type: "exit", code: status, ms: Math.round(performance.now() - t0), files, gone, broken, stopped: stopping() });
}

/** The notebook asks, between cells: complete(), describe() or finished() of r-boot.R */
function ask({ name, args }) {
  const M = self.Module, failed = M._malloc(4);
  const call = new self.RCall([functions.get(name), ...args]);
  M._R_PreserveObject(call.ptr);
  const value = M._R_tryEval(call.ptr, M.getValue(M._R_GlobalEnv, "*"), failed);
  toPage({ type: "answer", value: M.getValue(failed, "i32") ? [] : self.RObject.wrap(value).toArray() });
  M._free(failed);
  M._R_ReleaseObject(call.ptr);
}

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === "stdin") stdin?.deliver(m.data);
  else if (m.type === "init") await init(m);
  else if (m.type === "run" || m.type === "cell") await run(m);
  else if (m.type === "ask") ask(m);
  else if (m.type === "stop") stop = true;
};
})();
