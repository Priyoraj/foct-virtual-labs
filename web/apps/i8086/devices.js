// FoCT Virtual Labs - 8086 Microprocessor Lab: the interfacing bench. The chips of an 8086 trainer kit, at I/O ports,
// and the boards that plug into its two 8255s, all running on the CPU's time (microseconds).
//
// Chips: two 8255 PPIs (connectors J1 and J2), the 8253/8254 timer (CLK 1.5 MHz; OUT0 -> 8259 IR0, OUT1 -> the
// speaker, OUT2 -> the 8251's baud clock), the 8259 interrupt controller (8086 mode), the 8279 keyboard/display
// controller (16 keys, 8 digits; its IRQ -> IR1) and the 8251 USART (a terminal at the other end; RxRDY -> IR2).
// Boards: LEDs and switches, a 4-digit multiplexed 7-segment display, a stepper motor, traffic lights, a DAC with an
// oscilloscope, an ADC 0809 with knobs, a 4x4 keypad and a 16x2 LCD. Their pins are listed in BOARDS (the lab shows
// them on each board). The chips remember what happened (logs), for the views and for "Check my work".

export const PRESETS = {
  kit: { label: "Trainer kit (even addresses FFxxH)", ppi1: [0xFFE0, 2], ppi2: [0xFFF0, 2], pit: [0xFFC0, 2], pic: [0xFFC8, 2], kdc: [0xFFD0, 2], usart: [0xFFD8, 2] },
  pc: { label: "PC add-on card (300H-311H)", ppi1: [0x300, 1], ppi2: [0x304, 1], pit: [0x308, 1], pic: [0x30C, 1], kdc: [0x30E, 1], usart: [0x310, 1] },
};
export const SEG7 = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];  // 0-F: dp g f e d c b a
const LOG_MAX = 20000;
const push = (arr, item, max = LOG_MAX) => { arr.push(item); if (arr.length > max) arr.splice(0, arr.length - max * 0.8 | 0); };

// ------------------------------------------------------------------------------------------------ 8255
export class PPI8255 {
  constructor(bench, index) { this.bench = bench; this.index = index; this.name = `8255 PPI-${index + 1} (J${index + 1})`; this.board = null; this.reset(); }
  reset() { this.mode(0x9B, 0); this.log = []; }
  mode(cw, now) {
    this.cw = cw;
    this.aIn = !!(cw & 0x10); this.cuIn = !!(cw & 0x08); this.bIn = !!(cw & 0x02); this.clIn = !!(cw & 0x01);
    this.modeA = (cw >> 5) & 3; this.modeB = (cw >> 2) & 1;
    this.a = 0; this.b = 0; this.c = 0;
    if (this.board) this.board.update(this.outputs(), now);
  }
  outputs() {
    return { a: this.aIn ? null : this.a, b: this.bIn ? null : this.b, c: (this.cuIn ? 0 : this.c & 0xF0) | (this.clIn ? 0 : this.c & 0x0F), cMask: (this.cuIn ? 0 : 0xF0) | (this.clIn ? 0 : 0x0F) };
  }
  write(reg, v, now) {
    if (reg === 3) {
      if (v & 0x80) this.mode(v, now);
      else { const bit = (v >> 1) & 7; if (v & 1) this.c |= 1 << bit; else this.c &= ~(1 << bit); }
    } else if (reg === 0) this.a = v;
    else if (reg === 1) this.b = v;
    else this.c = v;
    push(this.log, { t: now, reg, v, w: true });
    if (this.board) this.board.update(this.outputs(), now);
  }
  read(reg, now) {
    if (reg === 3) return 0xFF;
    const pins = this.board ? this.board.inputs(now, this.outputs()) : { a: 0xFF, b: 0xFF, c: 0xFF };
    let v;
    if (reg === 0) v = this.aIn ? pins.a : this.a;
    else if (reg === 1) v = this.bIn ? pins.b : this.b;
    else v = ((this.cuIn ? pins.c : this.c) & 0xF0) | ((this.clIn ? pins.c : this.c) & 0x0F);
    push(this.log, { t: now, reg, v: v & 0xFF, w: false });
    return v & 0xFF;
  }
  describe() {
    const io = (inp) => (inp ? "in" : "out");
    return `Mode ${this.modeA}/${this.modeB}: port A ${io(this.aIn)}, port B ${io(this.bIn)}, C upper ${io(this.cuIn)}, C lower ${io(this.clIn)}`;
  }
}

// ------------------------------------------------------------------------------------------------ 8253 / 8254
class Counter {
  constructor(i) { this.i = i; this.reset(); }
  reset() {
    this.mode = 0; this.rw = 3; this.bcd = false; this.count = 0; this.loaded = false; this.t0 = 0; this.half = null;
    this.latch = null; this.readHigh = false; this.writeHigh = false; this.armed = false; this.out = true; this.programmed = false; this.gateT = null;
    this.status = null;
  }
  n() { return this.count === 0 ? (this.bcd ? 10000 : 65536) : this.bcd ? bcdToBin(this.count) : this.count; }
}
const bcdToBin = (v) => ((v >> 12) & 15) * 1000 + ((v >> 8) & 15) * 100 + ((v >> 4) & 15) * 10 + (v & 15);
const binToBcd = (v) => (((v / 1000) % 10) << 12) | (((v / 100 | 0) % 10) << 8) | (((v / 10 | 0) % 10) << 4) | (v % 10);

export class PIT8253 {
  constructor(bench) { this.bench = bench; this.name = "8253/8254 timer"; this.clock = 1.5e6; this.gate = [true, true, true]; this.c = [0, 1, 2].map((i) => new Counter(i)); this.reset(); }
  reset() { for (const c of this.c) c.reset(); this.lastOut = [true, true, true]; this.log = []; this.prev = 0; }
  clocks(c, now) { return Math.floor((now - c.t0) * this.clock / 1e6); }
  /** OUT of counter i at time now (microseconds) */
  outAt(i, now) {
    const c = this.c[i];
    if (!c.programmed) return true;
    if (!c.loaded) return c.mode !== 0;
    const gate = this.gate[i];
    const n = c.n(), k = this.clocks(c, now);
    switch (c.mode) {
      case 0: return k >= n;
      case 1: case 5: {
        if (c.gateT == null) return true;
        const g = Math.floor((now - c.gateT) * this.clock / 1e6);
        return c.mode === 1 ? g >= n || g < 0 : !(g === n);
      }
      case 2: case 6: if (!gate) return true; return (k % n) !== n - 1;
      case 3: case 7: if (!gate) return true; return (k % n) < Math.ceil(n / 2);
      case 4: return k !== n;
    }
    return true;
  }
  value(i, now) {
    const c = this.c[i];
    if (!c.loaded) return c.count;
    const n = c.n(), k = this.clocks(c, now);
    let v;
    switch (c.mode) {
      case 0: case 4: v = (n - k) % 65536; if (v < 0) v += 65536; break;
      case 2: case 6: v = n - (k % n); break;
      case 3: case 7: v = (n - 2 * (k % Math.ceil(n / 2))) || n; break;
      default: v = n;
    }
    return c.bcd ? binToBcd(v % 10000) : v & 0xFFFF;
  }
  frequency(i) { const c = this.c[i]; return c.loaded && (c.mode === 2 || c.mode === 3 || c.mode === 6 || c.mode === 7) && this.gate[i] ? this.clock / c.n() : 0; }
  write(reg, v, now) {
    push(this.log, { t: now, reg, v });
    if (reg === 3) {
      const sc = v >> 6;
      if (sc === 3) {                              // 8254 read-back
        for (let i = 0; i < 3; i++) if (v & (2 << i)) {
          const c = this.c[i];
          if (!(v & 0x20)) c.latch = this.value(i, now);
          if (!(v & 0x10)) c.status = ((this.outAt(i, now) ? 0x80 : 0) | (c.loaded ? 0 : 0x40) | (c.rw << 4) | (c.mode << 1) | (c.bcd ? 1 : 0));
        }
        return;
      }
      const c = this.c[sc], rw = (v >> 4) & 3;
      if (rw === 0) { c.latch = this.value(sc, now); return; }
      c.rw = rw; c.mode = (v >> 1) & 7; c.bcd = !!(v & 1);
      c.loaded = false; c.programmed = true; c.writeHigh = false; c.readHigh = false; c.latch = null; c.gateT = null;
      return;
    }
    const c = this.c[reg];
    if (!c.programmed) return;
    if (c.rw === 1) c.count = (c.count & 0xFF00) | v;
    else if (c.rw === 2) c.count = (c.count & 0x00FF) | (v << 8);
    else if (!c.writeHigh) { c.count = (c.count & 0xFF00) | v; c.writeHigh = true; return; }
    else { c.count = (c.count & 0x00FF) | (v << 8); c.writeHigh = false; }
    if (c.rw === 1) c.count &= 0xFF;
    if (c.rw === 2) c.count &= 0xFF00;
    c.loaded = true;
    c.t0 = now + 1e6 / this.clock;
    push(this.log, { t: now, load: reg, mode: c.mode, n: c.n() });
  }
  read(reg, now) {
    if (reg === 3) return 0xFF;
    const c = this.c[reg];
    if (c.status != null) { const s = c.status; c.status = null; return s; }
    const v = c.latch != null ? c.latch : this.value(reg, now);
    let out;
    if (c.rw === 1) out = v & 0xFF;
    else if (c.rw === 2) out = v >> 8;
    else { out = c.readHigh ? v >> 8 : v & 0xFF; c.readHigh = !c.readHigh; if (!c.readHigh) c.latch = null; return out; }
    c.latch = null;
    return out;
  }
  setGate(i, on, now) {
    if (on && !this.gate[i]) { const c = this.c[i]; c.gateT = now; if (c.mode === 2 || c.mode === 3) c.t0 = now; }
    this.gate[i] = on;
  }
  tick(now) {
    for (let i = 0; i < 3; i++) {
      const o = this.outAt(i, now);
      if (o !== this.lastOut[i]) {
        // a rising edge since the last look (or several, at a high rate: the 8259 latches one)
        if (o && i === 0) this.bench.pic.edge(0, now);
        this.lastOut[i] = o;
      } else if (i === 0 && this.c[0].loaded && (this.c[0].mode === 2 || this.c[0].mode === 3) && this.prev && now - this.prev >= 1e6 / this.frequency(0)) {
        this.bench.pic.edge(0, now);                 // a whole period went by between two looks
      }
    }
    this.prev = now;
  }
}

// ------------------------------------------------------------------------------------------------ 8259
export class PIC8259 {
  constructor(bench) { this.bench = bench; this.name = "8259 interrupt controller"; this.reset(); }
  reset() {
    this.irr = 0; this.isr = 0; this.imr = 0xFF; this.base = 0x08; this.state = "idle"; this.icw4 = false; this.single = true;
    this.aeoi = false; this.level = false; this.readIsr = false; this.poll = false; this.lowest = 7; this.lines = 0; this.initialized = false;
    this.log = []; this.upm = true;
  }
  write(reg, v, now) {
    if (reg === 0) {
      if (v & 0x10) {                                // ICW1
        this.icw4 = !!(v & 1); this.single = !!(v & 2); this.level = !!(v & 8);
        this.imr = 0; this.isr = 0; this.irr = 0; this.lowest = 7; this.readIsr = false; this.state = "icw2"; this.aeoi = false;
        push(this.log, { t: now, icw: 1, v });
        return;
      }
      if (v & 0x08) {                                // OCW3
        if (v & 0x02) this.readIsr = !!(v & 1);
        this.poll = !!(v & 0x04);
        return;
      }
      const cmd = v >> 5, lvl = v & 7;               // OCW2
      const eoi = (n) => { this.isr &= ~(1 << n); push(this.log, { t: now, eoi: n }); };
      switch (cmd) {
        case 1: { const n = this.highestIsr(); if (n >= 0) eoi(n); break; }
        case 3: eoi(lvl); break;
        case 5: { const n = this.highestIsr(); if (n >= 0) { eoi(n); this.lowest = n; } break; }
        case 7: eoi(lvl); this.lowest = lvl; break;
        case 6: this.lowest = lvl; break;
        case 4: this.rotateAeoi = true; break;
        case 0: this.rotateAeoi = false; break;
      }
      return;
    }
    switch (this.state) {
      case "icw2": this.base = v & 0xF8; this.state = this.single ? (this.icw4 ? "icw4" : "ready") : "icw3"; push(this.log, { t: now, icw: 2, v }); break;
      case "icw3": this.state = this.icw4 ? "icw4" : "ready"; break;
      case "icw4": this.upm = !!(v & 1); this.aeoi = !!(v & 2); this.state = "ready"; this.initialized = true; push(this.log, { t: now, icw: 4, v }); break;
      default: this.imr = v; this.initialized = true; push(this.log, { t: now, imr: v });
    }
    if (this.state === "ready") this.initialized = true;
  }
  read(reg) {
    if (this.poll) {
      this.poll = false;
      const n = this.best();
      if (n < 0) return 0;
      this.irr &= ~(1 << n); this.isr |= 1 << n;
      return 0x80 | n;
    }
    if (reg === 1) return this.imr;
    return this.readIsr ? this.isr : this.irr;
  }
  prio(n) { return (n - this.lowest - 1 + 8) % 8; }
  highestIsr() { let best = -1; for (let n = 0; n < 8; n++) if (this.isr & (1 << n) && (best < 0 || this.prio(n) < this.prio(best))) best = n; return best; }
  best() {
    let n = -1;
    for (let k = 0; k < 8; k++) if ((this.irr & ~this.imr) & (1 << k) && (n < 0 || this.prio(k) < this.prio(n))) n = k;
    if (n < 0) return -1;
    const s = this.highestIsr();
    if (s >= 0 && this.prio(s) <= this.prio(n)) return -1;
    return n;
  }
  /** an IR line went high (edge) */
  edge(n, now) {
    if (this.state !== "ready" && !this.initialized) return;
    this.irr |= 1 << n;
    push(this.log, { t: now, ir: n });
  }
  setLine(n, high, now) {
    const was = !!(this.lines & (1 << n));
    if (high) this.lines |= 1 << n; else this.lines &= ~(1 << n);
    if (high && (!was || this.level)) this.edge(n, now);
    if (!high && this.level) this.irr &= ~(1 << n);
  }
  /** INTA: the vector of the request it hands to the CPU, or -1 */
  acknowledge(now) {
    if (!this.initialized) return -1;
    const n = this.best();
    if (n < 0) return -1;
    this.irr &= ~(1 << n);
    if (!this.aeoi) this.isr |= 1 << n;
    else if (this.rotateAeoi) this.lowest = n;
    push(this.log, { t: now, ack: n, vector: this.base | n });
    return this.base | n;
  }
}

// ------------------------------------------------------------------------------------------------ 8279
export class KDC8279 {
  constructor(bench) { this.bench = bench; this.name = "8279 keyboard/display"; this.reset(); }
  reset() {
    this.ram = new Uint8Array(16); this.fifo = []; this.addr = 0; this.auto = false; this.readMode = "fifo"; this.wAddr = 0; this.wAuto = false;
    this.display = 0; this.keyMode = 0; this.overrun = false; this.underrun = false; this.blankA = false; this.blankB = false; this.log = []; this.rightCount = 0;
  }
  write(reg, v, now) {
    if (reg === 0) {
      if (this.display & 2) { this.ram.copyWithin(0, 1); this.ram[15] = v; }     // right entry
      else { this.ram[this.wAddr & 15] = v; if (this.wAuto) this.wAddr = (this.wAddr + 1) & 15; }
      push(this.log, { t: now, digit: this.wAddr, v });
      return;
    }
    const cmd = v >> 5;
    switch (cmd) {
      case 0: this.display = (v >> 3) & 3; this.keyMode = v & 7; break;
      case 1: break;
      case 2: this.readMode = "fifo"; this.auto = !!(v & 0x10); break;
      case 3: this.readMode = "ram"; this.addr = v & 15; this.auto = !!(v & 0x10); break;
      case 4: this.wAddr = v & 15; this.wAuto = !!(v & 0x10); break;
      case 5: this.blankA = !!(v & 1); this.blankB = !!(v & 2); break;
      case 6: {
        const cd = (v >> 2) & 3, fill = cd === 2 ? 0x20 : cd === 3 ? 0xFF : 0;
        if (v & 0x10 || v & 1) this.ram.fill(fill);
        if (v & 2 || v & 1) { this.fifo = []; this.overrun = false; this.underrun = false; }
        break;
      }
      case 7: break;
    }
  }
  read(reg) {
    if (reg === 1) return (this.fifo.length & 7) | (this.fifo.length >= 8 ? 8 : 0) | (this.underrun ? 0x10 : 0) | (this.overrun ? 0x20 : 0);
    if (this.readMode === "ram") { const v = this.ram[this.addr & 15]; if (this.auto) this.addr = (this.addr + 1) & 15; return v; }
    if (!this.fifo.length) { this.underrun = true; return 0; }
    const v = this.fifo.shift();
    if (!this.fifo.length) this.bench.pic.setLine(1, false, 0);
    return v;
  }
  press(code, now) {
    if (this.fifo.length >= 8) { this.overrun = true; return; }
    this.fifo.push(code & 0xFF);
    this.bench.pic.setLine(1, true, now);
  }
}

// ------------------------------------------------------------------------------------------------ 8251
export class USART8251 {
  constructor(bench) { this.bench = bench; this.name = "8251 USART"; this.reset(); }
  reset() {
    this.expectMode = true; this.modeWord = 0; this.cmd = 0; this.tx = null; this.shift = null; this.shiftEnd = 0; this.rx = null; this.rxq = [];
    this.overrun = false; this.received = ""; this.sent = []; this.waves = []; this.rxNext = 0; this.lastRx = null;
  }
  bitTime() {
    const factor = [1, 1, 16, 64][this.modeWord & 3];
    const f2 = this.bench.pit.frequency(2);
    const clk = f2 > 0 ? f2 : 153600;
    return 1e6 * factor / clk;
  }
  frameBits() { const len = 5 + ((this.modeWord >> 2) & 3), par = this.modeWord & 0x10 ? 1 : 0, stop = [1, 1, 1.5, 2][(this.modeWord >> 6) & 3]; return { len, par, stop, total: 1 + len + par + stop }; }
  write(reg, v, now) {
    if (reg === 1) {
      if (this.expectMode) { this.modeWord = v; this.expectMode = false; return; }
      this.cmd = v;
      if (v & 0x40) { this.expectMode = true; this.cmd = 0; }
      if (v & 0x10) this.overrun = false;
      return;
    }
    this.tick(now);
    if (this.tx != null) this.overrunTx = true;
    this.tx = v;
    this.tick(now);
  }
  read(reg, now) {
    this.tick(now);
    if (reg === 1) {
      const txRdy = this.tx == null, txEmpty = this.tx == null && this.shift == null;
      return (txRdy ? 1 : 0) | (this.rx != null ? 2 : 0) | (txEmpty ? 4 : 0) | (this.overrun ? 0x10 : 0) | 0x80;
    }
    const v = this.rx ?? 0;
    this.rx = null;
    this.bench.pic.setLine(2, false, now);
    return v;
  }
  tick(now) {
    if (this.shift != null && now >= this.shiftEnd) {
      const f = this.frameBits();
      const ch = this.shift & ((1 << f.len) - 1);
      this.received += String.fromCharCode(ch);
      if (this.received.length > 20000) this.received = this.received.slice(-15000);
      push(this.sent, { t: this.shiftEnd, ch });
      this.shift = null;
    }
    if (this.shift == null && this.tx != null && (this.cmd & 1)) {
      const f = this.frameBits(), bt = this.bitTime();
      this.shift = this.tx; this.tx = null;
      this.shiftStart = now; this.shiftEnd = now + f.total * bt;
      this.wave = { t: now, ch: this.shift, bits: f, bt };
      push(this.waves, this.wave, 64);
    }
    if (this.rxq.length && (this.cmd & 4) && now >= this.rxNext) {
      if (this.rx != null) this.overrun = true;
      this.rx = this.rxq.shift();
      this.lastRx = { t: now, ch: this.rx };
      this.rxNext = now + this.frameBits().total * this.bitTime();
      this.bench.pic.setLine(2, true, now);
    }
  }
  /** the terminal sends a character to the 8086 */
  send(ch) { if (this.rxq.length < 256) this.rxq.push(ch & 0xFF); }
}

// ------------------------------------------------------------------------------------------------ the boards
class Board {
  constructor(kind) { this.kind = kind; this.out = { a: null, b: null, c: 0, cMask: 0 }; this.log = []; this.t = 0; }
  reset() { this.out = { a: null, b: null, c: 0, cMask: 0 }; this.log = []; }
  update(out, now) { this.out = out; this.t = now; }
  inputs() { return { a: 0xFF, b: 0xFF, c: 0xFF }; }
  tick() {}
}

export class LedBoard extends Board {
  constructor() { super("leds"); this.switches = 0; }
  update(out, now) {
    const before = this.leds();
    super.update(out, now);
    const after = this.leds();
    if (after !== before) push(this.log, { t: now, leds: after });
  }
  leds() { return this.out.a == null ? null : this.out.a; }
  inputs() { return { a: 0xFF, b: this.switches & 0xFF, c: 0xFF }; }
}

export class SevenSegBoard extends Board {
  constructor() { super("seg7"); this.reset(); }
  reset() { super.reset(); this.on = [0, 0, 0, 0].map(() => new Float64Array(8)); this.since = 0; this.seen = []; }
  // which digits (PC0-PC3, 1 = on) show which segments (PA, 1 = on), and for how long
  state() { const a = this.out.a ?? 0, d = this.out.c & 0x0F & this.out.cMask; return { a, d }; }
  update(out, now) {
    this.account(now);
    super.update(out, now);
    const { a, d } = this.state();
    if (d && a) push(this.seen, { t: now, d, a });
  }
  account(now) {
    const dt = now - this.since;
    if (dt > 0) {
      const { a, d } = this.state();
      for (let k = 0; k < 4; k++) if (d & (1 << k)) for (let s = 0; s < 8; s++) if (a & (1 << s)) this.on[k][s] += dt;
    }
    this.since = now;
  }
  /** brightness 0..1 of each segment of each digit over the last `window` microseconds, ending now */
  glow(now) {
    this.account(now);
    const out = this.on.map((segs) => Array.from(segs));
    const w = Math.max(1, now - (this.windowStart ?? 0));
    this.on.forEach((segs) => segs.fill(0));
    this.windowStart = now;
    return out.map((segs) => segs.map((v) => Math.min(1, (v / w) * 3.2)));
  }
}

export class StepperBoard extends Board {
  constructor() { super("stepper"); this.reset(); }
  reset() { super.reset(); this.pos = 0; this.phase = null; this.steps = 0; this.missed = 0; this.lastStep = 0; this.rate = 0; this.dir = 0; }
  static phaseOf(p) {                              // coils A B C D (bits 0-3) -> electrical position in half steps
    return { 1: 0, 3: 1, 2: 2, 6: 3, 4: 4, 12: 5, 8: 6, 9: 7 }[p & 15] ?? null;
  }
  update(out, now) {
    super.update(out, now);
    const coils = (out.a ?? 0) & 15, ph = StepperBoard.phaseOf(coils);
    if (ph == null) { this.coils = coils; return; }
    if (this.phase != null && ph !== this.phase) {
      let d = (ph - this.phase + 8) % 8;
      if (d > 4) d -= 8;
      const dt = now - this.lastStep;
      if (Math.abs(d) === 4) { this.missed++; push(this.log, { t: now, miss: true, why: "opposite coils" }); }
      else if (dt < 900 && this.lastStep) {                  // faster than about 1100 steps a second: the rotor cannot follow
        this.missed++;
        push(this.log, { t: now, miss: true, why: "too fast" });
      } else {
        this.pos += d; this.steps += Math.abs(d) >= 2 ? 1 : 0.5; this.dir = Math.sign(d);
        if (this.lastStep) this.rate = 1e6 / Math.max(1, dt);
        this.lastStep = now;
        push(this.log, { t: now, d, pos: this.pos });
      }
    }
    this.phase = ph; this.coils = coils;
  }
  angle() { return (this.pos * 0.9) % 360; }
}

export class TrafficBoard extends Board {
  constructor() { super("traffic"); }
  lights() {
    const a = this.out.a ?? 0, b = this.out.b ?? 0;
    const head = (r, y, g) => ({ r: !!r, y: !!y, g: !!g });
    return {
      N: head(a & 1, a & 2, a & 4), E: head(a & 8, a & 16, a & 32), S: head(a & 64, a & 128, b & 1), W: head(b & 2, b & 4, b & 8),
      walk: { N: !!(b & 16), E: !!(b & 32), S: !!(b & 64), W: !!(b & 128) },
    };
  }
  update(out, now) {
    const before = JSON.stringify(this.lights());
    super.update(out, now);
    const l = this.lights(), after = JSON.stringify(l);
    if (after !== before) push(this.log, { t: now, l });
  }
  conflict() { const l = this.lights(); return (l.N.g || l.S.g) && (l.E.g || l.W.g); }
}

export class DacBoard extends Board {
  constructor() { super("dac"); this.reset(); }
  reset() { super.reset(); this.samples = [[], []]; this.v = [0, 0]; }
  update(out, now) {
    super.update(out, now);
    const v = [out.a ?? 0, out.b ?? 0];
    for (let k = 0; k < 2; k++) if (v[k] !== this.v[k]) { push(this.samples[k], { t: now, v: v[k] }, 60000); this.v[k] = v[k]; }
  }
  volts(k) { return (this.v[k] / 255) * 5; }
}

export class AdcBoard extends Board {
  constructor() { super("adc"); this.knobs = [2.5, 1.2, 3.8, 5, 0, 4.1, 0.7, 3.3]; this.reset(); }
  reset() { super.reset(); this.convEnd = 0; this.data = 0; this.start = false; this.channel = 0; this.ale = false; this.conversions = []; }
  update(out, now) {
    const c = out.c, was = this.start;
    this.start = !!(c & 0x08);                                  // PC3: ALE and START together
    if (!was && this.start) this.channel = c & 7;               // rising edge: the address is latched
    if (was && !this.start) {                                   // falling edge: the conversion begins
      this.convEnd = now + 100;
      const v = Math.round((this.knobs[this.channel] / 5) * 255);
      this.pending = Math.max(0, Math.min(255, v));
      push(this.conversions, { t: now, ch: this.channel, v: this.pending });
    }
    super.update(out, now);
  }
  inputs(now) {
    const eoc = now >= this.convEnd;
    if (eoc && this.pending != null) { this.data = this.pending; this.pending = null; }
    return { a: this.data, b: 0xFF, c: eoc ? 0x80 : 0x00 };
  }
}

export class KeypadBoard extends Board {
  constructor() { super("keypad"); this.down = new Set(); this.presses = []; }
  press(k, on, now) { if (on) { this.down.add(k); push(this.presses, { t: now, k }); } else this.down.delete(k); }
  inputs() {
    const rows = (this.out.c >> 4) & 15;                         // PC4-PC7: rows, 0 = selected
    let cols = 0x0F;
    for (const k of this.down) { const r = k >> 2, c = k & 3; if (!(rows & (1 << r)) && (this.out.cMask & (0x10 << r))) cols &= ~(1 << c); }
    return { a: 0xFF, b: 0xFF, c: 0xF0 | cols };
  }
  leds() { return this.out.a; }
}

export class LcdBoard extends Board {
  constructor() { super("lcd"); this.reset(); }
  reset() {
    super.reset();
    this.ddram = new Uint8Array(128).fill(0x20); this.cgram = new Uint8Array(64); this.ac = 0; this.cg = false; this.inc = true; this.shiftOn = false;
    this.displayOn = false; this.cursor = false; this.blink = false; this.lines2 = true; this.eightBit = true; this.shift = 0; this.busyUntil = 0; this.e = false; this.nibble = null;
    this.writes = [];
  }
  update(out, now) {
    const b = out.b ?? 0, e = !!(b & 4), rs = !!(b & 1), rw = !!(b & 2);
    if (this.e && !e && !rw) this.exec(rs, out.a ?? 0, now);
    this.e = e;
    super.update(out, now);
  }
  exec(rs, v, now) {
    if (!this.eightBit) {                                       // 4-bit mode: two halves on D7-D4
      if (this.nibble == null) { this.nibble = v & 0xF0; return; }
      v = this.nibble | ((v >> 4) & 15); this.nibble = null;
    }
    push(this.writes, { t: now, rs, v });
    if (rs) {
      if (this.cg) { this.cgram[this.ac & 63] = v & 31; this.ac = (this.ac + (this.inc ? 1 : -1)) & 63; }
      else { this.ddram[this.ac & 127] = v; this.ac = (this.ac + (this.inc ? 1 : -1)) & 127; if (this.shiftOn) this.shift += this.inc ? 1 : -1; }
      this.busyUntil = now + 43;
      return;
    }
    if (v & 0x80) { this.cg = false; this.ac = v & 0x7F; }
    else if (v & 0x40) { this.cg = true; this.ac = v & 0x3F; }
    else if (v & 0x20) { this.eightBit = !!(v & 0x10); this.lines2 = !!(v & 0x08); }
    else if (v & 0x10) { if (v & 0x08) this.shift += v & 4 ? -1 : 1; else this.ac = (this.ac + (v & 4 ? 1 : -1)) & 127; }
    else if (v & 0x08) { this.displayOn = !!(v & 4); this.cursor = !!(v & 2); this.blink = !!(v & 1); }
    else if (v & 0x04) { this.inc = !!(v & 2); this.shiftOn = !!(v & 1); }
    else if (v & 0x02) { this.ac = 0; this.shift = 0; this.cg = false; this.busyUntil = now + 1520; return; }
    else if (v & 0x01) { this.ddram.fill(0x20); this.ac = 0; this.shift = 0; this.inc = true; this.cg = false; this.busyUntil = now + 1520; return; }
    this.busyUntil = now + 37;
  }
  inputs(now) {
    const b = this.out.b ?? 0;
    if (b & 2) return { a: (now < this.busyUntil ? 0x80 : 0) | (this.ac & 0x7F), b: 0xFF, c: 0xFF };
    return { a: 0xFF, b: 0xFF, c: 0xFF };
  }
  /** the two lines as shown (16 characters each) */
  text() {
    const line = (base) => { let s = ""; for (let k = 0; k < 16; k++) s += String.fromCharCode(this.ddram[(base + ((k + this.shift) % 40 + 40) % 40) & 127]); return s; };
    return [line(0), this.lines2 ? line(0x40) : ""];
  }
}

export const BOARDS = {
  leds: { make: () => new LedBoard(), name: "LEDs and switches", cw: "82H", pins: ["PA0-PA7: 8 LEDs (1 = on)", "PB0-PB7: 8 switches (up = 1)"] },
  seg7: { make: () => new SevenSegBoard(), name: "7-segment display (4 digits)", cw: "80H", pins: ["PA0-PA7: segments a b c d e f g dp (1 = on)", "PC0-PC3: digit 1-4 on (1 = on), one at a time"] },
  stepper: { make: () => new StepperBoard(), name: "Stepper motor", cw: "80H", pins: ["PA0-PA3: coils A B C D (1 = on)", "Full step: 1 2 4 8 (or 3 6 C 9); half step: 1 3 2 6 4 C 8 9", "200 steps a turn, at most about 1000 steps a second"] },
  traffic: { make: () => new TrafficBoard(), name: "Traffic lights", cw: "80H", pins: ["PA0-2 North R Y G, PA3-5 East R Y G, PA6-7 South R Y", "PB0 South G, PB1-3 West R Y G, PB4-7 walk N E S W (1 = on)"] },
  dac: { make: () => new DacBoard(), name: "DAC and oscilloscope", cw: "80H", pins: ["PA0-PA7: DAC 1 (0-255 = 0-5 V), channel 1 of the oscilloscope", "PB0-PB7: DAC 2, channel 2"] },
  adc: { make: () => new AdcBoard(), name: "ADC 0809 (8 inputs)", cw: "98H", pins: ["PA0-PA7: data (input)", "PC0-PC2: channel, PC3: ALE and START (outputs): 1 latches the channel, 0 starts the conversion", "PC7: EOC (input): 1 = done, about 100 microseconds later"] },
  keypad: { make: () => new KeypadBoard(), name: "4x4 keypad and 8 LEDs", cw: "81H", pins: ["PC4-PC7: rows 0-3 (outputs; 0 selects the row)", "PC0-PC3: columns 0-3 (inputs; 0 = a key of the selected row is down)", "PA0-PA7: 8 LEDs (1 = on)", "Key = 4 x row + column: 0 1 2 3 / 4 5 6 7 / 8 9 A B / C D E F"] },
  lcd: { make: () => new LcdBoard(), name: "16x2 LCD", cw: "80H", pins: ["PA0-PA7: D0-D7", "PB0: RS (0 command, 1 data), PB1: R/W (0 write), PB2: E (the LCD takes the byte when E falls)"] },
};

// ------------------------------------------------------------------------------------------------ the bench
export class Bench {
  constructor() {
    this.ppi = [new PPI8255(this, 0), new PPI8255(this, 1)];
    this.pit = new PIT8253(this);
    this.pic = new PIC8259(this);
    this.kdc = new KDC8279(this);
    this.usart = new USART8251(this);
    this.boards = [null, null];
    this.io = [];
    this.setPreset("kit");
    this.plug(0, "leds");
    this.plug(1, "seg7");
  }
  setPreset(name) {
    const p = PRESETS[name] || PRESETS.kit;
    this.preset = PRESETS[name] ? name : "kit";
    this.ports = new Map();
    const add = (dev, [base, stride], n) => { for (let r = 0; r < n; r++) this.ports.set((base + r * stride) & 0xFFFF, { dev, reg: r }); };
    add(this.ppi[0], p.ppi1, 4); add(this.ppi[1], p.ppi2, 4); add(this.pit, p.pit, 4); add(this.pic, p.pic, 2); add(this.kdc, p.kdc, 2); add(this.usart, p.usart, 2);
  }
  /** the port of a register: ("ppi1", 3) -> FFE6H */
  port(chip, reg) { const [base, stride] = PRESETS[this.preset][chip]; return (base + reg * stride) & 0xFFFF; }
  plug(j, kind) {
    const old = this.boards[j];
    const b = kind ? BOARDS[kind].make() : null;
    if (b && old && old.kind === kind) return old;
    if (b && b.kind === "leds" && old && old.kind === "leds") b.switches = old.switches;
    this.boards[j] = b;
    this.ppi[j].board = b;
    if (b) b.update(this.ppi[j].outputs(), 0);
    return b;
  }
  reset() {
    for (const p of this.ppi) p.reset();
    this.pit.reset(); this.pic.reset(); this.kdc.reset(); this.usart.reset();
    for (const b of this.boards) if (b) { b.reset(); }
    this.ppi.forEach((p, j) => { if (this.boards[j]) this.boards[j].update(p.outputs(), 0); });
    this.io = [];
  }
  read(port, now) {
    const m = this.ports.get(port);
    if (!m) return undefined;
    const v = m.dev.read(m.reg, now);
    push(this.io, { t: now, port, v, out: false }, 4000);
    return v;
  }
  write(port, v, now) {
    const m = this.ports.get(port);
    push(this.io, { t: now, port, v, out: true, known: !!m }, 4000);
    if (m) m.dev.write(m.reg, v, now);
  }
  has(port) { return this.ports.has(port); }
  tick(now) { this.pit.tick(now); this.usart.tick(now); }
  intr(now) { return this.pic.acknowledge(now); }
}
