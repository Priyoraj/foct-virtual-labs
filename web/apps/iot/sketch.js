// FoCT Virtual Labs - IoT Lab: an Arduino sketch (.ino) as the compiler sees it, the way the Arduino IDE makes it:
// #include <Arduino.h> at the top, prototypes of its functions before the first one, and #line throughout so that the
// compiler's messages point at the editor's lines. Used by both builds (the Uno's avr-gcc, the ESP32's clang).

/** Comments and strings blanked out (lines kept), so that braces and words in them do not count. */
export function code(text) {
  return text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (m) => m.replace(/[^\n]/g, " "));
}
const NOT_FUNCTIONS = new Set(["if", "for", "while", "switch", "catch", "return", "do", "else", "sizeof"]);

/** The functions an .ino defines at its top level: [{ line, proto }], line of each one's first line. */
export function functions(text) {
  const src = code(text), out = [];
  let depth = 0, head = 0, paren = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "(") paren++;
    else if (c === ")") paren = Math.max(0, paren - 1);
    else if (c === "#" && depth === 0 && /(^|\n)[ \t]*$/.test(src.slice(Math.max(0, i - 200), i))) {
      const end = src.indexOf("\n", i);                   // a preprocessor line (with its continuations)
      let j = end < 0 ? src.length : end;
      while (j < src.length && src[j - 1] === "\\") { const k = src.indexOf("\n", j + 1); j = k < 0 ? src.length : k; }
      i = j; head = j + 1; continue;
    } else if (c === ";" && depth === 0 && paren === 0) head = i + 1;
    else if (c === "{") {
      if (depth === 0 && paren === 0) {
        const h = src.slice(head, i);
        const m = /^\s*((?:[A-Za-z_][\w:<>,*&\s]*?[\s*&])??)([A-Za-z_]\w*)\s*\(([^{};]*)\)\s*(const\s*)?$/.exec(h);
        if (m && m[1].trim() && !NOT_FUNCTIONS.has(m[2]) && !/::|\b(class|struct|union|enum|namespace|typedef|template|operator)\b|=/.test(h.replace(/\([^]*\)/, "()"))
            && !/\b(return|else|new|delete)\s*$/.test(m[1])) {
          const params = m[3].replace(/=[^,()]*(\([^()]*\))?[^,()]*/g, "").replace(/\s+/g, " ").trim();
          const lead = h.length - h.trimStart().length;
          out.push({ line: src.slice(0, head + lead).split("\n").length, proto: `${m[1].replace(/\s+/g, " ").trim()} ${m[2]}(${params});` });
        }
      }
      depth++;
    } else if (c === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && paren === 0) head = i + 1;
    }
  }
  return out;
}

/** The .ino as the compiler sees it: Arduino.h, the prototypes before the first function, #line throughout. */
export function sketchCpp(name, text) {
  const fns = functions(text);
  const lines = text.split("\n");
  const q = JSON.stringify(name);
  if (!fns.length) return `#include <Arduino.h>\n#line 1 ${q}\n${text}\n`;
  const at = fns[0].line;
  const protos = fns.map((f) => f.proto).join("\n");
  return `#include <Arduino.h>\n#line 1 ${q}\n${lines.slice(0, at - 1).join("\n")}${at > 1 ? "\n" : ""}${protos}\n#line ${at} ${q}\n${lines.slice(at - 1).join("\n")}\n`;
}
