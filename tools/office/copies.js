// FoCT Virtual Labs - copies of the files that are open in Office. They are kept in this browser until the file is saved, so
// that a reload, a crash or a power cut loses a few seconds at most. foct.js makes them while somebody works, start.js offers
// them on the start page, and during an exam /assets/js/exam.js sends them to the teacher, who reads this database too.
//
// The store "copies" has what there is to tell about each one: { id, name, words: the first in it, at: when it was made,
// saved: when the file was downloaded (the browser may have held it back: then the copy stays an hour), raw and kept: see
// foct.js }. "files" has the files themselves: { id, at, file }, a finished .docx, .xlsx or .pptx.
const WEEK = 8 * 864e5, HOUR = 36e5, MOST = 12;        // the same lesson next week still finds them

let db = null;
const done = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });

export async function store() {
  if (db) return db;
  const r = indexedDB.open("foct-office", 1);
  r.onupgradeneeded = () => { for (const name of ["copies", "files"]) r.result.createObjectStore(name, { keyPath: "id" }); };
  db = await done(r);
  db.onversionchange = db.onclose = () => { if (db) db.close(); db = null; };       // Clear my lab data, on the home page
  return db;
}

// It is written at once if the database is open, for the page may be about to close, and "strict": all the way to the disk,
// not only to Windows, which would lose it in a power cut.
function change(work) {
  const go = (base) => new Promise((yes, no) => {
    const t = base.transaction(["copies", "files"], "readwrite", { durability: "strict" });
    t.oncomplete = () => yes();
    t.onabort = t.onerror = () => no(t.error);
    work(t.objectStore("copies"), t.objectStore("files"));
    if (t.commit) t.commit();
  });
  return db ? go(db) : store().then(go);
}
export const put = (copy, file) => change((copies, files) => { copies.put(copy); files.put({ id: copy.id, at: copy.at, file }); });
export const drop = (id) => change((copies, files) => { copies.delete(id); files.delete(id); });

export async function read(id) {
  const t = (await store()).transaction(["copies", "files"]);
  const [copy, file] = await Promise.all([done(t.objectStore("copies").get(id)), done(t.objectStore("files").get(id))]);
  return copy && file ? { ...copy, file: file.file } : null;
}

// The newest first. Those that nobody came back for are thrown away.
export async function list() {
  const all = await done((await store()).transaction("copies").objectStore("copies").getAll()), now = Date.now();
  all.sort((a, b) => b.at - a.at);
  const offered = all.filter((c) => now - c.at < WEEK && !(c.saved && now - c.saved > HOUR)).slice(0, MOST);
  for (const c of all) if (!offered.includes(c)) await drop(c.id);
  return offered;
}

// The tabs of this browser tell each other which copy belongs to the file that is open there: that one is not offered.
const talk = window.BroadcastChannel ? new BroadcastChannel("foct-office") : null;
export function answer(open) {
  if (talk) talk.onmessage = (e) => { if (e.data === "which?" && open()) talk.postMessage(open()); };
}
export async function openElsewhere() {
  const ids = [];
  if (!talk) return ids;
  const ask = new BroadcastChannel("foct-office");
  ask.onmessage = (e) => ids.push(e.data);
  ask.postMessage("which?");
  await new Promise((r) => setTimeout(r, 250));
  ask.close();
  return ids;
}
