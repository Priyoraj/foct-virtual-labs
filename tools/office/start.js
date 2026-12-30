// FoCT Virtual Labs - the start page of the office suite and the bar on top of it (start.html). tools/setup.py copies
// this file to web/apps/office/ and gives it three things from the page's own script: onCreateNew(".docx") makes a file,
// onOpenFile(file) opens one, and foctOfficeState hears whether the open file has changes that are not saved.
import { modal } from "/assets/js/foct.js";

const app = document.getElementById("app"), pick = document.getElementById("pick");
let changed = false, busy = false;
window.foctOfficeState = (e) => { changed = !!e.data; };

// The start page makes room for the editor, whose frame is put into #app.
function show() {
  document.body.classList.toggle("has-doc", !!app.querySelector("iframe"));
  changed = false;
}
new MutationObserver(show).observe(app, { childList: true });

// A new file takes the place of the open one: before, that threw unsaved work away without a word.
async function mayClose() {
  if (!changed) return true;
  return await modal({
    title: `Close ${document.title.replace(/^\*\s*/, "")}?`,
    html: "<p>It has changes that are not saved to your computer. To keep them, choose <b>Cancel</b>, then press <kbd>Ctrl</kbd>+<kbd>S</kbd>.</p>",
    actions: [{ label: "Cancel", value: false, primary: true }, { label: "Close without saving", value: true, danger: true }],
  }) === true;
}

// The page's own script is large: on a slow network someone clicks before it is there.
async function ready(name) {
  document.body.classList.add("waiting");
  const end = Date.now() + 60000;
  while (!window[name] && Date.now() < end) await new Promise((r) => setTimeout(r, 60));
  document.body.classList.remove("waiting");
  if (!window[name]) alert("The office editor could not be loaded. Please refresh the page.");
  return window[name];
}

document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-new], [data-open]");
  if (!button || busy) return;
  busy = true;
  try {
    if (!await mayClose()) return;
    if (button.dataset.new) await (await ready("onCreateNew"))?.(button.dataset.new);
    else pick.click();
  } catch { /* the page's own script has said what went wrong */ } finally { busy = false; }
});

pick.addEventListener("change", async () => {
  const file = pick.files[0];
  pick.value = "";                    // so that the same file can be chosen again
  try { if (file) await (await ready("onOpenFile"))?.(file); } catch { /* said already */ }
});
