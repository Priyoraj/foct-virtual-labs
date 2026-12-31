// Machine words of MIPS32 and RISC-V taken apart: the fields of their formats, the registers that they read and write, what
// they do in the datapath, and how they run through a pipeline of five stages.
const bits = (w, from, to) => (w >>> to) & (2 ** (from - to + 1) - 1);
const sign = (v, n) => (v & (1 << (n - 1)) ? v - 2 ** n : v);
export const hex = (v, n = 8) => "0x" + (v >>> 0).toString(16).padStart(n, "0");

/** { format, fields: [{ name, from, to, value, note }], reads, writes, kind, alu, imm, about } of a word at an address.
 *  kind: alu, alui, load, store, branch, jump, link, system, other */
export function decode(arch, word, address, names) {
  return arch === "mips" ? mips(word, address, names) : riscv(word, address, names);
}

function mips(w, pc, names) {
  const op = bits(w, 31, 26), rs = bits(w, 25, 21), rt = bits(w, 20, 16), rd = bits(w, 15, 11), sh = bits(w, 10, 6), fn = bits(w, 5, 0), imm = w & 0xffff, se = sign(imm, 16);
  const reg = (n) => names[n], F = (name, from, to, note = "") => ({ name, from, to, value: bits(w, from, to), note });
  if (op === 0 || op === 28) {
    const shift = op === 0 && fn < 4, md = op === 0 && fn >= 24 && fn <= 27, sys = op === 0 && (fn === 12 || fn === 13), jr = op === 0 && (fn === 8 || fn === 9), from = op === 0 && (fn === 16 || fn === 18);
    return {
      format: "R", fields: [F("opcode", 31, 26, op ? "special 2" : "R-type"), F("rs", 25, 21, shift || sys || from ? "" : reg(rs)), F("rt", 20, 16, jr || sys || from ? "" : reg(rt)), F("rd", 15, 11, md || sys || fn === 8 ? "" : reg(rd)), F("shamt", 10, 6, shift ? `shift by ${sh}` : ""), F("funct", 5, 0, FUNCT[fn] || "")],
      reads: sys ? [2, 4] : from ? [] : jr ? [rs] : shift ? [rt] : [rs, rt], writes: md || sys || fn === 8 ? null : rd, kind: sys ? "system" : jr ? "jump" : "alu", alu: FUNCT[fn] || "?", imm: shift ? sh : null, w,
    };
  }
  if (op === 2 || op === 3) {
    const to = ((pc + 4) & 0xf0000000) | ((w & 0x3ffffff) << 2);
    return { format: "J", fields: [F("opcode", 31, 26, op === 2 ? "j" : "jal"), F("address", 25, 0, `to ${hex(to)}`)], reads: [], writes: op === 3 ? 31 : null, kind: op === 3 ? "link" : "jump", imm: null, target: to, w };
  }
  const load = op >= 32 && op <= 38, store = op >= 40 && op <= 46 || op === 56, branch = op === 1 || (op >= 4 && op <= 7), lui = op === 15, fp = op === 49 || op === 57 || op === 53 || op === 61;
  if (op === 17) return { format: "FR", fields: [F("opcode", 31, 26, "coprocessor 1"), F("fmt", 25, 21, { 16: "single", 17: "double", 20: "word", 0: "mfc1", 4: "mtc1", 8: "branch" }[rs] || ""), F("ft", 20, 16), F("fs", 15, 11), F("fd", 10, 6), F("funct", 5, 0)], reads: rs === 4 ? [rt] : [], writes: rs === 0 ? rt : null, kind: "other", alu: "FPU", imm: null, w };
  return {
    format: "I", fields: [F("opcode", 31, 26, OPS[op] || ""), F("rs", 25, 21, lui ? "" : reg(rs)), F("rt", 20, 16, op === 1 ? (rt ? "bgez" : "bltz") : branch && op > 5 ? "" : fp ? `$f${rt}` : reg(rt)), F("immediate", 15, 0, branch ? `${se} words, to ${hex(pc + 4 + se * 4)}` : `${op === 12 || op === 13 || op === 14 || lui ? imm : se}`)],
    reads: lui ? [] : store || op === 4 || op === 5 ? [rs, rt] : [rs], writes: load || (!store && !branch && !fp) ? rt : null, kind: load || op === 49 || op === 53 ? "load" : store || op === 57 || op === 61 ? "store" : branch ? "branch" : "alui",
    alu: branch ? "sub" : load || store ? "add" : ALUI[op] || "add", imm: op >= 12 && op <= 14 ? imm : lui ? imm * 65536 : se, target: branch ? pc + 4 + se * 4 : undefined,
    cond: branch ? { 1: rt & 1 ? "ge0" : "lt0", 4: "eq", 5: "ne", 6: "le0", 7: "gt0" }[op] : undefined, w,
  };
}
const FUNCT = { 0: "sll", 2: "srl", 3: "sra", 4: "sllv", 6: "srlv", 7: "srav", 8: "jr", 9: "jalr", 12: "syscall", 13: "break", 16: "mfhi", 17: "mthi", 18: "mflo", 19: "mtlo", 24: "mult", 25: "multu", 26: "div", 27: "divu", 32: "add", 33: "addu", 34: "sub", 35: "subu", 36: "and", 37: "or", 38: "xor", 39: "nor", 42: "slt", 43: "sltu" };
const OPS = { 1: "bltz/bgez", 4: "beq", 5: "bne", 6: "blez", 7: "bgtz", 8: "addi", 9: "addiu", 10: "slti", 11: "sltiu", 12: "andi", 13: "ori", 14: "xori", 15: "lui", 32: "lb", 33: "lh", 34: "lwl", 35: "lw", 36: "lbu", 37: "lhu", 38: "lwr", 40: "sb", 41: "sh", 42: "swl", 43: "sw", 46: "swr", 48: "ll", 49: "lwc1", 53: "ldc1", 56: "sc", 57: "swc1", 61: "sdc1" };
const ALUI = { 8: "add", 9: "add", 10: "slt", 11: "sltu", 12: "and", 13: "or", 14: "xor", 15: "lui" };

function riscv(w, pc, names) {
  const op = bits(w, 6, 0), rd = bits(w, 11, 7), f3 = bits(w, 14, 12), rs1 = bits(w, 19, 15), rs2 = bits(w, 24, 20), f7 = bits(w, 31, 25), reg = (n) => names[n];
  const F = (name, from, to, note = "") => ({ name, from, to, value: bits(w, from, to), note }), iI = sign(bits(w, 31, 20), 12), iS = sign((f7 << 5) | rd, 12);
  const iB = sign((bits(w, 31, 31) << 12) | (bits(w, 7, 7) << 11) | (bits(w, 30, 25) << 5) | (bits(w, 11, 8) << 1), 13), iJ = sign((bits(w, 31, 31) << 20) | (bits(w, 19, 12) << 12) | (bits(w, 20, 20) << 11) | (bits(w, 30, 21) << 1), 21);
  const m = f7 === 1, alu = m ? ["mul", "mulh", "mulhsu", "mulhu", "div", "divu", "rem", "remu"][f3] : ["add", "sll", "slt", "sltu", "xor", "srl", "or", "and"][f3];
  const shown = (op === 0x33 || op === 0x3b) && f7 === 32 ? { add: "sub", srl: "sra" }[alu] || alu : op === 0x13 && f3 === 5 && f7 >> 1 === 16 ? "sra" : alu;
  const o = (name) => F("opcode", 6, 0, name);
  switch (op) {
    case 0x33: case 0x3b: return { format: "R", fields: [F("funct7", 31, 25), F("rs2", 24, 20, reg(rs2)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12, shown), F("rd", 11, 7, reg(rd)), o(op === 0x3b ? "OP-32" : "OP")], reads: [rs1, rs2], writes: rd, kind: "alu", alu: shown, imm: null, w };
    case 0x13: case 0x1b: return { format: "I", fields: [F("imm[11:0]", 31, 20, String(f3 === 1 || f3 === 5 ? iI & 63 : iI)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12, shown), F("rd", 11, 7, reg(rd)), o("OP-IMM")], reads: [rs1], writes: rd, kind: "alui", alu: shown, imm: f3 === 1 || f3 === 5 ? iI & 63 : iI, w };
    case 0x03: case 0x07: return { format: "I", fields: [F("imm[11:0]", 31, 20, String(iI)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12, ["lb", "lh", "lw", "ld", "lbu", "lhu", "lwu"][f3] || ""), F("rd", 11, 7, op === 7 ? "f" + rd : reg(rd)), o("LOAD")], reads: [rs1], writes: op === 7 ? null : rd, kind: "load", alu: "add", imm: iI, w };
    case 0x23: case 0x27: return { format: "S", fields: [F("imm[11:5]", 31, 25), F("rs2", 24, 20, op === 0x27 ? "f" + rs2 : reg(rs2)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12, ["sb", "sh", "sw", "sd"][f3] || ""), F("imm[4:0]", 11, 7, `offset ${iS}`), o("STORE")], reads: op === 0x27 ? [rs1] : [rs1, rs2], writes: null, kind: "store", alu: "add", imm: iS, w };
    case 0x63: return { format: "B", fields: [F("imm[12|10:5]", 31, 25), F("rs2", 24, 20, reg(rs2)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12, ["beq", "bne", "", "", "blt", "bge", "bltu", "bgeu"][f3]), F("imm[4:1|11]", 11, 7, `to ${hex(pc + iB)}`), o("BRANCH")], reads: [rs1, rs2], writes: null, kind: "branch", alu: "sub", imm: iB, target: pc + iB, cond: ["eq", "ne", "", "", "lt", "ge", "ltu", "geu"][f3], w };
    case 0x6f: return { format: "J", fields: [F("imm[20|10:1|11|19:12]", 31, 12, `to ${hex(pc + iJ)}`), F("rd", 11, 7, reg(rd)), o("JAL")], reads: [], writes: rd || null, kind: rd ? "link" : "jump", imm: iJ, target: pc + iJ, w };
    case 0x67: return { format: "I", fields: [F("imm[11:0]", 31, 20, String(iI)), F("rs1", 19, 15, reg(rs1)), F("funct3", 14, 12), F("rd", 11, 7, reg(rd)), o("JALR")], reads: [rs1], writes: rd || null, kind: "jump", alu: "add", imm: iI, w };
    case 0x37: case 0x17: return { format: "U", fields: [F("imm[31:12]", 31, 12, hex(w & 0xfffff000)), F("rd", 11, 7, reg(rd)), o(op === 0x37 ? "LUI" : "AUIPC")], reads: [], writes: rd, kind: "alui", alu: op === 0x37 ? "lui" : "add pc", imm: w & 0xfffff000, w };
    case 0x73: return { format: "I", fields: [F("funct12", 31, 20, f3 ? "CSR" : rs2 ? "ebreak" : "ecall"), F("rs1", 19, 15), F("funct3", 14, 12), F("rd", 11, 7, f3 ? reg(rd) : ""), o("SYSTEM")], reads: f3 ? [rs1] : [17, 10], writes: f3 ? rd : null, kind: "system", imm: null, w };
    default: return { format: "R", fields: [F("funct7", 31, 25), F("rs2", 24, 20), F("rs1", 19, 15), F("funct3", 14, 12), F("rd", 11, 7), o("floating point")], reads: [], writes: null, kind: "other", alu: "FPU", imm: null, w };
  }
}

/** The program's steps [{ d: decode(), text, taken }] in a pipeline of five stages: when each one is in IF, ID, EX, MEM, WB.
 *  The rules of the textbooks: a register written in WB can be read in ID in the same cycle; with forwarding a result goes
 *  straight to the next EX, so only a load followed by a use waits; branches and jumps decide in ID, and a taken one loses
 *  the cycle of the instruction behind it. */
export function pipeline(steps, forwarding = true) {
  const rows = [], last = new Map();                                     // register -> the row that wrote it last
  let before = null, stalls = 0, lost = 0;
  for (const { d, text, taken } of steps) {
    const IF = before ? (before.taken ? before.EX : before.ID) : 1, ID = Math.max(IF + 1, before ? before.EX : 0), early = d.kind === "branch" || (d.kind === "jump" && d.reads.length);
    let EX = ID + 1, waits = null;
    for (const r of new Set(d.reads)) {
      const by = r ? last.get(r) : null;
      if (!by) continue;
      const need = !forwarding ? by.WB + 1 : (by.load ? by.MEM : by.EX) + (early ? 2 : 1);
      if (need > EX) { EX = need; waits = r; }
    }
    const row = { text, IF, ID, EX, MEM: EX + 1, WB: EX + 2, load: d.kind === "load", taken, waits };
    stalls += EX - ID - 1;
    if (taken) lost++;
    if (d.writes) last.set(d.writes, row);
    rows.push(row);
    before = row;
  }
  return { rows, cycles: before ? before.WB : 0, stalls, lost };
}

/** Whether a branch is taken, from the registers as they are before it. */
export function takes(d, regs, wide = 32) {
  const [x, y] = d.reads.map((r) => regs[r]), s = (v) => BigInt.asIntN(wide, v ?? 0n);
  switch (d.cond) {
    case "eq": return x === y;
    case "ne": return x !== y;
    case "lt": return s(x) < s(y);
    case "ge": return s(x) >= s(y);
    case "ltu": return x < y;
    case "geu": return x >= y;
    case "lt0": return s(x) < 0n;
    case "ge0": return s(x) >= 0n;
    case "le0": return s(x) <= 0n;
    case "gt0": return s(x) > 0n;
    default: return false;
  }
}

/** What the ALU makes of two values (unsigned bits, 32 or 64 wide), or null for operations that are not drawn. */
export function alu(op, a, b, wide = 32) {
  const s = (v) => BigInt.asIntN(wide, v), u = (v) => BigInt.asUintN(wide, v), n = b & BigInt(wide - 1);
  switch (op.replace(/ pc$/, "")) {
    case "add": case "addu": return u(a + b);
    case "sub": case "subu": return u(a - b);
    case "and": return a & b;
    case "or": return a | b;
    case "xor": return a ^ b;
    case "nor": return u(~(a | b));
    case "slt": return s(a) < s(b) ? 1n : 0n;
    case "sltu": return a < b ? 1n : 0n;
    case "sll": case "sllv": return u(a << n);
    case "srl": case "srlv": return a >> n;
    case "sra": case "srav": return u(s(a) >> n);
    case "lui": return b;
    case "mul": return u(a * b);
    default: return null;
  }
}
