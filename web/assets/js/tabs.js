// FoCT Virtual Labs - file tabs over one Monaco editor, for the labs that hold scripts (SQL, MongoDB, SPICE, the
// OS Lab), like the code IDE's. Each tab is a file of its own: the questions of a lab exam go in separate tabs, and exam
// mode sends every tab to the teacher as its own file (exam.js reads the same storage key). The tabs are kept
// in this browser ({ tabs: [{ name, text, saved }], active, at }); "saved" is what was last saved to the PC.
import { modal, prompt, toast } from "/assets/js/foct.js";

const NAME_RE = /^[\w.\- ]{1,60}$/;

export class EditorTabs {
  /**
   * monaco, editor  the lab's Monaco and its editor (created with model: null)
   * bar             the element that holds the tabs
   * key             where the tabs are kept (localStorage)
   * oldKey          the lab's earlier single draft (plain text), moved into a tab once
   * language        Monaco language of the tabs, or a function of the tab's name
   * ext, exts       extension of new tabs (".sql"), and the extensions a tab name may have (/\.(sql|txt)$/i)
   * base            name of the first tab without its extension ("query"); new tabs are query2, query3 ...
   * template(name)  text of a new tab
   * tabSize         indentation of the tabs (optional)
   * onChange(tab)   another tab became active, or the active one was renamed
   * onSaved(files)  the tabs were kept in this browser: [{ name, text }] (optional)
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.tabs = [];
    this.active = null;
    this.timer = 0;
    this.pending = false;
    // Only changes not saved yet: what another page wrote meanwhile (exam mode putting work back) stays.
    window.addEventListener("pagehide", () => { if (this.pending) this.saveNow(); });
    window.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || !e.altKey || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== "n") return;
      e.preventDefault();
      this.newTab();
    });
    this.editor.addCommand(this.monaco.KeyMod.Alt | this.monaco.KeyCode.KeyN, () => this.newTab());
  }

  /** Bring back the tabs kept in this browser, or start with one tab holding firstText. */
  restore(firstText) {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(this.key) || "null"); } catch { /* blocked or damaged */ }
    for (const t of (data && Array.isArray(data.tabs) ? data.tabs : [])) {
      if (!t || typeof t.text !== "string" || this.find(this.clean(t.name))) continue;   // (names put back by exam mode are tidied)
      this.add(t.name, t.text, { saved: typeof t.saved === "string" ? t.saved : t.text, activate: false });
    }
    let old = null;
    try { old = this.oldKey ? localStorage.getItem(this.oldKey) : null; } catch { /* blocked */ }
    if (old != null) {                     // the draft of the lab before it had tabs
      if (old.trim() && !this.tabs.some((t) => t.model.getValue() === old)) this.add(this.free(this.base), old, { activate: false });
      try { localStorage.removeItem(this.oldKey); } catch { /* blocked */ }
    }
    if (!this.tabs.length) this.add(this.base + this.ext, firstText, { activate: false });
    this.activate(this.find(this.clean(data && data.active)) || this.tabs[0]);
    this.saveNow();
  }

  find(name) {
    return this.tabs.find((t) => t.name === name) || null;
  }

  /** The first name base, base2, base3 ... (with the extension) that no tab has. */
  free(stem) {
    for (let n = 1; ; n++) {
      const name = `${stem}${n > 1 ? n : ""}${this.ext}`;
      if (!this.find(name)) return name;
    }
  }

  /** A name a tab can have: letters, digits, spaces, dots, dashes, underscores, and one of the lab's extensions. */
  clean(name) {
    let n = String(name || "").trim().replace(/[^\w.\- ]+/g, "_").replace(/^[ .]+/, "").slice(-50);
    if (n && !this.exts.test(n)) n += this.ext;
    return n && NAME_RE.test(n) ? n : this.free(this.base);
  }

  /** Open text in the tab called name (a new tab, or the one with that name). */
  add(name, text, { saved = text, handle = null, activate = true } = {}) {
    name = this.clean(name);
    let tab = this.find(name);
    if (tab) {
      if (tab.model.getValue() !== text) tab.model.setValue(text);
      tab.saved = saved;
      tab.handle = handle || tab.handle;
    } else {
      tab = { name, saved, handle, view: null, shown: false };
      tab.model = this.makeModel(tab, text);
      this.tabs.push(tab);
    }
    if (activate) this.activate(tab);
    this.render();
    this.schedule();
    return tab;
  }

  makeModel(tab, text) {
    const uri = this.monaco.Uri.parse(`file:///${this.key}/${encodeURIComponent(tab.name)}`);
    this.monaco.editor.getModel(uri)?.dispose();
    const language = typeof this.language === "function" ? this.language(tab.name) : this.language;
    const model = this.monaco.editor.createModel(text, language, uri);
    if (this.tabSize) model.updateOptions({ tabSize: this.tabSize });
    model.onDidChangeContent(() => {
      if ((model.getValue() !== tab.saved) !== tab.shown) this.render();      // the "not saved" dot
      this.schedule();
    });
    return model;
  }

  activate(tab) {
    if (!tab) return;
    if (this.active && this.active !== tab && this.tabs.includes(this.active)) this.active.view = this.editor.saveViewState();
    const changed = this.active !== tab;
    this.active = tab;
    this.editor.setModel(tab.model);
    if (tab.view) this.editor.restoreViewState(tab.view);
    this.editor.focus();
    this.render();
    this.schedule();
    if (changed) this.onChange?.(tab);
  }

  async close(tab) {
    const text = tab.model.getValue();
    if (text !== tab.saved && text.trim()) {
      const ok = await modal({
        title: `Close ${tab.name}?`,
        html: "<p>This tab has changes that are not saved to your computer. Closing it deletes them.</p>",
        actions: [{ label: "Cancel", value: false }, { label: "Close without saving", value: true, danger: true }],
      });
      if (!ok) return;
    }
    const i = this.tabs.indexOf(tab);
    if (i < 0) return;
    this.tabs.splice(i, 1);
    if (!this.tabs.length) this.add(this.base + this.ext, this.template(this.base + this.ext));
    else if (this.active === tab) this.activate(this.tabs[Math.max(0, i - 1)]);
    tab.model.dispose();
    this.render();
    this.schedule();
  }

  /** Take a tab away without asking (its file was deleted elsewhere). */
  drop(tab) {
    const i = this.tabs.indexOf(tab);
    if (i < 0) return;
    if (this.tabs.length === 1) {
      this.add(this.base + this.ext, this.template(this.base + this.ext));
    } else if (this.active === tab) {
      this.activate(this.tabs[i === 0 ? 1 : i - 1]);
    }
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    tab.model.dispose();
    this.render();
    this.schedule();
  }

  rename(tab, name) {
    const view = this.active === tab ? this.editor.saveViewState() : tab.view;
    const old = tab.model;
    tab.name = name;
    tab.handle = null;
    tab.model = this.makeModel(tab, old.getValue());
    if (this.active === tab) {
      this.editor.setModel(tab.model);
      if (view) this.editor.restoreViewState(view);
    }
    old.dispose();
    this.render();
    this.schedule();
    if (this.active === tab) this.onChange?.(tab);
  }

  async askName(title, value) {
    const typed = await prompt(title, value, `Name, for example q2${this.ext}`);
    if (!typed || !typed.trim()) return null;
    let name = typed.trim();
    if (!this.exts.test(name)) name += this.ext;
    if (!NAME_RE.test(name)) {
      toast("Use only letters, digits, spaces, dots, dashes and underscores.", "bad");
      return null;
    }
    return name;
  }

  /** A new tab, for example for the next question of a lab exam (+, the New button or Alt+N). */
  async newTab() {
    const name = await this.askName("New tab", this.free(this.base));
    if (!name) return;
    if (this.find(name)) return this.activate(this.find(name));
    const tab = this.add(name, this.template(name));
    const blank = tab.model.getLinesContent().findIndex((l) => !l.trim());
    if (blank >= 0) this.editor.setPosition({ lineNumber: blank + 1, column: 1 });
  }

  async askRename(tab) {
    const name = await this.askName("Rename tab", tab.name);
    if (!name || name === tab.name) return;
    if (this.find(name)) {
      toast("A tab with that name is already open.", "bad");
      return;
    }
    this.rename(tab, name);
  }

  /** After saveToDisk(): r = { method, name, handle }. A file picked with "Save as" renames the tab. */
  saved(tab, r) {
    const text = tab.model.getValue();
    if (r.handle) {
      const name = r.name && this.clean(r.name);
      if (name && name !== tab.name && !this.find(name)) this.rename(tab, name);
      tab.handle = r.handle;
    }
    tab.saved = text;
    this.render();
    this.saveNow();
  }

  render() {
    this.bar.textContent = "";
    for (const t of this.tabs) {
      const dirty = t.model.getValue() !== t.saved;
      t.shown = dirty;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ftab" + (t === this.active ? " active" : "") + (dirty ? " dirty" : "");
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(t === this.active));
      b.title = `${t.name}${dirty ? " (not saved to your computer)" : ""}. Double-click to rename.`;
      const label = document.createElement("span");
      label.textContent = t.name;
      const x = document.createElement("span");
      x.className = "x";
      x.textContent = "×";
      x.title = "Close";
      x.onclick = (e) => { e.stopPropagation(); this.close(t); };
      b.append(label, x);
      b.onclick = () => this.activate(t);
      b.ondblclick = () => this.askRename(t);
      b.onauxclick = (e) => { if (e.button === 1) this.close(t); };
      this.bar.appendChild(b);
    }
    const add = document.createElement("button");
    add.type = "button";
    add.className = "ftab-add";
    add.title = "New tab (Alt+N), for example one per question";
    add.setAttribute("aria-label", "New tab");
    add.textContent = "+";
    add.onclick = () => this.newTab();
    this.bar.appendChild(add);
  }

  schedule() {
    clearTimeout(this.timer);
    this.pending = true;
    this.timer = setTimeout(() => this.saveNow(), 400);
  }

  saveNow() {
    clearTimeout(this.timer);
    this.pending = false;
    const tabs = this.tabs.map((t) => ({ name: t.name, text: t.model.getValue(), saved: t.saved }));
    try {
      localStorage.setItem(this.key, JSON.stringify({ tabs, active: this.active && this.active.name, at: Date.now() }));
    } catch { /* storage blocked or full */ }
    this.onSaved?.(tabs.map(({ name, text }) => ({ name, text })));
  }
}
