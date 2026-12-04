// FoCT Virtual Labs - 8086 Microprocessor Lab: the 8086 disassembler, for the Disassembly view, DEBUG's U command and
// the trainer kit. It writes what DEBUG writes (hex without an H: MOV AX,[BX+SI+04]), with a segment prefix folded into
// the memory operand (MOV AL,ES:[DI]).
import { R16, R8, SR, ALU, hex2, hex4 } from "./cpu.js";

const SHIFTS = ["ROL", "ROR", "RCL", "RCR", "SHL", "SHR", "SHL", "SAR"];
const JCC = ["JO", "JNO", "JB", "JNB", "JZ", "JNZ", "JBE", "JA", "JS", "JNS", "JPE", "JPO", "JL", "JGE", "JLE", "JG"];
const EA = ["BX+SI", "BX+DI", "BP+SI", "BP+DI", "SI", "DI", "BP", "BX"];
const STR = { 0xA4: "MOVSB", 0xA5: "MOVSW", 0xA6: "CMPSB", 0xA7: "CMPSW", 0xAA: "STOSB", 0xAB: "STOSW", 0xAC: "LODSB", 0xAD: "LODSW", 0xAE: "SCASB", 0xAF: "SCASW" };
const ONE = {
  0x27: "DAA", 0x2F: "DAS", 0x37: "AAA", 0x3F: "AAS", 0x90: "NOP", 0x98: "CBW", 0x99: "CWD", 0x9B: "WAIT", 0x9C: "PUSHF", 0x9D: "POPF",
  0x9E: "SAHF", 0x9F: "LAHF", 0xC3: "RET", 0xCB: "RETF", 0xCC: "INT 3", 0xCE: "INTO", 0xCF: "IRET", 0xD7: "XLAT", 0xF4: "HLT", 0xF5: "CMC",
  0xF8: "CLC", 0xF9: "STC", 0xFA: "CLI", 0xFB: "STI", 0xFC: "CLD", 0xFD: "STD", 0xEC: "IN AL,DX", 0xED: "IN AX,DX", 0xEE: "OUT DX,AL",
  0xEF: "OUT DX,AX", 0xD6: "SALC", 0xC1: "RET", 0xC9: "RETF",
};

/** read(linear address) -> byte. Returns { text, len, bytes, target: { cs, ip } for a direct jump or call }. */
export function disasm(read, cs, ip) {
  let at = ip, seg = "", prefix = "";
  const byte = () => { const v = read(((cs << 4) + at) & 0xFFFFF); at = (at + 1) & 0xFFFF; return v; };
  const word = () => { const lo = byte(); return lo | (byte() << 8); };
  const sb = () => { const v = byte(); return v > 127 ? v - 256 : v; };
  let op = byte();
  for (let n = 0; n < 6; n++) {
    if (op === 0x26 || op === 0x2E || op === 0x36 || op === 0x3E) { seg = SR[(op >> 3) & 3] + ":"; op = byte(); continue; }
    if (op === 0xF2) { prefix = "REPNZ "; op = byte(); continue; }
    if (op === 0xF3) { prefix = "REPZ "; op = byte(); continue; }
    if (op === 0xF0) { prefix = "LOCK "; op = byte(); continue; }
    break;
  }
  let mod = 0, reg = 0, rm = 0;
  const modrm = () => { const b = byte(); mod = b >> 6; reg = (b >> 3) & 7; rm = b & 7; };
  const mem = (size) => {
    let s;
    if (mod === 0 && rm === 6) s = "[" + hex4(word()) + "]";
    else {
      s = EA[rm];
      if (mod === 1) { const d = sb(); s += d < 0 ? "-" + hex2(-d) : "+" + hex2(d); }
      else if (mod === 2) s += "+" + hex4(word());
      s = "[" + s + "]";
    }
    return (size ? size + " PTR " : "") + seg + s;
  };
  const rmop = (w, sized) => (mod === 3 ? (w ? R16[rm] : R8[rm]) : mem(sized ? (w ? "WORD" : "BYTE") : ""));
  const out = (t) => {
    const bytes = [];
    for (let k = 0, a = ip; a !== at && k < 16; k++, a = (a + 1) & 0xFFFF) bytes.push(read(((cs << 4) + a) & 0xFFFFF));
    return { text: prefix + t, len: (at - ip) & 0xFFFF, bytes, target };
  };
  let target = null;
  const rel = (d) => { const to = (at + d) & 0xFFFF; target = { cs, ip: to }; return hex4(to); };

  if (op < 0x40 && (op & 7) < 6) {
    const k = ALU[op >> 3];
    switch (op & 7) {
      case 0: modrm(); return out(`${k} ${rmop(0)},${R8[reg]}`);
      case 1: modrm(); return out(`${k} ${rmop(1)},${R16[reg]}`);
      case 2: modrm(); return out(`${k} ${R8[reg]},${rmop(0)}`);
      case 3: modrm(); return out(`${k} ${R16[reg]},${rmop(1)}`);
      case 4: return out(`${k} AL,${hex2(byte())}`);
      default: return out(`${k} AX,${hex4(word())}`);
    }
  }
  if (ONE[op]) return out(ONE[op]);
  if (STR[op]) return out(STR[op]);
  switch (op) {
    case 0x06: case 0x0E: case 0x16: case 0x1E: return out(`PUSH ${SR[op >> 3]}`);
    case 0x07: case 0x0F: case 0x17: case 0x1F: return out(`POP ${SR[op >> 3]}`);
  }
  if (op >= 0x40 && op <= 0x47) return out(`INC ${R16[op & 7]}`);
  if (op >= 0x48 && op <= 0x4F) return out(`DEC ${R16[op & 7]}`);
  if (op >= 0x50 && op <= 0x57) return out(`PUSH ${R16[op & 7]}`);
  if (op >= 0x58 && op <= 0x5F) return out(`POP ${R16[op & 7]}`);
  if (op >= 0x60 && op <= 0x7F) return out(`${JCC[op & 15]} ${rel(sb())}`);
  if (op >= 0x80 && op <= 0x83) {
    modrm();
    const dst = rmop(op & 1, true), imm = op === 0x81 ? hex4(word()) : op === 0x83 ? signedHex(sb()) : hex2(byte());
    return out(`${ALU[reg]} ${dst},${imm}`);
  }
  if (op >= 0x91 && op <= 0x97) return out(`XCHG AX,${R16[op & 7]}`);
  if (op >= 0xB0 && op <= 0xB7) return out(`MOV ${R8[op & 7]},${hex2(byte())}`);
  if (op >= 0xB8 && op <= 0xBF) return out(`MOV ${R16[op & 7]},${hex4(word())}`);
  if (op >= 0xD8 && op <= 0xDF) { modrm(); return out(`ESC ${((op & 7) << 3) | reg},${rmop(1)}`); }
  switch (op) {
    case 0x84: modrm(); return out(`TEST ${rmop(0)},${R8[reg]}`);
    case 0x85: modrm(); return out(`TEST ${rmop(1)},${R16[reg]}`);
    case 0x86: modrm(); return out(`XCHG ${rmop(0)},${R8[reg]}`);
    case 0x87: modrm(); return out(`XCHG ${rmop(1)},${R16[reg]}`);
    case 0x88: modrm(); return out(`MOV ${rmop(0)},${R8[reg]}`);
    case 0x89: modrm(); return out(`MOV ${rmop(1)},${R16[reg]}`);
    case 0x8A: modrm(); return out(`MOV ${R8[reg]},${rmop(0)}`);
    case 0x8B: modrm(); return out(`MOV ${R16[reg]},${rmop(1)}`);
    case 0x8C: modrm(); return out(`MOV ${rmop(1)},${SR[reg & 3]}`);
    case 0x8D: modrm(); return out(`LEA ${R16[reg]},${rmop(1)}`);
    case 0x8E: modrm(); return out(`MOV ${SR[reg & 3]},${rmop(1)}`);
    case 0x8F: modrm(); return out(`POP ${rmop(1, true)}`);
    case 0x9A: { const o = word(), s = word(); target = { cs: s, ip: o }; return out(`CALL ${hex4(s)}:${hex4(o)}`); }
    case 0xA0: return out(`MOV AL,${seg}[${hex4(word())}]`);
    case 0xA1: return out(`MOV AX,${seg}[${hex4(word())}]`);
    case 0xA2: return out(`MOV ${seg}[${hex4(word())}],AL`);
    case 0xA3: return out(`MOV ${seg}[${hex4(word())}],AX`);
    case 0xA8: return out(`TEST AL,${hex2(byte())}`);
    case 0xA9: return out(`TEST AX,${hex4(word())}`);
    case 0xC0: case 0xC2: return out(`RET ${hex4(word())}`);
    case 0xC4: modrm(); return out(`LES ${R16[reg]},${rmop(1)}`);
    case 0xC5: modrm(); return out(`LDS ${R16[reg]},${rmop(1)}`);
    case 0xC6: modrm(); { const d = rmop(0, true); return out(`MOV ${d},${hex2(byte())}`); }
    case 0xC7: modrm(); { const d = rmop(1, true); return out(`MOV ${d},${hex4(word())}`); }
    case 0xC8: case 0xCA: return out(`RETF ${hex4(word())}`);
    case 0xCD: return out(`INT ${hex2(byte())}`);
    case 0xD0: case 0xD1: modrm(); return out(`${SHIFTS[reg]} ${rmop(op & 1, true)},1`);
    case 0xD2: case 0xD3: modrm(); return out(`${SHIFTS[reg]} ${rmop(op & 1, true)},CL`);
    case 0xD4: { const b = byte(); return out(b === 10 ? "AAM" : `AAM ${hex2(b)}`); }
    case 0xD5: { const b = byte(); return out(b === 10 ? "AAD" : `AAD ${hex2(b)}`); }
    case 0xE0: return out(`LOOPNZ ${rel(sb())}`);
    case 0xE1: return out(`LOOPZ ${rel(sb())}`);
    case 0xE2: return out(`LOOP ${rel(sb())}`);
    case 0xE3: return out(`JCXZ ${rel(sb())}`);
    case 0xE4: return out(`IN AL,${hex2(byte())}`);
    case 0xE5: return out(`IN AX,${hex2(byte())}`);
    case 0xE6: return out(`OUT ${hex2(byte())},AL`);
    case 0xE7: return out(`OUT ${hex2(byte())},AX`);
    case 0xE8: { const d = word(); return out(`CALL ${rel(d > 32767 ? d - 65536 : d)}`); }
    case 0xE9: { const d = word(); return out(`JMP ${rel(d > 32767 ? d - 65536 : d)}`); }
    case 0xEA: { const o = word(), s = word(); target = { cs: s, ip: o }; return out(`JMP ${hex4(s)}:${hex4(o)}`); }
    case 0xEB: return out(`JMP SHORT ${rel(sb())}`);
    case 0xF6: case 0xF7: {
      modrm();
      const w = op & 1, names = ["TEST", "TEST", "NOT", "NEG", "MUL", "IMUL", "DIV", "IDIV"];
      if (reg < 2) { const d = rmop(w, true); return out(`TEST ${d},${w ? hex4(word()) : hex2(byte())}`); }
      return out(`${names[reg]} ${rmop(w, true)}`);
    }
    case 0xFE: modrm(); return out(reg < 2 ? `${reg ? "DEC" : "INC"} ${rmop(0, true)}` : `DB FE`);
    case 0xFF: {
      modrm();
      const names = ["INC", "DEC", "CALL", "CALL FAR", "JMP", "JMP FAR", "PUSH", "PUSH"];
      if (reg === 3 || reg === 5) return out(`${names[reg].split(" ")[0]} FAR ${rmop(1)}`);
      return out(`${names[reg]} ${reg >= 2 && reg <= 5 ? rmop(1) : rmop(1, true)}`);
    }
  }
  return out(`DB ${hex2(op)}`);
}

function signedHex(v) { return v < 0 ? "-" + hex2(-v) : "+" + hex2(v); }
