// FoCT Virtual Labs - Linux Lab: the machine. Alpine Linux, laid out like Red Hat's, runs in this browser tab in v86 (the
// OS Lab's x86 PC emulator) with two disks and four consoles. Nothing runs on the lab server: it only sends the files
// (tools/make_linuxlab.py builds them), and Linux fetches each one the first time it reads it.
//
// - Consoles 0, 1 and 2 are the page's terminals. Console 3 is the page's own line into Linux: /sbin/foct-agent runs the
//   scripts sent there ("Check my work", and sync before the disks are saved).
// - A start from nothing takes about 35 s. Two snapshots, kept in this browser (IndexedDB), make later ones quicker:
//   "new", a new machine that has finished starting (a new machine and Reset are ready in a few seconds), and "kernel",
//   Linux just before it looks at the disks (a machine that was used before, and every reboot, start from there).
// - The disks are kept in this browser as well (the parts that were written), so a machine is as it was left when the
//   page is opened again. It is kept under a key: "home", or one for each exam.
import { V86 } from "/runtimes/oslab/v86/libv86.mjs";
import { Disk } from "./disk.js";

const V = "/runtimes/oslab/v86", L = "/runtimes/linuxlab/linux";
const MEMORY = 256 * 1024 * 1024;
const CMDLINE = "console=ttyS0,115200 console=hvc0 quiet loglevel=3 tsc=reliable mitigations=off random.trust_cpu=on";
const SETTINGS = `${MEMORY}|${CMDLINE}`;                  // a snapshot only fits the machine it was taken of
const DISKS = [["hda", 2048], ["hdb", 1024]];             // name, MB (make_linuxlab.py's DISK_MB; sdb is the blank disk)
const AGENT = 3;
const PROMPTS = [/\]# $/, /login: $/, /\]# $/];           // the terminals of a new machine that has finished starting
const SAVE_EVERY = 8000;                                  // ms between saves of the disks while they change
const SCREEN = 40000;                                     // characters of each terminal kept with a snapshot
const enc = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const plain = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b[()][A-Z0-9]|\x1b[=>]|\r/g, "");

// ---------------------------------------------------------------- this browser's storage
let opening = null;
function db() {
  return opening ||= new Promise((resolve, reject) => {
    const r = indexedDB.open("foct-linuxlab", 1);
    r.onupgradeneeded = () => { for (const s of ["snapshots", "chunks", "machines"]) r.result.createObjectStore(s); };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); opening = null; };      // "Clear my work" deletes the database
      resolve(r.result);
    };
    r.onerror = () => { opening = null; reject(r.error); };
  });
}
async function tx(stores, mode, work) {          // -> the result of the request work() returns, when all is written
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
    const req = work(t);
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = t.onabort = () => reject(t.error || new Error("the browser's storage did not answer"));
  });
}
const get = (store, key) => tx(store, "readonly", (t) => t.objectStore(store).get(key)).catch(() => null);
const partsOf = (key) => IDBKeyRange.bound([key], [key, []]);

async function putSnapshot(prefix, name, value) {         // the snapshots of one version of the lab are kept, no others
  try {
    await tx("snapshots", "readwrite", (t) => {
      const s = t.objectStore("snapshots"), q = s.getAllKeys();
      q.onsuccess = () => {
        for (const k of q.result) if (!String(k).startsWith(prefix)) s.delete(k);
        s.put(value, prefix + name);
      };
    });
  } catch (e) { console.warn("Linux Lab: this start could not be kept for a quicker one", e); }
}
async function loadParts(key, disks) {                    // a kept machine's disks
  const d = await db();
  const [keys, values] = await new Promise((resolve, reject) => {
    const s = d.transaction("chunks").objectStore("chunks"), k = s.getAllKeys(partsOf(key)), v = s.getAll(partsOf(key));
    v.onsuccess = () => resolve([k.result, v.result]);
    k.onerror = v.onerror = () => reject(v.error);
  });
  keys.forEach(([, name, n], i) => disks.find((x) => x.name === name)?.chunks.set(n, values[i]));
  return keys.length;
}
/** Forgets the machines kept in this browser whose key matches. */
export async function forget(match) {
  try {
    await tx(["machines", "chunks"], "readwrite", (t) => {
      const q = t.objectStore("machines").getAllKeys();
      q.onsuccess = () => {
        for (const k of q.result) if (match(k)) { t.objectStore("machines").delete(k); t.objectStore("chunks").delete(partsOf(k)); }
      };
    });
  } catch { /* storage blocked: there is nothing kept */ }
}

export class Machine {
  /** on: { output(port, bytes), state(state, text), clear() }; the states are load, boot, hold (a new machine is being
   *  kept for quicker starts), on, off, bad and away (the same machine was opened in another tab). */
  constructor(key, on) {
    this.key = key;
    this.on = on;
    this.state = "off";
    this.em = null;
    this.agent = false;            // the page's own line answers
    this.fresh = false;            // a new machine, as it was made
    this.touched = false;          // used: worth keeping
    this.disks = [];
    this.boots = 0;
    this.n = 0;
    this.me = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
    this.channel = "BroadcastChannel" in window ? new BroadcastChannel("foct-linuxlab") : null;
    if (this.channel) this.channel.onmessage = (e) => this.#heard(e.data);
    this.timer = setInterval(() => this.#tick(), 2000);
    this.hidden = () => { if (document.visibilityState === "hidden") this.save(); };
    document.addEventListener("visibilitychange", this.hidden);
    this.leaving = () => this.save(false);
    window.addEventListener("pagehide", this.leaving);
  }

  #set(state, text = "") { this.state = state; this.on.state(state, text); }
  get #prefix() { return this.version ? `${this.version}|${SETTINGS}|` : ""; }

  // -------------------------------------------------------------- starting
  async start() {
    this.#set("load", "Loading…");
    await this.#take();
    try { this.version = (await (await fetch(`${L}/version.txt`, { cache: "no-cache" })).text()).trim(); } catch { this.version = ""; }
    this.disks = DISKS.map(([name, mb]) => new Disk(name, mb * 1024 * 1024));
    const kept = await get("machines", this.key);
    if (kept) {
      try {
        if (await loadParts(this.key, this.disks)) {
          this.fresh = false;
          this.touched = true;
          this.older = !!this.version && kept.version !== this.version;       // made by an earlier version of the lab
          await tx("machines", "readwrite", (t) => { t.objectStore("machines").put({ ...kept, owner: this.me }, this.key); });
          return this.#boot();
        }
      } catch (e) { console.warn("Linux Lab: the kept machine could not be read", e); }
    }
    return this.#new();
  }

  async #new() {                                          // a new machine
    this.fresh = true;
    this.touched = this.older = false;
    this.disks = DISKS.map(([name, mb]) => new Disk(name, mb * 1024 * 1024));
    const snap = this.#prefix ? await get("snapshots", this.#prefix + "new") : null;
    if (!snap) return this.#boot();
    for (const [name, parts] of snap.disks) {
      const d = this.disks.find((x) => x.name === name);
      for (const [n, bytes] of parts) d.chunks.set(n, bytes);
    }
    return this.#power("new", snap.state, snap.screens);
  }

  async #boot() {                                         // with the disks as they are
    const state = this.#prefix ? await get("snapshots", this.#prefix + "kernel") : null;
    return this.#power(state ? "kernel" : "cold", state);
  }

  async #power(kind, state, screens) {
    const old = this.em;
    this.em = null;
    this.#drop("The machine was switched off.");
    if (old) { try { await old.destroy(); } catch { /* it had stopped already */ } }
    this.kind = kind;
    this.boots++;
    this.t0 = performance.now();
    this.line = "";
    this.buffer = "";
    this.screens = ["", "", ""];
    this.hold = null;
    this.queues = [0, 1, 2, 3].map(() => Promise.resolve());
    this.on.clear();
    this.#set("boot", kind === "cold" ? "Starting Linux (the first time takes about 35 seconds)…" : "Starting Linux…");
    const em = this.em = new V86({
      wasm_path: `${V}/v86.wasm`,
      memory_size: MEMORY,
      vga_memory_size: 2 * 1024 * 1024,
      bios: { url: `${V}/seabios.bin` },
      vga_bios: { url: `${V}/vgabios.bin` },
      bzimage: { url: `${L}/vmlinuz-virt` },
      initrd: { url: `${L}/initramfs.gz` },
      cmdline: CMDLINE,
      filesystem: { basefs: `${L}/fs.json`, baseurl: `${L}/flat/` },
      hda: this.disks[0],
      hdb: this.disks[1],
      initial_state: state ? { buffer: state } : undefined,
      virtio_console: true,
      autostart: false,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
      acpi: false,
    });
    const when = (name, f) => em.add_listener(name, (x) => { if (em === this.em) f(x); });
    for (let i = 0; i < AGENT; i++) when(`virtio-console${i}-output-bytes`, (b) => this.#output(i, b));
    when(`virtio-console${AGENT}-output-bytes`, (b) => this.#answer(b));
    when("serial0-output-byte", (b) => this.#serial(b));
    when("emulator-loaded", () => {
      const cpu = em.v86.cpu;
      cpu.reboot_internal = () => { em.stop(); this.#reboot(); };
      // The emulator takes the first step it sees in the browser's clock for the clock's resolution, and that first step
      // is the page's whole age: let it see real steps now, or a restored Linux gets the page's age as a jump in time.
      const t = performance.now();
      while (performance.now() - t < 2) cpu.store_current_tsc();
      em.run();
    });
    when("download-progress", (e) => {
      if (this.state === "boot" && e.file_name && e.lengthComputable && e.loaded < e.total) this.#set("boot", `Loading ${e.file_name.split("/").pop()}: ${Math.round(e.loaded / 1024)} KB`);
    });
    when("download-error", (e) => this.#set("bad", "Could not load Linux: " + String((e && e.file_name) || e)));
    when("emulator-started", () => {
      if (this.begun === em) return;
      this.begun = em;
      if (kind === "kernel") this.#go(em);
      else if (kind === "new") this.#wake(em, screens);
      else this.#set("boot", "Starting Linux (the first time takes about 35 seconds)…");
    });
    this.watch = setTimeout(() => {
      if (em === this.em && !this.agent) this.#set("boot", "Linux is taking long to start. If nothing moves, use Reset machine.");
    }, 150000);
  }

  #go(em) {                                               // Linux waits, before it looks at the disks: the time and a seed
    em.serial0_send(`${Math.floor(Date.now() / 1000)} ${this.#seed()}\n`);
  }
  #seed() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join(""); }

  async #wake(em, screens) {                              // a new machine's snapshot is running again
    this.screens = screens.slice();
    screens.forEach((s, i) => this.on.output(i, Uint8Array.from(s, (c) => c.charCodeAt(0))));
    this.agent = true;
    try { await this.run(`date -s @${Math.floor(Date.now() / 1000)} >/dev/null; echo ${this.#seed()} > /dev/urandom`, 20000); } catch { /* the clock stays behind */ }
    if (em === this.em) this.#ready();
  }

  #serial(b) {
    if (b !== 10) { if (this.line.length < 600) this.line += String.fromCharCode(b); return; }
    const line = this.line.replace(/\r/g, "");
    this.line = "";
    const m = /FOCT-(GO|REBOOT|HALT|FAILED)\s*(.*)$/.exec(line);
    if (m) {
      if (m[1] === "GO") this.#waiting();
      else if (m[1] === "REBOOT") this.#reboot();
      else if (m[1] === "HALT") this.#halt();
      else this.#set("bad", "Linux could not start: " + m[2]);
    } else if (/Kernel panic/.test(line)) this.#set("bad", "Linux stopped (" + line.replace(/^\[[^\]]*\]\s*/, "").slice(0, 120) + ").");
  }

  async #waiting() {                                      // a start from nothing has come to the "kernel" snapshot's place
    const em = this.em;
    if (this.kind !== "cold") return;
    if (this.#prefix) {
      try {
        await em.stop();
        const state = await em.save_state();
        if (em !== this.em) return;
        putSnapshot(this.#prefix, "kernel", state);
      } catch (e) { console.warn("Linux Lab: no snapshot", e); }
      em.run();
    }
    this.#go(em);
  }

  async #reboot() {
    const em = this.em;
    if (!em || this.rebooting === em) return;
    this.rebooting = em;
    this.#drop("The machine is restarting.");
    this.#set("boot", "Restarting…");
    await sleep(60);
    if (em !== this.em) return;
    await this.save(false);
    if (em === this.em) this.#boot();
  }

  async #halt() {
    const em = this.em;
    this.#drop("The machine is switched off.");
    await sleep(60);
    if (em !== this.em) return;
    this.em = null;
    try { await em.destroy(); } catch { /* stopped already */ }
    await this.save(false);
    this.#set("off", "The machine is switched off.");
  }

  /** Switches the machine on again (after a halt, or after another tab used it). */
  power() { return this.state === "away" ? this.start() : this.#boot(); }

  /** Throws the machine away and starts a new one. */
  async reset() {
    const old = this.em;
    this.em = null;
    this.touched = false;
    this.#drop("The machine was reset.");
    if (old) { try { await old.destroy(); } catch { /* stopped already */ } }
    try { await this.saving; } catch { /* nothing to wait for */ }
    await forget((k) => k === this.key);
    if (this.state === "away") await this.#take();
    return this.#new();
  }

  /** Ends this machine here (its disks are kept). */
  async leave(state = "off", text = "") {
    await this.save();
    const em = this.em;
    this.em = null;
    this.#drop(text || "The machine was closed.");
    if (em) { try { await em.destroy(); } catch { /* stopped already */ } }
    if (text) this.#set(state, text);
  }
  /** The same, and this object is not used again. */
  async close() {
    await this.leave();
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.hidden);
    window.removeEventListener("pagehide", this.leaving);
    this.channel?.close();
  }

  // -------------------------------------------------------------- the terminals
  #output(port, bytes) {
    this.screens[port] = (this.screens[port] + String.fromCharCode(...bytes)).slice(-SCREEN);
    this.on.output(port, bytes);
  }

  /** Something the student types in a terminal. */
  input(port, text) {
    if (this.hold) { this.hold.push([port, text]); return; }
    if (!this.em) return;
    this.#use();
    this.send(port, enc.encode(text));
  }
  #use() {
    if (this.touched) return;
    this.touched = true;
    for (const d of this.disks) for (const n of d.chunks.keys()) d.dirty.add(n);      // nothing of it is kept yet
  }

  send(port, bytes) {               // a little at a time: Linux drops what arrives when its buffers are full
    const em = this.em;
    if (!em) return Promise.resolve();
    return this.queues[port] = this.queues[port].then(() => new Promise((done) => {
      let at = 0;
      const step = () => {
        if (em !== this.em) { done(); return; }
        const q = em.v86.cpu.devices.virtio_console.virtio.queues[port === 0 ? 0 : 2 * port + 2];
        while (at < bytes.length && q.has_request()) {
          em.bus.send(`virtio-console${port}-input-bytes`, bytes.subarray(at, at + 1024));
          at += 1024;
        }
        if (at < bytes.length) setTimeout(step, 4); else done();
      };
      step();
    }));
  }

  resize(cols, rows) {
    if (!this.em || !this.em.v86 || !this.agent) return;
    for (let i = 0; i < AGENT; i++) this.em.bus.send(`virtio-console${i}-resize`, [cols, rows]);
  }

  // -------------------------------------------------------------- the page's own line
  #answer(bytes) {
    this.buffer += String.fromCharCode(...bytes);
    for (;;) {
      const a = this.buffer.indexOf("\x02"), b = this.buffer.indexOf("\x03", a);
      if (a < 0 || b < 0) return;
      const [id, rc, b64] = this.buffer.slice(a + 1, b).split(" ");
      this.buffer = this.buffer.slice(b + 1);
      if (id === "ready") { this.#up(); continue; }
      const w = this.waiting?.get(id);
      if (!w) continue;
      this.waiting.delete(id);
      clearTimeout(w.timer);
      w.resolve({ rc: Number(rc), out: new TextDecoder().decode(Uint8Array.from(atob(b64 || ""), (c) => c.charCodeAt(0))) });
    }
  }

  /** Runs a bash script as root in the machine -> { rc, out }. */
  run(script, ms = 100000) {
    return new Promise((resolve, reject) => {
      if (!this.em || !this.agent) { reject(new Error("The machine is not running.")); return; }
      const id = "r" + (++this.n);
      const timer = setTimeout(() => { this.waiting.delete(id); reject(new Error("The machine did not answer in time.")); }, ms);
      (this.waiting ||= new Map()).set(id, { resolve, reject, timer });
      let bin = "";
      for (const b of enc.encode(script)) bin += String.fromCharCode(b);
      this.send(AGENT, enc.encode(`${id} ${btoa(bin)}\n`));
    });
  }
  #drop(why) {
    this.agent = false;
    clearTimeout(this.watch);
    for (const w of this.waiting?.values() || []) { clearTimeout(w.timer); w.reject(new Error(why)); }
    this.waiting = new Map();
  }

  #up() {                                                 // the agent has started: so has Linux
    if (this.agent) return;                               // (it was started again)
    this.agent = true;
    if (this.fresh && !this.touched && this.#prefix && this.kind !== "new") this.#keepNew();
    else this.#ready();
  }
  #ready() {
    clearTimeout(this.watch);
    this.seconds = (performance.now() - this.t0) / 1000;
    this.#set("on", `Linux started in ${this.seconds.toFixed(0)} s`);
  }

  async #keepNew() {                // a new machine's first start: once its terminals are up, keep a snapshot of it
    const em = this.em;
    this.hold = [];                 // what is typed meanwhile comes after the snapshot
    this.#set("hold", "Almost ready: keeping this new machine for a quick start next time…");
    const t = performance.now();
    let up = false;
    while (em === this.em && performance.now() - t < 90000) {
      up = PROMPTS.every((re, i) => re.test(plain(this.screens[i]).slice(-200)));
      if (up) break;
      await sleep(250);
    }
    if (em !== this.em) return;
    if (up) {
      try {
        await this.run("sync; sleep 1; sync", 30000);
        await em.stop();
        const state = await em.save_state();
        if (em !== this.em) return;
        const disks = this.disks.map((d) => [d.name, [...d.chunks]]);
        await putSnapshot(this.#prefix, "new", { state, disks, screens: this.screens });
      } catch (e) { console.warn("Linux Lab: no snapshot of the new machine", e); }
      if (em !== this.em) return;
      em.run();
    }
    const typed = this.hold;
    this.hold = null;
    this.#ready();
    for (const [port, text] of typed) this.input(port, text);
  }

  // -------------------------------------------------------------- keeping the disks
  #tick() {
    if (!this.touched || this.saving || this.state !== "on") return;
    if (Date.now() - (this.savedAt || 0) >= SAVE_EVERY && this.disks.some((d) => d.dirty.size)) this.save();
  }

  /** Keeps the changed parts of the disks in this browser (after sync in Linux, if it answers). */
  save(sync = true) {
    if (this.saving) return this.saving;
    if (!this.touched || this.state === "away") return Promise.resolve();
    return this.saving = this.#save(sync).finally(() => { this.saving = null; this.savedAt = Date.now(); });
  }
  async #save(sync) {
    if (sync && this.agent && this.em) { try { await this.run("sync", 20000); } catch { /* as the disks are */ } }
    const parts = [];
    for (const d of this.disks) {
      for (const n of d.dirty) parts.push([d, n, d.chunks.get(n).slice()]);
      d.dirty.clear();
    }
    if (!parts.length) return;
    let lost = false;
    try {
      await tx(["machines", "chunks"], "readwrite", (t) => {
        const q = t.objectStore("machines").get(this.key);
        q.onsuccess = () => {
          if (q.result && q.result.owner !== this.me) { lost = true; t.abort(); return; }
          const s = t.objectStore("chunks");
          for (const [d, n, bytes] of parts) s.put(bytes, [this.key, d.name, n]);
          t.objectStore("machines").put({ owner: this.me, version: this.older ? "older" : this.version, at: Date.now() }, this.key);
        };
      });
      this.unsaved = false;
    } catch (e) {
      if (lost) { this.leave("away", "This machine is open in another tab."); return; }
      for (const [d, n] of parts) d.dirty.add(n);
      if (!this.unsaved) console.warn("Linux Lab: the disks could not be kept in this browser", e);
      this.unsaved = true;
    }
  }

  // -------------------------------------------------------------- one machine, one tab: the newest one has it
  async #take() {
    if (!this.channel) return;
    this.given = false;
    this.holder = false;
    this.channel.postMessage({ what: "take", key: this.key, from: this.me });
    await sleep(150);
    for (let i = 0; this.holder && !this.given && i < 100; i++) await sleep(100);
  }
  async #heard(m) {
    if (!m || m.key !== this.key || m.from === this.me) return;
    if (m.what === "take" && this.em) {
      this.channel.postMessage({ what: "hold", key: this.key, from: this.me, to: m.from });
      await this.leave("away", "This machine is open in another tab.");
      this.channel.postMessage({ what: "given", key: this.key, from: this.me, to: m.from });
    } else if (m.to === this.me && m.what === "hold") this.holder = true;
    else if (m.to === this.me && m.what === "given") this.given = true;
  }
}
