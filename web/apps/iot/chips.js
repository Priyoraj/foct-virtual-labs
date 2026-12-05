// FoCT Virtual Labs - IoT Lab: chips on modules, each emulated at its registers as its datasheet gives them, so that
// any library or driver (the Arduino one, a Raspberry Pi's Python, MicroPython's) works with it as with the real chip:
// the DS3231 / DS1307 real-time clock, the MPU6050 accelerometer and gyroscope, the BMP180 barometer (I2C), the MFRC522
// RFID reader with its cards (SPI), and an IR receiver with its remote (NEC codes).
import { FREQ, US, OUTPUT } from "./board.js";
import { slider, holdButton, readout, set, text, esc } from "./kit.js";

const bcd = (v) => ((Math.floor(v / 10) << 4) | (v % 10)) & 255;
const unbcd = (b) => (b >> 4) * 10 + (b & 15);

// ------------------------------------------------------------------------------------------------ DS3231 / DS1307
/** The RTC's time runs on the board's clock (so it keeps pace with the program's millis()); it starts at the PC's
 *  local time, as if the coin cell had kept it, or at 2000-01-01 with a flat cell. */
class RTC {
  constructor(p, ds1307) {
    this.p = p; this.ds1307 = ds1307;
    this.ram = new Uint8Array(56);
    this.powerOn();
  }
  powerOn() {
    const flat = this.p.props.battery === "flat (lost power)";
    const d = new Date();
    this.base = flat ? Date.UTC(2000, 0, 1) / 1000 : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 1000;
    this.at = this.p.board.cycles;
    this.halt = flat && this.ds1307;        // DS1307: the clock halted (isrunning() false)
    this.h12 = false;                       // DS3231: OSF, the oscillator stopped (lostPower()), in the status register
    this.ctrl = 0x1c; this.status = flat ? 0x88 : 0x08; this.aging = 0; this.alarm = new Uint8Array(7);
    this.ptr = 0; this.first = false; this.set = null;
  }
  /** Seconds since 1970 (in the RTC's own local time). */
  seconds() { return this.halt ? this.base : this.base + Math.floor((this.p.board.cycles - this.at) / FREQ); }
  latch() {
    const d = new Date(this.seconds() * 1000);
    let h = d.getUTCHours();
    const hour = this.h12 ? 0x40 | (h >= 12 ? 0x20 : 0) | bcd(h % 12 || 12) : bcd(h);
    this.t = [bcd(d.getUTCSeconds()) | (this.halt ? 0x80 : 0), bcd(d.getUTCMinutes()), hour, d.getUTCDay() || 7, bcd(d.getUTCDate()),
      bcd(d.getUTCMonth() + 1) | (d.getUTCFullYear() >= 2100 ? 0x80 : 0), bcd(d.getUTCFullYear() % 100)];
  }
  reg(r) {
    if (r < 7) return this.t[r];
    if (this.ds1307) return r === 7 ? this.ctrl1307 || 0 : r < 64 ? this.ram[r - 8] : 0;
    if (r < 0x0e) return this.alarm[r - 7];
    if (r === 0x0e) return this.ctrl;
    if (r === 0x0f) return this.status;
    if (r === 0x10) return this.aging;
    const temp = Math.round(this.p.props.temp * 4);           // 0.25 °C steps
    if (r === 0x11) return (temp >> 2) & 255;
    if (r === 0x12) return (temp & 3) << 6;
    return 0;
  }
  write(r, v) {
    if (r < 7) { (this.set ||= this.t.slice())[r] = v; return; }
    if (this.ds1307) { if (r === 7) this.ctrl1307 = v; else if (r < 64) this.ram[r - 8] = v; return; }
    if (r < 0x0e) this.alarm[r - 7] = v;
    else if (r === 0x0e) this.ctrl = v;
    else if (r === 0x0f) this.status = (this.status & v & 0x80) | (v & 0x7b);   // OSF only clears; BSY reads 0
    else if (r === 0x10) this.aging = v;
  }
  /** The time registers written: the clock takes the new time (and starts again from 0 in the second). */
  apply() {
    const t = this.set;
    this.set = null;
    if (!t) return;
    let h;
    if (t[2] & 0x40) { this.h12 = true; h = unbcd(t[2] & 0x1f) % 12 + (t[2] & 0x20 ? 12 : 0); } else { this.h12 = false; h = unbcd(t[2] & 0x3f); }
    const year = 2000 + unbcd(t[6]) + (t[5] & 0x80 ? 100 : 0);
    this.base = Date.UTC(year, unbcd(t[5] & 0x1f) - 1, unbcd(t[4] & 0x3f), h, unbcd(t[1] & 0x7f), unbcd(t[0] & 0x7f)) / 1000;
    this.at = this.p.board.cycles;
    if (this.ds1307) this.halt = !!(t[0] & 0x80);
  }
  // the I2C device
  connect(write) { this.first = write; if (!write) this.latch(); return true; }
  stop() { this.apply(); }
  read() { const v = this.reg(this.ptr); this.ptr = (this.ptr + 1) % (this.ds1307 ? 64 : 0x13); return v; }
  writeByte(v) {
    if (this.first) { this.first = false; this.ptr = v % (this.ds1307 ? 64 : 0x13); this.latch(); return true; }
    this.write(this.ptr, v);
    this.ptr = (this.ptr + 1) % (this.ds1307 ? 64 : 0x13);
    return true;
  }
}

// ------------------------------------------------------------------------------------------------ MPU6050
class MPU6050 {
  constructor(p) { this.p = p; this.powerOn(); }
  powerOn() {
    this.r = new Uint8Array(128);
    this.r[0x6b] = 0x40;                     // asleep after power-on: programs write 0 to PWR_MGMT_1
    this.r[0x75] = 0x68;                     // WHO_AM_I (0x68 at either address)
    this.ptr = 0; this.first = false;
  }
  /** The six readings and the temperature, from the module's position and motion (new ones each millisecond: the
   *  sample rate, so the two bytes of a reading read one at a time belong together). */
  sample() {
    const p = this.p, s = p.motion || { gx: 0, gy: 0 }, now = p.board.cycles;
    if (this.at != null && now - this.at < FREQ / 1000 && now >= this.at) return;
    this.at = now;
    const roll = p.props.roll * Math.PI / 180, pitch = p.props.pitch * Math.PI / 180;
    const shake = p.shaking ? 1 : 0, n = (a) => (Math.random() * 2 - 1) * a;
    const g = [-Math.sin(pitch) + n(0.01 + 1.5 * shake), Math.sin(roll) * Math.cos(pitch) + n(0.01 + 1.5 * shake), Math.cos(roll) * Math.cos(pitch) + n(0.01 + 1.5 * shake)];
    const w = [s.gx + n(0.3 + 120 * shake), s.gy + n(0.3 + 120 * shake), p.props.yaw + n(0.3 + 120 * shake)];
    const aLsb = 16384 >> ((this.r[0x1c] >> 3) & 3), gLsb = [131, 65.5, 32.8, 16.4][(this.r[0x1b] >> 3) & 3];
    const i16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
    const vals = [...g.map((x) => i16(x * aLsb)), i16((p.props.temp - 36.53) * 340), ...w.map((x) => i16(x * gLsb))];
    vals.forEach((v, i) => { this.r[0x3b + 2 * i] = (v >> 8) & 255; this.r[0x3c + 2 * i] = v & 255; });
  }
  connect(write) { this.first = write; if (!write && !(this.r[0x6b] & 0x40)) this.sample(); return true; }
  stop() {}
  read() { const v = this.r[this.ptr]; this.ptr = (this.ptr + 1) & 127; return v; }
  writeByte(v) {
    if (this.first) { this.first = false; this.ptr = v & 127; return true; }
    if (this.ptr === 0x6b && v & 0x80) this.powerOn();                    // DEVICE_RESET
    else if (this.ptr !== 0x75 && !(this.ptr >= 0x3b && this.ptr <= 0x48)) { this.r[this.ptr] = v; this.at = null; }   // (a new range: new readings)
    this.ptr = (this.ptr + 1) & 127;
    return true;
  }
}

// ------------------------------------------------------------------------------------------------ BMP180
// The datasheet's calibration example (AC1 ... MD), and its integer algorithm; the part works out the raw readings that
// give the temperature and pressure set on it.
const CAL = [408, -72, -14383, 32741, 32757, 23153, 6190, 4, -32768, -8711, 2868];
const [AC1, AC2, AC3, AC4, AC5, AC6, B1, B2, , MC, MD] = CAL;
const div = (a, b) => Math.trunc(a / b);
function bmpB5(ut) { const x1 = (ut - AC6) * AC5 >> 15; const x2 = div(MC * 2048, x1 + MD); return x1 + x2; }
function bmpT(ut) { return (bmpB5(ut) + 8) >> 4; }                     // 0.1 °C
function bmpP(up, b5, oss) {
  const b6 = b5 - 4000;
  let x1 = (B2 * (b6 * b6 >> 12)) >> 11, x2 = (AC2 * b6) >> 11, x3 = x1 + x2;
  const b3 = div(((AC1 * 4 + x3) << oss) + 2, 4);
  x1 = (AC3 * b6) >> 13; x2 = (B1 * (b6 * b6 >> 12)) >> 16; x3 = ((x1 + x2) + 2) >> 2;
  const b4 = (AC4 * ((x3 + 32768) >>> 0)) >>> 15;
  const b7 = ((up - b3) >>> 0) * (50000 >> oss);
  let p = b7 < 0x80000000 ? Math.floor(b7 * 2 / b4) : Math.floor(b7 / b4) * 2;
  x1 = (p >> 8) * (p >> 8); x1 = (x1 * 3038) >> 16; x2 = (-7357 * p) >> 16;
  return p + ((x1 + x2 + 3791) >> 4);
}
function search(lo, hi, f, want) { while (lo < hi) { const m = (lo + hi) >> 1; if (f(m) < want) lo = m + 1; else hi = m; } return lo; }
class BMP180 {
  constructor(p) { this.p = p; this.powerOn(); }
  powerOn() { this.r = new Uint8Array(256); this.r[0xd0] = 0x55; CAL.forEach((v, i) => { this.r[0xaa + 2 * i] = (v >> 8) & 255; this.r[0xab + 2 * i] = v & 255; }); this.ptr = 0; this.until = 0; }
  measure(ctl) {
    const p = this.p, ut = search(0, 65535, bmpT, Math.round(p.props.temp * 10));
    if (ctl === 0x2e) { this.out(ut << 8, 4.5); return; }
    const oss = (ctl >> 6) & 3, b5 = bmpB5(ut), want = Math.round(p.props.hpa * 100);
    const up = search(0, (1 << (16 + oss)) - 1, (u) => bmpP(u, b5, oss), want);     // UP has 16 + oss bits
    this.out((up << (8 - oss)) & 0xffffff, [4.5, 7.5, 13.5, 25.5][oss]);
  }
  out(v, ms) { this.r[0xf6] = (v >> 16) & 255; this.r[0xf7] = (v >> 8) & 255; this.r[0xf8] = v & 255; this.until = this.p.board.cycles + ms * FREQ / 1000; }
  connect(write) { this.first = write; return true; }
  stop() {}
  read() {
    if (this.ptr === 0xf4) { const busy = this.p.board.cycles < this.until; const v = (this.r[0xf4] & ~0x20) | (busy ? 0x20 : 0); this.ptr++; return v; }
    const v = this.r[this.ptr]; this.ptr = (this.ptr + 1) & 255; return v;
  }
  writeByte(v) {
    if (this.first) { this.first = false; this.ptr = v; return true; }
    if (this.ptr === 0xf4) { this.r[0xf4] = v; if (v === 0x2e || (v & 0x3f) === 0x34) this.measure(v); }
    else if (this.ptr === 0xe0 && v === 0xb6) this.powerOn();
    this.ptr = (this.ptr + 1) & 255;
    return true;
  }
}

// ------------------------------------------------------------------------------------------------ MFRC522 and its cards
/** ISO/IEC 14443-3 Type A CRC (CRC_A): low byte first. */
export function crcA(bytes) {
  let crc = 0x6363;
  for (let b of bytes) {
    b = (b ^ (crc & 255)) & 255;
    b = (b ^ (b << 4)) & 255;
    crc = ((crc >> 8) ^ (b << 8) ^ (b << 3) ^ (b >> 4)) & 0xffff;
  }
  return [crc & 255, crc >> 8];
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A MIFARE Classic 1K card: its UID, and 64 blocks of 16 bytes (each sector's trailer with keys FF FF FF FF FF FF). */
class Card {
  constructor(uid, name) {
    this.uid = uid; this.name = name; this.state = "idle"; this.mem = new Uint8Array(1024);
    const bcc = uid.reduce((a, b) => a ^ b, 0);
    this.mem.set([...uid, bcc, 0x08, 0x04, 0x00, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69], 0);
    for (let s = 0; s < 16; s++) this.mem.set([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x07, 0x80, 0x69, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], (s * 4 + 3) * 16);
  }
  /** A frame from the reader: the card's answer { bytes, bits }, or null (no answer). */
  receive(tx, bits, chip) {
    const c = tx[0];
    if (bits === 7 && (c === 0x26 || c === 0x52)) {                     // REQA (idle cards), WUPA (halted ones too)
      if (this.state === "idle" || (c === 0x52 && this.state === "halt")) {
        this.state = "ready";
        return { bytes: [0x04, 0x00], bits: 0 };                        // ATQA
      }
      if (this.state !== "halt") this.state = "idle";                   // (a card that was not halted: idle, silent)
      return null;
    }
    if (c === 0x93 && tx[1] === 0x20) return this.state === "ready" ? { bytes: [...this.uid, this.uid.reduce((a, b) => a ^ b, 0)], bits: 0 } : null;
    if (c === 0x93 && tx[1] === 0x70) {                                 // SELECT
      if (this.state !== "ready" || !same(tx.slice(2, 6), this.uid)) return null;
      this.state = "active";
      return { bytes: [0x08, ...crcA([0x08])], bits: 0 };                // SAK: MIFARE Classic 1K
    }
    if (c === 0x50 && tx[1] === 0x00) { this.state = "halt"; chip.crypto = false; chip.r[0x08] &= ~0x08; return null; }   // HLTA
    if (this.state !== "active") return null;
    const nak = { bytes: [0x04], bits: 4 }, ack = { bytes: [0x0a], bits: 4 };
    if (this.pending != null) {                                         // WRITE, part 2: the 16 bytes
      const b = this.pending;
      this.pending = null;
      if (tx.length < 16) return nak;
      this.mem.set(tx.slice(0, 16), b * 16);
      return ack;
    }
    const block = tx[1], ok = chip.crypto && chip.sector === block >> 2;
    if (c === 0x30) { if (!ok || block > 63) return nak; const d = [...this.mem.slice(block * 16, block * 16 + 16)]; return { bytes: [...d, ...crcA(d)], bits: 0 }; }
    if (c === 0xa0) { if (!ok || block === 0 || block > 63) return nak; this.pending = block; return ack; }
    return nak;
  }
}

class MFRC522 {
  constructor(p) { this.p = p; this.card = null; this.reset(); }
  reset() {
    this.r = new Uint8Array(64);
    Object.entries({ 0x01: 0x20, 0x02: 0x80, 0x04: 0x14, 0x0b: 0x08, 0x0c: 0x10, 0x0e: 0x80, 0x11: 0x3f, 0x14: 0x80, 0x16: 0x10, 0x17: 0x84, 0x18: 0x84,
      0x19: 0x4d, 0x1a: 0x10, 0x21: 0xff, 0x22: 0xff, 0x24: 0x26, 0x26: 0x48, 0x27: 0x88, 0x28: 0x20, 0x29: 0x26, 0x37: 0x92 }).forEach(([k, v]) => { this.r[k] = v; });
    this.fifo = []; this.mode = null; this.crypto = false; this.sector = -1;
  }
  get ss() { return this.p.pins.ss; }
  /** Out of reset (RST not held LOW). */
  ready() { return this.p.board.pin(this.p.pins.rst)?.level !== 0; }
  selected() { const q = this.p.board.pin(this.p.pins.ss); return !!q && q.level === 0 && this.ready(); }
  /** A byte on SPI while SDA (the chip select) is LOW: an address byte (read or write), then data. */
  transfer(v) {
    if (this.mode === null) {
      this.reg = (v >> 1) & 0x3f;
      if (v & 0x80) { this.mode = "r"; this.next = this.readReg(this.reg); } else this.mode = "w";
      return 0;
    }
    if (this.mode === "r") { const out = this.next; this.next = (v & 0x80) ? this.readReg((v >> 1) & 0x3f) : 0; return out; }
    this.writeReg(this.reg, v);
    return 0;
  }
  end() { this.mode = null; }
  readReg(r) {
    if (r === 0x09) return this.fifo.length ? this.fifo.shift() : 0;
    if (r === 0x0a) return this.fifo.length;
    return this.r[r];
  }
  writeReg(r, v) {
    switch (r) {
      case 0x01: this.r[1] = v & 0x3f; this.command(v & 0x0f); return;
      case 0x04: if (v & 0x80) this.r[4] |= v & 0x7f; else this.r[4] &= ~v; return;
      case 0x05: if (v & 0x80) this.r[5] |= v & 0x7f; else this.r[5] &= ~v; return;
      case 0x08: this.r[8] = (this.r[8] & ~0x08) | (v & this.r[8] & 0x08); if (!(v & 0x08)) this.crypto = false; return;
      case 0x09: if (this.fifo.length < 64) this.fifo.push(v); else this.r[6] |= 0x10; return;
      case 0x0a: if (v & 0x80) this.fifo = []; return;
      case 0x0d: this.r[0x0d] = v & 0x7f; if ((v & 0x80) && (this.r[1] & 0x0f) === 0x0c) this.transceive(); return;
      case 0x37: return;
      default: this.r[r] = v;
    }
  }
  command(c) {
    if (c === 0x0f) { const card = this.card; this.reset(); this.card = card; return; }   // SoftReset
    if (c === 0x03) { const crc = crcA(this.fifo.splice(0)); this.r[0x22] = crc[0]; this.r[0x21] = crc[1]; this.r[5] |= 0x04; return; }   // CalcCRC
    if (c === 0x0e) this.authenticate();
  }
  antenna() { return (this.r[0x14] & 3) === 3; }
  transceive() {
    const tx = this.fifo.splice(0), bits = this.r[0x0d] & 7;
    this.r[6] = 0;
    const answer = this.card && this.antenna() ? this.card.receive(tx, bits, this) : null;
    this.p.flash = performance.now();
    if (!answer) { this.r[4] |= 0x01; return; }                          // TimerIRq: nothing answered
    this.fifo.push(...answer.bytes);
    this.r[0x0c] = (this.r[0x0c] & ~7) | (answer.bits & 7);
    this.r[4] |= 0x70;                                                   // TxIRq, RxIRq, IdleIRq
  }
  /** MFAuthent: the key against the sector trailer of the card in the field (a wrong key: the card stays silent). */
  authenticate() {
    const d = this.fifo.splice(0), card = this.card;
    if (!card || card.state !== "active" || d.length < 12 || !same(d.slice(8, 12), card.uid)) { this.r[4] |= 0x01; return; }
    const sector = d[1] >> 2, t = (sector * 4 + 3) * 16;
    const key = [...card.mem.slice(d[0] === 0x61 ? t + 10 : t, d[0] === 0x61 ? t + 16 : t + 6)];
    if (sector > 15 || !same(d.slice(2, 8), key)) { this.r[4] |= 0x01; return; }
    this.crypto = true; this.sector = sector; this.r[8] |= 0x08; this.r[4] |= 0x10;
  }
}

// ------------------------------------------------------------------------------------------------ the IR remote (NEC)
const IR_KEYS = [["CH-", 0x45], ["CH", 0x46], ["CH+", 0x47], ["|◀◀", 0x44], ["▶▶|", 0x40], ["▶||", 0x43], ["−", 0x07], ["+", 0x15], ["EQ", 0x09],
  ["0", 0x16], ["100+", 0x19], ["200+", 0x0d], ["1", 0x0c], ["2", 0x18], ["3", 0x5e], ["4", 0x08], ["5", 0x1c], ["6", 0x5a], ["7", 0x42], ["8", 0x52], ["9", 0x4a]];

const i2cDevice = (chip) => ({ connect: (w) => chip.connect(w), write: (b) => chip.writeByte(b), read: () => chip.read(), stop: () => chip.stop() });

export const CHIP_PARTS = {
  rtc: {
    name: "Real-time clock (DS3231 / DS1307)", group: "Sensors", i2c: true, pins: [["sda", "SDA"], ["scl", "SCL"]], fixed: "i2c", power: ["VCC", "GND"],
    props: { chip: ["Chip", ["DS3231", "DS1307"]], battery: ["Coin cell", ["good", "flat (lost power)"]] }, defaults: { chip: "DS3231", battery: "good", temp: 25 },
    about: "A clock chip with its own crystal and coin cell, on I2C at 0x68: seconds, minutes, hours, date, month and year in BCD registers. It keeps the PC's time; with a flat cell it starts at 2000-01-01 and reports it lost power. Use RTClib (RTC_DS3231 or RTC_DS1307). The DS3231 module's AT24C32 memory answers at 0x57 too.",
    make(p) {
      p.name = p.props.chip;
      const rtc = new RTC(p, p.props.chip === "DS1307");
      p.rtc = rtc;
      return {
        html: `<svg viewBox="0 0 110 60"><rect x="2" y="4" width="106" height="52" rx="4" fill="#1d4f91"/><circle cx="78" cy="30" r="20" fill="#c9ccd0" stroke="#888"/><circle cx="78" cy="30" r="15" fill="#dfe2e6"/>
          <text x="78" y="34" font-size="8" text-anchor="middle" fill="#555">CR2032</text><rect x="12" y="16" width="34" height="26" rx="2" fill="#222"/><text x="29" y="32" font-size="6.5" fill="#bbb" text-anchor="middle">${esc(p.props.chip)}</text></svg>`,
        init() {
          p.board.i2c(0x68, i2cDevice(rtc));
          if (p.props.chip === "DS3231") { p.board.i2c(0x57, { connect: () => true, write: () => true, read: () => 0xff }); slider(p, "temp", "Room", 0, 50, 0.25, (v) => `${v} °C`, () => {}); }
          p.r = readout(p);
        },
        powerOn() { rtc.powerOn(); },
        frame() {
          const d = new Date(rtc.seconds() * 1000), z = (n) => String(n).padStart(2, "0");
          text(p.r, `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}  ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}${rtc.halt ? " (halted)" : ""}`);
        },
      };
    },
  },

  mpu6050: {
    name: "Accelerometer + gyro (MPU6050)", group: "Sensors", i2c: true, pins: [["sda", "SDA"], ["scl", "SCL"]], fixed: "i2c", power: ["VCC", "GND"],
    props: { address: ["AD0", ["GND (0x68)", "VCC (0x69)"]] }, defaults: { address: "GND (0x68)", roll: 0, pitch: 0, yaw: 0, temp: 25 },
    about: "A 6-axis motion sensor on I2C: acceleration (gravity tells the tilt) and turn rate on three axes, and a temperature. It starts asleep: write 0 to PWR_MGMT_1 (0x6B); the readings are at 0x3B-0x48, high byte first. Tilt it and turn it with the sliders, or shake it.",
    make(p) {
      const mpu = new MPU6050(p);
      let last = { roll: 0, pitch: 0, t: performance.now() };
      return {
        html: `<svg viewBox="0 0 90 64"><rect x="2" y="4" width="86" height="56" rx="4" fill="#123c69"/><g class="tilt"><rect x="30" y="18" width="30" height="30" rx="2" fill="#222"/><text x="45" y="36" font-size="6" fill="#aaa" text-anchor="middle">MPU-6050</text></g>
          <path d="M10 52h14M10 52V38" stroke="#fff" stroke-width="1.5"/><text x="26" y="55" font-size="6" fill="#fff">X</text><text x="7" y="35" font-size="6" fill="#fff">Y</text></svg>`,
        init() {
          p.board.i2c(p.props.address.startsWith("VCC") ? 0x69 : 0x68, i2cDevice(mpu));
          slider(p, "roll", "Tilt X", -90, 90, 1, (v) => `${v}°`, () => {});
          slider(p, "pitch", "Tilt Y", -90, 90, 1, (v) => `${v}°`, () => {});
          slider(p, "yaw", "Turn Z", -250, 250, 5, (v) => `${v}°/s`, () => {});
          holdButton(p, "Shake", () => { p.shaking = true; }, () => { p.shaking = false; });
        },
        powerOn() { mpu.powerOn(); },
        frame() {
          const now = performance.now(), dt = Math.max(1, now - last.t) / 1000;
          p.motion = { gx: (p.props.roll - last.roll) / dt, gy: (p.props.pitch - last.pitch) / dt };
          last = { roll: p.props.roll, pitch: p.props.pitch, t: now };
          set(p.q(".tilt"), "transform", `rotate(${p.props.roll / 3} 45 33) translate(${p.props.pitch / 9} 0)${p.shaking ? ` translate(${(Math.random() * 4 - 2).toFixed(1)} 0)` : ""}`);
        },
      };
    },
  },

  bmp180: {
    name: "Pressure sensor (BMP180)", group: "Sensors", i2c: true, pins: [["sda", "SDA"], ["scl", "SCL"]], fixed: "i2c", power: ["VCC", "GND"],
    defaults: { temp: 25, hpa: 1013.25 },
    about: "A barometer and thermometer on I2C at 0x77. Its 11 calibration values are at 0xAA-0xBF; write 0x2E (temperature) or 0x34 (pressure) to 0xF4, wait, and read 0xF6: the program works out °C and Pa with the datasheet's formulas. Use Adafruit_BMP085.",
    make(p) {
      const bmp = new BMP180(p);
      return {
        html: `<svg viewBox="0 0 80 60"><rect x="2" y="4" width="76" height="52" rx="4" fill="#5e2b97"/><rect x="28" y="18" width="24" height="24" rx="3" fill="#c9ccd0"/><circle cx="40" cy="30" r="3" fill="#333"/><text x="40" y="52" font-size="6.5" fill="#fff" text-anchor="middle">BMP180</text></svg>`,
        init() {
          p.board.i2c(0x77, i2cDevice(bmp));
          slider(p, "temp", "Temperature", -10, 50, 0.5, (v) => `${v} °C`, () => {});
          slider(p, "hpa", "Pressure", 850, 1080, 0.25, (v) => `${v} hPa`, () => {});
          p.r = readout(p);
        },
        powerOn() { bmp.powerOn(); },
        frame() { text(p.r, `= ${Math.round(44330 * (1 - Math.pow(p.props.hpa / 1013.25, 0.1903)))} m above sea level`); },
      };
    },
  },

  rfid: {
    name: "RFID reader (RC522)", group: "Communication", wide: true,
    pins: [["ss", "SDA"], ["rst", "RST"], ["sck", "SCK", "spi"], ["mosi", "MOSI", "spi"], ["miso", "MISO", "spi"]], power: ["3V3", "GND"],
    props: { card1: ["Card 1 UID", ["A3 5F 1B 0C", "DE AD BE EF", "04 1C 77 92"]], card2: ["Card 2 UID", ["7E 12 9C 4D", "11 22 33 44", "B0 0B 13 37"]] }, defaults: { card1: "A3 5F 1B 0C", card2: "7E 12 9C 4D" },
    about: "An MFRC522 reader for 13.56 MHz MIFARE cards, on the SPI bus (SCK, MOSI, MISO) with its own chip select (SDA) and reset (RST) pins. Hold a card on it: the program finds it (REQA), reads its UID, and may log in to a sector with its key and read or write its 16-byte blocks. Use the MFRC522 library.",
    make(p) {
      const chip = new MFRC522(p);
      const uid = (s) => s.split(" ").map((x) => parseInt(x, 16));
      p.cards = [new Card(uid(p.props.card1), "Card 1"), new Card(uid(p.props.card2), "Card 2")];
      const put = (i) => { const c = p.cards[i]; c.state = "idle"; chip.card = c; };
      const take = () => { if (chip.card) chip.card.state = "idle"; chip.card = null; chip.crypto = false; };
      p.tap = (i, on) => (on ? put(i) : take());
      return {
        html: `<svg viewBox="0 0 150 70"><rect x="2" y="4" width="146" height="62" rx="4" fill="#1565c0"/><rect x="12" y="12" width="86" height="46" rx="6" fill="none" stroke="#e3f2fd" stroke-width="2.5"/>
          <rect x="18" y="18" width="74" height="34" rx="4" fill="none" stroke="#e3f2fd" stroke-width="1.5" opacity=".6"/><text x="55" y="38" font-size="7" fill="#e3f2fd" text-anchor="middle">RFID-RC522</text>
          <rect x="108" y="22" width="30" height="24" rx="2" fill="#222"/><circle class="act" cx="123" cy="14" r="3" fill="#ff1744" opacity=".2"/>
          <g class="card" opacity="0"><rect x="22" y="8" width="66" height="44" rx="5" fill="#fafafa" stroke="#999"/><text class="cn" x="55" y="34" font-size="8" fill="#555" text-anchor="middle"></text></g></svg>`,
        init() {
          p.board.spiAttach(chip);
          if (p.pins.ss) p.board.watch(p.pins.ss, (lv) => { if (lv) chip.end(); });
          if (p.pins.rst) p.board.watch(p.pins.rst, (lv) => { if (lv) chip.reset(); });
          p.cards.forEach((c, i) => holdButton(p, `Hold ${c.name} on it`, () => put(i), take));
          p.r = readout(p);
        },
        powerOn() { chip.reset(); chip.card = null; },
        reset() { chip.reset(); },
        frame() {
          const c = chip.card;
          set(p.q(".card"), "opacity", c ? "0.92" : "0");
          text(p.q(".cn"), c ? `${c.name}: ${c.uid.map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ")}` : "");
          set(p.q(".act"), "opacity", performance.now() - (p.flash || 0) < 150 ? "1" : "0.2");
          text(p.r, c ? `${c.name} on the reader` : "No card on the reader");
        },
      };
    },
  },

  ir: {
    name: "IR receiver + remote", group: "Communication", wide: true, pins: [["o", "OUT"]], power: ["5V", "GND"],
    about: "A VS1838B receiver: its OUT is HIGH, and goes LOW while it sees the remote's 38 kHz light. A key sends an NEC code: a 9 ms burst, a 4.5 ms gap, then 32 bits (address, its inverse, command, its inverse), and repeat codes while the key is held. Use the IRremote library.",
    make(p) {
      let held = null, timers = [];
      const at = (t, lv) => timers.push(p.board.at(t * US, () => p.board.drive(p.pins.o, lv)));
      /** One frame from now: the levels on OUT at their times (µs). */
      const frame = (cmd) => {
        let t = 1;
        const mark = (us) => { at(t, 0); t += us; at(t, 1); };
        mark(9000); t += 4500;
        const bytes = [0x00, 0xff, cmd, ~cmd & 0xff];
        for (const b of bytes) for (let i = 0; i < 8; i++) { mark(562); t += (b >> i) & 1 ? 1687 : 562; }
        mark(562);
      };
      const repeat = () => { let t = 1; at(t, 0); t += 9000; at(t, 1); t += 2250; at(t, 0); t += 562; at(t, 1); };
      const press = (cmd) => {
        if (!p.board.live) return;
        p.flash = performance.now();
        frame(cmd);
        held = setInterval(() => { if (!p.board.live) return; p.flash = performance.now(); repeat(); }, 108);
      };
      const release = () => { clearInterval(held); held = null; };
      return {
        html: `<div class="irpart"><svg viewBox="0 0 60 70"><rect x="10" y="20" width="40" height="40" rx="3" fill="#222"/><circle cx="30" cy="34" r="10" fill="#111" stroke="#444"/><circle class="act" cx="30" cy="34" r="4" fill="#d32f2f" opacity=".15"/>
          <path d="M22 60v8M30 60v8M38 60v8" stroke="#9aa0a6" stroke-width="2"/><text x="30" y="14" font-size="7" fill="currentColor" text-anchor="middle">VS1838B</text></svg>
          <div class="remote">${IR_KEYS.map(([k, c]) => `<button type="button" class="pbtn" data-c="${c}">${esc(k)}</button>`).join("")}</div></div>`,
        init() {
          p.board.drive(p.pins.o, 1);
          p.el.querySelectorAll(".remote button").forEach((b) => {
            b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(Number(b.dataset.c)); });
            b.addEventListener("pointerup", release);
            b.addEventListener("pointercancel", release);
          });
          p.key = () => press(0x0c);
          p.keyUp = release;
          p.send = (cmd, ms = 120) => { press(cmd); setTimeout(release, ms); };
        },
        detach() { release(); },
        reset() { release(); timers = []; p.board.drive(p.pins.o, 1); },
        frame() { set(p.q(".act"), "opacity", performance.now() - (p.flash || 0) < 120 ? "1" : "0.15"); },
      };
    },
  },
};
