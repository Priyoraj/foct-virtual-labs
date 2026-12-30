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
