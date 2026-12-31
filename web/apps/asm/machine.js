// One interface for the two simulators of the Assembly lab: MARS (MIPS32) and RARS (RISC-V, RV32 and RV64), both compiled to
// JavaScript (@specy/mips and @specy/risc-v).
export const ARCHS = {
  mips: { name: "MIPS", file: "/runtimes/asm/mips.mjs", syscall: "syscall" },
  rv32: { name: "RISC-V 32", file: "/runtimes/asm/riscv.mjs", syscall: "ecall" },
  rv64: { name: "RISC-V 64", file: "/runtimes/asm/riscv.mjs", syscall: "ecall" },
};
const MIPS_NAMES = ["$zero", "$at", "$v0", "$v1", "$a0", "$a1", "$a2", "$a3", "$t0", "$t1", "$t2", "$t3", "$t4", "$t5", "$t6", "$t7", "$s0", "$s1", "$s2", "$s3", "$s4", "$s5", "$s6", "$s7", "$t8", "$t9", "$k0", "$k1", "$gp", "$sp", "$fp", "$ra"];
const RV_NAMES = ["zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4", "t5", "t6"];
const RV_FP = ["ft0", "ft1", "ft2", "ft3", "ft4", "ft5", "ft6", "ft7", "fs0", "fs1", "fa0", "fa1", "fa2", "fa3", "fa4", "fa5", "fa6", "fa7", "fs2", "fs3", "fs4", "fs5", "fs6", "fs7", "fs8", "fs9", "fs10", "fs11", "ft8", "ft9", "ft10", "ft11"];
export const REASON = { BREAKPOINT: 0, LIMIT: 2, EXIT: 3, END: 4 };

const modules = {};
export const loadArch = (arch) => (modules[ARCHS[arch].file] ||= import(ARCHS[arch].file));

/** Which processor a program is written for, or null when it does not say. */
export function guess(text) {
  const code = text.replace(/#[^\n]*|"(?:\\.|[^"\n])*"/g, " ");
  if (/\$(zero|at|v[01]|a[0-3]|t\d|s[0-7]|k[01]|gp|sp|fp|ra|f?\d{1,2})\b|\bsyscall\b/.test(code)) return "mips";
  if (/\becall\b|\bebreak\b|\b(addi|add|lw|sw|la|li|mv|beqz|bnez)\s+(zero|ra|sp|gp|t[0-6]|s\d+|a[0-7]|x\d+)\b/.test(code)) return /\b(ld|sd|lwu|addw|addiw|subw|mulw|divw|remw|sllw|srlw|sraw|slliw|srliw|sraiw)\b/.test(code) ? "rv64" : "rv32";
  return null;
}

export class Machine {
  /** io: { print(text), line() -> Promise of a typed line or null, sleep(ms), ask(text), tell(text), files: { open, read, write, close } } */
  constructor(arch, io) {
    Object.assign(this, { arch, io, core: null, module: null, count: 0, dead: false });
    this.mips = arch === "mips";
    this.names = this.mips ? MIPS_NAMES : RV_NAMES;
    this.wide = arch === "rv64";
  }

  /** files: { name: text }. Returns [{ file, line, col, message, warning }]. */
  async assemble(files, main) {
    this.module = await loadArch(this.arch);
    if (!this.mips) this.module.RISCV.setIs64Bit(this.wide);
    this.core = (this.module.makeMipsFromFiles || this.module.makeRiscVFromFiles)(files, main);
    this.core.setUndoSize(20000);                                 // (before assembling; the switch only after it)
    const r = this.core.assemble();
    this.ok = !r.hasErrors;
    if (this.ok) this.reset();
    return r.errors.map((e) => ({ file: e.sourcePath, line: e.sourceLine, col: e.sourceColumn, message: e.message.trim(), warning: e.isWarning }));
  }

  reset() {
    this.core.initialize(true);
    this.core.setUndoEnabled(true);
    this.count = 0;
    this.typed = "";
    this.module.registerHandlers(this.core, this.handlers());
    this.statements = this.core.getCompiledStatements().map((s) => ({ address: s.address, word: s.binaryStatement >>> 0, basic: this.readable(s.assemblyStatement), source: s.source.trim(), file: s.sourcePath, line: s.sourceLine }));
    this.byAddress = new Map(this.statements.map((s) => [s.address, s]));
  }

  /** addi $29,$29,0xfffffff8 as addi $sp, $sp, -8 */
  readable(text) {
    return text.replace(/(\$|\bx)(\d{1,2})\b(?!\w)/g, (all, mark, n) => (this.names[n] && (mark === "$") === this.mips ? this.names[n] : all)).replace(/0x([\da-f]{8})\b/g, (all, h) => { const v = parseInt(h, 16) | 0; return Math.abs(v) < 65536 ? String(v) : all; }).replace(/,\s*/g, ", ");
  }

  // ---- what programs ask of the outside world
  handlers() {
    const { io } = this, live = (fn) => (...a) => (this.dead ? new Promise(() => {}) : fn(...a));
    const line = async () => { const t = await io.line(); if (t === null) throw new Error("no more input"); return t; };
    const enc = new TextEncoder(), dec = new TextDecoder();
    const files = new Map();
    let next = 3, left = [];
    return Object.fromEntries(Object.entries({
      printString: (t) => io.print(t), stdOut: (b) => io.print(dec.decode(new Uint8Array(b))), stdErr: (b) => io.print(dec.decode(new Uint8Array(b))),
      readInt: line, readFloat: line, readDouble: line, readString: async () => (await line()) + "\n",
      readChar: async () => { if (!this.typed) this.typed = (await line()) + "\n"; const c = this.typed[0]; this.typed = this.typed.slice(1); return c; },
      sleep: (ms) => io.sleep(ms), time: () => Date.now(),
      confirm: async (m) => ((await io.ask(`${m} (y/n)`)) || "n").toLowerCase().startsWith("y") ? 0 : 1, inputDialog: (m) => io.ask(m), outputDialog: (m) => io.print(m + "\n"),
      openFile: (name, flags, append) => { const old = io.files.read(name); if (flags === 0 && !old) return -1; files.set(next, { name, write: flags !== 0, at: flags && append && old ? old.length : 0, data: flags && !append ? new Uint8Array(0) : old || new Uint8Array(0) }); return next++; },
      closeFile: (d) => { const f = files.get(d); if (f?.write) io.files.write(f.name, f.data); files.delete(d); },
      writeFile: (d, bytes) => { const f = files.get(d); if (!f) return -1; const n = new Uint8Array(Math.max(f.data.length, f.at + bytes.length)); n.set(f.data); n.set(bytes, f.at); f.data = n; f.at += bytes.length; io.files.write(f.name, f.data); return bytes.length; },
      readFile: (d, n) => { const f = files.get(d); if (!f) return [-1, []]; const b = [...f.data.subarray(f.at, f.at + n)]; f.at += b.length; return [b.length, b]; },
      seekFile: (d, by, from) => { const f = files.get(d); if (!f) return -1; f.at = Math.max(0, (from === 1 ? f.at : from === 2 ? f.data.length : 0) + by); return f.at; },
      stdIn: async (n) => { if (!left.length) { const t = await io.line(); if (t === null) return [0, []]; left = [...enc.encode(t + "\n")]; } const b = left.slice(0, n); left = left.slice(n); return [b.length, b]; },
    }).map(([k, fn]) => [k, live(fn)]));
  }

  // ---- running
  get pc() { return this.core.programCounter; }
  get done() { return this.core.terminated; }
  next() { return this.byAddress.get(this.pc) || null; }
  async step() { const r = await this.core.step(); this.count++; return r; }
  back() { if (!this.core.canUndo) return false; this.core.undo(); this.count = Math.max(0, this.count - 1); return true; }
  get canUndo() { return this.core.canUndo; }
  /** Many steps at once, without a history to go back. */
  async run(breaks, limit) { this.core.setUndoEnabled(false); const r = await (breaks.length ? this.core.simulateWithBreakpointsAndLimit(breaks, limit) : this.core.simulateWithLimit(limit)); this.count += limit; this.core.setUndoEnabled(true); return r; }
  kill() { this.dead = true; }

  // ---- what there is to see
  /** The 32 registers as BigInt of the unsigned bits. */
  registers() {
    if (this.wide) return this.core.getRegistersValuesLong().map((v) => BigInt.asUintN(64, BigInt(v)));
    return [...this.core.getRegistersValues()].slice(0, 32).map((v) => BigInt(v >>> 0));
  }
  special() { return this.mips ? [["hi", BigInt(this.core.getHi() >>> 0)], ["lo", BigInt(this.core.getLo() >>> 0)]] : []; }
  /** Floating point: [name, text]. */
  floats() {
    const b = new DataView(new ArrayBuffer(8)), f32 = (n) => { b.setInt32(0, n); return b.getFloat32(0); }, f64 = (hi, lo) => { b.setInt32(0, hi); b.setInt32(4, lo); return b.getFloat64(0); };
    if (this.mips) { const v = this.core.getCoprocessor1Values(); return v.map((n, i) => [`$f${i}`, String(+f32(n).toPrecision(8)), i % 2 ? "" : String(f64(v[i + 1], n))]); }
    const v = this.core.getFloatingPointRegistersValues();
    return RV_FP.map((n, i) => { const [hi, lo] = [v[2 * i], v[2 * i + 1]]; return hi === -1 ? [n, String(+f32(lo).toPrecision(8)), ""] : [n, "", String(f64(hi, lo))]; });
  }
  setRegister(i, value) {
    const v = BigInt.asIntN(64, BigInt(value));
    if (this.mips) this.core.setRegisterValue(this.names[i], Number(BigInt.asIntN(32, v))); else this.core.setRegisterValue(this.names[i], Number(BigInt.asIntN(32, v >> 32n)), Number(BigInt.asIntN(32, v)));
  }
  memory(address, length) { try { return this.core.readMemoryBytes(address | 0, length).map((b) => b & 255); } catch { return new Array(length).fill(0); } }
  get stack() { return this.core.getRegistersValues()[this.mips ? 29 : 2] >>> 0; }
  labels() {
    const names = this.core.getSymbolNames(), values = this.core.getSymbolValues(), wide = values.length / (names.length || 1);
    return names.map((name, i) => ({ name, address: values[i * wide] >>> 0 })).filter((l) => !/^\./.test(l.name));
  }
  instructionSet() { return (this.module.MIPS || this.module.RISCV).getInstructionSet().map((i) => ({ name: i.name, example: i.example, about: i.description, pseudo: i.getIsPseudo?.() ?? false })); }
}
