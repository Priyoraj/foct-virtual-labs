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
import { examOn, saveToDisk } from "/assets/js/foct.js";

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
// - Fonts (command 41) have their Microsoft names: they become the lab's open font of the same width or kind.
// - Bullets come in the fonts Symbol and Wingdings, which cannot be given away with the lab: they become the nearest
//   character that the open fonts have.
// - What none of the lab's fonts has (Assamese, Bengali, Hindi ..., the letters of equations, ticks) would be a box: it is
//   drawn as a shape, the way the browser shows it on this PC, and emoji as a picture.
const OPEN_FONTS = [[/^calibri/i, "Carlito"], [/^cambria/i, "Caladea"], [/courier|consol|mono|\bcode\b|typewriter/i, "Liberation Mono"],
  [/^(times|georgia|garamond|book|palatino|century(?! gothic)|constantia|baskerville|sitka|perpetua|rockwell|goudy|liberation serif)/i, "Liberation Serif"],
  [/^(carlito|caladea)/i, ""], [/./, "Liberation Sans"]];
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
  const css = `${style & 2 ? "italic " : ""}${style & 1 ? "bold " : ""}${EM}px "${font}", SimSun, sans-serif`;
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
  let font = "", open = "", size = 0, style = 0, kind = 1000, colour = 0, alpha = 255;       // what is set at the moment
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
      open = OPEN_FONTS.find(([like]) => like.test(font))?.[1] || font;
      text(41, open);
    } else {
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
  const { FS } = await converter.initialize(), ending = (/\.(\w+)$/.exec(file.name)?.[1] || "").toLowerCase();
  if (!OPENS.includes(ending)) {
    throw new Error(ending ? `Office does not open .${ending} files, only those of Word, Excel and PowerPoint, OpenDocument, .csv and .txt.`
      : "its name has no ending such as .docx, so Office cannot tell what it is.");
  }
  const broken = `the file is damaged, or it is not really a .${ending} file. Copy or download it again.`;
  let from = `/working/open.${ending}`, data = new Uint8Array(await file.arrayBuffer()), extra = "";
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
  FS.writeFile(from, data);
  if (OLD[ending] && old) from = run(`${from}x`, numbers(OLD[ending]));
  const bin = FS.readFile(run("/working/open.bin", extra));
  return { fileName: file.name, type: converter.getDocumentType(ending), bin, media: converter.readMediaFiles() };
}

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
    let file;
    if (to === "csv") file = csv();
    else if (to === "txt") file = txt();
    else if (to === "pdf") {
      const families = await loadFonts(x2t.FS);
      file = convert(converter, pdfData(data, families, editorWindow().foctCode.list), name, to, "<m_sFontDir>/working/fonts/</m_sFontDir>");
    } else file = convert(converter, data, name, to);
    if (print) {
      URL.revokeObjectURL(printed);
      printed = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
      return { err_code: 0, url: printed };
    }
    const type = { mime: converter.getMimeTypeFromExtension(to), description: converter.getFileDescription(to) };
    return { err_code: await saveToDisk(`${name}.${to}`, new Blob([file], { type: type.mime }), type) ? 0 : 1 };   // 1: cancelled
  } catch (e) {
    console.error("Saving failed:", e);
    alert(print ? `The file could not be printed: ${e && e.message || e}` : `The file could not be saved: ${e && e.message || e}`);
    return { err_code: 1 };
  }
}
