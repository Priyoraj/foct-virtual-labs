// Main-thread side of the Octave runner: the program, then a >> prompt in the output panel, like MATLAB's command window
// (see runners.js for run() and ctx). The interpreter keeps its variables from one Run to the next.
import { StdinHost } from "./stdin.js";
import { kindOf, functionsFirst, scan } from "./octave-text.js";

const enc = new TextEncoder();
export const ENGINES = { full: "Octave 10.3 (full)", small: "Octave 7.2 (small)" };

export class OctaveRunner {
  constructor(engine, mode) {
    Object.assign(this, { which: engine, mode, engine: ENGINES[engine], worker: null, ready: null, current: null, figures: null, onVars: null, files: new Map() });
  }

  load(onProgress) {
    if (this.ready) return this.ready;
    const w = this.worker = new Worker(new URL("./octave-worker.js", import.meta.url), { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      w.onmessage = ({ data: m }) => { if (m.type === "progress") onProgress?.(m.value); else if (m.type === "ready") resolve(); else if (m.type === "fatal") reject(new Error(m.message.split("\n")[0])); };
      w.onerror = (e) => reject(new Error(e.message || "Octave could not start."));
    });
    w.postMessage({ type: "init", engine: this.which, jspi: this.mode === "jspi" });
    this.ready.catch(() => { this.ready = null; w.terminate(); });
    return this.ready;
  }

  async run(ctx) {
    await this.load(ctx.onProgress);
    const con = ctx.console, w = this.worker, stdin = new StdinHost(this.mode, ctx.preset, con), main = ctx.files.find((f) => f.name === ctx.main);
    this.files.clear();
    let text = "", first = "";
    if (!ctx.promptOnly) {
      const k = kindOf(main.text), stem = main.name.replace(/\.m$/i, "");
      if (k.kind === "script") { first = functionsFirst(main.text); text = `source ("/work/${main.name}");`; }
      else if (k.inputs) {
        text = `source ("/work/${main.name}");`;
        con.system(`${main.name} defines the function ${k.name}, which needs ${k.inputs === 1 ? "an input" : `${k.inputs} inputs`}. Call it below, for example ${k.name}(${Array.from({ length: k.inputs }, (_, i) => i + 2).join(", ")})`);
      }
      else if (/^[A-Za-z]\w*$/.test(stem)) text = stem;
      else con.system(`A file that defines a function must have a name such as ${k.name || "main"}.m, without spaces or dashes.`, "k-hint");
    }
    return new Promise((resolve) => {
      const finish = (r) => { if (!this.current) return; this.current = null; con.cancelInput(); resolve({ compiled: true, files: [...this.files].map(([name, data]) => ({ name, data })), ...r }); };
      this.current = { finish, prompt: false };
      w.onmessage = ({ data: m }) => this.message(m, ctx, stdin);
      w.onerror = (e) => this.failed("Internal error: " + (e.message || "worker failed"));
      ctx.onStatus("Running…");
      w.postMessage({ type: "run", files: ctx.files.map((f) => ({ name: f.name, data: f.data || enc.encode(f.text) })), text, first, keep: !!this.keep, stdin: stdin.config() });
    });
  }

  async message(m, ctx, stdin) {
    const con = ctx.console;
    switch (m.type) {
      case "output": for (const [s, t] of m.chunks) con.write(t, s === "stderr" ? "err" : "out"); break;
      case "stdin-request": ctx.onStatus("The program waits for input"); await stdin.answer(this.worker); ctx.onStatus("Running…"); break;
      case "ask": {
        if (!this.current) break;
        this.current.prompt = true;
        con.write(m.prompt, "info");
        ctx.onStatus(m.more ? "Go on, until the last end" : "Type a command");
        const line = await con.readLine();
        if (!this.current) break;                              // Run again, or Stop
        this.current.prompt = false;
        ctx.onStatus("Running…");
        this.worker.postMessage({ type: "line", text: line });
        break;
      }
      case "note": con.system(m.text); break;
      case "clear": con.write("\x1b[2J"); break;
      case "figure": this.figures?.show(m.data); break;
      case "figures": this.figures?.keep(m.list); break;
      case "print": { const jpg = /\.jpe?g$/i.test(m.name), png = await this.figures?.picture(m.figure, { type: jpg ? "image/jpeg" : "image/png", dpi: m.dpi || 150 }); if (png) this.wrote([{ name: m.name, data: new Uint8Array(await png.arrayBuffer()) }], ctx, true); break; }
      case "sound": this.sound(m); break;
      case "vars": this.onVars?.(m.list); break;
      case "problem": this.problem(m, ctx); break;
      case "files": this.wrote(m.files, ctx); break;
      case "exit": this.current?.finish({ code: m.code }); this.restart(); break;
      case "fatal": this.failed(m.message.split("\n")[0]); break;
    }
  }

  /** sound(y, fs): one after another, as MATLAB plays them */
  sound({ n, channels, rate, data }) {
    try {
      const a = (this.audio ||= new AudioContext()), b = a.createBuffer(Math.min(2, channels), n, Math.min(96000, Math.max(3000, rate))), s = a.createBufferSource();
      for (let c = 0; c < b.numberOfChannels; c++) b.copyToChannel(data.subarray(c * n, (c + 1) * n), c);
      s.buffer = b;
      s.connect(a.destination);
      s.start(this.soundEnd = Math.max(a.currentTime, this.soundEnd || 0));
      this.soundEnd += b.duration;
      (this.sounds ||= new Set()).add(s);
      s.onended = () => this.sounds.delete(s);
    } catch { /* no sound on this computer */ }
  }
  silence() { for (const s of this.sounds || []) try { s.stop(); } catch { /* ended */ } this.soundEnd = 0; }

  wrote(files, ctx, toOctave) {
    for (const f of files) this.files.set(f.name, f.data);
    if (toOctave) this.worker.postMessage({ type: "file", files });
    ctx.onFiles?.([...this.files].map(([name, data]) => ({ name, data })));
  }

  /** A block without its end, or an end too many: where it begins (Octave only says "syntax error", at the end of the file). */
  missing(name, ctx) {
    const f = ctx.files.find((x) => x.name === name), open = f && f.text && scan(f.text).open;
    if (!open || !open.length) return "";
    const b = open[open.length - 1];
    return `the "${b.word}" of line ${b.line} has no "end"`;
  }

  /** An error, as "main.m:3:5: error: ...", so that a click leads to its line. */
  problem(m, ctx) {
    const at = (f) => f.file.startsWith("/work/") || (!f.file && f.line > 0 && f.name && !/^@<|^__/.test(f.name)), frames = m.stack.filter((f) => !/^\/lab\//.test(f.file) && f.line > 0);
    let text = m.message.replace(/\s+$/, "").replace(/\/work\//g, ""), place = "";
    const parse = /^(?:parse error:?\s*)?([\s\S]*?) near line (\d+)(?:, column (\d+))?(?: (?:in|of) file (\S+))?([\s\S]*)$/.exec(text);
    if (m.identifier === "Octave:parse-error" && parse) {
      const why = parse[4] && this.missing(parse[4], ctx);
      place = parse[4] ? `${parse[4]}:${parse[2]}:${+parse[3] ? parse[3] + ":" : ""} ` : "";
      text = parse[1].trim() + (parse[5].trim() ? "\n" + parse[5].trim() : "") + (why ? `: ${why}` : "");
    } else {
      const f = frames.find(at);
      if (f) place = `${f.file ? f.file.slice(6) : ctx.main}:${f.line}:${f.column > 0 ? f.column + ":" : ""} `;
      if (f) text = text.replace(/ near line \d+, column \d+$/, "");
      if (frames.length > 1) text += "\ncalled from\n" + frames.map((x) => `    ${x.name} at line ${x.line}${x.column > 0 ? ` column ${x.column}` : ""}`).join("\n");
    }
    if (/\b(UMFPACK|CHOLMOD|CXSPARSE|SPQR)\b/.test(text)) text += "\nThis part of Octave, for sparse matrices, does not exist for browsers. Write full:  x = full (A) \\ b";
    if (place) ctx.showLog(`${place}error: ${text}`); else ctx.console.write(`error: ${text}\n`, "err");
  }

  failed(message) {
    this.current?.finish({ code: null, trap: message + " The variables are gone; the next Run starts Octave again." });
    this.restart();
  }

  restart() {
    this.worker.terminate();
    this.ready = null;
    this.onVars?.([]);
    this.load().then(() => this.onReady?.(), () => {});
  }

  /** Run was pressed at the >> prompt: the session goes on with the changed program. */
  again() {
    if (this.current?.prompt) this.current.finish({ code: 0 }); else this.stop();
  }

  stop() {
    this.silence();
    if (!this.current) return;
    if (this.current.prompt) { this.current.finish({ stopped: true }); return; }
    this.current.finish({ stopped: true, note: "Octave was in the middle of a command: its variables are gone." });
    this.restart();
  }
}
