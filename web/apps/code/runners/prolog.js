// Main-thread side of the Prolog runner: a session with the ?- prompt in the output panel (see runners.js for run() and ctx).
const enc = new TextEncoder();

/** SWI-Prolog's messages about the program as "main.pl:3: warning: ...", which the editor marks. */
export function toDiagnostics(log) {
  const out = [];
  for (const raw of log.replace(/\/work\//g, "").split("\n")) {
    const place = /^(Warning|ERROR): ([^\s:][^:]*):(\d+):(?:(\d+):)?\s*(.*)$/.exec(raw), more = /^(?:Warning|ERROR):\s+(.*)$/.exec(raw);
    if (place) out.push({ at: `${place[2]}:${place[3]}:${place[4] ? +place[4] + 1 + ":" : ""}`, kind: place[1] === "ERROR" ? "error" : "warning", text: place[5] ? [place[5]] : [] });
    else if (more && out.length && out[out.length - 1].at) out[out.length - 1].text.push(more[1]);
    else if (raw.trim()) out.push({ text: [raw] });
  }
  return out.map((d) => (d.at ? `${d.at} ${d.kind}: ${d.text.join("\n    ")}` : d.text.join("\n"))).join("\n");
}

/** Queries that the program suggests in its comments:  %  ?- grandparent(X, asha). */
export const suggestions = (text) => [...new Set([...text.matchAll(/^[ \t]*%.*?\?-[ \t]*(.+?\.)[ \t]*(?:%.*)?$/gm)].map((m) => m[1]))].slice(0, 8);

export class PrologRunner {
  constructor() {
    this.engine = "SWI-Prolog";
    this.worker = null;
    this.ready = null;
    this.current = null;
    this.files = new Map();
  }

  load(onProgress) {
    if (this.ready) return this.ready;
    this.worker = new Worker(new URL("./prolog-worker.js", import.meta.url), { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = ({ data: m }) => {
        if (m.type === "progress") onProgress?.(m.value);
        else if (m.type === "ready") { const v = +m.version; this.engine = `SWI-Prolog ${Math.floor(v / 10000)}.${Math.floor(v / 100) % 100}.${v % 100}`; resolve(); } else if (m.type === "fatal") reject(new Error(m.message));
      };
      this.worker.onerror = (e) => reject(new Error(e.message || "Prolog could not start."));
    });
    this.worker.postMessage({ type: "init" });
    this.ready.catch(() => { this.ready = null; this.worker?.terminate(); });
    return this.ready;
  }

  async run(ctx) {
    await this.load(ctx.onProgress);
    ctx.onStatus("Loading the program…");
    this.files.clear();
    const con = ctx.console, preset = ctx.preset ? ctx.preset.replace(/\r/g, "").split("\n") : [];
    if (preset.length && preset[preset.length - 1] === "") preset.pop();
    const main = ctx.files.find((f) => f.name === ctx.main);
    return new Promise((resolve) => {
      let bar = null;
      const finish = (r) => {
        if (!this.current) return;
        this.current = null;
        bar?.remove();
        con.cancelInput();
        this.restart();                                                          // the next Run gets a Prolog without the old clauses
        resolve({ compiled: true, files: [...this.files].map(([name, data]) => ({ name, data })), ...r });
      };
      this.current = { finish };
      const ask = async ({ kind, prompt }) => {
        if (prompt) con.write(prompt, kind === "query" ? "info" : "out");
        ctx.onStatus(kind === "query" ? "Type a query, ending with a full stop" : kind === "more" ? "; for the next answer, Enter to stop" : "The program waits for input");
        let line;
        if (preset.length && kind !== "more") { line = preset.shift() + "\n"; con.write(line, "in"); } else {
          const wait = con.readLine(kind !== "more");
          if (kind === "more") { bar = this.buttons([["Next answer  ;", ";\n"], ["Stop here", "\n"]], con); con.html(bar); con.focusInput(); }
          line = await wait;
          bar?.remove();
          bar = null;
          if (kind === "more" && line !== null) con.write(/^\s*[;n ]/.test(line) ? ";\n" : ".\n\n", "in");
        }
        if (this.current) this.worker.postMessage({ type: "line", text: line });
        ctx.onStatus("Running…");
      };
      this.worker.onmessage = ({ data: m }) => {
        if (m.type === "output") for (const [s, t] of m.chunks) con.write(t, s === "stderr" ? "err" : "out");
        else if (m.type === "loaded") {
          ctx.onCompiled({ ok: true, log: toDiagnostics(m.log), ms: m.ms });
          const list = suggestions(main?.text || "");
          if (list.length) { const b = this.buttons(list.map((q) => [`?- ${q}`, q + "\n"]), con); b.classList.add("keep"); con.html(b); }
        } else if (m.type === "ask") ask(m);
        else if (m.type === "answer") { if (m.text) con.write(m.text + (m.more ? "" : "\n"), "ok"); if (!m.more) con.write("\n"); } else if (m.type === "files") for (const f of m.files) this.files.set(f.name, f.data);
        else if (m.type === "exit") finish({ code: m.code });
        else if (m.type === "fatal") finish({ code: null, trap: m.message });
      };
      this.worker.onerror = (e) => finish({ code: null, trap: "Internal error: " + (e.message || "worker failed") });
      this.worker.postMessage({ type: "run", main: ctx.main, files: ctx.files.map((f) => ({ name: f.name, data: f.data || enc.encode(f.text) })) });
    });
  }

  /** Buttons that type for the student. */
  buttons(list, con) {
    const box = document.createElement("span");
    box.className = "pl-buttons";
    for (const [label, line] of list) {
      const b = document.createElement("button");
      Object.assign(b, { type: "button", className: "btn btn-sm", textContent: label, onclick: (e) => { e.stopPropagation(); if (con.waitingForInput) con.finishInput(line); } });
      box.append(b);
    }
    return box;
  }

  restart() {
    this.worker.terminate();
    this.ready = null;
    this.load().then(() => this.onReady?.(), () => {});
  }

  stop() { this.current?.finish({ stopped: true }); }
}
