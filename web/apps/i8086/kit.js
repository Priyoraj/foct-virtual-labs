// FoCT Virtual Labs - 8086 Microprocessor Lab: the trainer kit. The same 8086 and boards as the simulator, worked the
// way lab kits are: a hex keypad and an 8-digit display (address and data), and a monitor with
//   EB / EW  examine and change bytes / words of memory     ER  examine and change the registers
//   GO       run from an address                            SS  single step
//   IB / OB  read / write an I/O port                       RESET, NMI
// Programs are keyed in as hex at addresses (from the listing), or loaded from the editor.
import { SEG7 } from "./devices.js";
import { digitSvg, setDigit } from "./boards.js";
import { disasm } from "./disasm.js";
import { hex2, hex4 } from "./cpu.js";
import { escapeHtml, toast } from "/assets/js/foct.js";

const esc = escapeHtml;
const CH = { " ": 0, "-": 0x40, r: 0x50, U: 0x3E, u: 0x1C, n: 0x54, o: 0x5C, d: 0x5E, E: 0x79, F: 0x71, C: 0x39, c: 0x58, t: 0x78, H: 0x76, h: 0x74, L: 0x38, P: 0x73, S: 0x6D, I: 0x30, b: 0x7C, A: 0x77, y: 0x6E, J: 0x1E, G: 0x3D, O: 0x3F, _: 0x08 };
const REGS = [["AX", "A "], ["BX", "b "], ["CX", "C "], ["DX", "d "], ["SP", "SP"], ["BP", "bP"], ["SI", "SI"], ["DI", "dI"], ["CS", "CS"], ["DS", "dS"], ["SS", "SS"], ["ES", "ES"], ["IP", "IP"], ["FLAGS", "FL"]];
const FKEYS = [["RESET", "r"], ["NMI", "f"], ["EB", "f"], ["EW", "f"], ["ER", "f"], ["GO", "f"], ["SS", "f"], ["IB", "f"], ["OB", "f"], ["-", "f"], ["+", "f"], [".", "f"]];
const KEY_TITLE = { RESET: "Reset the kit (Esc)", NMI: "Non-maskable interrupt", EB: "Examine / change a byte of memory", EW: "Examine / change a word of memory", ER: "Examine / change the registers", GO: "Run from an address", SS: "Single step", IB: "Input a byte from a port", OB: "Output a byte to a port", "-": "Previous (minus key)", "+": "Next (plus key, or Space)", ".": "Execute / end (Enter)" };

export class KitView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.mode = "idle"; this.addr = 0x1000; this.seg = 0; this.data = ""; this.field = "addr"; this.reg = 0; this.typed = false;
    el.innerHTML = `<div class="kitwrap">
      <div class="kitbar"><button class="btn btn-sm btn-run" id="kitLoad" title="Assemble the open program and load it into the kit's memory">Load the program</button>
        <span id="kitLoaded"></span><span class="spacer"></span>
        <label style="display:flex;gap:6px;align-items:center">Clock <b id="kitClock"></b></label></div>
      <div class="kitboard">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="silk">FoCT 8086 TRAINER &middot; 5 MHz &middot; 64 KB RAM 0000:0000-FFFF &middot; MONITOR IN ROM</div>
          <div class="chipsrow">
            <div class="ic cpu86" id="kitCpu"><b>8086</b>CPU</div>
            <div class="ic"><b>8255</b>PPI-1</div><div class="ic"><b>8255</b>PPI-2</div><div class="ic"><b>8253</b>PIT</div>
            <div class="ic"><b>8259</b>PIC</div><div class="ic"><b>8279</b>KDC</div><div class="ic"><b>8251</b>USART</div>
          </div>
          <div class="leds"><span><span class="led g on" id="ledPwr"></span>POWER</span><span><span class="led" id="ledRun"></span>RUN</span><span><span class="led" id="ledHlt"></span>HALT</span><span class="silk">J1 / J2: the boards below</span></div>
          <div class="kitnote" id="kitHelp"></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:14px;align-items:center">
          <div class="display7" id="kitDisp" title="Address field and data field"><div class="grp">${[0, 1, 2, 3].map(() => digitSvg()).join("")}</div><div class="grp">${[0, 1, 2, 3].map(() => digitSvg()).join("")}</div></div>
          <div class="kitkeys">
            <div class="fkeys">${FKEYS.map(([k, c]) => `<button class="kk ${c}" data-k="${k}" title="${esc(KEY_TITLE[k] || k)}">${k === "-" ? "&minus; PREV" : k === "+" ? "+ NEXT" : k === "." ? ". EXEC" : k}</button>`).join("")}</div>
            <div class="hkeys">${"CDEF89AB45670123".split("").map((h) => `<button class="kk" data-k="${h}">${h}</button>`).join("")}</div>
          </div>
          <div class="kitnote">Keyboard: 0-9 A-F, <kbd>+</kbd>/<kbd>Space</kbd> next, <kbd>-</kbd> previous, <kbd>Enter</kbd> exec, <kbd>Esc</kbd> reset.</div>
        </div>
      </div>
      <div class="kitbench" id="kitBench"></div>
    </div>`;
    this.digits = el.querySelectorAll("#kitDisp svg.dig");
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) this.key(b.dataset.k); });
    el.querySelector("#kitLoad").onclick = () => this.loadProgram();
    this.keyHandler = (e) => {
      if (this.lab.mode !== "kit" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest && e.target.closest("input, textarea, select, .monaco-editor")) return;
      const k = e.key.toUpperCase();
      let key = null;
      if (/^[0-9A-F]$/.test(k)) key = k;
      else if (k === "+" || k === " " || k === "=") key = "+";
      else if (k === "-") key = "-";
      else if (k === "ENTER" || k === ".") key = ".";
      else if (k === "ESCAPE") key = "RESET";
      if (!key) return;
      e.preventDefault();
      const btn = this.el.querySelector(`[data-k="${CSS.escape(key)}"]`);
      if (btn) { btn.classList.add("down"); setTimeout(() => btn.classList.remove("down"), 120); }
      this.key(key);
    };
    window.addEventListener("keydown", this.keyHandler);
    this.help();
    this.show("FOCt", "  86");
  }

  enter() {
    this.lab.views.bench.moveTo(this.el.querySelector("#kitBench"));
    this.el.querySelector("#kitClock").textContent = `${this.lab.machine.clock / 1e6} MHz`;
    this.loadedText();
    this.update();
  }
  leave() { this.stop(); }

  loadedText() {
    const a = this.lab.asm;
    this.el.querySelector("#kitLoaded").textContent = a ? `${a.name}: ${a.kind === "kit" ? "a kit program" : a.kind === "com" ? "a .COM program" : "an .EXE program"} starting at ${hex4(this.lab.machine.cpu.s[1])}:${hex4(this.lab.machine.cpu.ip)}. GO, then EXEC, runs it.` : "Key a program in with EB, or load the open program.";
  }
  loadProgram() {
    this.stop();
    if (!this.lab.load()) return;
    const cpu = this.lab.machine.cpu;
    this.seg = cpu.s[1]; this.addr = cpu.ip;
    this.mode = "idle";
    this.show(hex4(cpu.ip), "LoAd".replace("o", "o"));
    this.loadedText();
    toast(`Loaded. GO shows ${hex4(cpu.ip)}: press EXEC (.) to run it.`);
  }

  help() {
    this.el.querySelector("#kitHelp").innerHTML = `<b>Key in a program</b>: <kbd>EB</kbd>, the address (e.g. 1000), <kbd>+</kbd>, then each byte and <kbd>+</kbd>; <kbd>.</kbd> ends.
      <b>Run it</b>: <kbd>GO</kbd>, the address, <kbd>.</kbd>; a program ends with <code>HLT</code> (F4) or <code>INT 3</code> (CC).
      <b>Results</b>: <kbd>EB</kbd> or <kbd>EW</kbd> the address, <kbd>+</kbd>; <kbd>ER</kbd> and <kbd>+</kbd> go through AX, BX ... FLAGS.
      <b>Step</b>: <kbd>SS</kbd> runs one instruction (the address of the next and its first byte show); <kbd>+</kbd> steps again.
      <b>Ports</b>: <kbd>IB</kbd> port <kbd>+</kbd> reads it, <kbd>OB</kbd> port <kbd>+</kbd> byte <kbd>.</kbd> writes it. The kit's memory is segment 0000; the simulator shows the same machine.`;
  }

  /** the 8 digits: two strings of 4 characters (hex digits or letters) */
  show(left, right, dots = 0) {
    const pat = (s) => [...String(s).padStart(4, " ").slice(-4)].map((c) => (/[0-9A-F]/.test(c) && !(c in CH && /[A-Z]/.test(c) && !/[A-F]/.test(c)) ? SEG7[parseInt(c, 16)] : CH[c] ?? CH[c.toUpperCase()] ?? 0));
    const segs = [...pat(left), ...pat(right)];
    this.digits.forEach((svg, k) => setDigit(svg, segs[k] | (dots & (1 << (7 - k)) ? 0x80 : 0)));
    this.shown = [left, right];
  }
  mem(off, w = false) {
    const m = this.lab.machine.mem, a = ((this.seg << 4) + off) & 0xFFFFF;
    return w ? m[a] | (m[(a + 1) & 0xFFFFF] << 8) : m[a];
  }
  poke(off, v, w = false) {
    const m = this.lab.machine.mem, a = ((this.seg << 4) + off) & 0xFFFFF;
    if (a >= 0xF0000) { this.err(); return; }
    m[a] = v & 0xFF;
    if (w) m[(a + 1) & 0xFFFFF] = (v >> 8) & 0xFF;
  }
  err() { this.show("Err", "    "); this.mode = "idle"; }

  key(k) {
    const lab = this.lab, m = lab.machine, cpu = m.cpu;
    if (this.running && k !== "RESET" && k !== "NMI") { toast("The program is running: RESET stops it."); return; }
    const hexKey = /^[0-9A-F]$/.test(k);
    switch (k) {
      case "RESET":
        this.stop();
        m.bench.reset();
        cpu.s.fill(0); cpu.ip = 0x1000; cpu.r[4] = 0xFFFE; cpu.flags = 0xF002; cpu.halted = false; cpu.fault = null;
        this.seg = 0; this.mode = "idle";
        lab.state = lab.asm ? "paused" : "idle";
        this.show("FOCt", "  86");
        lab.refresh();
        return;
      case "NMI": m.nmi = true; if (!this.running) toast("NMI: it is taken when the program runs (INT 2)."); return;
      case "EB": case "EW": case "GO": case "IB": case "OB":
        this.mode = k.toLowerCase(); this.field = "addr"; this.typed = false; this.data = "";
        if (k === "GO") { this.seg = cpu.s[1]; this.addr = cpu.ip; this.show(hex4(this.addr), "  Go"); }
        else this.show(hex4(this.mode === "ib" || this.mode === "ob" ? this.port ?? 0 : this.addr), k === "EB" ? "  Eb" : k === "EW" ? "  EU" : k === "IB" ? "  Ib" : "  Ob");
        if (k === "IB" || k === "OB") this.portEntry = this.port ?? 0;
        return;
      case "ER": this.mode = "er"; this.reg = 0; this.typed = false; this.data = ""; this.showReg(); return;
      case "SS": this.mode = "ss"; this.stepOne(); return;
    }
    if (hexKey) {
      const d = parseInt(k, 16);
      if (this.mode === "idle") { toast("Choose a command first: EB, EW, ER, GO, SS, IB or OB."); return; }
      if (this.field === "addr" && ["eb", "ew", "go"].includes(this.mode)) { this.addr = ((this.typed ? this.addr : 0) << 4 | d) & 0xFFFF; this.typed = true; this.show(hex4(this.addr), this.shown[1]); return; }
      if (this.field === "addr" && (this.mode === "ib" || this.mode === "ob")) { this.portEntry = ((this.typed ? this.portEntry : 0) << 4 | d) & 0xFFFF; this.typed = true; this.show(hex4(this.portEntry), this.shown[1]); return; }
      if (this.field === "data" || this.mode === "er") {
        const n = this.mode === "eb" || this.mode === "ob" ? 2 : 4;
        this.data = (this.data + k).slice(-n);
        this.show(this.shown[0], this.data.padStart(n, "0").padStart(4, " "));
        return;
      }
      return;
    }
    // - + .
    switch (this.mode) {
      case "eb": case "ew": {
        const w = this.mode === "ew";
        if (this.field === "addr") { if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); return; } this.field = "data"; this.data = ""; this.showMem(); return; }
        if (this.data) { this.poke(this.addr, parseInt(this.data, 16), w); this.data = ""; }
        if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); lab.refresh(); return; }
        this.addr = (this.addr + (k === "+" ? 1 : -1) * (w ? 2 : 1)) & 0xFFFF;
        this.showMem();
        lab.refresh();
        return;
      }
      case "er": {
        if (this.data) { cpu.set(REGS[this.reg][0], parseInt(this.data, 16)); this.data = ""; }
        if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); lab.refresh(); return; }
        this.reg = (this.reg + (k === "+" ? 1 : REGS.length - 1)) % REGS.length;
        this.showReg();
        lab.refresh();
        return;
      }
      case "go":
        if (k === ".") { this.go(); return; }
        return;
      case "ss":
        if (k === "+") { this.stepOne(); return; }
        if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); }
        return;
      case "ib":
        this.port = this.portEntry;
        if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); return; }
        this.field = "data";
        this.show(hex4(this.port), "  " + hex2(m.portIn(this.port, 0)));
        lab.refresh();
        return;
      case "ob":
        this.port = this.portEntry;
        if (this.field === "addr") { this.field = "data"; this.data = ""; this.show(hex4(this.port), "  --"); return; }
        if (this.data) { m.portOut(this.port, parseInt(this.data, 16), 0); this.data = ""; }
        if (k === ".") { this.mode = "idle"; this.show("    ", "   -"); }
        else this.show(hex4(this.port), "  --");
        lab.refresh();
        return;
    }
  }
  showMem() {
    const w = this.mode === "ew";
    this.show(hex4(this.addr), w ? hex4(this.mem(this.addr, true)) : "  " + hex2(this.mem(this.addr)));
  }
  showReg() {
    const [name, label] = REGS[this.reg];
    this.show(label + "  ", hex4(this.lab.machine.cpu.get(name)));
  }
  stepOne() {
    const lab = this.lab, m = lab.machine, cpu = m.cpu;
    cpu.undo = cpu.undo || [];
    const s = m.step();
    const ip = cpu.ip;
    this.show(hex4(ip), "  " + hex2(m.mem[cpu.lin(cpu.s[1], ip)]));
    if (lab.state === "idle" || lab.state === "ready") lab.state = "paused";
    if (s.reason !== "step") this.ended(s);
    lab.refresh();
  }
  go() {
    const lab = this.lab, m = lab.machine, cpu = m.cpu;
    cpu.s[1] = this.seg; cpu.ip = this.addr; cpu.halted = false; cpu.fault = null;
    cpu.undo = null;
    this.running = true; this.mode = "run";
    lab.state = "running";
    this.show(hex4(this.addr), " run");
    this.el.querySelector("#ledRun").classList.add("on");
    this.el.querySelector("#ledHlt").classList.remove("on");
    this.el.querySelector("#kitCpu").classList.add("busy");
    let last = performance.now(), first = true;
    const frame = (t) => {
      if (!this.running) return;
      const dt = Math.min(100, Math.max(0, t - last));
      last = t;
      let s;
      try { s = m.run(Math.max(1, Math.floor((dt * m.clock) / 1000)), null, first); } catch (e) { s = { reason: "fault", text: String(e.message || e) }; }
      first = false;
      if (s.reason === "input") s = { reason: "fault", text: "The program waits for the PC keyboard (INT 16H / 21H): the kit has none." };
      if (s.reason !== "budget") { this.ended(s); return; }
      lab.refresh();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
  ended(s) {
    const lab = this.lab, cpu = lab.machine.cpu;
    this.stop();
    lab.state = s.reason === "fault" ? "fault" : "ended";
    const ip = cpu.ip;
    if (s.reason === "halt") { this.show(hex4((ip - 1) & 0xFFFF), " HLt"); this.el.querySelector("#ledHlt").classList.add("on"); }
    else if (s.reason === "int3") this.show(hex4((ip - 1) & 0xFFFF), " brk");
    else if (s.reason === "end") this.show(hex4(ip), "donE");
    else { this.show(hex4(ip), " Err"); toast(s.text || "The program stopped.", "bad", 6000); }
    this.mode = "idle";
    lab.refresh();
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.el.querySelector("#ledRun")) this.el.querySelector("#ledRun").classList.remove("on");
    this.el.querySelector("#kitCpu")?.classList.remove("busy");
    if (this.lab.state === "running") this.lab.state = "paused";
  }
  update() {
    this.el.querySelector("#kitClock").textContent = `${this.lab.machine.clock / 1e6} MHz`;
  }
}
