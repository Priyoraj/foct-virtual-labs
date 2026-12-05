// FoCT Virtual Labs - IoT Lab: the display controllers the parts carry. An HD44780 (the 16x2 and 20x4 character LCDs,
// wired to pins or through a PCF8574 I2C backpack) and an SSD1306 (the 128x64 OLED on I2C). Each takes what the
// sketch sends, the way the chip does, and draws its screen on a canvas.

// The HD44780's character ROM (A00), 5x7 dots: five columns per character, bit 0 the top row. 0x20-0x7F, then a few
// of the upper half. 0x5C is the yen sign and 0x7E/0x7F are arrows on the real chip.
const ROM = "0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649552250 0005030000 001c224100 0041221c00 082a1c2a08 08083e0808 0050300000 0808080808 0060600000 2010080402 " +
  "3e5149453e 00427f4000 4261514946 2141454b31 1814127f10 2745454539 3c4a494930 0171090503 3649494936 064949291e 0036360000 0056360000 0008142241 1414141414 4122140800 0201510906 " +
  "324979413e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090101 3e41415132 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f0204027f 7f0408107f 3e4141413e " +
  "7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 7f2018207f 6314081463 0304780403 6151494543 007f414100 15167c1615 0041417f00 0402010204 4040404040 " +
  "0001020400 2054545478 7f48444438 3844444420 384444487f 3854545418 087e090102 081454543c 7f08040478 00447d4000 2040443d00 007f102844 00417f4000 7c04180478 7c08040478 3844444438 " +
  "7c14141408 081414187c 7c08040408 4854545420 043f444020 3c4040207c 1c2040201c 3c4030403c 4428102844 0c5050503c 4464544c44 0008364100 00007f0000 0041360800 08082a1c08 081c2a0808";
const GLYPH = new Map();
ROM.split(" ").forEach((h, i) => GLYPH.set(0x20 + i, [0, 2, 4, 6, 8].map((k) => parseInt(h.substr(k, 2), 16))));
GLYPH.set(0xa5, [0, 0, 8, 0, 0]);             // middle dot
GLYPH.set(0xdf, [7, 5, 7, 0, 0]);             // degree sign
GLYPH.set(0xe4, [0x7c, 0x20, 0x20, 0x1c, 0x20]); // micro
GLYPH.set(0xf4, [0x5c, 0x62, 0x02, 0x62, 0x5c]); // ohm
GLYPH.set(0xf7, [0x02, 0x3e, 0x02, 0x3e, 0x02]); // pi
/** The 8 rows of a character as 5-bit numbers (bit 4 = the left column). */
function rows(code, cgram) {
  if (code < 16) return cgram.slice((code & 7) * 8, (code & 7) * 8 + 8);
  if (code === 0xff) return [31, 31, 31, 31, 31, 31, 31, 31];
  const g = GLYPH.get(code) || [0, 0, 0, 0, 0];
  const out = [];
  for (let r = 0; r < 8; r++) { let v = 0; for (let c = 0; c < 5; c++) if (g[c] >> r & 1) v |= 16 >> c; out.push(v); }
  return out;
}

export class HD44780 {
  constructor(cols = 16, lines = 2) {
    this.cols = cols; this.lines = lines;
    this.powerOn();
  }
  powerOn() {
    this.ddram = new Uint8Array(128).fill(0x20);
    this.cgram = new Array(64).fill(0);
    this.ac = 0; this.toCg = false; this.inc = true; this.shiftOnWrite = false; this.shift = 0;
    this.on = false; this.cursor = false; this.blink = false; this.eight = true; this.twoLines = false;
    this.half = null;                // 4-bit mode: the high nibble, waiting for the low one
    this.dirty = true; this.backlight = true; this.writes = 0;
  }
  /** One transfer on the bus (E falling): in 8-bit mode a byte, in 4-bit mode a nibble (on D7-D4). */
  bus(rs, value) {
    if (this.eight) return this.exec(rs, value & 0xff);
    if (this.half == null) { this.half = value & 0xf0; return; }
    const v = this.half | ((value >> 4) & 0x0f);
    this.half = null;
    this.exec(rs, v);
  }
  exec(rs, v) {
    this.dirty = true;
    if (rs) {                                     // data
      this.writes++;
      if (this.toCg) { this.cgram[this.ac & 63] = v & 31; this.ac = (this.ac + (this.inc ? 1 : -1)) & 63; return; }
      this.ddram[this.ac & 127] = v;
      this.ac = this.next(this.ac, this.inc ? 1 : -1);
      if (this.shiftOnWrite) this.shift += this.inc ? -1 : 1;
      return;
    }
    if (v & 0x80) { this.toCg = false; this.ac = v & 0x7f; }
    else if (v & 0x40) { this.toCg = true; this.ac = v & 0x3f; }
    else if (v & 0x20) { this.eight = !!(v & 0x10); this.twoLines = !!(v & 0x08); }
    else if (v & 0x10) {                         // cursor or display shift
      const right = !!(v & 0x04);
      if (v & 0x08) this.shift += right ? 1 : -1;
      else this.ac = this.next(this.ac, right ? 1 : -1);
    } else if (v & 0x08) { this.on = !!(v & 4); this.cursor = !!(v & 2); this.blink = !!(v & 1); }
    else if (v & 0x04) { this.inc = !!(v & 2); this.shiftOnWrite = !!(v & 1); }
    else if (v & 0x02) { this.ac = 0; this.shift = 0; this.toCg = false; }
    else if (v & 0x01) { this.ddram.fill(0x20); this.ac = 0; this.shift = 0; this.inc = true; this.toCg = false; }
  }
  next(ac, d) {
    if (!this.twoLines) return (ac + d + 80) % 80;
    let line = ac >= 0x40 ? 1 : 0, pos = (ac & 0x3f) + d;
    if (pos > 39) { pos = 0; line ^= 1; } else if (pos < 0) { pos = 39; line ^= 1; }
    return line * 0x40 + pos;
  }
  /** The DDRAM address shown at row r, column c of the screen (-1: nothing there). Rows 3 and 4 of a 20x4 (or 16x4)
   *  display continue lines 1 and 2, as LiquidCrystal's row offsets 0x00, 0x40, cols, 0x40 + cols say. */
  addr(r, c) {
    if (!this.twoLines) return r ? -1 : (((c - this.shift) % 80) + 80) % 80;
    const base = [0x00, 0x40, this.cols, 0x40 + this.cols][r] ?? 0;
    return (base & 0x40) | ((((base & 0x3f) + c - this.shift) % 40) + 40) % 40;
  }
  text() {
    const out = [];
    for (let r = 0; r < this.lines; r++) {
      let s = "";
      for (let c = 0; c < this.cols; c++) {
        const a = this.addr(r, c), ch = a < 0 || !this.on ? 0x20 : this.ddram[a];
        s += ch >= 32 && ch < 127 ? String.fromCharCode(ch) : ch === 0xdf ? "°" : ch < 16 ? "▒" : "?";
      }
      out.push(s);
    }
    return out;
  }
  draw(canvas, now) {
    const cols = this.cols, lines = this.lines, dot = 3, gap = 0.6, cw = 5 * dot + 4 * gap, ch = 8 * dot + 7 * gap, sx = cw + 4, sy = ch + 6;
    const W = Math.round(cols * sx + 10), H = Math.round(lines * sy + 8);
    if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext("2d");
    const lit = this.backlight;
    g.fillStyle = lit ? "#8fd14f" : "#4f6b34";
    g.fillRect(0, 0, W, H);
    const on = this.on, blinkOn = Math.floor(now / 400) % 2 === 0;
    for (let r = 0; r < lines; r++) {
      for (let c = 0; c < cols; c++) {
        const a = this.addr(r, c);
        const rr = on && a >= 0 ? rows(this.ddram[a], this.cgram) : [0, 0, 0, 0, 0, 0, 0, 0];
        const here = on && !this.toCg && a === this.ac;
        const x0 = 6 + c * sx, y0 = 5 + r * sy;
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 5; x++) {
            let px = rr[y] >> (4 - x) & 1;
            if (here && this.blink && blinkOn) px = 1;
            if (here && this.cursor && y === 7) px = 1;
            g.fillStyle = px ? (lit ? "#1b2a10" : "#10190a") : (lit ? "rgba(40,70,20,.13)" : "rgba(0,0,0,.08)");
            g.fillRect(x0 + x * (dot + gap), y0 + y * (dot + gap), dot, dot);
          }
        }
      }
    }
    this.dirty = false;
  }
}

/** A PCF8574 I2C expander in front of an HD44780 (the usual "I2C LCD" backpack): P0 RS, P1 RW, P2 E, P3 backlight, P4-P7 D4-D7. */
export class Backpack {
  constructor(lcd) { this.lcd = lcd; this.last = 0; }
  write(v) {
    const was = this.last;
    this.last = v;
    this.lcd.backlight = !!(v & 8);
    this.lcd.dirty = true;
    if ((was & 4) && !(v & 4) && !(v & 2)) this.lcd.bus(v & 1, v & 0xf0);   // E falls: the LCD takes D7-D4
    return true;
  }
  read() { return this.last; }
}

const ARGS = { 0x81: 1, 0x20: 1, 0x21: 2, 0x22: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1, 0x8d: 1, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0xa3: 2 };

export class SSD1306 {
  constructor() { this.powerOn(); }
  powerOn() {
    this.ram = new Uint8Array(1024);
    this.on = false; this.invert = false; this.all = false; this.remap = false; this.scanDec = false; this.startLine = 0; this.contrast = 0x7f;
    this.mode = 2; this.col = 0; this.page = 0; this.c0 = 0; this.c1 = 127; this.p0 = 0; this.p1 = 7;
    this.cmd = null; this.args = []; this.ctrl = true; this.cont = false; this.dc = 0; this.dirty = true; this.frames = 0;
  }
  connect() { this.ctrl = true; return true; }
  stop() { this.ctrl = true; }
  read() { return this.on ? 0x03 : 0x43; }
  write(b) {
    if (this.ctrl) {                       // a control byte: Co and D/C#
      this.cont = !(b & 0x80); this.dc = b & 0x40 ? 1 : 0; this.ctrl = false;
      return true;
    }
    if (this.dc) this.data(b); else this.command(b);
    if (!this.cont) this.ctrl = true;
    return true;
  }
  data(b) {
    this.ram[(this.page & 7) * 128 + (this.col & 127)] = b;
    this.dirty = true;
    if (this.mode === 0) {                 // horizontal
      if (++this.col > this.c1) { this.col = this.c0; if (++this.page > this.p1) { this.page = this.p0; this.frames++; } }
    } else if (this.mode === 1) {          // vertical
      if (++this.page > this.p1) { this.page = this.p0; if (++this.col > this.c1) { this.col = this.c0; this.frames++; } }
    } else if (++this.col > 127) this.col = 0;
  }
  command(b) {
    if (this.cmd != null) {
      this.args.push(b);
      if (this.args.length < ARGS[this.cmd]) return;
      const [a, c] = this.args, k = this.cmd;
      this.cmd = null;
      if (k === 0x81) this.contrast = a;
      else if (k === 0x20) this.mode = a & 3;
      else if (k === 0x21) { this.c0 = a & 127; this.c1 = c & 127; this.col = this.c0; }
      else if (k === 0x22) { this.p0 = a & 7; this.p1 = c & 7; this.page = this.p0; }
      this.dirty = true;
      return;
    }
    if (ARGS[b]) { this.cmd = b; this.args = []; return; }
    if (b <= 0x0f) this.col = (this.col & 0xf0) | b;
    else if (b <= 0x1f) this.col = (this.col & 0x0f) | ((b & 0x0f) << 4);
    else if (b >= 0x40 && b <= 0x7f) this.startLine = b & 63;
    else if (b === 0xa0 || b === 0xa1) this.remap = b === 0xa1;
    else if (b === 0xa4 || b === 0xa5) this.all = b === 0xa5;
    else if (b === 0xa6 || b === 0xa7) this.invert = b === 0xa7;
    else if (b === 0xae || b === 0xaf) this.on = b === 0xaf;
    else if (b >= 0xb0 && b <= 0xb7) this.page = b & 7;
    else if (b === 0xc0 || b === 0xc8) this.scanDec = b === 0xc8;
    this.dirty = true;
  }
  pixel(x, y) {
    const col = this.remap ? x : 127 - x;
    const row = ((this.scanDec ? y : 63 - y) + this.startLine) & 63;
    return this.ram[(row >> 3) * 128 + col] >> (row & 7) & 1;
  }
  draw(canvas) {
    if (canvas.width !== 128) { canvas.width = 128; canvas.height = 64; }
    const g = canvas.getContext("2d"), img = g.createImageData(128, 64), d = img.data;
    const k = 0.55 + 0.45 * (this.contrast / 255);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        let px = this.on && (this.all || this.pixel(x, y));
        if (this.on && this.invert) px = !px;
        const i = (y * 128 + x) * 4;
        d[i] = px ? 150 * k : 8; d[i + 1] = px ? 220 * k : 10; d[i + 2] = px ? 255 * k : 16; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    this.dirty = false;
  }
}
