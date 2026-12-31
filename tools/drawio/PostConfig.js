/* FoCT Virtual Labs: draw.io in a lab, and in an exam. tools/setup.py puts this file where draw.io reads it, after its
   program. exam.js tells whether there is an exam: in window.__foctExam, and with a class on the page. */
window.ICONSEARCH_PATH = null;
window.ICON_SERVICE_PATH = null;

(function () {
  const exam = () => (window.__foctExam && window.__foctExam.on ? window.__foctExam : null);
  // During an exam, and when the teacher has hidden this lab's examples, there are no templates. The lab server does
  // not send them then either.
  const noTemplates = () => /\bfoct-(exam|noex)\b/.test(document.documentElement.className);
  const noOpening = () => { const e = exam(); return !!(e && e.opts && e.opts.block_open); };

  // ---- Templates: draw.io leaves them out when it runs offline. File > New shows them, and Insert > Template adds one
  // to the open diagram.
  function setUp(ui) {
    let gallery = null, closed = noOpening();
    const showNew = ui.showNewDialog, openTemplates = ui.openTemplateDialog;
    const opened = () => {
      gallery = ui.dialog;                       // none when the layer is locked
      for (const b of gallery ? gallery.container.querySelectorAll("button") : []) {
        if (b.textContent === mxResources.get("fromTemplateUrl")) b.remove();     // needs a server of draw.io's
      }
    };
    ui.showNewDialog = function () {
      if (noTemplates()) return showNew.apply(ui, arguments);
      ui.isOffline = () => { delete ui.isOffline; return false; };       // it asks this first: offline, for a name only
      showNew.apply(ui, arguments);
      delete ui.isOffline;
      opened();
    };
    ui.openTemplateDialog = function () {
      if (noTemplates()) return;
      openTemplates.apply(ui, arguments);
      opened();
    };
    new MutationObserver(() => {                 // an exam starts or ends while draw.io is open
      if (noTemplates() && gallery && ui.dialog === gallery) ui.hideDialog(true);
      if (noOpening() !== closed) {
        closed = !closed;
        if (ui.scratchpad) ui.loadScratchpad(true);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("beforeunload", () => {       // the last second's changes
      const file = ui.getCurrentFile();
      if (file && file.isModified() && (file.saveDraftThread || file.foctDraft)) file.saveDraft();
    });
    window.addEventListener("storage", (e) => {           // another tab looks for drafts: this one is open here (below)
      const file = ui.getCurrentFile(), key = file && file.foctSaved;
      if (!key || e.key !== ".draft-alive-check" || !e.newValue) return;
      ui.getDatabaseItem(key, (item) => {
        if (item) ui.setDatabaseItem(key, JSON.stringify({ ...JSON.parse(item.data), aliveCheck: e.newValue }));
      });
    });
  }

  // When its first menu is asked for
  const get = Menus.prototype.get, ready = new WeakSet();
  Menus.prototype.get = function (name) {
    const ui = this.editorUi, menu = get.apply(this, arguments);
    if (ui.showNewDialog && !ready.has(ui)) { ready.add(ui); setUp(ui); }
    if (name === "insert" && menu && !ready.has(menu)) {
      ready.add(menu);
      const items = menu.funct;
      menu.funct = function (popup, parent) {
        items.apply(this, arguments);
        if (!noTemplates()) ui.menus.addMenuItems(popup, ["-", "insertTemplate"], parent);
      };
    }
    return menu;
  };

  // ---- Nothing from the internet: Mermaid takes a font from Google, and without internet its text would come out in
  // Times; the example for CSV has pictures from draw.io's server.
  EditorUi.defaultMermaidConfig = { themeVariables: { fontFamily: "Arial, sans-serif" } };
  const PEOPLE = { "female1-521": "Suit_Woman", "matureman1-782": "Suit_Man", "maturewoman-3-795": "Suit_Woman_Blue",
                   "malecostume-520": "Suit_Man_Blue" };
  Editor.defaultCsvValue = Editor.defaultCsvValue.replace(/https:\/\/icons\.diagrams\.net\/[\w/.-]*\/([\w-]+)\.svg/g,
    (url, name) => (PEOPLE[name] ? `img/lib/clip_art/people/${PEOPLE[name]}_128x128.png` : url));

  // ---- Save proposes a file. Where the browser cannot write to the disk itself (Firefox, and all over plain HTTP),
  // draw.io proposes the browser's own storage: such a diagram stays on the PC, and in an exam the teacher does not get
  // it. In an exam that choice is gone. And a new diagram that was downloaded is saved: draw.io went on calling it
  // unsaved, and its draft would come back every time.
  const Save = SaveDialog;
  SaveDialog = function (ui, title, save, off, data, type, base64, mode, ...more) {
    if (exam()) off = [...(off || []), App.MODE_BROWSER];
    const first = !data && !type && !ui.mode && !EditorUi.nativeFileSupport;
    const done = (name, where, ...rest) => save(name, first && where === "download" ? App.MODE_DEVICE : where, ...rest);
    const dialog = new Save(ui, title, done, off, data, type, base64, mode, ...more);
    const where = [...dialog.container.querySelectorAll("select")]
      .find((s) => s.querySelector('option[value="download"]'));
    if (where && where.value === App.MODE_BROWSER && mode !== App.MODE_BROWSER) {
      where.value = "download";
      where.dispatchEvent(new Event("change"));
    }
    return dialog;
  };
  SaveDialog.prototype = Save.prototype;

  // ---- In an exam without opening files, what this browser keeps stays closed too: diagrams, libraries, the
  // scratchpad, and drafts from before the exam (below). It all comes back afterwards.
  const read = StorageFile.getFileContent, list = StorageFile.listFiles;
  StorageFile.getFileContent = function (ui, title, success, error) {
    const file = ui.getCurrentFile();
    if (!noOpening() || (file instanceof StorageFile && file.getTitle() === title)) return read.apply(this, arguments);
    setTimeout(() => {
      if (title.charAt(0) !== "." && error) error({ message: "Opening files is turned off during the exam." });
      else success(null);                        // an empty scratchpad
    });
  };
  StorageFile.listFiles = function (ui, type, success) {
    if (!noOpening()) return list.apply(this, arguments);
    setTimeout(() => success([]));
  };
  const keep = StorageLibrary.prototype.saveAs;
  StorageLibrary.prototype.saveAs = function (title, success) {
    if (!noOpening()) return keep.apply(this, arguments);
    this.setModified(false);                     // the exam's scratchpad does not take the place of the student's own
    if (success) success();
  };

  // ---- Drafts: a second after each change draw.io keeps a new diagram in this browser. When it starts, it opens the one
  // that is left, or shows a list if there are several. Here:
  // - a diagram that was opened from this PC, or saved to it, has a draft too until it is saved again
  // - what the student gave up (Discard changes) is not offered again
  // - the list has the diagrams' names, the newest first, and a diagram that comes back has its name
  // - over plain HTTP, Chrome and Edge hold a download back until the student keeps it. So a diagram that was downloaded
  //   stays here for an hour as well, and opens as the saved diagram that it is
  const HOUR = 36e5, saveFile = App.prototype.saveFile;
  App.prototype.saveFile = function (force, done) {
    const file = this.getCurrentFile();
    return saveFile.call(this, force, (...all) => {
      if (file === this.getCurrentFile() && file.constructor === LocalFile && !file.fileHandle && !file.isModified()) {
        const data = file.getDraftData(), now = Date.now();
        file.foctSaved = file.foctSaved || `.draft_${Editor.guid()}`;
        if (!this.isDiagramDataEmpty(data)) {
          this.setDatabaseItem(file.foctSaved, JSON.stringify(
            { type: "draft", created: now, modified: now, saved: now, data, title: file.getTitle() }));
        }
      }
      if (done) done(...all);
    });
  };
  const unsaved = DrawioFile.prototype.addUnsavedStatus;
  DrawioFile.prototype.addUnsavedStatus = function () {
    unsaved.apply(this, arguments);
    if (this.foctSaved) {                        // it was changed again: soon there is a newer draft
      const key = this.foctSaved;
      this.foctSaved = "";
      setTimeout(() => this.ui.removeDatabaseItem(key), 3 * EditorUi.draftSaveDelay);
    }
    if (this.getMode() !== App.MODE_DEVICE || this.foctDraft) return;
    this.foctDraft = setTimeout(() => {
      this.foctDraft = 0;
      if (this.ui.getCurrentFile() === this && this.isModified()) this.saveDraft();
    }, EditorUi.draftSaveDelay);
  };
  const loaded = App.prototype.fileLoaded;
  App.prototype.fileLoaded = function (file) {
    const old = this.getCurrentFile();
    if (old && old !== file) old.removeDraft();
    return loaded.apply(this, arguments);
  };
  let left = [];
  const filter = App.prototype.filterDrafts;
  App.prototype.filterDrafts = function (path, guid, done) {
    const look = (then) => filter.call(this, path, guid, (found) => {
      const e = noOpening() && exam();           // drafts from before the exam stay closed
      left = found.filter((d) => {
        const old = d.saved && Date.now() - d.saved > HOUR;
        if (old) this.removeDatabaseItem(d.key);
        return !old && (!e || d.modified + (e.skew || 0) >= e.since * 1000);
      });
      then(left.sort((a, b) => b.modified - a.modified));
    });
    // Other tabs mark the drafts of the diagrams that are open there. They need a moment for it.
    look((found) => (found.length ? setTimeout(() => look(done), 300) : done(found)));
  };
  const openDraft = App.prototype.loadDraft;
  App.prototype.loadDraft = function (data, done) {
    const name = this.defaultFilename, draft = left.find((d) => d.data === data) || {};
    if (draft.saved) {
      this.createFile(draft.title || name, data, null, null, () => { this.getCurrentFile().foctSaved = draft.key; }, null, null, true);
      return;
    }
    this.defaultFilename = draft.title || name;
    try {
      openDraft.call(this, data, () => {
        this.getCurrentFile().saveDraft();       // before the old one goes
        if (done) done();
      });
    } finally { this.defaultFilename = name; }
  };
  const Drafts = DraftDialog;
  DraftDialog = function (...all) {
    const dialog = new Drafts(...all), when = { dateStyle: "medium", timeStyle: "short" };
    for (const o of dialog.container.querySelector("select").options) {
      const d = left[o.value];
      if (d) o.text = `${d.title || all[0].defaultFilename}, ${new Date(d.modified).toLocaleString([], when)}`;
    }
    return dialog;
  };
  DraftDialog.prototype = Drafts.prototype;

  window.foctReady = true;                       // see PreConfig.js
  checkAllLoaded();
})();
