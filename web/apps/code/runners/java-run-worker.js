// Runs a Java program that TeaVM compiled to WebAssembly (needs WebAssembly GC).
//
// The browser Java runtime cannot pause a program to wait for the keyboard, so input is
// "replayed": the program runs with everything typed so far; when it needs more it stops,
// the student types the next line, and the program runs again from the start with the
// longer input while the output already on screen is skipped. Random numbers and the clock
// are kept identical between replays so the program behaves the same way each time.
//
// Threads, sleep() and wait() work: a thread that waits asks the runtime for a call later, and
// those calls go through the queue below. The program is over when main() and every thread that
// is no daemon have ended (kill(ALL_ENDED), see fix_threads in tools/javasdk.py). java.util.Timer
// asks the browser for its calls (setTimeout): they go through the queue too, and as in Java
// they keep the program going until cancel().
import { load } from "/runtimes/teavm/compiler.wasm-runtime.js";
import { OutputBatcher } from "./stdin.js";

const CONTROL_START = "\u0000";
const STOP = { stop: true };        // ends a run in the middle: thrown through the program, which cannot catch it
const ALL_ENDED = 5;
const { setTimeout, clearTimeout } = globalThis;       // the browser's own: programs get others (see "calls")
let pendingInput = null;

onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === "stdin") { pendingInput?.(m.data); return; }
  if (m.type !== "run") return;

  const post = (x) => postMessage(x);
  const out = new OutputBatcher(post);
  const bytes = m.wasm;

  let input = m.stdin.preset || "";
  let eof = false;
  let shown = "";            // output already on screen (both streams, in order)
  let warnedDiverge = false;
  const seed = (Math.random() * 2 ** 32) >>> 0;
  const clockBase = Date.now();
  const t0 = performance.now();

  const runOnce = async () => {
    let produced = 0;
    let control = null;      // collecting a control message
    let result = null;       // what it said: NEED (input), HALT:n (System.exit) or EXIT:n (the end of main)
    let over = false, stuck = false;
    let pend = "", pendStream = "stdout";
    const flushPend = () => { if (pend) { out.push(pendStream, pend); pend = ""; } };
    const emit = (stream, ch) => {
      if (produced < shown.length) {
        if (shown[produced] !== ch && !warnedDiverge) {
          warnedDiverge = true;
          flushPend();
          out.push("stderr", "\n[note: the program printed something different when re-run with your input — it may use the clock or random numbers]\n");
          shown = shown.slice(0, produced);
        } else {
          produced++;
          return;
        }
      }
      produced++;
      shown += ch;
      if (stream !== pendStream) { flushPend(); pendStream = stream; }
      pend += ch;
      if (ch === "\n" || pend.length > 2048) flushPend();
    };
    const onChar = (stream) => (code) => {
      if (over) throw STOP;
      const ch = String.fromCharCode(code);
      if (stream === "stderr" && (control !== null || ch === CONTROL_START)) {
        if (control === null) { control = ""; return; }
        if (ch === CONTROL_START) {
          if (control.startsWith("FOCT:")) {
            result = control.slice(5);
            if (!result.startsWith("EXIT:")) { finish(); throw STOP; }
          }
          else for (const c of CONTROL_START + control + ch) emit("stderr", c);
          control = null;
          return;
        }
        control += ch;
        return;
      }
      // stack traces end at the student's main(): the lines of this lab's launcher and of the runtime are left out
      if (trace[stream] !== null || ch === "\t" && fresh[stream]) {
        trace[stream] = (trace[stream] ?? "") + ch;
        if (ch !== "\n" && trace[stream].length < 400) return;
        const line = trace[stream];
        trace[stream] = null;
        fresh[stream] = ch === "\n";
        if (!/^\tat (?:__FoctLauncher|foct\.|org\.teavm\.)/.test(line)) for (const c of line) emit(stream, c);
        return;
      }
      fresh[stream] = ch === "\n";
      emit(stream, ch);
    };
    const trace = { stdout: null, stderr: null }, fresh = { stdout: true, stderr: true };
    let rng = seed;
    const random = () => {
      rng |= 0; rng = (rng + 0x6d2b79f5) | 0;
      let t = Math.imul(rng ^ (rng >>> 15), 1 | rng);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // The calls the program's threads wait for, the earliest first. A replay does not wait again for what is on screen
    // already: the program's clock moves on instead.
    const runStart = performance.now();
    let skipped = 0, calls = [], seq = 100, timer = 0, ended, failed;
    const timers = new Set();
    const end = new Promise((resolve, reject) => { ended = resolve; failed = reject; });
    const clock = () => clockBase + Math.floor(performance.now() - runStart + skipped);
    const finish = () => { over = true; clearTimeout(timer); ended(); };
    const add = (event, run, at) => {
      const c = { event, run, at: Number(at), id: ++seq };
      const i = calls.findIndex((x) => x.at > c.at);
      calls.splice(i < 0 ? calls.length : i, 0, c);
      return c.id;
    };
    const drop = (id) => { calls = calls.filter((c) => c.id !== id); };
    globalThis.setTimeout = (fn, ms) => {
      const id = add(null, () => { timers.delete(id); fn(); }, clock() + Math.max(0, ms || 0));
      timers.add(id);
      return id;
    };
    globalThis.clearTimeout = (id) => { timers.delete(id); drop(id); };
    const pump = () => {
      while (!over && calls.length) {
        const wait = produced < shown.length ? 0 : calls[0].at - clock();
        if (wait > 0) { flushPend(); timer = setTimeout(pump, wait); return; }
        const c = calls.shift();
        skipped += Math.max(0, c.at - clock());
        try { c.run(c.event); } catch (e) { if (!over) { over = true; failed(e); } return; }
      }
      if (!over) { stuck = true; finish(); }
    };
    const app = await load(bytes, {
      stackDeobfuscator: { enabled: true, path: "/runtimes/teavm/compiler.wasm-deobfuscator.wasm" },
      installImports(o) {
        o.teavmConsole.putcharStdout = onChar("stdout");
        o.teavmConsole.putcharStderr = onChar("stderr");
        o.teavmMath = Object.assign(Object.create(Math), { random });
        if (o.teavmDate) o.teavmDate.currentTimeMillis = clock;
        o.teavmAsync = {
          offer: add,
          kill(id) {
            if (id !== ALL_ENDED) drop(id);
            else if (result !== null && !timers.size) finish();
            return 0;
          },
        };
      },
    });
    try {
      app.exports.main([input, eof ? "1" : "0"]);
      pump();
      await end;
    } catch (e) {
      if (result === null || result.startsWith("EXIT:")) throw e;      // (NEED and HALT end the program on purpose)
    } finally {
      over = true;
      clearTimeout(timer);
      for (const s of ["stdout", "stderr"]) for (const c of trace[s] || "") emit(s, c);
      flushPend();
    }
    return stuck ? "STUCK" : result;
  };

  while (true) {
    let result;
    try {
      result = await runOnce();
    } catch (e) {
      // In this runtime, errors the JVM would raise itself stop the program instead of throwing.
      const msg = String((e && e.message) || e);
      const deep = /call stack|too much recursion/i.test(msg);        // the first in Chrome, the other in Firefox
      // An exception that main() cannot catch: it comes before main(), from a static { } block or a static field's value.
      const java = /could not fetch message/.test(msg) ? "java.lang.ExceptionInInitializerError" : /divide by zero|remainder by zero|division by zero/i.test(msg) ? "java.lang.ArithmeticException: / by zero"
        : /array element access out of bounds|index out of bounds/i.test(msg) ? "java.lang.ArrayIndexOutOfBoundsException"
        : /null pointer|null reference|dereferenc/i.test(msg) ? "java.lang.NullPointerException"
        : /illegal cast|cast/i.test(msg) ? "java.lang.ClassCastException"
        : deep ? "java.lang.StackOverflowError"
        : /memory/i.test(msg) ? "java.lang.OutOfMemoryError" : null;
      if (java) out.push("stderr", `Exception in thread "main" ${java}\n`);
      out.flush();
      post({
        type: "exit", code: java ? 1 : null, ms: Math.round(performance.now() - t0),
        trap: java ? null : msg,
        note: java && !deep ? "Basic Java mode cannot catch this error with try/catch. Open the lab over HTTPS (secure mode) to use the full Java 21 runtime." : null,
      });
      return;
    }
    if (result === "NEED") {
      out.flush();
      const line = await new Promise((resolve) => { pendingInput = resolve; post({ type: "stdin-request" }); });
      pendingInput = null;
      if (line === null) eof = true; else input += line;
      continue;
    }
    out.flush();
    const ms = Math.round(performance.now() - t0);
    if (result === "STUCK") post({ type: "exit", code: null, ms, trap: "The program cannot go on: all its threads wait for each other (a deadlock), or for a notify() that never comes." });
    else post({ type: "exit", code: parseInt(result.slice(5), 10) || 0, ms });
    return;
  }
};
