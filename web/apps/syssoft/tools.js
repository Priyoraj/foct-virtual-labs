// FoCT Virtual Labs - System Software Lab: the reference tools. Each takes the text a student would give their own
// program and returns what that program should produce, table by table:
//   assemblePseudo(text)          a two-pass assembler for D. M. Dhamdhere's hypothetical machine (SPPU, MU, GTU)
//   macroProcess(text)            a two-pass macro processor: MNT, MDT, PNTAB, KPDTAB, APTAB and the expansion
//   assembleSic(text, {xe})       a two-pass SIC or SIC/XE assembler (Beck): literals, BASE, EQU, ORG, CSECT,
//                                 EXTDEF/EXTREF, and the object program (H, D, R, T, M, E records)
//   loadObject(text, options)     absolute, relocating and linking loaders: ESTAB and the memory they fill
//   SicMachine                    runs a loaded SIC/XE program one instruction at a time, with devices
// The lab's checks run the student's program on test inputs and compare what it prints with these.
// During an exam the lab server sends this file without tools (server/exam_mode.py).

const hx = (n, w) => (n < 0 ? (n + 2 ** (4 * w)) : n).toString(16).toUpperCase().padStart(w, "0").slice(-w);
const dec3 = (n) => String(n).padStart(3, "0");
const comment = (line) => /^\s*([.;*#]|\/\/)/.test(line);

// ================================================================ Dhamdhere's hypothetical machine
export const PSEUDO = {
  IS: { STOP: 0, ADD: 1, SUB: 2, MULT: 3, MOVER: 4, MOVEM: 5, COMP: 6, BC: 7, DIV: 8, READ: 9, PRINT: 10 },
  AD: { START: 1, END: 2, ORIGIN: 3, EQU: 4, LTORG: 5 },
  DL: { DC: 1, DS: 2 },
  REG: { AREG: 1, BREG: 2, CREG: 3, DREG: 4 },
  CC: { LT: 1, LE: 2, EQ: 3, GT: 4, GE: 5, ANY: 6 },
};
const classOf = (m) => (m in PSEUDO.IS ? "IS" : m in PSEUDO.AD ? "AD" : m in PSEUDO.DL ? "DL" : "");
const two = (n) => String(n).padStart(2, "0");

/** Pass I and Pass II of a two-pass assembler for the hypothetical machine. */
export function assemblePseudo(text) {
  const rows = [], symtab = [], littab = [], pooltab = [1], errors = [];
  let lc = 0, ended = false;
  const symIndex = (name) => {
    let i = symtab.findIndex((s) => s.name === name);
    if (i < 0) { symtab.push({ name, address: null }); i = symtab.length - 1; }
    return i + 1;
  };
  const literalValue = (lit) => lit.replace(/^=/, "").replace(/^'(.*)'$/, "$1").replace(/^"(.*)"$/, "$1");
  const value = (expr, n) => {                       // SYMBOL, SYMBOL+k, SYMBOL-k or a number
    const m = /^([A-Za-z_]\w*)?\s*([+-]\s*\d+)?$/.exec(expr.trim());
    if (/^\d+$/.test(expr.trim())) return Number(expr);
    if (!m || !m[1]) { errors.push({ line: n, message: `cannot read "${expr}"` }); return 0; }
    const s = symtab.find((x) => x.name === m[1].toUpperCase());
    if (!s || s.address == null) { errors.push({ line: n, message: `${m[1]} is not defined yet` }); return 0; }
    return s.address + (m[2] ? Number(m[2].replace(/\s/g, "")) : 0);
  };
  const operandIc = (op, n) => {                     // (S,n), (L,n) or (C,v), and its use in Pass II
    const o = op.toUpperCase();
    if (o.startsWith("=")) {
      const v = literalValue(op);
      let i = littab.findIndex((l, k) => k + 1 >= pooltab[pooltab.length - 1] && l.value === v);
      if (i < 0) { littab.push({ literal: `='${v}'`, value: v, address: null }); i = littab.length - 1; }
      return { ic: `(L,${two(i + 1)})`, ref: { kind: "L", index: i + 1, offset: 0 } };
    }
    if (/^\d+$/.test(o)) return { ic: `(C,${Number(o)})`, ref: { kind: "C", value: Number(o) } };
    const m = /^([A-Z_]\w*)\s*([+-]\s*\d+)?$/.exec(o);
    if (!m) { errors.push({ line: n, message: `cannot read the operand "${op}"` }); return { ic: "", ref: null }; }
    const off = m[2] ? Number(m[2].replace(/\s/g, "")) : 0;
    const i = symIndex(m[1]);
    return { ic: `(S,${two(i)})${off ? (off > 0 ? "+" : "") + off : ""}`, ref: { kind: "S", index: i, offset: off } };
  };
  const placeLiterals = (n) => {                     // LTORG and END: the literals of the pool get addresses
    const start = pooltab[pooltab.length - 1];
    const out = [];
    for (let k = start - 1; k < littab.length; k++) {
      littab[k].address = lc;
      out.push({ n, lc, label: "", mnemonic: "", operands: [], source: littab[k].literal, ic: `(DL,01) (C,${littab[k].value})`,
                 literal: k + 1 });
      lc++;
    }
    if (littab.length >= start) pooltab.push(littab.length + 1);
    return out;
  };

  text.split(/\r?\n/).forEach((raw, idx) => {
    const n = idx + 1;
    if (ended || !raw.trim() || comment(raw)) return;
    const line = raw.replace(/\s*(;|\/\/).*$/, "");
    const tok = line.trim().split(/[\s,]+/).filter(Boolean);
    let label = "";
    if (!classOf(tok[0].toUpperCase())) label = tok.shift().toUpperCase();
    const mnemonic = (tok.shift() || "").toUpperCase(), operands = tok;
    const cls = classOf(mnemonic);
    const row = { n, lc: null, label, mnemonic, operands, source: raw.trim(), ic: "" };
    if (!cls) { errors.push({ line: n, message: `unknown mnemonic "${mnemonic}"` }); rows.push(row); return; }
    const define = (address) => {
      if (!label) return;
      const s = symtab[symIndex(label) - 1];
      if (s.address != null) errors.push({ line: n, message: `${label} is defined twice` });
      s.address = address;
    };
    if (cls === "AD") {
      const code = two(PSEUDO.AD[mnemonic]);
      if (mnemonic === "START") {
        lc = operands[0] ? value(operands[0], n) : 0;
        row.ic = `(AD,${code})` + (operands[0] ? ` (C,${lc})` : "");
        define(lc);
        rows.push(row);
      } else if (mnemonic === "END") {
        row.ic = `(AD,${code})`;
        rows.push(row, ...placeLiterals(n));
        ended = true;
      } else if (mnemonic === "LTORG") {
        row.ic = `(AD,${code})`;
        rows.push(row, ...placeLiterals(n));
      } else if (mnemonic === "ORIGIN") {
        row.ic = `(AD,${code}) ${operandIc(operands[0] || "0", n).ic}`;
        lc = value(operands[0] || "0", n);
        rows.push(row);
      } else if (mnemonic === "EQU") {
        row.ic = `(AD,${code}) ${operandIc(operands[0] || "0", n).ic}`;
        if (!label) errors.push({ line: n, message: "EQU needs a label" });
        define(value(operands[0] || "0", n));
        rows.push(row);
      }
      return;
    }
    row.lc = lc;
    define(lc);
    if (cls === "DL") {
      const v = operands[0] ? Number(String(operands[0]).replace(/^'(.*)'$/, "$1")) : 0;
      if (!Number.isFinite(v)) errors.push({ line: n, message: `"${operands[0]}" is not a number` });
      row.ic = `(DL,${two(PSEUDO.DL[mnemonic])}) (C,${v || 0})`;
      row.dl = { kind: mnemonic, value: v || 0 };
      lc += mnemonic === "DS" ? (v || 0) : 1;
      rows.push(row);
      return;
    }
    const op = PSEUDO.IS[mnemonic];
    let reg = 0, parts = [`(IS,${two(op)})`], ref = null;
    if (mnemonic === "STOP") {
      // no operands
    } else if (mnemonic === "READ" || mnemonic === "PRINT") {
      const o = operandIc(operands[0] || "", n);
      parts.push(o.ic);
      ref = o.ref;
    } else {
      const first = (operands[0] || "").toUpperCase();
      reg = mnemonic === "BC" ? PSEUDO.CC[first] : PSEUDO.REG[first];
      if (!reg) errors.push({ line: n, message: `"${operands[0] || ""}" is not a ${mnemonic === "BC" ? "condition code" : "register"}` });
      parts.push(`(${reg || 0})`);
      const o = operandIc(operands[1] || "", n);
      parts.push(o.ic);
      ref = o.ref;
    }
    row.ic = parts.filter(Boolean).join(" ");
    row.is = { op, reg, ref };
    lc++;
    rows.push(row);
  });
  if (!ended) errors.push({ line: 0, message: "the program has no END" });
  for (const s of symtab) if (s.address == null) errors.push({ line: 0, message: `${s.name} is used but never defined` });

  // Pass II: the target code
  const address = (ref) => {
    if (!ref) return 0;
    if (ref.kind === "C") return ref.value;
    if (ref.kind === "L") return littab[ref.index - 1]?.address ?? 0;
    return (symtab[ref.index - 1]?.address ?? 0) + ref.offset;
  };
  for (const r of rows) {
    if (r.is) r.code = `+ ${two(r.is.op)} ${r.is.reg} ${dec3(address(r.is.ref))}`;
    else if (r.dl) r.code = r.dl.kind === "DC" ? `+ 00 0 ${dec3(r.dl.value)}` : "";
    else if (r.literal) r.code = `+ 00 0 ${dec3(Number(littab[r.literal - 1].value) || 0)}`;
    else r.code = "";
  }
  return {
    rows, errors,
    symtab: symtab.map((s, i) => ({ index: i + 1, name: s.name, address: s.address })),
    littab: littab.map((l, i) => ({ index: i + 1, literal: l.literal, value: l.value, address: l.address })),
    pooltab: pooltab.slice(0, -1).length ? pooltab.slice(0, -1) : [1],
  };
}

// ================================================================ the macro processor
/** Pass I (MNT, MDT, PNTAB, KPDTAB, the program without definitions) and Pass II (the expansion) of a two-pass
 *  macro processor. Both ways of writing a definition work: MACRO on a line of its own with the prototype on the next
 *  line (Dhamdhere), or "NAME MACRO &A,&B" (Beck). */
export function macroProcess(text) {
  const mnt = [], mdt = [], kpdtab = [], pntab = {}, ic = [], errors = [], calls = [], expanded = [];
  const lines = text.split(/\r?\n/);
  const known = (w) => {                             // an operation, not a label
    const u = (w || "").toUpperCase().replace(/^\+/, "");
    return u === "MACRO" || u === "MEND" || !!classOf(u) || u in SIC_OPS || DIRECTIVES.has(u) || mnt.some((m) => m.name === u);
  };
  const fields = (line) => {                         // label (or ""), mnemonic, operand text
    const s = line.replace(/\s*(;|\/\/).*$/, "");
    const toks = s.trim().split(/\s+/);
    if (/^\s/.test(s) || known(toks[0]) || toks.length === 1) return { label: "", mnemonic: toks[0] || "", rest: toks.slice(1).join(" ") };
    return { label: toks[0], mnemonic: toks[1] || "", rest: toks.slice(2).join(" ") };
  };
  const splitArgs = (rest) => (rest ? rest.split(/\s*,\s*/).map((x) => x.trim()).filter((x) => x !== "") : []);
  const params = {};                                 // macro -> [{ name, keyword, default }]

  // ---- pass 1: the definitions go into the tables, the rest of the program into the intermediate code
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i], n = i + 1;
    if (!raw.trim() || comment(raw)) { i++; continue; }
    const f = fields(raw);
    if (f.mnemonic.toUpperCase() !== "MACRO") { ic.push(raw.replace(/\s+$/, "")); i++; continue; }
    let proto, protoLine = n;
    if (f.label) {                                   // Beck: NAME MACRO &A,&B
      proto = { label: "", name: f.label, args: splitArgs(f.rest) };
      i++;
    } else {                                         // Dhamdhere: MACRO, then the prototype on the next line
      i++;
      while (i < lines.length && (!lines[i].trim() || comment(lines[i]))) i++;
      if (i >= lines.length) { errors.push({ line: n, message: "MACRO without a prototype" }); break; }
      protoLine = i + 1;
      const toks = lines[i].trim().split(/\s+/);
      let label = "";
      if (toks[0].startsWith("&") && toks.length > 1) label = toks.shift();
      proto = { label, name: toks.shift(), args: splitArgs(toks.join(" ")) };
      i++;
    }
    const name = proto.name.toUpperCase();
    if (mnt.some((m) => m.name === name)) errors.push({ line: protoLine, message: `macro ${name} is defined twice` });
    const list = [];
    if (proto.label) list.push({ name: proto.label.replace(/^&/, "").toUpperCase(), keyword: false, label: true });
    for (const p of proto.args) {
      const m = /^&?([A-Za-z_]\w*)\s*(=\s*(.*))?$/.exec(p);
      if (!m) { errors.push({ line: protoLine, message: `cannot read the parameter "${p}"` }); continue; }
      list.push({ name: m[1].toUpperCase(), keyword: m[2] !== undefined, default: (m[3] || "").trim() });
    }
    const keywords = list.filter((p) => p.keyword);
    const entry = { name, pp: list.length - keywords.length, kp: keywords.length, mdtp: mdt.length + 1,
                    kpdtp: keywords.length ? kpdtab.length + 1 : 0 };
    kpdtab.push(...keywords.map((k) => ({ name: k.name, default: k.default })));
    pntab[name] = list.map((p) => p.name);
    params[name] = list;
    let closed = false;
    while (i < lines.length) {
      const body = lines[i];
      i++;
      if (!body.trim() || comment(body)) continue;
      if (fields(body).mnemonic.toUpperCase() === "MEND") { mdt.push({ text: "MEND" }); closed = true; break; }
      const model = body.trim().replace(/&([A-Za-z_]\w*)/g, (all, p) => {
        const k = pntab[name].indexOf(p.toUpperCase());
        if (k < 0) { errors.push({ line: i, message: `&${p} is not a parameter of ${name}` }); return all; }
        return `(P,${k + 1})`;
      });
      mdt.push({ text: model.replace(/\s+/g, " ") });
    }
    if (!closed) errors.push({ line: protoLine, message: `macro ${name} has no MEND` });
    mnt.push(entry);
  }

  // ---- pass 2: each call is replaced by its macro's body, with the actual parameters (calls inside a body too)
  const expand = (line, depth, out) => {
    const f = fields(line);
    const name = f.mnemonic.toUpperCase();
    const m = mnt.find((x) => x.name === name);
    if (!m) { out.push({ text: line.replace(/\s+$/, ""), call: false }); return; }
    if (depth > 20) { errors.push({ line: 0, message: `${name} calls itself without end` }); return; }
    const list = params[name], aptab = list.map(() => "");
    const positional = list.map((p, k) => (!p.keyword && !p.label ? k : -1)).filter((k) => k >= 0);
    const labelParam = list.findIndex((p) => p.label);
    if (labelParam >= 0) aptab[labelParam] = f.label;
    let pos = 0;
    for (const a of splitArgs(f.rest)) {
      const kw = /^&?([A-Za-z_]\w*)\s*=\s*(.*)$/.exec(a);
      const k = kw ? list.findIndex((p) => p.keyword && p.name === kw[1].toUpperCase()) : -1;
      if (k >= 0) { aptab[k] = kw[2].trim(); continue; }
      if (kw) { errors.push({ line: 0, message: `${name} has no keyword parameter ${kw[1]}` }); continue; }
      if (pos >= positional.length) { errors.push({ line: 0, message: `${name} is called with too many arguments: ${line.trim()}` }); continue; }
      aptab[positional[pos++]] = a;
    }
    list.forEach((p, k) => { if (p.keyword && aptab[k] === "") aptab[k] = p.default; });
    calls.push({ name, line: line.trim(), aptab: list.map((p, k) => ({ index: k + 1, parameter: p.name, value: aptab[k] })) });
    let label = labelParam >= 0 ? "" : f.label;      // a call's label goes on the first statement it becomes
    for (let k = m.mdtp - 1; k < mdt.length && mdt[k].text !== "MEND"; k++) {
      const t = mdt[k].text.replace(/\(P,(\d+)\)/g, (all, x) => aptab[Number(x) - 1] ?? "");
      const sub = [];
      expand(t, depth + 1, sub);
      for (const s of sub) {
        out.push({ text: (label ? label + " " : "") + s.text.trim(), call: true });
        label = "";
      }
    }
  };
  for (const line of ic) expand(line, 0, expanded);
  return {
    mnt: mnt.map((m, k) => ({ index: k + 1, ...m })),
    mdt: mdt.map((m, k) => ({ index: k + 1, text: m.text })),
    pntab, kpdtab: kpdtab.map((k, x) => ({ index: x + 1, ...k })), ic, calls,
    expanded: expanded.map((e) => (e.call ? "+ " : "") + e.text), errors,
  };
}

// ================================================================ SIC and SIC/XE
// mnemonic: [opcode, format (1, 2 or 3 for 3/4), SIC has it]
export const SIC_OPS = {
  ADD: [0x18, 3, 1], ADDF: [0x58, 3, 0], ADDR: [0x90, 2, 0], AND: [0x40, 3, 1], CLEAR: [0xB4, 2, 0], COMP: [0x28, 3, 1],
  COMPF: [0x88, 3, 0], COMPR: [0xA0, 2, 0], DIV: [0x24, 3, 1], DIVF: [0x64, 3, 0], DIVR: [0x9C, 2, 0], FIX: [0xC4, 1, 0],
  FLOAT: [0xC0, 1, 0], HIO: [0xF4, 1, 0], J: [0x3C, 3, 1], JEQ: [0x30, 3, 1], JGT: [0x34, 3, 1], JLT: [0x38, 3, 1],
  JSUB: [0x48, 3, 1], LDA: [0x00, 3, 1], LDB: [0x68, 3, 0], LDCH: [0x50, 3, 1], LDF: [0x70, 3, 0], LDL: [0x08, 3, 1],
  LDS: [0x6C, 3, 0], LDT: [0x74, 3, 0], LDX: [0x04, 3, 1], LPS: [0xD0, 3, 0], MUL: [0x20, 3, 1], MULF: [0x60, 3, 0],
  MULR: [0x98, 2, 0], NORM: [0xC8, 1, 0], OR: [0x44, 3, 1], RD: [0xD8, 3, 1], RMO: [0xAC, 2, 0], RSUB: [0x4C, 3, 1],
  SHIFTL: [0xA4, 2, 0], SHIFTR: [0xA8, 2, 0], SIO: [0xF0, 1, 0], SSK: [0xEC, 3, 0], STA: [0x0C, 3, 1], STB: [0x78, 3, 0],
  STCH: [0x54, 3, 1], STF: [0x80, 3, 0], STI: [0xD4, 3, 0], STL: [0x14, 3, 1], STS: [0x7C, 3, 0], STSW: [0xE8, 3, 1],
  STT: [0x84, 3, 0], STX: [0x10, 3, 1], SUB: [0x1C, 3, 1], SUBF: [0x5C, 3, 0], SUBR: [0x94, 2, 0], SVC: [0xB0, 2, 0],
  TD: [0xE0, 3, 1], TIO: [0xF8, 1, 0], TIX: [0x2C, 3, 1], TIXR: [0xB8, 2, 0], WD: [0xDC, 3, 1],
};
export const SIC_REGS = { A: 0, X: 1, L: 2, B: 3, S: 4, T: 5, F: 6, PC: 8, SW: 9 };
const DIRECTIVES = new Set(["START", "END", "BYTE", "WORD", "RESB", "RESW", "BASE", "NOBASE", "LTORG", "EQU", "ORG", "CSECT",
  "EXTDEF", "EXTREF", "USE"]);
const NO_OPERAND = new Set(["RSUB", "FIX", "FLOAT", "HIO", "NORM", "SIO", "TIO", "LTORG", "NOBASE", "CSECT"]);
const isOp = (t) => { const u = t.toUpperCase().replace(/^\+/, ""); return u in SIC_OPS || DIRECTIVES.has(u); };

function sicFields(raw) {                            // label, op, operand (C'..' may hold spaces); the rest is a comment
  const s = raw.replace(/\t/g, " ");
  const toks = [];
  let k = 0;
  while (k < s.length && toks.length < 3) {
    while (s[k] === " ") k++;
    if (k >= s.length) break;
    let j = k;
    if (/^[=]?[CcXx]'/.test(s.slice(k))) { j = s.indexOf("'", s.indexOf("'", k) + 1) + 1 || s.length; while (j < s.length && s[j] !== " ") j++; }
    else while (j < s.length && s[j] !== " ") j++;
    toks.push({ text: s.slice(k, j), at: k });
    k = j;
  }
  let label = "", op = "", operand = "";
  if (!toks.length) return null;
  if (toks[0].at > 0 || isOp(toks[0].text)) { op = toks[0].text; operand = toks[1]?.text || ""; }
  else { label = toks[0].text; op = toks[1]?.text || ""; operand = toks[2]?.text || ""; }
  if (NO_OPERAND.has(op.toUpperCase().replace(/^\+/, ""))) operand = "";
  return { label: label.toUpperCase(), op: op.toUpperCase(), operand: /^[=]?[Cc]'/.test(operand) ? operand.replace(/^(=?)[Cc]/, "$1C") : operand.toUpperCase() };
}

function byteData(operand) {                         // BYTE C'EOF' or X'F1' -> hex
  const c = /^C'(.*)'$/.exec(operand), x = /^X'([0-9A-Fa-f]*)'$/i.exec(operand);
  if (c) return Array.from(c[1], (ch) => hx(ch.charCodeAt(0) & 255, 2)).join("");
  if (x) return x[1].toUpperCase().length % 2 ? null : x[1].toUpperCase();
  return null;
}

/** A two-pass SIC (xe: false) or SIC/XE assembler. */
export function assembleSic(text, { xe = true } = {}) {
  const errors = [], sections = [];
  let sec = null;
  const newSection = (name, n) => {
    sec = { name: name || "", start: 0, loc: 0, length: 0, symtab: new Map(), littab: [], pool: [], extdef: [], extref: [], rows: [],
            line: n, end: null };
    sections.push(sec);
  };
  // expression: terms of symbols, numbers and *, joined by + and -; returns { value, rel (relocatable count), ext: [[sign, sym]] }
  const evalExpr = (expr, row, pass2) => {
    const out = { value: 0, rel: 0, ext: [], ok: true };
    const parts = expr.replace(/\s+/g, "").match(/[+-]?[^+-]+/g) || [];
    for (const p of parts) {
      const sign = p[0] === "-" ? -1 : 1, term = p.replace(/^[+-]/, "");
      if (/^\d+$/.test(term)) out.value += sign * Number(term);
      else if (term === "*") { out.value += sign * row.loc; out.rel += sign; }
      else if (sec.symtab.has(term)) { const s = sec.symtab.get(term); out.value += sign * s.value; if (s.rel) out.rel += sign; }
      else if (sec.extref.includes(term)) out.ext.push([sign, term]);
      else { out.ok = false; if (pass2) errors.push({ line: row.n, message: `${term} is not defined` }); }
    }
    return out;
  };
  const placeLiterals = (n) => {
    for (const lit of sec.pool) {
      if (lit.address != null) continue;
      lit.address = sec.loc;
      sec.rows.push({ n, loc: sec.loc, label: "*", op: "", operand: lit.name, literal: lit, source: `*  ${lit.name}` });
      sec.loc += lit.hex.length / 2;
    }
    sec.pool = [];
  };

  // ---- pass 1
  const lines = text.split(/\r?\n/);
  let first = true;
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx], n = idx + 1;
    if (!raw.trim() || comment(raw)) continue;
    const f = sicFields(raw);
    if (!f) continue;
    const op = f.op.replace(/^\+/, ""), fmt4 = f.op.startsWith("+");
    if (first) {
      first = false;
      newSection(op === "START" ? f.label : "", n);
      if (op === "START") {
        sec.start = sec.loc = parseInt(f.operand || "0", 16) || 0;
        sec.rows.push({ n, loc: sec.loc, ...f, source: raw.trim() });
        continue;
      }
    }
    if (op === "CSECT") {
      placeLiterals(n);
      sec.length = sec.loc - sec.start;
      newSection(f.label, n);
      sec.rows.push({ n, loc: 0, ...f, source: raw.trim() });
      continue;
    }
    const row = { n, loc: sec.loc, ...f, op: f.op, source: raw.trim() };
    sec.rows.push(row);
    if (f.label && op !== "EQU") {
      if (sec.symtab.has(f.label)) errors.push({ line: n, message: `${f.label} is defined twice` });
      else sec.symtab.set(f.label, { value: sec.loc, rel: true });
    }
    if (op in SIC_OPS) {
      const [, format, sic] = SIC_OPS[op];
      if (!xe && (!sic || fmt4 || /^[#@=]/.test(f.operand))) errors.push({ line: n, message: `${f.op} ${f.operand} is SIC/XE, not SIC` });
      row.format = format === 3 ? (fmt4 ? 4 : 3) : format;
      if (fmt4 && format !== 3) errors.push({ line: n, message: `${op} has no format 4` });
      if (f.operand.startsWith("=")) {
        const name = f.operand.slice(1), hex = /^\d+$/.test(name) ? hx(Number(name), 6) : byteData(name);
        if (hex == null) errors.push({ line: n, message: `cannot read the literal ${f.operand}` });
        else if (!sec.littab.some((l) => l.name === f.operand)) { const lit = { name: f.operand, hex, address: null }; sec.littab.push(lit); sec.pool.push(lit); }
        else { const lit = sec.littab.find((l) => l.name === f.operand); if (lit.address == null && !sec.pool.includes(lit)) sec.pool.push(lit); }
      }
      sec.loc += row.format;
    } else if (op === "WORD") { sec.loc += 3; }
    else if (op === "RESW") { sec.loc += 3 * (parseInt(f.operand, 10) || 0); }
    else if (op === "RESB") { sec.loc += parseInt(f.operand, 10) || 0; }
    else if (op === "BYTE") {
      const h = byteData(f.operand);
      if (h == null) errors.push({ line: n, message: `cannot read the constant ${f.operand}` });
      else sec.loc += h.length / 2;
    } else if (op === "LTORG") { placeLiterals(n); }
    else if (op === "EQU") {
      const v = f.operand === "*" ? { value: sec.loc, rel: 1, ok: true, ext: [] } : evalExpr(f.operand, row, false);
      if (!v.ok) errors.push({ line: n, message: `EQU ${f.operand}: every symbol in it must be defined before` });
      if (f.label) sec.symtab.set(f.label, { value: v.value, rel: v.rel === 1 });
      row.loc = v.value;
      row.equ = true;
    } else if (op === "ORG") {
      const v = evalExpr(f.operand, row, false);
      if (!v.ok) errors.push({ line: n, message: `ORG ${f.operand}: every symbol in it must be defined before` });
      sec.loc = v.value;
    } else if (op === "EXTDEF") { sec.extdef.push(...f.operand.split(",").filter(Boolean)); }
    else if (op === "EXTREF") { sec.extref.push(...f.operand.split(",").filter(Boolean)); }
    else if (op === "END") { placeLiterals(n); row.loc = null; sec.end = row; break; }
    else if (op === "USE") { errors.push({ line: n, message: "program blocks (USE) are not part of this tool" }); }
    else if (op === "BASE" || op === "NOBASE" || op === "START") { /* pass 2 */ }
    else errors.push({ line: n, message: `unknown operation ${f.op}` });
  }
  if (!sec) return { sections: [], errors: [{ line: 0, message: "the program is empty" }], object: "", listing: [] };
  if (!sections[sections.length - 1].end) placeLiterals(0);
  for (const s of sections) if (s !== sec || !s.length) s.length = s.length || s.loc - s.start;
  sec.length = sec.loc - sec.start;

  // ---- pass 2
  const usesSections = sections.length > 1 || sections.some((s) => s.extdef.length || s.extref.length);
  const object = [];
  for (const s of sections) {
    sec = s;
    let base = null;
    const text = [], mods = [];
    let tStart = null, tHex = "";
    const flush = () => { if (tHex) text.push({ start: tStart, hex: tHex }); tStart = null; tHex = ""; };
    const emit = (loc, hex) => {
      if (tStart !== null && (loc !== tStart + tHex.length / 2 || tHex.length + hex.length > 60)) flush();
      if (tStart === null) tStart = loc;
      tHex += hex;
    };
    for (const row of s.rows) {
      const op = (row.op || "").replace(/^\+/, "");
      row.obj = "";
      if (row.literal) { row.obj = row.literal.hex; emit(row.loc, row.obj); continue; }
      if (op === "BASE") { const v = evalExpr(row.operand, row, true); base = v.value; continue; }
      if (op === "NOBASE") { base = null; continue; }
      if (op === "RESW" || op === "RESB" || op === "ORG") { flush(); continue; }
      if (op === "BYTE") { row.obj = byteData(row.operand) || ""; if (row.obj) emit(row.loc, row.obj); continue; }
      if (op === "WORD") {
        const v = evalExpr(row.operand, row, true);
        row.obj = hx(v.value & 0xFFFFFF, 6);
        emit(row.loc, row.obj);
        if (usesSections) {
          if (v.rel) mods.push({ loc: row.loc, len: 6, sym: (v.rel > 0 ? "+" : "-") + s.name });
          for (const [sign, sym] of v.ext) mods.push({ loc: row.loc, len: 6, sym: (sign > 0 ? "+" : "-") + sym });
        } else if (v.rel) mods.push({ loc: row.loc, len: 6 });
        continue;
      }
      if (!(op in SIC_OPS)) continue;
      const [code, format] = SIC_OPS[op];
      if (row.format === 1) { row.obj = hx(code, 2); emit(row.loc, row.obj); continue; }
      if (row.format === 2) {
        const args = row.operand.split(",").filter(Boolean);
        const reg = (a) => (a in SIC_REGS ? SIC_REGS[a] : /^\d+$/.test(a) ? Number(a) : (errors.push({ line: row.n, message: `${a} is not a register` }), 0));
        let r1 = 0, r2 = 0;
        if (op === "SHIFTL" || op === "SHIFTR") { r1 = reg(args[0]); r2 = (Number(args[1]) || 1) - 1; }
        else if (op === "SVC") r1 = Number(args[0]) || 0;
        else { r1 = reg(args[0] || "A"); if (args[1] !== undefined) r2 = reg(args[1]); }
        row.obj = hx(code, 2) + hx(r1, 1) + hx(r2, 1);
        emit(row.loc, row.obj);
        continue;
      }
      // format 3 or 4 (or SIC)
      let operand = row.operand, n = 1, i = 1, x = 0;
      if (op === "RSUB") operand = "";
      if (/,X$/.test(operand)) { x = 1; operand = operand.slice(0, -2); }
      if (operand.startsWith("#")) { n = 0; operand = operand.slice(1); }
      else if (operand.startsWith("@")) { i = 0; operand = operand.slice(1); }
      let ta = 0, rel = false, ext = [], constant = false;
      if (!operand) ta = 0;
      else if (operand.startsWith("=")) { const lit = s.littab.find((l) => l.name === operand); ta = lit?.address ?? 0; rel = true; }
      else if (/^\d+$/.test(operand)) { ta = Number(operand); constant = true; }
      else { const v = evalExpr(operand, row, true); ta = v.value; rel = v.rel !== 0; ext = v.ext; }
      if (!xe) {                                     // SIC: opcode, x bit and a 15-bit address
        row.obj = hx(code, 2) + hx((x << 15) | (ta & 0x7FFF), 4);
        emit(row.loc, row.obj);
        continue;
      }
      if (row.format === 4) {
        row.obj = hx(code | (n << 1) | i, 2) + hx((x << 3) | 1, 1) + hx(ta & 0xFFFFF, 5);
        if (usesSections) {
          if (rel && !constant) mods.push({ loc: row.loc + 1, len: 5, sym: "+" + s.name });
          for (const [sign, sym] of ext) mods.push({ loc: row.loc + 1, len: 5, sym: (sign > 0 ? "+" : "-") + sym });
        } else if (rel && !constant && !(n === 0 && i === 1 && !rel)) mods.push({ loc: row.loc + 1, len: 5 });
        emit(row.loc, row.obj);
        continue;
      }
      let b = 0, p = 0, disp = 0;
      if (!operand || constant) disp = ta;
      else if (ext.length) errors.push({ line: row.n, message: `${operand} is in another control section: use format 4 (+${op})` });
      else {
        const pc = row.loc + 3;
        if (ta - pc >= -2048 && ta - pc <= 2047) { p = 1; disp = ta - pc; }
        else if (base != null && ta - base >= 0 && ta - base <= 4095) { b = 1; disp = ta - base; }
        else errors.push({ line: row.n, message: `${row.operand} is too far for format 3: use format 4 (+${op}) or BASE` });
      }
      if (constant && ta > 4095) errors.push({ line: row.n, message: `${ta} does not fit in format 3: use format 4` });
      row.obj = hx(code | (n << 1) | i, 2) + hx((x << 3) | (b << 2) | (p << 1), 1) + hx(disp & 0xFFF, 3);
      emit(row.loc, row.obj);
    }
    flush();
    // the object program
    const pad = (sym) => sym.padEnd(6, " ").slice(0, 6);
    object.push(`H^${pad(s.name)}^${hx(s.start, 6)}^${hx(s.length, 6)}`);
    if (s.extdef.length) {
      for (let k = 0; k < s.extdef.length; k += 6) {
        object.push("D^" + s.extdef.slice(k, k + 6).map((d) => `${pad(d)}^${hx(s.symtab.get(d)?.value ?? 0, 6)}`).join("^"));
        for (const d of s.extdef.slice(k, k + 6)) if (!s.symtab.has(d)) errors.push({ line: s.line, message: `EXTDEF ${d}: ${d} is not defined in ${s.name}` });
      }
    }
    if (s.extref.length) object.push("R^" + s.extref.map(pad).join("^"));
    for (const t of text) object.push(`T^${hx(t.start, 6)}^${hx(t.hex.length / 2, 2)}^${t.hex.match(/.{1,8}/g)?.join("") ?? ""}`);
    for (const m of mods) object.push(`M^${hx(m.loc, 6)}^${hx(m.len, 2)}${m.sym ? "^" + m.sym : ""}`);
    if (s === sections[0]) {
      const endOp = s.end?.operand || sections[sections.length - 1].end?.operand || "";
      const e = endOp ? (s.symtab.get(endOp)?.value ?? s.start) : s.start;
      if (endOp && !s.symtab.has(endOp)) errors.push({ line: s.end?.n || 0, message: `END ${endOp}: ${endOp} is not defined` });
      object.push(`E^${hx(e, 6)}`);
    } else object.push("E");
  }
  const listing = [];
  for (const s of sections) for (const r of s.rows) listing.push({ n: r.n, section: s.name, loc: r.loc, label: r.label || "", op: r.op || "", operand: r.operand || "", obj: r.obj || "", source: r.source });
  return {
    sections: sections.map((s) => ({
      name: s.name, start: s.start, length: s.length,
      symtab: [...s.symtab].map(([name, v]) => ({ name, value: v.value, rel: v.rel })),
      littab: s.littab.map((l) => ({ name: l.name, hex: l.hex, length: l.hex.length / 2, address: l.address })),
      extdef: s.extdef, extref: s.extref,
    })),
    listing, object: object.join("\n"), errors: errors.sort((a, b) => a.line - b.line),
  };
}

// ================================================================ object programs and loaders
/** The records of an object program (with or without ^, with spaces or in Beck's fixed columns). */
export function parseObject(text) {
  const sections = [], errors = [];
  let cur = null;
  const HEX = /^[0-9A-Fa-f]+$/;
  for (const [k, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    const type = line.trim()[0].toUpperCase(), body = line.trim().slice(1);
    const caret = body.includes("^") ? body.replace(/^\^/, "").split("^").map((x) => x.trim()) : null;
    const words = body.trim().split(/\s+/);
    const need = (cond, msg) => { if (!cond) errors.push({ line: k + 1, message: msg }); return cond; };
    if (type === "H") {
      let name, start, length;
      if (caret) [name, start, length] = caret;
      else if (HEX.test(body.slice(6, 18)) && body.length >= 18) { name = body.slice(0, 6); start = body.slice(6, 12); length = body.slice(12, 18); }
      else [name, start, length] = words;
      start = parseInt(start, 16); length = parseInt(length, 16);
      if (!need(Number.isFinite(start) && Number.isFinite(length), "a Header record needs a name, a start address and a length")) continue;
      cur = { name: String(name || "").trim().toUpperCase(), start, length, defs: [], refs: [], text: [], mods: [], end: null };
      sections.push(cur);
    } else if (!cur) need(false, "the object program must begin with an H record");
    else if (type === "D") {
      const parts = caret || (words.length > 1 ? words : body.match(/.{1,12}/g)?.flatMap((x) => [x.slice(0, 6), x.slice(6)]) || []);
      for (let i = 0; i + 1 < parts.length; i += 2) cur.defs.push({ name: parts[i].trim().toUpperCase(), address: parseInt(parts[i + 1], 16) });
    } else if (type === "R") {
      const parts = caret || (words.length > 1 ? words : body.match(/.{1,6}/g) || []);
      for (const p of parts) if (p.trim()) cur.refs.push(p.trim().toUpperCase());
    } else if (type === "T") {
      let start, len, mask = null, hex;
      if (caret) {
        start = parseInt(caret[0], 16); len = parseInt(caret[1], 16);
        const rest = caret.slice(2);
        if (rest.length > 1 && /^[0-9A-Fa-f]{3}$/.test(rest[0])) { mask = parseInt(rest[0], 16); rest.shift(); }
        hex = rest.join("");
      } else if (/^[0-9A-Fa-f]{8}/.test(body)) { start = parseInt(body.slice(0, 6), 16); len = parseInt(body.slice(6, 8), 16); hex = body.slice(8); }
      else { start = parseInt(words[0], 16); len = parseInt(words[1], 16); hex = words.slice(2).join(""); }
      hex = (hex || "").replace(/\s/g, "");
      if (!need(Number.isFinite(start) && /^[0-9A-Fa-f]*$/.test(hex), "a Text record needs a start address, a length and hex digits")) continue;
      if (Number.isFinite(len) && hex.length / 2 !== len) errors.push({ line: k + 1, message: `the Text record at ${hx(start, 6)} says ${len} bytes but has ${hex.length / 2}` });
      cur.text.push({ start, hex: hex.toUpperCase(), mask });
    } else if (type === "M") {
      let addr, len, sym;
      if (caret) { addr = caret[0]; len = caret[1]; sym = caret.slice(2).join(""); }
      else if (/^[0-9A-Fa-f]{8}/.test(body)) { addr = body.slice(0, 6); len = body.slice(6, 8); sym = body.slice(8); }
      else { [addr, len] = words; sym = words.slice(2).join(""); }
      const l = parseInt(len, 16);
      cur.mods.push({ address: parseInt(addr, 16), length: Number.isFinite(l) ? l : 6, symbol: (sym || "").trim().toUpperCase() });
    } else if (type === "E") {
      const a = (caret ? caret[0] : body.trim()) || "";
      cur.end = a ? parseInt(a, 16) : null;
    } else errors.push({ line: k + 1, message: `unknown record type "${type}"` });
  }
  return { sections, errors };
}

/** Loads an object program: kind "absolute" (where the H record says), "relocating" (at address, applying M records
 *  or bit masks) or "linking" (several control sections from address, resolving external symbols). */
export function loadObject(text, { kind = "absolute", address = null } = {}) {
  const { sections, errors } = parseObject(text);
  const memory = new Map(), estab = [], log = [];
  if (!sections.length) return { memory, estab, log, errors: errors.length ? errors : [{ line: 0, message: "no H record" }], start: null };
  const progaddr = kind === "absolute" ? sections[0].start : (address ?? sections[0].start);
  // pass 1: the control sections' addresses, and their external symbols
  let csaddr = progaddr;
  for (const s of sections) {
    s.loadAt = kind === "absolute" ? s.start : csaddr;
    if (estab.some((e) => e.name === s.name)) errors.push({ line: 0, message: `the control section ${s.name} is there twice` });
    estab.push({ section: s.name, name: s.name, address: s.loadAt, length: s.length });
    for (const d of s.defs) {
      if (estab.some((e) => e.name === d.name)) errors.push({ line: 0, message: `${d.name} is defined twice` });
      estab.push({ section: s.name, name: d.name, address: s.loadAt + d.address - s.start });
    }
    csaddr += s.length;
  }
  // pass 2: the text, then the modifications
  for (const s of sections) {
    const delta = s.loadAt - s.start;
    for (const t of s.text) {
      const at = t.start + delta;
      for (let b = 0; b < t.hex.length / 2; b++) memory.set(at + b, parseInt(t.hex.substr(2 * b, 2), 16));
      if (t.mask != null && kind !== "absolute") {       // SIC relocation bits: one per 3-byte word
        for (let w = 0; w < 12 && 3 * w < t.hex.length / 2; w++) {
          if (!(t.mask & (1 << (11 - w)))) continue;
          const a = at + 3 * w;
          const v = ((memory.get(a) << 16) | (memory.get(a + 1) << 8) | memory.get(a + 2)) + delta;
          memory.set(a, (v >> 16) & 255); memory.set(a + 1, (v >> 8) & 255); memory.set(a + 2, v & 255);
          log.push(`relocated the word at ${hx(a, 6)} (bit mask)`);
        }
      }
    }
    if (kind === "absolute") continue;
    for (const m of s.mods) {
      let value = delta, sign = 1;
      if (m.symbol) {
        sign = m.symbol.startsWith("-") ? -1 : 1;
        const name = m.symbol.replace(/^[+-]/, "");
        const e = estab.find((x) => x.name === name);
        if (!e) { errors.push({ line: 0, message: `${name} (M record at ${hx(m.address, 6)} of ${s.name}) is not defined anywhere` }); continue; }
        value = e.address;
      }
      const a = m.address + delta, half = m.length % 2;
      const bytes = Math.ceil(m.length / 2);
      let v = 0;
      for (let b = 0; b < bytes; b++) v = v * 256 + (memory.get(a + b) ?? 0);
      const bits = 4 * m.length, keep = half ? Math.floor(v / 2 ** bits) * 2 ** bits : 0;
      let field = v % 2 ** bits;
      field = (field + sign * value) % 2 ** bits;
      if (field < 0) field += 2 ** bits;
      v = keep + field;
      for (let b = bytes - 1; b >= 0; b--) { memory.set(a + b, v % 256); v = Math.floor(v / 256); }
      log.push(`${hx(a, 6)}: ${m.length} half-bytes ${sign > 0 ? "+" : "-"} ${m.symbol ? m.symbol.replace(/^[+-]/, "") : "relocation"} (${hx(value, 6)})`);
    }
  }
  const main = sections.find((s) => s.end != null);
  const start = main ? main.loadAt + main.end - main.start : progaddr;
  return { memory, estab, log, errors, start, sections: sections.map((s) => ({ name: s.name, loadAt: s.loadAt, length: s.length })) };
}

/** Memory as Beck prints it: 16 bytes a row, in groups of four. */
export function dump(memory, from = null, to = null) {
  if (!memory.size) return "";
  const addrs = [...memory.keys()];
  const lo = (from ?? Math.min(...addrs)) & ~15, hi = to ?? Math.max(...addrs);
  const rows = [];
  for (let a = lo; a <= hi; a += 16) {
    const groups = [];
    for (let g = 0; g < 4; g++) {
      let s = "";
      for (let b = 0; b < 4; b++) { const v = memory.get(a + 4 * g + b); s += v == null ? ".." : hx(v, 2); }
      groups.push(s);
    }
    rows.push(`${hx(a, 6)}  ${groups.join(" ")}`);
  }
  return rows.join("\n");
}

// ================================================================ the SIC/XE machine
const OPNAME = Object.fromEntries(Object.entries(SIC_OPS).map(([k, v]) => [v[0], k]));
const REGNAME = Object.fromEntries(Object.entries(SIC_REGS).map(([k, v]) => [v, k]));
const s24 = (v) => (v & 0x800000 ? v - 0x1000000 : v);
const RETURN = 0xFFFFF;                                  // where a program goes back to the system (an address of 20 bits)

export class SicMachine {
  /** memory: a Map from loadObject; start: where to begin; input: { "F1": "text" } for the input devices. */
  constructor(memory, start, { input = {} } = {}) {
    this.mem = new Uint8Array(1 << 20);
    for (const [a, v] of memory) if (a >= 0 && a < this.mem.length) this.mem[a] = v;
    this.reg = { A: 0, X: 0, L: RETURN, B: 0, S: 0, T: 0, F: 0, PC: start ?? 0, SW: 0 };   // (RSUB to L: back to the system)
    this.cc = 0;                                     // -1 <, 0 =, 1 >
    this.halted = null;
    this.steps = 0;
    this.output = {};
    this.devices = {};
    for (const [dev, txt] of Object.entries(input)) {         // each line a record ending in X'00', then an empty one
      const bytes = [];
      for (const line of String(txt).replace(/\r/g, "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1)) {
        for (const ch of line) bytes.push(ch.charCodeAt(0) & 255);
        bytes.push(0);
      }
      bytes.push(0);
      this.devices[dev.toUpperCase().padStart(2, "0")] = bytes;
    }
  }
  word(a) { return (this.mem[a & 0xFFFFF] << 16) | (this.mem[(a + 1) & 0xFFFFF] << 8) | this.mem[(a + 2) & 0xFFFFF]; }
  setWord(a, v) { this.mem[a & 0xFFFFF] = (v >> 16) & 255; this.mem[(a + 1) & 0xFFFFF] = (v >> 8) & 255; this.mem[(a + 2) & 0xFFFFF] = v & 255; }

  /** One instruction: { at, text } (what it was), or null once the machine has stopped (this.halted says why). */
  step() {
    if (this.halted) return null;
    const at = this.reg.PC, b0 = this.mem[at], opcode = b0 & 0xFC, name = OPNAME[opcode];
    if (at === RETURN) { this.halted = "the program returned to the system"; return null; }
    if (at >= this.mem.length) { this.halted = "the program ran past the end of memory"; return null; }
    if (!name) { this.halted = `no instruction ${hx(b0, 2)} at ${hx(at, 6)}`; return null; }
    const format = SIC_OPS[name][1];
    this.steps++;
    if (format === 1) {
      this.reg.PC = at + 1;
      this.halted = `${name} is not simulated here`;
      return { at, text: name };
    }
    if (format === 2) {
      const b1 = this.mem[at + 1], r1 = b1 >> 4, r2 = b1 & 15;
      this.reg.PC = at + 2;
      const g = (r) => this.reg[REGNAME[r]] ?? 0, set = (r, v) => { if (REGNAME[r]) this.reg[REGNAME[r]] = v & 0xFFFFFF; };
      const text = `${name} ${REGNAME[r1] ?? r1}${["CLEAR", "TIXR", "SVC"].includes(name) ? "" : "," + (["SHIFTL", "SHIFTR"].includes(name) ? r2 + 1 : REGNAME[r2] ?? r2)}`;
      switch (name) {
        case "ADDR": set(r2, g(r2) + g(r1)); break;
        case "SUBR": set(r2, g(r2) - g(r1)); break;
        case "MULR": set(r2, s24(g(r2)) * s24(g(r1))); break;
        case "DIVR": if (!s24(g(r1))) { this.halted = "division by zero"; break; } set(r2, Math.trunc(s24(g(r2)) / s24(g(r1)))); break;
        case "COMPR": this.cc = Math.sign(s24(g(r1)) - s24(g(r2))); break;
        case "CLEAR": set(r1, 0); break;
        case "RMO": set(r2, g(r1)); break;
        case "TIXR": this.reg.X = (this.reg.X + 1) & 0xFFFFFF; this.cc = Math.sign(s24(this.reg.X) - s24(g(r1))); break;
        case "SHIFTL": { const v = g(r1), k = (r2 + 1) % 24; set(r1, ((v << k) | (v >>> (24 - k))) & 0xFFFFFF); break; }
        case "SHIFTR": { const v = s24(g(r1)); set(r1, v >> (r2 + 1)); break; }
        default: this.halted = `${name} is not simulated here`;
      }
      return { at, text };
    }
    // format 3 or 4, or SIC
    const ni = b0 & 3, b1 = this.mem[at + 1], b2 = this.mem[at + 2];
    let ta, len, x, flags = "";
    if (ni === 0) {                                  // SIC
      x = b1 >> 7;
      ta = ((b1 & 0x7F) << 8) | b2;
      len = 3;
    } else {
      x = (b1 >> 7) & 1;
      const b = (b1 >> 6) & 1, p = (b1 >> 5) & 1, e = (b1 >> 4) & 1;
      if (e) { ta = ((b1 & 15) << 16) | (b2 << 8) | this.mem[at + 3]; len = 4; }
      else {
        let disp = ((b1 & 15) << 8) | b2;
        len = 3;
        if (p) { if (disp & 0x800) disp -= 0x1000; ta = at + 3 + disp; }
        else if (b) ta = this.reg.B + disp;
        else ta = disp;
      }
      flags = (ni === 1 ? "#" : ni === 2 ? "@" : "") + (len === 4 ? "+" : "");
    }
    if (x) ta += this.reg.X;
    ta &= 0xFFFFF;
    this.reg.PC = at + len;
    if (ni === 2) ta = this.word(ta) & 0xFFFFF;      // indirect
    const imm = ni === 1;
    const operand = () => (imm ? ta : this.word(ta));
    const byte = () => (imm ? ta & 255 : this.mem[ta]);
    const text = `${flags.includes("+") ? "+" : ""}${name} ${flags.replace("+", "")}${name === "RSUB" ? "" : hx(ta, ta > 0xFFFF ? 5 : 4)}${x ? ",X" : ""}`;
    const R = this.reg;
    switch (name) {
      case "LDA": R.A = operand(); break;
      case "LDX": R.X = operand(); break;
      case "LDL": R.L = operand(); break;
      case "LDB": R.B = operand(); break;
      case "LDS": R.S = operand(); break;
      case "LDT": R.T = operand(); break;
      case "LDCH": R.A = (R.A & 0xFFFF00) | byte(); break;
      case "STA": this.setWord(ta, R.A); break;
      case "STX": this.setWord(ta, R.X); break;
      case "STL": this.setWord(ta, R.L); break;
      case "STB": this.setWord(ta, R.B); break;
      case "STS": this.setWord(ta, R.S); break;
      case "STT": this.setWord(ta, R.T); break;
      case "STSW": this.setWord(ta, R.SW); break;
      case "STCH": this.mem[ta] = R.A & 255; break;
      case "ADD": R.A = (R.A + operand()) & 0xFFFFFF; break;
      case "SUB": R.A = (R.A - operand()) & 0xFFFFFF; break;
      case "MUL": R.A = (s24(R.A) * s24(operand())) & 0xFFFFFF; break;
      case "DIV": { const d = s24(operand()); if (!d) { this.halted = "division by zero"; break; } R.A = Math.trunc(s24(R.A) / d) & 0xFFFFFF; break; }
      case "AND": R.A &= operand(); break;
      case "OR": R.A |= operand(); break;
      case "COMP": this.cc = Math.sign(s24(R.A) - s24(operand())); break;
      case "TIX": R.X = (R.X + 1) & 0xFFFFFF; this.cc = Math.sign(s24(R.X) - s24(operand())); break;
      case "J": if (ta === at) this.halted = "the program stopped (J to itself)"; R.PC = ta; break;
      case "JEQ": if (this.cc === 0) R.PC = ta; break;
      case "JGT": if (this.cc > 0) R.PC = ta; break;
      case "JLT": if (this.cc < 0) R.PC = ta; break;
      case "JSUB": R.L = R.PC; R.PC = ta; break;
      case "RSUB": R.PC = R.L; if (R.L === RETURN) this.halted = "the program returned (RSUB) to the system"; break;
      case "TD": this.cc = -1; break;               // every device is ready
      case "RD": {
        const dev = hx(byte(), 2), q = this.devices[dev];
        R.A = (R.A & 0xFFFF00) | (q && q.length ? q.shift() : 0);
        break;
      }
      case "WD": { const dev = hx(byte(), 2); (this.output[dev] ||= []).push(R.A & 255); break; }
      default: this.halted = `${name} is not simulated here`;
    }
    R.SW = this.cc < 0 ? 0x40 : this.cc > 0 ? 0x80 : 0;
    return { at, text };
  }

  /** Runs until it stops, or for at most limit instructions. */
  run(limit = 200000) {
    let n = 0;
    while (!this.halted && n < limit) { this.step(); n++; }
    if (!this.halted && n >= limit) this.halted = `stopped after ${limit} instructions (a loop that does not end?)`;
    return this.halted;
  }
  /** What a device was given (bytes, as text where they are printable). */
  outputText(dev) { return (this.output[dev] || []).map((b) => (b === 0 ? "\n" : b >= 32 && b < 127 ? String.fromCharCode(b) : `\\x${hx(b, 2)}`)).join(""); }
}

export { hx };
