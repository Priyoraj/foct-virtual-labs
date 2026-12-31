// Reads Octave / MATLAB text without running it: blocks, brackets, strings and comments. For the >> prompt (is this line
// complete?), for functions at the end of a script (MATLAB knows them from the start, Octave only when it gets there),
// and for files that only define a function.

const OPEN = new Set(["if", "for", "parfor", "while", "switch", "try", "do", "unwind_protect", "function", "classdef", "spmd"]);
const IN_CLASS = new Set(["properties", "methods", "events", "enumeration"]);
const CLOSE = /^(end|endif|endfor|endparfor|endwhile|endswitch|end_try_catch|end_unwind_protect|endfunction|endclassdef|endspmd|endproperties|endmethods|endevents|endenumeration|until)$/;

/** Walks through the text: { depth, brackets, more, string, blocks: [{ word, start, end, line, top }] , code: [positions of top-level commands] }. */
export function scan(text) {
  const n = text.length, stack = [], blocks = [], commands = [];
  let i = 0, line = 1, brackets = [], start = true, value = false, more = false, comment = 0;
  const lineEnd = (from) => { const e = text.indexOf("\n", from); return e < 0 ? n : e; };
  while (i < n) {
    const c = text[i];
    if (c === "\n") { line++; i++; more = false; if (!brackets.length || brackets[brackets.length - 1] !== "(") { start = !brackets.length; } value = false; continue; }
    // a block comment: %{ and %} alone on their lines
    if ((c === "%" || c === "#") && /^[%#]\{[ \t\r]*$/.test(text.slice(i, lineEnd(i))) && !text.slice(text.lastIndexOf("\n", i - 1) + 1, i).trim()) {
      comment = 1; i = lineEnd(i);
      while (i < n && comment) { line++; const e = lineEnd(i + 1), l = text.slice(i + 1, e).trim(); if (/^[%#]\{$/.test(l)) comment++; else if (/^[%#]\}$/.test(l)) comment--; i = e; }
      continue;
    }
    if (c === "%" || c === "#") { i = lineEnd(i); continue; }
    if (c === "." && text.startsWith("...", i)) { i = lineEnd(i); more = true; if (i < n) { i++; line++; more = i >= n || !text.slice(i).trim(); } continue; }
    if (c === " " || c === "\t" || c === "\r") { if (brackets.length && brackets[brackets.length - 1] !== "(") value = false; i++; continue; }
    if (c === '"' || (c === "'" && !value)) {
      if (start && !stack.length) commands.push(i);
      let k = i + 1;
      for (; k < n && text[k] !== "\n"; k++) { if (c === '"' && text[k] === "\\") k++; else if (text[k] === c) { if (text[k + 1] === c) k++; else break; } }
      i = Math.min(n, k + 1); value = true; start = false;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const w = /^\w+/.exec(text.slice(i, i + 200))[0], field = text[i - 1] === "." && value !== "op", at = i;
      i += w.length;
      if (!brackets.length && !field) {
        const top = stack[stack.length - 1];
        if (OPEN.has(w) || (IN_CLASS.has(w) && start && top && top.word === "classdef")) {
          if (!stack.length && w !== "function" && w !== "classdef") commands.push(at);
          stack.push({ word: w, start: at, line, top: !stack.length });
          start = w === "try" || w === "do" || w === "unwind_protect"; value = false;
          continue;
        }
        if (CLOSE.test(w)) { const b = stack.pop(); if (b) { b.end = i; blocks.push(b); } start = false; value = false; continue; }
        if (start && !stack.length) commands.push(at);
        // command syntax: "hold on", "title 'My plot'": the rest of the line is plain text
        if (start && /^[ \t]+[A-Za-z_'"\-.\/~]/.test(text.slice(i, i + 40)) && !/^[ \t]+([-+*\/\\^=<>&|~!.]=?|==)[ \t]/.test(text.slice(i, i + 40)) && !/^(else|elseif|case|otherwise|catch|return|break|continue|global|persistent)$/.test(w)
          && !/^[ \t]+[A-Za-z_]\w*[ \t]*=/.test(text.slice(i, i + 80))) {
          let k = i;
          for (let q = ""; k < n && text[k] !== "\n"; k++) { if (q) { if (text[k] === q) q = ""; } else if (text[k] === "'" || text[k] === '"') q = text[k]; else if (/[;,%#]/.test(text[k])) break; }
          i = k; start = false; value = false;
          continue;
        }
        if (/^(else|otherwise|catch|global|persistent)$/.test(w)) { start = true; value = false; continue; }
      }
      start = false; value = true;
      continue;
    }
    if (start && !stack.length && !brackets.length && !/[;,]/.test(c)) commands.push(i);
    if (/\d/.test(c)) { i += /^(\d+\.?\d*([eEdD][+-]?\d+)?|0[xXbB][\da-fA-F]+)/.exec(text.slice(i, i + 60))[0].length; value = true; start = false; continue; }
    if ("([{".includes(c)) { brackets.push(c); value = false; start = false; i++; continue; }
    if (")]}".includes(c)) { brackets.pop(); value = true; start = false; i++; continue; }
    if (c === "'") { value = true; i++; continue; }                                     // transpose
    if ((c === ";" || c === ",") && !brackets.length) { start = true; value = false; i++; continue; }
    if (c === "." && /[A-Za-z_(]/.test(text[i + 1] || "")) { i++; continue; }           // a field: keeps "value"
    value = false; start = false; i++;
  }
  return { depth: stack.length, open: stack, brackets: brackets.length, more: more || comment > 0, blocks, commands };
}

/** Whether a line at the >> prompt needs more lines. */
export function unfinished(text) {
  const s = scan(text);
  return s.depth > 0 || s.brackets > 0 || s.more;
}

/** What a program file is: "script", "function" (it only defines functions: [name, number of inputs] of the first), or "classdef". */
export function kindOf(text) {
  const s = scan(text), funs = [...s.blocks, ...s.open].filter((b) => b.word === "function" && b.top).sort((a, b) => a.start - b.start), cls = [...s.blocks, ...s.open].some((b) => b.word === "classdef" && b.top);
  if (cls) return { kind: "classdef" };
  // functions without an end of their own: everything up to the next one belongs to them
  const loose = s.open.some((b) => b.word === "function");
  if (!funs.length || (s.commands.length && !(loose && s.commands.every((c) => c > funs[0].start)))) return { kind: "script" };
  const m = /^function\s+(?:(?:\[[^\]]*\]|\w+)\s*=\s*)?([\w.]+)\s*(?:\(([^)]*)\))?/.exec(text.slice(funs[0].start));
  return { kind: "function", name: m ? m[1] : "", inputs: m && m[2] && m[2].trim() ? m[2].split(",").length : 0, loose };
}

/** The functions of a script that stand after its first command, at their own lines (the rest are empty lines), or "". */
export function functionsFirst(text) {
  const s = scan(text), first = s.commands[0] ?? Infinity;
  const late = s.blocks.filter((b) => b.word === "function" && b.top && b.start > first).sort((a, b) => a.start - b.start);
  let out = "", at = 0;
  for (const b of late) { out += text.slice(at, b.start).replace(/[^\n]+/g, "") + text.slice(b.start, b.end); at = b.end; }
  return out && out + "\n";
}

/** The names that a program uses without giving them a value itself: possibly functions. */
export function namesIn(text) {
  const t = text.replace(/^[ \t]*[%#]\{[ \t]*$[^]*?^[ \t]*[%#]\}[ \t]*$/gm, "").replace(/"(?:[^"\\\n]|\\.|"")*"|(^|[=(,;\[{\s])'(?:[^'\n]|'')*'/gm, "$1 0").replace(/[%#].*$/gm, "").replace(/\.\s*[A-Za-z_]\w*/g, " ");
  const used = new Set(t.match(/\b[A-Za-z]\w*/g) || []);
  for (const m of t.matchAll(/(?:^|[;,\n(])\s*(?:\[([^\]=]*)\]|([A-Za-z]\w*)\s*(?:\([^=\n]*\)|\{[^=\n]*\})?)\s*=(?!=)/g)) for (const n of (m[1] || m[2]).match(/[A-Za-z]\w*/g) || []) used.delete(n);
  for (const m of t.matchAll(/^\s*function\b[^=\n(]*=?\s*([A-Za-z]\w*)?\s*(?:\(([^)]*)\))?/gm)) for (const n of `${m[1] || ""} ${m[2] || ""}`.match(/[A-Za-z]\w*/g) || []) used.delete(n);
  for (const m of t.matchAll(/@\s*\(([^)]*)\)/g)) for (const n of m[1].match(/[A-Za-z]\w*/g) || []) used.delete(n);
  return used;
}

const TEX = { "@": "@", "{": "{", "}": "}", "*": "", ":": "", "/": "", "-": "" };
/** Octave's help texts (Texinfo) as plain text. */
export function fromTexinfo(t) {
  const args = (s) => s.replace(/@var\{([^{}]*)\}/g, (_, v) => v.toUpperCase()).replace(/@dots\{\}/g, "...").replace(/@@/g, "@");
  let x = t.replace(/\r/g, "").replace(/^ /gm, "").replace(/@ /g, " ").replace(/^@c .*\n/gm, "").replace(/^\s*-\*-\s*texinfo\s*-\*-\s*\n?/, "");
  x = x.replace(/@tex\b[\s\S]*?@end tex\n?/g, "").replace(/@ifinfo\b|@end ifinfo|@ifnottex\b|@end ifnottex|@ifset \w+|@end ifset|@group|@end group/g, "").replace(/@ifhtml\b[\s\S]*?@end ifhtml\n?/g, "").replace(/@ifclear \w+[\s\S]*?@end ifclear\n?/g, "").replace(/^@(cindex|opindex|findex|kindex|anchor|xbackslashchar|seealso\{\}|noindent|need|page|sp|vskip).*\n/gm, "");
  x = x.replace(/^@deftypefnx?\s*\{[^}]*\}\s*(.*)$/gm, (_, s) => " -- " + args(s.replace(/\{((?:@var\{[^{}]*\}|[^{}])*)\}/g, "$1").replace(/@var\{([^{}]*)\}/g, (_a, v) => v.toUpperCase())).trim());
  x = x.replace(/^@end \w+.*$/gm, "").replace(/^@(example|smallexample|display|format|verbatim|quotation|table.*|itemize.*|enumerate.*|multitable.*|float.*|deftypefn.*)$/gm, "").replace(/^@itemx?\s*(.*)$/gm, "  * $1").replace(/@tab/g, "  ");
  for (let k = 0; k < 6; k++) x = x.replace(/@(\w+)\{([^{}]*)\}/g, (_, c, v) => {
    if (c === "var") return v.toUpperCase();
    if (c === "code" || c === "qcode" || c === "samp" || c === "command" || c === "option" || c === "env" || c === "file") return `'${v.replace(/^"(.*)"$/, "$1")}'`;
    if (c === "dots" || c === "ldots") return "...";
    if (c === "pi") return "pi"; if (c === "times") return "x"; if (c === "leq") return "<="; if (c === "geq") return ">="; if (c === "backslashchar") return "\\"; if (c === "result") return "=>"; if (c === "print") return "-|"; if (c === "error") return "error->"; if (c === "minus") return "-"; if (c === "copyright") return "(C)"; if (c === "equiv") return "==";
    if (c === "ref" || c === "xref" || c === "pxref") return v.split(",")[0].replace(/^X/, "");
    if (c === "seealso") return "See also: " + v.replace(/@ref\{/g, "").trim();
    if (c === "url" || c === "uref") return v.split(",")[0];
    return v;
  });
  return x.replace(/@([@{}*:\/-])/g, (_, c) => TEX[c]).replace(/@w\b|@dfn/g, "").replace(/``|''/g, '"').replace(/^ (?=\S)/gm, "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
