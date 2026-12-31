// FoCT Virtual Labs - autosave that survives a power cut.
//
// The labs keep their drafts in localStorage. Browsers write it to the disk late, up to a minute after a change: when the
// computer goes off or the browser is killed, the newest work was gone. So every change of a "foct." value also goes into a
// small database, which is told to reach the disk at once. A counter in localStorage counts the changes: after such a stop
// localStorage comes back with an older counter, and exactly the changes that it does not know are put in again, before a
// lab reads its drafts (foct.js waits for "ready").
const NAME = "foct-keep", COUNT = "foct.keep", CLEARED = "*";
const mine = (k) => /^foct\./.test(k) && !/^foct\.(keep|exam|cluster|examples\.try)/.test(k);        // (exam mode has its own ways)
const S = typeof Storage === "undefined" ? null : Storage.prototype, set = S?.setItem, get = S?.getItem, remove = S?.removeItem, clear = S?.clear;
let db = null, count = 0, timer = 0, back = 0;
const waiting = new Map();

const answer = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function open() {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("values", { keyPath: "k" }).createIndex("n", "n");
  db = await answer(r);
  db.onversionchange = () => { db?.close(); db = null; };                        // it is being deleted
  db.onclose = () => { db = null; };
}
const known = () => +get.call(localStorage, COUNT) || 0;
function note(k, v) {
  count = Math.max(count, known()) + 1;
  try { set.call(localStorage, COUNT, String(count)); } catch { /* full */ }
  waiting.set(k, { k, v, n: count });
  timer ||= setTimeout(write, 50);
}
function write() {
  clearTimeout(timer);
  timer = 0;
  if (!waiting.size) return Promise.resolve();
  if (!db) return open().then(write, () => { /* no database: a private window, say */ });
  const list = [...waiting.values()];
  waiting.clear();
  return new Promise((done) => {
    try {
      const t = db.transaction("values", "readwrite", { durability: "strict" }), s = t.objectStore("values");
      if (list.some((r) => r.k === CLEARED)) s.clear();
      for (const r of list) s.put(r);
      t.oncomplete = t.onabort = t.onerror = () => done();
      t.commit?.();
    } catch { db = null; done(); }
  });
}

/** Puts the changes in again that localStorage has lost. */
async function restore() {
  await open();
  const lost = await answer(db.transaction("values").objectStore("values").index("n").getAll(IDBKeyRange.lowerBound(known(), true)));
  for (const { k, v, n } of lost.sort((a, b) => a.n - b.n)) {
    if (k === CLEARED) clear.call(localStorage); else if (v === null) remove.call(localStorage, k); else { set.call(localStorage, k, v); back++; }
    count = Math.max(count, n);
  }
  if (lost.length) set.call(localStorage, COUNT, String(count));
}

function start() {
  if (!S || typeof indexedDB === "undefined") return Promise.resolve(0);
  let local;
  try { local = localStorage; } catch { return Promise.resolve(0); }
  S.setItem = function setItem(k, v) { set.call(this, k, v); if (this === local && mine(String(k))) note(String(k), String(v)); };
  S.removeItem = function removeItem(k) { remove.call(this, k); if (this === local && mine(String(k))) note(String(k), null); };
  S.clear = function () {
    if (this === local) count = Math.max(count, known());      // the counter goes on: an older localStorage must not look newer than this
    clear.call(this);
    if (this === local) { waiting.clear(); note(CLEARED, null); }
  };
  addEventListener("pagehide", write);
  document.addEventListener("visibilitychange", () => { if (document.hidden) write(); });
  let late = false;
  return Promise.race([restore().then(() => (late ? 0 : back), () => 0), new Promise((r) => setTimeout(() => { late = true; r(0); }, 1500))]);
}
/** Resolves, usually within a few milliseconds, when the drafts are complete: with the number of values that came back */
export const ready = window.__foctKeep ||= start();
/** Everything out of the second copy too (Clear my lab data) */
export async function forget() {
  waiting.clear();
  note(CLEARED, null);
  await write();
}
