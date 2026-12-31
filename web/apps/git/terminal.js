// The terminal of the Git lab: output with the colours of Git, one line of input with history and completion by Tab.
import { el } from "/assets/js/lab.js";

const span = (cls, text) => el("span", { class: cls }, text);
/** (HEAD -> main, tag: v1, origin/main) in Git's colours */
function refs(text) {
  const out = [span("y", " (")];
  text.split(", ").forEach((r, i) => {
    if (i) out.push(span("y", ", "));
    const m = /^HEAD -> (.*)$/.exec(r);
    out.push(...(m ? [span("c", "HEAD -> "), span("g", m[1])] : [span(r === "HEAD" ? "c" : r.startsWith("tag: ") ? "y" : r.includes("/") ? "r" : "g", r)]));
  });
  out.push(span("y", ")"));
  return out;
}
/** The lines that a git command wrote, in the colours that Git uses in a terminal */
export function paint(command, text) {
  const m = /^\s*(?:.*(?:&&|;)\s*)?git\s+(?:-[cC]\s+\S+\s+|--no-pager\s+)*([\w-]+)(.*)$/.exec(command.trim().split("\n").pop()), sub = m ? m[1] : "", out = [];
  let part = "", patch = false;
  for (const line of text.split(/(?<=\n)/)) {
    const l = line.replace(/\n$/, ""), end = line.slice(l.length);
    let x;
    if (/^(fatal|error|bash):/.test(l) || /^CONFLICT/.test(l)) out.push(span("r", l));
    else if (/^(hint|warning):/.test(l)) out.push(span("y", l));
    else if (!m) out.push(l);
    else if (sub === "status" || (sub === "commit" && /^\t|^Changes|^Untracked|^Unmerged|^On branch/.test(l)) || (sub === "stash" && /^\t|^Changes|^Untracked/.test(l))) {
      if (/^(Changes to be|Changes not|Untracked|Unmerged)/.test(l)) part = l.startsWith("Changes to be") ? "g" : "r";
      if (l.startsWith("\t")) out.push(span(part, l));
      else if ((x = /^([MADRCU? ])([MADRCU? ]) (.*)$/.exec(l))) out.push(span(x[1] === "?" ? "r" : "g", x[1]), span("r", x[2]), ` ${x[3]}`);
      else out.push(l);
    } else if (/^(diff|show|log|stash|blame)$/.test(sub) && (patch || /^diff --/.test(l)) && !/^([*|\\/ ]*)commit [\da-f]{40}/.test(l)) {
      patch = true;
      out.push(/^@@/.test(l) ? span("c", l) : /^(diff|index|---|\+\+\+|new file|deleted file|similarity|rename|old mode|new mode)/.test(l) ? span("b", l) : /^ ?\+/.test(l) ? span("g", l) : /^ ?-/.test(l) ? span("r", l) : l);
    } else if ((x = /^([*|\\/_ ]*)(commit [\da-f]{40})(?: \((.*)\))?$/.exec(l))) { patch = false; out.push(span("r", x[1]), span("y", x[2]), ...(x[3] ? refs(x[3]) : [])); }
    else if (/^(log|show|reflog|stash|rev-list)$/.test(sub) && (x = /^([*|\\/_ ]*)([\da-f]{7,40})(?: \(([^)]*)\))?( .*|)$/.exec(l))) out.push(span("r", x[1]), span("y", x[2]), ...(x[3] && /HEAD|tag:|\/|^[\w.-]+(, |$)/.test(x[3]) ? refs(x[3]) : x[3] ? [` (${x[3]})`] : []), x[4]);
    else if (/^(log|show)$/.test(sub) && (x = /^([*|\\/_ ]+)$/.exec(l))) out.push(span("r", l));
    else if (sub === "branch" && l.startsWith("* ")) out.push("* ", span("g", l.slice(2)));
    else if (sub === "branch" && /^\s+remotes\//.test(l)) out.push(span("r", l));
    else if ((x = /^( .*\| +\d+ )(\+*)(-*)$/.exec(l))) out.push(x[1], span("g", x[2]), span("r", x[3]));
    else out.push(l);
    if (end) out.push(end);
  }
  return out;
}

export class Terminal {
  /** prompt() → the prompt's parts; run(line) does the work; complete(text) → { start, list } for Tab */
  constructor(root, { prompt, run, complete, stop }) {
    Object.assign(this, { root, prompt, run, complete, stop });
    this.out = el("div", { class: "t-out" });
    this.input = el("input", { type: "text", spellcheck: false, autocomplete: "off", autocapitalize: "off", "aria-label": "Command" });
    this.label = el("span", { class: "t-prompt" });
    this.line = el("div", { class: "t-line" }, this.label, this.input);
    root.append(this.out, this.line);
    this.history = [];
    this.at = 0;
    this.pending = "";                                                              // the lines of a command that is not finished
    this.queue = [];
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.input.addEventListener("paste", (e) => {
      const text = (e.clipboardData?.getData("text") || "").replace(/\r\n?/g, "\n");
      if (!text.includes("\n")) return;
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b, value } = this.input, lines = (value.slice(0, a) + text + value.slice(b)).split("\n");
      this.input.value = lines.pop();
      this.queue.push(...lines);
      this.next();
    });
    root.addEventListener("mouseup", () => { if (!String(getSelection())) this.focus(); });
    this.show();
  }
  focus() { this.input.focus({ preventScroll: true }); }
  show() {
    this.label.replaceChildren(...(this.pending ? ["> "] : this.prompt()));
    this.line.hidden = this.busy;
    this.root.scrollTop = this.root.scrollHeight;
  }
  clear() { this.out.textContent = ""; this.show(); }
  print(parts) {
    const stick = this.root.scrollHeight - this.root.scrollTop - this.root.clientHeight < 60, box = el("div", { class: "t-text" });
    box.append(...(Array.isArray(parts) ? parts : [parts]));
    this.out.append(box);
    while (this.out.childNodes.length > 1500) this.out.firstChild.remove();
    if (stick) this.root.scrollTop = this.root.scrollHeight;
    return box;
  }
  /** Output of a command: "\r" writes over the line, as progress messages do */
  output(command, text) {
    if (!text) return;
    if (/\x1b\[2J|\x1bc/.test(text)) { this.out.textContent = ""; text = text.slice(Math.max(text.lastIndexOf("\x1b[2J") + 4, text.lastIndexOf("\x1bc") + 2)); }
    text = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[^\n]*\r(?!\n)/g, "").replace(/\r\n/g, "\n");
    if (text.length > 300000) text = `${text.slice(0, 300000)}\n… (too long to show)\n`;
    if (text) this.print(paint(command, text.replace(/\n$/, "")));
  }
  /** Types a command, as a click on a step of the guide does. Resolves when it has run. */
  type(line) { return new Promise((resolve) => { this.queue.push({ line, resolve }); this.next(); }); }
  async next() {
    if (this.busy || !this.queue.length) return;
    const item = this.queue.shift(), line = typeof item === "string" ? item : item.line;
    await this.enter(line);
    item.resolve?.();
    this.next();
  }
  async enter(line) {
    this.print([el("span", { class: "t-prompt" }, ...(this.pending ? ["> "] : this.prompt())), el("span", { class: "t-in" }, line)]);
    this.input.value = "";
    const all = this.pending ? `${this.pending}\n${line}` : line;
    if (line.trim() && this.history.at(-1) !== line) this.history.push(line);
    if (this.history.length > 400) this.history.splice(0, 100);
    this.at = this.history.length;
    if (!all.trim()) { this.pending = ""; this.show(); return; }
    this.busy = true;
    this.show();
    let more = false;
    try { more = await this.run(all); } finally { this.busy = false; }
    this.pending = more ? all : "";
    this.show();
    if (document.activeElement === document.body) this.focus();
  }
  key(e) {
    const i = this.input, ctrl = e.ctrlKey && !e.altKey && !e.metaKey, k = e.key.toLowerCase();
    if (k !== "tab") this.tabs = 0;
    if (k === "enter") { e.preventDefault(); this.queue.push(i.value); this.next(); }
    else if (k === "arrowup" || k === "arrowdown") {
      e.preventDefault();
      if (this.at === this.history.length) this.draft = i.value;
      this.at = Math.min(this.history.length, Math.max(0, this.at + (k === "arrowup" ? -1 : 1)));
      i.value = this.at === this.history.length ? this.draft || "" : this.history[this.at];
      requestAnimationFrame(() => i.setSelectionRange(i.value.length, i.value.length));
    } else if (k === "tab" && !e.shiftKey && !ctrl) { e.preventDefault(); this.tab(); }
    else if (ctrl && k === "c" && i.selectionStart === i.selectionEnd && !String(getSelection())) { e.preventDefault(); this.interrupt(); }
    else if (ctrl && k === "l") { e.preventDefault(); this.clear(); }
    else if (ctrl && k === "u") { e.preventDefault(); i.value = i.value.slice(i.selectionStart); i.setSelectionRange(0, 0); }
    else if (ctrl && k === "k") { e.preventDefault(); i.value = i.value.slice(0, i.selectionStart); }
  }
  interrupt() {
    this.queue.length = 0;
    if (this.busy) { this.stop(); return; }
    this.print([el("span", { class: "t-prompt" }, ...(this.pending ? ["> "] : this.prompt())), `${this.input.value}^C`]);
    this.input.value = this.pending = "";
    this.show();
  }
  async tab() {
    const i = this.input, before = i.value.slice(0, i.selectionStart), after = i.value.slice(i.selectionStart), { start, list } = await this.complete(before);
    if (!list.length) return;
    const typed = before.slice(start), common = list.reduce((a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return a.slice(0, n); });
    if (list.length === 1 || common.length > typed.length) {
      const text = before.slice(0, start) + common + (list.length === 1 && !common.endsWith("/") ? " " : "");
      i.value = text + after;
      i.setSelectionRange(text.length, text.length);
      this.tabs = 0;
    } else if (++this.tabs > 1) { this.print([el("span", { class: "t-prompt" }, ...this.prompt()), before]); this.print(list.slice(0, 200).join("   ")); this.tabs = 0; this.show(); }
  }
}
