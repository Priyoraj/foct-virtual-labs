// The picture of a C or C++ program that uses graphics.h, above the output: what the program draws (runners/graphics.js
// sends it), and the keys, mouse and sound of the program.
import { downloadBlob } from "/assets/js/foct.js";

const RING = 256;                                  // keys and mouse events in shared memory (secure mode)
const SCAN = { ArrowUp: 72, ArrowDown: 80, ArrowLeft: 75, ArrowRight: 77, Home: 71, End: 79, PageUp: 73, PageDown: 81,
  Insert: 82, Delete: 83, F1: 59, F2: 60, F3: 61, F4: 62, F6: 64, F7: 65, F8: 66, F9: 67, F10: 68 };       // (F5 is Run)
const PLAIN = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9 };
const DOWN = [513, 519, 516], UP = [514, 520, 517], DOUBLE = [515, 521, 518];          // left, middle, right: WM_ numbers
const BIT = [1, 4, 2];

export class GraphicsWindow {
  /** root: an empty element; name(): the file name of a saved picture */
  constructor(root, name) {
    this.root = root;
    this.name = name;
    this.send = null;
    root.className = "gfx";
    root.hidden = true;
    root.innerHTML = `<div class="gfx-bar"><b class="gfx-title">Graphics</b><span class="gfx-size"></span>
        <span class="gfx-state" role="status"></span><span class="spacer"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-do="save" title="Save the picture (PNG)">Save picture</button>
        <button type="button" class="btn btn-ghost btn-sm" data-do="big" title="Large or normal size">Enlarge</button>
        <button type="button" class="btn btn-ghost btn-sm" data-do="hide" title="Hide the picture" aria-label="Hide the picture">&times;</button></div>
      <div class="gfx-stage"><canvas class="gfx-canvas" tabindex="0" aria-label="The program's picture"></canvas></div>`;
    this.canvas = root.querySelector("canvas");
    this.state = root.querySelector(".gfx-state");
    root.querySelector(".gfx-bar").addEventListener("click", (e) => {
      const what = e.target.closest("[data-do]")?.dataset.do;
      if (what === "save") this.canvas.toBlob((png) => png && downloadBlob(`${this.name()}.png`, png), "image/png");
      if (what === "big") this.enlarge(!root.classList.contains("big"));
      if (what === "hide") this.hide();
    });
    const { canvas } = this;
    canvas.addEventListener("keydown", (e) => this.key(e));
    canvas.addEventListener("pointerdown", (e) => { canvas.focus({ preventScroll: true }); this.mouse(DOWN[e.button], e); try { canvas.setPointerCapture(e.pointerId); } catch { /* gone again */ } });
    canvas.addEventListener("pointerup", (e) => this.mouse(UP[e.button], e));
    canvas.addEventListener("pointermove", (e) => this.mouse(512, e));
    canvas.addEventListener("dblclick", (e) => this.mouse(DOUBLE[e.button], e));
    canvas.addEventListener("contextmenu", (e) => { if (this.send) e.preventDefault(); });
    new ResizeObserver(() => this.fit()).observe(root.parentElement);
    window.addEventListener("resize", () => this.fit());
  }

  /** As large as the panel allows, with some lines left for the output below it. */
  fit() {
    if (this.root.hidden || !this.ratio) return;
    const big = this.root.classList.contains("big"), room = big ? document.documentElement : this.root.parentElement;
    const high = big ? room.clientHeight - this.root.firstElementChild.offsetHeight : Math.max(120, room.clientHeight * 0.62);
    const width = Math.floor(Math.min(room.clientWidth, high * this.ratio));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${Math.round(width / this.ratio)}px`;
  }

  /** A program starts. mode: how it waits for the keyboard (stdin.js). Returns the shared ring for its worker in "sab",
   *  else null: messages reach it. An old browser over plain HTTP can do neither ("batch"). */
  connect(worker, mode) {
    this.hide();
    this.deaf = mode === "batch";
    const shared = mode === "sab";
    const ring = shared ? new Int32Array(new SharedArrayBuffer(4 * (4 + 4 * RING))) : null;
    this.send = (...event) => {
      if (!ring) { worker.postMessage({ type: "gfx-input", event }); return; }
      const n = Atomics.load(ring, 0), i = 4 + (n % RING) * 4;
      event.forEach((v, k) => { ring[i + k] = v; });
      Atomics.store(ring, 0, n + 1);
      Atomics.notify(ring, 0);
    };
    return ring ? ring.buffer : null;
  }

  handle(m) {
    if (m.op === "open") this.open(m);
    else if (m.op === "frame") this.ctx?.putImageData(new ImageData(m.data, m.width), 0, m.y);
    else if (m.op === "wait") {
      this.say(m.on ? "Press a key to go on" : "");
      if (m.on) this.focus();
    } else if (m.op === "close") this.say("Closed by closegraph()");
    else if (m.op === "sound") this.sound(m.frequency);
    else if (m.op === "end") this.end();
  }

  open({ width, height, aspect, title }) {
    const { root, canvas } = this;
    canvas.width = width;
    canvas.height = height;
    this.ratio = width / (height * aspect);
    this.ctx = canvas.getContext("2d");
    root.querySelector(".gfx-title").textContent = title || "Graphics";
    root.querySelector(".gfx-size").textContent = `${width} × ${height}`;
    root.hidden = false;
    this.fit();
    this.say(this.deaf ? "Keys and the mouse do not reach the program in this browser: use a new Chrome, Edge or Firefox" : "");
    this.focus();
  }

  focus() {
    if (!this.root.hidden && !document.querySelector(".con-input")) this.canvas.focus({ preventScroll: true });
  }

  say(text) {
    this.state.textContent = text;
  }

  /** The program has ended, or was stopped: its picture stays. */
  end() {
    this.send = null;
    this.sound(0);
    if (this.state.textContent.startsWith("Press")) this.say("");
  }

  hide() {
    this.enlarge(false);
    this.root.hidden = true;
  }

  enlarge(on) {
    this.root.classList.toggle("big", on);
    this.root.querySelector("[data-do=big]").textContent = on ? "Normal size" : "Enlarge";
    this.fit();
    if (on) this.focus();
  }

  key(e) {
    if (!this.send || e.ctrlKey || e.altKey || e.metaKey) return;
    const code = e.key.length === 1 ? e.key.charCodeAt(0) : PLAIN[e.key];
    if (code !== undefined && code < 256) this.send(0, code, 0, 0);
    else if (SCAN[e.key]) { this.send(0, 0, 0, 0); this.send(0, SCAN[e.key], 0, 0); }          // two codes, as in Turbo C
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  mouse(kind, e) {
    if (!this.send || !kind) return;
    const r = this.canvas.getBoundingClientRect();
    const at = (v, from, size, n) => Math.min(n - 1, Math.max(0, Math.floor((v - from) / size * n)));
    const buttons = [0, 1, 2].reduce((all, i) => all | (e.buttons & [1, 4, 2][i] ? BIT[i] : 0), 0);
    this.send(kind, at(e.clientX, r.left, r.width, this.canvas.width), at(e.clientY, r.top, r.height, this.canvas.height), buttons);
  }

  sound(frequency) {
    if (frequency && !this.audio) {
      try {
        this.audio = new AudioContext();
        this.gain = this.audio.createGain();
        this.gain.gain.value = 0;
        this.tone = this.audio.createOscillator();
        this.tone.type = "square";
        this.tone.connect(this.gain).connect(this.audio.destination);
        this.tone.start();
      } catch { return; }
    }
    if (!this.audio) return;
    if (frequency) this.tone.frequency.value = Math.min(12000, Math.max(20, frequency));
    this.gain.gain.value = frequency ? 0.04 : 0;
  }
}
