// FoCT Virtual Labs - 8086 Microprocessor Lab: the views of the machine. The registers and flags (what changed lights
// up), the next instruction and what the last one did step by step, the stack, the program's screen and keyboard,
// the variables and memory, and the I/O ports.
import { R16, R8, SR, FLAGS, hex2, hex4, hex5 } from "./cpu.js";
import { disasm } from "./disasm.js";
import { PALETTE } from "./machine.js";
import { escapeHtml, prompt, toast } from "/assets/js/foct.js";

const esc = escapeHtml;
const hexH = (v, w = 4) => { const s = (v >>> 0).toString(16).toUpperCase().padStart(w, "0"); return s + "H"; };
const bin8 = (v) => (v & 0xFF).toString(2).padStart(8, "0");
const flash = (el) => { el.classList.remove("chg"); void el.offsetWidth; el.classList.add("chg"); };

export const CP437 = "\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼ !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~⌂" +
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";

// what each instruction does, in a line (for the "Next instruction" box and the editor's hover)
export const DESC = {
  MOV: "Copies the source into the destination. No flags change.", XCHG: "Swaps the two operands.", LEA: "Loads the offset (effective address) of the memory operand, not its contents.",
  LDS: "Loads a register and DS from a 32-bit pointer in memory.", LES: "Loads a register and ES from a 32-bit pointer in memory.",
  PUSH: "SP = SP - 2, then the word goes to SS:SP.", POP: "The word at SS:SP goes to the operand, then SP = SP + 2.", PUSHF: "Pushes the FLAGS register.", POPF: "Pops the FLAGS register.",
  ADD: "dest = dest + src. Sets CF OF SF ZF AF PF.", ADC: "dest = dest + src + CF (for numbers longer than a word).", SUB: "dest = dest - src. CF = borrow.", SBB: "dest = dest - src - CF.",
  CMP: "Works out dest - src for the flags only: the operands do not change.", INC: "dest = dest + 1 (CF does not change).", DEC: "dest = dest - 1 (CF does not change).", NEG: "dest = 0 - dest (two's complement).",
  MUL: "Unsigned multiply: AX = AL * byte, or DX:AX = AX * word. CF = OF = 1 when the upper half is not 0.", IMUL: "Signed multiply: AX = AL * byte, or DX:AX = AX * word.",
  DIV: "Unsigned divide: AX / byte -> AL quotient, AH remainder; DX:AX / word -> AX quotient, DX remainder. Divide by 0 -> INT 0.", IDIV: "Signed divide, like DIV.",
  AND: "Bitwise AND (clears bits). CF = OF = 0.", OR: "Bitwise OR (sets bits). CF = OF = 0.", XOR: "Bitwise exclusive OR (flips bits). XOR AX,AX clears AX.", NOT: "Flips every bit. No flags change.",
  TEST: "Bitwise AND for the flags only: the operands do not change.", SHL: "Shift left: a 0 comes in, the top bit goes to CF. SHL by 1 multiplies by 2.", SAL: "The same as SHL.",
  SHR: "Shift right: a 0 comes in, the bottom bit goes to CF. Divides an unsigned number by 2.", SAR: "Shift right keeping the sign bit: divides a signed number by 2.",
  ROL: "Rotate left: the top bit goes round to the bottom and to CF.", ROR: "Rotate right: the bottom bit goes round to the top and to CF.", RCL: "Rotate left through CF (9 or 17 bits).", RCR: "Rotate right through CF.",
  JMP: "Jumps: IP (and CS for a far jump) = the target.", CALL: "Pushes the return address, then jumps to the procedure.", RET: "Pops the return address (RETF: IP and CS).", RETF: "Pops IP and CS.",
  LOOP: "CX = CX - 1; jumps if CX is not 0.", LOOPE: "CX = CX - 1; jumps if CX is not 0 and ZF = 1.", LOOPZ: "Like LOOPE.", LOOPNE: "CX = CX - 1; jumps if CX is not 0 and ZF = 0.", LOOPNZ: "Like LOOPNE.", JCXZ: "Jumps if CX = 0.",
  JE: "Jumps if equal (ZF = 1).", JZ: "Jumps if zero (ZF = 1).", JNE: "Jumps if not equal (ZF = 0).", JNZ: "Jumps if not zero (ZF = 0).", JC: "Jumps if CF = 1.", JNC: "Jumps if CF = 0.",
  JA: "Unsigned: jumps if above (CF = 0 and ZF = 0).", JAE: "Unsigned: jumps if above or equal (CF = 0).", JB: "Unsigned: jumps if below (CF = 1).", JBE: "Unsigned: jumps if below or equal (CF = 1 or ZF = 1).",
  JG: "Signed: jumps if greater (ZF = 0 and SF = OF).", JGE: "Signed: jumps if greater or equal (SF = OF).", JL: "Signed: jumps if less (SF not OF).", JLE: "Signed: jumps if less or equal.",
  JS: "Jumps if negative (SF = 1).", JNS: "Jumps if not negative (SF = 0).", JO: "Jumps on overflow (OF = 1).", JNO: "Jumps if no overflow.", JP: "Jumps if parity even (PF = 1).", JPE: "Jumps if parity even.", JNP: "Jumps if parity odd.", JPO: "Jumps if parity odd.",
  INT: "Software interrupt: pushes FLAGS, CS and IP, clears IF and TF, and jumps through the vector at 0000:(4 x n).", IRET: "Pops IP, CS and FLAGS: the end of an interrupt service routine.", INTO: "INT 4 if OF = 1.",
  IN: "Reads a byte (AL) or word (AX) from an I/O port (a number up to 255, or DX).", OUT: "Writes AL or AX to an I/O port (a number up to 255, or DX).",
  MOVSB: "Copies the byte at DS:SI to ES:DI, then SI and DI move on by 1 (back if DF = 1).", MOVSW: "Copies the word at DS:SI to ES:DI; SI and DI move by 2.", CMPSB: "Compares the bytes at DS:SI and ES:DI (flags only).", CMPSW: "Compares the words at DS:SI and ES:DI.",
  SCASB: "Compares AL with the byte at ES:DI.", SCASW: "Compares AX with the word at ES:DI.", LODSB: "AL = the byte at DS:SI; SI moves on.", LODSW: "AX = the word at DS:SI.", STOSB: "The byte at ES:DI = AL; DI moves on.", STOSW: "The word at ES:DI = AX.",
  REP: "Repeats the string instruction CX times.", REPZ: "Repeats while CX is not 0 and ZF = 1.", REPNZ: "Repeats while CX is not 0 and ZF = 0.",
  CBW: "Sign-extends AL into AX.", CWD: "Sign-extends AX into DX:AX.", XLAT: "AL = the byte at DS:[BX + AL] (table look-up).",
  AAA: "ASCII adjust after ADD (unpacked BCD).", AAS: "ASCII adjust after SUB.", AAM: "After MUL: AH = AL / 10, AL = AL mod 10.", AAD: "Before DIV: AL = AH x 10 + AL, AH = 0.",
  DAA: "Decimal adjust after ADD: makes AL two packed BCD digits again.", DAS: "Decimal adjust after SUB.",
  CLC: "CF = 0.", STC: "CF = 1.", CMC: "CF = not CF.", CLD: "DF = 0: string instructions go up.", STD: "DF = 1: string instructions go down.", CLI: "IF = 0: no hardware interrupts.", STI: "IF = 1: hardware interrupts allowed.",
  HLT: "Halts until an interrupt (or the end of a trainer-kit program).", NOP: "Does nothing (3 clocks).", WAIT: "Waits for the 8087's TEST pin.", LAHF: "AH = the low byte of FLAGS.", SAHF: "The low byte of FLAGS = AH.", LOCK: "Locks the bus for the next instruction.",
};

// ------------------------------------------------------------------------------------------------ registers and flags
export class CpuView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.prev = null; this.prevStack = new Map();
    const gr = (n) => `<div class="reg" data-w="${n}"><span class="n" title="${n}: click to change">${n}</span><span class="v"><span class="hi" data-r="${n[0]}H" title="${n[0]}H"></span><span class="lo" data-r="${n[0]}L" title="${n[0]}L"></span></span></div>`;
    const wr = (n, t) => `<div class="reg" data-w="${n}"><span class="n" title="${t}">${n}</span><span class="v"><span data-r="${n}" title="${t}"></span></span></div>`;
    el.innerHTML = `
      <div class="box"><h3>General registers <span class="spacer"></span><span class="addr">high | low byte</span></h3>
        <div class="regs wide">${["AX", "BX", "CX", "DX"].map(gr).join("")}</div></div>
      <div class="box"><h3>Pointer and index</h3><div class="regs">${[["SP", "Stack pointer"], ["BP", "Base pointer"], ["SI", "Source index"], ["DI", "Destination index"]].map(([n, t]) => wr(n, t)).join("")}</div></div>
      <div class="box"><h3>Segments and IP</h3><div class="regs">${[["CS", "Code segment"], ["DS", "Data segment"], ["SS", "Stack segment"], ["ES", "Extra segment"]].map(([n, t]) => wr(n, t)).join("")}
        ${wr("IP", "Instruction pointer")}</div><div class="phys" id="phys"></div></div>
      <div class="box"><h3>Flags <span class="spacer"></span><span class="addr" id="flagword"></span></h3>
        <div class="flags">${FLAGS.map(([n, m, t]) => `<div class="flag" data-f="${n}" title="${t} flag (${n}): click to change"><b>${n[0]}</b><i>0</i></div>`).join("")}</div></div>
      <div class="box instr" id="instr"></div>
      <div class="box"><h3>Stack <span class="spacer"></span><span class="addr" id="stackAt"></span></h3><table class="stack" id="stack"></table></div>`;
    el.addEventListener("click", (e) => this.click(e));
  }

  async click(e) {
    const m = this.lab.machine, cpu = m.cpu;
    const f = e.target.closest("[data-f]");
    if (f) {
      const mask = FLAGS.find((x) => x[0] === f.dataset.f)[1];
      if (!this.lab.canEdit()) return;
      cpu.flags ^= mask;
      this.lab.refresh();
      return;
    }
    const r = e.target.closest("[data-r]")?.dataset.r || (e.target.closest(".n") && e.target.closest("[data-w]")?.dataset.w);
    if (!r || !this.lab.canEdit()) return;
    const w = !/^[A-D][HL]$/.test(r);
    const v = await prompt(`New value of ${r}`, (w ? hex4(cpu.get(r)) : hex2(cpu.get(r))), `Hexadecimal, ${w ? "0000-FFFF" : "00-FF"}`);
    if (v == null) return;
    const n = parseInt(String(v).trim().replace(/h$/i, ""), 16);
    if (Number.isNaN(n) || n < 0 || n > (w ? 0xFFFF : 0xFF)) { toast("That is not a hexadecimal number of the right size.", "bad"); return; }
    cpu.set(r, n);
    this.lab.refresh();
  }

  update(m, trace) {
    const cpu = m.cpu, prev = this.prev;
    const now = { r: Array.from(cpu.r), s: Array.from(cpu.s), ip: cpu.ip, f: cpu.flags };
    const set = (sel, text, changed) => {
      const el = this.el.querySelector(`[data-r="${sel}"]`);
      if (!el) return;
      if (el.textContent !== text) el.textContent = text;
      if (changed) flash(el);
    };
    R16.slice(0, 4).forEach((n, i) => {
      const v = cpu.r[i], p = prev ? prev.r[i] : v;
      set(n[0] + "H", hex2(v >> 8), (v >> 8) !== (p >> 8));
      set(n[0] + "L", hex2(v), (v & 0xFF) !== (p & 0xFF));
      const box = this.el.querySelector(`[data-w="${n}"] .n`);
      box.title = `${n} = ${hex4(v)}H = ${v} (signed ${v > 32767 ? v - 65536 : v})\n${bin8(v >> 8)} ${bin8(v)}`;
    });
    R16.slice(4).forEach((n, i) => { const v = cpu.r[i + 4]; set(n, hex4(v), prev && prev.r[i + 4] !== v); });
    SR.forEach((n, i) => set(n, hex4(cpu.s[i]), prev && prev.s[i] !== cpu.s[i]));
    set("IP", hex4(cpu.ip), prev && prev.ip !== cpu.ip);
    const lin = cpu.lin(cpu.s[1], cpu.ip), sl = cpu.lin(cpu.s[2], cpu.r[4]);
    this.el.querySelector("#phys").innerHTML = `CS:IP <b>${hex4(cpu.s[1])}:${hex4(cpu.ip)}</b> = ${hex4(cpu.s[1])}0H + ${hex4(cpu.ip)}H = <b>${hex5(lin)}H</b><br>SS:SP <b>${hex4(cpu.s[2])}:${hex4(cpu.r[4])}</b> = <b>${hex5(sl)}H</b>`;
    for (const [n, mask] of FLAGS) {
      const el = this.el.querySelector(`[data-f="${n}"]`), on = !!(cpu.flags & mask);
      el.classList.toggle("on", on);
      el.querySelector("i").textContent = on ? "1" : "0";
      if (prev && !!(prev.f & mask) !== on) flash(el);
    }
    this.el.querySelector("#flagword").textContent = `FLAGS ${hex4(cpu.flags)}H`;
    this.instr(m, trace);
    this.stack(m);
    this.prev = now;
  }

  instr(m, trace) {
    const cpu = m.cpu, box = this.el.querySelector("#instr");
    const read = (a) => m.mem[a];
    const d = disasm(read, cpu.s[1], cpu.ip);
    const mn = d.text.replace(/^(REPN?Z|LOCK) /, "").split(" ")[0];
    const desc = DESC[mn] || DESC[mn.replace(/B$|W$/, "")] || "";
    const sym = this.lab.labelAt ? this.lab.labelAt(cpu.lin(cpu.s[1], cpu.ip)) : "";
    let html = `<h3>Next instruction <span class="spacer"></span><span class="addr">${hex4(cpu.s[1])}:${hex4(cpu.ip)}</span></h3>
      ${sym ? `<div class="bytes">${esc(sym)}:</div>` : ""}
      <div class="dis">${cpu.halted ? "(halted: HLT)" : esc(d.text)}</div>
      <div class="bytes">${d.bytes.map((b) => hex2(b)).join(" ")}</div>
      <div class="what">${esc(desc)}</div>`;
    if (trace && trace.steps && trace.steps.length) {
      html += `<div class="last"><div class="what"><b>Last: ${esc(trace.text)}</b> &middot; ${trace.cycles} clocks = ${fmtTime(trace.cycles / m.clock)}</div><ol>${trace.steps.map((s) => `<li>${s}</li>`).join("")}</ol></div>`;
    }
    box.innerHTML = html;
  }

  stack(m) {
    const cpu = m.cpu, ss = cpu.s[2], sp = cpu.r[4], bp = cpu.r[5];
    this.el.querySelector("#stackAt").textContent = `SS:SP ${hex4(ss)}:${hex4(sp)}`;
    const rows = [];
    for (let k = -4; k <= 14; k += 2) {
      const off = (sp + k) & 0xFFFF, v = cpu.mem[cpu.lin(ss, off)] | (cpu.mem[cpu.lin(ss, off + 1)] << 8);
      const key = `${ss}:${off}`, old = this.prevStack.get(key);
      const marks = [k === 0 ? "SP&rarr;" : "", off === bp ? "BP" : ""].filter(Boolean).join(" ");
      rows.push(`<tr class="${k === 0 ? "top" : ""} ${old != null && old !== v && k >= 0 ? "new" : ""}" style="${k < 0 ? "opacity:.45" : ""}"><td class="m">${marks}</td><td class="o">${hex4(off)}</td><td class="v">${hex4(v)}</td></tr>`);
      this.prevStack.set(key, v);
    }
    if (this.prevStack.size > 400) this.prevStack.clear();
    this.el.querySelector("#stack").innerHTML = rows.join("");
  }
}

export function fmtTime(s) {
  if (s < 1e-3) return `${(s * 1e6).toFixed(s < 1e-5 ? 1 : 0)} µs`;
  if (s < 1) return `${(s * 1e3).toFixed(s < 0.01 ? 2 : 1)} ms`;
  return `${s.toFixed(2)} s`;
}

/** What one instruction did, in steps a student can follow (from the CPU's trace). */
export function explain(m, before, events, text, cycles) {
  const cpu = m.cpu, steps = [];
  const regName = (i) => R16[i];
  for (const e of events) {
    switch (e.k) {
      case "ea": steps.push(`Effective address <code>${esc(e.how)}</code> = ${hexH(e.off)}; physical address = ${e.seg} x 10H + EA = <code>${hex4(e.sv)}0H + ${hex4(e.off)}H = ${hex5(e.a)}H</code>`); break;
      case "r": steps.push(`Read ${e.w === 2 ? "word" : "byte"} <code>${e.w === 2 ? hexH(e.v) : hexH(e.v, 2)}</code> from ${hex5(e.a)}H`); break;
      case "w": steps.push(`Wrote ${e.w === 2 ? "word" : "byte"} <code>${e.w === 2 ? hexH(e.v) : hexH(e.v, 2)}</code> to ${hex5(e.a)}H (it was ${e.w === 2 ? hexH(e.old) : hexH(e.old, 2)})`); break;
      case "alu": {
        const w = e.w === 2 ? 4 : 2, f = (v) => hexH(v, w);
        const sym = { ADD: "+", ADC: "+ CF +", SUB: "-", SBB: "- CF -", CMP: "-", AND: "AND", OR: "OR", XOR: "XOR", TEST: "AND", INC: "+", DEC: "-" }[e.op];
        if (sym) steps.push(`ALU ${e.op}: <code>${f(e.a)} ${sym} ${f(e.b)} = ${f(e.r)}</code>${e.op === "CMP" || e.op === "TEST" ? " (only the flags keep it)" : ""}`);
        else if (["SHL", "SHR", "SAR", "ROL", "ROR", "RCL", "RCR"].includes(e.op)) steps.push(`ALU ${e.op} by ${e.b}: <code>${(e.a >>> 0).toString(2).padStart(w * 4, "0")} &rarr; ${(e.r >>> 0).toString(2).padStart(w * 4, "0")}</code>`);
        else if (e.op === "MUL" || e.op === "IMUL") steps.push(`ALU ${e.op}: <code>${hexH(e.a, w)} x ${hexH(e.b, w)} = ${hexH(e.r, w * 2)}</code>`);
        else if (e.op === "DIV" || e.op === "IDIV") steps.push(`ALU ${e.op}: <code>${hexH(e.a, w * 2)} / ${hexH(e.b, w)}</code> &rarr; quotient ${hexH(e.r & (w === 2 ? 0xFF : 0xFFFF), w)}`);
        else steps.push(`ALU ${e.op}: <code>${f(e.a)} &rarr; ${f(e.r)}</code>`);
        break;
      }
      case "io": steps.push(e.dir === "out" ? `OUT: wrote <code>${hexH(e.v, e.w === 2 ? 4 : 2)}</code> to port <code>${hexH(e.port)}</code>${m.bench && m.bench.has(e.port) ? " (" + esc(portName(m.bench, e.port)) + ")" : ""}` : `IN: read <code>${hexH(e.v, e.w === 2 ? 4 : 2)}</code> from port <code>${hexH(e.port)}</code>${m.bench && m.bench.has(e.port) ? " (" + esc(portName(m.bench, e.port)) + ")" : ""}`); break;
      case "jmp": steps.push(e.taken ? `Jumped: IP = <code>${hexH(e.to)}</code>` : "Condition false: no jump, on to the next instruction"); break;
      case "int": steps.push(`Interrupt ${hexH(e.n, 2)}: pushed FLAGS, CS, IP; IF = TF = 0; CS:IP from the vector at <code>0000:${hex4(e.n * 4)}</code>`); break;
      case "note": steps.push(esc(e.text)); break;
    }
  }
  const after = { r: Array.from(cpu.r), s: Array.from(cpu.s), f: cpu.flags };
  const ch = [];
  for (let i = 0; i < 8; i++) if (before.r[i] !== after.r[i]) ch.push(`${regName(i)} ${hex4(before.r[i])} &rarr; ${hex4(after.r[i])}`);
  for (let i = 0; i < 4; i++) if (before.s[i] !== after.s[i]) ch.push(`${SR[i]} ${hex4(before.s[i])} &rarr; ${hex4(after.s[i])}`);
  if (ch.length) steps.push(`Registers: <code>${ch.join(", ")}</code>`);
  const fl = [];
  for (const [n, mask] of FLAGS) if ((before.f & mask) !== (after.f & mask)) fl.push(`${n}=${after.f & mask ? 1 : 0}`);
  if (fl.length) steps.push(`Flags: <code>${fl.join(" ")}</code>`);
  return { text, steps, cycles };
}

export function portName(bench, port) {
  const m = bench.ports.get(port);
  if (!m) return "";
  const d = m.dev;
  if (d.constructor.name === "PPI8255") return `${d.name} ${["port A", "port B", "port C", "control word"][m.reg]}`;
  if (d.constructor.name === "PIT8253") return `8253 ${["counter 0", "counter 1", "counter 2", "control word"][m.reg]}`;
  if (d.constructor.name === "PIC8259") return `8259 ${m.reg ? "A0=1 (ICW2-4, OCW1)" : "A0=0 (ICW1, OCW2, OCW3)"}`;
  if (d.constructor.name === "KDC8279") return `8279 ${m.reg ? "command/status" : "data"}`;
  if (d.constructor.name === "USART8251") return `8251 ${m.reg ? "control/status" : "data"}`;
  return "";
}

export function describePort(bench, port, v, out) {
  const m = bench.ports.get(port);
  if (!m) return out ? "No device answers at this port" : "No device: reads FFH";
  const name = portName(bench, port);
  if (m.dev.constructor.name === "PPI8255" && m.reg === 3 && out) {
    if (v & 0x80) {
      const io = (b) => (v & b ? "in" : "out");
      return `${name}: mode set ${hexH(v, 2)} = mode ${(v >> 5) & 3}/${(v >> 2) & 1}, A ${io(0x10)}, C upper ${io(0x08)}, B ${io(0x02)}, C lower ${io(0x01)}`;
    }
    return `${name}: bit set/reset: PC${(v >> 1) & 7} = ${v & 1}`;
  }
  if (m.dev.constructor.name === "PIT8253" && m.reg === 3 && out) {
    const sc = v >> 6, rw = (v >> 4) & 3;
    if (sc === 3) return "8254 read-back command";
    return rw === 0 ? `8253: latch counter ${sc}` : `8253: counter ${sc}, ${["", "LSB only", "MSB only", "LSB then MSB"][rw]}, mode ${(v >> 1) & 7}, ${v & 1 ? "BCD" : "binary"}`;
  }
  return `${name}: ${hexH(v, 2)} = ${bin8(v)}`;
}

// ------------------------------------------------------------------------------------------------ the screen
const SCAN = { Escape: 0x01, Backspace: 0x0E, Tab: 0x0F, Enter: 0x1C, " ": 0x39, ArrowUp: 0x48, ArrowDown: 0x50, ArrowLeft: 0x4B, ArrowRight: 0x4D, Home: 0x47, End: 0x4F, PageUp: 0x49, PageDown: 0x51, Insert: 0x52, Delete: 0x53 };
const LETTER_SCAN = "qwertyuiop".split("").map((c, i) => [c, 0x10 + i]).concat("asdfghjkl".split("").map((c, i) => [c, 0x1E + i]), "zxcvbnm".split("").map((c, i) => [c, 0x2C + i]), "1234567890".split("").map((c, i) => [c, 0x02 + i]));
const SCANS = Object.fromEntries(LETTER_SCAN);

export function keyOf(e) {
  if (e.key in SCAN && e.key !== " ") {
    const ascii = { Escape: 27, Backspace: 8, Tab: 9, Enter: 13 }[e.key] ?? 0;
    return { ascii, scan: SCAN[e.key] };
  }
  if (/^F([1-9]|10)$/.test(e.key)) return { ascii: 0, scan: 0x3A + Number(e.key.slice(1)) };
  if (e.key.length === 1) {
    let ch = e.key.charCodeAt(0);
    if (e.ctrlKey && /[a-z]/i.test(e.key)) ch = e.key.toUpperCase().charCodeAt(0) - 64;
    if (ch > 255) return null;
    return { ascii: ch, scan: SCANS[e.key.toLowerCase()] || (e.key === " " ? 0x39 : 0) };
  }
  return null;
}

export class ScreenView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.blink = 0; this.last = "";
    el.innerHTML = `<div class="screenwrap">
        <canvas id="scr" tabindex="0" aria-label="The program's screen: click it, then type"></canvas>
        <div class="screenbar"><span id="scrInfo"></span><span class="wait" id="scrWait" hidden>The program is waiting for a key: click the screen and type</span><span class="spacer"></span>
          <button id="scrCopy" title="Copy the text on the screen">Copy text</button><button id="scrClear" title="Clear the screen">Clear</button></div>
      </div>`;
    this.canvas = el.querySelector("#scr");
    this.g = this.canvas.getContext("2d");
    this.canvas.addEventListener("keydown", (e) => {
      const k = keyOf(e);
      if (!k || e.altKey || (e.ctrlKey && !/^[a-z]$/i.test(e.key))) return;
      e.preventDefault();
      this.lab.keyIn(k.ascii, k.scan);
    });
    this.canvas.addEventListener("paste", (e) => { e.preventDefault(); });
    el.querySelector("#scrCopy").onclick = () => { navigator.clipboard?.writeText(this.lab.machine.screenText()).then(() => toast("Copied the screen's text.")).catch(() => {}); };
    el.querySelector("#scrClear").onclick = () => { this.lab.machine.setMode(this.lab.machine.vmode); this.draw(true); };
    setInterval(() => { this.blink++; this.draw(false, true); }, 400);
  }
  focus() { this.canvas.focus(); }
  waiting(on) { this.el.querySelector("#scrWait").hidden = !on; }
  draw(force = false, blinkOnly = false) {
    const m = this.lab.machine;
    if (!m || this.el.closest("[hidden]")) return;
    if (!force && !m.video && !blinkOnly) return;
    if (blinkOnly && m.vmode === 0x13) return;
    m.video = false;
    const c = this.canvas, g = this.g;
    if (m.vmode === 0x13) {
      if (c.width !== 320) { c.width = 320; c.height = 200; c.style.width = "640px"; }
      const img = g.createImageData(320, 200), d = img.data, pal = m.palette;
      for (let k = 0; k < 64000; k++) { const p = pal[m.mem[0xA0000 + k]]; d[k * 4] = p[0]; d[k * 4 + 1] = p[1]; d[k * 4 + 2] = p[2]; d[k * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
      this.el.querySelector("#scrInfo").textContent = "Mode 13H: 320 x 200, 256 colours";
      return;
    }
    const cols = m.cols, cw = cols === 40 ? 18 : 9, ch = 18;
    if (c.width !== cols * cw) { c.width = cols * cw; c.height = 25 * ch; c.style.width = ""; }
    g.font = `${cols === 40 ? "bold 16px" : "15px"} "Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace`;
    g.textBaseline = "middle"; g.textAlign = "center";
    const on = this.blink % 2 === 0;
    for (let y = 0; y < 25; y++) {
      for (let x = 0; x < cols; x++) {
        const a = 0xB8000 + (y * cols + x) * 2, code = m.mem[a], attr = m.mem[a + 1];
        const bg = PALETTE[(attr >> 4) & 7], fg = PALETTE[attr & 15];
        g.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
        g.fillRect(x * cw, y * ch, cw, ch);
        if (code && code !== 32 && !((attr & 0x80) && !on)) {
          g.fillStyle = `rgb(${fg[0]},${fg[1]},${fg[2]})`;
          g.fillText(CP437[code] || "?", x * cw + cw / 2, y * ch + ch / 2 + 1);
        }
      }
    }
    if (on && this.lab.running && document.activeElement === c || on && !this.lab.running) {
      const fg = PALETTE[m.mem[0xB8000 + (m.curY * cols + m.curX) * 2 + 1] & 15] || [200, 200, 200];
      g.fillStyle = `rgb(${fg[0]},${fg[1]},${fg[2]})`;
      g.fillRect(m.curX * cw + 1, m.curY * ch + ch - 4, cw - 2, 2);
    }
    this.el.querySelector("#scrInfo").textContent = `Mode ${hex2(m.vmode)}H: ${cols} x 25 text · cursor row ${m.curY}, column ${m.curX}${m.printer ? " · printer: " + m.printer.length + " characters" : ""}`;
  }
}

// ------------------------------------------------------------------------------------------------ memory
export class MemoryView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.prev = new Map(); this.wseen = 0; this.base = null; this.bars = true;
    el.innerHTML = `<div class="memwrap">
        <h4>Variables <span class="spacer"></span><label style="text-transform:none;letter-spacing:0;font-weight:400;display:flex;gap:4px;align-items:center"><input type="checkbox" id="memBars" checked> byte arrays as bars</label></h4>
        <div class="vars" id="vars"></div>
        <h4>Memory</h4>
        <div class="hexbar">Address <input id="memAt" value="DS:0000" spellcheck="false" title="DS:0000, CS:IP, 0080:0010, 1200 (in segment 0000) or 01200H (physical)">
          <button class="btn btn-sm" data-go="DS:0000">DS</button><button class="btn btn-sm" data-go="CS:IP">CS:IP</button><button class="btn btn-sm" data-go="SS:SP">SS:SP</button><button class="btn btn-sm" data-go="ES:DI">ES:DI</button><button class="btn btn-sm" data-go="0000:1000">0000:1000</button><button class="btn btn-sm" data-go="B800:0000">Screen</button></div>
        <table class="hex" id="hex"></table>
        <div id="files"></div>
      </div>`;
    el.querySelector("#memBars").onchange = (e) => { this.bars = e.target.checked; this.update(true); };
    el.querySelector("#memAt").addEventListener("change", () => this.update(true));
    el.querySelector("#memAt").addEventListener("keydown", (e) => { if (e.key === "Enter") this.update(true); });
    el.addEventListener("click", async (e) => {
      const go = e.target.closest("[data-go]");
      if (go) { el.querySelector("#memAt").value = go.dataset.go; this.update(true); return; }
      const td = e.target.closest("td[data-a]");
      if (td && this.lab.canEdit()) {
        const a = Number(td.dataset.a), m = this.lab.machine;
        const v = await prompt(`New byte at ${hex5(a)}H`, hex2(m.mem[a]), "Hexadecimal, 00-FF");
        if (v == null) return;
        const n = parseInt(String(v).trim().replace(/h$/i, ""), 16);
        if (Number.isNaN(n) || n < 0 || n > 255) { toast("That is not a byte (00-FF).", "bad"); return; }
        m.mem[a] = n;
        this.lab.refresh();
      }
      const f = e.target.closest("[data-file]");
      if (f) this.lab.openDiskFile(f.dataset.file);
    });
  }
  where(text) {
    const m = this.lab.machine, cpu = m.cpu, t = text.trim().toUpperCase();
    const segOf = (s) => (SR.includes(s) ? cpu.s[SR.indexOf(s)] : parseInt(s.replace(/H$/, ""), 16));
    const offOf = (s) => (R16.includes(s) ? cpu.r[R16.indexOf(s)] : s === "IP" ? cpu.ip : parseInt(s.replace(/H$/, ""), 16));
    let mm;
    if ((mm = /^([A-Z0-9]+):([A-Z0-9]+)$/.exec(t))) { const s = segOf(mm[1]), o = offOf(mm[2]); if (!Number.isNaN(s) && !Number.isNaN(o)) return ((s << 4) + o) & 0xFFFFF; }
    if (/^[0-9A-F]{5}H?$/.test(t)) return parseInt(t.replace(/H$/, ""), 16) & 0xFFFFF;
    if (/^[0-9A-F]{1,4}H?$/.test(t)) return parseInt(t.replace(/H$/, ""), 16);
    const sym = this.lab.symbolAddress ? this.lab.symbolAddress(t) : null;
    return sym ?? 0;
  }
  update(force = false) {
    const m = this.lab.machine;
    if (!m || this.el.closest("[hidden]")) return;
    const cpu = m.cpu;
    // bytes written since the last look
    const fresh = new Set();
    const n = Math.min(cpu.wcount - this.wseen, 4096);
    for (let k = cpu.wcount - n; k < cpu.wcount; k++) fresh.add(cpu.wlog[k & 4095]);
    this.wseen = cpu.wcount;
    this.vars(m, fresh);
    const at = this.where(this.el.querySelector("#memAt").value) & 0xFFFF0;
    const ip = cpu.lin(cpu.s[1], cpu.ip), sp = cpu.lin(cpu.s[2], cpu.r[4]);
    let html = `<tr><td class="a"></td>${[...Array(16).keys()].map((k) => `<td class="a">${k.toString(16).toUpperCase()}</td>`).join("")}<td></td></tr>`;
    for (let row = 0; row < 16; row++) {
      const base = (at + row * 16) & 0xFFFFF;
      let cells = "", asc = "";
      for (let k = 0; k < 16; k++) {
        const a = (base + k) & 0xFFFFF, v = m.mem[a];
        const cls = [a === ip ? "ip" : "", a === sp || a === sp + 1 ? "sp" : "", fresh.has(a) ? "wr" : ""].filter(Boolean).join(" ");
        cells += `<td data-a="${a}" class="${cls}" title="${hex5(a)}H = ${v} = ${bin8(v)}">${hex2(v)}</td>`;
        asc += v >= 32 && v < 127 ? String.fromCharCode(v) : ".";
      }
      html += `<tr><td class="a">${hex5(base)}</td>${cells}<td class="asc">${esc(asc)}</td></tr>`;
    }
    this.el.querySelector("#hex").innerHTML = html;
    const files = [...m.disk.keys()];
    this.el.querySelector("#files").innerHTML = files.length ? `<h4>Files the program made (on its disk in memory)</h4><div class="files">${files.map((f) => `<button class="btn btn-sm" data-file="${esc(f)}">${esc(f)} (${m.disk.get(f).length} bytes)</button>`).join("")}</div>` : "";
  }
  vars(m, fresh) {
    const box = this.el.querySelector("#vars");
    const list = this.lab.variables ? this.lab.variables() : [];
    if (!list.length) { box.innerHTML = `<p class="intro">The program's variables (DB, DW, DD) appear here once it is assembled.</p>`; return; }
    const out = [];
    for (const v of list.slice(0, 40)) {
      const unit = v.type, count = Math.min(v.lengthof || 1, unit === 1 ? 64 : 32), a0 = v.addr;
      const bytes = [];
      for (let k = 0; k < count * unit; k++) bytes.push(m.mem[(a0 + k) & 0xFFFFF]);
      const str = unit === 1 && count > 1 && bytes.every((b, k) => (b >= 32 && b < 127) || ((b === 0x24 || b === 0 || b === 13 || b === 10) && k >= 1));
      let cells = "";
      if (this.bars && unit === 1 && !str && count >= 3 && count <= 40) {
        cells = `<div class="bars">${bytes.map((b, k) => `<div class="${fresh.has((a0 + k) & 0xFFFFF) ? "chg" : ""}" style="height:${Math.max(2, (b / 255) * 66)}px" title="[${k}] = ${hex2(b)}H = ${b}"><span>${hex2(b)}</span></div>`).join("")}</div>`;
      }
      const items = [];
      for (let k = 0; k < count; k++) {
        const a = (a0 + k * unit) & 0xFFFFF;
        let val = 0;
        for (let b = unit - 1; b >= 0; b--) val = val * 256 + m.mem[(a + b) & 0xFFFFF];
        const changed = [...Array(unit).keys()].some((b) => fresh.has((a + b) & 0xFFFFF));
        const txt = unit === 1 ? (str ? esc(bytes[k] >= 32 && bytes[k] < 127 ? String.fromCharCode(bytes[k]) : bytes[k] === 0x24 ? "$" : bytes[k] === 13 ? "\\r" : bytes[k] === 10 ? "\\n" : "\\0") : hex2(val)) : val.toString(16).toUpperCase().padStart(unit * 2, "0");
        items.push(`<span class="cell ${unit > 1 ? "w" : ""} ${str ? "str" : ""} ${changed ? "chg" : ""}" title="${v.name}${count > 1 ? `[${k * unit}]` : ""} at ${hex5(a)}H = ${val}${unit === 1 ? ` = ${bin8(val)}` : ""}">${txt}${count > 1 && !str ? `<small>${k}</small>` : ""}</span>`);
      }
      out.push(`<div class="var"><div class="vn">${esc(v.name)}<small>${["", "DB", "DW", "", "DD"][unit] || unit + " bytes"} &middot; ${hex4(v.seg)}:${hex4(v.off)}</small></div><div style="flex:1;min-width:0">${cells}<div class="cells">${items.join("")}${(v.lengthof || 1) > count ? `<span class="cell">&hellip;${v.lengthof - count} more</span>` : ""}</div></div></div>`);
    }
    box.innerHTML = out.join("");
  }
}

// ------------------------------------------------------------------------------------------------ the I/O log
export class IoView {
  constructor(el, lab) { this.el = el; this.lab = lab; this.seen = -1; el.innerHTML = `<div class="iolog"><p class="intro" id="ioIntro">Every IN and OUT of the program, newest first.</p><table id="ioTable"></table></div>`; }
  update() {
    const m = this.lab.machine;
    if (!m || !m.bench || this.el.closest("[hidden]")) return;
    const io = m.bench.io;
    const key = io.length ? io.length + ":" + io[io.length - 1].t : "0";
    if (key === this.seen) return;
    this.seen = key;
    const rows = io.slice(-200).reverse().map((e) => `<tr class="${e.out ? "out" : "in"}"><td>${fmtTime(e.t / 1e6)}</td><td class="k">${e.out ? "OUT" : "IN"}</td><td>${hexH(e.port)}</td><td>${hexH(e.v, 2)}</td><td>${bin8(e.v)}</td><td class="d">${esc(describePort(m.bench, e.port, e.v, e.out))}</td></tr>`);
    this.el.querySelector("#ioTable").innerHTML = rows.length ? `<tr><th>Time</th><th></th><th>Port</th><th>Value</th><th>Bits</th><th>What</th></tr>${rows.join("")}` : "";
    this.el.querySelector("#ioIntro").textContent = rows.length ? `Every IN and OUT of the program, newest first (${io.length}).` : "No IN or OUT yet. The boards' ports are under I/O port addresses in the menu.";
  }
}
