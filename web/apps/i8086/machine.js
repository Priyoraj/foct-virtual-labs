// FoCT Virtual Labs - 8086 Microprocessor Lab: the machine around the CPU. 1 MB of memory, the BIOS and DOS services
// that lab programs use (INT 21h console, strings, files, time; INT 10h text and 320x200 graphics; INT 16h keyboard;
// INT 1Ah time), the text screen at B800:0000, the keyboard, a disk of files kept in memory, the PC's 18.2 Hz timer,
// the I/O devices (the bench: 8255s with their boards, 8253, 8259, 8279, 8251) and the program loader (.EXE, .COM and
// trainer-kit programs). Time is the CPU's: cycles / clock.
//
// Memory: 0000:0000 interrupt vectors, 0040:0000 BIOS data, 0000:0500 "end of a kit program" (INT 20H), 0070:0000 the
// program's PSP (.EXE and .COM programs; the program follows at 0080:0000), kit programs at 0000:1000, B800:0000 the
// text screen, A000:0000 the graphics screen, F000:0100 the timer interrupt, F000:1000+n the BIOS and DOS services.
import { CPU8086, CF, ZF, IF, hex2, hex4 } from "./cpu.js";

export const PSP = 0x0070;
const KIT_END = 0x0500;
const VIDEO = 0xB8000;
const GFX = 0xA0000;
const TIMER_HZ = 1193182 / 65536;
const ERR = { 1: "invalid function", 2: "file not found", 3: "path not found", 4: "too many open files", 5: "access denied", 6: "invalid handle", 8: "not enough memory" };

// the default VGA palette (the 16 colours of the text screen first)
export const PALETTE = (() => {
  const p = [];
  const ega = [[0, 0, 0], [0, 0, 42], [0, 42, 0], [0, 42, 42], [42, 0, 0], [42, 0, 42], [42, 21, 0], [42, 42, 42], [21, 21, 21],
    [21, 21, 63], [21, 63, 21], [21, 63, 63], [63, 21, 21], [63, 21, 63], [63, 63, 21], [63, 63, 63]];
  for (const c of ega) p.push(c);
  const grays = [0, 5, 8, 11, 14, 17, 20, 24, 28, 32, 36, 40, 45, 50, 56, 63];
  for (const g of grays) p.push([g, g, g]);
  for (const [hi, lo] of [[63, 0], [63, 31], [63, 45], [28, 0], [28, 14], [28, 20], [16, 0], [16, 8], [16, 11]]) {
    const up = (k) => Math.round(lo + (hi - lo) * k / 4), dn = (k) => Math.round(hi - (hi - lo) * k / 4);
    for (let k = 0; k < 4; k++) p.push([up(k), lo, hi]);      // blue to magenta
    for (let k = 0; k < 4; k++) p.push([hi, lo, dn(k)]);      // to red
    for (let k = 0; k < 4; k++) p.push([hi, up(k), lo]);      // to yellow
    for (let k = 0; k < 4; k++) p.push([dn(k), hi, lo]);      // to green
    for (let k = 0; k < 4; k++) p.push([lo, hi, up(k)]);      // to cyan
    for (let k = 0; k < 4; k++) p.push([lo, dn(k), hi]);      // back to blue
  }
  while (p.length < 256) p.push([0, 0, 0]);
  return p.slice(0, 256).map(([r, g, b]) => [r * 255 / 63 | 0, g * 255 / 63 | 0, b * 255 / 63 | 0]);
})();

// an 8x8 font for text in the graphics mode, drawn once from the browser's monospace font
let FONT = null;
function font() {
  if (FONT) return FONT;
  FONT = new Uint8Array(256 * 8);
  try {
    const c = document.createElement("canvas");
    c.width = 8 * 16; c.height = 8 * 16;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff"; g.font = "bold 8px monospace"; g.textBaseline = "top";
    for (let ch = 32; ch < 127; ch++) g.fillText(String.fromCharCode(ch), (ch % 16) * 8, Math.floor(ch / 16) * 8);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let ch = 32; ch < 127; ch++) {
      for (let y = 0; y < 8; y++) {
        let row = 0;
        for (let x = 0; x < 8; x++) if (d[(((Math.floor(ch / 16) * 8 + y) * c.width) + (ch % 16) * 8 + x) * 4] > 110) row |= 0x80 >> x;
        FONT[ch * 8 + y] = row;
      }
    }
  } catch { /* no canvas: blocks */ for (let ch = 33; ch < 127; ch++) for (let y = 1; y < 7; y++) FONT[ch * 8 + y] = 0x7E; }
  return FONT;
}

export class Machine {
  constructor({ bench = null, clock = 5e6 } = {}) {
    this.mem = new Uint8Array(0x100000);
    this.cpu = new CPU8086(this);
    this.bench = bench;
    this.clock = clock;
    this.nmi = false;
    this.video = true;
    this.palette = PALETTE.map((c) => c.slice());
    this.disk = new Map();
    this.printer = "";
    this.notes = [];
    this.powerOn();
  }

  /** Simulated time in microseconds. */
  now() { return this.cpu.cycles * 1e6 / this.clock; }

  powerOn() {
    this.mem.fill(0);
    this.cpu.r.fill(0); this.cpu.s.fill(0);
    this.cpu.ip = 0x1000; this.cpu.flags = 0xF002;
    this.cpu.cycles = 0; this.cpu.count = 0; this.cpu.halted = false; this.cpu.fault = null;
    this.keys = [];
    this.transcript = "";
    this.input = null;
    this.vectors();
    this.setMode(3);
    this.kind = "kit";
    this.ended = null;
    this.stopReq = null;
    this.pcTimer = false;
    this.started = Date.now();
    this.heap = 0x9000;
    if (this.bench) this.bench.reset();
  }

  vectors() {
    const m = this.mem;
    for (let n = 0; n < 256; n++) { m[n * 4] = n; m[n * 4 + 1] = 0x10; m[n * 4 + 2] = 0x00; m[n * 4 + 3] = 0xF0; }
    m.fill(0xCF, 0xF1000, 0xF1100);                     // the services (what the views show there)
    // the timer interrupt (INT 08h): count the tick at 0040:006C, then INT 1Ch
    m.set([0x50, 0x1E, 0x31, 0xC0, 0x8E, 0xD8, 0xFF, 0x06, 0x6C, 0x04, 0x75, 0x04, 0xFF, 0x06, 0x6E, 0x04, 0xCD, 0x1C, 0x1F, 0x58, 0xCF], 0xF0100);
    m[0x20] = 0x00; m[0x21] = 0x01; m[0x22] = 0x00; m[0x23] = 0xF0;
    m.set([0xCD, 0x20], KIT_END);                        // the end of a trainer-kit program that RETs
    const secs = (() => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); })();
    const ticks = Math.floor(secs * TIMER_HZ);
    this.w16(0x46C, ticks & 0xFFFF); this.w16(0x46E, ticks >>> 16);
    this.w16(0x413, 640);
    this.w16(0x410, 0x0021);
  }

  r16(a) { return this.mem[a] | (this.mem[a + 1] << 8); }
  w16(a, v) { this.mem[a] = v & 0xFF; this.mem[a + 1] = (v >> 8) & 0xFF; }
  str(seg, off, max = 255, end = 0) {
    let s = "";
    for (let k = 0; k < max; k++) { const c = this.mem[((seg << 4) + ((off + k) & 0xFFFF)) & 0xFFFFF]; if (c === end) break; s += String.fromCharCode(c); }
    return s;
  }

  // ------------------------------------------------------------------ loading a program
  /** Loads an assembled program (asm.js's result). Returns where it is: { cs, ip, ss, sp, ds, es, base }. */
  load(r) {
    this.powerOn();
    const cpu = this.cpu, m = this.mem;
    this.kind = r.kind;
    let at;
    if (r.kind === "kit") {
      for (const k of r.sparse) m[k] = r.image[k];
      cpu.s.fill(0);
      cpu.ip = r.entry.off;
      cpu.r[4] = 0xFFFE;
      cpu.flags = 0xF002;
      cpu.push(KIT_END);
      at = { base: 0, seg: () => 0 };
    } else {
      const p = PSP;
      m[(p << 4)] = 0xCD; m[(p << 4) + 1] = 0x20;
      this.w16((p << 4) + 2, 0xA000);
      m[(p << 4) + 0x80] = 0; m[(p << 4) + 0x81] = 0x0D;
      this.heap = 0x9000;
      if (r.kind === "com") {
        m.set(r.image.subarray(0x100), (p << 4) + 0x100);
        cpu.s[0] = cpu.s[1] = cpu.s[2] = cpu.s[3] = p;
        cpu.ip = r.entry ? r.entry.off : 0x100;
        cpu.r[4] = 0xFFFE;
        this.w16((p << 4) + 0xFFFE, 0);
        at = { base: p, seg: () => p };
      } else {
        const base = p + 0x10;
        m.set(r.image, base << 4);
        for (const f of r.fixups) this.w16((base << 4) + f, (this.r16((base << 4) + f) + base) & 0xFFFF);
        cpu.s[1] = base + (r.entry ? r.entry.frame : 0);
        cpu.ip = r.entry ? r.entry.off : 0;
        if (r.stack) { cpu.s[2] = base + r.stack.frame; cpu.r[4] = r.stack.off & 0xFFFF; }
        else { cpu.s[2] = base; cpu.r[4] = 0; }
        cpu.s[3] = cpu.s[0] = p;
        at = { base, seg: (frame) => base + frame };
        this.heap = Math.min(0x9000, Math.max(base + ((r.image.length + 15) >> 4) + 0x100, 0x2000));
      }
      cpu.flags = 0xF202;
      this.pcTimer = true;
      this.nextTick = Math.floor(this.clock / TIMER_HZ);
    }
    this.loaded = r;
    this.at = at;
    return { cs: cpu.s[1], ip: cpu.ip, ss: cpu.s[2], sp: cpu.r[4], ds: cpu.s[3], es: cpu.s[0], base: at.base };
  }

  /** The linear address of a segment:offset of the program (frame relative to the image, as asm.js gives it). */
  addr(frame, off) {
    if (!this.loaded) return off;
    if (this.loaded.kind === "kit") return off & 0xFFFFF;
    if (this.loaded.kind === "com") return ((PSP << 4) + off) & 0xFFFFF;
    return (((PSP + 0x10 + frame) << 4) + off) & 0xFFFFF;
  }

  // ------------------------------------------------------------------ running
  /** Runs for up to `budget` cycles. Stops at a breakpoint (a Set of linear addresses), the program's end, a fault,
   *  when it waits for a key, or when it halts with interrupts off. -> { reason, text } */
  run(budget, breakpoints = null, first = true) {
    const cpu = this.cpu, end = cpu.cycles + budget;
    this.stopReq = null;
    let n = 0, skipBreak = first;
    while (cpu.cycles < end) {
      if (cpu.halted) {
        if (!(cpu.flags & IF) && !this.nmi) return { reason: "halt", text: "The program stopped at HLT." };
        cpu.cycles += Math.min(200, end - cpu.cycles);
        if (this.bench) this.bench.tick(this.now());
        cpu.step();
        if (cpu.halted) continue;
      }
      if (breakpoints && breakpoints.size && !skipBreak && breakpoints.has(((cpu.s[1] << 4) + cpu.ip) & 0xFFFFF)) return { reason: "break" };
      skipBreak = false;
      cpu.step();
      if (cpu.fault) return { reason: "fault", text: cpu.fault };
      if (cpu.blocked) return { reason: "input" };
      if (this.stopReq) { const s = this.stopReq; this.stopReq = null; return s; }
      if ((++n & 31) === 0 && this.bench) this.bench.tick(this.now());
    }
    if (this.bench) this.bench.tick(this.now());
    return { reason: "budget" };
  }

  /** One instruction (the views' Step). */
  step() {
    const cpu = this.cpu;
    this.stopReq = null;
    if (cpu.halted && !(cpu.flags & IF) && !this.nmi) return { reason: "halt", text: "The program stopped at HLT." };
    cpu.step();
    if (this.bench) this.bench.tick(this.now());
    if (cpu.fault) return { reason: "fault", text: cpu.fault };
    if (cpu.blocked) return { reason: "input" };
    if (this.stopReq) { const s = this.stopReq; this.stopReq = null; return s; }
    return { reason: "step" };
  }

  // ------------------------------------------------------------------ the CPU's outside world
  portIn(port, w) {
    if (w) return this.portIn(port, 0) | (this.portIn((port + 1) & 0xFFFF, 0) << 8);
    const v = this.bench ? this.bench.read(port, this.now()) : undefined;
    return v === undefined ? 0xFF : v & 0xFF;
  }
  portOut(port, v, w) {
    if (w) { this.portOut(port, v & 0xFF, 0); this.portOut((port + 1) & 0xFFFF, v >> 8, 0); return; }
    if (this.bench) this.bench.write(port, v & 0xFF, this.now());
  }
  intr() {
    if (this.pcTimer && this.cpu.cycles >= this.nextTick) {
      this.nextTick += Math.floor(this.clock / TIMER_HZ);
      if (this.cpu.cycles > this.nextTick) this.nextTick = this.cpu.cycles + Math.floor(this.clock / TIMER_HZ);
      return 8;
    }
    if (this.bench) return this.bench.intr(this.now());
    return -1;
  }

  /** A key from the keyboard (ascii and scan code). */
  key(ascii, scan = 0) {
    if (this.keys.length < 64) this.keys.push({ ascii: ascii & 0xFF, scan: scan & 0xFF });
  }
  typeText(text) { for (const ch of text) this.key(ch === "\n" ? 13 : ch.charCodeAt(0) & 0xFF, ch === "\n" ? 0x1C : 0); }

  // ------------------------------------------------------------------ the screen
  setMode(mode) {
    mode &= 0x7F;
    if (![0, 1, 2, 3, 7, 0x13].includes(mode)) mode = 3;
    this.vmode = mode;
    this.cols = mode === 0 || mode === 1 ? 40 : mode === 0x13 ? 40 : 80;
    this.rows = 25;
    this.curX = 0; this.curY = 0;
    this.page = 0;
    this.cursorShape = 0x0607;
    if (mode === 0x13) this.mem.fill(0, GFX, GFX + 64000);
    else for (let k = 0; k < 80 * 25; k++) { this.mem[VIDEO + k * 2] = 0x20; this.mem[VIDEO + k * 2 + 1] = 0x07; }
    this.mem[0x449] = mode;
    this.w16(0x44A, this.cols);
    this.syncCursor();
    this.video = true;
  }
  syncCursor() { this.mem[0x450] = this.curX; this.mem[0x451] = this.curY; this.video = true; }
  cell(x, y) { return VIDEO + (y * this.cols + x) * 2; }
  scroll(top, left, bottom, right, lines, attr, up = true) {
    if (this.vmode === 0x13) {
      const h = (bottom - top + 1) * 8, w = (right - left + 1) * 8, x0 = left * 8, y0 = top * 8, n = lines ? Math.min(lines * 8, h) : h;
      for (let y = 0; y < h; y++) {
        const dst = up ? y0 + y : y0 + h - 1 - y, src = up ? dst + n : dst - n;
        for (let x = 0; x < w; x++) this.mem[GFX + dst * 320 + x0 + x] = (up ? y + n < h : y + n < h) ? this.mem[GFX + src * 320 + x0 + x] : 0;
      }
      this.video = true;
      return;
    }
    bottom = Math.min(bottom, this.rows - 1); right = Math.min(right, this.cols - 1);
    const h = bottom - top + 1, n = lines && lines < h ? lines : h;
    for (let y = 0; y < h; y++) {
      const dy = up ? top + y : bottom - y, sy = up ? dy + n : dy - n, keep = y + n < h;
      for (let x = left; x <= right; x++) {
        const d = this.cell(x, dy);
        if (keep) { const s = this.cell(x, sy); this.mem[d] = this.mem[s]; this.mem[d + 1] = this.mem[s + 1]; }
        else { this.mem[d] = 0x20; this.mem[d + 1] = attr; }
      }
    }
    this.video = true;
  }
  putChar(ch, attr, x = this.curX, y = this.curY, count = 1, keepAttr = false) {
    if (this.vmode === 0x13) {
      const f = font();
      for (let k = 0; k < count; k++) {
        const cx = x + k;
        if (cx >= 40) break;
        for (let r = 0; r < 8; r++) {
          const bits = f[(ch & 0xFF) * 8 + r];
          for (let c = 0; c < 8; c++) {
            const a = GFX + (y * 8 + r) * 320 + cx * 8 + c;
            if (bits & (0x80 >> c)) this.mem[a] = attr & 0x80 ? this.mem[a] ^ (attr & 0x7F) : attr;
            else if (!(attr & 0x80)) this.mem[a] = 0;
          }
        }
      }
      this.video = true;
      return;
    }
    for (let k = 0; k < count; k++) {
      const pos = y * this.cols + x + k;
      if (pos >= this.cols * this.rows) break;
      this.mem[VIDEO + pos * 2] = ch & 0xFF;
      if (!keepAttr) this.mem[VIDEO + pos * 2 + 1] = attr;
    }
    this.video = true;
  }
  /** The BIOS teletype: CR, LF, backspace, bell, wrap and scroll. */
  tty(ch, color = 0x07) {
    ch &= 0xFF;
    if (this.transcript.length < 65536) this.transcript += String.fromCharCode(ch);
    if (ch === 13) this.curX = 0;
    else if (ch === 10) this.curY++;
    else if (ch === 8) { if (this.curX > 0) this.curX--; }
    else if (ch === 7) { this.bell = (this.bell || 0) + 1; }
    else {
      const attr = this.vmode === 0x13 ? color : this.mem[this.cell(this.curX, this.curY) + 1] || 0x07;
      this.putChar(ch, attr, this.curX, this.curY, 1, this.vmode !== 0x13);
      if (++this.curX >= this.cols) { this.curX = 0; this.curY++; }
    }
    if (this.curY >= this.rows) { this.scroll(0, 0, this.rows - 1, this.cols - 1, 1, 0x07); this.curY = this.rows - 1; }
    this.syncCursor();
  }
  /** DOS's console output: tabs become spaces. */
  out(ch) {
    if (ch === 9) { do this.tty(32); while (this.curX % 8); return; }
    this.tty(ch);
  }
  outText(s) { for (const ch of s) this.out(ch.charCodeAt(0)); }
  /** The text screen as lines (for checks and tests). */
  screenText() {
    if (this.vmode === 0x13) return "";
    const out = [];
    for (let y = 0; y < this.rows; y++) {
      let s = "";
      for (let x = 0; x < this.cols; x++) s += String.fromCharCode(this.mem[this.cell(x, y)] || 32);
      out.push(s.replace(/\s+$/, ""));
    }
    while (out.length && !out[out.length - 1]) out.pop();
    return out.join("\n");
  }

  // ------------------------------------------------------------------ the BIOS and DOS services
  hle(n, cpu) {
    switch (n) {
      case 0x00:
        this.outText("\r\nDivide overflow\r\n");
        this.stopReq = { reason: "fault", text: "Divide error (INT 0): the divisor is 0, or the quotient is too big for AL (AX)." };
        return true;
      case 0x01: this.stopReq = { reason: "trap", text: "Single-step trap (INT 1): the TF flag is set." }; return true;
      case 0x02: return true;
      case 0x03: this.stopReq = { reason: "int3", text: "Breakpoint (INT 3)." }; return true;
      case 0x04: this.stopReq = { reason: "fault", text: "Overflow (INTO with OF set)." }; return true;
      case 0x10: return this.int10(cpu);
      case 0x11: cpu.r[0] = this.r16(0x410); return true;
      case 0x12: cpu.r[0] = 640; return true;
      case 0x13: cpu.p8(4, 1); cpu.setStackedFlag(CF, true); return true;
      case 0x14: cpu.r[0] = 0x6000; return true;
      case 0x15:
        if ((cpu.r[0] >> 8) === 0x86) { cpu.cycles += Math.floor((cpu.r[1] * 65536 + cpu.r[2]) * this.clock / 1e6); cpu.setStackedFlag(CF, false); return true; }
        cpu.p8(4, 0x86); cpu.setStackedFlag(CF, true); return true;
      case 0x16: return this.int16(cpu);
      case 0x17: {
        const ah = cpu.r[0] >> 8;
        if (ah === 0) this.printer += String.fromCharCode(cpu.r[0] & 0xFF);
        cpu.p8(4, 0x90);
        return true;
      }
      case 0x19: this.stopReq = { reason: "end", text: "INT 19H: the PC would start again." }; return true;
      case 0x1A: return this.int1a(cpu);
      case 0x20: case 0x27: this.end(0); return true;
      case 0x21: return this.int21(cpu);
      case 0x33: cpu.r[0] = 0; return true;
    }
    return true;
  }

  end(code) {
    this.ended = { code: code & 0xFF };
    this.stopReq = { reason: "end", text: `The program ended${this.kind === "kit" ? "" : ` (exit code ${code & 0xFF})`}.` };
  }

  int10(cpu) {
    const r = cpu.r, ah = r[0] >> 8, al = r[0] & 0xFF, bl = r[3] & 0xFF, bh = r[3] >> 8;
    switch (ah) {
      case 0x00: this.setMode(al); return true;
      case 0x01: this.cursorShape = r[1]; this.video = true; return true;
      case 0x02: this.curY = Math.min(r[2] >> 8, this.rows - 1); this.curX = Math.min(r[2] & 0xFF, this.cols - 1); this.syncCursor(); return true;
      case 0x03: r[2] = (this.curY << 8) | this.curX; r[1] = this.cursorShape; return true;
      case 0x05: return true;
      case 0x06: case 0x07: this.scroll(r[1] >> 8, r[1] & 0xFF, r[2] >> 8, r[2] & 0xFF, al, bh, ah === 0x06); return true;
      case 0x08: {
        const c = this.cell(this.curX, this.curY);
        r[0] = this.vmode === 0x13 ? 0 : (this.mem[c + 1] << 8) | this.mem[c];
        return true;
      }
      case 0x09: this.putChar(al, bl, this.curX, this.curY, r[1]); return true;
      case 0x0A: this.putChar(al, bl, this.curX, this.curY, r[1], this.vmode !== 0x13); return true;
      case 0x0B: return true;
      case 0x0C: if (this.vmode === 0x13 && r[1] < 320 && r[2] < 200) { const a = GFX + r[2] * 320 + r[1]; this.mem[a] = al & 0x80 ? this.mem[a] ^ (al & 0x7F) : al; this.video = true; } return true;
      case 0x0D: cpu.p8(0, this.vmode === 0x13 && r[1] < 320 && r[2] < 200 ? this.mem[GFX + r[2] * 320 + r[1]] : 0); return true;
      case 0x0E: this.tty(al, bl); return true;
      case 0x0F: r[0] = (this.cols << 8) | this.vmode; cpu.p8(7, 0); return true;
      case 0x10: {
        if (al === 0x10) { const i = r[3] & 0xFF; this.palette[i] = [((r[2] >> 8) & 63) * 255 / 63 | 0, ((r[1] >> 8) & 63) * 255 / 63 | 0, (r[1] & 63) * 255 / 63 | 0]; this.video = true; }
        else if (al === 0x12) {
          for (let k = 0; k < r[1]; k++) {
            const a = ((cpu.s[0] << 4) + r[2] + k * 3) & 0xFFFFF;
            this.palette[(r[3] + k) & 0xFF] = [this.mem[a] * 255 / 63 | 0, this.mem[a + 1] * 255 / 63 | 0, this.mem[a + 2] * 255 / 63 | 0];
          }
          this.video = true;
        } else if (al === 0x15) { const c = this.palette[r[3] & 0xFF]; r[2] = (r[2] & 0xFF) | ((c[0] * 63 / 255 | 0) << 8); r[1] = ((c[1] * 63 / 255 | 0) << 8) | (c[2] * 63 / 255 | 0); }
        return true;
      }
      case 0x13: {
        const len = r[1], x0 = r[2] & 0xFF, y0 = r[2] >> 8, attrs = al & 2;
        const sx = this.curX, sy = this.curY;
        this.curX = x0; this.curY = y0;
        let off = r[5];
        for (let k = 0; k < len; k++) {
          const ch = this.mem[((cpu.s[0] << 4) + off) & 0xFFFFF];
          off = (off + 1) & 0xFFFF;
          let attr = bl;
          if (attrs) { attr = this.mem[((cpu.s[0] << 4) + off) & 0xFFFFF]; off = (off + 1) & 0xFFFF; }
          if (ch === 13 || ch === 10 || ch === 8 || ch === 7) this.tty(ch);
          else {
            this.putChar(ch, attr, this.curX, this.curY);
            if (++this.curX >= this.cols) { this.curX = 0; if (++this.curY >= this.rows) { this.scroll(0, 0, this.rows - 1, this.cols - 1, 1, 7); this.curY = this.rows - 1; } }
          }
        }
        if (!(al & 1)) { this.curX = sx; this.curY = sy; }
        this.syncCursor();
        return true;
      }
    }
    return true;
  }

  int16(cpu) {
    const ah = cpu.r[0] >> 8;
    if (ah === 0x00 || ah === 0x10) {
      if (!this.keys.length) return false;
      const k = this.keys.shift();
      cpu.r[0] = (k.scan << 8) | k.ascii;
      return true;
    }
    if (ah === 0x01 || ah === 0x11) {
      if (!this.keys.length) { cpu.setStackedFlag(ZF, true); this.idle(); return true; }
      cpu.r[0] = (this.keys[0].scan << 8) | this.keys[0].ascii;
      cpu.setStackedFlag(ZF, false);
      return true;
    }
    if (ah === 0x02) { cpu.p8(0, 0); return true; }
    return true;
  }
  /** A program that polls the keyboard in a loop: let the screen catch up (it is waiting for a person). */
  idle() { this.polls = (this.polls || 0) + 1; }

  int1a(cpu) {
    const r = cpu.r, ah = r[0] >> 8;
    const elapsed = this.cpu.cycles / this.clock, start = new Date(this.started), t = new Date(start.getTime() + elapsed * 1000);
    const bcd = (v) => ((Math.floor(v / 10) << 4) | (v % 10)) & 0xFF;
    if (ah === 0x00) { r[1] = this.r16(0x46E); r[2] = this.r16(0x46C); cpu.p8(0, 0); return true; }
    if (ah === 0x02) { r[1] = (bcd(t.getHours()) << 8) | bcd(t.getMinutes()); r[2] = bcd(t.getSeconds()) << 8; cpu.setStackedFlag(CF, false); return true; }
    if (ah === 0x04) { r[1] = (bcd(Math.floor(t.getFullYear() / 100)) << 8) | bcd(t.getFullYear() % 100); r[2] = (bcd(t.getMonth() + 1) << 8) | bcd(t.getDate()); cpu.setStackedFlag(CF, false); return true; }
    return true;
  }

  dosError(cpu, code) { cpu.r[0] = code; cpu.setStackedFlag(CF, true); return true; }
  dosOk(cpu) { cpu.setStackedFlag(CF, false); return true; }

  fileName(seg, off) {
    let s = this.str(seg, off, 128).trim().toUpperCase().replace(/\//g, "\\");
    s = s.replace(/^[A-Z]:/, "").replace(/^.*\\/, "");
    return s;
  }

  /** Line input (INT 21h 0Ah and reading the console): edits with backspace until Enter. */
  readLine(max, echo = true) {
    if (!this.input) this.input = { buf: [] };
    const st = this.input;
    while (this.keys.length) {
      const k = this.keys.shift();
      if (k.ascii === 13) { if (echo) this.out(13); this.input = null; return st.buf; }
      if (k.ascii === 8) { if (st.buf.length) { st.buf.pop(); if (echo) { this.tty(8); this.tty(32); this.tty(8); } } continue; }
      if (k.ascii === 27) { while (st.buf.length) { st.buf.pop(); if (echo) { this.tty(8); this.tty(32); this.tty(8); } } continue; }
      if (k.ascii === 0) continue;
      if (st.buf.length < max) { st.buf.push(k.ascii); if (echo) this.out(k.ascii); } else this.bell = (this.bell || 0) + 1;
    }
    return null;
  }

  int21(cpu) {
    const r = cpu.r, s = cpu.s, ah = r[0] >> 8, al = r[0] & 0xFF, dl = r[2] & 0xFF;
    switch (ah) {
      case 0x00: this.end(0); return true;
      case 0x01: case 0x07: case 0x08: {
        if (!this.keys.length) return false;
        const k = this.keys.shift();
        if (ah === 0x01) this.out(k.ascii);
        cpu.p8(0, k.ascii);
        return true;
      }
      case 0x02: this.out(dl); cpu.p8(0, dl); return true;
      case 0x03: cpu.p8(0, 0); return true;
      case 0x04: return true;
      case 0x05: this.printer += String.fromCharCode(dl); return true;
      case 0x06:
        if (dl === 0xFF) {
          if (!this.keys.length) { cpu.p8(0, 0); cpu.setStackedFlag(ZF, true); this.idle(); return true; }
          cpu.p8(0, this.keys.shift().ascii); cpu.setStackedFlag(ZF, false); return true;
        }
        this.out(dl); cpu.p8(0, dl); return true;
      case 0x09: {
        let off = r[2], n = 0;
        for (;;) {
          const c = this.mem[((s[3] << 4) + off) & 0xFFFFF];
          if (c === 0x24) break;
          this.out(c);
          off = (off + 1) & 0xFFFF;
          if (++n > 65535) break;
        }
        cpu.p8(0, 0x24);
        return true;
      }
      case 0x0A: {
        const base = ((s[3] << 4) + r[2]) & 0xFFFFF, max = this.mem[base];
        if (!max) return true;
        const line = this.readLine(max - 1);
        if (!line) return false;
        this.mem[(base + 1) & 0xFFFFF] = line.length;
        line.forEach((c, k) => { this.mem[(base + 2 + k) & 0xFFFFF] = c; });
        this.mem[(base + 2 + line.length) & 0xFFFFF] = 13;
        return true;
      }
      case 0x0B: cpu.p8(0, this.keys.length ? 0xFF : 0); if (!this.keys.length) this.idle(); return true;
      case 0x0C: {
        if (!this.flushing) { this.keys = []; this.flushing = true; }      // what was typed before goes
        if (![0x01, 0x06, 0x07, 0x08, 0x0A].includes(al)) { this.flushing = false; return true; }
        r[0] = (al << 8) | al;
        if (this.int21(cpu) === false) { r[0] = 0x0C00 | al; return false; }
        this.flushing = false;
        return true;
      }
      case 0x0D: return true;
      case 0x0E: cpu.p8(0, 5); return true;
      case 0x19: cpu.p8(0, 2); return true;
      case 0x1A: this.dta = [s[3], r[2]]; return true;
      case 0x25: { const v = al * 4; this.w16(v, r[2]); this.w16(v + 2, s[3]); return true; }
      case 0x2A: { const t = this.clockNow(); r[1] = t.getFullYear(); r[2] = ((t.getMonth() + 1) << 8) | t.getDate(); cpu.p8(0, t.getDay()); return true; }
      case 0x2C: { const t = this.clockNow(); r[1] = (t.getHours() << 8) | t.getMinutes(); r[2] = (t.getSeconds() << 8) | Math.floor(t.getMilliseconds() / 10); return true; }
      case 0x2B: case 0x2D: cpu.p8(0, 0); return true;
      case 0x2F: { const [ds, dx] = this.dta || [PSP, 0x80]; s[0] = ds; r[3] = dx; return true; }
      case 0x30: r[0] = 0x0005; r[3] = 0; r[1] = 0; return true;
      case 0x33: r[2] &= 0xFF00; return true;
      case 0x35: { const v = al * 4; r[3] = this.r16(v); s[0] = this.r16(v + 2); return true; }
      case 0x36: r[0] = 1; r[3] = 4000; r[1] = 512; r[2] = 8000; return true;
      case 0x39: case 0x3A: case 0x3B: return this.dosOk(cpu);
      case 0x3C: case 0x5B: {
        const name = this.fileName(s[3], r[2]);
        if (!/^[A-Z0-9_\-$~!#%&{}()@'^]{1,8}(\.[A-Z0-9_\-$~!#%&{}()@'^]{0,3})?$/.test(name)) return this.dosError(cpu, 3);
        if (ah === 0x5B && this.disk.has(name)) return this.dosError(cpu, 80);
        this.disk.set(name, new Uint8Array(0));
        return this.openHandle(cpu, name, 2);
      }
      case 0x3D: {
        const name = this.fileName(s[3], r[2]);
        if (name === "CON") return this.openHandle(cpu, "CON", al & 3, "con");
        if (name === "NUL") return this.openHandle(cpu, "NUL", al & 3, "nul");
        if (name === "PRN" || name === "LPT1") return this.openHandle(cpu, "PRN", al & 3, "prn");
        if (!this.disk.has(name)) return this.dosError(cpu, 2);
        return this.openHandle(cpu, name, al & 3);
      }
      case 0x3E: {
        const h = this.handles[r[3]];
        if (!h) return this.dosError(cpu, 6);
        if (r[3] > 4) this.handles[r[3]] = null;
        return this.dosOk(cpu);
      }
      case 0x3F: return this.dosRead(cpu);
      case 0x40: return this.dosWrite(cpu);
      case 0x41: { const name = this.fileName(s[3], r[2]); if (!this.disk.has(name)) return this.dosError(cpu, 2); this.disk.delete(name); return this.dosOk(cpu); }
      case 0x42: {
        const h = this.handles[r[3]];
        if (!h || h.dev) return this.dosError(cpu, 6);
        const off = r[1] * 65536 + r[2], len = this.disk.get(h.name)?.length || 0;
        const signed = off > 0x7FFFFFFF ? off - 0x100000000 : off;
        const pos = Math.max(0, (al === 0 ? 0 : al === 1 ? h.pos : len) + (al === 0 ? off : signed));
        h.pos = pos;
        r[0] = pos & 0xFFFF; r[2] = (pos >>> 16) & 0xFFFF;
        return this.dosOk(cpu);
      }
      case 0x43: { const name = this.fileName(s[3], r[2]); if (!this.disk.has(name)) return this.dosError(cpu, 2); if (al === 0) r[1] = 0x20; return this.dosOk(cpu); }
      case 0x44: {
        const h = this.handles[r[3]];
        if (al === 0) { if (!h) return this.dosError(cpu, 6); r[2] = h.dev ? 0x80D3 : 0x0002; return this.dosOk(cpu); }
        return this.dosOk(cpu);
      }
      case 0x47: { const a = ((s[3] << 4) + r[6]) & 0xFFFFF; this.mem[a] = 0; return this.dosOk(cpu); }
      case 0x48: {
        const top = 0x9FFF;
        if (this.heap + r[3] > top) { r[3] = Math.max(0, top - this.heap); return this.dosError(cpu, 8); }
        r[0] = this.heap; this.heap += r[3] + 1;
        return this.dosOk(cpu);
      }
      case 0x49: case 0x4A: return this.dosOk(cpu);
      case 0x4C: this.end(al); return true;
      case 0x4D: r[0] = 0; return true;
      case 0x56: {
        const from = this.fileName(s[3], r[2]), to = this.fileName(s[0], r[7]);
        if (!this.disk.has(from)) return this.dosError(cpu, 2);
        if (this.disk.has(to)) return this.dosError(cpu, 5);
        this.disk.set(to, this.disk.get(from)); this.disk.delete(from);
        return this.dosOk(cpu);
      }
      case 0x57: r[1] = 0; r[2] = 0; return this.dosOk(cpu);
      case 0x62: case 0x51: r[3] = PSP; return true;
    }
    this.note(`INT 21H function ${hex2(ah)}H is not in this simulator (it is in the DOS machine)`);
    cpu.p8(0, 0);
    return true;
  }

  note(text) { if (!this.notes.includes(text)) this.notes.push(text); }
  clockNow() { return new Date(this.started + (this.cpu.cycles / this.clock) * 1000); }

  get handles() {
    if (!this._handles) this._handles = [{ dev: "con", name: "CON" }, { dev: "con", name: "CON" }, { dev: "con", name: "CON" }, { dev: "nul", name: "AUX" }, { dev: "prn", name: "PRN" }];
    return this._handles;
  }
  openHandle(cpu, name, mode, dev = null) {
    const hs = this.handles;
    let h = 5;
    while (h < hs.length && hs[h]) h++;
    if (h >= 20) return this.dosError(cpu, 4);
    hs[h] = { name, pos: 0, mode, dev };
    cpu.r[0] = h;
    return this.dosOk(cpu);
  }
  dosRead(cpu) {
    const r = cpu.r, s = cpu.s, h = this.handles[r[3]];
    if (!h) return this.dosError(cpu, 6);
    const dst = ((s[3] << 4) + r[2]) & 0xFFFFF;
    if (h.dev === "con") {
      if (!this.pendingLine) {
        const line = this.readLine(126);
        if (!line) return false;
        this.out(10);
        this.pendingLine = [...line, 13, 10];
      }
      const n = Math.min(r[1], this.pendingLine.length);
      for (let k = 0; k < n; k++) this.mem[(dst + k) & 0xFFFFF] = this.pendingLine[k];
      this.pendingLine = this.pendingLine.slice(n);
      if (!this.pendingLine.length) this.pendingLine = null;
      r[0] = n;
      return this.dosOk(cpu);
    }
    if (h.dev) { r[0] = 0; return this.dosOk(cpu); }
    const data = this.disk.get(h.name) || new Uint8Array(0);
    const n = Math.max(0, Math.min(r[1], data.length - h.pos));
    for (let k = 0; k < n; k++) this.mem[(dst + k) & 0xFFFFF] = data[h.pos + k];
    h.pos += n;
    r[0] = n;
    return this.dosOk(cpu);
  }
  dosWrite(cpu) {
    const r = cpu.r, s = cpu.s, h = this.handles[r[3]];
    if (!h) return this.dosError(cpu, 6);
    const src = ((s[3] << 4) + r[2]) & 0xFFFFF, n = r[1];
    if (h.dev === "con") { for (let k = 0; k < n; k++) this.out(this.mem[(src + k) & 0xFFFFF]); r[0] = n; return this.dosOk(cpu); }
    if (h.dev === "prn") { for (let k = 0; k < n; k++) this.printer += String.fromCharCode(this.mem[(src + k) & 0xFFFFF]); r[0] = n; return this.dosOk(cpu); }
    if (h.dev) { r[0] = n; return this.dosOk(cpu); }
    if (h.mode === 0) return this.dosError(cpu, 5);
    let data = this.disk.get(h.name) || new Uint8Array(0);
    if (n === 0) { data = data.slice(0, h.pos); this.disk.set(h.name, data); r[0] = 0; return this.dosOk(cpu); }
    if (h.pos + n > data.length) { const d = new Uint8Array(h.pos + n); d.set(data); data = d; }
    for (let k = 0; k < n; k++) data[h.pos + k] = this.mem[(src + k) & 0xFFFFF];
    this.disk.set(h.name, data);
    h.pos += n;
    r[0] = n;
    return this.dosOk(cpu);
  }
}

export { ERR as DOS_ERRORS, hex4 };
