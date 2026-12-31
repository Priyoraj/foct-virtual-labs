// The functions of graphics.h (Turbo C's BGI) for a running C or C++ program: drawing on a picture in memory, in the
// program's worker. What changed goes to the page (../graphics.js), which shows it and sends keys and the mouse back.
//
// A pixel is a number: 0 the background, 1 to 15 a colour of the palette, TRUE_BLACK, or RGB | a colour from COLOR(r, g, b).
import { FONT8 } from "./font8x8.js";

const RGB = 0x2000000, TRUE_BLACK = 0x100;
const VGA16 = [0x000000, 0xaa0000, 0x00aa00, 0xaaaa00, 0x0000aa, 0xaa00aa, 0x0055aa, 0xaaaaaa,        // blue-green-red
  0x555555, 0xff5555, 0x55ff55, 0xffff55, 0x5555ff, 0xff55ff, 0x55ffff, 0xffffff];
const EGA_NUMBERS = [0, 1, 2, 3, 4, 5, 20, 7, 56, 57, 58, 59, 60, 61, 62, 63];
const LINES = [0xffff, 0xcccc, 0xf878, 0xf8f8];                        // solid, dotted, centre, dashed
const FILLS = [
  [0, 0, 0, 0, 0, 0, 0, 0], [255, 255, 255, 255, 255, 255, 255, 255], [0xff, 0xff, 0, 0, 0xff, 0xff, 0, 0],
  [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80], [0xe0, 0xc1, 0x83, 0x07, 0x0e, 0x1c, 0x38, 0x70],
  [0xf0, 0x78, 0x3c, 0x1e, 0x0f, 0x87, 0xc3, 0xe1], [0xa5, 0xd2, 0x69, 0xb4, 0x5a, 0x2d, 0x96, 0x4b],
  [0xff, 0x88, 0x88, 0x88, 0xff, 0x88, 0x88, 0x88], [0x81, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x81],
  [0xcc, 0x33, 0xcc, 0x33, 0xcc, 0x33, 0xcc, 0x33], [0x80, 0, 0x08, 0, 0x80, 0, 0x08, 0], [0x88, 0, 0x22, 0, 0x88, 0, 0x22, 0],
];
// Turbo C's drawn fonts (1 to 10): a font of the PC that looks like each one, and the heights in pixels of sizes 1 to 10
const FACES = [null, 'Georgia, "Times New Roman", serif', 'Arial, "Segoe UI", sans-serif', "Arial, sans-serif",
  '"Old English Text MT", "UnifrakturCook", "Lucida Blackletter", Georgia, serif', '"Segoe Script", "Brush Script MT", "Comic Sans MS", cursive',
  '"Segoe UI Light", "Segoe UI", Arial, sans-serif', 'italic Georgia, "Times New Roman", serif', '"Times New Roman", Georgia, serif',
  '"Segoe UI Black", Verdana, sans-serif', "bold Arial, sans-serif"];
const BIG = [18, 20, 23, 31, 41, 51, 62, 77, 93, 124], SMALL = [7, 8, 9, 11, 13, 15, 18, 22, 27, 36];
const MODES = {                                                        // driver -> its modes: width, height, colours
  1: [[320, 200, 3], [320, 200, 3], [320, 200, 3], [320, 200, 3], [640, 200, 1]],
  2: [[320, 200, 3], [320, 200, 3], [320, 200, 3], [320, 200, 3], [640, 200, 1], [640, 480, 1]],
  3: [[640, 200, 15], [640, 350, 15]], 4: [[640, 200, 15], [640, 350, 3]], 5: [[640, 350, 3]],
  6: [[640, 480, 15], [1024, 768, 15]], 7: [[720, 348, 1]], 8: [[320, 200, 3], [320, 200, 3], [320, 200, 3], [320, 200, 3], [640, 200, 1], [640, 400, 1]],
  9: [[640, 200, 15], [640, 350, 15], [640, 480, 15]], 10: [[720, 350, 1]],
};
const CGA = [[0, 10, 12, 14], [0, 11, 13, 15], [0, 2, 4, 6], [0, 3, 5, 7]];
const PAGES = 4;
const WAITS = ["getch", "kbhit", "mousex", "mousey", "ismouseclick", "foct_getmouseclick"];

export class GraphicsError extends Error {}

/** Keys and mouse from the page: messages (JSPI), or a shared ring (secure mode: the worker never returns to them). */
class Input {
  constructor(ring) {
    this.ring = ring ? new Int32Array(ring) : null;
    this.seen = 0;
    this.keys = [];
    this.clicks = new Map();                       // kind -> [[x, y], ...]
    this.x = this.y = this.buttons = 0;
    this.wake = null;
  }

  add(kind, a, b, c) {
    if (kind === 0) this.keys.push(a);
    else {
      this.x = a;
      this.y = b;
      this.buttons = c;
      if (kind !== 512) {
        if (!this.clicks.has(kind)) this.clicks.set(kind, []);
        this.clicks.get(kind).push([a, b]);
      }
    }
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }

  sync() {
    const r = this.ring;
    if (!r) return;
    const now = Atomics.load(r, 0), room = (r.length - 4) / 4;
    if (now - this.seen > room) this.seen = now - room;
    for (; this.seen < now; this.seen++) {
      const i = 4 + (this.seen % room) * 4;
      this.add(r[i], r[i + 1], r[i + 2], r[i + 3]);
    }
  }
}

export class Graphics {
  /** post(message, transfer), jspi: whether the program can be suspended, ring: SharedArrayBuffer or null,
   *  memory(): the program's memory, note(text): a line for the output */
  constructor({ post, jspi, ring, memory, note }) {
    Object.assign(this, { post, jspi, memory, note });
    this.input = new Input(ring);
    this.on = false;
    this.error = 0;
    this.shown = this.turned = 0;
    this.y0 = Infinity;
    this.y1 = -1;
    this.calls = 0;
  }

  // ---------------------------------------------------------------- the screen
  open(width, height, colours, { turbo = false, title = "" } = {}) {
    this.w = width;
    this.h = height;
    this.colours = colours;
    this.turbo = turbo;                 // Turbo C: colour 0 is the background, whatever colour that has
    this.aspect = (width / height) / (4 / 3);                          // pixels of 640 x 200 are higher than wide
    if (height === 480 || height === 768 || !turbo) this.aspect = 1;
    this.pages = Array.from({ length: PAGES }, () => null);
    this.pages[0] = new Int32Array(width * height);
    this.active = this.visual = 0;
    this.on = true;
    this.defaults();
    this.post({ type: "gfx", op: "open", width, height, aspect: this.aspect, title });
    this.all();
    this.flush(true);
  }

  defaults() {
    this.pen = this.colours;
    this.bk = 0;
    this.attr = [...EGA_NUMBERS];
    this.dac = Array.from({ length: 64 }, (_, i) => ((i & 1 ? 0xaa : 0) + (i & 8 ? 0x55 : 0)) << 16
      | ((i & 2 ? 0xaa : 0) + (i & 16 ? 0x55 : 0)) << 8 | ((i & 4 ? 0xaa : 0) + (i & 32 ? 0x55 : 0)));
    this.recolour();
    this.view = [0, 0, this.w - 1, this.h - 1];
    this.clip = 1;
    this.x = this.y = 0;
    this.fill = { pattern: 1, colour: this.colours, bits: FILLS[1] };
    this.userFill = FILLS[1];
    this.style = { kind: 0, bits: 0xffff, thick: 1, user: 0xffff };
    this.mode = 0;                      // of lines: COPY_PUT or XOR_PUT
    this.text = { font: 0, dir: 0, size: 1, horiz: 0, vert: 2 };
    this.user = [1, 1, 1, 1];
    this.last = { x: 0, y: 0, xs: 0, ys: 0, xe: 0, ye: 0 };
  }

  /** The colours of the 16 numbers, as the page's canvas wants them. */
  recolour() {
    this.table = new Uint32Array(16);
    for (let i = 0; i < 16; i++) this.table[i] = 0xff000000 | this.dac[this.attr[i] & 63];
    const bk = this.bk & RGB ? this.bk & 0xffffff : this.bk ? this.table[this.bk & 15] & 0xffffff : this.dac[this.attr[0] & 63];
    this.table[0] = 0xff000000 | bk;
  }

  rgb(v) {
    return v & RGB ? v & 0xffffff : v === TRUE_BLACK ? 0 : this.table[v & 15] & 0xffffff;
  }

  need() {
    if (!this.on) throw new GraphicsError('BGI Error: Graphics not initialized (use "initgraph")');
  }

  all() {
    this.y0 = 0;
    this.y1 = this.h - 1;
  }

  /** Send what changed to the page. Without force only when the last time is long ago: a program that draws, waits a
   *  little and draws again shows whole pictures, not half of them. */
  flush(force = false, gap = 100) {
    if (!this.w || this.y1 < this.y0) return;
    const now = performance.now();
    if (!force && now - this.shown < gap) return;
    this.shown = now;
    const { w, y0, table } = this, y1 = Math.min(this.y1, this.h - 1), page = this.pages[this.visual], out = new Uint32Array(w * (y1 - y0 + 1));
    this.y0 = Infinity;
    this.y1 = -1;
    if (page) {
      for (let i = y0 * w, k = 0; k < out.length; i++, k++) {
        const v = page[i];
        out[k] = v < 16 ? table[v] : v === TRUE_BLACK ? 0xff000000 : 0xff000000 | v & 0xffffff;
      }
    } else out.fill(table[0]);
    this.post({ type: "gfx", op: "frame", y: y0, width: w, data: new Uint8ClampedArray(out.buffer) }, [out.buffer]);
  }

  /** Before the program sleeps: a longer pause always shows the picture, a short one every now and then. */
  beforeSleep(ms) {
    if (this.w) this.flush(ms >= 12, 15);
  }

  page() {
    return this.pages[this.active] ||= new Int32Array(this.w * this.h);
  }

  /** What a drawing function works with: the picture, the part of it that may change, and where (0, 0) is. */
  start() {
    this.need();
    if (!(++this.calls & 31)) this.flush();
    this.px = this.page();
    const v = this.view, c = this.clip;
    this.cx0 = c ? Math.max(0, v[0]) : 0;
    this.cy0 = c ? Math.max(0, v[1]) : 0;
    this.cx1 = c ? Math.min(this.w - 1, v[2]) : this.w - 1;
    this.cy1 = c ? Math.min(this.h - 1, v[3]) : this.h - 1;
    this.seen = this.active === this.visual;
  }

  touch(y0, y1) {
    if (!this.seen) return;
    if (y0 < this.y0) this.y0 = Math.max(0, y0);
    if (y1 > this.y1) this.y1 = y1;
  }

  plot(x, y, v) {
    if (x < this.cx0 || x > this.cx1 || y < this.cy0 || y > this.cy1) return;
    this.px[y * this.w + x] = v;
    if (this.seen) {
      if (y < this.y0) this.y0 = y;
      if (y > this.y1) this.y1 = y;
    }
  }

  /** The pixel that stands for a colour of the program. */
  ink(c) {
    if (c & RGB) return RGB | c & 0xffffff;
    c &= 15;
    if (c > this.colours) c &= this.colours;
    return c || (this.turbo ? 0 : TRUE_BLACK);
  }

  combine(d, s, op) {
    if (!op) return s;
    if (d === TRUE_BLACK) d = 0;
    if (s === TRUE_BLACK) s = 0;
    const rgb = (d | s) & RGB, a = rgb ? this.rgb(d) : d, b = rgb ? this.rgb(s) : s, all = rgb ? 0xffffff : 15;
    return (op === 1 ? a ^ b : op === 2 ? a | b : op === 3 ? a & b : ~b & all) | rgb;
  }

  // ---------------------------------------------------------------- lines
  stroke(x1, y1, x2, y2, v = this.ink(this.pen)) {
    const far = 6000;
    if (Math.max(Math.abs(x1), Math.abs(y1), Math.abs(x2), Math.abs(y2)) > far) {      // a very long line: the part near the screen
      let t0 = 0, t1 = 1;
      const dx = x2 - x1, dy = y2 - y1;
      for (const [p, q] of [[-dx, x1 + far], [dx, far - x1], [-dy, y1 + far], [dy, far - y1]]) {
        if (p === 0) { if (q < 0) return; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
      }
      if (t0 > t1) return;
      [x1, y1, x2, y2] = [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy].map(Math.round);
    }
    const dx = Math.abs(x2 - x1), dy = -Math.abs(y2 - y1), sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1, wide = dx >= -dy;
    const { bits, thick } = this.style, from = -(thick >> 1), to = from + thick - 1, op = this.mode;
    for (let e = dx + dy, n = 0; ; n++) {
      if (bits === 0xffff || bits >> (15 - (n & 15)) & 1) {
        for (let k = from; k <= to; k++) {
          const x = wide ? x1 : x1 + k, y = wide ? y1 + k : y1;
          if (op) { if (x >= this.cx0 && x <= this.cx1 && y >= this.cy0 && y <= this.cy1) this.plot(x, y, this.combine(this.px[y * this.w + x], v, op)); } else this.plot(x, y, v);
        }
      }
      if (x1 === x2 && y1 === y2) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x1 += sx; }
      if (e2 <= dx) { e += dx; y1 += sy; }
    }
  }

  solid(fn) {                                    // circles are never dotted, but they can be thick
    const { bits } = this.style;
    this.style.bits = 0xffff;
    fn();
    this.style.bits = bits;
  }

  // ---------------------------------------------------------------- circles
  /** Half the width of an ellipse at the height dy above its middle, or -1. */
  half(rx, ry, dy) {
    if (Math.abs(dy) > ry) return -1;
    return ry === 0 ? rx : Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 0.45) * (ry + 0.45)))) + 0.5);
  }

  range(from, to) {
    const span = to - from;
    if (span >= 360 || span <= -360) return null;                      // all round
    const a = ((from % 360) + 360) % 360, b = ((to % 360) + 360) % 360;
    if (a === b) return span === 0 ? [a, a] : null;
    return a < b ? [a, b] : [a, b + 360];
  }

  inRange(r, dx, dy, rx, ry) {
    if (!r) return true;
    let t = Math.atan2(-dy / (ry || 1), dx / (rx || 1)) * 180 / Math.PI;
    if (t < 0) t += 360;
    const slack = 28 / Math.max(rx, ry, 1);
    return t >= r[0] - slack && t <= r[1] + slack || t + 360 >= r[0] - slack && t + 360 <= r[1] + slack;
  }

  curve(cx, cy, r, rx, ry, v = this.ink(this.pen)) {
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx > 20000 || ry > 20000) return;
    const { thick } = this.style, put = (dx, dy) => { if (this.inRange(r, dx, dy, rx, ry)) this.plot(cx + dx, cy + dy, v); };
    if (thick > 1) {
      const a = thick >> 1, b = thick - 1 - a;
      for (let dy = -ry - b; dy <= ry + b; dy++) {
        const out = this.half(rx + b, ry + b, dy), inner = this.half(rx - a - 1, ry - a - 1, dy);
        for (let dx = inner + 1; dx <= out; dx++) { put(dx, dy); if (dx) put(-dx, dy); }
      }
      return;
    }
    if (!rx || !ry) {                                                  // flat: a line
      for (let d = -Math.max(rx, ry); d <= Math.max(rx, ry); d++) put(rx ? d : 0, ry ? d : 0);
      return;
    }
    // the midpoint algorithm, for a quarter of the ellipse
    const a2 = rx * rx, b2 = ry * ry, four = (dx, dy) => { put(dx, dy); if (dx) put(-dx, dy); if (dy) { put(dx, -dy); if (dx) put(-dx, -dy); } };
    let x = 0, y = ry, d = b2 - a2 * ry + a2 / 4;
    while (b2 * x < a2 * y) {
      four(x, y);
      if (d < 0) d += b2 * (2 * x + 3); else { d += b2 * (2 * x + 3) + a2 * (2 - 2 * y); y--; }
      x++;
    }
    d = b2 * (x + 0.5) * (x + 0.5) + a2 * (y - 1) * (y - 1) - a2 * b2;
    while (y >= 0) {
      four(x, y);
      if (d > 0) d += a2 * (3 - 2 * y); else { d += b2 * (2 * x + 2) + a2 * (3 - 2 * y); x++; }
      y--;
    }
  }

  arcEnds(cx, cy, from, to, rx, ry) {
    const at = (t) => [Math.round(rx * Math.cos(t * Math.PI / 180)), -Math.round(ry * Math.sin(t * Math.PI / 180))];
    const [ax, ay] = at(from), [bx, by] = at(to);
    this.last = { x: cx, y: cy, xs: cx + ax, ys: cy + ay, xe: cx + bx, ye: cy + by };
    return this.last;
  }

  // ---------------------------------------------------------------- filling
  /** A line of the fill pattern, from x0 to x1. */
  span(x0, x1, y, fg, bits) {
    if (y < this.cy0 || y > this.cy1) return;
    x0 = Math.max(x0, this.cx0);
    x1 = Math.min(x1, this.cx1);
    if (x0 > x1) return;
    const row = bits[y & 7], at = y * this.w;
    if (row === 255) this.px.fill(fg, at + x0, at + x1 + 1);
    else for (let x = x0; x <= x1; x++) this.px[at + x] = row >> (7 - (x & 7)) & 1 ? fg : 0;
    this.touch(y, y);
  }

  fillEllipse(cx, cy, rx, ry, r) {
    const fg = this.ink(this.fill.colour), { bits } = this.fill;
    for (let dy = -ry; dy <= ry; dy++) {
      const n = this.half(rx, ry, dy);
      if (!r) { this.span(cx - n, cx + n, cy + dy, fg, bits); continue; }
      let from = null;
      for (let dx = -n; dx <= n + 1; dx++) {
        const inside = dx <= n && this.within(r, dx, dy, rx, ry);
        if (inside && from === null) from = dx;
        if (!inside && from !== null) { this.span(cx + from, cx + dx - 1, cy + dy, fg, bits); from = null; }
      }
    }
  }

  within(r, dx, dy, rx, ry) {
    let t = Math.atan2(-dy / (ry || 1), dx / (rx || 1)) * 180 / Math.PI;
    if (t < 0) t += 360;
    return t >= r[0] && t <= r[1] || t + 360 >= r[0] && t + 360 <= r[1];
  }

  slice(x, y, from, to, rx, ry) {
    this.start();
    const [ox, oy] = this.view, r = this.range(from, to);
    this.fillEllipse(x + ox, y + oy, rx, ry, r);
    this.curve(x + ox, y + oy, r, rx, ry);
    const e = this.arcEnds(x, y, from, to, rx, ry);
    if (r) this.solid(() => { this.stroke(x + ox, y + oy, e.xs + ox, e.ys + oy); this.stroke(x + ox, y + oy, e.xe + ox, e.ye + oy); });
  }

  points(n, ptr) {
    const [ox, oy] = this.view, d = this.view32(ptr, Math.max(0, n) * 2), out = [];
    for (let i = 0; i < n; i++) out.push([d[2 * i] + ox, d[2 * i + 1] + oy]);
    return out;
  }

  view32(ptr, count) {
    return Int32Array.from({ length: Math.min(count, 1 << 20) }, (_, i) => this.data.getInt32(ptr + 4 * i, true));
  }

  fillPolygon(pts) {
    const fg = this.ink(this.fill.colour), { bits } = this.fill, ys = pts.map((p) => p[1]);
    const from = Math.max(this.cy0, Math.min(...ys)), to = Math.min(this.cy1, Math.max(...ys));
    for (let y = from; y <= to; y++) {
      const xs = [];
      pts.forEach(([ax, ay], i) => {
        const [bx, by] = pts[(i + 1) % pts.length];
        if (ay === by) return;
        if (y >= Math.min(ay, by) && y < Math.max(ay, by)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
      });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) this.span(Math.ceil(xs[i]), Math.floor(xs[i + 1]), y, fg, bits);
    }
  }

  flood(x, y, border) {
    const stop = this.ink(border), fg = this.ink(this.fill.colour), { bits } = this.fill, { w, cx0, cx1, cy0, cy1, px } = this;
    if (x < cx0 || x > cx1 || y < cy0 || y > cy1) return;
    const same = (v) => v === stop || (stop === TRUE_BLACK && v === 0 && this.rgb(0) === 0);
    const done = new Uint8Array(w * this.h), stack = [[x, y]], open = (at) => !done[at] && !same(px[at]);
    while (stack.length) {
      const [sx, sy] = stack.pop();
      const row = sy * w;
      if (!open(row + sx)) continue;
      let a = sx, b = sx;
      while (a > cx0 && open(row + a - 1)) a--;
      while (b < cx1 && open(row + b + 1)) b++;
      done.fill(1, row + a, row + b + 1);
      for (const ny of [sy - 1, sy + 1]) {
        if (ny < cy0 || ny > cy1) continue;
        let run = false;
        for (let i = a; i <= b; i++) {
          const o = open(ny * w + i);
          if (o && !run) stack.push([i, ny]);
          run = o;
        }
      }
      this.span(a, b, sy, fg, bits);
    }
  }

  // ---------------------------------------------------------------- text
  string(ptr) {
    const u8 = new Uint8Array(this.memory().buffer);
    let end = ptr;
    while (u8[end]) end++;
    return u8.slice(ptr, end);
  }

  face() {
    const t = this.text, sizes = t.font === 2 ? SMALL : BIG, [mx, dx, my, dy] = this.user;
    const h = t.size ? sizes[Math.min(10, Math.max(1, t.size)) - 1] : sizes[3] * my / (dy || 1);
    const wide = t.size ? 1 : (mx / (dx || 1)) / ((my / (dy || 1)) || 1);
    const [, style, family] = /^(italic |bold )?(.*)$/.exec(FACES[t.font] || FACES[3]);
    return { h: Math.max(4, h), wide, font: `${style || ""}${Math.max(4, h * 0.86)}px ${family}` };
  }

  brush() {
    if (this.canvas === undefined) {
      try { this.canvas = new OffscreenCanvas(8, 8).getContext("2d", { willReadFrequently: true }); } catch { this.canvas = null; }
    }
    return this.canvas;
  }

  /** The size of a text without its direction. */
  measure(bytes) {
    const t = this.text;
    if (!t.font || !this.brush()) { const k = this.block(); return [8 * k * bytes.length, 8 * k]; }
    const f = this.face();
    this.canvas.font = f.font;
    return [Math.round(this.canvas.measureText(latin(bytes)).width * f.wide), Math.round(f.h)];
  }

  block() {
    const t = this.text;
    return t.font ? Math.max(1, Math.round(this.face().h / 10)) : Math.min(10, Math.max(1, t.size));
  }

  write(x, y, bytes) {
    const t = this.text, [ox, oy] = this.view, [w, h] = this.measure(bytes), v = this.ink(this.pen), up = t.dir === 1;
    const across = up ? h : w, down = up ? w : h;
    x += ox - (t.horiz === 1 ? across >> 1 : t.horiz === 2 ? across : 0);
    y += oy - (t.vert === 1 ? down >> 1 : t.vert === 0 ? down : 0);
    const dot = up ? (i, j) => this.plot(x + j, y + down - 1 - i, v) : (i, j) => this.plot(x + i, y + j, v);
    if (t.font && this.canvas) {
      if (!w || w > 8192) return;
      const f = this.face(), c = this.canvas;
      c.canvas.width = w + 4;
      c.canvas.height = h + 4;
      c.font = f.font;
      c.textBaseline = "alphabetic";
      c.setTransform(f.wide, 0, 0, 1, 0, 0);
      c.fillText(latin(bytes), 0, h * 0.78);
      const px = c.getImageData(0, 0, w + 4, h + 4).data;
      for (let j = 0; j < h + 4; j++) for (let i = 0; i < w + 4; i++) if (px[4 * (j * (w + 4) + i) + 3] > 100) dot(i, j);
      return;
    }
    const k = this.block();
    bytes.forEach((ch, n) => {
      for (let r = 0; r < 8; r++) {
        const row = FONT8[ch * 8 + r];
        for (let b = 0; b < 8; b++) {
          if (!(row & 128 >> b)) continue;
          for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) dot((8 * n + b) * k + i, r * k + j);
        }
      }
    });
  }

  // ---------------------------------------------------------------- waiting
  /** Lets messages from the page in, when the program asks for keys or the mouse again and again without a pause. */
  peek(value) {
    this.input.sync();
    const now = performance.now();
    if (!this.on) return value();
    this.flush(false, 15);
    if (!this.jspi || now - this.turned < 8) return value();
    this.turned = now;
    return new Promise((resolve) => setTimeout(() => resolve(value()), 0));
  }

  getch() {
    if (!this.on) return -2;                                           // no picture: getch() reads from the output panel
    const { input } = this;
    input.sync();
    if (input.keys.length) return input.keys.shift();
    this.flush(true);
    if (!this.jspi && !input.ring) return 13;                          // an old browser: the picture stays after the program
    this.post({ type: "gfx", op: "wait", on: true });
    const got = () => { this.post({ type: "gfx", op: "wait", on: false }); return input.keys.shift(); };
    if (input.ring) {
      while (!input.keys.length) { Atomics.wait(input.ring, 0, input.seen); input.sync(); }
      return got();
    }
    return new Promise((resolve) => {
      const look = () => { if (input.keys.length) resolve(got()); else input.wake = look; };
      look();
    });
  }

  kbhit() {
    return this.on ? this.peek(() => (this.input.keys.length ? 1 : 0)) : 0;
  }

  /** int86(): INT 33H, the mouse of DOS programs. AX is the function: 0 is there a mouse, 3 where it is, 4 put it there. */
  int86(number, input, output) {
    const regs = Array.from({ length: 8 }, (_, i) => this.data.getUint16(input + 2 * i, true)), i = this.input;
    const back = () => { regs.forEach((v, n) => this.data.setUint16(output + 2 * n, v, true)); return regs[0]; };
    if (number !== 0x33) return back();
    const [ax] = regs;
    if (ax === 0) [regs[0], regs[1]] = [0xffff, 2];
    if (ax === 4) [i.x, i.y] = [regs[2], regs[3]];
    if (ax !== 3) return back();
    return this.peek(() => { [regs[1], regs[2], regs[3]] = [i.buttons, Math.max(0, i.x), Math.max(0, i.y)]; return back(); });
  }

  sound(frequency) {
    this.post({ type: "gfx", op: "sound", frequency });
  }

  /** The program has ended: the picture stays. */
  end() {
    if (this.w) this.flush(true);
    this.post({ type: "gfx", op: "end" });
  }

  get data() {
    return new DataView(this.memory().buffer);
  }

  ints(ptr, ...values) {
    if (ptr) values.forEach((v, i) => this.data.setInt32(ptr + 4 * i, v, true));
  }

  // ---------------------------------------------------------------- what the program calls
  imports() {
    const g = this;
    const at = (fn) => (...a) => { g.start(); return fn(g.view[0], g.view[1], ...a); };        // drawing: (0, 0) of the viewport first
    const ready = (fn) => (...a) => { g.need(); return fn(...a); };
    const setMode = (driver, mode, turbo) => {
      const list = MODES[driver], m = list[mode] ? mode : list.length - 1, [w, h, colours] = list[m];
      Object.assign(g, { driver, gmode: m });
      g.open(w, h, colours, { turbo });
      if (colours === 3) { CGA[m & 3].forEach((c, i) => { g.attr[i] = EGA_NUMBERS[c]; }); g.recolour(); }
      if (colours === 1) { g.attr[1] = 63; g.recolour(); }
      return m;
    };
    const f = {
      initgraph(gd, gm, path) {
        const d = g.data, driver = d.getInt32(gd, true) || 9, mode = d.getInt32(gd, true) === 0 ? 2 : d.getInt32(gm, true);
        if (!MODES[driver]) { g.error = -4; d.setInt32(gd, -4, true); return; }
        g.error = 0;
        const m = setMode(driver, mode, path !== 0 && g.string(path).length > 0);
        g.ints(gd, driver);
        g.ints(gm, m);
      },
      closegraph() { if (g.on) { g.flush(true); g.on = false; g.post({ type: "gfx", op: "close" }); } },
      restorecrtmode() { if (g.on) g.flush(true); },
      detectgraph(gd, gm) { g.ints(gd, 9); g.ints(gm, 2); },
      graphresult() { const e = g.error; g.error = 0; return e; },
      graphdefaults: ready(() => { g.defaults(); g.all(); }),
      setgraphmode: ready((mode) => { setMode(g.driver || 9, mode, g.turbo); }),
      getgraphmode: ready(() => g.gmode || 0),
      getmaxmode: ready(() => MODES[g.driver || 9].length - 1),
      getmoderange(driver, lo, hi) { const list = MODES[driver === -1 ? g.driver : driver]; g.ints(lo, list ? 0 : -1); g.ints(hi, list ? list.length - 1 : -1); },
      getmaxx: ready(() => g.w - 1), getmaxy: ready(() => g.h - 1), getmaxcolor: ready(() => g.colours),
      getx: ready(() => g.x), gety: ready(() => g.y),
      cleardevice: ready(() => { g.start(); g.px.fill(0); g.touch(0, g.h - 1); g.x = g.y = 0; }),
      clearviewport: at((ox, oy) => {
        const x1 = Math.min(g.w - 1, g.view[2]);
        for (let y = Math.max(0, oy); y <= Math.min(g.h - 1, g.view[3]); y++) if (x1 >= Math.max(0, ox)) g.px.fill(0, y * g.w + Math.max(0, ox), y * g.w + x1 + 1);
        g.touch(oy, Math.min(g.h - 1, g.view[3]));
        g.x = g.y = 0;
      }),
      moveto: ready((x, y) => { g.x = x; g.y = y; }), moverel: ready((x, y) => { g.x += x; g.y += y; }),
      line: at((ox, oy, a, b, c, d) => g.stroke(a + ox, b + oy, c + ox, d + oy)),
      lineto: at((ox, oy, x, y) => { g.stroke(g.x + ox, g.y + oy, x + ox, y + oy); g.x = x; g.y = y; }),
      linerel: at((ox, oy, dx, dy) => { g.stroke(g.x + ox, g.y + oy, g.x + dx + ox, g.y + dy + oy); g.x += dx; g.y += dy; }),
      rectangle: at((ox, oy, l, t, r, b) => {
        [l, t, r, b] = [l + ox, t + oy, r + ox, b + oy];
        g.stroke(l, t, r, t); g.stroke(r, t, r, b); g.stroke(r, b, l, b); g.stroke(l, b, l, t);
      }),
      bar: at((ox, oy, l, t, r, b) => {
        const fg = g.ink(g.fill.colour);
        for (let y = Math.max(g.cy0, Math.min(t, b) + oy); y <= Math.min(g.cy1, Math.max(t, b) + oy); y++) g.span(Math.min(l, r) + ox, Math.max(l, r) + ox, y, fg, g.fill.bits);
      }),
      bar3d(l, t, r, b, depth, top) {
        f.bar(l, t, r, b);
        f.rectangle(l, t, r, b);
        const up = Math.round(depth * 3 / 4), [ox, oy] = g.view;
        if (!depth) return;
        g.stroke(r + ox, b + oy, r + depth + ox, b - up + oy);
        g.stroke(r + depth + ox, b - up + oy, r + depth + ox, t - up + oy);
        if (!top) return;
        g.stroke(l + ox, t + oy, l + depth + ox, t - up + oy);
        g.stroke(l + depth + ox, t - up + oy, r + depth + ox, t - up + oy);
        g.stroke(r + ox, t + oy, r + depth + ox, t - up + oy);
      },
      circle: at((ox, oy, x, y, r) => { g.curve(x + ox, y + oy, null, r, Math.round(r / g.aspect)); g.arcEnds(x, y, 0, 360, r, Math.round(r / g.aspect)); }),
      arc(x, y, from, to, r) { f.ellipse(x, y, from, to, r, Math.round(r / (g.aspect || 1))); },
      ellipse: at((ox, oy, x, y, from, to, rx, ry) => { g.curve(x + ox, y + oy, g.range(from, to), rx, ry); g.arcEnds(x, y, from, to, rx, ry); }),
      fillellipse: at((ox, oy, x, y, rx, ry) => { rx = Math.abs(rx); ry = Math.abs(ry); g.fillEllipse(x + ox, y + oy, rx, ry, null); g.curve(x + ox, y + oy, null, rx, ry); }),
      pieslice(x, y, from, to, r) { g.slice(x, y, from, to, Math.abs(r), Math.round(Math.abs(r) / (g.aspect || 1))); },
      sector(x, y, from, to, rx, ry) { g.slice(x, y, from, to, Math.abs(rx), Math.abs(ry)); },
      drawpoly: at((ox, oy, n, ptr) => { const p = g.points(n, ptr); for (let i = 1; i < p.length; i++) g.stroke(...p[i - 1], ...p[i]); }),
      fillpoly: at((ox, oy, n, ptr) => {
        const p = g.points(n, ptr);
        if (!p.length) return;
        g.fillPolygon(p);
        p.forEach((q, i) => g.stroke(...q, ...p[(i + 1) % p.length]));
      }),
      floodfill: at((ox, oy, x, y, border) => g.flood(x + ox, y + oy, border)),
      putpixel: at((ox, oy, x, y, c) => g.plot(x + ox, y + oy, g.ink(c))),
      getpixel: at((ox, oy, x, y) => {
        x += ox; y += oy;
        const v = x < 0 || y < 0 || x >= g.w || y >= g.h ? 0 : g.px[y * g.w + x];
        return v === TRUE_BLACK ? 0 : v === 0 && !g.turbo ? g.bk : v;
      }),
      setcolor: ready((c) => { g.pen = c; }), getcolor: ready(() => g.pen),
      setbkcolor: ready((c) => { g.bk = c & RGB ? c : c & 15; g.recolour(); g.all(); }), getbkcolor: ready(() => g.bk),
      setfillstyle: ready((p, c) => {
        if (p < 0 || p > 12) { g.error = -11; return; }
        g.fill = { pattern: p, colour: c, bits: p === 12 ? g.userFill : FILLS[p] };
      }),
      setfillpattern: ready((ptr, c) => { g.userFill = [...new Uint8Array(g.memory().buffer, ptr, 8)]; g.fill = { pattern: 12, colour: c, bits: g.userFill }; }),
      getfillpattern: ready((ptr) => new Uint8Array(g.memory().buffer, ptr, 8).set(g.fill.bits)),
      setlinestyle: ready((kind, user, thick) => {
        g.style = { kind, user, thick: Math.min(200, Math.max(1, thick)), bits: kind === 4 ? user & 0xffff : LINES[kind] ?? 0xffff };
      }),
      setwritemode: ready((m) => { g.mode = m === 1 ? 1 : 0; }),
      setpalette: ready((n, c) => {
        n &= 15;
        if (c & RGB) g.dac[g.attr[n]] = c & 0xffffff; else g.attr[n] = c >= 0 && c < 16 ? EGA_NUMBERS[c] : c & 63;
        if (n === 0) g.bk = 0;
        g.recolour();
        g.all();
      }),
      setrgbpalette: ready((n, r, gr, b) => {
        const v = (b & 255) << 16 | (gr & 255) << 8 | r & 255;
        n &= 63;
        g.dac[n] = v;
        if (n < 16 && !g.attr.includes(n)) g.dac[g.attr[n]] = v;
        if (n === 0) g.bk = 0;
        g.recolour();
        g.all();
      }),
      getpalettesize: ready(() => g.colours + 1),
      getpalette: ready((ptr) => { const d = g.data; d.setUint8(ptr, 16); g.attr.forEach((c, i) => d.setInt8(ptr + 1 + i, c)); }),
      setallpalette: ready((ptr) => {
        const d = g.data, n = Math.min(16, d.getUint8(ptr));
        for (let i = 0; i < n; i++) { const c = d.getInt8(ptr + 1 + i); if (c >= 0) g.attr[i] = c & 63; }
        g.recolour();
        g.all();
      }),
      setviewport: ready((l, t, r, b, clip) => {
        if (l < 0 || t < 0 || r >= g.w || b >= g.h || l > r || t > b) { g.error = -11; return; }
        g.view = [l, t, r, b];
        g.clip = clip;
        g.x = g.y = 0;
      }),
      setactivepage: ready((p) => { if (p >= 0 && p < PAGES) g.active = p; }),
      setvisualpage: ready((p) => { if (p >= 0 && p < PAGES && p !== g.visual) { g.visual = p; g.all(); g.flush(false, 15); } }),
      swapbuffers: ready(() => { const p = g.visual; g.visual = g.active; g.active = p; g.all(); g.flush(false, 15); }),
      setaspectratio: ready((x, y) => { g.aspect = y / x || 1; }),
      getaspectratio: ready((x, y) => { g.ints(x, Math.round(10000 / g.aspect)); g.ints(y, 10000); }),
      outtextxy: at((ox, oy, x, y, s) => g.write(x, y, g.string(s))),
      outtext: at((ox, oy, s) => {
        const b = g.string(s);
        g.write(g.x, g.y, b);
        if (!g.text.dir && !g.text.horiz) g.x += g.measure(b)[0];
      }),
      settextstyle: ready((font, dir, size) => {
        if (font < 0 || font > 10) { g.error = -14; font = 0; }
        Object.assign(g.text, { font, dir: dir === 1 ? 1 : 0, size: Math.max(0, size) });
      }),
      settextjustify: ready((horiz, vert) => {
        if (![0, 1, 2].includes(horiz) || ![0, 1, 2].includes(vert)) { g.error = -11; return; }
        Object.assign(g.text, { horiz, vert });
      }),
      setusercharsize: ready((...n) => { g.user = n; g.text.size = 0; }),
      textwidth: ready((s) => g.measure(g.string(s))[0]), textheight: ready((s) => g.measure(g.string(s))[1]),
      imagesize: ready((l, t, r, b) => 8 + 4 * (Math.abs(r - l) + 1) * (Math.abs(b - t) + 1)),
      getimage: at((ox, oy, l, t, r, b, ptr) => {
        const x0 = Math.min(l, r) + ox, y0 = Math.min(t, b) + oy, w = Math.abs(r - l) + 1, h = Math.abs(b - t) + 1, out = new Int32Array(w * h);
        for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
          const x = x0 + i, y = y0 + j;
          out[k] = x < 0 || y < 0 || x >= g.w || y >= g.h ? 0 : g.px[y * g.w + x];
        }
        // one byte a pixel is enough unless COLOR(r, g, b) was used: some programs count on small pictures
        const wide = out.some((v) => v > 255);
        g.ints(ptr, w, wide ? -h : h);
        const u8 = new Uint8Array(g.memory().buffer, ptr + 8);
        if (wide) u8.set(new Uint8Array(out.buffer)); else u8.set(out);
      }),
      putimage: at((ox, oy, x, y, ptr, op) => {
        const d = g.data, w = d.getInt32(ptr, true), hh = d.getInt32(ptr + 4, true), h = Math.abs(hh), wide = hh < 0;
        if (w <= 0 || w > 4096 || h > 4096) return;
        const n = w * h, src = wide ? new Int32Array(g.memory().buffer.slice(ptr + 8, ptr + 8 + 4 * n)) : new Uint8Array(g.memory().buffer, ptr + 8, n);
        for (let j = 0; j < h; j++) {
          const yy = y + oy + j;
          if (yy < g.cy0 || yy > g.cy1) continue;
          for (let i = 0; i < w; i++) {
            const xx = x + ox + i;
            if (xx < g.cx0 || xx > g.cx1) continue;
            const k = yy * g.w + xx;
            g.px[k] = g.combine(g.px[k], src[j * w + i], op);
          }
        }
        g.touch(Math.max(g.cy0, y + oy), Math.min(g.cy1, y + oy + h - 1));
      }),
      getarccoords: ready((ptr) => { const a = g.last; g.ints(ptr, a.x, a.y, a.xs, a.ys, a.xe, a.ye); }),
      getfillsettings: ready((ptr) => g.ints(ptr, g.fill.pattern, g.fill.colour)),
      getlinesettings: ready((ptr) => g.ints(ptr, g.style.kind, g.style.bits, g.style.thick)),
      gettextsettings: ready((ptr) => { const t = g.text; g.ints(ptr, t.font, t.dir, t.size, t.horiz, t.vert); }),
      getviewsettings: ready((ptr) => g.ints(ptr, ...g.view, g.clip ? 1 : 0)),
      foct_initwindow(w, h, title) {
        g.driver = 9;
        g.gmode = 2;
        g.open(Math.min(2000, Math.max(16, w)), Math.min(1600, Math.max(16, h)), 15, { title: latin(g.string(title)) });
        return 0;
      },
      mousex: () => g.peek(() => g.input.x), mousey: () => g.peek(() => g.input.y),
      ismouseclick: (kind) => g.peek(() => (kind === 512 ? 1 : g.input.clicks.get(kind)?.length ? 1 : 0)),
      clearmouseclick(kind) { g.input.sync(); g.input.clicks.delete(kind); },
      foct_getmouseclick: (kind, x, y) => g.peek(() => {
        const [a, b] = (kind === 512 ? [g.input.x, g.input.y] : g.input.clicks.get(kind)?.shift()) || [-1, -1];
        g.ints(x, a);
        g.ints(y, b);
      }),
      converttorgb: (c) => (g.w ? g.rgb(c & RGB ? c : g.ink(c)) : c & RGB ? c & 0xffffff : VGA16[c & 15]),
    };
    if (this.jspi) for (const name of WAITS) if (f[name]) f[name] = new WebAssembly.Suspending(f[name]);
    return f;
  }
}

/** Bytes of a text as letters: UTF-8 when it is that, else one letter for each byte. */
function latin(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return String.fromCharCode(...bytes); }
}
