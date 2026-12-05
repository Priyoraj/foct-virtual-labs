// FoCT Virtual Labs - IoT Lab: what every board has in common, as the parts see it. Each pin has a mode (what the
// program set with pinMode), the level the board drives on an output, what a part drives on it (or nothing), an analog
// voltage, and the time it spent HIGH in the current frame (PWM brightness). Time is counted in "cycles" of 16 per
// microsecond on every board, so a part's timing works the same on the Uno, the ESP32, the Pico or the Raspberry Pi.
export const FREQ = 16e6;            // cycles per second of the parts' clock
export const US = FREQ / 1e6;        // cycles per microsecond
export const INPUT = 0, PULLUP = 1, OUTPUT = 2, PULLDOWN = 3;

export class Pin {
  constructor(index, name) {
    this.index = index;
    this.name = name;
    this.watchers = [];     // told of each change of level
    this.anyWatchers = [];  // told of each change of level or of mode (pinMode)
    this.drive = null;      // what a part drives the pin to: 0, 1, or null (nothing)
    this.voltage = null;    // an analog voltage from a part
    this.clear();
  }
  clear() {
    this.mode = INPUT; this.out = 0; this.level = this.drive ?? 0;
    this.high = 0; this.since = 0; this.edges = 0;
  }
}

export class BaseBoard {
  /** def: the board's description in boards.js (its pins, supply voltage ...) */
  constructor(def) {
    this.def = def;
    this.vcc = def.vcc;
    this.pins = def.pins.map((name, i) => new Pin(i, name));
    this.byName = new Map();
    for (const p of this.pins) this.byName.set(p.name.toUpperCase(), p);
    for (const [alias, name] of Object.entries(def.aliases || {})) this.byName.set(alias.toUpperCase(), this.byName.get(name.toUpperCase()));
    this.devices = new Map();      // I2C address -> device
    this.spiDevices = [];          // SPI chips, each on its own select pin
    this.handlers = {};
    this.i2cLog = [];
    this.frameStart = 0;
    this.txAt = this.rxAt = -1e12;
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  off(name, fn) { const h = this.handlers[name]; if (h) { const i = h.indexOf(fn); if (i >= 0) h.splice(i, 1); } }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  // the clock: each kind of board has its own
  get cycles() { return 0; }
  get seconds() { return this.cycles / FREQ; }
  at() { return null; }
  cancel() {}
  /** Does the program run (or has it run) on this board? Parts may act on pins only then. */
  get live() { return false; }

  // ------------------------------------------------------------------------------------------ pins
  /** A pin by its name ("D13", "GPIO2", "GP25"), another name of it, or the number a program uses for it. */
  pin(p) {
    if (p == null || p === "") return null;
    if (typeof p === "number") return this.def.byNumber ? this.byName.get(String(this.def.byNumber(p)).toUpperCase()) || null : this.pins[p] || null;
    if (typeof p === "object") return p;
    return this.byName.get(String(p).trim().toUpperCase()) || null;
  }
  /** The number a program uses for a pin (13 for D13, 2 for GPIO2), or -1. */
  number(p) { const q = this.pin(p); return q && this.def.numberOf ? this.def.numberOf(q.name) : q ? q.index : -1; }
  watch(pin, fn) { const p = this.pin(pin); if (p) p.watchers.push(fn); }
  watchAny(pin, fn) { const p = this.pin(pin); if (p) p.anyWatchers.push(fn); }
  unwatchAll() { for (const p of this.pins) { p.watchers.length = 0; p.anyWatchers.length = 0; } }

  /** Hand the level on an input pin to the chip (the engine's own job). */
  applyInput() {}
  /** Hand an analog voltage to the chip's ADC. */
  applyVoltage() {}

  /** The level on a pin: the board's output, else what a part drives, else its pull-up. */
  levelOf(p) { return p.mode === OUTPUT ? p.out : p.drive != null ? p.drive : p.mode === PULLUP ? 1 : 0; }
  /** Work out the level on a pin from what drives it, and tell the parts watching it. */
  settle(p) {
    const level = this.levelOf(p);
    if (p.mode !== OUTPUT && this.live) this.applyInput(p, level);
    if (level !== p.level) {
      const c = this.cycles;
      if (p.level) p.high += c - Math.max(p.since, this.frameStart);
      p.since = c; p.level = level; p.edges++;
      for (const fn of p.watchers) fn(level, c, p);
    }
    for (const fn of p.anyWatchers) fn(p.level, this.cycles, p);
  }
  /** The program set a pin's mode or output level. */
  setPin(p, mode, out) {
    if (mode !== p.mode || out !== p.out) { p.mode = mode; p.out = out ? 1 : 0; this.settle(p); }
  }
  /** A part drives a pin to 0 or 1, or lets it go (null). */
  drive(pin, value) {
    const p = this.pin(pin);
    if (!p) return;
    p.drive = value == null ? null : value ? 1 : 0;
    if (this.live) this.settle(p); else p.level = p.mode === OUTPUT ? p.out : p.drive ?? 0;
  }
  /** A part puts a voltage on a pin (an analog input reads it; it also reads as a digital level). */
  voltage(pin, volts) {
    const p = this.pin(pin);
    if (!p) return;
    p.voltage = Math.max(0, Math.min(this.vcc, volts));
    this.applyVoltage(p, p.voltage);
    this.drive(p, p.voltage >= this.vcc / 2 ? 1 : 0);
  }
  /** Is a pin an input that nothing drives (it reads at random on a real board)? */
  floating(pin) { const p = this.pin(pin); return !!p && this.live && p.mode === INPUT && p.drive == null; }
  /** The fraction of the frame so far that a pin was HIGH (PWM brightness). */
  duty(p, now) {
    const span = now - this.frameStart;
    if (span <= 0) return p.level;
    const high = p.high + (p.level ? now - Math.max(p.since, this.frameStart) : 0);
    return Math.max(0, Math.min(1, high / span));
  }
  /** The animation frame ends: the parts have read their duties. */
  endFrame() {
    const now = this.cycles;
    for (const p of this.pins) { p.high = 0; p.edges = 0; }
    this.frameStart = now;
  }
  /** Back to power-on: every pin an input, the parts' drives kept. */
  clearPins() {
    for (const p of this.pins) {
      p.clear();
      if (p.voltage != null) this.applyVoltage(p, p.voltage);
      if (p.drive != null) this.applyInput(p, p.drive);
    }
    this.frameStart = 0;
  }

  // ------------------------------------------------------------------------------------------ I2C devices and their log
  i2c(address, device) { this.devices.set(address, device); }
  /** An SPI chip: { ss (its select pin), selected(), transfer(byte), end() }. A byte on the bus goes to the chip whose
   *  select is LOW; with none, MISO floats HIGH (0xFF). */
  spiAttach(dev) { this.spiDevices.push(dev); }
  spiTransfer(v) {
    for (const d of this.spiDevices) if (d.selected()) return d.transfer(v & 255) & 255;
    return 0xff;
  }
  logI2c(text) { this.i2cLog.push({ t: this.cycles, text }); if (this.i2cLog.length > 400) this.i2cLog.splice(0, 100); }
  get baud() { return 0; }
  send() {}
}
