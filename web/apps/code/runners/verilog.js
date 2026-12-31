// Main-thread side of the Verilog runner (see runners.js for what a runner has to offer), and which files make one design.
const enc = new TextEncoder();
const isSource = (n) => /\.(v|sv)$/i.test(n);
/** A module without ports: it stands on top of the design, as a test bench does. */
const isBench = (code) => /\b(?:module|program)\s+(?:automatic\s+|static\s+)?[A-Za-z_]\w*\s*(?:#\s*\((?:[^()]|\([^()]*\))*\)\s*)?(?:\(\s*\)\s*)?;/.test(code);
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, " ");

/** The files for `main`: those with the modules that it uses, and theirs; for a design without a test bench also the bench
 *  that tests it. Another exercise in another tab stays out: two test benches would run at once. */
export function designFiles(all, main) {
  const info = new Map(all.filter((f) => isSource(f.name) && typeof f.text === "string").map((f) => {
    const code = strip(f.text);
    return [f, { modules: [...code.matchAll(/\b(?:module|interface|package|program)\s+(?:automatic\s+|static\s+)?([A-Za-z_]\w*)/g)].map((m) => m[1]), words: new Set(code.match(/[A-Za-z_]\w*/g) || []), bench: isBench(code) }];
  }));
  const chosen = [main], uses = (a, b) => a !== b && info.get(b).modules.some((m) => info.get(a).words.has(m) && !info.get(a).modules.includes(m));
  const grow = () => { for (const f of chosen) for (const g of info.keys()) if (!chosen.includes(g) && uses(f, g) && !clash(g)) chosen.push(g); };
  const clash = (g) => chosen.some((f) => info.get(f).modules.some((m) => info.get(g).modules.includes(m)));
  grow();
  if (!chosen.some((f) => info.get(f).bench)) {
    const bench = [...info.keys()].find((g) => !chosen.includes(g) && info.get(g).bench && uses(g, main) && !clash(g));
    if (bench) { chosen.push(bench); grow(); }
  }
  return [...chosen, ...all.filter((f) => !isSource(f.name))];
}

/** Without $dumpvars in the program every signal is recorded, so that there are always waveforms to look at. */
const RECORDER = "module foct_recorder;\n  initial begin $dumpfile(\"waves.vcd\"); $dumpvars; end\nendmodule\n";

const ENDLESS = "The simulation did not end by itself, so it was stopped. The waves show its beginning. Add an end to the test bench, for example:  initial #200 $finish;";

export class VerilogRunner {
  constructor() {
    this.engine = "Icarus Verilog 12";
    this.worker = null;
    this.ready = null;
    this.current = null;
  }

  load(onProgress) {
    if (this.ready) return this.ready;
    this.worker = new Worker(new URL("./verilog-worker.js", import.meta.url), { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = ({ data: m }) => {
        if (m.type === "progress") onProgress?.(m.value); else if (m.type === "ready") resolve(); else if (m.type === "fatal") reject(new Error(m.message));
      };
      this.worker.onerror = (e) => reject(new Error(e.message || "Icarus Verilog could not start."));
    });
    this.worker.postMessage({ type: "init" });
    this.ready.catch(() => { this.ready = null; this.worker?.terminate(); });
    return this.ready;
  }

  async run(ctx) {
    await this.load(ctx.onProgress);
    ctx.onStatus("Compiling…");
    const files = ctx.files.map((f) => ({ name: f.name, data: f.data || enc.encode(f.text) }));
    const sources = files.filter((f) => isSource(f.name)).map((f) => f.name);
    const code = ctx.files.filter((f) => isSource(f.name)).map((f) => strip(f.text)).join("\n");
    const bench = isBench(code), own = /\$dumpvars\b/.test(code);
    if (!own && bench) { files.push({ name: "foct_recorder.v", data: enc.encode(RECORDER) }); sources.push("foct_recorder.v"); }
    ctx.console.plots.clear();
    return new Promise((resolve) => {
      let watch = 0;
      const finish = (r) => { if (!this.current) return; clearTimeout(watch); this.current = null; resolve({ compiled: true, ...r }); };
      this.current = { finish };
      this.worker.onmessage = ({ data: m }) => {
        if (m.type === "output") {
          for (const [s, t] of m.chunks) {                            // without what Icarus says about the recording
            const text = own ? t : t.replace(/^(VCD info: dumpfile waves\.vcd|VCD warning: (\$dumpvars: Package|array word)).*\n?/gm, "");
            if (text) ctx.console.write(text, s === "stderr" ? "err" : "out");
          }
        }
        else if (m.type === "compiled") {
          // "main.v:5: syntax error" gets the word that the editor looks for
          const log = (m.log || "").replace(/^([^\s:]+:\d+): (syntax error.*|parse error.*)$/gm, "$1: error: $2").replace(/^I give up\.\n?/gm, "").replace(/^.*foct_recorder.*\n?/gm, "");
          ctx.onCompiled({ ok: m.ok, log, ms: m.ms });
          if (m.ok) {
            ctx.onStatus("Simulating…");
            watch = setTimeout(() => { this.restart(); finish({ code: 0, note: ENDLESS }); }, 14000);        // one that writes nothing cannot stop itself
          } else { this.current = null; resolve({ compiled: false }); }
        } else if (m.type === "exit") {
          const note = m.stopped ? ENDLESS : !bench ? "There is no test bench: a module on its own does nothing in a simulation. Add a module with an initial block that sets its inputs (see the examples)." : "";
          finish({ code: m.stopped ? 0 : m.code, ms: m.ms, files: m.files, note });
        } else if (m.type === "fatal") finish({ code: null, trap: m.message });
      };
      this.worker.onerror = (e) => finish({ code: null, trap: "Internal error: " + (e.message || "worker failed") });
      this.worker.postMessage({ type: "run", files, sources, preset: ctx.preset });
    });
  }

  restart() {
    this.worker.terminate();
    this.ready = null;
    this.load().then(() => this.onReady?.(), () => {});
  }

  stop() {
    if (!this.current) return;
    this.restart();
    this.current.finish({ stopped: true });
  }
}
