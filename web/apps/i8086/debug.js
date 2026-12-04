// FoCT Virtual Labs - 8086 Microprocessor Lab: DEBUG's commands on the simulated 8086, as many lab manuals use them.
// R (registers), D (dump), E (enter bytes), U (unassemble), A (assemble), T (trace), P (proceed), G (go), F (fill),
// M (move), H (hex sum and difference), I and O (ports), S (search). Numbers are hexadecimal, as in DEBUG.
import { R16, SR, CF, PF, AF, ZF, SF, IF, DF, OF, hex2, hex4 } from "./cpu.js";
import { disasm } from "./disasm.js";
import { assemble } from "./asm.js";

const HELP = `Commands (numbers are hexadecimal, as in DEBUG):
  R [reg [value]]       registers, or change one (R AX 1234)
  D [addr] [L n]        dump memory (D DS:0000, D 1200 L 20)
  E addr bytes|'text'   enter bytes (E 1200 05 23 7A 'AB')
  U [addr] [L n]        unassemble
  A [addr]              assemble instructions, one a line; an empty line ends
  T [=addr] [n]         trace n instructions      P [n]   proceed over CALL / INT / LOOP
  G [=addr] [bp ...]    go (to the end, or to a breakpoint address)
  F addr L n byte...    fill            M addr L n dest   move
  S addr L n bytes      search          H a b   hex sum and difference
  I port                input a byte    O port byte   output a byte
Addresses: offset (in the command's usual segment), or seg:offset with a number or DS, CS, SS, ES.`;

export class DebugView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.hist = []; this.hpos = 0; this.asmAt = null; this.dAt = null; this.uAt = null;
    el.innerHTML = `<div class="console"><pre id="dbgOut"></pre><form id="dbgForm"><span id="dbgPrompt">-</span><input id="dbgIn" autocomplete="off" spellcheck="false" aria-label="DEBUG command"></form></div>`;
    this.out = el.querySelector("#dbgOut");
    this.input = el.querySelector("#dbgIn");
    this.print("DEBUG on the simulated 8086. Type ? for the commands.\n");
    el.querySelector("#dbgForm").onsubmit = (e) => {
      e.preventDefault();
      const line = this.input.value;
      this.input.value = "";
      if (line.trim()) { this.hist.push(line); this.hpos = this.hist.length; }
      this.print((this.asmAt ? `${hex4(this.asmAt.seg)}:${hex4(this.asmAt.off)} ` : "-") + line + "\n");
      try { this.command(line); } catch (err) { this.print(`  ^ Error: ${err.message || err}\n`); }
      el.querySelector("#dbgPrompt").textContent = this.asmAt ? `${hex4(this.asmAt.seg)}:${hex4(this.asmAt.off)}` : "-";
      this.lab.refresh();
    };
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" && this.hpos > 0) { this.input.value = this.hist[--this.hpos]; e.preventDefault(); }
      if (e.key === "ArrowDown") { this.hpos = Math.min(this.hist.length, this.hpos + 1); this.input.value = this.hist[this.hpos] || ""; e.preventDefault(); }
    });
  }
  focus() { setTimeout(() => this.input.focus(), 0); }
  print(s) { this.out.textContent += s; if (this.out.textContent.length > 60000) this.out.textContent = this.out.textContent.slice(-40000); this.out.scrollTop = this.out.scrollHeight; }
  get m() { return this.lab.machine; }

  addr(text, defSeg) {
    const cpu = this.m.cpu;
    const t = text.trim().toUpperCase();
    const num = (s) => { if (!/^[0-9A-F]{1,5}$/.test(s)) throw new Error(`${s} is not a hexadecimal number`); return parseInt(s, 16); };
    const m = /^([A-Z0-9]+):([0-9A-F]+)$/.exec(t);
    if (m) return { seg: SR.includes(m[1]) ? cpu.s[SR.indexOf(m[1])] : num(m[1]) & 0xFFFF, off: num(m[2]) & 0xFFFF };
    return { seg: defSeg, off: num(t) & 0xFFFF };
  }
  lin(a) { return ((a.seg << 4) + a.off) & 0xFFFFF; }
  regs() {
    const c = this.m.cpu, r = c.r, s = c.s, f = c.flags;
    const fl = [[OF, "OV", "NV"], [DF, "DN", "UP"], [IF, "EI", "DI"], [SF, "NG", "PL"], [ZF, "ZR", "NZ"], [AF, "AC", "NA"], [PF, "PE", "PO"], [CF, "CY", "NC"]].map(([m, a, b]) => (f & m ? a : b)).join(" ");
    const d = disasm((a) => this.m.mem[a], s[1], c.ip);
    return `AX=${hex4(r[0])}  BX=${hex4(r[3])}  CX=${hex4(r[1])}  DX=${hex4(r[2])}  SP=${hex4(r[4])}  BP=${hex4(r[5])}  SI=${hex4(r[6])}  DI=${hex4(r[7])}\n` +
      `DS=${hex4(s[3])}  ES=${hex4(s[0])}  SS=${hex4(s[2])}  CS=${hex4(s[1])}  IP=${hex4(c.ip)}   ${fl}\n` +
      `${hex4(s[1])}:${hex4(c.ip)} ${d.bytes.map(hex2).join("").padEnd(14)}${d.text}\n`;
  }
  range(args, defSeg, defLen) {
    const a = args[0] ? this.addr(args[0], defSeg) : null;
    let len = defLen;
    const li = args.findIndex((x) => /^L/i.test(x));
    if (li >= 0) len = parseInt(args[li].slice(1) || args[li + 1], 16);
    else if (args[1] && /^[0-9A-F]+$/i.test(args[1])) len = (parseInt(args[1], 16) - a.off + 1) & 0xFFFF;
    if (!(len > 0)) throw new Error("bad length");
    return { a, len };
  }

  command(line) {
    const m = this.m, cpu = m.cpu;
    if (this.asmAt) {
      if (!line.trim()) { this.asmAt = null; return; }
      const r = assemble(`        .RADIX 16\n        ORG ${hex4(this.asmAt.off)}H\n${line}`);
      if (!r.ok) throw new Error(r.errors[0].message);
      const at = this.asmAt.off;
      let n = 0;
      for (const k of r.sparse) { if (k >= at) { m.mem[this.lin({ seg: this.asmAt.seg, off: k })] = r.image[k]; n = Math.max(n, k - at + 1); } }
      this.asmAt = { seg: this.asmAt.seg, off: (at + n) & 0xFFFF };
      return;
    }
    const t = line.trim();
    if (!t) return;
    const c = t[0].toUpperCase(), rest = t.slice(1).trim();
    const args = rest.split(/[\s,]+/).filter(Boolean);
    if (c !== "?" && c !== "R" && c !== "D" && c !== "U" && c !== "H" && this.lab.running) throw new Error("pause the program first");
    switch (c) {
      case "?": this.print(HELP + "\n"); return;
      case "R": {
        if (!args.length) { this.print(this.regs()); return; }
        const name = args[0].toUpperCase();
        if (name === "F") { this.print(this.regs().split("\n")[1].replace(/^.*IP=\w{4}\s+/, "") + "\n"); return; }
        if (cpu.get(name) === undefined) throw new Error(`no register ${name}`);
        if (args[1] == null) { this.print(`${name} ${hex4(cpu.get(name))}\n`); return; }
        cpu.set(name, parseInt(args[1], 16) & 0xFFFF);
        return;
      }
      case "D": {
        const { a, len } = args.length ? this.range(args, cpu.s[3], 128) : { a: this.dAt || { seg: cpu.s[3], off: 0 }, len: 128 };
        let off = a.off;
        const end = a.off + len;
        while (off < end) {
          const row = off & 0xFFF0;
          let hexs = "", asc = "";
          for (let k = 0; k < 16; k++) {
            const o = row + k;
            if (o < off || o >= end) { hexs += "   "; asc += " "; continue; }
            const v = m.mem[this.lin({ seg: a.seg, off: o })];
            hexs += hex2(v) + (k === 7 ? "-" : " ");
            asc += v >= 32 && v < 127 ? String.fromCharCode(v) : ".";
          }
          this.print(`${hex4(a.seg)}:${hex4(row)}  ${hexs}  ${asc}\n`);
          off = row + 16;
        }
        this.dAt = { seg: a.seg, off: end & 0xFFFF };
        return;
      }
      case "E": {
        if (!args.length) throw new Error("E needs an address");
        const a = this.addr(args[0], cpu.s[3]);
        const bytes = [];
        const list = rest.slice(rest.indexOf(args[0]) + args[0].length);
        for (const mm of list.matchAll(/'([^']*)'|"([^"]*)"|([0-9A-Fa-f]{1,2})\b/g)) {
          if (mm[3] != null) bytes.push(parseInt(mm[3], 16));
          else for (const ch of mm[1] ?? mm[2]) bytes.push(ch.charCodeAt(0) & 0xFF);
        }
        if (!bytes.length) { this.print(`${hex4(a.seg)}:${hex4(a.off)}  ${hex2(m.mem[this.lin(a)])}\n`); return; }
        bytes.forEach((b, k) => { m.mem[this.lin({ seg: a.seg, off: a.off + k })] = b; });
        return;
      }
      case "U": {
        const { a, len } = args.length ? this.range(args, cpu.s[1], 32) : { a: this.uAt || { seg: cpu.s[1], off: cpu.ip }, len: 32 };
        let off = a.off;
        while (((off - a.off) & 0xFFFF) < len) {
          const d = disasm((x) => m.mem[x], a.seg, off);
          this.print(`${hex4(a.seg)}:${hex4(off)} ${d.bytes.map(hex2).join("").padEnd(14)}${d.text}\n`);
          off = (off + d.len) & 0xFFFF;
        }
        this.uAt = { seg: a.seg, off };
        return;
      }
      case "A": {
        const a = args.length ? this.addr(args[0], cpu.s[1]) : { seg: cpu.s[1], off: cpu.ip };
        this.asmAt = a;
        this.print("Type an instruction a line (numbers are hexadecimal); an empty line ends.\n");
        return;
      }
      case "T": case "P": {
        let n = 1;
        for (const x of args) { if (x.startsWith("=")) { const a = this.addr(x.slice(1), cpu.s[1]); cpu.s[1] = a.seg; cpu.ip = a.off; } else n = parseInt(x, 16) || 1; }
        for (let k = 0; k < Math.min(n, 200); k++) {
          let s;
          const d = disasm((x) => m.mem[x], cpu.s[1], cpu.ip);
          if (c === "P" && /^(CALL|INT|LOOP|REP)/.test(d.text)) {
            const target = cpu.lin(cpu.s[1], (cpu.ip + d.len) & 0xFFFF);
            s = m.run(5e7, new Set([target]), true);
            if (s.reason === "budget") s = { reason: "budget", text: "still running after 50 million clocks" };
          } else s = m.step();
          this.print(this.regs() + "\n");
          if (s.reason !== "step" && s.reason !== "break") { this.print(`${s.text || s.reason}\n`); break; }
        }
        return;
      }
      case "G": {
        const bps = new Set();
        for (const x of args) { if (x.startsWith("=")) { const a = this.addr(x.slice(1), cpu.s[1]); cpu.s[1] = a.seg; cpu.ip = a.off; } else bps.add(this.lin(this.addr(x, cpu.s[1]))); }
        const s = m.run(2e8, bps, true);
        if (s.reason === "break") this.print(this.regs());
        else if (s.reason === "budget") this.print("Stopped after 200 million clocks (40 s of a 5 MHz 8086).\n" + this.regs());
        else if (s.reason === "input") this.print("The program waits for the keyboard: use the Screen view, or Run.\n");
        else this.print(`${s.text || s.reason}\n`);
        return;
      }
      case "F": {
        const { a, len } = this.range(args, cpu.s[3], 0);
        const li = args.findIndex((x) => /^L/i.test(x));
        const list = args.slice(li >= 0 ? (args[li].length > 1 ? li + 1 : li + 2) : 2).map((x) => parseInt(x, 16) & 0xFF);
        if (!list.length) throw new Error("F needs bytes to fill with");
        for (let k = 0; k < len; k++) m.mem[this.lin({ seg: a.seg, off: a.off + k })] = list[k % list.length];
        return;
      }
      case "M": {
        const { a, len } = this.range(args, cpu.s[3], 0);
        const dst = this.addr(args[args.length - 1], cpu.s[3]);
        const tmp = [];
        for (let k = 0; k < len; k++) tmp.push(m.mem[this.lin({ seg: a.seg, off: a.off + k })]);
        tmp.forEach((b, k) => { m.mem[this.lin({ seg: dst.seg, off: dst.off + k })] = b; });
        return;
      }
      case "S": {
        const { a, len } = this.range(args, cpu.s[3], 0);
        const li = args.findIndex((x) => /^L/i.test(x));
        const list = args.slice(li >= 0 ? (args[li].length > 1 ? li + 1 : li + 2) : 2).map((x) => parseInt(x, 16) & 0xFF);
        for (let k = 0; k + list.length <= len; k++) if (list.every((b, i) => m.mem[this.lin({ seg: a.seg, off: a.off + k + i })] === b)) this.print(`${hex4(a.seg)}:${hex4(a.off + k)}\n`);
        return;
      }
      case "H": {
        const [x, y] = args.map((v) => parseInt(v, 16));
        if (Number.isNaN(x) || Number.isNaN(y)) throw new Error("H needs two hexadecimal numbers");
        this.print(`${hex4(x + y)}  ${hex4(x - y)}\n`);
        return;
      }
      case "I": { const p = parseInt(args[0], 16); this.print(hex2(m.portIn(p & 0xFFFF, 0)) + "\n"); return; }
      case "O": { const p = parseInt(args[0], 16), v = parseInt(args[1], 16); m.portOut(p & 0xFFFF, v & 0xFF, 0); return; }
      case "Q": this.print("This is the simulator's DEBUG: there is nothing to quit. The DOS machine has the real DEBUG.\n"); return;
      case "N": case "L": case "W": this.print("Files: use the DOS machine's DEBUG (N, L and W read and write its disk).\n"); return;
    }
    throw new Error(`unknown command ${c} (? lists them)`);
  }
}
