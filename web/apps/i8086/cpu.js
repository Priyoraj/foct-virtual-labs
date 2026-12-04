// FoCT Virtual Labs - 8086 Microprocessor Lab: the Intel 8086 CPU, one instruction at a time.
//
// - Every 8086 instruction, with its flags exactly as the 8086 sets them, and the 8086's own quirks: PUSH SP pushes
//   the new SP, IDIV's quotient range is -127..127 (-32767..32767), shift counts are not cut to 5 bits, a divide error
//   returns to the next instruction, and the undocumented aliases (60-6F = Jcc, C0/C1 = RET, C8/C9 = RETF, D6 = SALC).
// - The clock counts are Intel's (8086 data sheet): the instruction's own count, the effective-address time and 4
//   more for each word at an odd address. cycles / clock = the time a real 8086 would take.
// - Hooks for the lab's views: trace (what one instruction read, wrote and worked out, for "Inside the 8086"),
//   undo (step back: registers and the memory bytes each instruction changed) and wlog (the last memory writes).
// - The machine around it (machine.js) gives the memory, the I/O ports, the interrupt requests and the BIOS and DOS
//   services: an INT that lands in the service area (F000:1000-10FF) calls sys.hle(n) instead of 8086 code.

export const R16 = ["AX", "CX", "DX", "BX", "SP", "BP", "SI", "DI"];
export const R8 = ["AL", "CL", "DL", "BL", "AH", "CH", "DH", "BH"];
export const SR = ["ES", "CS", "SS", "DS"];
export const CF = 0x0001, PF = 0x0004, AF = 0x0010, ZF = 0x0040, SF = 0x0080, TF = 0x0100, IF = 0x0200, DF = 0x0400, OF = 0x0800;
export const FLAGS = [["OF", OF, "Overflow"], ["DF", DF, "Direction"], ["IF", IF, "Interrupt"], ["TF", TF, "Trap"], ["SF", SF, "Sign"],
  ["ZF", ZF, "Zero"], ["AF", AF, "Auxiliary carry"], ["PF", PF, "Parity"], ["CF", CF, "Carry"]];
export const ALU = ["ADD", "OR", "ADC", "SBB", "AND", "SUB", "XOR", "CMP"];
const SHIFTS = ["ROL", "ROR", "RCL", "RCR", "SHL", "SHR", "SHL", "SAR"];
const EA_NAMES = ["BX+SI", "BX+DI", "BP+SI", "BP+DI", "SI", "DI", "BP", "BX"];
const PAR = new Uint8Array(256);
for (let i = 0; i < 256; i++) { let n = 0; for (let b = i; b; b >>= 1) n += b & 1; PAR[i] = n & 1 ? 0 : PF; }
const sx8 = (v) => (v << 24) >> 24;
const sx16 = (v) => (v << 16) >> 16;
const UNDO_MAX = 30000;

export class CPU8086 {
  /** sys: { mem: Uint8Array(1 MB), portIn(port, word), portOut(port, value, word), hle(n, cpu) -> false to wait,
   *  intr() -> vector or -1 (and acknowledges it), nmi (true when the NMI line went up), video (set on video writes) } */
  constructor(sys) {
    this.sys = sys;
    this.mem = sys.mem;
    this.r = new Uint16Array(8);
    this.s = new Uint16Array(4);
    this.ip = 0;
    this.flags = 0xF002;
    this.cycles = 0;
    this.count = 0;
    this.halted = false;
    this.fault = null;          // an instruction the 8086 does not have: the CPU stops there
    this.blocked = false;       // a BIOS or DOS service is waiting (for a key): the same INT runs again
    this.trace = null;          // [] while the views want to know what each instruction did
    this.undo = null;           // [] while step back is on
    this.cur = null;
    this.wlog = new Int32Array(4096);
    this.wcount = 0;
    this.inhibit = 0;           // no interrupt after MOV SS / POP SS / STI until the next instruction is done
    this.romBase = 0xF0000;     // writes there are ignored
    this.hleBase = 0xF1000;     // F000:1000 + n = the service of INT n
    this.hleEnd = 0xF1100;
    this.segOv = -1; this.mod = 0; this.reg = 0; this.rm = 0; this.eaoff = 0; this.easeg = 3; this.eacyc = 0;
    this.opStart = 0; this.csStart = 0; this.fetched = 0; this.lastLen = 0;
  }

  // ------------------------------------------------------------------ registers by name
  get(name) {
    const n = String(name).toUpperCase();
    let i = R16.indexOf(n);
    if (i >= 0) return this.r[i];
    if ((i = R8.indexOf(n)) >= 0) return this.g8(i);
    if ((i = SR.indexOf(n)) >= 0) return this.s[i];
    if (n === "IP") return this.ip;
    if (n === "FLAGS" || n === "FL" || n === "F") return this.flags;
    return undefined;
  }
  set(name, v) {
    const n = String(name).toUpperCase();
    let i = R16.indexOf(n);
    if (i >= 0) { this.r[i] = v; return true; }
    if ((i = R8.indexOf(n)) >= 0) { this.p8(i, v); return true; }
    if ((i = SR.indexOf(n)) >= 0) { this.s[i] = v; return true; }
    if (n === "IP") { this.ip = v & 0xFFFF; return true; }
    if (n === "FLAGS" || n === "FL" || n === "F") { this.flags = (v & 0x0FD5) | 0xF002; return true; }
    return false;
  }
  flag(mask) { return (this.flags & mask) !== 0; }
  setFlag(mask, on) { this.flags = on ? this.flags | mask : this.flags & ~mask; }
  state() { return { r: Array.from(this.r), s: Array.from(this.s), ip: this.ip, flags: this.flags }; }

  g8(i) { return i < 4 ? this.r[i] & 0xFF : this.r[i - 4] >> 8; }
  p8(i, v) {
    if (i < 4) this.r[i] = (this.r[i] & 0xFF00) | (v & 0xFF);
    else this.r[i - 4] = (this.r[i - 4] & 0x00FF) | ((v & 0xFF) << 8);
  }

  // ------------------------------------------------------------------ memory
  lin(seg, off) { return ((seg << 4) + (off & 0xFFFF)) & 0xFFFFF; }
  rb(seg, off) {
    const a = ((seg << 4) + off) & 0xFFFFF, v = this.mem[a];
    if (this.trace) this.trace.push({ k: "r", a, v });
    return v;
  }
  rw(seg, off) {
    const b = seg << 4, a = (b + off) & 0xFFFFF, a2 = (b + ((off + 1) & 0xFFFF)) & 0xFFFFF;
    const v = this.mem[a] | (this.mem[a2] << 8);
    if (off & 1) this.cycles += 4;
    if (this.trace) this.trace.push({ k: "r", a, v, w: 2 });
    return v;
  }
  put(a, v) {
    if (a >= this.romBase) return;
    if (this.cur) this.cur.m.push(a, this.mem[a]);
    this.mem[a] = v;
    this.wlog[this.wcount++ & 4095] = a;
    if (a >= 0xA0000 && a < 0xC0000) this.sys.video = true;
  }
  wb(seg, off, v) {
    const a = ((seg << 4) + off) & 0xFFFFF;
    if (this.trace) this.trace.push({ k: "w", a, v: v & 0xFF, old: this.mem[a] });
    this.put(a, v & 0xFF);
  }
  ww(seg, off, v) {
    const b = seg << 4, a = (b + off) & 0xFFFFF, a2 = (b + ((off + 1) & 0xFFFF)) & 0xFFFFF;
    if (off & 1) this.cycles += 4;
    if (this.trace) this.trace.push({ k: "w", a, v: v & 0xFFFF, old: this.mem[a] | (this.mem[a2] << 8), w: 2 });
    this.put(a, v & 0xFF);
    this.put(a2, (v >> 8) & 0xFF);
  }
  physWord(a) { return this.mem[a & 0xFFFFF] | (this.mem[(a + 1) & 0xFFFFF] << 8); }

  f8() { const v = this.mem[((this.s[1] << 4) + this.ip) & 0xFFFFF]; this.ip = (this.ip + 1) & 0xFFFF; this.fetched++; return v; }
  f16() { const lo = this.f8(); return lo | (this.f8() << 8); }

  push(v) { this.r[4] = (this.r[4] - 2) & 0xFFFF; this.ww(this.s[2], this.r[4], v); }
  pop() { const v = this.rw(this.s[2], this.r[4]); this.r[4] = (this.r[4] + 2) & 0xFFFF; return v; }

  // ------------------------------------------------------------------ the ModR/M byte and the effective address
  modrm() {
    const b = this.f8();
    this.mod = b >> 6; this.reg = (b >> 3) & 7; this.rm = b & 7;
    if (this.mod === 3) return;
    const r = this.r;
    let off, seg, cyc;
    switch (this.rm) {
      case 0: off = r[3] + r[6]; seg = 3; cyc = 7; break;
      case 1: off = r[3] + r[7]; seg = 3; cyc = 8; break;
      case 2: off = r[5] + r[6]; seg = 2; cyc = 8; break;
      case 3: off = r[5] + r[7]; seg = 2; cyc = 7; break;
      case 4: off = r[6]; seg = 3; cyc = 5; break;
      case 5: off = r[7]; seg = 3; cyc = 5; break;
      case 6:
        if (this.mod === 0) { off = this.f16(); seg = 3; cyc = 6; } else { off = r[5]; seg = 2; cyc = 5; }
        break;
      default: off = r[3]; seg = 3; cyc = 5;
    }
    let disp = 0;
    if (this.mod === 1) { disp = sx8(this.f8()); cyc += 4; } else if (this.mod === 2) { disp = this.f16(); cyc += 4; }
    off += disp;
    this.eaoff = off & 0xFFFF;
    this.easeg = this.segOv >= 0 ? this.segOv : seg;
    this.eacyc = cyc + (this.segOv >= 0 ? 2 : 0);
    if (this.trace) {
      let how;
      if (this.mod === 0 && this.rm === 6) how = hex4(this.eaoff);
      else {
        how = EA_NAMES[this.rm];
        if (this.mod === 1) how += disp < 0 ? "-" + hex2(-disp) : "+" + hex2(disp);
        else if (this.mod === 2) how += "+" + hex4(disp);
      }
      this.trace.push({ k: "ea", seg: SR[this.easeg], sv: this.s[this.easeg], off: this.eaoff, a: this.lin(this.s[this.easeg], this.eaoff), how, cyc: this.eacyc });
    }
  }
  e8() { return this.mod === 3 ? this.g8(this.rm) : this.rb(this.s[this.easeg], this.eaoff); }
  e16() { return this.mod === 3 ? this.r[this.rm] : this.rw(this.s[this.easeg], this.eaoff); }
  se8(v) { if (this.mod === 3) this.p8(this.rm, v); else this.wb(this.s[this.easeg], this.eaoff, v); }
  se16(v) { if (this.mod === 3) this.r[this.rm] = v & 0xFFFF; else this.ww(this.s[this.easeg], this.eaoff, v); }
  ea(regCycles, memCycles) { this.cycles += this.mod === 3 ? regCycles : memCycles + this.eacyc; }

  // ------------------------------------------------------------------ flags
  szp(v, w) {
    const m = w ? 0xFFFF : 0xFF, sb = w ? 0x8000 : 0x80;
    this.flags = (this.flags & ~(SF | ZF | PF)) | (v & sb ? SF : 0) | (v & m ? 0 : ZF) | PAR[v & 0xFF];
  }
  add(a, b, c, w) {
    const m = w ? 0xFFFF : 0xFF, sb = w ? 0x8000 : 0x80, r = a + b + c, v = r & m;
    let f = this.flags & ~(CF | PF | AF | ZF | SF | OF);
    if (r > m) f |= CF;
    if ((a ^ b ^ r) & 0x10) f |= AF;
    if ((a ^ r) & (b ^ r) & sb) f |= OF;
    if (!v) f |= ZF;
    if (v & sb) f |= SF;
    this.flags = f | PAR[v & 0xFF];
    return v;
  }
  sub(a, b, c, w) {
    const m = w ? 0xFFFF : 0xFF, sb = w ? 0x8000 : 0x80, r = a - b - c, v = r & m;
    let f = this.flags & ~(CF | PF | AF | ZF | SF | OF);
    if (r < 0) f |= CF;
    if ((a ^ b ^ r) & 0x10) f |= AF;
    if ((a ^ b) & (a ^ r) & sb) f |= OF;
    if (!v) f |= ZF;
    if (v & sb) f |= SF;
    this.flags = f | PAR[v & 0xFF];
    return v;
  }
  logic(v, w) {
    const m = w ? 0xFFFF : 0xFF, sb = w ? 0x8000 : 0x80;
    v &= m;
    this.flags = (this.flags & ~(CF | PF | AF | ZF | SF | OF)) | (v ? 0 : ZF) | (v & sb ? SF : 0) | PAR[v & 0xFF];
    return v;
  }
  alu(op, a, b, w) {
    let r;
    switch (op) {
      case 0: r = this.add(a, b, 0, w); break;
      case 1: r = this.logic(a | b, w); break;
      case 2: r = this.add(a, b, this.flags & CF, w); break;
      case 3: r = this.sub(a, b, this.flags & CF, w); break;
      case 4: r = this.logic(a & b, w); break;
      case 5: r = this.sub(a, b, 0, w); break;
      case 6: r = this.logic(a ^ b, w); break;
      default: r = this.sub(a, b, 0, w);
    }
    if (this.trace) this.trace.push({ k: "alu", op: ALU[op], a, b, r, w: w ? 2 : 1, f: this.flags });
    return r;
  }
  incdec(v, dec, w) {
    const cf = this.flags & CF, r = dec ? this.sub(v, 1, 0, w) : this.add(v, 1, 0, w);
    this.flags = (this.flags & ~CF) | cf;
    if (this.trace) this.trace.push({ k: "alu", op: dec ? "DEC" : "INC", a: v, b: 1, r, w: w ? 2 : 1, f: this.flags });
    return r;
  }
  shift(op, v, n, w) {
    if (!n) return v;
    const m = w ? 0xFFFF : 0xFF, sb = w ? 0x8000 : 0x80;
    let cf = this.flags & CF ? 1 : 0, of = 0, r = v;
    switch (op) {
      case 0:
        for (let i = 0; i < n; i++) { cf = r & sb ? 1 : 0; r = ((r << 1) | cf) & m; }
        of = (r & sb ? 1 : 0) ^ cf; break;
      case 1:
        for (let i = 0; i < n; i++) { cf = r & 1; r = (r >> 1) | (cf ? sb : 0); }
        of = (r ^ (r << 1)) & sb ? 1 : 0; break;
      case 2:
        for (let i = 0; i < n; i++) { const out = r & sb ? 1 : 0; r = ((r << 1) | cf) & m; cf = out; }
        of = (r & sb ? 1 : 0) ^ cf; break;
      case 3:
        of = (r & sb ? 1 : 0) ^ cf;
        for (let i = 0; i < n; i++) { const out = r & 1; r = (r >> 1) | (cf ? sb : 0); cf = out; }
        break;
      case 5:
        of = v & sb ? 1 : 0;
        for (let i = 0; i < n; i++) { cf = r & 1; r >>= 1; }
        break;
      case 7:
        for (let i = 0; i < n; i++) { cf = r & 1; r = (r >> 1) | (r & sb); }
        of = 0; break;
      default:
        for (let i = 0; i < n; i++) { cf = r & sb ? 1 : 0; r = (r << 1) & m; }
        of = (r & sb ? 1 : 0) ^ cf;
    }
    this.flags = (this.flags & ~(CF | OF)) | (cf ? CF : 0) | (of ? OF : 0);
    if (op >= 4) { this.szp(r, w); this.flags &= ~AF; }
    if (this.trace) this.trace.push({ k: "alu", op: SHIFTS[op], a: v, b: n, r, w: w ? 2 : 1, f: this.flags });
    return r;
  }

  // ------------------------------------------------------------------ interrupts
  interrupt(n) {
    this.entered = true;
    if (this.trace) this.trace.push({ k: "int", n });
    this.push(this.flags);
    this.flags &= ~(IF | TF);
    this.push(this.s[1]);
    this.push(this.ip);
    this.ip = this.physWord(n * 4);
    this.s[1] = this.physWord(n * 4 + 2);
    this.halted = false;
  }
  iret() {
    this.ip = this.pop();
    this.s[1] = this.pop();
    this.flags = (this.pop() & 0x0FD5) | 0xF002;
  }
  /** For the BIOS and DOS services: a flag in the FLAGS that their IRET will restore. */
  setStackedFlag(mask, on) {
    const off = (this.r[4] + 4) & 0xFFFF, v = this.rw(this.s[2], off);
    this.ww(this.s[2], off, on ? v | mask : v & ~mask);
  }

  // ------------------------------------------------------------------ step back
  stepBack() {
    const u = this.undo && this.undo.pop();
    if (!u) return false;
    for (let i = u.m.length - 2; i >= 0; i -= 2) {
      const a = u.m[i];
      this.mem[a] = u.m[i + 1];
      if (a >= 0xA0000 && a < 0xC0000) this.sys.video = true;
    }
    this.r.set(u.r); this.s.set(u.s);
    this.ip = u.ip; this.flags = u.f; this.cycles = u.c; this.count = u.n; this.halted = u.h; this.inhibit = u.i;
    this.fault = null; this.blocked = false;
    return true;
  }

  // ------------------------------------------------------------------ one instruction
  /** Runs one instruction (with its prefixes), then takes an interrupt if one is due. */
  step() {
    this.blocked = false;
    this.entered = false;
    if (this.undo) this.cur = { r: this.r.slice(), s: this.s.slice(), ip: this.ip, f: this.flags, c: this.cycles, n: this.count, h: this.halted, i: this.inhibit, m: [] };
    const trapped = (this.flags & TF) !== 0;
    let v;
    if (this.halted) {
      this.cycles += 3;
    } else {
      this.csStart = this.s[1];
      this.opStart = this.ip;
      const at = ((this.s[1] << 4) + this.ip) & 0xFFFFF;
      if (at >= this.hleBase && at < this.hleEnd) {
        if (this.sys.hle(at - this.hleBase, this) === false) {
          this.blocked = true;
          if (this.cur) { this.undo.push(this.cur); this.cur = null; }
          return;
        }
        this.iret();
        this.cycles += 40;
      } else {
        this.fetched = 0;
        this.exec();
        this.lastLen = this.fetched;
      }
      this.count++;
    }
    if (this.fault) { if (this.cur) { this.cur = null; } return; }
    // interrupts: NMI, then INTR (IF set), then the single-step trap
    if (this.inhibit) this.inhibit--;
    else if (this.sys.nmi) { this.sys.nmi = false; this.interrupt(2); this.cycles += 50; }
    else if (this.flags & IF && (v = this.sys.intr ? this.sys.intr() : -1) >= 0) { this.interrupt(v); this.cycles += 61; }
    else if (trapped && !this.entered) { this.interrupt(1); this.cycles += 50; }   // TF was set when the instruction began
    if (this.cur) {
      this.undo.push(this.cur);
      if (this.undo.length > UNDO_MAX) this.undo.splice(0, 5000);
      this.cur = null;
    }
  }

  bad(op, what) {
    this.fault = what || `${hex2(op)}h is not an 8086 instruction (at ${hex4(this.csStart)}:${hex4(this.opStart)})`;
    this.s[1] = this.csStart;
    this.ip = this.opStart;
  }

  exec() {
    this.segOv = -1;
    let rep = 0, op;
    for (;;) {
      op = this.f8();
      if (op === 0x26 || op === 0x2E || op === 0x36 || op === 0x3E) { this.segOv = (op >> 3) & 3; this.cycles += 2; continue; }
      if (op === 0xF2 || op === 0xF3) { rep = op; continue; }
      if (op === 0xF0 || op === 0xF1) { this.cycles += 2; continue; }
      break;
    }
    const r = this.r, s = this.s, T = this.trace;
    let a, b, v, w, t;
    if (op < 0x40 && (op & 7) < 6) {                  // ADD OR ADC SBB AND SUB XOR CMP
      const k = op >> 3;
      switch (op & 7) {
        case 0: this.modrm(); v = this.alu(k, this.e8(), this.g8(this.reg), 0); if (k !== 7) this.se8(v); this.ea(3, k === 7 ? 9 : 16); return;
        case 1: this.modrm(); v = this.alu(k, this.e16(), r[this.reg], 1); if (k !== 7) this.se16(v); this.ea(3, k === 7 ? 9 : 16); return;
        case 2: this.modrm(); v = this.alu(k, this.g8(this.reg), this.e8(), 0); if (k !== 7) this.p8(this.reg, v); this.ea(3, 9); return;
        case 3: this.modrm(); v = this.alu(k, r[this.reg], this.e16(), 1); if (k !== 7) r[this.reg] = v; this.ea(3, 9); return;
        case 4: v = this.alu(k, r[0] & 0xFF, this.f8(), 0); if (k !== 7) this.p8(0, v); this.cycles += 4; return;
        default: v = this.alu(k, r[0], this.f16(), 1); if (k !== 7) r[0] = v; this.cycles += 4; return;
      }
    }
    switch (op) {
      case 0x06: case 0x0E: case 0x16: case 0x1E: this.push(s[op >> 3]); this.cycles += 10; return;
      case 0x07: case 0x17: case 0x1F: s[op >> 3] = this.pop(); this.cycles += 8; if (op === 0x17) this.inhibit = 1; return;
      case 0x0F: s[1] = this.pop(); this.cycles += 8; return;                          // POP CS (8086 only)
      case 0x27: case 0x2F: this.decimalAdjust(op === 0x2F); this.cycles += 4; return;
      case 0x37: case 0x3F: this.asciiAdjust(op === 0x3F); this.cycles += 4; return;
    }
    if (op >= 0x40 && op <= 0x4F) { r[op & 7] = this.incdec(r[op & 7], op >= 0x48, 1); this.cycles += 2; return; }
    if (op >= 0x50 && op <= 0x57) {
      if (op === 0x54) { r[4] = (r[4] - 2) & 0xFFFF; this.ww(s[2], r[4], r[4]); } else this.push(r[op & 7]);
      this.cycles += 11; return;
    }
    if (op >= 0x58 && op <= 0x5F) { v = this.pop(); r[op & 7] = v; this.cycles += 8; return; }
    if (op >= 0x60 && op <= 0x7F) {                    // Jcc (60-6F: the 8086's aliases)
      const d = sx8(this.f8());
      if (this.cond(op & 15)) { this.jump(this.ip + d, true); this.cycles += 16; } else { if (T) T.push({ k: "jmp", taken: false }); this.cycles += 4; }
      return;
    }
    if (op >= 0x80 && op <= 0x83) {
      w = op & 1;
      this.modrm();
      a = w ? this.e16() : this.e8();
      b = op === 0x81 ? this.f16() : op === 0x83 ? sx8(this.f8()) & 0xFFFF : this.f8();
      v = this.alu(this.reg, a, b, w);
      if (this.reg !== 7) { if (w) this.se16(v); else this.se8(v); }
      this.ea(4, this.reg === 7 ? 10 : 17);
      return;
    }
    if (op >= 0x91 && op <= 0x97) { t = r[0]; r[0] = r[op & 7]; r[op & 7] = t; this.cycles += 3; return; }
    if (op >= 0xB0 && op <= 0xB7) { this.p8(op & 7, this.f8()); this.cycles += 4; return; }
    if (op >= 0xB8 && op <= 0xBF) { r[op & 7] = this.f16(); this.cycles += 4; return; }
    if (op >= 0xD8 && op <= 0xDF) { this.modrm(); this.ea(2, 8); return; }      // ESC: for an 8087 (there is none)
    switch (op) {
      case 0x84: this.modrm(); this.logicTrace("TEST", this.e8(), this.g8(this.reg), 0); this.ea(3, 9); return;
      case 0x85: this.modrm(); this.logicTrace("TEST", this.e16(), r[this.reg], 1); this.ea(3, 9); return;
      case 0x86: this.modrm(); a = this.e8(); this.se8(this.g8(this.reg)); this.p8(this.reg, a); this.ea(4, 17); return;
      case 0x87: this.modrm(); a = this.e16(); this.se16(r[this.reg]); r[this.reg] = a; this.ea(4, 17); return;
      case 0x88: this.modrm(); this.se8(this.g8(this.reg)); this.ea(2, 9); return;
      case 0x89: this.modrm(); this.se16(r[this.reg]); this.ea(2, 9); return;
      case 0x8A: this.modrm(); this.p8(this.reg, this.e8()); this.ea(2, 8); return;
      case 0x8B: this.modrm(); r[this.reg] = this.e16(); this.ea(2, 8); return;
      case 0x8C: this.modrm(); this.se16(s[this.reg & 3]); this.ea(2, 9); return;
      case 0x8D:
        this.modrm();
        if (this.mod === 3) { this.bad(op, "LEA needs a memory operand"); return; }
        r[this.reg] = this.eaoff; this.cycles += 2 + this.eacyc; return;
      case 0x8E: this.modrm(); s[this.reg & 3] = this.e16(); this.ea(2, 8); if ((this.reg & 3) === 2) this.inhibit = 1; return;
      case 0x8F: this.modrm(); v = this.pop(); this.se16(v); this.ea(8, 17); return;
      case 0x90: this.cycles += 3; return;
      case 0x98: r[0] = sx8(r[0] & 0xFF) & 0xFFFF; this.cycles += 2; return;
      case 0x99: r[2] = r[0] & 0x8000 ? 0xFFFF : 0; this.cycles += 5; return;
      case 0x9A: a = this.f16(); b = this.f16(); this.push(s[1]); this.push(this.ip); s[1] = b; this.jump(a, true); this.cycles += 28; return;
      case 0x9B: this.cycles += 3; return;
      case 0x9C: this.push(this.flags | 0xF002); this.cycles += 10; return;
      case 0x9D: this.flags = (this.pop() & 0x0FD5) | 0xF002; this.cycles += 8; return;
      case 0x9E: this.flags = (this.flags & 0xFF00) | ((r[0] >> 8) & 0xD5) | 0x02; this.cycles += 4; return;
      case 0x9F: this.p8(4, this.flags & 0xFF); this.cycles += 4; return;
      case 0xA0: this.p8(0, this.rb(s[this.segOv >= 0 ? this.segOv : 3], this.f16())); this.cycles += 10; return;
      case 0xA1: r[0] = this.rw(s[this.segOv >= 0 ? this.segOv : 3], this.f16()); this.cycles += 10; return;
      case 0xA2: this.wb(s[this.segOv >= 0 ? this.segOv : 3], this.f16(), r[0]); this.cycles += 10; return;
      case 0xA3: this.ww(s[this.segOv >= 0 ? this.segOv : 3], this.f16(), r[0]); this.cycles += 10; return;
      case 0xA4: case 0xA5: case 0xA6: case 0xA7: case 0xAA: case 0xAB: case 0xAC: case 0xAD: case 0xAE: case 0xAF:
        this.string(op, rep); return;
      case 0xA8: this.logicTrace("TEST", r[0] & 0xFF, this.f8(), 0); this.cycles += 4; return;
      case 0xA9: this.logicTrace("TEST", r[0], this.f16(), 1); this.cycles += 4; return;
      case 0xC0: case 0xC2: a = this.f16(); this.jump(this.pop(), true); r[4] = (r[4] + a) & 0xFFFF; this.cycles += 12; return;
      case 0xC1: case 0xC3: this.jump(this.pop(), true); this.cycles += 8; return;
      case 0xC4: case 0xC5:
        this.modrm();
        if (this.mod === 3) { this.bad(op, `${op === 0xC4 ? "LES" : "LDS"} needs a memory operand`); return; }
        r[this.reg] = this.rw(s[this.easeg], this.eaoff);
        s[op === 0xC4 ? 0 : 3] = this.rw(s[this.easeg], (this.eaoff + 2) & 0xFFFF);
        this.cycles += 16 + this.eacyc; return;
      case 0xC6: this.modrm(); this.se8(this.f8()); this.ea(4, 10); return;
      case 0xC7: this.modrm(); this.se16(this.f16()); this.ea(4, 10); return;
      case 0xC8: case 0xCA: a = this.f16(); b = this.pop(); s[1] = this.pop(); this.jump(b, true); r[4] = (r[4] + a) & 0xFFFF; this.cycles += 17; return;
      case 0xC9: case 0xCB: b = this.pop(); s[1] = this.pop(); this.jump(b, true); this.cycles += 18; return;
      case 0xCC: this.interrupt(3); this.cycles += 52; return;
      case 0xCD: this.interrupt(this.f8()); this.cycles += 51; return;
      case 0xCE: if (this.flags & OF) { this.interrupt(4); this.cycles += 53; } else this.cycles += 4; return;
      case 0xCF: this.iret(); this.cycles += 24; if (T) T.push({ k: "jmp", taken: true, to: this.ip, cs: s[1] }); return;
      case 0xD0: case 0xD1: case 0xD2: case 0xD3: {
        w = op & 1;
        this.modrm();
        const n = op & 2 ? r[1] & 0xFF : 1;
        v = this.shift(this.reg, w ? this.e16() : this.e8(), n, w);
        if (w) this.se16(v); else this.se8(v);
        if (op & 2) this.ea(8 + 4 * n, 20 + 4 * n); else this.ea(2, 15);
        return;
      }
      case 0xD4: {
        b = this.f8();
        if (!b) { this.interrupt(0); this.cycles += 51; return; }
        const al = r[0] & 0xFF;
        r[0] = ((Math.floor(al / b) & 0xFF) << 8) | (al % b);
        this.szp(r[0] & 0xFF, 0); this.cycles += 83; return;
      }
      case 0xD5: b = this.f8(); r[0] = (((r[0] >> 8) * b + (r[0] & 0xFF)) & 0xFF); this.szp(r[0], 0); this.cycles += 60; return;
      case 0xD6: this.p8(0, this.flags & CF ? 0xFF : 0); this.cycles += 3; return;                    // SALC (undocumented)
      case 0xD7: this.p8(0, this.rb(s[this.segOv >= 0 ? this.segOv : 3], (r[3] + (r[0] & 0xFF)) & 0xFFFF)); this.cycles += 11; return;
      case 0xE0: case 0xE1: case 0xE2: case 0xE3: {
        const d = sx8(this.f8());
        let go;
        if (op === 0xE3) go = r[1] === 0;
        else {
          r[1] = (r[1] - 1) & 0xFFFF;
          go = r[1] !== 0 && (op === 0xE2 || (op === 0xE1 ? (this.flags & ZF) !== 0 : (this.flags & ZF) === 0));
        }
        if (go) this.jump(this.ip + d, true); else if (T) T.push({ k: "jmp", taken: false });
        this.cycles += [[19, 5], [18, 6], [17, 5], [18, 6]][op & 3][go ? 0 : 1];
        return;
      }
      case 0xE4: case 0xE5: case 0xEC: case 0xED: {
        const port = op >= 0xEC ? r[2] : this.f8();
        w = op & 1;
        v = this.sys.portIn(port, w) & (w ? 0xFFFF : 0xFF);
        if (w) r[0] = v; else this.p8(0, v);
        if (T) T.push({ k: "io", dir: "in", port, v, w: w + 1 });
        this.cycles += op >= 0xEC ? 8 : 10; if (w) this.cycles += 4;
        return;
      }
      case 0xE6: case 0xE7: case 0xEE: case 0xEF: {
        const port = op >= 0xEE ? r[2] : this.f8();
        w = op & 1;
        v = w ? r[0] : r[0] & 0xFF;
        if (T) T.push({ k: "io", dir: "out", port, v, w: w + 1 });
        this.sys.portOut(port, v, w);
        this.cycles += op >= 0xEE ? 8 : 10; if (w) this.cycles += 4;
        return;
      }
      case 0xE8: a = this.f16(); this.push(this.ip); this.jump(this.ip + a, true); this.cycles += 19; return;
      case 0xE9: a = this.f16(); this.jump(this.ip + a, true); this.cycles += 15; return;
      case 0xEA: a = this.f16(); s[1] = this.f16(); this.jump(a, true); this.cycles += 15; return;
      case 0xEB: a = sx8(this.f8()); this.jump(this.ip + a, true); this.cycles += 15; return;
      case 0xF4: this.halted = true; this.cycles += 2; return;
      case 0xF5: this.flags ^= CF; this.cycles += 2; return;
      case 0xF6: case 0xF7: this.group3(op & 1); return;
      case 0xF8: this.flags &= ~CF; this.cycles += 2; return;
      case 0xF9: this.flags |= CF; this.cycles += 2; return;
      case 0xFA: this.flags &= ~IF; this.cycles += 2; return;
      case 0xFB: if (!(this.flags & IF)) this.inhibit = 1; this.flags |= IF; this.cycles += 2; return;
      case 0xFC: this.flags &= ~DF; this.cycles += 2; return;
      case 0xFD: this.flags |= DF; this.cycles += 2; return;
      case 0xFE:
        this.modrm();
        if (this.reg > 1) { this.bad(op); return; }
        this.se8(this.incdec(this.e8(), this.reg === 1, 0)); this.ea(3, 15); return;
      case 0xFF: this.group5(); return;
    }
    this.bad(op);
  }

  logicTrace(op, a, b, w) {
    const v = this.logic(a & b, w);
    if (this.trace) this.trace.push({ k: "alu", op, a, b, r: v, w: w ? 2 : 1, f: this.flags });
  }
  jump(to, taken) {
    this.ip = to & 0xFFFF;
    if (this.trace) this.trace.push({ k: "jmp", taken, to: this.ip, cs: this.s[1] });
  }
  cond(c) {
    const f = this.flags;
    let t;
    switch (c >> 1) {
      case 0: t = f & OF; break;
      case 1: t = f & CF; break;
      case 2: t = f & ZF; break;
      case 3: t = f & (CF | ZF); break;
      case 4: t = f & SF; break;
      case 5: t = f & PF; break;
      case 6: t = !(f & SF) !== !(f & OF); break;
      default: t = (f & ZF) || !(f & SF) !== !(f & OF);
    }
    return (c & 1) ? !t : !!t;
  }

  decimalAdjust(sub) {
    const al = this.r[0] & 0xFF, cf = this.flags & CF;
    let v = al, f = this.flags & ~(CF | AF);
    if ((al & 0x0F) > 9 || (this.flags & AF)) {
      v = sub ? v - 6 : v + 6;
      f |= AF | (cf || v < 0 || v > 0xFF ? CF : 0);
    }
    if (al > 0x99 || cf) { v = sub ? v - 0x60 : v + 0x60; f |= CF; }
    this.flags = f;
    this.p8(0, v & 0xFF);
    this.szp(v & 0xFF, 0);
    if (this.trace) this.trace.push({ k: "alu", op: sub ? "DAS" : "DAA", a: al, b: 0, r: v & 0xFF, w: 1, f: this.flags });
  }
  asciiAdjust(sub) {
    const al = this.r[0] & 0xFF, old = this.r[0];
    if ((al & 0x0F) > 9 || (this.flags & AF)) {
      const nl = (sub ? al - 6 : al + 6) & 0x0F, ah = ((this.r[0] >> 8) + (sub ? -1 : 1)) & 0xFF;
      this.r[0] = (ah << 8) | nl;
      this.flags |= AF | CF;
    } else {
      this.r[0] = this.r[0] & 0xFF0F;
      this.flags &= ~(AF | CF);
    }
    if (this.trace) this.trace.push({ k: "alu", op: sub ? "AAS" : "AAA", a: old, b: 0, r: this.r[0], w: 2, f: this.flags });
  }

  group3(w) {
    this.modrm();
    const r = this.r, op = this.reg, T = this.trace;
    const src = w ? this.e16() : this.e8();
    switch (op) {
      case 0: case 1: this.logicTrace("TEST", src, w ? this.f16() : this.f8(), w); this.ea(5, 11); return;
      case 2: { const v = ~src & (w ? 0xFFFF : 0xFF); if (w) this.se16(v); else this.se8(v); if (T) T.push({ k: "alu", op: "NOT", a: src, b: 0, r: v, w: w + 1, f: this.flags }); this.ea(3, 16); return; }
      case 3: {
        const v = this.sub(0, src, 0, w);
        if (src) this.flags |= CF; else this.flags &= ~CF;
        if (w) this.se16(v); else this.se8(v);
        if (T) T.push({ k: "alu", op: "NEG", a: src, b: 0, r: v, w: w + 1, f: this.flags });
        this.ea(3, 16); return;
      }
      case 4: case 5: {
        let hi;
        if (!w) {
          const p = op === 4 ? (r[0] & 0xFF) * src : sx8(r[0] & 0xFF) * sx8(src);
          r[0] = p & 0xFFFF;
          hi = op === 4 ? (p & 0xFF00) !== 0 : p !== sx8(p & 0xFF);
          this.ea(op === 4 ? 74 : 89, op === 4 ? 80 : 95);
        } else {
          const p = op === 4 ? r[0] * src : sx16(r[0]) * sx16(src);
          r[0] = p & 0xFFFF;
          r[2] = op === 4 ? Math.floor(p / 65536) & 0xFFFF : (p >> 16) & 0xFFFF;
          hi = op === 4 ? r[2] !== 0 : p !== sx16(p & 0xFFFF);
          this.ea(op === 4 ? 126 : 141, op === 4 ? 132 : 147);
        }
        this.flags = hi ? this.flags | CF | OF : this.flags & ~(CF | OF);
        if (T) T.push({ k: "alu", op: op === 4 ? "MUL" : "IMUL", a: w ? r[0] : r[0] & 0xFF, b: src, r: w ? r[2] * 65536 + r[0] : r[0], w: w + 1, f: this.flags });
        return;
      }
      default: {                                       // DIV, IDIV
        let q, rem, ok;
        if (!w) {
          if (op === 6) { q = src ? Math.floor(r[0] / src) : -1; rem = src ? r[0] % src : 0; ok = src && q <= 0xFF; }
          else { const n = sx16(r[0]), d = sx8(src); q = d ? Math.trunc(n / d) : 0; rem = d ? n - q * d : 0; ok = d && q >= -127 && q <= 127; }
          this.ea(op === 6 ? 85 : 106, op === 6 ? 91 : 112);
          if (!ok) { this.divideError(); return; }
          r[0] = ((rem & 0xFF) << 8) | (q & 0xFF);
        } else {
          if (op === 6) { const n = r[2] * 65536 + r[0]; q = src ? Math.floor(n / src) : -1; rem = src ? n % src : 0; ok = src && q <= 0xFFFF; }
          else { const n = sx16(r[2]) * 65536 + r[0], d = sx16(src); q = d ? Math.trunc(n / d) : 0; rem = d ? n - q * d : 0; ok = d && q >= -32767 && q <= 32767; }
          this.ea(op === 6 ? 153 : 174, op === 6 ? 159 : 180);
          if (!ok) { this.divideError(); return; }
          r[0] = q & 0xFFFF; r[2] = rem & 0xFFFF;
        }
        if (T) T.push({ k: "alu", op: op === 6 ? "DIV" : "IDIV", a: w ? r[2] * 65536 + r[0] : r[0], b: src, r: q, w: w + 1, f: this.flags });
      }
    }
  }
  divideError() {
    if (this.trace) this.trace.push({ k: "note", text: "Divide error: the divisor is 0 or the quotient does not fit" });
    this.interrupt(0);
    this.cycles += 51;
  }

  group5() {
    this.modrm();
    const r = this.r, s = this.s, op = this.reg;
    switch (op) {
      case 0: case 1: this.se16(this.incdec(this.e16(), op === 1, 1)); this.ea(2, 15); return;
      case 2: { const to = this.e16(); this.push(this.ip); this.jump(to, true); this.ea(16, 21); return; }
      case 3: {
        if (this.mod === 3) { this.bad(0xFF, "CALL FAR needs a memory operand"); return; }
        const off = this.rw(s[this.easeg], this.eaoff), seg = this.rw(s[this.easeg], (this.eaoff + 2) & 0xFFFF);
        this.push(s[1]); this.push(this.ip); s[1] = seg; this.jump(off, true); this.cycles += 37 + this.eacyc; return;
      }
      case 4: this.jump(this.e16(), true); this.ea(11, 18); return;
      case 5: {
        if (this.mod === 3) { this.bad(0xFF, "JMP FAR needs a memory operand"); return; }
        const off = this.rw(s[this.easeg], this.eaoff), seg = this.rw(s[this.easeg], (this.eaoff + 2) & 0xFFFF);
        s[1] = seg; this.jump(off, true); this.cycles += 24 + this.eacyc; return;
      }
      default: {
        let v = this.e16();
        if (this.mod === 3 && this.rm === 4) v = (r[4] - 2) & 0xFFFF;
        this.push(v); this.ea(11, 16); return;
      }
    }
  }

  string(op, rep) {
    const r = this.r, s = this.s, w = op & 1, d = this.flags & DF ? -(1 + w) : 1 + w;
    const src = s[this.segOv >= 0 ? this.segOv : 3];
    if (rep) { this.cycles += 9; if (r[1] === 0) return; }
    for (let guard = 0; guard < 0x10000; guard++) {
      switch (op) {
        case 0xA4: case 0xA5:
          if (w) this.ww(s[0], r[7], this.rw(src, r[6])); else this.wb(s[0], r[7], this.rb(src, r[6]));
          r[6] = (r[6] + d) & 0xFFFF; r[7] = (r[7] + d) & 0xFFFF; this.cycles += rep ? 17 : 18; break;
        case 0xA6: case 0xA7: {
          const a = w ? this.rw(src, r[6]) : this.rb(src, r[6]), b = w ? this.rw(s[0], r[7]) : this.rb(s[0], r[7]);
          this.alu(7, a, b, w);
          r[6] = (r[6] + d) & 0xFFFF; r[7] = (r[7] + d) & 0xFFFF; this.cycles += 22; break;
        }
        case 0xAA: case 0xAB:
          if (w) this.ww(s[0], r[7], r[0]); else this.wb(s[0], r[7], r[0] & 0xFF);
          r[7] = (r[7] + d) & 0xFFFF; this.cycles += rep ? 10 : 11; break;
        case 0xAC: case 0xAD:
          if (w) r[0] = this.rw(src, r[6]); else this.p8(0, this.rb(src, r[6]));
          r[6] = (r[6] + d) & 0xFFFF; this.cycles += rep ? 13 : 12; break;
        default: {
          const b = w ? this.rw(s[0], r[7]) : this.rb(s[0], r[7]);
          this.alu(7, w ? r[0] : r[0] & 0xFF, b, w);
          r[7] = (r[7] + d) & 0xFFFF; this.cycles += 15;
        }
      }
      if (!rep) return;
      r[1] = (r[1] - 1) & 0xFFFF;
      if (r[1] === 0) return;
      if (op === 0xA6 || op === 0xA7 || op === 0xAE || op === 0xAF) {
        if (rep === 0xF3 && !(this.flags & ZF)) return;
        if (rep === 0xF2 && (this.flags & ZF)) return;
      }
    }
  }
}

export const hex2 = (v) => (v & 0xFF).toString(16).toUpperCase().padStart(2, "0");
export const hex4 = (v) => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
export const hex5 = (v) => (v & 0xFFFFF).toString(16).toUpperCase().padStart(5, "0");
