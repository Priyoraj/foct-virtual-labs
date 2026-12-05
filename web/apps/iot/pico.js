// FoCT Virtual Labs - IoT Lab: the Raspberry Pi Pico. Its RP2040 is emulated instruction by instruction by rp2040js
// (/runtimes/iot/rp2040js, MIT) and runs the real MicroPython firmware (/runtimes/iot/pico/micropython.uf2, MIT) with the
// chip's own bootrom (BSD-3-Clause). The Serial Monitor is the Pico's USB serial, MicroPython's REPL: a program runs as
// Thonny runs one, through the raw REPL (Ctrl-A, the program, Ctrl-D), and when it ends the REPL (>>>) is the student's.
// The board is stepped by the lab's loop like the Uno; the parts' clock is the chip's (16 cycles a microsecond).
import { BaseBoard, FREQ, INPUT, PULLUP, OUTPUT, PULLDOWN } from "./board.js";

const NS = 1e9 / FREQ;                 // ns per cycle of the parts' clock
const CPU_NS = 1e9 / 125e6;            // ns per cycle of the RP2040 at 125 MHz
const RT = "/runtimes/iot/";
const FUNC_I2C = 3, FUNC_SIO = 5;
const dec = new TextDecoder(), enc = new TextEncoder();
let runtime = null, loading = null;

/** rp2040js, the bootrom and MicroPython's flash image: loaded the first time a Pico program runs. */
function load(progress) {
  if (runtime) return Promise.resolve(runtime);
  if (!loading) {
    loading = (async () => {
      progress("Loading the Raspberry Pi Pico (RP2040 and MicroPython)…");
      const [{ RP2040 }, { USBCDC }, { ConsoleLogger, LogLevel }] = await Promise.all([
        import(RT + "rp2040js/rp2040.js"), import(RT + "rp2040js/usb/cdc.js"), import(RT + "rp2040js/utils/logging.js")]);
      const get = async (f) => { const r = await fetch(RT + "pico/" + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
      const [boot, uf2] = await Promise.all([get("bootrom.bin"), get("micropython.uf2")]);
      const flash = new Uint8Array(2 * 1024 * 1024).fill(0xff);
      for (let off = 0; off + 512 <= uf2.length; off += 512) {        // UF2: 512-byte blocks of 256 bytes each
        const dv = new DataView(uf2.buffer, off, 512);
        if (dv.getUint32(0, true) !== 0x0a324655 || dv.getUint32(4, true) !== 0x9e5d5157) continue;
        const addr = dv.getUint32(12, true) - 0x10000000, size = dv.getUint32(16, true);
        if (addr >= 0 && addr + size <= flash.length) flash.set(uf2.subarray(off + 32, off + 32 + size), addr);
      }
      runtime = { RP2040, USBCDC, ConsoleLogger, LogLevel, bootrom: new Uint32Array(boot.buffer, 0, boot.length >> 2), flash };
      return runtime;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/** The modules a program imports (import x, from x import y), for its other tabs. */
function importsOf(src) {
  const out = new Set();
  for (const m of src.matchAll(/^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import|import[ \t]+([\w., \t]+))/gm)) {
    for (const name of (m[1] || m[2]).split(",")) { const n = name.trim().split(/\s+/)[0].split(".")[0]; if (n) out.add(n); }
  }
  return [...out];
}

export class PicoBoard extends BaseBoard {
  constructor(def, lab) {
    super(def);
    this.lab = lab;
    this.mcu = null;
    this.running = false;
    this.tx = [];                // bytes on their way to the Pico's USB serial
    this.state = "off";
    this.sda = this.pin(def.i2c.sda);
    this.scl = this.pin(def.i2c.scl);
    this.bit = { state: "idle", low: false, psda: 1, pscl: 1, dev: null, bits: 0, byte: 0, ack: false, read: false };
  }
  get live() { return !!this.mcu && this.running; }
  get cycles() { return this.mcu ? this.mcu.clock.nanos / NS : 0; }
  get baud() { return 0; }
  at(cycles, fn) {
    if (!this.mcu) return null;
    const a = this.mcu.clock.createAlarm(() => { try { fn(); } catch (e) { console.error(e); } });
    a.schedule(Math.max(1, cycles) * NS);
    return a;
  }
  cancel(a) { if (a && a.cancel) a.cancel(); }
  note(text) { this.serialWrite(enc.encode(`[lab] ${text}\r\n`)); }
  noteOnce(key, text) { (this.noted ||= new Set()); if (!this.noted.has(key)) { this.noted.add(key); this.note(text); } }
  serialWrite(bytes) { this.txAt = this.cycles; for (const b of bytes) this.emit("serial", b); }

  /** Nothing to compile: MicroPython compiles the program on the Pico. The runtime is loaded here. */
  async build(files, main, ui) {
    try { await load((t) => ui.progress(t)); } catch (e) {
      ui.done({ ok: false, message: `The Pico could not be loaded: ${e.message || e}. If this lab was just installed, run:  python tools/setup.py --only iot` });
      return null;
    }
    ui.done({ ok: true, summary: `${main} is ready for MicroPython on the Pico.` });
    return { main, files: { ...files } };
  }

  /** Power on: a new RP2040 with MicroPython in its flash, its pins inputs, the parts' levels on them. */
  powerOn() {
    const { RP2040, USBCDC, ConsoleLogger, LogLevel, bootrom, flash } = runtime;
    const mcu = this.mcu = new RP2040();
    mcu.logger = new ConsoleLogger(LogLevel.Error);
    mcu.loadBootrom(bootrom);
    mcu.flash.set(flash);
    mcu.adc.channelValues[4] = Math.round(0.706 / 3.3 * 4095);       // the temperature sensor: 27 °C
    const cdc = this.cdc = new USBCDC(mcu.usbCtrl);
    this.usb = false;
    cdc.onDeviceConnected = () => { this.usb = true; this.tx.unshift(13); };   // (MicroPython answers once the host sends)
    cdc.onSerialData = (buf) => { for (const b of buf) this.fromPico(b); };
    for (const p of this.pins) {
      const g = mcu.gpio[this.number(p)];
      if (!g) continue;
      p.gpio = g;
      p.gin = undefined;
      g.addListener((s) => this.pinState(p, s));
    }
    mcu.i2c.forEach((bus, i) => this.hookI2c(bus, i));
    mcu.spi.forEach((bus) => { bus.onTransmit = (v) => bus.completeTransmit(this.spiTransfer(v)); });
    mcu.uart.forEach((u, i) => { u.onByte = (b) => this.emit("uart", i, b); });
    mcu.core.PC = 0x10000000;
    this.tx = [];
    this.text = "";
    this.state = "boot";
    this.noted = new Set();
    this.bit = { state: "idle", low: false, psda: 1, pscl: 1, dev: null, bits: 0, byte: 0, ack: false, read: false };
    this.running = true;
    this.clearPins();
    for (const p of [this.sda, this.scl]) this.settle(p);       // (the I2C parts' pull-ups, on the chip's inputs)
    this.emit("reset");
  }
  halt() { this.running = false; }
  /** The Serial Monitor's input: to the program (input()) or to the REPL, which takes Enter as CR (and echoes it). */
  send(bytes) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 10 && bytes[i - 1] === 13) continue;
      this.tx.push(bytes[i] === 10 ? 13 : bytes[i]);
    }
    this.rxAt = this.cycles;
  }
  get echoes() { return true; }
  /** A program for the UART of the Pico: a part sends it a byte (machine.UART). */
  uartFeed(i, b) { if (this.mcu && this.mcu.uart[i]) this.mcu.uart[i].feedByte(b & 255); }

  // ------------------------------------------------------------------------------------------ running
  /** Run for n cycles of the parts' clock: the RP2040's instructions, or a jump to its next timer when it waits. */
  run(n) {
    const mcu = this.mcu;
    if (!mcu || !this.running) return;
    if (this.tx.length && this.usb) {
      const fifo = this.cdc.txFIFO;
      while (this.tx.length && fifo.itemCount < fifo.size - 1) this.cdc.sendSerialByte(this.tx.shift());
    }
    const clock = mcu.clock, core = mcu.core, target = clock.nanos + n * NS;
    while (clock.nanos < target) {
      if (core.waiting) {
        let d = clock.nanosToNextAlarm;
        const left = target - clock.nanos;
        if (d <= 0 || d > left) d = left;
        clock.tick(d);
      } else clock.tick(core.executeInstruction() * CPU_NS);
    }
  }

  /** Start the program: wait for MicroPython's prompt, give it the program's other tabs, then the program itself. */
  start(program) {
    const files = program.files, main = program.main;
    const order = [], seen = new Set([main.replace(/\.py$/i, "")]);
    const visit = (name) => {
      for (const m of importsOf(files[name] || "")) {
        const f = `${m}.py`;
        if (seen.has(m) || !(f in files)) continue;
        seen.add(m);
        visit(f);
        order.push(f);
      }
    };
    visit(main);
    this.jobs = order.map((f) => ({ file: f, code: moduleCode(f, files[f]) }));
    this.jobs.push({ file: main, code: files[main] || "", main: true });
    this.tabs = new Set(Object.keys(files));
    return new Promise((resolve, reject) => { this.done = { resolve, reject }; });
  }
  queue(s) { for (const b of enc.encode(s)) this.tx.push(b); }

  /** A byte from the Pico's USB serial: MicroPython's REPL, the raw REPL's answers, or the program's output. */
  fromPico(b) {
    const c = String.fromCharCode(b);
    switch (this.state) {
      case "boot":                      // the banner, then >>>: into the raw REPL
        this.text += c;
        if (this.text.endsWith(">>> ")) {
          const banner = this.text.split(/\r?\n/).find((l) => /^MicroPython/.test(l));
          if (banner) this.serialWrite(enc.encode(banner + "\r\n"));
          this.text = "";
          this.state = "raw";
          this.queue("\x01");
        } else if (this.text.length > 4000) this.text = this.text.slice(-200);
        return;
      case "raw":                       // raw REPL; CTRL-B to exit \r\n >
        this.text += c;
        if (this.text.endsWith("raw REPL; CTRL-B to exit\r\n>")) { this.text = ""; this.next(); }
        else if (this.text.length > 4000) this.text = this.text.slice(-200);
        return;
      case "ok":                        // "OK", then the job's output
        this.text += c;
        if (this.text === "OK") { this.text = ""; this.state = "out"; }
        else if (this.text.length > 2) { this.text = ""; this.state = "out"; }
        return;
      case "out":                       // stdout until \x04
        if (b === 4) { this.state = "err"; this.text = ""; return; }
        this.emit("serial", b);
        return;
      case "err":                       // the error until \x04, then >
        if (b === 4) { this.state = "prompt"; return; }
        this.text += c;
        return;
      case "prompt":
        if (c !== ">") return;
        this.finished();
        return;
      case "torepl":                    // Ctrl-B: the banner again, then >>>
        this.text += c;
        if (this.text.endsWith(">>> ")) { this.text = ""; this.state = "repl"; this.serialWrite(enc.encode(">>> ")); }
        return;
      default:                          // the REPL: all of it to the monitor
        this.emit("serial", b);
    }
  }
  next() {
    this.job = this.jobs.shift();
    if (!this.job) return;
    this.state = "ok";
    this.text = "";
    this.queue(this.job.code + "\x04");
  }
  finished() {
    const err = this.text.trim(), job = this.job;
    this.text = "";
    if (err) {                          // (the lab stops the board and shows the error)
      this.state = "stopped";
      if (this.done) this.done.reject(mpError(err, job.file, this.tabs));
      this.done = null;
      return;
    }
    if (!job.main) { this.next(); return; }
    this.queue("\x02");
    this.state = "torepl";
    this.note(`${job.file} ended. This is MicroPython's REPL now: type Python in the box below (help() for help).`);
  }

  // ------------------------------------------------------------------------------------------ pins
  /** The RP2040 changed a pin: an output's level, or an input with or without its pull resistor. */
  pinState(p, s) {
    const mode = s === 0 || s === 1 ? OUTPUT : s === 3 ? PULLUP : s === 4 ? PULLDOWN : INPUT;
    this.setPin(p, mode, s === 1 ? 1 : 0);
    if (mode === OUTPUT) this.setIn(p, s === 1);           // an output's pad reads its own level back
    if ((p === this.sda || p === this.scl) && this.devices.size) this.bitI2c();
  }
  /** The level the RP2040 reads on a pin (only when it changes: the chip latches each change as an edge). */
  setIn(p, level) { const v = !!level; if (p.gpio && p.gin !== v) { p.gin = v; p.gpio.setInputValue(v); } }
  /** The I2C lines have the parts' pull-up resistors: released, they read HIGH (and the part may pull SDA LOW). */
  levelOf(p) {
    if ((p === this.sda || p === this.scl) && this.devices.size && p.mode !== OUTPUT) return p === this.sda && this.bit.low ? 0 : p.drive != null ? p.drive : 1;
    return super.levelOf(p);
  }
  applyInput(p, level) { this.setIn(p, level); }
  applyVoltage(p, v) {
    const n = this.number(p);
    if (this.mcu && n >= 26 && n <= 28) this.mcu.adc.channelValues[n - 26] = Math.round(Math.max(0, Math.min(1, v / this.vcc)) * 4095);
  }

  // ------------------------------------------------------------------------------------------ I2C
  hex(v) { return "0x" + v.toString(16).toUpperCase().padStart(2, "0"); }
  /** The RP2040's I2C block (I2C(0) on GP4 and GP5 reaches the lab's I2C parts). */
  hookI2c(bus, i) {
    let dev = null;
    bus.onStart = () => { this.logI2c("START"); bus.completeStart(); };
    bus.onConnect = (addr, mode) => {
      const g = this.mcu.gpio;
      const onBus = i === 0 && g[this.number(this.sda)].functionSelect === FUNC_I2C && g[this.number(this.scl)].functionSelect === FUNC_I2C;
      if (!onBus && this.devices.size) this.noteOnce("i2cpins", `The I2C parts are wired to ${this.sda.name} (SDA) and ${this.scl.name} (SCL): use I2C(0, sda=Pin(4), scl=Pin(5)).`);
      dev = onBus ? this.devices.get(addr) : null;
      const ack = !!dev && (!dev.connect || dev.connect(mode === 0) !== false);
      this.logI2c(`${this.hex(addr)} ${mode === 0 ? "write" : "read"} ${ack ? "ACK" : "NACK (no device at this address)"}`);
      if (!ack) dev = null;
      bus.completeConnect(ack);
    };
    bus.onWriteByte = (v) => { const ack = !!dev && dev.write(v) !== false; this.logI2c(`  ${this.hex(v)}${ack ? "" : " NACK"}`); bus.completeWrite(ack); };
    bus.onReadByte = (ack) => { const v = dev ? dev.read(ack) & 255 : 0xff; this.logI2c(`  read ${this.hex(v)}`); bus.completeRead(v); };
    bus.onStop = () => { if (dev && dev.stop) dev.stop(); dev = null; this.logI2c("STOP"); bus.completeStop(); };
  }
  /** The I2C parts when the program works the lines itself: SoftI2C, and i2c.scan() (MicroPython probes each address
   *  by bit-banging GP4 and GP5 even for I2C(0)). START and STOP, bits on SCL's rising edges, the ACK, the read bytes. */
  bitI2c() {
    const t = this.bit, sda = this.sda.level, scl = this.scl.level;
    const g = this.mcu.gpio;
    if (g[this.number(this.sda)].functionSelect !== FUNC_SIO || g[this.number(this.scl)].functionSelect !== FUNC_SIO) { t.psda = sda; t.pscl = scl; return; }
    const pull = (low) => { if (t.low !== low) { t.low = low; this.settle(this.sda); t.psda = this.sda.level; } };
    if (scl !== t.pscl) {
      t.pscl = scl;
      if (scl) {                                    // rising: the bit on SDA counts
        if (t.state === "addr" || t.state === "write") {
          t.byte = (t.byte << 1) | sda;
          if (++t.bits === 8) {
            if (t.state === "addr") {
              const addr = t.byte >> 1;
              t.read = !!(t.byte & 1);
              t.dev = this.devices.get(addr) || null;
              t.ack = !!t.dev && (!t.dev.connect || t.dev.connect(!t.read) !== false);
              this.logI2c("START");
              this.logI2c(`${this.hex(addr)} ${t.read ? "read" : "write"} ${t.ack ? "ACK" : "NACK (no device at this address)"}`);
            } else {
              t.ack = !!t.dev && t.dev.write(t.byte) !== false;
              this.logI2c(`  ${this.hex(t.byte)}${t.ack ? "" : " NACK"}`);
            }
            t.state = "ack";
          }
        } else if (t.state === "send") {
          t.bits++;
        } else if (t.state === "mack") {           // the program's ACK after a byte it read
          t.state = sda ? "wait" : "more";
        }
      } else {                                      // falling: SDA may change now
        if (t.state === "ack") { pull(t.ack); t.state = "ackclk"; }
        else if (t.state === "ackclk") {
          pull(false);
          if (!t.ack) { if (t.dev && t.dev.stop) t.dev.stop(); t.dev = null; t.state = "wait"; }
          else if (t.read) { t.state = "send"; t.bits = 0; t.byte = t.dev.read(true) & 255; this.logI2c(`  read ${this.hex(t.byte)}`); pull(!(t.byte & 0x80)); }
          else { t.state = "write"; t.bits = 0; t.byte = 0; }
        } else if (t.state === "send") {
          if (t.bits < 8) pull(!((t.byte >> (7 - t.bits)) & 1));
          else { pull(false); t.state = "mack"; }
        } else if (t.state === "more") {
          t.state = "send"; t.bits = 0; t.byte = t.dev.read(true) & 255; this.logI2c(`  read ${this.hex(t.byte)}`); pull(!(t.byte & 0x80));
        }
      }
      return;
    }
    if (sda !== t.psda) {
      t.psda = sda;
      if (!scl) return;
      if (!sda) { t.state = "addr"; t.bits = 0; t.byte = 0; }                  // START (or a repeated START)
      else {                                                                  // STOP
        if (t.dev && t.dev.stop) t.dev.stop();
        if (t.state !== "idle") this.logI2c("STOP");
        t.dev = null; t.state = "idle"; pull(false);
      }
    }
  }
}

/** Another tab, as a module MicroPython can import (the Pico's flash has no file system here). */
function moduleCode(file, src) {
  const name = file.replace(/\.py$/i, "");
  return `import sys\n_g = {'__name__': ${JSON.stringify(name)}}\nexec(compile(${JSON.stringify(src)}, ${JSON.stringify(file)}, 'exec'), _g)\nclass _M: pass\n_m = _M()\nfor _k in _g: setattr(_m, _k, _g[_k])\nsys.modules[${JSON.stringify(name)}] = _m\ndel _g, _m, _k, _M\n`;
}

/** MicroPython's traceback, with the program's own name for <stdin>, and the line of the student's code it points at
 *  (the last frame in one of their tabs, not in MicroPython's own modules). */
function mpError(text, file, tabs) {
  const t = text.replace(/\r/g, "").replace(/File "<stdin>"/g, `File "${file}"`);
  let at = null, line = 0;
  for (const m of t.matchAll(/File "([^"]+)", line (\d+)/g)) { if (tabs.has(m[1])) { at = m[1]; line = Number(m[2]); } }
  const last = t.trim().split("\n").pop();
  const err = new Error(t.trim() + (/ImportError: no module named/.test(last) ? "\n[lab] Put the module in a tab of its own (its name .py) to use it on the Pico." : ""));
  err.summary = (at ? `${at} line ${line}: ` : `${file}: `) + last;
  err.file = at;
  err.line = line;
  return err;
}
