// FoCT Virtual Labs - the start page of the office suite and the bar on top of it (start.html). tools/setup.py copies
// this file to web/apps/office/ and gives it three things from the page's own script: onCreateNew(".docx") makes a file,
// onOpenFile(file) opens one, and foctOfficeState hears whether the open file has changes that are not saved.
import { modal } from "/assets/js/foct.js";
import { drop, list, openElsewhere, read } from "./copies.js";

const app = document.getElementById("app"), pick = document.getElementById("pick"), copied = document.getElementById("copied");
let changed = false, busy = false;
window.foctOfficeState = (e) => {
  changed = !!e.data;
  if (!changed) copied.textContent = "";
};
const clock = (at) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
addEventListener("foct-copy", (e) => { copied.textContent = changed && e.detail ? `Not saved yet. Copy kept at ${clock(e.detail)}` : ""; });

// The start page makes room for the editor, whose frame is put into #app.
function show() {
  document.body.classList.toggle("has-doc", !!app.querySelector("iframe"));
  changed = false;
  copied.textContent = "";
}
new MutationObserver(show).observe(app, { childList: true });

// ---- What was open when the page was closed, see copies.js. In an exam without opening files: only what was made in it.
const left = document.getElementById("left"), KIND = { docx: ".doc", xlsx: ".sheet", pptx: ".slides" };
let shown = "";
async function offer() {
  const exam = window.__foctExam, closed = exam && exam.on && exam.opts && exam.opts.block_open;
  let copies = await list().catch(() => []);
  if (closed) copies = copies.filter((c) => c.at + (exam.skew || 0) >= exam.since * 1000);
  if (copies.length) {
    const open = await openElsewhere();
    copies = copies.filter((c) => !open.includes(c.id));
  }
  const now = copies.map((c) => `${c.id} ${c.at}`).join();
  if (now === shown) return;                      // somebody may be about to click
  shown = now;
  left.querySelector("ul").replaceChildren(...copies.map((c) => {
    const li = document.createElement("li"), day = new Date(c.at), today = day.toDateString() === new Date().toDateString();
    const when = `${today ? "today" : day.toLocaleDateString([], { day: "numeric", month: "short" })}, ${clock(day)}`;
    li.append(document.querySelector(`.cards ${KIND[c.name.split(".").pop()]}`).cloneNode(true));
    li.insertAdjacentHTML("beforeend", `<div><div class="line"><b></b> <span></span></div><div class="when"></div></div>
      <button class="btn btn-primary" data-copy>Go on</button><button class="btn btn-ghost" data-drop>Delete</button>`);
    li.querySelector("b").textContent = c.name;
    li.querySelector(".line span").textContent = c.words || "";
    li.querySelector(".line").title = `${c.name}\n${c.words || ""}`;
    li.querySelector(".when").textContent = c.saved ? `Downloaded ${when}` : `Not saved. Last copy ${when}`;
    li.dataset.id = c.id;
    return li;
  }));
  const more = left.querySelector("[data-more]");
  more.hidden = copies.length < 5;
  more.textContent = `Show all ${copies.length}`;
  left.hidden = !copies.length;
}
left.querySelector("[data-more]").addEventListener("click", () => left.classList.add("all"));
offer();
addEventListener("pageshow", (e) => { if (e.persisted) offer(); });
new MutationObserver(offer).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });   // an exam starts or ends

async function goOn(id) {
  const copy = await read(id);
  if (!copy) return offer();                      // deleted in another tab
  const file = new File([copy.file], copy.name);
  file.foctCopy = copy;
  await (await ready("onOpenFile"))?.(file);
}
async function remove(li) {
  const yes = await modal({
    title: "Delete this copy?",
    html: "<p>What was not saved to your computer is lost then.</p>",
    actions: [{ label: "Cancel", value: false, primary: true }, { label: "Delete", value: true, danger: true }],
  });
  if (yes !== true) return;
  await drop(li.dataset.id);
  await offer();
}

// A new file takes the place of the open one: before, that threw unsaved work away without a word.
async function mayClose() {
  if (!changed) return true;
  return await modal({
    title: `Close ${document.title.replace(/^\*\s*/, "")}?`,
    html: "<p>It has changes that are not saved to your computer. To keep them, choose <b>Cancel</b>, then press <kbd>Ctrl</kbd>+<kbd>S</kbd>. If you close it, the copy that this browser kept goes too.</p>",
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
  const button = e.target.closest("[data-new], [data-open], [data-copy], [data-drop]"), row = button?.closest("li");
  if (!button || busy) return;
  busy = true;
  try {
    if ("drop" in button.dataset) return await remove(row);
    if (!await mayClose()) return;
    if ("copy" in button.dataset) await goOn(row.dataset.id);
    else if (button.dataset.new) await (await ready("onCreateNew"))?.(button.dataset.new);
    else pick.click();
  } catch { /* the page's own script has said what went wrong */ } finally { busy = false; }
});

pick.addEventListener("change", async () => {
  const file = pick.files[0];
  pick.value = "";                    // so that the same file can be chosen again
  try { if (file) await (await ready("onOpenFile"))?.(file); } catch { /* said already */ }
});
