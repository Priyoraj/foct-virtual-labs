/* FoCT Virtual Labs - several lab servers working as one (server/cluster.py). The lab server puts this script at the
   top of every page it sends, before exam.js. With one server it does nothing. With a lab cluster it:
     - learns the lab's other servers that are up, best first, from the server's answers (exam.js asks /__exam every
       8 seconds through api() below);
     - notices when this page's server stops answering, or hands its PCs to the others, and moves the page to another
       server with its work: the drafts, notebooks and databases this browser keeps for this server's address go in a
       form to the other server, whose page puts them into its own address's storage (each address has its own
       browser storage) and opens the same lab. In an exam this happens by itself and the student stays signed in;
       in a class the student is asked (or it happens after a countdown, in labs whose work all lives in storage).
   Browsers do not let a page of one lab server send requests to another one (Local Network Access): moving the page
   is a navigation, which they allow. Nothing is stored on any server on the way. */
(() => {
  "use strict";
  if (window.__foctCluster) return;

  let isTop = false;
  try { isTop = window.top === window; } catch { /* other origin */ }
  const SS = "foct.cluster";                     // sessionStorage: the other servers, should the server stop at once
  const st = { servers: [], fp: "", fails: 0, down: false, moving: false, cancelled: false, banner: null };
  try { const s = JSON.parse(sessionStorage.getItem(SS) || "null"); if (s) { st.servers = s.servers || []; st.fp = s.fp || ""; } } catch { /* blocked */ }
  const own = () => location.origin;
  const name = (u) => { try { return new URL(u).host; } catch { return String(u || ""); } };
  const examOn = () => { try { const e = window.__foctExam; return !!(e && e.on); } catch { return false; } };
  const signedIn = () => { try { const e = window.__foctExam; return !!(e && e.on && e.register && localStorage.getItem(`foct.exam.me.${e.id}`)); } catch { return false; } };

  function update(info) {                        // info: the "cluster" part of this server's /__exam answer
    if (!isTop) return;
    st.servers = info ? (info.servers || []).filter((u) => typeof u === "string" && /^https?:\/\//.test(u) && u.toLowerCase() !== own().toLowerCase()) : [];
    st.fp = info ? info.fp || "" : "";
    try { sessionStorage.setItem(SS, JSON.stringify({ servers: st.servers, fp: st.fp })); } catch { /* blocked */ }
    if (info && info.move) moveSoon(info.move, "drain");     // the teacher hands this server's PCs to the others
  }

  // ------------------------------------------------------------------ this server's answers (exam.js)
  const timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  async function api(path, opts = {}) {
    const init = { ...opts };
    delete init.timeout;
    init.signal = timeout(opts.timeout || 9000);
    try {
      const r = await fetch(path, init);
      st.fails = 0;
      if (st.down) { st.down = false; if (!st.moving) hideBanner(); }      // it answers again
      return r;
    } catch (e) {
      if (isTop && ++st.fails >= 2 && !st.down && st.servers.length) {
        st.down = true;
        moveSoon(st.servers[0], "down");
      }
      throw e;
    }
  }

  // ------------------------------------------------------------------ moving the page with its work
  // Labs whose work all lives in this browser's storage move after a countdown; in the others what runs now (a
  // Linux machine, a notebook's kernel, an open document) starts again on the other server, so the student decides.
  const LIGHT = /^\/($|index\.html|help\.html|apps\/(code|mongo|spice|netsim|cdtools|iot|sql|web|git|asm|chain|quantum)\/)/;
  const DBS = ["JupyterLite Storage - /apps/notebook/", "foct-mongo-lab", "foct-i8086", "foct-office", "foct-web", "database"];
  // Not all of the last two: of Office's copies the newest, for the other server takes 64 MB in all, and of draw.io's
  // database the drafts.
  async function chosen(db) {                    // -> which records of a store go along
    if (db.name === "database") return (store, key) => store === "objects" && String(key).startsWith(".draft_");
    if (db.name !== "foct-office") return () => true;
    const files = await req(db.transaction("files", "readonly").objectStore("files").getAll()), ids = new Set();
    let room = 24 * 1024 * 1024;
    for (const f of files.sort((a, b) => b.at - a.at)) if (f.file.length <= room) { room -= f.file.length; ids.add(f.id); }
    return (store, key) => ids.has(key);
  }

  function moveSoon(target, why) {
    if (!isTop || !target || st.moving || (st.banner && st.banner.target === target)) return;
    if (signedIn()) {                            // an exam: the student's work must keep reaching the teacher
      showBanner(why === "drain" ? `Your teacher is moving this PC to lab server ${name(target)}. Your exam carries on there.`
                                 : `This lab server stopped answering. Your exam carries on with lab server ${name(target)}.`,
                 target, 5, false);
      return;
    }
    if (st.cancelled) return;
    const light = LIGHT.test(location.pathname), drain = why === "drain";
    showBanner(drain ? `Your teacher is moving this PC to lab server ${name(target)}. Your work goes with it.`
                     : `This lab server is not answering. Your work is safe in this window, and lab server ${name(target)} is ready.`,
               target, drain ? (light ? 20 : 60) : (light ? 30 : 0), true);
  }

  function showBanner(text, target, secs, canStay) {
    hideBanner();
    const el = document.createElement("div");
    el.setAttribute("role", "alert");
    el.style.cssText = "position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483646;max-width:min(720px,calc(100vw - 20px));" +
      "display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-radius:12px;background:#fff8e1;color:#1d1b33;" +
      "border:1px solid #e0a800;box-shadow:0 10px 30px rgba(30,20,90,.25);font:14px/1.4 'Segoe UI',Roboto,Arial,sans-serif";
    el.innerHTML = `<span style="flex:1;min-width:240px"></span><span class="t" style="font-weight:700;color:#8a5a00"></span>` +
      `<button type="button" data-go style="font:inherit;font-weight:700;border:0;border-radius:8px;padding:6px 12px;background:#342e6c;color:#fff;cursor:pointer">Move now</button>` +
      (canStay ? `<button type="button" data-stay style="font:inherit;border:1px solid #c9c4e6;border-radius:8px;padding:6px 12px;background:#fff;color:#342e6c;cursor:pointer">Stay here</button>` : "");
    el.firstChild.textContent = text;
    const t = el.querySelector(".t");
    el.querySelector("[data-go]").onclick = () => moveWithWork(target);
    if (canStay) el.querySelector("[data-stay]").onclick = () => { st.cancelled = true; hideBanner(); };
    st.banner = { el, timer: null, target };
    if (secs) {
      let left = secs;
      t.textContent = `Moving in ${left} s`;
      st.banner.timer = setInterval(() => {
        left--;
        t.textContent = `Moving in ${left} s`;
        if (left <= 0) { clearInterval(st.banner.timer); moveWithWork(target); }
      }, 1000);
    }
    const put = () => document.documentElement.appendChild(el);
    if (document.body) put(); else document.addEventListener("DOMContentLoaded", put, { once: true });
  }
  function hideBanner() {
    if (st.banner) { clearInterval(st.banner.timer); st.banner.el.remove(); st.banner = null; }
  }

  // A link to another page of this server, clicked while the server is down, goes to the other server with the work.
  document.addEventListener("click", (e) => {
    if (!st.down || !st.servers.length || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    let u;
    try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== own() || u.pathname.startsWith("/__")) return;
    e.preventDefault();
    moveWithWork(st.servers[0], u.pathname + u.search + u.hash);
  }, true);

  async function moveWithWork(target, to) {
    if (st.moving) return;
    st.moving = true;
    hideBanner();
    try { if (window.__foctExamApi && window.__foctExamApi.beforeMove) await window.__foctExamApi.beforeMove(); } catch { /* go anyway */ }
    try { if (window.__foctKeep) await Promise.race([window.__foctKeep(), new Promise((r) => setTimeout(r, 5000))]); } catch { /* go anyway */ }
    const payload = { from: own(), at: Date.now(), ls: {}, idb: [] };
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("foct.") && k !== "foct.exam" && k !== SS) payload.ls[k] = localStorage.getItem(k);
      }
    } catch { /* storage blocked */ }
    try {
      const have = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [];
      for (const n of DBS.filter((d) => have.includes(d))) {
        try { payload.idb.push(await dumpDb(n)); } catch { /* skip that one */ }
      }
    } catch { /* no IndexedDB */ }
    const form = document.createElement("form");
    form.method = "POST";
    form.action = target + "/__cluster/arrive";
    form.style.display = "none";
    for (const [k, v] of [["data", JSON.stringify(payload)], ["to", to || (location.pathname + location.search + location.hash)]]) {
      const i = document.createElement("textarea");
      i.name = k;
      i.value = v;
      form.appendChild(i);
    }
    document.documentElement.appendChild(form);
    // Office and draw.io have the browser ask whether to leave unsaved work behind. It goes along, and in an exam the
    // page moves by itself: nobody may be there to answer.
    for (const w of [window, ...Array.from({ length: window.length }, (_, i) => window[i])]) {
      try { w.onbeforeunload = null; } catch { /* a frame of another address */ }
    }
    form.submit();
  }

  // IndexedDB to JSON and back: blobs, buffers and dates are kept as tagged base64 / text
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function enc(v) {
    if (v === null || typeof v !== "object") return v;
    if (v instanceof Date) return { $t: "date", v: v.toISOString() };
    if (v instanceof Blob) return { $t: "blob", type: v.type, b: b64(new Uint8Array(await v.arrayBuffer())) };
    if (v instanceof ArrayBuffer) return { $t: "ab", b: b64(new Uint8Array(v)) };
    if (ArrayBuffer.isView(v)) return { $t: v.constructor.name, b: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await enc(x)); return out; }
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = await enc(x);
    return "$t" in v ? { $t: "obj", v: out } : out;
  }
  const VIEWS = { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Uint8ClampedArray };
  function dec(v) {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(dec);
    if (typeof v.$t === "string") {
      if (v.$t === "date") return new Date(v.v);
      if (v.$t === "blob") return new Blob([unb64(v.b)], { type: v.type || "" });
      if (v.$t === "ab") return unb64(v.b).buffer;
      if (v.$t === "obj") return Object.fromEntries(Object.entries(v.v).map(([k, x]) => [k, dec(x)]));
      if (VIEWS[v.$t]) { const u = unb64(v.b); return new VIEWS[v.$t](u.buffer, 0, u.byteLength / VIEWS[v.$t].BYTES_PER_ELEMENT); }
    }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function dumpDb(dbName) {
    const db = await req(indexedDB.open(dbName));
    try {
      const out = { name: dbName, version: db.version, stores: [] }, goes = await chosen(db);
      for (const sn of Array.from(db.objectStoreNames)) {
        const os = db.transaction(sn, "readonly").objectStore(sn);
        const keys = await req(os.getAllKeys()), vals = await req(db.transaction(sn, "readonly").objectStore(sn).getAll());
        const records = [];
        for (let i = 0; i < keys.length; i++) if (goes(sn, keys[i])) records.push([await enc(keys[i]), await enc(vals[i])]);
        out.stores.push({ name: sn, keyPath: os.keyPath, autoIncrement: os.autoIncrement, records,
                          indexes: Array.from(os.indexNames).map((n) => { const ix = os.index(n); return { name: n, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry }; }) });
      }
      return out;
    } finally { db.close(); }
  }
  const stamp = (v) => (v && typeof v === "object" ? Date.parse(v.last_modified || v.modified || "") || v.at || v.updated || 0 : 0);
  async function restoreDb(d) {
    if (!d || typeof d.name !== "string" || !DBS.includes(d.name)) return;
    const open = (ver) => new Promise((res, rej) => {
      const r = ver ? indexedDB.open(d.name, ver) : indexedDB.open(d.name);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const s of d.stores || []) {
          if (db.objectStoreNames.contains(s.name)) continue;
          const os = db.createObjectStore(s.name, { keyPath: s.keyPath === null ? undefined : s.keyPath, autoIncrement: !!s.autoIncrement });
          for (const ix of s.indexes || []) os.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry });
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    let db;
    try { db = await open(d.version); } catch { db = await open(0); }     // this address already has a newer one
    try {
      for (const s of d.stores || []) {
        if (!db.objectStoreNames.contains(s.name)) continue;
        for (const [k, v] of s.records || []) {
          const key = dec(k), val = dec(v);
          const mine = await req(db.transaction(s.name, "readonly").objectStore(s.name).get(key)).catch(() => undefined);
          if (mine !== undefined && stamp(mine) > stamp(val)) continue;             // newer here: keep it
          const os = db.transaction(s.name, "readwrite").objectStore(s.name);
          await req(s.keyPath === null ? os.put(val, key) : os.put(val)).catch(() => {});
        }
      }
    } finally { db.close(); }
  }

  // The other server's page (POST /__cluster/arrive) puts the work in and opens the lab.
  window.__foctArrive = async (p, to) => {
    const at = (s) => { try { const j = JSON.parse(s); return j && typeof j === "object" && typeof j.at === "number" ? j.at : null; } catch { return null; } };
    try {
      for (const [k, v] of Object.entries((p && p.ls) || {})) {
        if (typeof k !== "string" || !k.startsWith("foct.") || k === "foct.exam" || k === SS || typeof v !== "string") continue;
        const mine = localStorage.getItem(k);
        if (mine != null && at(mine) != null && at(v) != null && at(mine) > at(v)) continue;    // newer here
        localStorage.setItem(k, v);
      }
    } catch { /* storage blocked */ }
    for (const d of (p && p.idb) || []) { try { await restoreDb(d); } catch { /* skip */ } }
    try { sessionStorage.setItem("foct.cluster.arrived", JSON.stringify({ from: p && p.from, at: Date.now() })); } catch { /* blocked */ }
    location.replace(to || "/");
  };

  // After a move: say where the page came from.
  if (isTop) {
    try {
      const a = JSON.parse(sessionStorage.getItem("foct.cluster.arrived") || "null");
      if (a && Date.now() - a.at < 30000) {
        sessionStorage.removeItem("foct.cluster.arrived");
        const say = () => {
          const el = document.createElement("div");
          el.setAttribute("role", "status");
          el.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483646;padding:10px 16px;border-radius:12px;" +
            "background:#1d1b33;color:#fff;font:14px/1.4 'Segoe UI',Roboto,Arial,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3)";
          el.textContent = `You are on lab server ${location.host} now. Your work came with you from ${name(a.from || "")}.`;
          document.documentElement.appendChild(el);
          setTimeout(() => el.remove(), 7000);
        };
        if (document.body) setTimeout(say, 300); else document.addEventListener("DOMContentLoaded", () => setTimeout(say, 300), { once: true });
      }
    } catch { /* blocked */ }
  }

  window.__foctCluster = { state: st, api, update, moveWithWork, moveSoon, down: () => st.down, servers: () => st.servers.slice() };
})();
