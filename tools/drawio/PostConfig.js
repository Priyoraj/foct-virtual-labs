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
  }

  // When a menu is asked for, for draw.io may have started before this file came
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
  // it. In an exam that choice is gone.
  const Save = SaveDialog;
  SaveDialog = function (ui, title, save, off, data, type, base64, mode, ...more) {
    if (exam()) off = [...(off || []), App.MODE_BROWSER];
    const dialog = new Save(ui, title, save, off, data, type, base64, mode, ...more);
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
  // scratchpad, and drafts from before the exam. It all comes back afterwards.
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
  const drafts = App.prototype.filterDrafts;
  App.prototype.filterDrafts = function (path, guid, done) {
    return drafts.call(this, path, guid, (found) => {
      const e = noOpening() && exam();
      done(e ? found.filter((d) => d.modified + (e.skew || 0) >= e.since * 1000) : found);
    });
  };
})();
