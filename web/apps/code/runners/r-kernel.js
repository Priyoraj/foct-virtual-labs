// An R kernel for the Jupyter notebook (JupyterLite): its cells run in the R lab's worker, r-worker.js. The notebook finds
// this file through a small extension, tools/jupyterlite/r-extension.js, which setup.py puts there.

import { StdinHost } from "./stdin.js";
import { hintsFor } from "../hints.js";

const MAX_FILE = 200 * 2 ** 20;
const LOGO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
  '<rect width="64" height="64" rx="12" fill="#276dc3"/><path d="M12 0h30L0 42V12A12 12 0 0 1 12 0z" fill="#8b919b"/>' +
  '<text x="32" y="45" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="700" fill="#fff" text-anchor="middle">R</text></svg>');

const base64 = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};
const asText = (bytes) => {                 // null when it is no text
  try { return bytes.includes(0) ? null : new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
};
async function png({ width, height, data }) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
  return base64(new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()));
}

/** What help is wanted for: the name at the cursor or, between the brackets of a call, the function */
function nameAt(code, at) {
  const names = [...code.matchAll(/[A-Za-z.][\w.]*(?:(?::::?|[$@])[A-Za-z.][\w.]*)*/g)];
  const here = names.find((m) => m.index <= at && at <= m.index + m[0].length);
  if (here) return here[0];
  for (let i = at - 1, depth = 0; i >= 0; i--) {
    if (code[i] === ")") depth++;
    else if (code[i] === "(" && depth-- === 0) return names.find((m) => m.index + m[0].length === i)?.[0];
  }
}

/** The extension's plugins, made with JupyterLite's own classes */
export function plugins({ BaseKernel, IKernelSpecs, IKernelClient }) {
  const kernels = new Map();

  class RKernel extends BaseKernel {
    constructor({ contents, ...options }) {
      super(options);
      kernels.set(this.id, this);
      this.contents = contents;             // the notebook's files, in the browser
      this.folder = options.location || "";
      contents.fileChanged.connect(this.look, this);
      this.start();
    }

    start() {
      this.known = new Map();               // the files that R has, and from when they are
      this.look();
      this.interrupt = crossOriginIsolated ? new Int8Array(new SharedArrayBuffer(1)) : null;
      this.worker = new Worker(new URL("./r-worker.js", import.meta.url));
      this.started = new Promise((resolve, reject) => {
        this.worker.onmessage = ({ data }) => (data.type === "ready" ? resolve(data.version) : reject(new Error(data.message)));
        this.worker.onerror = (e) => reject(new Error(e.message || "R could not start."));
      });
      this.started.catch(() => {});         // the first cell says it
      this.worker.postMessage({ type: "init", interrupt: this.interrupt });
    }

    look() { this.changed = true; }         // for new files, before the next cell

    dispose() {
      if (this.isDisposed) return;
      this.contents.fileChanged.disconnect(this.look, this);
      this.worker.terminate();
      kernels.delete(this.id);
      super.dispose();
    }

    async kernelInfoRequest() {
      const version = await this.started.catch(() => "");
      return { status: "ok", protocol_version: "5.3", implementation: "FoCT Virtual Labs", implementation_version: "1.0",
               banner: `R ${version}`, help_links: [{ text: "R manuals", url: "https://cran.r-project.org/manuals.html" }],
               language_info: { name: "R", version, mimetype: "text/x-r-source", file_extension: ".r",
                                codemirror_mode: "r", pygments_lexer: "r", nbconvert_exporter: "script" } };
    }

    async executeRequest({ code }) {
      const count = this.executionCount;
      try { await this.started; } catch (e) { return this.failed(e.message); }
      if (this.interrupt) this.interrupt[0] = 0;
      const mode = "Suspending" in WebAssembly ? "jspi" : crossOriginIsolated ? "sab" : "batch";
      const stdin = new StdinHost(mode, "", { readLine: () => new Promise((resolve) => { this.answer = resolve; }) });
      const shown = new Set();
      let printed = "", error = "";
      const take = async (m) => {
        if (m.type === "output") {
          for (const [kind, text] of m.chunks) {
            printed += text;
            if (kind === "err") error += text;
            else this.stream({ name: kind === "stdout" ? "stdout" : "stderr", text });
          }
        } else if (m.type === "loading") this.stream({ name: "stdout", text: m.text });
        else if (m.type === "loaded") this.clearOutput({ wait: false });
        else if (m.type === "display") this.displayData({ data: m.data, metadata: {} });
        else if (m.type === "plot") {       // it comes again, with the same number, when a line of the cell adds to it
          const content = { data: { "image/png": await png(m) }, metadata: { "image/png": { width: m.width / 2, height: m.height / 2 } },
                            transient: { display_id: `${this.id}-${count}-${m.id}` } };
          if (shown.has(m.id)) this.updateDisplayData(content); else this.displayData(content);
          shown.add(m.id);
        } else if (m.type === "stdin-request") {
          this.inputRequest({ prompt: m.prompt, password: false });
          stdin.answer(this.worker);
        }
      };
      this.running = true;
      const files = await this.newFiles();
      const end = await new Promise((resolve) => {
        let last = Promise.resolve();       // one after the other: a picture takes a moment
        this.worker.onmessage = ({ data: m }) => { last = last.then(() => (m.type === "exit" ? resolve(m) : take(m))); };
        this.worker.onerror = (e) => resolve({ broken: true, message: e.message });
        this.worker.postMessage({ type: "cell", code, name: `cell [${count}]`, files, stdin: stdin.config() });
      });
      this.running = false;
      this.answer = null;
      await this.keep(end.files || [], end.gone || []);
      if (end.broken) {
        this.worker.terminate();
        this.start();
        return this.failed("R starts again, without what the cells have made: run them again from the top.");
      }
      if (end.stopped) return this.failed("Stopped.", "Interrupted");
      if (!error) return { status: "ok", execution_count: count, user_expressions: {} };
      const reply = this.failed(error.trimEnd());
      const hints = await hintsFor({ runner: "r" }, [{ name: "main.R", text: code }, ...[...this.known.keys()].map((name) => ({ name }))], printed, true);
      for (const hint of hints) this.stream({ name: "stderr", text: `${hint}\n` });
      return reply;
    }

    failed(text, ename = "Error") {
      const content = { ename, evalue: text.split("\n")[0].replace(/^Error( in [^:]*)? ?: ?/, ""), traceback: [text] };
      this.publishExecuteError(content);
      return { status: "error", execution_count: this.executionCount, ...content };
    }

    inputReply({ value }) { this.answer?.(`${value}\n`); }

    /** The notebook's Stop button. In the middle of a calculation, only a page in secure mode reaches R. */
    stop() {
      if (!this.running) return;
      if (this.interrupt) this.interrupt[0] = 2;
      this.worker.postMessage({ type: "stop" });
      if (this.answer) this.answer(null);
      else if (!this.interrupt) {
        this.stream({ name: "stderr", text: "R cannot be stopped in the middle of a cell here. To end it, restart the kernel: Kernel > Restart Kernel\n" });
      }
    }

    /** Asks R between two cells: a function of r-boot.R and what it gets -> its lines */
    async ask(name, ...args) {
      try { await this.started; } catch { return []; }
      return new Promise((resolve) => {
        this.worker.onmessage = ({ data }) => { if (data.type === "answer") resolve(data.value); };
        this.worker.postMessage({ type: "ask", name, args });
      });
    }

    async completeRequest({ code, cursor_pos }) {
      const [from = cursor_pos, ...matches] = await this.ask("complete", code, cursor_pos);
      return { status: "ok", matches, cursor_start: +from, cursor_end: cursor_pos, metadata: {} };
    }

    async inspectRequest({ code, cursor_pos }) {
      const name = nameAt(code, [...code].slice(0, cursor_pos).join("").length);
      const lines = name ? await this.ask("describe", name) : [];
      return { status: "ok", found: lines.length > 0, data: lines.length ? { "text/plain": lines.join("\n") } : {}, metadata: {} };
    }

    async isCompleteRequest({ code }) {
      const [status = "unknown"] = await this.ask("finished", code);
      return { status, ...(status === "incomplete" && { indent: "  " }) };
    }

    async commInfoRequest() { return { status: "ok", comms: {} }; }
    async commOpen() {}
    async commMsg() {}
    async commClose() {}

    // ---------------------------------------------------------------- the files beside the notebook
    /** Those that are new or have changed since the last cell */
    async newFiles() {
      if (!this.changed) return [];
      this.changed = false;
      const files = [];
      const look = async (folder, to) => {
        for (const f of (await this.contents.get(folder, { content: true })).content) {
          const name = to + f.name;
          if (f.type === "directory") await look(f.path, `${name}/`);
          else if (f.type !== "notebook" && this.known.get(name) !== f.last_modified && !(f.size > MAX_FILE)) {
            const { content, format } = await this.contents.get(f.path, { content: true });
            files.push({ name, data: format === "base64" ? Uint8Array.from(atob(content), (c) => c.charCodeAt(0))
              : new TextEncoder().encode(format === "json" ? JSON.stringify(content, null, 2) : content) });
            this.known.set(name, f.last_modified);
          }
        }
      };
      try { await look(this.folder, ""); } catch (e) { console.warn(e); }
      return files;
    }

    /** What a cell has written, or deleted, is so in the notebook's file list too */
    async keep(files, gone) {
      const path = (name) => (this.folder ? `${this.folder}/${name}` : name);
      try {
        for (const { name, data } of files) {
          const folders = name.split("/").slice(0, -1);
          for (let i = 1; i <= folders.length; i++) await this.makeFolder(path(folders.slice(0, i).join("/")));
          const text = asText(data);
          const { last_modified } = await this.contents.save(path(name), { type: "file", name: name.split("/").pop(), path: path(name),
            format: text === null ? "base64" : "text", content: text ?? base64(data) });
          this.known.set(name, last_modified);
        }
        for (const name of gone) {
          this.known.delete(name);
          await this.contents.delete(path(name));
        }
      } catch (e) { console.warn(e); }
    }

    async makeFolder(path) {
      if (await this.contents.get(path, { content: false }).catch(() => null)) return;
      const made = await this.contents.newUntitled({ path: path.split("/").slice(0, -1).join("/"), type: "directory" });
      await this.contents.rename(made.path, path);
    }
  }

  return [{
    id: "foct-r-kernel:kernel",
    description: "R in the notebook",
    autoStart: true,
    requires: [IKernelSpecs, IKernelClient],
    activate({ serviceManager: { contents } }, specs, client) {
      // "ir" is the name of R's kernel elsewhere too, so notebooks from there open with it
      specs.register({ spec: { name: "ir", display_name: "R", language: "R", argv: [], resources: { "logo-svg": LOGO, "logo-64x64": LOGO } },
                       create: async (options) => new RKernel({ ...options, contents }) });
      const interrupt = client.interrupt.bind(client);
      client.interrupt = (id) => {
        kernels.get(id)?.stop();
        return interrupt(id);               // the cells that wait
      };
    },
  }];
}
