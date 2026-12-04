// FoCT Virtual Labs - 8086 Microprocessor Lab: the assembler, for MASM / TASM programs for the 8086.
//
// - What lab programs use: SEGMENT / ENDS / ASSUME and .MODEL SMALL (TINY) with .STACK .DATA .CODE .STARTUP .EXIT,
//   DB DW DD with DUP, strings and ?, EQU and =, PROC / ENDP (RET in a FAR procedure is RETF), LABEL, ORG, EVEN,
//   OFFSET SEG TYPE LENGTH SIZE HIGH LOW PTR SHORT $, MACRO with LOCAL, REPT, IRP, IRPC, IF / ELSE / ENDIF, INCLUDE (a
//   tab), every 8086 instruction and the MASM forms of their operands (ARR[SI], [BX][SI], ES:[DI], BYTE PTR [BX]).
// - Programs without segments are trainer-kit programs: they sit in segment 0000 at their ORG (1000h if none), and
//   ORG 100h without segments makes a .COM program.
// - Several passes, until every label has settled: jumps are as short as they can be, conditional jumps must reach.
// - The messages say what is wrong on the 8086 and what to write instead (SHL AX,4; OUT 0FFE6H,AL; MOV DS,1234H).
// - Result: the image (segments, relocations, entry point, stack), the listing (address and machine code of every
//   line, for the lab record), the symbols and which addresses each source line produced (for the debugger).

const R16 = { AX: 0, CX: 1, DX: 2, BX: 3, SP: 4, BP: 5, SI: 6, DI: 7 };
const R8 = { AL: 0, CL: 1, DL: 2, BL: 3, AH: 4, CH: 5, DH: 6, BH: 7 };
const SREG = { ES: 0, CS: 1, SS: 2, DS: 3 };
const OVERRIDE = { ES: 0x26, CS: 0x2E, SS: 0x36, DS: 0x3E };
const SIZES = { BYTE: 1, SBYTE: 1, WORD: 2, SWORD: 2, DWORD: 4, SDWORD: 4, FWORD: 6, QWORD: 8, TBYTE: 10 };
const DATA = { DB: 1, DW: 2, DD: 4, DQ: 8, DT: 10, BYTE: 1, SBYTE: 1, WORD: 2, SWORD: 2, DWORD: 4, SDWORD: 4, QWORD: 8, TBYTE: 10 };
const NEAR = -1, FAR = -2;
const JCC = {
  JO: 0x70, JNO: 0x71, JB: 0x72, JC: 0x72, JNAE: 0x72, JNB: 0x73, JAE: 0x73, JNC: 0x73, JE: 0x74, JZ: 0x74, JNE: 0x75, JNZ: 0x75,
  JBE: 0x76, JNA: 0x76, JA: 0x77, JNBE: 0x77, JS: 0x78, JNS: 0x79, JP: 0x7A, JPE: 0x7A, JNP: 0x7B, JPO: 0x7B, JL: 0x7C, JNGE: 0x7C,
  JGE: 0x7D, JNL: 0x7D, JLE: 0x7E, JNG: 0x7E, JG: 0x7F, JNLE: 0x7F, LOOPNE: 0xE0, LOOPNZ: 0xE0, LOOPE: 0xE1, LOOPZ: 0xE1,
  LOOP: 0xE2, JCXZ: 0xE3,
};
const ZERO = {
  AAA: 0x37, AAS: 0x3F, DAA: 0x27, DAS: 0x2F, CBW: 0x98, CWD: 0x99, CLC: 0xF8, STC: 0xF9, CMC: 0xF5, CLD: 0xFC, STD: 0xFD,
  CLI: 0xFA, STI: 0xFB, HLT: 0xF4, NOP: 0x90, WAIT: 0x9B, FWAIT: 0x9B, LAHF: 0x9F, SAHF: 0x9E, PUSHF: 0x9C, POPF: 0x9D,
  INTO: 0xCE, IRET: 0xCF, XLATB: 0xD7, MOVSB: 0xA4, MOVSW: 0xA5, CMPSB: 0xA6, CMPSW: 0xA7, STOSB: 0xAA, STOSW: 0xAB,
  LODSB: 0xAC, LODSW: 0xAD, SCASB: 0xAE, SCASW: 0xAF,
};
const PREFIX = { REP: 0xF3, REPE: 0xF3, REPZ: 0xF3, REPNE: 0xF2, REPNZ: 0xF2, LOCK: 0xF0 };
const ALU_OPS = { ADD: 0, OR: 1, ADC: 2, SBB: 3, AND: 4, SUB: 5, XOR: 6, CMP: 7 };
const SHIFTS = { ROL: 0, ROR: 1, RCL: 2, RCR: 3, SHL: 4, SAL: 4, SHR: 5, SAR: 7 };
const GROUP3 = { NOT: 2, NEG: 3, MUL: 4, IMUL: 5, DIV: 6, IDIV: 7 };
const STRING_OPS = { MOVS: 0xA4, CMPS: 0xA6, STOS: 0xAA, LODS: 0xAC, SCAS: 0xAE };
const NOT_8086 = {
  PUSHA: 186, POPA: 186, ENTER: 186, LEAVE: 186, BOUND: 186, INS: 186, INSB: 186, INSW: 186, OUTS: 186, OUTSB: 186, OUTSW: 186,
  ARPL: 286, CLTS: 286, LGDT: 286, LIDT: 286, LLDT: 286, LMSW: 286, LTR: 286, SGDT: 286, SIDT: 286, SMSW: 286, VERR: 286, VERW: 286,
  MOVZX: 386, MOVSX: 386, PUSHAD: 386, POPAD: 386, PUSHFD: 386, POPFD: 386, CDQ: 386, CWDE: 386, BT: 386, BTS: 386, BTR: 386,
  BTC: 386, BSF: 386, BSR: 386, SHLD: 386, SHRD: 386, JECXZ: 386, IRETD: 386, LFS: 386, LGS: 386, LSS: 386, BSWAP: 486, CPUID: 486,
  CMPXCHG: 486, XADD: 486, SETZ: 386, SETNZ: 386, SETC: 386, SETNC: 386, SETE: 386, SETNE: 386,
};
const MNEMONICS = [
  ...Object.keys(ZERO), ...Object.keys(JCC), ...Object.keys(ALU_OPS), ...Object.keys(SHIFTS), ...Object.keys(GROUP3),
  ...Object.keys(STRING_OPS), ...Object.keys(PREFIX), "MOV", "XCHG", "TEST", "LEA", "LDS", "LES", "IN", "OUT", "PUSH", "POP",
  "INC", "DEC", "JMP", "CALL", "RET", "RETN", "RETF", "INT", "XLAT", "AAM", "AAD",
];
const MNEMONIC_SET = new Set(MNEMONICS);
const DIRECTIVES = new Set([
  "ASSUME", "ORG", "EVEN", "ALIGN", "END", "INCLUDE", "PUBLIC", "EXTRN", "EXTERN", "GLOBAL", "TITLE", "SUBTTL", "PAGE", "NAME",
  "COMMENT", ".MODEL", ".CODE", ".DATA", ".DATA?", ".CONST", ".STACK", ".STARTUP", ".EXIT", ".8086", ".8087", ".186", ".286",
  ".286P", ".386", ".386P", ".486", ".586", ".LIST", ".NOLIST", ".XLIST", ".LALL", ".SALL", ".XALL", ".LISTALL", ".LISTMACRO",
  ".NOLISTMACRO", ".LISTMACROALL", ".CREF", ".XCREF", ".NOCREF", ".RADIX", "%OUT", "ECHO", "OPTION", "REPT", "REPEAT", "IRP",
  "FOR", "IRPC", "FORC", "PURGE", "DOSSEG", ".DOSSEG", ".SEQ", ".ALPHA", "ENDM", "LOCAL", "EXITM",
]);
const NAMED = new Set(["SEGMENT", "ENDS", "PROC", "ENDP", "EQU", "LABEL", "MACRO", "GROUP", "STRUC", "STRUCT", "RECORD", "TEXTEQU",
  "DB", "DW", "DD", "DQ", "DT"]);
const COND = new Set(["IF", "IFE", "IFDEF", "IFNDEF", "IFB", "IFNB", "IFIDN", "IFIDNI", "IFDIF", "IFDIFI", "IF1", "IF2", "ELSE",
  "ELSEIF", "ELSEIFE", "ELSEIFDEF", "ELSEIFNDEF", "ENDIF"]);
const BLOCKS = new Set(["MACRO", "REPT", "REPEAT", "IRP", "FOR", "IRPC", "FORC"]);

export class AsmError extends Error {}
const fail = (msg) => { throw new AsmError(msg); };
const h2 = (v) => (v & 0xFF).toString(16).toUpperCase().padStart(2, "0");
const h4 = (v) => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
const hexH = (v) => { const s = (v >>> 0).toString(16).toUpperCase(); return (/^[A-F]/.test(s) ? "0" : "") + s + "H"; };

/** Assembles a program. files: the other tabs ({ name: text }), for INCLUDE. */
export function assemble(source, opts = {}) {
  return new Assembler(source, opts).run();
}

// ------------------------------------------------------------------------------------------------ lexer
function lex(line, radix = 10) {
  const toks = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    const c = line[i];
    if (c === ";") break;
    if (c === " " || c === "\t" || c === "\r" || c === "\f") { i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, s = "";
      for (;;) {
        if (j >= n) fail("A string has no closing quote");
        if (line[j] === c) { if (line[j + 1] === c) { s += c; j += 2; continue; } j++; break; }
        s += line[j++];
      }
      toks.push({ t: "str", v: s, raw: line.slice(i, j) });
      i = j;
      continue;
    }
    if (c >= "0" && c <= "9") {
      let j = i;
      while (j < n && /[0-9A-Za-z]/.test(line[j])) j++;
      const raw = line.slice(i, j);
      toks.push({ t: "num", v: number(raw, radix), raw });
      i = j;
      continue;
    }
    if (/[A-Za-z_@$?.%]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_@$?]/.test(line[j])) j++;
      const raw = line.slice(i, j);
      toks.push({ t: "id", v: raw.toUpperCase(), raw });
      i = j;
      continue;
    }
    toks.push({ t: "op", v: c, raw: c });
    i++;
  }
  return toks;
}

function number(raw, radix) {
  const s = raw.toUpperCase();
  let m;
  if (/^0X[0-9A-F]+$/.test(s)) fail(`Write hexadecimal the MASM way: ${raw.slice(2).toUpperCase()}H, not ${raw} (and 0${raw.slice(2).toUpperCase()}H when it starts with a letter)`);
  if ((m = /^([0-9][0-9A-F]*)H$/.exec(s))) return parseInt(m[1], 16);
  if (radix === 16 && /^[0-9][0-9A-F]*$/.test(s)) return parseInt(s, 16);
  if ((m = /^([01]+)[BY]$/.exec(s))) return parseInt(m[1], 2);
  if ((m = /^([0-7]+)[OQ]$/.exec(s))) return parseInt(m[1], 8);
  if ((m = /^([0-9]+)[DT]$/.exec(s))) return parseInt(m[1], 10);
  if (/^[0-9]+$/.test(s)) return parseInt(s, radix === 16 ? 16 : radix);
  if (/^[0-9][0-9A-F]*$/.test(s)) fail(`${raw} is not a number: hexadecimal numbers end with H (${raw}H)`);
  fail(`${raw} is not a number`);
}

// Splits tokens at top-level commas (not inside ( ) [ ] < >)
function splitTop(toks, sep = ",") {
  const out = [];
  let cur = [], depth = 0;
  for (const t of toks) {
    if (t.t === "op" && (t.v === "(" || t.v === "[" || t.v === "<")) depth++;
    if (t.t === "op" && (t.v === ")" || t.v === "]" || t.v === ">")) depth--;
    if (depth === 0 && t.t === "op" && t.v === sep) { out.push(cur); cur = []; continue; }
    cur.push(t);
  }
  if (cur.length || out.length) out.push(cur);
  return out;
}

// Splits text (a macro call's arguments) at top-level commas, keeping <...> together (without the brackets)
function splitArgs(text) {
  const out = [];
  let cur = "", depth = 0, q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === ";" && !depth) break;
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === "<") { if (depth++ === 0) continue; }
    if (c === ">") { if (--depth === 0) continue; }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}

// ------------------------------------------------------------------------------------------------ expressions
class Parser {
  constructor(toks) { this.t = toks; this.i = 0; }
  peek(k = 0) { return this.t[this.i + k]; }
  next() { return this.t[this.i++]; }
  op(v) { const t = this.peek(); return !!t && t.t === "op" && t.v === v; }
  id(v) { const t = this.peek(); return !!t && t.t === "id" && t.v === v; }
  done() { return this.i >= this.t.length; }
  expect(v) { if (!this.op(v)) fail(`"${v}" is missing`); this.i++; }
  expr() {
    let a = this.and();
    while (this.id("OR") || this.id("XOR")) { const op = this.next().v; a = { n: "bin", op, a, b: this.and() }; }
    return a;
  }
  and() {
    let a = this.not();
    while (this.id("AND")) { this.next(); a = { n: "bin", op: "AND", a, b: this.not() }; }
    return a;
  }
  not() {
    if (this.id("NOT")) { this.next(); return { n: "un", op: "NOT", a: this.not() }; }
    return this.cmp();
  }
  cmp() {
    let a = this.add();
    const t = this.peek();
    if (t && t.t === "id" && ["EQ", "NE", "LT", "LE", "GT", "GE"].includes(t.v)) { this.next(); a = { n: "bin", op: t.v, a, b: this.add() }; }
    return a;
  }
  add() {
    let a = this.mul();
    while (this.op("+") || this.op("-")) { const op = this.next().v; a = { n: "bin", op, a, b: this.mul() }; }
    return a;
  }
  mul() {
    let a = this.unary();
    while (this.op("*") || this.op("/") || this.id("MOD") || this.id("SHL") || this.id("SHR")) { const op = this.next().v; a = { n: "bin", op, a, b: this.unary() }; }
    return a;
  }
  unary() {
    const t = this.peek();
    if (!t) fail("An operand is missing");
    if (t.t === "op" && (t.v === "+" || t.v === "-")) { this.next(); return { n: "un", op: t.v, a: this.unary() }; }
    if (t.t === "id") {
      if (["OFFSET", "SEG", "TYPE", "LENGTH", "SIZE", "LENGTHOF", "SIZEOF", "HIGH", "LOW", "SHORT", "LROFFSET", ".TYPE"].includes(t.v)) {
        this.next();
        return { n: "un", op: t.v === "LROFFSET" ? "OFFSET" : t.v, a: this.unary() };
      }
      const n1 = this.peek(1);
      if ((t.v in SIZES || t.v === "NEAR" || t.v === "FAR") && n1 && n1.t === "id" && n1.v === "PTR") {
        this.next(); this.next();
        return { n: "ptr", type: t.v, a: this.unary() };
      }
      if (t.v === "THIS") { this.next(); const ty = this.next(); return { n: "this", type: ty ? ty.v : "" }; }
    }
    return this.segov();
  }
  segov() {
    const a = this.postfix();
    if (this.op(":")) { this.next(); return { n: "seg", s: a, a: this.unary() }; }
    return a;
  }
  postfix() {
    let a = this.primary();
    while (this.op("[")) { this.next(); const e = this.expr(); this.expect("]"); a = { n: "bin", op: "+", a, b: { n: "brk", a: e } }; }
    return a;
  }
  primary() {
    const t = this.next();
    if (!t) fail("An operand is missing");
    if (t.t === "num") return { n: "num", v: t.v };
    if (t.t === "str") return { n: "str", v: t.v };
    if (t.t === "op" && t.v === "(") { const e = this.expr(); this.expect(")"); return e; }
    if (t.t === "op" && t.v === "[") { const e = this.expr(); this.expect("]"); return { n: "brk", a: e }; }
    if (t.t === "id") {
      if (t.v === "$") return { n: "loc" };
      if (t.v === "?") return { n: "uninit" };
      return { n: "id", v: t.v, raw: t.raw };
    }
    fail(`"${t.raw || t.v}" does not belong here`);
  }
}

// A value: c (a number) + sym (a label or variable) + regs (inside [ ]), with a size, a distance and a segment override
class V {
  constructor(c = 0) {
    this.c = c; this.sym = null; this.segv = null; this.regs = []; this.mem = false; this.size = 0; this.dist = null;
    this.ov = null; this.ovName = null; this.unknown = false; this.isOff = false; this.uninit = false; this.str = null;
  }
  plain() { return !this.sym && !this.segv && !this.regs.length && !this.mem; }
}

// ------------------------------------------------------------------------------------------------ the assembler
class Assembler {
  constructor(source, { files = {} } = {}) {
    this.text = String(source).replace(/\r\n?/g, "\n");
    this.source = this.text.split("\n");
    this.files = {};
    for (const [k, v] of Object.entries(files || {})) this.files[k.toUpperCase()] = String(v).replace(/\r\n?/g, "\n");
    this.syms = new Map();
    this.layout = new Map();
    this.hasSegments = /^[ \t]*(?:[\w@$?]+[ \t]+SEGMENT\b|\.MODEL\b|\.CODE\b|\.DATA\b|\.STACK\b)/im.test(this.text);
  }

  run() {
    let sig = null, stable = false;
    for (this.pass = 1; this.pass <= 16; this.pass++) {
      this.onePass();
      this.place();
      const now = this.signature();
      if (now === sig) { stable = true; break; }
      sig = now;
    }
    if (!stable) this.error(0, "The program's layout did not settle: mark the jumps SHORT or NEAR PTR.");
    return this.result();
  }

  onePass() {
    this.errors = []; this.warnings = [];
    this.segs = new Map(); this.segOrder = []; this.segStack = []; this.groups = new Map();
    this.assume = { ES: null, CS: null, SS: null, DS: null };
    this.procs = []; this.macros = new Map(); this.textEq = new Map(); this.cond = [];
    this.listing = []; this.lineMap = []; this.ended = false; this.entry = null; this.model = null;
    this.localCount = 0; this.radix = 10; this.collect = null; this.comment = null; this.undef = new Map();
    this.startupAt = null; this.firstOrg = null; this.firstCode = null; this.stackSeg = null; this.depthGuard = 0;
    if (!this.hasSegments) {
      this.openSegment("", { implicit: true }).lc = 0x1000;   // a trainer-kit program: 0000:1000 unless it has an ORG
      for (const r of Object.keys(this.assume)) this.assume[r] = "";
    }
    this.lines(this.source, { file: null, depth: 0, base: 0 });
    if (this.collect) this.error(this.collect.line, `${this.collect.kind}${this.collect.name ? " " + this.collect.name : ""} has no ENDM`);
    for (const s of this.segStack) if (!s.implicit && !s.simple) this.error(s.line, `SEGMENT ${s.name} has no ENDS`);
    for (const p of this.procs) this.error(p.line, `PROC ${p.name} has no ENDP`);
    if (this.cond.length) this.error(this.cond[this.cond.length - 1].line, "IF has no ENDIF");
    if (this.pass > 1) for (const [name, line] of this.undef) this.error(line, `${name} is not defined${this.suggest(name)}`);
  }

  // ---------------------------------------------------------------- lines
  lines(list, ctx) {
    for (let i = 0; i < list.length && !this.ended; i++) {
      const line = ctx.depth === 0 && !ctx.file ? i + 1 : ctx.line;
      this.lineCtx = { ...ctx, line, sub: ctx.depth || ctx.file ? i + 1 : 0 };
      this.one(list[i], line, this.lineCtx);
    }
  }

  error(line, message) {
    const ctx = this.lineCtx || {};
    const where = ctx.file ? ` (in ${ctx.file}, line ${ctx.sub})` : ctx.macro ? ` (in macro ${ctx.macro})` : "";
    if (!this.errors.some((e) => e.line === line && e.message === message + where)) this.errors.push({ line, message: message + where });
  }
  warn(line, message) {
    if (!this.warnings.some((e) => e.line === line && e.message === message)) this.warnings.push({ line, message });
  }

  one(text, line, ctx) {
    if (this.comment) {
      this.list(line, ctx, text, null, []);
      if (text.includes(this.comment)) this.comment = null;
      return;
    }
    if (this.collect) { this.collectLine(text, line, ctx); return; }
    let toks;
    try { toks = lex(text, this.radix); } catch (e) {
      if (!(e instanceof AsmError)) throw e;
      if (this.condOn()) this.error(line, e.message);
      this.list(line, ctx, text, null, []);
      return;
    }
    const w0 = toks[0] && toks[0].t === "id" ? toks[0].v : "";
    if (COND.has(w0)) { try { this.conditional(w0, toks.slice(1), text, line); } catch (e) { if (!(e instanceof AsmError)) throw e; this.error(line, e.message); } this.list(line, ctx, text, null, []); return; }
    if (!this.condOn()) { this.list(line, ctx, text, null, []); return; }
    toks = this.substitute(toks);
    try { this.statement(toks, text, line, ctx); } catch (e) {
      if (!(e instanceof AsmError)) throw e;
      this.error(line, e.message);
      if (!this.listed) this.list(line, ctx, text, null, []);
    }
  }

  condOn() { return !this.cond.length || this.cond[this.cond.length - 1].on; }
  conditional(w, toks, text, line) {
    const top = this.cond[this.cond.length - 1];
    if (w === "ENDIF") { if (!this.cond.length) fail("ENDIF without IF"); this.cond.pop(); return; }
    if (w === "ELSE" || w.startsWith("ELSEIF")) {
      if (!top) fail(`${w} without IF`);
      if (top.done || !top.parent) { top.on = false; return; }
      const test = w === "ELSE" ? true : this.condTest(w.replace("ELSE", ""), toks, text);
      top.on = test; top.done = test;
      return;
    }
    const parent = this.condOn();
    const test = parent ? this.condTest(w, toks, text) : false;
    this.cond.push({ on: parent && test, done: parent && test, parent, line });
  }
  condTest(w, toks, text) {
    const rest = text.replace(/^\s*\S+\s*/, "").replace(/;.*$/, "").trim();
    switch (w) {
      case "IF": case "IFE": { const v = this.ev(new Parser(this.substitute(toks)).expr()); if (!v.plain()) fail("IF needs a number"); return w === "IF" ? v.c !== 0 : v.c === 0; }
      case "IFDEF": case "IFNDEF": { const name = toks[0] && toks[0].v; const d = !!(name && this.syms.has(name) && this.syms.get(name).pass === this.pass) || this.textEq.has(name) || this.macros.has(name); return w === "IFDEF" ? d : !d; }
      case "IFB": case "IFNB": { const a = splitArgs(rest)[0] || ""; return w === "IFB" ? !a.trim() : !!a.trim(); }
      case "IFIDN": case "IFIDNI": case "IFDIF": case "IFDIFI": {
        const [a = "", b = ""] = splitArgs(rest);
        const same = w.endsWith("I") ? a.toUpperCase() === b.toUpperCase() : a === b;
        return w.startsWith("IFIDN") ? same : !same;
      }
      case "IF1": return true;
      case "IF2": return false;
    }
    return false;
  }

  substitute(toks) {
    if (!this.textEq.size) return toks;
    let out = [], changed = false;
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t === "id" && this.textEq.has(t.v) && !(toks[k + 1] && toks[k + 1].t === "id" && (toks[k + 1].v === "EQU" || toks[k + 1].v === "TEXTEQU"))) {
        out = out.concat(this.textEq.get(t.v)); changed = true;
      } else out.push(t);
    }
    return changed ? out : toks;
  }

  // ---------------------------------------------------------------- statements
  statement(toks, text, line, ctx) {
    this.listed = false;
    if (!toks.length) { this.list(line, ctx, text, null, []); return; }
    let i = 0;
    this.stmtStart = null;
    if (toks[0].t === "id" && toks[1] && toks[1].t === "op" && toks[1].v === ":" && !(toks[0].v in SREG)) {
      this.defineLabel(toks[0]);
      i = 2;
      if (toks[i] && toks[i].t === "op" && toks[i].v === ":") i++;     // name:: (a public label)
    }
    const t0 = toks[i], t1 = toks[i + 1];
    if (i === 0 && t0 && t0.t === "id" && t1 && t1.t === "id") {
      const dataWord = t1.v in DATA && !(toks[i + 2] && toks[i + 2].t === "id" && toks[i + 2].v === "PTR") && !MNEMONIC_SET.has(t0.v);
      if (NAMED.has(t1.v) || dataWord) { this.named(t0, t1.v, toks.slice(i + 2), text, line, ctx); return; }
    }
    if (i === 0 && t0 && t0.t === "id" && t1 && t1.t === "op" && t1.v === "=") { this.assign(t0, toks.slice(2), text, line, ctx); return; }
    if (i >= toks.length) { this.list(line, ctx, text, this.cur(), []); return; }
    if (t0.t !== "id") fail(`A line starts with an instruction or a directive, not "${t0.raw}"`);
    const rest = toks.slice(i + 1);
    if (this.macros.has(t0.v)) { this.list(line, ctx, text, null, []); this.invoke(t0.v, text, toks, i, line, ctx); return; }
    if (DIRECTIVES.has(t0.v)) { this.directive(t0.v, rest, text, line, ctx); return; }
    if (t0.v in DATA && !(rest[0] && rest[0].t === "id" && rest[0].v === "PTR")) { this.data(null, t0.v, rest, text, line, ctx); return; }
    if (NAMED.has(t0.v)) fail(`${t0.v} needs a name before it (NAME ${t0.v} ...)`);
    this.instruction(t0.v, rest, text, line, ctx);
  }

  named(nameTok, dir, rest, text, line, ctx) {
    const name = nameTok.v;
    switch (dir) {
      case "SEGMENT": this.openSegment(name, this.segOptions(rest, line), line); this.list(line, ctx, text, null, []); return;
      case "ENDS": {
        const top = this.segStack[this.segStack.length - 1];
        if (!top || top.implicit) fail(`ENDS without SEGMENT`);
        if (top.name !== name) fail(`${name} ENDS, but the open segment is ${top.name}`);
        this.list(line, ctx, text, top, []);
        this.segStack.pop();
        return;
      }
      case "PROC": {
        const opt = rest[0] && rest[0].v;
        if (rest.some((t) => t.t === "id" && t.v === "USES") || rest.some((t) => t.t === "op" && t.v === ":")) fail("PROC with USES or parameters is MASM 6 for 80386 programs: push and pop the registers yourself");
        const far = opt === "FAR" || (!opt && this.model && ["MEDIUM", "LARGE", "HUGE"].includes(this.model));
        this.defineSymbol(name, { kind: "proc", type: far ? FAR : NEAR, ...this.here() }, line);
        this.procs.push({ name, far, line });
        this.list(line, ctx, text, this.cur(), []);
        return;
      }
      case "ENDP": {
        const top = this.procs[this.procs.length - 1];
        if (!top) fail("ENDP without PROC");
        if (top.name !== name) fail(`${name} ENDP, but the open procedure is ${top.name}`);
        this.procs.pop();
        this.list(line, ctx, text, this.cur(), []);
        return;
      }
      case "EQU": case "TEXTEQU": this.equ(nameTok, rest, text, line, ctx, dir === "TEXTEQU"); return;
      case "LABEL": {
        const ty = rest[0] && rest[0].v;
        const type = ty in SIZES ? SIZES[ty] : ty === "NEAR" ? NEAR : ty === "FAR" ? FAR : fail("LABEL needs a type: BYTE, WORD, DWORD, NEAR or FAR");
        this.defineSymbol(name, { kind: type < 0 ? "label" : "var", type, length: 1, lengthof: 1, sizeof: type > 0 ? type : 0, ...this.here() }, line);
        this.list(line, ctx, text, this.cur(), []);
        return;
      }
      case "MACRO": {
        const params = [], defaults = {}, required = new Set();
        for (const p of splitArgs(text.replace(/^\s*\S+\s+MACRO\b/i, ""))) {
          if (!p) continue;
          const m = /^([A-Za-z_@$?][\w@$?]*)\s*(?::\s*(=\s*<?(.*?)>?|REQ|VARARG))?$/i.exec(p.trim());
          if (!m) fail(`Bad macro parameter: ${p}`);
          params.push(m[1].toUpperCase());
          if (m[2] && /^REQ$/i.test(m[2])) required.add(m[1].toUpperCase());
          if (m[3] != null) defaults[m[1].toUpperCase()] = m[3];
        }
        this.collect = { kind: "MACRO", name, params, defaults, required, body: [], depth: 1, line };
        this.list(line, ctx, text, null, []);
        return;
      }
      case "GROUP": {
        const members = splitTop(rest).map((g) => g[0] && g[0].v).filter(Boolean);
        this.groups.set(name, members);
        this.defineSymbol(name, { kind: "group" }, line);
        this.list(line, ctx, text, null, []);
        return;
      }
      case "STRUC": case "STRUCT": case "RECORD": fail(`${dir} is not supported here: define the fields as separate variables`);
    }
    this.data(nameTok, dir, rest, text, line, ctx);
  }

  assign(nameTok, rest, text, line, ctx) {
    const v = this.ev(new Parser(rest).expr());
    if (!v.plain() && !v.unknown) fail(`${nameTok.v} = ... needs a number`);
    const old = this.syms.get(nameTok.v);
    if (old && old.kind !== "equ") fail(`${nameTok.v} is already a ${old.kind}`);
    if (old && old.kind === "equ" && !old.redef && old.pass === this.pass) fail(`${nameTok.v} is an EQU and cannot change`);
    this.syms.set(nameTok.v, { name: nameTok.v, kind: "equ", value: v.c, redef: true, pass: this.pass, line, unknown: v.unknown });
    this.list(line, ctx, text, null, [], `= ${h4(v.c)}`);
  }

  equ(nameTok, rest, text, line, ctx, textual) {
    const name = nameTok.v;
    const body = text.replace(/^\s*\S+\s+(EQU|TEXTEQU)\b\s*/i, "").replace(/;.*$/, "").trim();
    if (textual || /^<.*>$/.test(body)) {
      const inner = body.replace(/^<|>$/g, "");
      this.textEq.set(name, lex(inner, this.radix));
      this.list(line, ctx, text, null, [], `= <${inner}>`);
      return;
    }
    let v = null;
    try { v = this.ev(new Parser(rest).expr()); } catch (e) { if (!(e instanceof AsmError)) throw e; v = null; }
    if (!v || v.regs.length || v.mem) {
      // not a number: a text equate (COUNT EQU CX, PTR EQU WORD PTR [BX])
      this.textEq.set(name, rest);
      this.list(line, ctx, text, null, [], `= ${rest.map((t) => t.raw || t.v).join(" ")}`);
      return;
    }
    const old = this.syms.get(name);
    if (old && old.pass === this.pass && !(old.kind === "equ" && old.value === v.c && !v.sym)) fail(`${name} is already defined (line ${old.line})`);
    if (v.sym) {
      const s = v.sym;
      this.syms.set(name, { ...s, name, off: s.off + v.c, pass: this.pass, line, alias: true });
      this.list(line, ctx, text, null, [], `= ${h4(s.off + v.c)}`);
      return;
    }
    if (v.segv) {
      this.syms.set(name, { name, kind: "segalias", target: v.segv, pass: this.pass, line });
      this.list(line, ctx, text, null, [], `= SEG ${v.segv}`);
      return;
    }
    this.syms.set(name, { name, kind: "equ", value: v.c, pass: this.pass, line, unknown: v.unknown });
    this.list(line, ctx, text, null, [], `= ${h4(v.c)}`);
  }

  directive(d, rest, text, line, ctx) {
    const arg = text.replace(/^\s*(?:[\w@$?]+:\s*)?\S+\s*/, "").replace(/;.*$/, "").trim();
    switch (d) {
      case "ASSUME": {
        if (rest.length === 1 && rest[0].v === "NOTHING") { for (const k of Object.keys(this.assume)) this.assume[k] = null; break; }
        for (const g of splitTop(rest)) {
          if (g.length < 3 || !(g[0].v in SREG) || g[1].v !== ":") fail("ASSUME is written ASSUME CS:CODE, DS:DATA");
          let target = g[2].v;
          if (target === "NOTHING") target = null;
          else if (target === "SEG" && g[3]) { const s = this.syms.get(g[3].v); target = s ? this.frameName(s.seg) : null; }
          else if (target === "@DATA") target = this.model ? "DGROUP" : null;
          else if (target === "@CODE") target = this.model === "TINY" ? "DGROUP" : "_TEXT";
          else {
            const s = this.syms.get(target);
            if (s && s.kind === "segalias") target = s.target;
          }
          this.assume[g[0].v] = target;
        }
        break;
      }
      case "ORG": {
        const seg = this.needSegment();
        const v = this.ev(new Parser(rest).expr());
        let at;
        if (v.plain()) at = v.c;
        else if (v.sym && v.sym.seg === seg.name) at = v.sym.off + v.c;
        else fail("ORG needs a number (ORG 100H) or an address in this segment ($+10)");
        if (at < 0 || at > 0xFFFF) fail("ORG is outside the segment's 64 KB");
        seg.lc = at;
        if (this.firstOrg == null) this.firstOrg = at;
        break;
      }
      case "EVEN": { const seg = this.needSegment(); if (seg.lc & 1) this.emitBytes(seg, [seg.cls === "CODE" || seg.implicit ? 0x90 : 0]); break; }
      case "ALIGN": {
        const seg = this.needSegment(), v = rest.length ? this.ev(new Parser(rest).expr()) : new V(2);
        if (!v.plain() || v.c < 1 || (v.c & (v.c - 1))) fail("ALIGN needs a power of 2");
        while (seg.lc % v.c) this.emitBytes(seg, [seg.cls === "CODE" || seg.implicit ? 0x90 : 0]);
        break;
      }
      case "END": {
        if (rest.length) {
          const v = this.ev(new Parser(rest).expr());
          if (v.unknown) this.entry = { unknown: true };
          else if (!v.sym || v.sym.type >= 0) fail("END names the label where the program starts: END START");
          else this.entry = { seg: v.sym.seg, off: v.sym.off + v.c };
        } else if (this.startupAt) this.entry = this.startupAt;
        this.list(line, ctx, text, null, []);
        this.ended = true;
        return;
      }
      case "INCLUDE": {
        const file = arg.replace(/^["'<]|["'>]$/g, "").trim();
        const key = file.toUpperCase(), base = key.replace(/^.*[\\/]/, "");
        const body = this.files[key] ?? this.files[base];
        if (body == null) fail(`INCLUDE ${file}: there is no tab named ${base}`);
        if (ctx.depth > 8) fail("INCLUDE files include each other");
        this.list(line, ctx, text, null, []);
        this.lines(body.split("\n"), { file: base, depth: ctx.depth + 1, line });
        return;
      }
      case "COMMENT": {
        const m = /^\s*COMMENT\s+(\S)/i.exec(text);
        if (!m) fail("COMMENT needs a delimiter: COMMENT * ... *");
        const after = text.slice(text.indexOf(m[1], text.toUpperCase().indexOf("COMMENT") + 7) + 1);
        if (!after.includes(m[1])) this.comment = m[1];
        break;
      }
      case ".MODEL": {
        const m = rest[0] && rest[0].v;
        if (!m) fail(".MODEL needs a memory model: .MODEL SMALL");
        if (m === "FLAT") fail(".MODEL FLAT is for 32-bit programs: use .MODEL SMALL");
        if (!["TINY", "SMALL", "MEDIUM", "COMPACT", "LARGE", "HUGE"].includes(m)) fail(`Unknown memory model ${m}`);
        if (["MEDIUM", "COMPACT", "LARGE", "HUGE"].includes(m)) this.warn(line, `.MODEL ${m} works like SMALL here (one code and one data segment)`);
        this.model = m;
        const tiny = m === "TINY";
        this.groups.set("DGROUP", tiny ? ["_TEXT", "_DATA", "CONST", "_BSS", "STACK"] : ["_DATA", "CONST", "_BSS", "STACK"]);
        this.defineSymbol("DGROUP", { kind: "group" }, line, true);
        this.assume = { ES: null, CS: tiny ? "DGROUP" : "_TEXT", SS: "DGROUP", DS: "DGROUP" };
        break;
      }
      case ".CODE": this.simplified("_TEXT", "WORD", "CODE", line); break;
      case ".DATA": this.simplified("_DATA", "WORD", "DATA", line); break;
      case ".DATA?": this.simplified("_BSS", "WORD", "BSS", line); break;
      case ".CONST": this.simplified("CONST", "WORD", "CONST", line); break;
      case ".STACK": {
        if (!this.model) fail(".STACK needs .MODEL first");
        const v = rest.length ? this.ev(new Parser(rest).expr()) : new V(1024);
        if (!v.plain()) fail(".STACK needs a size: .STACK 100H");
        const keep = this.segStack.slice();
        const s = this.openSegment("STACK", { align: 16, combine: "STACK", cls: "STACK" }, line);
        s.lc = Math.max(s.lc, v.c);
        s.max = Math.max(s.max, s.lc);
        s.reserveOnly = true;
        this.segStack = keep;
        this.list(line, ctx, text, null, [], `${h4(v.c)} bytes of stack`);
        return;
      }
      case ".STARTUP": {
        if (!this.model) fail(".STARTUP needs .MODEL first");
        const seg = this.needSegment();
        if (this.model === "TINY") { seg.lc = Math.max(seg.lc, 0x100); }
        this.defineSymbol("@STARTUP", { kind: "label", type: NEAR, ...this.here() }, line);
        this.startupAt = { seg: seg.name, off: seg.lc };
        this.list(line, ctx, text, seg, []);
        if (this.model !== "TINY") {
          this.one("        MOV     DX, DGROUP", line, { ...ctx, depth: ctx.depth + 1, macro: ".STARTUP" });
          this.one("        MOV     DS, DX", line, { ...ctx, depth: ctx.depth + 1, macro: ".STARTUP" });
        }
        return;
      }
      case ".EXIT": {
        this.list(line, ctx, text, null, []);
        const sub = { ...ctx, depth: ctx.depth + 1, macro: ".EXIT" };
        if (rest.length) this.one(`        MOV     AX, 4C00H + (${arg})`, line, sub);
        else this.one("        MOV     AH, 4CH", line, sub);
        this.one("        INT     21H", line, sub);
        return;
      }
      case ".186": case ".286": case ".286P": case ".386": case ".386P": case ".486": case ".586":
        this.warn(line, `${d}: this lab's CPU is an 8086, so only 8086 instructions are assembled`);
        break;
      case ".RADIX": {
        const v = rest[0] && rest[0].t === "num" ? parseInt(rest[0].raw, 10) : NaN;
        if (![2, 8, 10, 16].includes(v)) fail(".RADIX can be 2, 8, 10 or 16");
        this.radix = v;
        break;
      }
      case "%OUT": case "ECHO": break;
      case "REPT": case "REPEAT": case "IRP": case "FOR": case "IRPC": case "FORC": {
        this.collect = { kind: d === "REPEAT" ? "REPT" : d === "FOR" ? "IRP" : d === "FORC" ? "IRPC" : d, args: arg, body: [], depth: 1, line, ctx };
        break;
      }
      case "ENDM": fail("ENDM without MACRO or REPT");
      case "LOCAL": fail("LOCAL belongs inside a macro");
      case "EXITM": break;
      case "PUBLIC": case "GLOBAL": break;
      case "EXTRN": case "EXTERN": this.warn(line, "EXTRN is for programs in several files: here everything is in one program, so the name must be defined in it"); break;
      default: break;     // TITLE, PAGE, .LIST and the others change only a printed listing
    }
    this.list(line, ctx, text, null, []);
  }

  simplified(name, align, cls, line) {
    if (!this.model) fail(`.${cls === "BSS" ? "DATA?" : cls === "CODE" ? "CODE" : cls === "CONST" ? "CONST" : "DATA"} needs .MODEL first (.MODEL SMALL)`);
    while (this.segStack.length && !this.segStack[this.segStack.length - 1].implicit) this.segStack.pop();
    this.openSegment(name, { align: align === "WORD" ? 2 : 16, combine: "PUBLIC", cls }, line).simple = true;
  }

  segOptions(toks, line) {
    const o = { align: 16, combine: "", cls: "", at: null };
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t === "str") { o.cls = t.v.toUpperCase(); continue; }
      if (t.t !== "id") continue;
      switch (t.v) {
        case "BYTE": o.align = 1; break;
        case "WORD": o.align = 2; break;
        case "DWORD": o.align = 4; break;
        case "PARA": o.align = 16; break;
        case "PAGE": o.align = 256; break;
        case "PUBLIC": case "STACK": case "COMMON": case "MEMORY": case "PRIVATE": o.combine = t.v; break;
        case "AT": {
          const v = this.ev(new Parser(toks.slice(k + 1).filter((x) => x.t !== "str")).expr());
          if (!v.plain()) fail("SEGMENT AT needs a number: VIDEO SEGMENT AT 0B800H");
          o.at = v.c & 0xFFFF;
          k = toks.length;
          break;
        }
        case "USE16": break;
        case "USE32": case "FLAT": fail("USE32 is for the 80386: the 8086 has 16-bit segments");
        default: this.warn(line, `${t.raw}: not a segment option, ignored`);
      }
    }
    return o;
  }

  openSegment(name, o, line) {
    let s = this.segs.get(name);
    if (!s) {
      s = { name, align: o.align ?? 16, combine: o.combine || "", cls: o.cls || "", at: o.at ?? null, implicit: !!o.implicit, lc: 0, max: 0, data: [], fix: [], line, code: false };
      this.segs.set(name, s);
      this.segOrder.push(name);
      if (!o.implicit) this.defineSymbol(name, { kind: "seg" }, line, true);
    } else if (o.cls && !s.cls) s.cls = o.cls;
    if (s.combine === "STACK" || o.combine === "STACK") this.stackSeg = name;
    this.segStack.push(s);
    return s;
  }
  cur() { return this.segStack[this.segStack.length - 1] || null; }
  needSegment() {
    const s = this.cur();
    if (!s) fail(this.model ? "This line needs a segment: put it after .CODE or .DATA" : "This line needs a segment: put it between NAME SEGMENT and NAME ENDS");
    return s;
  }
  here() { const s = this.needSegment(); return { seg: s.name, off: s.lc }; }

  defineSymbol(name, props, line, quiet = false) {
    if (name in R16 || name in R8 || name in SREG) fail(`${name} is a register and cannot be a name`);
    if (MNEMONIC_SET.has(name) && props.kind !== "seg") fail(`${name} is an instruction and cannot be a name`);
    const old = this.syms.get(name);
    if (old && old.pass === this.pass && !quiet) {
      if (old.kind === "seg" && props.kind === "seg") return;
      fail(`${name} is already defined (line ${old.line})`);
    }
    if (old && old.pass === this.pass && quiet) return;
    this.syms.set(name, { name, ...props, pass: this.pass, line });
  }

  defineLabel(tok) {
    const s = this.needSegment();
    s.code = true;
    this.defineSymbol(tok.v, { kind: "label", type: NEAR, seg: s.name, off: s.lc }, this.lineCtx.line);
  }

  // ---------------------------------------------------------------- macros, REPT, IRP, IRPC
  collectLine(text, line, ctx) {
    const c = this.collect;
    const toks = (() => { try { return lex(text, this.radix); } catch { return []; } })();
    const w0 = toks[0] && toks[0].t === "id" ? toks[0].v : "", w1 = toks[1] && toks[1].t === "id" ? toks[1].v : "";
    if (BLOCKS.has(w0) || BLOCKS.has(w1)) c.depth++;
    if (w0 === "ENDM" || (w1 === "ENDM" && toks.length === 2)) {
      if (--c.depth === 0) {
        this.collect = null;
        this.list(line, ctx, text, null, []);
        if (c.kind === "MACRO") this.macros.set(c.name, c);
        else this.repeat(c, line, ctx);
        return;
      }
    }
    c.body.push(text);
    this.list(line, ctx, text, null, []);
  }

  repeat(c, line, ctx) {
    if (++this.depthGuard > 2000) fail("Too many macro expansions");
    const sub = { ...ctx, depth: (ctx.depth || 0) + 1, macro: c.kind };
    if (c.kind === "REPT") {
      const v = this.ev(new Parser(lex(c.args, this.radix)).expr());
      if (!v.plain()) fail("REPT needs a count");
      if (v.c > 10000) fail("REPT count is too large");
      for (let k = 0; k < v.c; k++) this.lines(this.expandLocals(c.body), { ...sub, line });
      return;
    }
    const m = /^([A-Za-z_@$?][\w@$?]*)\s*,\s*(.*)$/s.exec(c.args);
    if (!m) fail(`${c.kind} is written ${c.kind} name, <list>`);
    const param = m[1].toUpperCase();
    let values;
    if (c.kind === "IRP") values = splitArgs(m[2].trim().replace(/^<([\s\S]*)>$/, "$1"));
    else { const s = m[2].trim().replace(/^<([\s\S]*)>$/, "$1").replace(/^(['"])(.*)\1$/, "$2"); values = [...s]; }
    for (const v of values) this.lines(this.expandLocals(c.body.map((l) => replaceParams(l, { [param]: v }))), { ...sub, line });
  }

  expandLocals(body) {
    const locals = {};
    const out = [];
    for (const l of body) {
      const m = /^\s*LOCAL\s+(.*)$/i.exec(l);
      if (m) { for (const n of m[1].replace(/;.*$/, "").split(",")) if (n.trim()) locals[n.trim().toUpperCase()] = "??" + (this.localCount++).toString(16).toUpperCase().padStart(4, "0"); continue; }
      out.push(l);
    }
    return Object.keys(locals).length ? out.map((l) => replaceParams(l, locals)) : out;
  }

  invoke(name, text, toks, at, line, ctx) {
    const m = this.macros.get(name);
    if (++this.depthGuard > 2000 || (ctx.depth || 0) > 40) fail("Macros call each other too deeply");
    const label = at ? text.replace(/:.*$/s, "").trim() : null;
    let argText = text;
    if (label) argText = argText.slice(argText.indexOf(":") + 1);
    argText = argText.replace(/^\s*[\w@$?]+/, "");
    const args = splitArgs(argText).map((a) => (a.startsWith("%") ? String(this.ev(new Parser(lex(a.slice(1), this.radix)).expr()).c) : a));
    const values = {};
    m.params.forEach((p, k) => {
      const a = args[k];
      if ((a == null || a === "") && m.required.has(p)) fail(`Macro ${name} needs ${p}`);
      values[p] = a != null && a !== "" ? a : m.defaults[p] ?? "";
    });
    if (args.length > m.params.length && args.slice(m.params.length).some(Boolean)) this.warn(line, `Macro ${name} has ${m.params.length} parameter(s); the rest are ignored`);
    const body = this.expandLocals(m.body.map((l) => replaceParams(l, values)));
    this.lines(body, { ...ctx, depth: (ctx.depth || 0) + 1, macro: name, line });
  }

  // ---------------------------------------------------------------- data
  data(nameTok, dir, rest, text, line, ctx) {
    const unit = DATA[dir];
    const seg = this.needSegment();
    const start = seg.lc, fix0 = seg.fix.length;
    const items = splitTop(rest);
    if (!rest.length) fail(`${dir} needs a value (use ? for none)`);
    let units = 0, first = null;
    for (const item of items) {
      if (!item.length) fail(`${dir} has an empty value between commas`);
      const n = this.dataItem(item, unit, seg);
      if (first == null) first = this.lastDup ?? n;
      units += n;
    }
    if (nameTok) {
      this.defineSymbol(nameTok.v, { kind: "var", type: unit, seg: seg.name, off: start, length: first ?? 1, lengthof: units, sizeof: units * unit }, line);
    }
    this.list(line, ctx, text, seg, this.bytesOf(seg, start), null, start, fix0);
  }

  dataItem(toks, unit, seg) {
    this.lastDup = null;
    const dupAt = toks.findIndex((t) => t.t === "id" && t.v === "DUP");
    if (dupAt > 0) {
      const count = this.ev(new Parser(toks.slice(0, dupAt)).expr());
      if (!count.plain()) fail("DUP needs a count first: 10 DUP (0)");
      if (count.c < 0 || count.c > 0x10000) fail("DUP count is out of range");
      let inner = toks.slice(dupAt + 1);
      if (!(inner[0] && inner[0].v === "(" && inner[inner.length - 1].v === ")")) fail("DUP is written count DUP (values)");
      inner = inner.slice(1, -1);
      const parts = splitTop(inner);
      const startLc = seg.lc;
      let per = 0;
      for (const p of parts) per += this.dataItem(p, unit, seg);
      const bytes = seg.lc - startLc;
      if (count.c === 0) { seg.lc = startLc; return 0; }
      for (let k = 1; k < count.c; k++) {
        for (let b = 0; b < bytes; b++) this.emitByte(seg, seg.data[startLc + b] ?? 0);
        for (const f of seg.fix.filter((f) => f.off >= startLc && f.off < startLc + bytes && f.pass === this.pass)) seg.fix.push({ ...f, off: f.off + k * bytes });
      }
      this.lastDup = count.c;
      return per * count.c;
    }
    if (toks.length === 1 && toks[0].t === "str" && (unit === 1 || toks[0].v.length > unit)) {
      if (unit !== 1) fail(`Only DB can hold a string longer than ${unit} characters`);
      for (const ch of toks[0].v) this.emitByte(seg, ch.charCodeAt(0) & 0xFF);
      return toks[0].v.length;
    }
    const v = this.ev(new Parser(toks).expr());
    if (v.uninit) { for (let k = 0; k < unit; k++) this.emitByte(seg, 0); return 1; }
    if (v.regs.length || v.mem) fail("A register or [ ] cannot be stored with DB / DW");
    if (v.segv) {
      if (unit !== 2) fail("A segment address takes a word: DW SEG X");
      this.emitSeg(seg, v.segv);
      return 1;
    }
    if (v.sym) {
      const off = this.symOffset(v.sym, this.model ? "group" : "seg") + v.c;
      if (unit === 1) fail("An address does not fit in a byte: use DW");
      if (unit === 2) { this.emitWord(seg, off); return 1; }
      if (unit === 4) { this.emitWord(seg, off); this.emitSeg(seg, this.frameName(v.sym.seg)); return 1; }
      fail(`An address cannot be stored as ${unit} bytes`);
    }
    let c = v.c;
    if (unit === 1 && (c < -128 || c > 255) && !v.unknown) fail(`${c} does not fit in a byte (DB holds -128..255)`);
    if (unit === 2 && (c < -32768 || c > 65535) && !v.unknown) fail(`${c} does not fit in a word (DW holds -32768..65535)`);
    if (unit === 4 && (c < -2147483648 || c > 4294967295) && !v.unknown) fail(`${c} does not fit in a double word`);
    let big = BigInt.asUintN(unit * 8, BigInt(Math.trunc(c)));
    for (let k = 0; k < unit; k++) { this.emitByte(seg, Number(big & 0xFFn)); big >>= 8n; }
    return 1;
  }

  emitByte(seg, b) {
    if (seg.reserveOnly) fail("The stack segment cannot hold code or data here");
    if (seg.lc > 0xFFFF) fail("The segment is larger than 64 KB");
    if (seg.at != null) { seg.lc++; return; }
    seg.data[seg.lc++] = b & 0xFF;
    if (seg.lc > seg.max) seg.max = seg.lc;
  }
  emitBytes(seg, bytes) { for (const b of bytes) this.emitByte(seg, b); }
  emitWord(seg, w) { this.emitByte(seg, w & 0xFF); this.emitByte(seg, (w >> 8) & 0xFF); }
  emitSeg(seg, name) {
    const f = this.frameOf(name);
    if (f.abs) { this.emitWord(seg, f.value); return; }
    seg.fix.push({ off: seg.lc, target: name, pass: this.pass });
    this.emitWord(seg, f.value);
  }
  bytesOf(seg, start) {
    const out = [];
    for (let k = start; k < seg.lc && out.length < 4096; k++) out.push(seg.data[k] ?? 0);
    return out;
  }

  // ---------------------------------------------------------------- symbols, segments and groups
  lookup(name) {
    const s = this.syms.get(name);
    if (!s) return null;
    if (s.pass !== this.pass && s.pass < this.pass - 1 && s.kind !== "seg" && s.kind !== "group") return null;   // gone from the program
    return s;
  }
  groupOf(segName) {
    for (const [g, members] of this.groups) if (members.includes(segName)) return g;
    return null;
  }
  frameName(segName) {
    if (this.model) { const g = this.groupOf(segName); if (g) return g; }
    return segName;
  }
  frameOf(name) {
    const s = this.segs.get(name) || null;
    if (s && s.at != null) return { abs: true, value: s.at };
    const sym = this.syms.get(name);
    if (sym && sym.kind === "segalias") return this.frameOf(sym.target);
    const l = this.layout.get(name);
    return { abs: false, value: l ? l.frame : 0 };
  }
  groupBase(segName) {
    const l = this.layout.get(segName);
    return l ? l.groupBase : 0;
  }
  symOffset(sym, rel) {
    if (!sym || sym.seg == null) return sym ? sym.off || 0 : 0;
    return (sym.off || 0) + (rel === "group" && this.groupOf(sym.seg) ? this.groupBase(sym.seg) : 0);
  }
  /** Which segment register reaches a variable, and whether through its group: { reg, rel } */
  segFor(op, line) {
    const def = op.base === "BP" ? "SS" : "DS";
    const sym = op.sym;
    if (op.ov) {
      const a = this.assume[op.ov];
      return { reg: op.ov, rel: sym && a && a === this.groupOf(sym.seg) ? "group" : "seg" };
    }
    if (!sym || sym.seg == null) return { reg: def, rel: "seg" };
    const g = this.groupOf(sym.seg);
    for (const r of [def, "DS", "SS", "ES", "CS"]) {
      const a = this.assume[r];
      if (a == null) continue;
      if (a === sym.seg) return { reg: r, rel: "seg" };
      if (g && a === g) return { reg: r, rel: "group" };
    }
    const segInfo = this.segs.get(sym.seg);
    if (segInfo && segInfo.at != null) {
      this.error(line, `${sym.name} is in ${sym.seg} (at ${hexH(segInfo.at)}): put that segment in ES (MOV AX, ${sym.seg} / MOV ES, AX / ASSUME ES:${sym.seg}) and write ES:${sym.name}`);
    } else {
      this.error(line, `${sym.name} is in segment ${sym.seg}, but no segment register is ASSUMEd to it: write ASSUME DS:${sym.seg} (and load DS with MOV AX, ${sym.seg} / MOV DS, AX)`);
    }
    return { reg: def, rel: "seg" };
  }

  // ---------------------------------------------------------------- evaluation
  ev(node) {
    switch (node.n) {
      case "num": return new V(node.v);
      case "str": {
        if (node.v.length > 2) fail(`'${node.v}' is a string: only DB can hold it (a number can be 1 or 2 characters)`);
        let c = 0;
        for (const ch of node.v) c = (c << 8) | (ch.charCodeAt(0) & 0xFF);
        const v = new V(c);
        v.str = node.v;
        return v;
      }
      case "loc": {
        const s = this.cur();
        const v = new V();
        if (!s) fail("$ needs a segment");
        v.sym = { name: "$", kind: "label", type: NEAR, seg: s.name, off: this.stmtStart ?? s.lc };
        return v;
      }
      case "uninit": { const v = new V(); v.uninit = true; return v; }
      case "this": {
        const ty = node.type, v = new V(), s = this.needSegment();
        v.sym = { name: "THIS", kind: "label", type: ty in SIZES ? SIZES[ty] : ty === "FAR" ? FAR : NEAR, seg: s.name, off: s.lc };
        return v;
      }
      case "id": return this.evId(node);
      case "brk": { const v = this.ev(node.a); v.mem = true; return v; }
      case "ptr": {
        const v = this.ev(node.a);
        if (node.type === "NEAR" || node.type === "FAR") v.dist = node.type.toLowerCase();
        else v.size = SIZES[node.type];
        return v;
      }
      case "seg": {
        const v = this.ev(node.a);
        if (node.s.n === "id" && node.s.v in SREG) { v.ov = node.s.v; return v; }
        if (node.s.n === "id") {
          const s = this.syms.get(node.s.v);
          if (s && (s.kind === "seg" || s.kind === "group")) {
            for (const r of ["DS", "ES", "SS", "CS"]) if (this.assume[r] === node.s.v) { v.ov = r; break; }
            v.ovName = node.s.v;
            if (!v.ov) fail(`No segment register is ASSUMEd to ${node.s.v}`);
            return v;
          }
        }
        fail("Only a segment register (ES:, CS:, SS:, DS:) can come before ':'");
        return v;
      }
      case "un": return this.unary(node.op, node.a);
      case "bin": return this.binary(node.op, node.a, node.b);
    }
    fail("Bad expression");
  }

  evId(node) {
    const name = node.v, v = new V();
    if (name in R16 || name in R8 || name in SREG) { v.regs = [name]; return v; }
    if (/^E(AX|BX|CX|DX|SI|DI|SP|BP)$/.test(name)) fail(`${name} is a 32-bit register of the 80386: the 8086 has ${name.slice(1)}`);
    if (name === "FS" || name === "GS") fail(`${name} is an 80386 segment register`);
    if (name in SIZES) return new V(SIZES[name]);
    if (name === "@DATA" || name === "@STACK") { if (!this.model) fail(`${name} needs .MODEL`); v.segv = "DGROUP"; return v; }
    if (name === "@CODE") { if (!this.model) fail("@CODE needs .MODEL"); v.segv = this.model === "TINY" ? "DGROUP" : "_TEXT"; return v; }
    if (name === "@MODEL") return new V({ TINY: 1, SMALL: 2, COMPACT: 3, MEDIUM: 4, LARGE: 5, HUGE: 6 }[this.model] || 0);
    if (name === "@CPU") return new V(0x0101);
    const s = this.lookup(name);
    if (!s) {
      if (!this.undef.has(name)) this.undef.set(name, this.lineCtx ? this.lineCtx.line : 0);
      v.unknown = true;
      return v;
    }
    switch (s.kind) {
      case "equ": v.c = s.value; v.unknown = !!s.unknown; return v;
      case "seg": case "group": v.segv = name; return v;
      case "segalias": v.segv = s.target; return v;
      default: v.sym = s; if (s.pass !== this.pass && s.line > (this.lineCtx ? this.lineCtx.line : 0)) v.fwd = true; return v;
    }
  }

  unary(op, a) {
    const v = this.ev(a);
    switch (op) {
      case "+": return v;
      case "-": if (!v.plain()) fail("Only a number can be negative"); v.c = -v.c; return v;
      case "NOT": if (!v.plain()) fail("NOT needs a number"); v.c = ~v.c & 0xFFFF; return v;
      case "OFFSET": {
        if (v.regs.length) fail("OFFSET needs a label or a variable, not a register");
        const r = new V(v.c);
        r.unknown = v.unknown;
        r.isOff = true;
        if (v.sym) r.c += v.ovName ? v.sym.off + (v.ovName === this.groupOf(v.sym.seg) ? this.groupBase(v.sym.seg) : 0) : this.symOffset(v.sym, this.model ? "group" : "seg");
        else if (!v.unknown && !v.plain()) fail("OFFSET needs a label or a variable");
        return r;
      }
      case "SEG": {
        const r = new V();
        if (v.unknown) { r.unknown = true; r.segv = null; return r; }
        if (!v.sym || v.sym.seg == null) fail("SEG needs a label or a variable");
        r.segv = this.frameName(v.sym.seg);
        return r;
      }
      case "TYPE": {
        if (v.regs.length && !v.mem) return new V(v.regs[0] in R8 ? 1 : 2);
        if (v.size) return new V(v.size);
        if (v.sym) return new V(v.sym.type === NEAR ? 0xFFFF : v.sym.type === FAR ? 0xFFFE : v.sym.type || 0);
        return new V(0);
      }
      case "LENGTH": case "LENGTHOF": return new V(v.sym ? (op === "LENGTH" ? v.sym.length : v.sym.lengthof) ?? 1 : v.unknown ? 0 : fail(`${op} needs a variable`));
      case "SIZE": case "SIZEOF": return new V(v.sym ? (op === "SIZE" ? (v.sym.length ?? 1) * Math.max(1, v.sym.type) : v.sym.sizeof ?? 0) : v.unknown ? 0 : fail(`${op} needs a variable`));
      case "HIGH": if (v.sym || v.regs.length || v.segv) fail("HIGH needs a number"); v.c = (v.c >> 8) & 0xFF; return v;
      case "LOW": if (v.sym || v.regs.length || v.segv) fail("LOW needs a number"); v.c &= 0xFF; return v;
      case "SHORT": v.dist = "short"; return v;
      case ".TYPE": return new V(v.sym ? 0x22 : v.regs.length ? 0x30 : 0x24);
    }
    fail(`Unknown operator ${op}`);
  }

  binary(op, a, b) {
    const x = this.ev(a), y = this.ev(b);
    if (op === "+" || op === "-") {
      const sign = op === "+" ? 1 : -1, r = new V(x.c + sign * y.c);
      if (y.regs.length && sign < 0) fail("A register cannot be subtracted");
      if (y.sym && sign < 0) {
        if (x.sym && x.sym.seg === y.sym.seg) { r.c += (x.sym.off || 0) - (y.sym.off || 0); }
        else if (x.sym) fail(`${x.sym.name} and ${y.sym.name} are in different segments: they cannot be subtracted`);
        else fail("An address cannot be subtracted from a number");
      } else {
        if (x.sym && y.sym) fail(`Two addresses (${x.sym.name} and ${y.sym.name}) cannot be added`);
        r.sym = x.sym || y.sym;
      }
      if (x.segv && y.segv) fail("Two segments cannot be added");
      if (y.segv && sign < 0) fail("A segment cannot be subtracted");
      r.segv = x.segv || y.segv;
      r.regs = [...x.regs, ...y.regs];
      r.mem = x.mem || y.mem;
      r.size = x.size || y.size;
      r.dist = x.dist || y.dist;
      r.ov = x.ov || y.ov;
      r.ovName = x.ovName || y.ovName;
      r.unknown = x.unknown || y.unknown;
      r.isOff = x.isOff || y.isOff;
      return r;
    }
    if (!x.plain() || !y.plain()) {
      if (x.unknown || y.unknown) { const r = new V(0); r.unknown = true; return r; }
      fail(`${op} works on numbers only`);
    }
    const r = new V();
    r.unknown = x.unknown || y.unknown;
    const p = x.c, q = y.c;
    switch (op) {
      case "*": r.c = p * q; break;
      case "/": if (!q) { if (r.unknown) { r.c = 0; break; } fail("Division by zero"); } r.c = Math.trunc(p / q); break;
      case "MOD": if (!q) { if (r.unknown) { r.c = 0; break; } fail("Division by zero"); } r.c = p % q; break;
      case "SHL": r.c = p << q; break;
      case "SHR": r.c = p >>> q; break;
      case "AND": r.c = p & q; break;
      case "OR": r.c = p | q; break;
      case "XOR": r.c = p ^ q; break;
      case "EQ": r.c = p === q ? 0xFFFF : 0; break;
      case "NE": r.c = p !== q ? 0xFFFF : 0; break;
      case "LT": r.c = p < q ? 0xFFFF : 0; break;
      case "LE": r.c = p <= q ? 0xFFFF : 0; break;
      case "GT": r.c = p > q ? 0xFFFF : 0; break;
      case "GE": r.c = p >= q ? 0xFFFF : 0; break;
      default: fail(`Unknown operator ${op}`);
    }
    return r;
  }

  // ---------------------------------------------------------------- operands
  operand(toks) {
    if (!toks.length) fail("An operand is missing (two commas, or a comma at the end?)");
    const p = new Parser(toks), node = p.expr();
    if (!p.done()) {
      const t = p.peek();
      fail(t.t === "op" && t.v === "," ? "Too many operands" : `"${t.raw || t.v}" does not belong here${t.t === "id" && MNEMONIC_SET.has(t.v) ? " (two instructions on one line?)" : ""}`);
    }
    const v = this.ev(node);
    if (v.regs.length && !v.mem) {
      if (v.regs.length > 1 || v.c || v.sym) fail("Registers can be added only inside [ ]: [BX+SI+2]");
      const r = v.regs[0];
      if (r in SREG) return { k: "sreg", r, code: SREG[r] };
      return { k: "reg", r, size: r in R8 ? 1 : 2, code: r in R8 ? R8[r] : R16[r] };
    }
    if (v.str && v.str.length > 2) fail("A string can be an operand only with DB");
    const isData = v.sym && v.sym.type > 0;
    if (v.mem || (isData && !v.isOff)) {
      let base = null, index = null;
      for (const r of v.regs) {
        if (r === "BX" || r === "BP") { if (base) fail(`[${base}+${r}]: the 8086 can use one of BX and BP, plus one of SI and DI`); base = r; }
        else if (r === "SI" || r === "DI") { if (index) fail(`[${index}+${r}]: the 8086 can use one of SI and DI, plus one of BX and BP`); index = r; }
        else fail(`[${r}] cannot address memory on the 8086: only BX, BP, SI and DI can (MOV SI, ${r} first)`);
      }
      return { k: "mem", base, index, c: v.c, sym: v.sym, size: v.size || (isData ? v.sym.type : 0), ov: v.ov, dist: v.dist, unknown: v.unknown, direct: !base && !index, ovName: v.ovName, isOff: v.isOff };
    }
    if (v.sym && v.sym.type < 0 && !v.isOff) return { k: "label", sym: v.sym, c: v.c, dist: v.dist, unknown: v.unknown };
    if (v.segv) return { k: "imm", c: 0, segv: v.segv, size: v.size, unknown: v.unknown };
    if (v.sym && v.isOff === false) fail(`Use OFFSET ${v.sym.name} for its address`);
    return { k: "imm", c: v.c, size: v.size, unknown: v.unknown, dist: v.dist, isOff: v.isOff };
  }

  // ---------------------------------------------------------------- instructions
  instruction(mn, toks, text, line, ctx) {
    const seg = this.needSegment();
    seg.code = true;
    const start = seg.lc, fix0 = seg.fix.length;
    this.stmtStart = start;
    const pre = [];
    while (mn in PREFIX) {
      pre.push(PREFIX[mn]);
      if (!toks.length || toks[0].t !== "id") break;
      mn = toks[0].v;
      toks = toks.slice(1);
      if (!(mn in ZERO) && !(mn in STRING_OPS) && !(mn in PREFIX) && !MNEMONIC_SET.has(mn)) fail(`${mn} cannot follow REP`);
    }
    if (pre.length && (mn in PREFIX)) { this.emitBytes(seg, pre); this.finish(seg, start, line, ctx, text, fix0); return; }
    if (NOT_8086[mn]) fail(`${mn} is an ${NOT_8086[mn]} instruction: the 8086 does not have it`);
    if (!MNEMONIC_SET.has(mn)) {
      if (mn === "ESC") fail("ESC is for an 8087 coprocessor, which this lab does not have");
      fail(`${mn} is not an 8086 instruction or a directive${this.suggest(mn, true)}`);
    }
    const ops = splitTop(toks).map((g) => this.operand(g));
    const out = this.encode(mn, ops, pre.length, line);
    if (pre.length && !(mn in ZERO || mn in STRING_OPS)) this.warn(line, `${mn} after a REP prefix: REP repeats only string instructions`);
    if (this.firstCode == null) this.firstCode = { seg: seg.name, off: start };
    this.emitBytes(seg, pre);
    const base = seg.lc;
    for (let k = 0; k < out.b.length; k++) {
      const f = out.fix && out.fix.find((x) => x.at === k);
      if (f) { seg.fix.push({ off: base + k, target: f.target, pass: this.pass }); }
      this.emitByte(seg, out.b[k]);
    }
    this.lineMap.push({ line, seg: seg.name, off: start, len: seg.lc - start });
    this.finish(seg, start, line, ctx, text, fix0);
  }

  finish(seg, start, line, ctx, text, fix0) { this.list(line, ctx, text, seg, this.bytesOf(seg, start), null, start, fix0); }

  list(line, ctx, text, seg, bytes, note = null, off = null, fix0 = null) {
    this.listed = true;
    const fix = [];
    if (seg && fix0 != null) for (const f of seg.fix.slice(fix0)) if (f.pass === this.pass) fix.push(f.off - off);
    this.listing.push({ line, file: ctx.file || null, depth: ctx.depth || 0, macro: ctx.macro || null, seg: seg ? seg.name : null, off: off ?? (seg ? seg.lc : null), bytes, fix, text, note });
  }

  suggest(name, mnemonic = false) {
    const pool = mnemonic ? MNEMONICS : [...this.syms.keys()].filter((k) => !k.startsWith("??"));
    let best = null, bestD = 3;
    for (const p of pool) {
      if (Math.abs(p.length - name.length) > 2) continue;
      const d = distance(name, p);
      if (d < bestD || (d === bestD && best && p.length < best.length)) { best = p; bestD = d; }
    }
    return best && best !== name ? ` (did you mean ${best}?)` : "";
  }

  imm(op, size, what) {
    const c = op.c;
    if (op.unknown) return c & (size === 1 ? 0xFF : 0xFFFF);
    if (size === 1 && (c < -128 || c > 255)) fail(`${c} (${hexH(c & 0xFFFFFFFF)}) does not fit in a byte${what ? " for " + what : ""}`);
    if (size === 2 && (c < -32768 || c > 65535)) fail(`${c} does not fit in 16 bits`);
    return c & (size === 1 ? 0xFF : 0xFFFF);
  }

  modrm(op, reg, line) {
    if (op.k === "reg") return { pre: [], b: [0xC0 | (reg << 3) | op.code] };
    const pre = [];
    let disp = op.c;
    const def = op.base === "BP" ? "SS" : "DS";
    if (op.sym) {
      const r = this.segFor(op, line);
      disp += this.symOffset(op.sym, r.rel);
      if (r.reg !== def) pre.push(OVERRIDE[r.reg]);
    } else if (op.ov && op.ov !== def) pre.push(OVERRIDE[op.ov]);
    disp = ((disp % 0x10000) + 0x10000) % 0x10000;
    if (op.direct) {
      if (!op.sym && !op.ov && this.hasSegments) this.warn(line, `[${hexH(disp)}]: MASM and JWasm read a number in [ ] as that number, not memory: write DS:[${hexH(disp)}] for the DOS machine`);
      return { pre, b: [(reg << 3) | 6, disp & 0xFF, disp >> 8] };
    }
    const rm = { "BX+SI": 0, "BX+DI": 1, "BP+SI": 2, "BP+DI": 3, "+SI": 4, "+DI": 5, "BP+": 6, "BX+": 7 }[`${op.base || ""}+${op.index || ""}`];
    const sd = disp > 32767 ? disp - 65536 : disp;
    if (sd === 0 && rm !== 6 && !op.sym) return { pre, b: [(reg << 3) | rm] };
    if (!op.sym && !op.unknown && sd >= -128 && sd <= 127) return { pre, b: [0x40 | (reg << 3) | rm, sd & 0xFF] };
    return { pre, b: [0x80 | (reg << 3) | rm, disp & 0xFF, disp >> 8] };
  }

  /** opcode bytes + ModRM for an r/m operand: { b, fix } */
  rmForm(opcode, reg, op, line, tail = []) {
    const m = this.modrm(op, reg, line);
    return { b: [...m.pre, ...[].concat(opcode), ...m.b, ...tail] };
  }

  sizeOf(a, b, mn) {
    const sa = a.k === "reg" ? a.size : a.k === "sreg" ? 2 : a.k === "mem" ? a.size : 0;
    const sb = b ? (b.k === "reg" ? b.size : b.k === "sreg" ? 2 : b.k === "mem" ? b.size : b.k === "imm" ? b.size || 0 : 0) : 0;
    if (sa && sb && sa !== sb && !(b.k === "imm")) fail(`${mn}: the operands are of different sizes (${sizeName(sa)} and ${sizeName(sb)})`);
    if (sa && sb && b.k === "imm" && b.size && sa !== b.size) fail(`${mn}: ${sizeName(sa)} operand with a ${sizeName(b.size)} PTR value`);
    const s = sa || sb;
    if (s > 2) fail(`${mn} works on bytes and words: the 8086 has no ${sizeName(s)} ${mn}`);
    return s;
  }

  encode(mn, ops, npre, line) {
    const [a, b] = ops;
    const need = (n) => {
      if (ops.length < n) fail(`${mn} needs ${n === 1 ? "an operand" : n + " operands"}`);
      if (ops.length > n) fail(`${mn} takes ${n === 0 ? "no operands" : n === 1 ? "one operand" : n + " operands"}`);
    };
    if (mn in ZERO) {
      if (mn === "XLATB" && ops.length) need(0);
      if (ops.length) {
        if (mn in { MOVSB: 1, MOVSW: 1, CMPSB: 1, CMPSW: 1, STOSB: 1, STOSW: 1, LODSB: 1, LODSW: 1, SCASB: 1, SCASW: 1 }) fail(`${mn} takes no operands: it uses DS:SI and ES:DI`);
        need(0);
      }
      return { b: [ZERO[mn]] };
    }
    if (mn in ALU_OPS) { need(2); return this.alu(mn, ALU_OPS[mn], a, b, line); }
    if (mn in JCC) { need(1); return this.jcc(mn, JCC[mn], a, npre, line); }
    if (mn in SHIFTS) {
      if (ops.length === 1) fail(`${mn} needs a count: ${mn} ${a.r || "AX"}, 1 or ${mn} ${a.r || "AX"}, CL`);
      need(2);
      const s = this.sizeOf(a, null, mn);
      if (!s) fail(`${mn}: write BYTE PTR or WORD PTR (the size of the memory operand is not known)`);
      if (a.k !== "reg" && a.k !== "mem") fail(`${mn}'s first operand is a register or memory`);
      const w = s === 2 ? 1 : 0;
      if (b.k === "reg" && b.r === "CL") return this.rmForm(0xD2 | w, SHIFTS[mn], a, line);
      if (b.k === "imm" && b.c === 1) return this.rmForm(0xD0 | w, SHIFTS[mn], a, line);
      if (b.k === "imm") fail(`${mn} by ${b.c}: the 8086 shifts by 1 or by CL (MOV CL, ${b.c} / ${mn} ${a.r || "..."}, CL); ${mn} by a number is an 80186 instruction`);
      fail(`${mn}'s count is 1 or CL`);
    }
    if (mn in GROUP3) {
      if (mn === "IMUL" && ops.length > 1) fail("IMUL with 2 or 3 operands is an 80186 instruction: on the 8086, IMUL BL (AX = AL * BL) or IMUL BX (DX:AX = AX * BX)");
      if ((mn === "MUL" || mn === "DIV" || mn === "IDIV") && ops.length > 1) fail(`${mn} has one operand on the 8086: ${mn} BL uses AX, ${mn} BX uses DX:AX`);
      need(1);
      if (a.k === "imm") fail(`${mn} needs a register or memory, not a number (MOV BL, ${a.c} / ${mn} BL)`);
      const s = this.sizeOf(a, null, mn);
      if (!s) fail(`${mn}: write BYTE PTR or WORD PTR (the size of the memory operand is not known)`);
      return this.rmForm(s === 2 ? 0xF7 : 0xF6, GROUP3[mn], a, line);
    }
    if (mn in STRING_OPS) return this.stringOp(mn, ops, line);
    switch (mn) {
      case "MOV": need(2); return this.mov(a, b, line);
      case "XCHG": {
        need(2);
        if (a.k === "imm" || b.k === "imm") fail("XCHG swaps two registers, or a register and memory");
        if (a.k === "sreg" || b.k === "sreg") fail("XCHG cannot swap a segment register");
        const s = this.sizeOf(a, b, mn);
        if (a.k === "mem" && b.k === "mem") fail("XCHG cannot swap two memory operands");
        if (a.k === "reg" && b.k === "reg" && s === 2 && (a.r === "AX" || b.r === "AX")) return { b: [0x90 | (a.r === "AX" ? b.code : a.code)] };
        const [r, m] = a.k === "reg" ? [a, b] : [b, a];
        return this.rmForm(s === 2 ? 0x87 : 0x86, r.code, m, line);
      }
      case "TEST": {
        need(2);
        const s = this.sizeOf(a, b, mn);
        if (!s) fail("TEST: write BYTE PTR or WORD PTR (the size is not known)");
        const w = s === 2 ? 1 : 0;
        if (b.k === "imm" || a.k === "imm") {
          const [d, i] = b.k === "imm" ? [a, b] : [b, a];
          if (d.k === "reg" && d.code === 0) return { b: [0xA8 | w, ...this.immBytes(i, s, mn)] };
          return this.rmForm(0xF6 | w, 0, d, line, this.immBytes(i, s, mn));
        }
        if (a.k === "mem" && b.k === "mem") fail("TEST cannot compare two memory operands");
        const [r, m] = b.k === "reg" ? [b, a] : [a, b];
        return this.rmForm(0x84 | w, r.code, m, line);
      }
      case "LEA": case "LDS": case "LES": {
        need(2);
        if (a.k !== "reg" || a.size !== 2) fail(`${mn}'s first operand is a 16-bit register`);
        if (b.k !== "mem") fail(`${mn}'s second operand is in memory: ${mn} ${a.r}, ${mn === "LEA" ? "ARRAY" : "POINTER"}`);
        return this.rmForm(mn === "LEA" ? 0x8D : mn === "LDS" ? 0xC5 : 0xC4, a.code, b, line);
      }
      case "IN": {
        need(2);
        if (a.k !== "reg" || (a.r !== "AL" && a.r !== "AX")) fail(`IN reads into AL or AX: IN AL, ${b.k === "reg" ? b.r : "DX"}`);
        const w = a.r === "AX" ? 1 : 0;
        if (b.k === "reg" && b.r === "DX") return { b: [0xEC | w] };
        if (b.k === "imm") {
          if (b.c > 255 || b.c < 0) fail(`Port ${hexH(b.c)} is above 255: put it in DX (MOV DX, ${hexH(b.c)} / IN ${a.r}, DX)`);
          return { b: [0xE4 | w, b.c & 0xFF] };
        }
        fail("IN's port is a number up to 255, or DX");
      }
      case "OUT": {
        need(2);
        if (a.k === "reg" && (a.r === "AL" || a.r === "AX") && (b.k === "imm" || (b.k === "reg" && b.r === "DX"))) fail(`OUT writes the port first: OUT ${b.k === "imm" ? hexH(b.c) : "DX"}, ${a.r}`);
        if (b.k !== "reg" || (b.r !== "AL" && b.r !== "AX")) fail("OUT writes AL or AX: OUT DX, AL");
        const w = b.r === "AX" ? 1 : 0;
        if (a.k === "reg" && a.r === "DX") return { b: [0xEE | w] };
        if (a.k === "imm") {
          if (a.c > 255 || a.c < 0) fail(`Port ${hexH(a.c)} is above 255: put it in DX (MOV DX, ${hexH(a.c)} / OUT DX, ${b.r})`);
          return { b: [0xE6 | w, a.c & 0xFF] };
        }
        fail("OUT's port is a number up to 255, or DX");
      }
      case "PUSH": case "POP": {
        need(1);
        const push = mn === "PUSH";
        if (a.k === "reg") { if (a.size !== 2) fail(`${mn} works on words: ${mn} ${a.r[0]}X`); return { b: [(push ? 0x50 : 0x58) | a.code] }; }
        if (a.k === "sreg") { if (!push && a.r === "CS") fail("POP CS is not allowed: CS changes only with a far JMP, CALL or RET"); return { b: [(a.code << 3) | (push ? 0x06 : 0x07)] }; }
        if (a.k === "imm") fail(`PUSH of a number is an 80186 instruction: on the 8086, MOV AX, ${a.c} / PUSH AX`);
        if (a.k === "mem") { if (a.size && a.size !== 2) fail(`${mn} works on words: write WORD PTR`); return push ? this.rmForm(0xFF, 6, a, line) : this.rmForm(0x8F, 0, a, line); }
        fail(`${mn} needs a 16-bit register, a segment register or a word in memory`);
      }
      case "INC": case "DEC": {
        need(1);
        const dec = mn === "DEC" ? 1 : 0;
        if (a.k === "reg" && a.size === 2) return { b: [(dec ? 0x48 : 0x40) | a.code] };
        if (a.k === "imm") fail(`${mn} needs a register or memory`);
        if (a.k === "sreg") fail(`${mn} cannot change a segment register`);
        const s = this.sizeOf(a, null, mn);
        if (!s) fail(`${mn}: write BYTE PTR or WORD PTR (the size is not known)`);
        return this.rmForm(s === 2 ? 0xFF : 0xFE, dec, a, line);
      }
      case "JMP": need(1); return this.jmp(a, npre, line);
      case "CALL": need(1); return this.call(a, npre, line);
      case "RET": case "RETN": case "RETF": {
        if (ops.length > 1) need(1);
        const far = mn === "RETF" || (mn === "RET" && this.procs.length && this.procs[this.procs.length - 1].far);
        if (!ops.length) return { b: [far ? 0xCB : 0xC3] };
        if (a.k !== "imm") fail(`${mn} n: n is the number of bytes to drop from the stack`);
        const n = this.imm(a, 2);
        return { b: [far ? 0xCA : 0xC2, n & 0xFF, n >> 8] };
      }
      case "INT": {
        need(1);
        if (a.k !== "imm") fail("INT needs an interrupt number: INT 21H");
        if (a.c < 0 || a.c > 255) fail("The interrupt number is 0..255");
        return a.c === 3 ? { b: [0xCC] } : { b: [0xCD, a.c & 0xFF] };
      }
      case "XLAT": {
        if (ops.length > 1) need(1);
        if (ops.length && a.k === "mem") { const m = this.modrm({ ...a, direct: false, base: "BX", index: null }, 0, line); return { b: [...m.pre, 0xD7] }; }
        return { b: [0xD7] };
      }
      case "AAM": case "AAD": {
        if (ops.length > 1) need(1);
        const base = ops.length ? this.imm(a, 1) : 10;
        if (base !== 10) this.warn(line, `${mn} ${base}: Intel documents ${mn} only for base 10`);
        return { b: [mn === "AAM" ? 0xD4 : 0xD5, base] };
      }
    }
    fail(`${mn} is not supported`);
  }

  immBytes(op, size, mn) {
    if (op.segv) { const f = this.frameOf(op.segv); if (size !== 2) fail(`${mn}: a segment address is a word`); return f.abs ? [f.value & 0xFF, f.value >> 8] : { seg: op.segv, value: f.value }; }
    const v = this.imm(op, size, mn);
    return size === 2 ? [v & 0xFF, v >> 8] : [v];
  }

  // immediate with a possible segment fixup -> { bytes, fix: [{ at, target }] } relative to the immediate
  withImm(head, op, size, mn) {
    const imm = this.immBytes(op, size, mn);
    if (Array.isArray(imm)) return { b: [...head, ...imm] };
    return { b: [...head, imm.value & 0xFF, imm.value >> 8], fix: [{ at: head.length, target: imm.seg }] };
  }

  alu(mn, k, a, b, line) {
    if (a.k === "imm") fail(`${mn}'s first operand is where the result goes: it cannot be a number`);
    if (a.k === "sreg" || b.k === "sreg") fail(`${mn} cannot work on a segment register: copy it to AX first`);
    if (a.k === "label" || b.k === "label") fail(`${mn} cannot use the code label ${(a.sym || b.sym).name}: use OFFSET ${(a.sym || b.sym).name} for its address`);
    if (a.k === "mem" && b.k === "mem") fail(`${mn} cannot use two memory operands: load one into a register first`);
    const s = this.sizeOf(a, b, mn);
    if (!s) fail(`${mn}: write BYTE PTR or WORD PTR (the size of the memory operand is not known)`);
    const w = s === 2 ? 1 : 0;
    if (b.k === "imm") {
      if (a.k === "reg" && a.code === 0 && !b.segv && !(s === 2 && !b.unknown && b.c >= -128 && b.c <= 127)) return this.withImm([(k << 3) | 4 | w], b, s, mn);
      if (s === 2 && !b.segv && !b.unknown && b.c >= -128 && b.c <= 127) return this.rmForm(0x83, k, a, line, [b.c & 0xFF]);
      if (b.segv) { const r = this.rmForm(0x81, k, a, line); return this.tailImm(r, b, s, mn); }
      return this.rmForm(0x80 | w, k, a, line, this.immBytes(b, s, mn));
    }
    if (a.k === "reg" && b.k === "reg") return { b: [(k << 3) | 2 | w, 0xC0 | (a.code << 3) | b.code] };
    if (a.k === "reg") return this.rmForm((k << 3) | 2 | w, a.code, b, line);
    return this.rmForm((k << 3) | w, b.code, a, line);
  }
  tailImm(r, op, size, mn) {
    const imm = this.immBytes(op, size, mn);
    if (Array.isArray(imm)) return { b: [...r.b, ...imm] };
    return { b: [...r.b, imm.value & 0xFF, imm.value >> 8], fix: [{ at: r.b.length, target: imm.seg }] };
  }

  mov(a, b, line) {
    if (a.k === "imm") fail("MOV's first operand is where the value goes: it cannot be a number");
    if (a.k === "label" || b.k === "label") {
      const l = a.k === "label" ? a : b;
      fail(`MOV cannot use the code label ${l.sym.name} itself: MOV AX, OFFSET ${l.sym.name} gives its address`);
    }
    if (a.k === "sreg") {
      if (a.r === "CS") fail("MOV CS, ... is not allowed: CS changes only with a far JMP, CALL or RET");
      if (b.k === "sreg") fail(`MOV ${a.r}, ${b.r}: copy through a general register (MOV AX, ${b.r} / MOV ${a.r}, AX)`);
      if (b.k === "imm") fail(`A segment register cannot be loaded with a number or a segment name: MOV AX, ${b.segv || hexH(b.c)} / MOV ${a.r}, AX`);
      if (b.k === "reg" && b.size !== 2) fail(`${a.r} is 16 bits: MOV ${a.r}, ${b.r[0]}X`);
      if (b.k === "mem" && b.size && b.size !== 2) fail(`${a.r} is 16 bits: the memory operand must be a word`);
      return this.rmForm(0x8E, a.code, b, line);
    }
    if (b.k === "sreg") {
      if (a.k === "reg" && a.size !== 2) fail(`${b.r} is 16 bits: MOV ${a.r[0]}X, ${b.r}`);
      if (a.k === "mem" && a.size && a.size !== 2) fail(`${b.r} is 16 bits: the memory operand must be a word`);
      return this.rmForm(0x8C, b.code, a, line);
    }
    if (a.k === "mem" && b.k === "mem") fail("MOV cannot copy memory to memory: go through a register (MOV AL, [SI] / MOV [DI], AL)");
    const s = this.sizeOf(a, b, "MOV");
    if (!s) fail("MOV: write BYTE PTR or WORD PTR (the size of the memory operand is not known)");
    const w = s === 2 ? 1 : 0;
    if (b.k === "imm") {
      if (a.k === "reg") return this.withImm([0xB0 | (w << 3) | a.code], b, s, "MOV");
      const r = this.rmForm(0xC6 | w, 0, a, line);
      return this.tailImm(r, b, s, "MOV");
    }
    if (a.k === "reg" && b.k === "reg") return { b: [0x8A | w, 0xC0 | (a.code << 3) | b.code] };
    if (a.k === "reg" && a.code === 0 && b.k === "mem" && b.direct) { const m = this.modrm(b, 0, line); return { b: [...m.pre, 0xA0 | w, m.b[1], m.b[2]] }; }
    if (b.k === "reg" && b.code === 0 && a.k === "mem" && a.direct) { const m = this.modrm(a, 0, line); return { b: [...m.pre, 0xA2 | w, m.b[1], m.b[2]] }; }
    if (a.k === "reg") return this.rmForm(0x8A | w, a.code, b, line);
    return this.rmForm(0x88 | w, b.code, a, line);
  }

  stringOp(mn, ops, line) {
    if (ops.length > 2) fail(`${mn} takes at most two operands`);
    let size = 0, src = null;
    for (const o of ops) {
      if (o.k !== "mem") fail(`${mn}'s operands are memory: they only tell the size (and the source's segment)`);
      size = size || o.size;
    }
    if (!size) fail(`${mn}: the size is not known: use ${mn}B or ${mn}W`);
    if (mn === "MOVS" || mn === "CMPS") src = mn === "MOVS" ? ops[1] : ops[0];
    if (mn === "LODS") src = ops[0];
    const pre = [];
    if (src) { const m = this.modrm({ ...src, base: "BX", index: null, direct: false }, 0, line); pre.push(...m.pre); }
    return { b: [...pre, STRING_OPS[mn] | (size === 2 ? 1 : 0)] };
  }

  /** where a jump goes: { seg, off, far, known } */
  target(op, line) {
    if (op.k === "label") {
      const s = op.sym;
      return { seg: s.seg, off: this.symOffset(s, this.assume.CS && this.assume.CS === this.groupOf(s.seg) ? "group" : "seg") + op.c, far: s.type === FAR, known: true, name: s.name };
    }
    if (op.k === "imm" && op.unknown) return { seg: this.cur().name, off: 0, far: false, known: false };
    if (op.k === "imm" && !op.segv) return { seg: this.cur().name, off: op.c, far: false, known: true, abs: true, name: hexH(op.c) };
    return null;
  }

  jcc(mn, opcode, a, npre, line) {
    const t = this.target(a, line);
    if (!t) fail(`${mn} needs a label`);
    if (a.dist === "far" || t.far || (t.known && t.seg !== this.cur().name)) fail(`${mn} reaches only a label in this segment, at most 128 bytes away`);
    const here = this.stmtStart + npre + 2;
    const rel = t.off - here;
    if (t.known && (rel < -128 || rel > 127)) {
      const far = rel < 0 ? -128 - rel : rel - 127;
      const inv = { JO: "JNO", JNO: "JO", JB: "JNB", JC: "JNC", JNAE: "JAE", JNB: "JB", JAE: "JB", JNC: "JC", JE: "JNE", JZ: "JNZ", JNE: "JE", JNZ: "JZ", JBE: "JA", JNA: "JA", JA: "JBE", JNBE: "JBE", JS: "JNS", JNS: "JS", JP: "JNP", JPE: "JPO", JNP: "JP", JPO: "JPE", JL: "JGE", JNGE: "JGE", JGE: "JL", JNL: "JL", JLE: "JG", JNG: "JG", JG: "JLE", JNLE: "JLE" }[mn];
      fail(`${mn} ${t.name}: the label is ${Math.abs(rel)} bytes away, ${far} too far for the 8086, whose ${mn.startsWith("J") ? "conditional jumps" : mn + " instructions"} reach -128..+127 bytes${inv ? `. Jump over a JMP instead: ${inv} NEXT / JMP ${t.name} / NEXT:` : ""}`);
    }
    return { b: [opcode, rel & 0xFF] };
  }

  jmp(a, npre, line) {
    if (a.k === "reg") { if (a.size !== 2) fail("JMP through a register needs a 16-bit register"); return { b: [0xFF, 0xE0 | a.code] }; }
    if (a.k === "mem") {
      const far = a.dist === "far" || a.size === 4;
      if (a.size && a.size !== 2 && a.size !== 4) fail("JMP through memory needs a WORD (near) or a DWORD (far) address");
      return this.rmForm(0xFF, far ? 5 : 4, a, line);
    }
    if (a.k === "imm" && a.segv) fail("JMP needs a label");
    const t = this.target(a, line);
    if (!t) fail("JMP needs a label");
    const cur = this.cur().name;
    if (a.dist === "far" || t.far || (t.known && t.seg !== cur && !t.abs)) {
      if (a.dist === "short" || a.dist === "near") fail(`JMP ${a.dist.toUpperCase()} cannot reach ${t.name} in segment ${t.seg}`);
      const f = this.frameOf(this.frameName(t.seg));
      const out = { b: [0xEA, t.off & 0xFF, (t.off >> 8) & 0xFF, f.value & 0xFF, f.value >> 8] };
      if (!f.abs && this.hasSegments) out.fix = [{ at: 3, target: this.frameName(t.seg) }];
      return out;
    }
    const here = this.stmtStart + npre;
    const r8 = t.off - (here + 2);
    if (a.dist === "short") {
      if (t.known && (r8 < -128 || r8 > 127)) fail(`JMP SHORT ${t.name}: the label is ${Math.abs(r8)} bytes away (SHORT reaches -128..+127): leave out SHORT`);
      return { b: [0xEB, r8 & 0xFF] };
    }
    if (t.known && a.dist !== "near" && r8 >= -128 && r8 <= 127 && !(a.unknown)) return { b: [0xEB, r8 & 0xFF] };
    const r16 = t.off - (here + 3);
    return { b: [0xE9, r16 & 0xFF, (r16 >> 8) & 0xFF] };
  }

  call(a, npre, line) {
    if (a.k === "reg") { if (a.size !== 2) fail("CALL through a register needs a 16-bit register"); return { b: [0xFF, 0xD0 | a.code] }; }
    if (a.k === "mem") {
      const far = a.dist === "far" || a.size === 4;
      return this.rmForm(0xFF, far ? 3 : 2, a, line);
    }
    const t = this.target(a, line);
    if (!t) fail("CALL needs a procedure name or a label");
    const cur = this.cur().name;
    if (a.dist === "far" || t.far || (t.known && t.seg !== cur && !t.abs)) {
      const f = this.frameOf(this.frameName(t.seg));
      const out = { b: [0x9A, t.off & 0xFF, (t.off >> 8) & 0xFF, f.value & 0xFF, f.value >> 8] };
      if (!f.abs && this.hasSegments) out.fix = [{ at: 3, target: this.frameName(t.seg) }];
      return out;
    }
    const r16 = t.off - (this.stmtStart + npre + 3);
    return { b: [0xE8, r16 & 0xFF, (r16 >> 8) & 0xFF] };
  }

  // ---------------------------------------------------------------- placing the segments, and the result
  order() {
    const segs = this.segOrder.map((n) => this.segs.get(n)).filter((s) => s.at == null && !s.implicit);
    if (this.model) {
      const dg = this.groups.get("DGROUP") || [];
      const inDg = (s) => dg.includes(s.name);
      const rank = (s) => {
        if (this.model === "TINY" && s.name === "_TEXT") return 0;
        if (!inDg(s)) return s.cls === "CODE" ? 1 : 2;
        if (s.cls === "BEGDATA") return 3;
        if (s.cls === "BSS") return 5;
        if (s.cls === "STACK") return 6;
        return 4;
      };
      return segs.map((s, i) => ({ s, i })).sort((x, y) => rank(x.s) - rank(y.s) || x.i - y.i).map((x) => x.s);
    }
    const classes = [];
    for (const s of segs) if (!classes.includes(s.cls)) classes.push(s.cls);
    return classes.flatMap((c) => segs.filter((s) => s.cls === c));
  }

  place() {
    const layout = new Map();
    let pos = 0;
    const ordered = this.order();
    for (const s of ordered) {
      pos = (pos + 15) & ~15;
      layout.set(s.name, { start: pos, frame: pos >> 4, groupBase: 0, size: s.max });
      pos += s.max;
    }
    for (const [g, members] of this.groups) {
      const starts = members.map((m) => layout.get(m)).filter(Boolean);
      if (!starts.length) continue;
      const g0 = Math.min(...starts.map((l) => l.start));
      layout.set(g, { start: g0, frame: g0 >> 4, groupBase: 0, size: 0 });
      for (const m of members) { const l = layout.get(m); if (l) l.groupBase = l.start - g0; }
    }
    for (const s of this.segs.values()) if (s.at != null) layout.set(s.name, { start: 0, frame: s.at, groupBase: 0, abs: true, size: s.max });
    this.layout = layout;
    this.imageSize = pos;
    this.orderedSegs = ordered;
  }

  signature() {
    const parts = [];
    for (const [k, s] of this.syms) if (s.pass === this.pass) parts.push(`${k}:${s.kind}:${s.seg ?? ""}:${s.off ?? ""}:${s.value ?? ""}:${s.type ?? ""}`);
    for (const [k, l] of this.layout) parts.push(`${k}@${l.start}/${l.groupBase}/${l.size}`);
    return parts.join("|");
  }

  result() {
    const errors = this.errors.slice().sort((x, y) => x.line - y.line);
    const warnings = this.warnings.slice().sort((x, y) => x.line - y.line);
    const kit = !this.hasSegments;
    let kind, entry = null, stack = null;
    const segments = [];
    let image = new Uint8Array(0), fixups = [], sparse = null;
    if (kit) {
      const s = this.segs.get("");
      const org = this.firstOrg ?? 0;
      kind = this.firstOrg === 0x100 ? "com" : "kit";
      sparse = [];
      for (let k = 0; k < s.data.length; k++) if (s.data[k] !== undefined) sparse.push(k);
      image = new Uint8Array(Math.max(s.max, 0));
      for (const k of sparse) image[k] = s.data[k];
      segments.push({ name: "", start: 0, size: s.max, frame: 0 });
      if (this.entry && !this.entry.unknown) entry = { frame: 0, off: this.entry.off };
      else if (this.firstCode) entry = { frame: 0, off: this.firstCode.off };
      else entry = { frame: 0, off: kind === "com" ? 0x100 : org || 0x1000 };
    } else {
      const tiny = this.model === "TINY";
      image = new Uint8Array(this.imageSize);
      for (const s of this.orderedSegs) {
        const l = this.layout.get(s.name);
        for (let k = 0; k < s.max; k++) if (s.data[k] !== undefined) image[l.start + k] = s.data[k];
        for (const f of s.fix) if (f.pass === this.pass) fixups.push(l.start + f.off);
        segments.push({ name: s.name, cls: s.cls, start: l.start, size: s.max, frame: l.frame, group: this.groupOf(s.name), at: null });
      }
      for (const s of this.segs.values()) if (s.at != null) segments.push({ name: s.name, start: 0, size: s.max, frame: s.at, at: s.at });
      const one = this.orderedSegs.length === 1 || tiny;
      const first = this.orderedSegs[0];
      const startOff = this.entry && !this.entry.unknown ? this.entry.off : null;
      kind = (tiny || (one && first && this.firstOrg === 0x100 && !this.stackSeg)) ? "com" : "exe";
      if (this.entry && !this.entry.unknown) {
        const es = this.entry.seg, fr = kind === "com" ? this.frameName(es) : this.assume.CS && this.assume.CS === this.groupOf(es) ? this.groupOf(es) : es;
        const l = this.layout.get(fr) || this.layout.get(es);
        entry = { frame: l ? l.frame : 0, off: startOff + (fr !== es ? this.groupBase(es) : 0) };
      } else if (this.firstCode) {
        const l = this.layout.get(this.firstCode.seg);
        entry = { frame: l ? l.frame : 0, off: this.firstCode.off };
        if (kind === "exe") warnings.unshift({ line: 0, message: "END does not name the start label (END START): the program starts at its first instruction" });
      }
      if (kind === "exe") {
        if (this.stackSeg) {
          const ss = this.segs.get(this.stackSeg), g = this.groupOf(this.stackSeg), l = this.layout.get(this.stackSeg);
          if (g && this.model) { const gl = this.layout.get(g); stack = { frame: gl.frame, off: (l.start - gl.start) + ss.max }; }
          else stack = { frame: l.frame, off: ss.max };
          if (ss.max === 0) warnings.push({ line: ss.line, message: "The stack segment is empty: give it room (DW 100 DUP(0))" });
        } else warnings.push({ line: 0, message: "No stack segment: the program borrows a stack at the end of its first 64 KB (add .STACK 100H or a STACK segment)" });
      }
      if (kind === "com" && fixups.length) warnings.push({ line: 0, message: "A .COM program cannot use segment addresses (MOV AX, DATA): they will point at the program itself" });
    }
    const symbols = [];
    for (const [name, s] of this.syms) {
      if (s.pass !== this.pass || name.startsWith("??") || name === "@STARTUP" && !this.startupAt) continue;
      symbols.push({ name, kind: s.kind, type: s.type, seg: s.seg ?? null, off: s.off ?? null, value: s.value ?? null, length: s.length, lengthof: s.lengthof, sizeof: s.sizeof, line: s.line });
    }
    symbols.sort((x, y) => (x.line - y.line) || x.name.localeCompare(y.name));
    return {
      ok: errors.length === 0, errors, warnings, kind, model: this.model, segments, image, fixups, sparse, entry, stack,
      symbols, listing: this.listing, lines: this.lineMap, layout: Object.fromEntries(this.layout), assume: { ...this.assume },
    };
  }
}

function sizeName(s) { return { 1: "byte", 2: "word", 4: "double word", 8: "quad word", 10: "ten-byte" }[s] || `${s}-byte`; }

function distance(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

// Replaces macro parameters in a line: whole words outside strings, and &NAME& anywhere
function replaceParams(line, values) {
  const names = Object.keys(values);
  if (!names.length) return line;
  const re = new RegExp(`&?\\b(${names.map((n) => n.replace(/[$?@]/g, "\\$&")).join("|")})\\b&?`, "gi");
  let out = "", i = 0, q = null, seg = "";
  const flush = (inStr) => {
    out += inStr ? seg.replace(re, (m, n) => (m.startsWith("&") || m.endsWith("&") ? values[n.toUpperCase()] : m))
      : seg.replace(re, (m, n) => values[n.toUpperCase()]);
    seg = "";
  };
  for (; i < line.length; i++) {
    const c = line[i];
    if (q) { seg += c; if (c === q) { flush(true); q = null; } continue; }
    if (c === ";") { flush(false); out += line.slice(i); return out; }
    if (c === "'" || c === '"') { flush(false); q = c; seg = c; continue; }
    seg += c;
  }
  flush(!!q);
  return out;
}

/** The listing as text, like an assembler's .LST file */
export function listingText(r, title = "") {
  const out = [];
  if (title) out.push(title, "");
  for (const l of r.listing) {
    if (l.depth && /^\s*$/.test(l.text)) continue;
    const addr = l.off != null && l.seg != null && (l.bytes.length || !l.note) && (l.bytes.length || /\S/.test(l.text)) ? h4(l.off) : "    ";
    let code = "";
    if (l.note) code = l.note;
    else {
      const parts = [];
      for (let k = 0; k < l.bytes.length && k < 6; k++) {
        if (l.fix.includes(k)) { parts.push(h2(l.bytes[k]) + h2(l.bytes[k + 1]) + " R"); k++; continue; }
        parts.push(h2(l.bytes[k]));
      }
      code = parts.join(" ") + (l.bytes.length > 6 ? " ..." : "");
    }
    out.push(`${l.bytes.length || l.note ? addr : "    "}  ${code.padEnd(20)}${l.depth ? "+ " : "  "}${l.text.replace(/\t/g, "    ")}`);
  }
  if (r.errors.length) { out.push("", `${r.errors.length} error(s)`); for (const e of r.errors) out.push(`  line ${e.line}: ${e.message}`); }
  const syms = r.symbols.filter((s) => s.kind !== "seg" && s.kind !== "group");
  if (syms.length) {
    out.push("", "Symbols:", "");
    for (const s of syms) {
      const type = s.kind === "equ" ? "Number" : s.type === -1 ? "Near label" : s.type === -2 ? "Far label" : s.type > 0 ? sizeName(s.type) : s.kind;
      out.push(`  ${s.name.padEnd(16)} ${type.padEnd(12)} ${s.kind === "equ" ? h4(s.value) : (s.seg ? s.seg + ":" : "") + (s.off != null ? h4(s.off) : "")}`);
    }
  }
  return out.join("\n");
}
