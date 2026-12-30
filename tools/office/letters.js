// FoCT Virtual Labs - letters in the office editors. tools/setup.py puts this file in front of sdkjs/*/sdk-all-min.js
// and lets the editors' own code call it.
//
// The text of a character code. The editors used String.fromCharCode(), which cuts characters after the first 65,536 down
// to others: equations (their letters are such characters) came out all but empty, and emoji as boxes.
var foctChar = (code) => ((code >>>= 0) < 0x110000 ? String.fromCodePoint(code) : String.fromCharCode(code));

// What to draw at each character of a text. The editors measure and draw one character after the other, but in Indian
// scripts a consonant, its vowel signs and the consonants joined to it by a virama make one piece. The first character
// of a piece gets all of its text, the others "".
var foctPieces = (codes) => {
  const text = Array.from(codes, foctChar), indian = (c) => c >= 0x900 && c < 0xe00;
  if (!Array.prototype.some.call(codes, indian)) return text;
  const virama = [0x94d, 0x9cd, 0xa4d, 0xacd, 0xb4d, 0xc4d, 0xccd, 0xd4d, 0xdca];      // Tamil does not join consonants
  for (let i = 0, first = -1; i < codes.length; i++) {
    const c = codes[i], joiner = c === 0x200c || c === 0x200d;
    const last = codes[i - 1] === 0x200d ? codes[i - 2] : codes[i - 1];
    if (first >= 0 && (joiner || (indian(c) && (/\p{M}/u.test(text[i]) || virama.includes(last))))) {
      text[first] += text[i];
      text[i] = "";
    } else first = indian(c) ? i : -1;
  }
  return text;
};

// In PDFs such a piece goes by a number of its own, from the characters that nobody uses; foct.js looks it up in the list.
var foctCode = (piece) => {
  if (!foctCode.known.has(piece)) foctCode.known.set(piece, 0x100000 + foctCode.list.push(piece) - 1);
  return foctCode.known.get(piece);
};
foctCode.known = new Map();
foctCode.list = [];

// The lab's open font that is as wide as the given one, or at least of its kind, and its Microsoft twin.
var foctOpen = (font) => ([[/^(calibri|carlito|aptos (display|narrow)|arial narrow|gill sans|tw cen)/i, "Carlito"], [/^(cambria|caladea|calisto)/i, "Caladea"],
  [/courier|consol|mono|\bcode\b|typewriter/i, "Liberation Mono"],
  [/^(times|georgia|garamond|book|palatino|century(?! gothic)|constantia|baskerville|sitka|perpetua|rockwell|goudy|(liberation|aptos) serif)/i, "Liberation Serif"]]
  .find(([like]) => like.test(font)) || ["", "Liberation Sans"])[1];
var foctTwin = (font) => ({ Carlito: "Calibri", Caladea: "Cambria", "Liberation Mono": "Courier New", "Liberation Serif": "Times New Roman" })[foctOpen(font)] || "Arial";

// The fonts for a text, as the canvas wants them: the one that the file asks for and, if this PC does not have it, one like
// it. The editors had only SimSun there, a Chinese typewriter: files of today's Office came out in that or with its wide
// spaces, as their font Aptos belongs to Office alone. SimSun stays last, for Chinese.
var foctFont = (name) => {
  if (!foctFont.known.has(name)) foctFont.known.set(name, `"${String(name).replace(/["\\]/g, "")}", "${foctTwin(name)}", "${foctOpen(name)}", SimSun`);
  return foctFont.known.get(name);
};
foctFont.known = new Map();
// The editors have a list of fonts as well, and take Arial for all that are not in it: the new ones get their twin instead.
var foctListed = (name) => (/^(aptos|bierstadt|grandview|seaford|skeena|tenorite|carlito|caladea|liberation)\b/i.test(name) ? foctTwin(name) : name);

// The box of a letter: its width, how far it reaches above the line, its height and the width of its ink, in mm. The editors
// asked their own font engine, which cannot read the fonts here and answered 0 for every letter: exponents stood on the line
// ("x2"), limits lay on top of their integral, and the letter of a drop cap got the size 0. The browser's canvas knows. It
// measures large letters, as it rounds the boxes to whole pixels. style: 1 bold, 2 italic; keys: the editor's names for the numbers.
var foctBox = (code, font, size, style, keys) => {
  const css = `${style & 2 ? "italic " : ""}${style & 1 ? "bold " : ""}1000px ${foctFont(font)}`, letter = foctChar(code);
  let box = foctBox.known.get(css + letter);
  if (!box) {
    const canvas = foctBox.canvas ||= document.createElement("canvas").getContext("2d");
    canvas.font = css;
    const m = canvas.measureText(letter);
    box = [m.width, m.actualBoundingBoxAscent, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, m.actualBoundingBoxLeft + m.actualBoundingBoxRight, 0, 0];
    foctBox.known.set(css + letter, box);
  }
  return Object.fromEntries(keys.map((key, i) => [key, box[i] * size / 1000 * 25.4 / 72]));
};
foctBox.known = new Map();

// The format of a date that keeps itself up to date, as Word spells it in the file: MM are months and mm minutes, HH counts to
// 24 and hh to 12. The editors have most formats in Excel's spelling: Word showed "dd/mm/yyyy" with the minutes in the middle.
var foctPicture = (format) => {
  const parts = format.split(/("[^"]*"|\\.|am\/pm|d+|m+|y+|h+|s+)/i), noon = /am\/pm/i.test(format);
  return parts.map((part, i) => {
    if (!(i % 2) || /^am/i.test(part)) return part;
    if (part[0] === '"') return `'${part.slice(1, -1)}'`;
    if (part[0] === "\\") return part[1];
    const kind = part[0].toLowerCase();
    if (kind === "h") return (noon ? "h" : "H").repeat(part.length);
    if (kind === "m") return (/^h/i.test(parts[i - 2] || "") || /^s/i.test(parts[i + 2] || "") ? "m" : "M").repeat(part.length);
    return part.toLowerCase().slice(0, 4);
  }).join("");
};

// The bytes of a part of the file that the editor passes over with skip(), to give them back when it is saved. place, byte
// and seek are the names of the stream's position and of the functions that read a byte and go to a position.
var foctKeep = (stream, place, byte, seek, skip, kind) => {
  const bytes = [kind], start = stream[place];
  skip();
  const end = stream[place];
  for (stream[seek](start); stream[place] < end;) bytes.push(stream[byte]());
  return bytes;
};
