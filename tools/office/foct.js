// FoCT Virtual Labs - opening, saving and printing in the office suite. tools/setup.py copies this file to
// web/apps/office/ and lets the page's own script call open() for every file, and save() for File > Save, File > Download
// as and Print.
//
// Opening: the page went by the type that Windows gives a file and took the first ending of that type, so every .ppt was
// a ".pot" and refused. The converter, for its part, refused .doc and .csv, and stopped at the macros of an old file.
// PDF: the converter draws text with the fonts in its own folder, which this build left empty, so every page came out
// blank. It now gets the lab's open fonts. CSV and TXT: the converter loses every letter outside English (and cannot make
// CSV from an open sheet at all), so the sheet or document is read through the editor instead.
// Print: the editor opens the browser's print window itself once it is told the address of the finished PDF.
// Files are saved the way every lab does it, so in an exam the teacher gets a copy.
// Until then, a copy of the open file is kept in this browser (copies.js).
import { examOn, saveToDisk } from "/assets/js/foct.js";
import { answer, drop, put, store } from "./copies.js";

// The lab's fonts, for the converter. Gives back which characters each family has.
let fonts = null;
function loadFonts(FS) {
  return (fonts ||= (async () => {
    const list = Object.entries(await (await fetch("/apps/office/fonts/list.json")).json()), families = {};
    await Promise.all(list.map(async ([n, file]) => {
      const r = await fetch(`/apps/office/fonts/${n}`);
      if (!r.ok) throw new Error("the fonts could not be loaded from the lab server");
      const data = await r.arrayBuffer();
      FS.writeFile(`/working/fonts/${n}.ttf`, new Uint8Array(data));
      if (/-Regular/.test(file)) families[file.replace(/-.*/, "").replace("Liberation", "Liberation ")] = characters(new DataView(data));
    }));
    return families;
  })().catch((e) => { fonts = null; throw e; }));
}

function characters(v) {      // from the table "cmap" of a font file
  const has = new Set();
  let cmap = 0;
  for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + 16 * i) === 0x636d6170) cmap = v.getUint32(20 + 16 * i);
  for (let i = 0; i < v.getUint16(cmap + 2); i++) {
    const t = cmap + v.getUint32(cmap + 8 + 8 * i), format = v.getUint16(t);
    if (format === 12) {
      for (let g = 0; g < v.getUint32(t + 12); g++) {
        for (let c = v.getUint32(t + 16 + 12 * g); c <= v.getUint32(t + 20 + 12 * g); c++) has.add(c);
      }
    } else if (format === 4) {
      const n = v.getUint16(t + 6) / 2;
      for (let k = 0; k < n; k++) {
        const last = v.getUint16(t + 14 + 2 * k), first = v.getUint16(t + 16 + 2 * n + 2 * k), delta = v.getInt16(t + 16 + 4 * n + 2 * k);
        const at = t + 16 + 6 * n + 2 * k, offset = v.getUint16(at);
        for (let c = first; c <= last && c < 0xffff; c++) {
          const glyph = offset ? v.getUint16(at + offset + 2 * (c - first)) : c;
          if (glyph && (glyph + delta) & 0xffff) has.add(c);
        }
      }
    }
  }
  return has;
}

// The editors describe a page to the converter as drawing commands (base64 text). Some things in them do not fit:
// - Documents and slides write each letter as command 83 with a glyph number, which is simply the character's code less
//   29. The numbers suit Liberation, but Carlito has another order: wrong letters, and nothing to search or copy. As
//   command 80, a text of one letter (sheets do that), the converter finds the glyph.
// - Fonts (command 41) have their Microsoft names: they become the lab's open font of the same width or kind (letters.js).
// - Bullets come in the fonts Symbol and Wingdings, which cannot be given away with the lab: they become the nearest
//   character that the open fonts have.
// - What none of the lab's fonts has (Assamese, Bengali, Hindi ..., the letters of equations, ticks) would be a box: it is
//   drawn as a shape, the way the browser shows it on this PC, and emoji as a picture.
const BULLETS = { Symbol: { 0xb7: "\u2022", 0xa8: "\u2666" }, Wingdings: { 0xa7: "\u25aa", 0x76: "\u2666", 0xd8: "\u25ba", 0xfc: "\u221a", 0x6c: "\u25cf", 0x6e: "\u25a0", 0x71: "\u25a1", 0xa8: "\u25a1" } };

// What follows each command: n a number (4 bytes), b a byte, t a text after its length (2 bytes), T a text after its length
// in bytes (4 bytes). Others are measured in after().
const AFTER = { 1: "n", 2: "b", 3: "n", 7: "b", 21: "n", 22: "n", 23: "n", 24: "b", 25: "b", 27: "b", 28: "b", 29: "nnnn", 30: "b", 32: "T",
  41: "t", 42: "n", 43: "n", 80: "tnn", 91: "nn", 92: "nn", 94: "nnnnnn", 97: "", 98: "", 99: "n", 100: "", 111: "Tnnnn", 121: "n", 122: "n",
  130: "nnnnnn", 160: "nnnntt", 161: "nnnnnnn", 200: "n", 201: "n", 202: "", 203: "" };

function after(view, k) {      // where the command after the one at k starts; 0 for an unknown one
  const c = view.getUint8(k), int = (at) => view.getUint32(at, true), short = (at) => view.getUint16(at, true);
  let at = k + 1;
  const skip = (kinds) => { for (const x of kinds) at += x === "n" ? 4 : x === "b" ? 1 : x === "t" ? 2 + 2 * short(at) : 4 + int(at); };
  if (c in AFTER) skip(AFTER[c]);
  else if (c === 4) at += view.getUint8(at) ? 5 + 4 * int(at + 1) : 1;                          // dashes
  else if (c === 83) at += 16 + 4 * int(at + 12);
  else if (c === 162) at += int(at);                                                            // a form field
  else if (c === 163) { const bits = int(at); at += 4; for (const b of [1, 2, 4, 8]) if (bits & b) skip("t"); }     // title, author ...
  else if (c === 31) { at += view.getUint8(at + 1) ? 27 : 23; at += 6 + 8 * int(at + 1); }      // a gradient
  else return 0;
  return at;
}

// A text as the browser draws it: a picture if it has colours of its own, or else the edges of its letters.
const EM = 120, shapes = new Map();
function shape(text, font, style) {
  const key = `${text}|${font}|${style}`;
  if (shapes.has(key)) return shapes.get(key);
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
  const css = `${style & 2 ? "italic " : ""}${style & 1 ? "bold " : ""}${EM}px ${editorWindow().foctFont(font)}, sans-serif`;
  g.font = css;
  const m = g.measureText(text), left = Math.ceil(m.actualBoundingBoxLeft) + 3, up = Math.ceil(m.actualBoundingBoxAscent) + 3;
  const w = canvas.width = Math.max(1, left + Math.ceil(m.actualBoundingBoxRight) + 3), h = canvas.height = Math.max(1, up + Math.ceil(m.actualBoundingBoxDescent) + 3);
  g.font = css;
  g.fillText(text, left, up);
  const { data } = g.getImageData(0, 0, w, h), ink = (at) => data[4 * at + 3];
  let coloured = false;
  for (let i = 0; i < data.length && !coloured; i += 4) coloured = data[i] + data[i + 1] + data[i + 2] > 60 && data[i + 3] > 200;
  const out = coloured ? { picture: canvas.toDataURL(), left, up, w, h } : { left, up, loops: edges(ink, w, h) };
  shapes.set(key, out);
  return out;
}

// The lines along which the ink reaches half its strength (marching squares), with the ink always on the same side.
function edges(ink, w, h) {
  const next = new Map(), top = (x, y) => 2 * (y * w + x), left = (x, y) => 2 * (y * w + x) + 1, loops = [];
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const at = y * w + x, on = (i) => ink(i) > 127;
      const kind = (on(at) && 1) | (on(at + 1) && 2) | (on(at + w + 1) && 4) | (on(at + w) && 8);
      if (!kind || kind === 15) continue;
      const T = top(x, y), B = top(x, y + 1), L = left(x, y), R = left(x + 1, y);
      const go = { 1: [L, T], 2: [T, R], 3: [L, R], 4: [R, B], 5: [L, T, R, B], 6: [T, B], 7: [L, B], 8: [B, L], 9: [B, T], 10: [T, R, B, L],
        11: [B, R], 12: [R, L], 13: [R, T], 14: [T, L] }[kind];
      for (let i = 0; i < go.length; i += 2) next.set(go[i], go[i + 1]);
    }
  }
  const point = (e) => {
    const at = e >> 1, x = at % w, y = Math.floor(at / w), a = ink(at), t = (127.5 - a) / (ink(e & 1 ? at + w : at + 1) - a);
    return e & 1 ? [x + 0.5, y + t + 0.5] : [x + t + 0.5, y + 0.5];
  };
  for (const start of [...next.keys()]) {
    const loop = [];
    for (let e = start; next.has(e);) { const to = next.get(e); loop.push(point(e)); next.delete(e); e = to; }
    if (loop.length > 2) loops.push(simpler(loop));
  }
  return loops;
}

function simpler(points) {      // without the points that are less than a tenth of a pixel off (Douglas-Peucker)
  const keep = new Uint8Array(points.length), half = points.length >> 1, all = [...points, points[0]], todo = [[0, half], [half, points.length]];
  keep[0] = keep[half] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), [x, y] = all[a], dx = all[b][0] - x, dy = all[b][1] - y, long = Math.hypot(dx, dy);
    let far = 0, at = 0;
    for (let i = a + 1; i < b; i++) {
      const px = all[i][0] - x, py = all[i][1] - y, d = long ? Math.abs(dx * py - dy * px) / long : Math.hypot(px, py);
      if (d > far) { far = d; at = i; }
    }
    if (far > 0.1) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

// A colour gradient that one can see through: the converter writes it so that strict viewers leave out the rest of the page.
// It becomes a picture. box: the part of the page that it fills, as [x, y, width, height].
function glass(gradient, box) {
  const v = new DataView(gradient.buffer, gradient.byteOffset), round = gradient[2], stops = round ? 28 : 24, count = v.getInt32(stops + 1, true);
  const places = (from, n) => [...Array(n).keys()].map((i) => v.getInt32(from + 4 * i, true));
  if (![...Array(count).keys()].some((i) => gradient[stops + 12 + 8 * i] < 255)) return "";
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d"), scale = 400 / Math.max(box[2], box[3], 1);
  canvas.width = Math.max(1, Math.round(box[2] * scale));
  canvas.height = Math.max(1, Math.round(box[3] * scale));
  const X = (x) => (x - box[0]) * scale, Y = (y) => (y - box[1]) * scale, [x0, y0, x1, y1, r0, r1] = round ? places(4, 6) : places(8, 4);
  const colours = round ? g.createRadialGradient(X(x0), Y(y0), r0 * scale, X(x1), Y(y1), r1 * scale) : g.createLinearGradient(X(x0), Y(y0), X(x1), Y(y1));
  for (let i = 0; i < count; i++) {
    const at = stops + 5 + 8 * i, [red, green, blue, alpha] = gradient.subarray(at + 4, at + 8);
    colours.addColorStop(Math.min(1, Math.max(0, v.getInt32(at, true) / 100000)), `rgba(${red},${green},${blue},${alpha / 255})`);
  }
  g.fillStyle = colours;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

function pdfData(data, families, pieces) {
  let raw;
  try { raw = Uint8Array.from(atob(typeof data === "string" ? data : new TextDecoder("latin1").decode(data)), (c) => c.charCodeAt(0)); }
  catch { return data; }   // not base64: leave it as it is
  const view = new DataView(raw.buffer), int = (at) => view.getInt32(at, true);
  let out = new Uint8Array(raw.length + 65536), n = 0;
  const room = (bytes) => { if (n + bytes > out.length) { const more = new Uint8Array(2 * out.length + bytes); more.set(out); out = more; } };
  const byte = (...v) => { room(v.length); for (const x of v) out[n++] = x; };
  const number = (...v) => { for (const x of v) byte(x & 255, x >> 8 & 255, x >> 16 & 255, x >> 24 & 255); };
  const units = (t) => { for (let i = 0; i < t.length; i++) byte(t.charCodeAt(i) & 255, t.charCodeAt(i) >> 8); };
  const text = (command, t) => { byte(command, t.length & 255, t.length >> 8); units(t); };
  let font = "", open = "", size = 0, style = 0, kind = 1000, colour = 0, alpha = 255, boxed = false;       // what is set at the moment
  const write = (t, x, y) => { text(80, t); number(x, y); };
  const letters = (t, x, y) => {
    const codes = [...t].map((c) => c.codePointAt(0)), knows = (family) => families[family] && codes.every((c) => families[family].has(c) || c < 33);
    if (!open || knows(open) || !/\S/.test(t)) return write(t, x, y);
    const other = codes.length === 1 && ["Liberation Sans", "Liberation Serif", "Carlito", "Liberation Mono"].find(knows);
    if (other) { text(41, other); write(t, x, y); return text(41, open); }
    const s = shape(t, font, style), scale = size * 25.4 / 72 / EM, X = (px) => Math.round(x + (px - s.left) * scale), Y = (px) => Math.round(y + (px - s.up) * scale);
    if (!s.picture) {
      byte(100);                                            // a path, filled in the colour of the text
      for (const loop of s.loops) { loop.forEach(([a, b], i) => { byte(i ? 92 : 91); number(X(a), Y(b)); }); byte(97); }
      byte(99); number(256); byte(98);
    } else if (kind === 1000) {                             // a rectangle, filled with the picture
      byte(30, 1, 29); number(X(0), Y(0), Math.round(s.w * scale), Math.round(s.h * scale));
      byte(21); number(3008); byte(32); number(2 * s.picture.length); units(s.picture); byte(28, 0, 27, 255, 100, 91); number(X(0), Y(0));
      for (const [a, b] of [[s.w, 0], [s.w, s.h], [0, s.h]]) { byte(92); number(X(a), Y(b)); }
      byte(97, 99); number(256); byte(98, 30, 0, 21); number(kind); byte(22); number(colour); byte(24, alpha);
    }
  };
  const letter = (code) => pieces[code - 0x100000] || (BULLETS[font] || {})[code >= 0xf000 && code < 0xf100 ? code - 0xf000 : code] || String.fromCodePoint(code);
  for (let k = 0; k < raw.length;) {
    const c = raw[k], end = after(view, k);
    if (!end || end > raw.length) { byte(raw[k++]); continue; }        // not known: go on with the next byte
    if (c === 83 && int(k + 13) === 1 && int(k + 1) + 29 >= 0 && int(k + 1) + 29 < 0x110000) letters(letter(int(k + 1) + 29), int(k + 5), int(k + 9));
    else if (c === 80) {
      const t = new TextDecoder("utf-16le").decode(raw.subarray(k + 3, end - 8));
      letters([...t].length === 1 ? letter(t.codePointAt(0)) : t, int(end - 8), int(end - 4));
    } else if (c === 41) {
      font = new TextDecoder("utf-16le").decode(raw.subarray(k + 3, end));
      open = editorWindow().foctOpen(font);
      text(41, open);
    } else {
      if (c === 31) {                                        // the shape that it fills comes next, up to 99
        const xs = [], ys = [];
        for (let at = end; at && at < raw.length && raw[at] !== 99 && raw[at] !== 31; at = after(view, at)) {
          if (raw[at] === 91 || raw[at] === 92 || raw[at] === 94) for (let p = at + 1; p < after(view, at); p += 8) { xs.push(int(p)); ys.push(int(p + 4)); }
        }
        const left = Math.min(...xs), top = Math.min(...ys), box = [left, top, Math.max(...xs) - left, Math.max(...ys) - top], picture = xs.length && glass(raw.subarray(k, end), box);
        if (picture) {
          byte(30, 1, 29); number(...box);
          byte(21); number(3008); byte(32); number(2 * picture.length); units(picture); byte(28, 0, 27, 255);
          kind = 3008;
          k = end;
          boxed = true;
          continue;
        }
      }
      if (c === 98 && boxed) { byte(98, 30, 0); boxed = false; k = end; continue; }
      if (c === 42) size = int(k + 1);
      if (c === 43) style = int(k + 1);
      if (c === 21) kind = int(k + 1);
      if (c === 31) kind = 0;
      if (c === 22) colour = int(k + 1);
      if (c === 24) alpha = raw[k + 1];
      room(end - k);
      out.set(raw.subarray(k, end), n);
      n += end - k;
    }
    k = end;
  }
  let base64 = "";
  for (let k = 0; k < n; k += 0x8000) base64 += String.fromCharCode(...out.subarray(k, Math.min(n, k + 0x8000)));
  return btoa(base64);
}

const editorWindow = () => [...document.querySelectorAll("iframe")].map((f) => f.contentWindow).find((w) => w.Asc && w.Asc.editor);
const editor = () => editorWindow().Asc.editor;

// Excel and Notepad recognise UTF-8 by the mark in front; plain English needs none, and programs that read the file do
// better without it.
const utf8 = (text) => new TextEncoder().encode((/[^\x00-\x7f]/.test(text) ? "\ufeff" : "") + text);

// The sheet on screen, from A1 to its last filled cell: numbers in full, everything with a format of its own (dates,
// percentages, currency) as it looks in the cell.
function csv() {
  const sheet = editor().GetActiveSheet();
  const [, letters, last] = /([A-Z]+)(\d+)$/.exec(sheet.GetUsedRange().GetAddress(false, false, "xlA1", false));
  const width = [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), rows = [];
  for (let r = 1; r <= +last; r++) {
    const row = [];
    for (let c = 1; c <= width; c++) {
      const cell = sheet.GetCells(r, c), text = String(cell.GetText() ?? "");
      row.push(text && cell.GetNumberFormat() === "General" ? String(cell.GetValue()) : text.trim());
    }
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every((x) => !x)) rows.pop();
  const cols = rows.reduce((n, row) => row.reduce((k, x, i) => (x && i >= k ? i + 1 : k), n), 0);
  return utf8(rows.map((row) => row.slice(0, cols).map((x) => (/[",\r\n]|^\s|\s$/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(",") + "\r\n").join(""));
}

// The document's paragraphs, with the numbers and bullets of lists; a table row is a line with tabs.
function txt() {
  const lines = (content) => {
    const out = [];
    for (let i = 0; i < content.GetElementsCount(); i++) {
      const e = content.GetElement(i), type = e.GetClassType();
      if (type === "paragraph") out.push(e.GetText().replace(/[\ue000-\uf8ff]/g, "\u2022").replace(/[\r\n]+$/, ""));
      else if (type === "table") {
        for (let r = 0; r < e.GetRowsCount(); r++) {
          const row = e.GetRow(r);
          out.push([...Array(row.GetCellsCount()).keys()].map((c) => lines(row.GetCell(c).GetContent()).join(" ")).join("\t"));
        }
      } else if (e.GetContent) out.push(...lines(e.GetContent()));
    }
    return out;
  };
  return utf8(lines(editor().GetDocument()).join("\n").replace(/\r?\n|\r|\v/g, "\r\n") + "\r\n");
}

function convert(converter, data, name, to, extra = "") {
  const FS = converter.x2tModule.FS;
  FS.writeFile(`/working/${name}.bin`, data);
  FS.writeFile("/working/params.xml", converter.createConversionParams(`/working/${name}.bin`, `/working/${name}.${to}`, extra));
  converter.executeConversion("/working/params.xml");
  return FS.readFile(`/working/${name}.${to}`);
}

// The new formats are zip files of XML texts. What the converter leaves out or spoils is taken from there, or mended there.
class Zip {
  constructor(data) {
    const v = new DataView(data.buffer, data.byteOffset, data.length), name = new TextDecoder();
    let k = data.length - 22;
    while (v.getUint32(k, true) !== 0x06054b50) k--;
    this.parts = new Map();
    for (let n = v.getUint16(k + 10, true), at = v.getUint32(k + 16, true); n--;) {
      const to = v.getUint32(at + 42, true), start = to + 30 + v.getUint16(to + 26, true) + v.getUint16(to + 28, true), end = at + 46 + v.getUint16(at + 28, true);
      this.parts.set(name.decode(data.subarray(at + 46, end)), { method: v.getUint16(at + 10, true), crc: v.getUint32(at + 16, true),
        size: v.getUint32(at + 24, true), packed: data.subarray(start, start + v.getUint32(at + 20, true)) });
      at = end + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
  }
  static async through(data, stream) { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer()); }
  names(which) { return [...this.parts.keys()].filter((x) => which.test(x)); }
  async bytes(name) {
    const part = this.parts.get(name);
    return part && (part.method ? Zip.through(part.packed, new DecompressionStream("deflate-raw")) : part.packed);
  }
  async text(name) { return new TextDecoder().decode(await this.bytes(name) || new Uint8Array()); }
  async all(name, tag) { return [...new DOMParser().parseFromString(await this.text(name) || "<x/>", "text/xml").getElementsByTagNameNS("*", tag)]; }
  // Where the links ("rId1") of a part lead to: [{ id, kind, part }]. Those of the whole file are the links of "".
  async links(name) {
    const inside = (await this.all(Zip.linksOf(name), "Relationship")).filter((x) => x.getAttribute("TargetMode") !== "External");
    return inside.map((x) => ({ id: x.getAttribute("Id"), kind: x.getAttribute("Type").split("/").pop(),
      part: decodeURIComponent(new URL(x.getAttribute("Target"), `http://x/${name}`).pathname.slice(1)) }));
  }
  static linksOf(name) { return name.replace(/([^/]*)$/, "_rels/$1.rels"); }
  // The elements of a workbook's list with the part that each leads to: "sheet", "pivotCache"
  async list(tag) {
    const book = (await this.links("")).find((x) => x.kind === "officeDocument").part, links = await this.links(book);
    return (await this.all(book, tag)).map((x) => ({ about: (y) => x.getAttribute(y), part: links.find((y) => y.id === (x.getAttributeNS(LINK, "id") || x.getAttribute("r:id")))?.part }));
  }
  async put(name, text) {
    const data = new TextEncoder().encode(text);
    let crc = -1;
    for (const x of data) { crc ^= x; for (let k = 0; k < 8; k++) crc = crc & 1 ? crc >>> 1 ^ 0xedb88320 : crc >>> 1; }
    this.parts.set(name, { method: 8, crc: ~crc >>> 0, size: data.length, packed: await Zip.through(data, new CompressionStream("deflate-raw")) });
    this.changed = true;
  }
  file() {
    const names = [...this.parts].map(([name, part]) => [new TextEncoder().encode(name), part]);
    const out = new Uint8Array(names.reduce((n, [name, part]) => n + 76 + 2 * name.length + part.packed.length, 22)), v = new DataView(out.buffer);
    let at = 0;
    const put = (...numbers) => { for (const [bytes, x] of numbers) { bytes === 2 ? v.setUint16(at, x, true) : v.setUint32(at, x, true); at += bytes; } };
    const about = ([name, part]) => [[2, 0x800], [2, part.method], [4, 0x210000], [4, part.crc], [4, part.packed.length], [4, part.size], [2, name.length], [2, 0]];
    for (const x of names) { x.at = at; put([4, 0x04034b50], [2, 20], ...about(x)); out.set(x[0], at); out.set(x[1].packed, at += x[0].length); at += x[1].packed.length; }
    const list = at;
    for (const x of names) { put([4, 0x02014b50], [2, 20], [2, 20], ...about(x), [2, 0], [2, 0], [2, 0], [4, 0], [4, x.at]); out.set(x[0], at); at += x[0].length; }
    put([4, 0x06054b50], [4, 0], [2, names.length], [2, names.length], [4, at - list], [4, list], [2, 0]);
    return out;
  }
}

// Files go through these steps, by their ending, after the converter has written them. What fails is left as it is:
// browsers from before 2022 cannot unpack zip files.
async function mend(data, ending, all = MEND) {
  const [like, label] = KINDS[ending] || [ending], steps = all[like];
  if (!steps) return data;
  try {
    const zip = new Zip(data);
    for (const [which, change] of [...steps, [/^\[Content_Types\]\.xml$/, (text) => (label ? text.replace(/(document|sheet|presentation)\.main\+xml/, `${label}.main+xml`) : text)]]) {
      for (const name of zip.names(which)) {
        const old = await zip.text(name), text = await change(old, zip, name);
        if (text !== old) await zip.put(name, text);
      }
    }
    return zip.changed ? zip.file() : data;
  } catch (e) { console.warn("Not mended:", e); return data; }
}

// Templates and slide shows were labelled as ordinary files inside: Office refused to open them.
const KINDS = { dotx: ["docx", "template"], xltx: ["xlsx", "template"], potx: ["pptx", "template"], ppsx: ["pptx", "slideshow"] };
const LINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NEWER = { p15: "http://schemas.microsoft.com/office/powerpoint/2012/main", p159: "http://schemas.microsoft.com/office/powerpoint/2015/09/main" };
const MEND = {
  pptx: [
    // Slides that go over with Morph, or with one of PowerPoint's newer transitions, were not valid XML: PowerPoint could not
    // open the file at all. Each needs the name space of its transition, and says that a program must know that one, not "p14".
    [/^ppt\/slides\/[^/]+\.xml$/, (slide) => slide.replace(/<mc:Choice (xmlns:p14="[^"]*") Requires="p14"><p:transition ([^>]*>)(?=<(p15|p159):)/g,
      (_, p14, rest, x) => `<mc:Choice xmlns:${x}="${NEWER[x]}" Requires="${x}"><p:transition ${p14} ${rest}`)],
    [/^ppt\/(slideMasters\/[^/]+|presentation)\.xml$/, (text) => (kept.kerning ? text.replace(/<p:(txStyles|defaultTextStyle)>[^]*?<\/p:\1>/g,
      (x) => x.replace(/<a:defRPr(?=[ >])(?![^>]* kern=)/g, `<a:defRPr kern="${kept.kerning}"`)) : text)]],
  // Word called some documents damaged. The converter forgets the link to the picture in the document's theme, but uses its
  // number in shapes with that background: a link that leads nowhere, or to something else. And it lists SmartArt in
  // building blocks ("glossary") under a folder that only presentations have.
  docx: [
    [/^\[Content_Types\]\.xml$/, (text) => text.replace(/(PartName="\/)ppt(?=\/diagrams\/)/g, "$1word")],
    [/^word\/theme\/theme\d+\.xml$/, async (text, zip, name) => {
      const known = (await zip.links(name)).map((x) => x.id), lost = [...text.matchAll(/<a:blip [^>]*r:embed="([^"]*)"/g)].map((x) => x[1]).filter((x) => !known.includes(x));
      const used = lost.length && (await Promise.all(zip.names(/\.rels$/).map((x) => zip.text(x)))).join(), left = lost.length && zip.names(/^word\/media\//).filter((x) => !used.includes(x.slice(5)));
      if (left.length) {              // the pictures of the theme are the ones that nothing leads to
        await zip.put(Zip.linksOf(name), `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lost.map((id, i) =>
          `<Relationship Id="${id}" Type="${LINK}/image" Target="../${(left[i] || left[0]).slice(5)}"/>`).join("")}</Relationships>`);
      }
      return text;
    }],
    [/^word\/(glossary\/)?(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/, async (text, zip, name) => {
      const pictures = (await zip.links(name)).filter((x) => x.kind === "image").map((x) => x.id);
      return text.replace(/(<(?:v:fill|v:imagedata|a:blip)\b[^>]*?) r:(?:id|embed)="([^"]*)"/g, (all, tag, id) => (pictures.includes(id) ? all : tag));
    }]],
  xlsx: [[/^xl\/workbook\.xml$/, async (text, zip) => {
    for (const { about, part } of kept.centred ? await zip.list("sheet") : []) {
      const how = kept.centred[about("name")];
      if (how) await zip.put(part, (await zip.text(part)).replace(/<printOptions (?![^>]*Centered=)/, `<printOptions ${how} `));
    }
    return text;
  }]],
};

// Old .doc files, on their way to .docx: comments had no place in the text and were lost, cells without a line at one side
// got a thick white one, and Word's way to write an equation for old versions showed it twice. After such an equation the
// headings had lost their marks: Word printed "Error! Bookmark not defined." in the contents list.
const OLD_WORD = { docx: [[/^word\/document\.xml$/, (text) => {
  text = text.replace(/<w:(\w+) (?=[^>]*w:sz="255")[^>]*w:val="none"[^>]*\/>/g, '<w:$1 w:val="nil"/>')
    .replace(/(<m:oMath>(?:(?!<m:oMath>)[^])*?<\/m:oMath>)((?:<w:r(?: [^>]*)?>(?:<w:rPr>(?:(?!<\/w:rPr>)[^])*<\/w:rPr>)*<\/w:r>)*)\1/g, "$1$2");
  for (const m of [...text.matchAll(/<w:commentReference w:id="(\d+)"/g)].reverse()) {
    if (text.includes(`<w:commentRangeStart w:id="${m[1]}"`)) continue;
    const run = Math.max(text.lastIndexOf("<w:r>", m.index), text.lastIndexOf("<w:r ", m.index));
    let start = text.indexOf(">", Math.max(text.lastIndexOf("<w:p>", run), text.lastIndexOf("<w:p ", run))) + 1;
    if (text.startsWith("<w:pPr>", start)) start = text.indexOf("</w:pPr>", start) + 8;
    text = `${text.slice(0, start)}<w:commentRangeStart w:id="${m[1]}"/>${text.slice(start, run)}<w:commentRangeEnd w:id="${m[1]}"/>${text.slice(run)}`;
  }
  const words = (xml) => [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((x) => x[1]).join("").trim();
  const heading = /<w:p(?: [^>]*)?><w:pPr>(?:(?!<\/w:pPr>)[^])*<w:pStyle w:val="Heading\d"\/>(?:(?!<\/w:pPr>)[^])*<\/w:pPr>([^]*?)<\/w:p>/g;
  let after = 0, id = 90000;
  for (const [entry] of text.matchAll(/<w:p(?: [^>]*)?><w:pPr>(?:(?!<\/w:pPr>)[^])*<w:pStyle w:val="TOC\d"\/>[^]*?<\/w:p>/g)) {
    const mark = /_Toc\d+/.exec(entry)?.[0], title = mark && words(entry.slice(0, entry.indexOf(mark)));
    heading.lastIndex = after;
    for (let m; mark && (m = heading.exec(text));) {
      if (!words(m[1]) || !title.endsWith(words(m[1]))) continue;
      const end = m.index + m[0].length - 6, start = end - m[1].length;
      if (!text.includes(`w:name="${mark}"`)) {
        text = `${text.slice(0, start)}<w:bookmarkStart w:id="${++id}" w:name="${mark}"/>${text.slice(start, end)}<w:bookmarkEnd w:id="${id}"/>${text.slice(end)}`;
      }
      after = start;
      break;
    }
    if (mark && after) after = text.indexOf("</w:p>", after);
  }
  return text;
}]] };

// On their way in: the converter crashed at sheets whose data was added to Excel's data model. The lab cannot keep that model;
// what is left of its connections would make Excel refuse the saved file. Those to text files and queries stay.
const COMING = { xlsx: [
  [/^xl\/connections\.xml$/, (text) => text.replace(/<connection (?:[^>]*\/>|[^>]*>(?:(?!<\/connection>)[^])*<\/connection>)/g,
    (x) => (/ type="102"|"Data Model Connection"|<x15:rangePr| model="1"/.test(x) ? "" : x))],
  [/^xl\/_rels\/workbook\.xml\.rels$/, async (text, zip) => (/<connection /.test(await zip.text("xl/connections.xml")) ? text
    : text.replace(/<Relationship [^>]*\/connections"[^>]*\/>/g, ""))]] };

// What the converter leaves out of the file that is open, to be put back when it is saved:
// - kerning (pairs like "AV" closer together). All of PowerPoint's own designs have it; without it lines are longer, and a
//   title broke into two.
// - sheets that are printed in the middle of the page
let kept = {};
async function keep(ending, data) {
  kept = {};
  if (!/^(pptx|xlsx)$/.test(ending)) return;
  const zip = new Zip(data);
  for (const name of ending === "pptx" ? zip.names(/^ppt\/slideMasters\/[^/]+\.xml$/) : []) kept.kerning ||= /<p:txStyles>[^]*? kern="(\d+)"/.exec(await zip.text(name))?.[1];
  for (const { about, part } of ending === "xlsx" ? await zip.list("sheet") : []) {
    const how = /<printOptions [^>]*>/.exec(await zip.text(part))?.[0].match(/\w+Centered="1"/g);
    if (how) (kept.centred ||= {})[about("name")] = how.join(" ");
  }
}

// Pivot tables: the converter writes them into files but does not read them, so after saving and opening a sheet only their
// numbers were left. The editor knows how to read them: they are added to what the converter made for it, a list of tables
// (3: the workbook, 4: its sheets) with records in records: a kind (1 byte), a length (4 bytes) and that many bytes.
// Tables on data from elsewhere, or from Excel's data model, stay plain numbers: without that source, which is not kept here,
// Excel would refuse the saved file.
async function addPivots(bin, data) {
  const zip = new Zip(data), caches = [], pivots = {};
  if (!zip.names(/pivotTables\//).length) return bin;
  const record = (kind, ...content) => {
    const size = content.reduce((n, x) => n + x.length, 0), out = new Uint8Array(5 + size);
    new DataView(out.buffer).setUint32(1, size, true);
    out[0] = kind;
    let at = 5;
    for (const x of content) { out.set(x, at); at += x.length; }
    return out;
  };
  const number = (n) => Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, n >> 24 & 255), own = new Set();
  // Formats such as 0.00%: the file has their numbers in a list, the editor wants the formats of its own kind spelled out.
  const list = new Map([...(await zip.text("xl/styles.xml")).matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)].map((x) => [x[1], ` formatCode="${x[2]}"`]));
  const spelled = async (part) => new TextEncoder().encode((await zip.text(part)).replace(/ numFmtId="([1-9]\d*)"/g, (_, id) => ` formatId="${id}"${list.get(id) || ""}`));
  for (const { about, part } of await zip.list("pivotCache")) {
    if ((await zip.all(part, "cacheSource"))[0]?.getAttribute("type") !== "worksheet") continue;
    const rows = (await zip.links(part)).find((x) => x.kind === "pivotCacheRecords");
    own.add(about("cacheId"));
    caches.push(record(8, record(1, await spelled(part)), ...(rows ? [record(2, await zip.bytes(rows.part))] : []),
      record(0, number(+about("cacheId")))));      // its number comes last: the XML has an "id" of its own
  }
  if (!caches.length) return bin;
  for (const { about, part } of await zip.list("sheet")) {
    for (const x of (await zip.links(part)).filter((y) => y.kind === "pivotTable")) {
      const id = (await zip.all(x.part, "pivotTableDefinition"))[0].getAttribute("cacheId");
      if (own.has(id)) (pivots[about("name")] ||= []).push(record(26, record(3, number(+id)), record(4, await spelled(x.part))));
    }
  }

  const [, version, base64] = /^(XLSY;v\d+;)\d+;(.*)$/s.exec(new TextDecoder("latin1").decode(bin)), raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const view = new DataView(raw.buffer), places = {}, added = [];
  for (let k = 0; k < raw[0]; k++) places[raw[1 + 5 * k]] = 2 + 5 * k;
  const content = (table) => { const at = view.getUint32(places[table], true); return raw.subarray(at + 4, at + 4 + view.getUint32(at, true)); };
  const records = function* (from) {
    for (let k = 0; k < from.length;) { const end = k + 5 + new DataView(from.buffer, from.byteOffset).getUint32(k + 1, true); yield [from[k], from.subarray(k + 5, end)]; k = end; }
  };
  const name = (sheet) => {      // its properties are kind (1 byte), form (1 byte; 6: a text after its length) and content
    const props = [...records(sheet)].find(([kind]) => kind === 1)[1], at = new DataView(props.buffer, props.byteOffset);
    for (let k = 0; k < props.length;) {
      const form = props[k + 1], size = form === 6 ? 4 + at.getUint32(k + 2, true) : [0, 1, 2, 3, 4, 8][form];
      if (props[k] === 0) return new TextDecoder("utf-16le").decode(props.subarray(k + 6, k + 2 + size));
      k += 2 + size;
    }
  };
  let end = raw.length;
  for (const [table, parts] of [[3, [content(3), record(7, ...caches)]],
    [4, [...records(content(4))].map(([kind, sheet]) => record(kind, sheet, ...(kind ? [] : pivots[name(sheet)] || [])))]]) {
    const size = parts.reduce((n, x) => n + x.length, 0);        // a changed table goes to the end: others may refer to places
    view.setUint32(places[table], end, true);
    added.push(number(size), ...parts);
    end += 4 + size;
  }
  let text = "";
  const whole = new Uint8Array(await new Blob([raw, ...added]).arrayBuffer());
  for (let k = 0; k < end; k += 0x8000) text += String.fromCharCode(...whole.subarray(k, k + 0x8000));
  return new TextEncoder().encode(`${version}${end};${btoa(text)}`);
}

// What Office opens. The converter knows most files by themselves; it must be told these by its own numbers. An old file
// goes by way of the new format, which leaves its macros out.
const OPENS = ["docx", "xlsx", "pptx", "doc", "xls", "ppt", "odt", "ods", "odp", "csv", "txt"];
const OLD = { doc: [66, 65], xls: [258, 257], ppt: [130, 129] };
const CSV = [260, 8194];
const numbers = ([from, to]) => `<m_nFormatFrom>${from}</m_nFormatFrom><m_nFormatTo>${to}</m_nFormatTo>`;

// Text of any kind that Windows programs write: UTF-8, "Unicode" (UTF-16) or the old Western one.
function readText(data) {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return new TextDecoder("windows-1252").decode(data); }
}

// The new formats are zip files. A copy or a download that broke off has no end, and the converter showed it as odd text.
function isWhole(data) {
  if (data[0] !== 0x50 || data[1] !== 0x4b) return false;
  for (let k = data.length - 22, n = 0; k >= 0 && n < 0x10016; k--, n++) if (data[k] === 0x50 && data[k + 1] === 0x4b && data[k + 2] === 5 && data[k + 3] === 6) return true;
  return false;
}

export async function open(converter, file) {
  const { FS } = await converter.initialize(), ending = (/\.(\w+)$/.exec(file.name)?.[1] || "").toLowerCase(), before = kept;
  if (!OPENS.includes(ending)) {
    throw new Error(ending ? `Office does not open .${ending} files, only those of Word, Excel and PowerPoint, OpenDocument, .csv and .txt.`
      : "its name has no ending such as .docx, so Office cannot tell what it is.");
  }
  const broken = `the file is damaged, or it is not really a .${ending} file. Copy or download it again.`;
  let from = `/working/open.${ending}`, data = new Uint8Array(await file.arrayBuffer()), extra = "";
  if (file.foctCopy?.raw) {        // a copy from the moment when the page was closed
    kept = file.foctCopy.kept || {};
    data = await mend(data, ending);
    kept = before;
  }
  const run = (to, more) => {
    FS.writeFile("/working/params.xml", converter.createConversionParams(from, to, more));
    try { converter.executeConversion("/working/params.xml"); } catch (e) {
      const protectedFile = /code: 9[01]$/.test(e.message);
      throw new Error(protectedFile ? "it is protected with a password. Save it without one in Word, Excel or PowerPoint first." : `${broken} (${e.message})`);
    }
    return to;
  };
  if (ending === "txt") {          // from UTF-8 the converter takes English letters only, from UTF-16 all
    const text = `\ufeff${readText(data)}`, units = new Uint16Array(text.length);
    for (let k = 0; k < text.length; k++) units[k] = text.charCodeAt(k);
    data = new Uint8Array(units.buffer);
  } else if (ending === "csv") {   // separated by commas, or as Excel does it in some countries
    const text = readText(data), first = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ""), count = (mark) => first.split(mark).length;
    const mark = [[4, ","], [2, ";"], [1, "\t"]].sort((a, b) => count(b[1]) - count(a[1]))[0][0];
    data = new TextEncoder().encode(text);
    extra = `${numbers(CSV)}<m_nCsvTxtEncoding>46</m_nCsvTxtEncoding><m_nCsvDelimiter>${mark}</m_nCsvDelimiter>`;
  }
  const old = data[0] === 0xd0 && data[1] === 0xcf;            // the container of old files, and of protected new ones
  if (/^(docx|xlsx|pptx|od.)$/.test(ending) && !old && !isWhole(data)) throw new Error(broken);
  if (!old) data = await mend(data, ending, COMING);
  FS.writeFile(from, data);
  if (OLD[ending] && old) {
    from = run(`${from}x`, numbers(OLD[ending]));
    if (ending === "doc") FS.writeFile(from, await mend(FS.readFile(from), "docx", OLD_WORD));
  }
  let bin = FS.readFile(run("/working/open.bin", extra));
  await keep(ending, data).catch((e) => console.warn("Nothing kept:", e));
  if (/^xls/.test(ending)) bin = await addPivots(bin, FS.readFile(from)).catch((e) => { console.warn("Pivot tables:", e); return bin; });
  const type = converter.getDocumentType(ending);
  opened(converter, file.name, type, file.foctCopy);
  return { fileName: file.name, type, bin, media: converter.readMediaFiles() };
}

// ---- Copies. A few seconds after a change, the open file is also put into this browser, made the way it would be saved.
// The copy goes when the file is saved, or when another one is opened in its place.
const ENDING = { word: "docx", cell: "xlsx", slide: "pptx" };
let doc = null, next = null, queue = Promise.resolve();
const inTurn = (work) => (queue = queue.then(work).catch((e) => {
  console.warn("No copy was made:", e);
  if (doc) doc.every = 60000;                 // no room, or the browser keeps nothing: do not try all the time
}));

// The open file as the editor holds it. It hands this to programs that its maker builds around it.
function contents() {
  const w = editorWindow();
  let size = 0;
  w.native = { Save_End: (_, n) => { size = n; } };
  try { return new Uint8Array(w.Asc.editor.asc_nativeGetFileData().subarray(0, size)); } finally { delete w.native; }
}

// Whether nothing was changed. In the file is also the time of its last change, and that is always the present one.
const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ/g;
function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const from = Math.max(i % 2, i - 38), [x, y] = [a, b].map((data) => new TextDecoder("utf-16le").decode(data.subarray(from, i + 40)));
    const time = [...x.matchAll(TIME)].find((m) => from + 2 * m.index <= i && i < from + 2 * (m.index + 20));
    if (!time || y.slice(time.index, time.index + 20).search(TIME) !== 0) return false;
    i = from + 2 * (time.index + 20) - 1;
  }
  return true;
}

// Its first words: every new file has the same name.
async function firstWords(file, ending) {
  const part = { docx: "word/document.xml", xlsx: "xl/sharedStrings.xml", pptx: "ppt/slides/slide1.xml" }[ending];
  const found = (await new Zip(file).text(part)).slice(0, 1e6).matchAll(/<(?:[wa]:)?t(?: [^>]*)?>([^<]+)</g);
  let text = "";
  for (const m of found) { text += ` ${m[1]}`; if (text.length > 200) break; }
  return new DOMParser().parseFromString(`<x>${text}</x>`, "text/xml").documentElement.textContent.replace(/\s+/g, " ").trim().slice(0, 80);
}

// copy(true): the page is closing. What has to wait for something would come too late then: the copy is mended when it
// is opened.
async function copy(closing) {
  const d = doc, start = performance.now();
  if (!d || !editorWindow() || !editor().isDocumentModified()) return;
  d.looked = start;
  const data = contents();
  if (d.data && same(d.data, data)) return;
  let file = convert(d.converter, data, "copy", d.ending);
  d.every = Math.max(5000, 40 * (performance.now() - start), file.length / 500);      // large files less often
  const about = { id: d.id, name: `${d.name}.${d.ending}`, words: d.words, at: Date.now() };
  if (closing) return put({ ...about, raw: true, kept }, file);
  file = await mend(file, d.ending);
  about.words = d.words = await firstWords(file, d.ending).catch(() => "");
  await put(about, file);
  Object.assign(d, { data, saved: false });
  if (d.from) { await drop(d.from); d.from = ""; }
  dispatchEvent(new CustomEvent("foct-copy", { detail: about.at }));
}

setInterval(() => {
  const now = performance.now();
  if (!doc || now - doc.looked < doc.every) return;
  if (now - doc.typed > 1000 || now - doc.looked > 3 * doc.every) inTurn(() => copy());      // rather between two words
}, 1000);
addEventListener("beforeunload", () => { copy(true).catch((e) => console.warn("No copy was made:", e)); });
document.addEventListener("visibilitychange", () => { if (document.hidden) inTurn(() => copy()); });
window.__foctKeep = () => inTurn(() => copy());        // exam.js and cluster.js, before they take what is kept here
answer(() => doc && (doc.from || doc.id));

function opened(converter, name, type, from) {                  // from: the copy that it was, if it comes back
  const old = doc;                            // it is closed now: saved, or its changes were given up
  doc = null;
  if (old && !old.saved) inTurn(() => drop(old.id));
  next = { converter, name: name.replace(/\.[^.]*$/, ""), words: from?.words || "", ending: ENDING[type], from: from?.id, back: !!from,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, data: null, saved: false, every: 5000, looked: performance.now(), typed: 0 };
}

window.foctOfficeReady = () => {              // the editor shows the file
  doc = next;
  store().catch(() => {});
  for (const kind of ["keydown", "pointerdown"]) editorWindow().addEventListener(kind, () => { if (doc) doc.typed = performance.now(); }, true);
  if (doc.back) editor().foctUnsaved();       // tools/setup.py: without a change, Ctrl+S would do nothing
};

let printed = "";
export async function save(converter, data, fileName, format, option) {
  const print = !!(option && option.isPdfPrint);
  try {
    if (print && examOn() && (window.__foctExam.opts || {}).block_keys) {
      window.print();   // exam.js answers: printing is turned off, and the teacher sees the attempt
      return { err_code: 1 };
    }
    const x2t = await converter.initialize();
    const name = converter.sanitizeFileName(fileName).replace(/\.[^/.]+$/, ""), to = format.toLowerCase();
    const d = doc, whole = d && !print && !/^(pdf|csv|txt)$/.test(to) && contents();
    let file;
    if (to === "csv") file = csv();
    else if (to === "txt") file = txt();
    else if (to === "pdf") {
      const families = await loadFonts(x2t.FS);
      file = convert(converter, pdfData(data, families, editorWindow().foctCode.list), name, to, "<m_sFontDir>/working/fonts/</m_sFontDir>");
    } else file = convert(converter, data, name, to);
    file = await mend(file, to);
    if (print) {
      URL.revokeObjectURL(printed);
      printed = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
      return { err_code: 0, url: printed };
    }
    const type = { mime: converter.getMimeTypeFromExtension(to), description: converter.getFileDescription(to) };
    const saved = await saveToDisk(`${name}.${to}`, new Blob([file], { type: type.mime }), type);
    if (saved && whole) {
      inTurn(async () => {
        Object.assign(d, { data: whole, saved: true, back: false });
        const now = Date.now(), about = { id: d.id, name: `${name}.${to}`, at: now, saved: now };
        if (saved.method === "download" && to === d.ending) {
          about.words = d.words = await firstWords(file, to).catch(() => "");
          await put(about, file);
        } else await drop(d.id);
        if (d.from) { await drop(d.from); d.from = ""; }
        dispatchEvent(new CustomEvent("foct-copy", { detail: 0 }));
      });
    } else if (d && d.back) setTimeout(() => { if (doc === d) editor().foctUnsaved(); }, 500);
    return { err_code: saved ? 0 : 1 };       // 1: cancelled
  } catch (e) {
    console.error("Saving failed:", e);
    alert(print ? `The file could not be printed: ${e && e.message || e}` : `The file could not be saved: ${e && e.message || e}`);
    return { err_code: 1 };
  }
}
