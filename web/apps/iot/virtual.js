// FoCT Virtual Labs - IoT Lab: a board whose program is not emulated instruction by instruction (the ESP32's sketches
// compiled to WebAssembly, the Raspberry Pi's Python). The program calls the board for each pin operation, and the
// board keeps a clock of its own in microseconds that follows real time, but jumps exactly where the program waits a
// known time (delayMicroseconds) or measures one (pulseIn): so a DHT11's 27 or 70 µs bits and an echo's width come
// out right even though the browser's own clock is far coarser. The parts schedule their events on this clock.
import { BaseBoard, FREQ, US, INPUT, PULLUP, OUTPUT, PULLDOWN } from "./board.js";

export class VirtualBoard extends BaseBoard {
  constructor(def) {
    super(def);
    this.t = 0;                 // the board's time, µs
    this.events = [];           // [{ at (µs), fn }] in time order
    this.running = false;
    this.fast = false;          // in a check: waits take no real time
    this.rx = [];
    this.pwms = new Map();      // pin -> its PWM / tone timer
    this.isrs = new Map();      // pin -> { mode, fn } of attachInterrupt
  }
  get live() { return this.running; }
  get cycles() { return this.t * US; }

  /** A new run: time 0, every pin an input, nothing scheduled. */
  powerOn() {
    this.t = 0;
    this.events = [];
    this.pwms.clear();
    this.isrs.clear();
    this.rx.length = 0;
    this.base = performance.now();
    this.epoch = (this.epoch || 0) + 1;
    this.running = true;
    this.clearPins();
    this.emit("reset");
  }
  halt() {
    this.running = false; this.epoch = (this.epoch || 0) + 1; this.events = []; this.pwms.clear();
    for (const w of this.parked || []) w.reject(new Error("stopped"));
    this.parked = [];
  }

  // ------------------------------------------------------------------------------------------ in a check
  /** A check drives the clock itself (fast): the program's waits park until the check's clock reaches them. */
  setFast(on) { this.fast = !!on; this.parked = []; }
  /** The time the earliest parked wait ends (µs), or Infinity. */
  nextWake() { let t = Infinity; for (const w of this.parked || []) if (w.until < t) t = w.until; return t; }
  /** The check's clock moves on to t (µs): the parts' events on the way, and the earliest wait that ends by then wakes
   *  (one at a time: the program runs on before the clock moves further). True if a wait woke. */
  step(t) {
    const w = (this.parked || []).reduce((a, x) => (!a || x.until < a.until ? x : a), null);
    if (w && w.until <= t) {
      this.parked.splice(this.parked.indexOf(w), 1);
      this.advanceTo(w.until);
      w.resolve();
      return true;
    }
    this.advanceTo(t);
    return false;
  }

  /** fn after so many of the parts' cycles (16 per µs). */
  at(cycles, fn) {
    const e = { at: this.t + Math.max(cycles, 1) / US, fn };
    let i = this.events.length;
    while (i > 0 && this.events[i - 1].at > e.at) i--;
    this.events.splice(i, 0, e);
    return e;
  }
  cancel(e) { const i = this.events.indexOf(e); if (i >= 0) this.events.splice(i, 1); }

  /** Move the clock to t (µs), running what is due on the way. */
  advanceTo(t) {
    const outer = !this.stepping;
    this.stepping = true;            // (an event's handler, an interrupt's function, sees the event's own time)
    try {
      while (this.events.length && this.events[0].at <= t) {
        const e = this.events.shift();
        this.t = Math.max(this.t, e.at);
        try { e.fn(); } catch (err) { console.error(err); }
      }
      if (t > this.t) this.t = t;
    } finally { if (outer) this.stepping = false; }
  }
  /** Real time since the start, µs. */
  wall() { return (performance.now() - this.base) * 1000; }
  /** Catch up with real time (called often: the lab's animation loop, and the program's calls). */
  sync() { if (this.running && !this.fast && !this.stepping) this.advanceTo(Math.max(this.t, this.wall())); }

  /** Wait ms milliseconds of the board's time (a promise: the program's thread is suspended meanwhile). */
  sleep(ms) {
    const until = this.t + ms * 1000, epoch = this.epoch;
    if (this.fast) {                       // a check's clock: the wait ends when the check moves the clock past it
      if (ms <= 0) return new Promise((r) => setTimeout(r, 0));
      return new Promise((resolve, reject) => { (this.parked ||= []).push({ until, resolve, reject, epoch }); });
    }
    if (ms <= 0) {
      this.advanceTo(until);
      return new Promise((r) => setTimeout(r, 0));
    }
    if (this.t > this.wall() + 2000) this.base -= (this.t - this.wall()) / 1000;   // ahead after short waits: real time catches up
    return new Promise((resolve, reject) => {
      const check = () => {
        if (!this.running || this.epoch !== epoch) return reject(new Error("stopped"));   // (a wait of the run before)
        this.sync();
        if (this.t >= until) { this.advanceTo(until); resolve(); } else setTimeout(check, Math.min(16, Math.max(1, (until - this.t) / 1000)));
      };
      check();
    });
  }
  /** A short wait the program measures exactly (no real time passes). */
  delayUs(us) { this.sync(); this.advanceTo(this.t + us); }
  micros() { this.sync(); return this.t; }
  millis() { return this.micros() / 1000; }

  // ------------------------------------------------------------------------------------------ the program's pin calls
  pinMode(pin, mode) {
    const p = this.pin(pin);
    if (!p) return false;
    this.sync();
    this.stopPwm(p);
    this.setPin(p, mode, mode === OUTPUT ? p.out : mode === PULLUP ? 1 : 0);
    return true;
  }
  write(pin, v) {
    const p = this.pin(pin);
    if (!p) return;
    this.sync();
    this.stopPwm(p);
    if (p.mode !== OUTPUT) { this.setPin(p, v ? PULLUP : INPUT, v ? 1 : 0); return; }   // (as on an AVR: a pull-up)
    this.setPin(p, OUTPUT, v ? 1 : 0);
  }
  read(pin) {
    const p = this.pin(pin);
    if (!p) return 0;
    this.sync();
    if (p.mode === PULLDOWN && p.drive == null) return 0;
    return p.level;
  }
  /** The voltage on a pin as a fraction of the supply (an ADC's reading before scaling). */
  analog(pin) {
    const p = this.pin(pin);
    if (!p) return 0;
    this.sync();
    const v = p.voltage != null ? p.voltage : p.level ? this.vcc : 0;
    return Math.max(0, Math.min(1, v / this.vcc));
  }
  /** A square wave on a pin: PWM (freq Hz, duty 0..1) or a tone (duty 0.5). */
  pwm(pin, freq, duty) {
    const p = this.pin(pin);
    if (!p) return;
    this.sync();
    this.stopPwm(p);
    if (p.mode !== OUTPUT) p.mode = OUTPUT;
    if (duty <= 0 || freq <= 0) { this.setPin(p, OUTPUT, 0); return; }
    if (duty >= 1) { this.setPin(p, OUTPUT, 1); return; }
    const period = 1e6 / freq, timer = { on: true };
    const rise = () => {
      if (!timer.on) return;
      this.setPin(p, OUTPUT, 1);
      timer.fall = this.at(period * duty * US, () => { if (timer.on) this.setPin(p, OUTPUT, 0); });
      timer.next = this.at(period * US, rise);
    };
    this.pwms.set(p, timer);
    rise();
  }
  stopPwm(p) {
    const t = this.pwms.get(p);
    if (!t) return;
    t.on = false;
    this.cancel(t.fall); this.cancel(t.next);
    this.pwms.delete(p);
  }
  /** How long the pin stays at level, from when it next gets there (µs), or 0 after timeout µs: as pulseIn(). */
  pulseIn(pin, level, timeout = 1e6) {
    const p = this.pin(pin);
    if (!p) return 0;
    this.sync();
    const end = this.t + timeout;
    const waitFor = (want) => {             // run the clock event by event until the pin is at want
      while (p.level !== want) {
        const next = this.events.length ? this.events[0].at : Infinity;
        if (next > end) { this.advanceTo(end); return false; }
        this.advanceTo(next);
      }
      return true;
    };
    if (!waitFor(level ? 0 : 1)) return 0;   // wait for the previous pulse to end
    if (!waitFor(level ? 1 : 0)) return 0;   // the pulse starts
    const start = this.t;
    if (!waitFor(level ? 0 : 1)) return 0;   // and ends
    return this.t - start;
  }
  /** Interrupts: fn() at each edge of the pin (mode RISING 3, FALLING 2, CHANGE 1, as Arduino numbers them). */
  attachInterrupt(pin, mode, fn) {
    const p = this.pin(pin);
    if (!p) return;
    if (!this.isrs.has(p)) this.watch(p, (lv) => { const h = this.isrs.get(p); if (h && (h.mode === 1 || (h.mode === 3 && lv) || (h.mode === 2 && !lv))) h.fn(); });
    this.isrs.set(p, { mode, fn });
  }
  detachInterrupt(pin) { const p = this.pin(pin); if (p) this.isrs.delete(p); }

  /** A DHT11 / DHT22 reading as its libraries take it: the start pulse, then the sensor's 40 bits timed on the board's
   *  clock (a HIGH of 27 µs is a 0, 70 µs a 1). The 5 bytes, or null (no answer, or a bad checksum). */
  readDht(pin, type) {
    const p = this.pin(pin);
    if (!p) return null;
    this.sync();
    this.setPin(p, PULLUP, 1);                // the line idles HIGH (the library's INPUT_PULLUP, the module's resistor)
    this.advanceTo(this.t + 1000);
    this.setPin(p, OUTPUT, 0);
    this.advanceTo(this.t + (type === 11 || type === 12 ? 20000 : 1100));
    this.setPin(p, PULLUP, 1);
    const until = (lv, maxUs) => {
      const end = this.t + maxUs;
      while (p.level !== lv) {
        const next = this.events.length ? this.events[0].at : Infinity;
        if (next > end) { this.advanceTo(end); return false; }
        this.advanceTo(next);
      }
      return true;
    };
    if (!until(0, 250) || !until(1, 200) || !until(0, 200)) return null;
    const out = [0, 0, 0, 0, 0];
    for (let i = 0; i < 40; i++) {
      if (!until(1, 200)) return null;
      const t0 = this.t;
      if (!until(0, 200)) return null;
      if (this.t - t0 > 48) out[i >> 3] |= 0x80 >> (i & 7);
    }
    until(1, 200);
    return ((out[0] + out[1] + out[2] + out[3]) & 255) === out[4] ? out : null;
  }

  // ------------------------------------------------------------------------------------------ serial port and I2C
  serialWrite(bytes) { this.txAt = this.cycles; for (const b of bytes) this.emit("serial", b); }
  send(bytes) { this.rx.push(...bytes); this.rxAt = this.cycles; }
  get baud() { return this.baudRate || 0; }

  /** One I2C write: true if the device was there and took every byte. */
  i2cWrite(addr, bytes) {
    this.sync();
    const dev = this.devices.get(addr);
    const hex = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
    this.logI2c("START");
    const ack = !!dev && (!dev.connect || dev.connect(true) !== false);
    this.logI2c(`${hex(addr)} write ${ack ? "ACK" : "NACK (no device at this address)"}`);
    let ok = ack;
    if (ack) for (const b of bytes) { const a = dev.write(b) !== false; this.logI2c(`  ${hex(b)}${a ? "" : " NACK"}`); if (!a) { ok = false; break; } }
    if (dev && dev.stop) dev.stop();
    this.logI2c("STOP");
    this.advanceTo(this.t + (bytes.length + 1) * 90);   // 9 bits a byte at 100 kHz
    return ack ? (ok ? 0 : 3) : 2;
  }
  /** One I2C read of n bytes, or null when no device answers. */
  i2cRead(addr, n) {
    this.sync();
    const dev = this.devices.get(addr);
    const hex = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
    this.logI2c("START");
    const ack = !!dev && (!dev.connect || dev.connect(false) !== false);
    this.logI2c(`${hex(addr)} read ${ack ? "ACK" : "NACK (no device at this address)"}`);
    if (!ack) { this.logI2c("STOP"); return null; }
    const out = [];
    for (let i = 0; i < n; i++) { const v = dev.read(i < n - 1) & 255; out.push(v); this.logI2c(`  read ${hex(v)} (${hex(addr)})`); }
    if (dev.stop) dev.stop();
    this.logI2c("STOP");
    this.advanceTo(this.t + (n + 1) * 90);
    return out;
  }
}

export { FREQ, US, INPUT, PULLUP, OUTPUT, PULLDOWN };
