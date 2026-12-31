// The single-cycle datapath of the textbooks, with the instruction that comes next in it: the parts and wires that it uses,
// and the values on them.
import { alu, hex } from "./decode.js";

const BLOCKS = [   // id, x, y, width, height, lines of text
  ["pc", 18, 206, 44, 52, "PC"], ["add4", 112, 62, 46, 46, "+4"], ["imem", 104, 176, 96, 112, "Instruction|memory"], ["ctrl", 262, 22, 96, 60, "Control"],
  ["regs", 282, 168, 124, 136, "Registers"], ["imm", 292, 342, 104, 38, "Immediate"], ["mux1", 462, 238, 22, 76, "M|U|X"], ["dmem", 654, 186, 112, 122, "Data|memory"],
  ["mux2", 818, 206, 22, 92, "M|U|X"], ["addb", 524, 62, 52, 46, "+"], ["mux3", 664, 44, 22, 76, "M|U|X"],
];
const WIRES = {     // id: [path, where its value stands (x, y, anchor)]
  pc: ["M62 232H104", 64, 224], pc4in: ["M80 232V85H112", 0, 0], pc4: ["M158 85H470V74H524M470 74V56H664", 168, 79], instr: ["M200 232H232", 0, 0], op: ["M232 232V52H262", 0, 0],
  rs: ["M232 200H282", 236, 194], rt: ["M232 226H282", 236, 220], rd: ["M232 252H282", 236, 246], immIn: ["M232 232V361H292", 238, 355], a: ["M406 200H520", 412, 194], b1: ["M406 252H462", 412, 246],
  immOut: ["M396 361H440V298H462", 402, 355], b2: ["M484 276H520", 0, 0], store: ["M430 252V330H640V282H654", 520, 344], result: ["M592 232H654", 596, 226], skip: ["M622 232V346H800V282H818", 660, 360],
  data: ["M766 232H818", 768, 226], back: ["M840 252H868V404H262V286H282", 520, 398], immB: ["M440 361V98H524", 0, 0], target: ["M576 85H664", 580, 79], next: ["M686 82H880V12H40V206", 700, 26], zero: ["M560 186V140H675V120", 566, 158],
};
const SVG = "http://www.w3.org/2000/svg";
const make = (tag, attrs, text) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };

export class Datapath {
  constructor(root) {
    const svg = make("svg", { viewBox: "0 0 890 418", class: "dp", role: "img", "aria-label": "Datapath of the processor" });
    this.wires = {};
    for (const [id, [path]] of Object.entries(WIRES)) svg.append(this.wires[id] = make("path", { d: path, class: "wire" }));
    this.blocks = {};
    for (const [id, x, y, w, h, text] of BLOCKS) {
      const g = make("g", { class: "blk" }), lines = text.split("|");
      g.append(make("rect", { x, y, width: w, height: h, rx: id === "ctrl" ? 28 : 5 }));
      lines.forEach((l, i) => g.append(make("text", { x: x + w / 2, y: y + h / 2 + 4 + (i - (lines.length - 1) / 2) * 14, "text-anchor": "middle" }, l)));
      svg.append(this.blocks[id] = g);
    }
    const g = make("g", { class: "blk" });
    g.append(make("path", { d: "M520 176 592 206V262L520 292V246L534 234 520 222Z" }), make("text", { x: 562, y: 238, "text-anchor": "middle" }, "ALU"));
    svg.append(this.blocks.alu = g);
    this.op = make("text", { x: 556, y: 312, class: "val", "text-anchor": "middle" });
    svg.append(this.op);
    this.values = {};
    for (const [id, [, x, y]] of Object.entries(WIRES)) if (x) svg.append(this.values[id] = make("text", { x, y, class: "val" }));
    this.signals = document.createElement("div");
    this.signals.className = "signals";
    root.append(svg, this.signals);
  }

  /** d: decode() of the next instruction; regs: the registers (BigInt); names; read(address, bytes) -> BigInt from memory */
  show({ d, pc, regs, names, wide, read }) {
    const on = new Set(["pc", "pc4in", "instr", "op"]), v = {}, used = new Set(["pc", "imem", "add4", "ctrl", "mux3"]), W = wide ? 64 : 32;
    const short = (x) => { const s = BigInt.asIntN(W, x); return s > -100000n && s < 100000n ? String(s) : "0x" + x.toString(16); };
    const [r1, r2] = d.reads, a = r1 !== undefined ? regs[r1] : 0n, b = r2 !== undefined ? regs[r2] : 0n, imm = d.imm === null || d.imm === undefined ? null : BigInt.asUintN(W, BigInt(d.imm));
    v.pc = hex(pc).replace(/^0x00/, "0x");
    v.pc4 = hex(pc + 4).replace(/^0x00/, "0x");
    let next = pc + 4, result = null, wrote = null, taken = false;
    if (r1 !== undefined && d.kind !== "system") { on.add("rs"); used.add("regs"); v.rs = names[r1]; }
    if (r2 !== undefined && d.kind !== "system") { on.add("rt"); used.add("regs"); v.rt = names[r2]; }
    if (d.kind === "alu" || d.kind === "alui" || d.kind === "load" || d.kind === "store" || d.kind === "branch") {
      const second = d.kind === "alu" && d.imm === null ? b : d.kind === "branch" ? b : imm ?? b, from = /pc$/.test(d.alu || "") ? BigInt.asUintN(W, BigInt(pc)) : a;
      used.add("alu").add("mux1");
      if (r1 !== undefined) { on.add("a"); v.a = short(a); }
      if (d.kind === "branch" || (d.kind === "alu" && d.imm === null)) { if (r2 !== undefined) { on.add("b1"); v.b1 = short(b); } on.add("b2"); } else { on.add("immIn").add("immOut").add("b2"); used.add("imm"); v.immOut = short(imm); }
      result = alu(d.alu, from, second, W);
      on.add("result");
      if (result !== null) v.result = short(result);
      this.op.textContent = d.alu;
      if (d.kind === "load") {
        on.add("data"); used.add("dmem").add("mux2");
        wrote = result === null ? null : read(Number(BigInt.asIntN(32, result)));
        if (wrote !== null) v.data = short(wrote);
      } else if (d.kind === "store") { on.add("store"); used.add("dmem"); v.store = short(b); } else if (d.kind !== "branch") { on.add("skip"); used.add("mux2"); wrote = result; }
    } else this.op.textContent = "";
    if (d.kind === "branch") {
      on.add("immIn").add("immB").add("zero"); used.add("addb").add("imm");
      taken = d.isTaken;
      v.zero = taken ? "taken" : "not taken";
      if (taken) { on.add("target").add("pc4"); next = d.target; v.target = hex(next).replace(/^0x00/, "0x"); }
    }
    if (d.kind === "jump" || d.kind === "link") {
      taken = true;
      next = d.target ?? Number(BigInt.asIntN(32, a + (imm ?? 0n)));
      on.add("target"); used.add("addb");
      if (d.target !== undefined) { on.add("immIn").add("immB"); used.add("imm"); } else { on.add("a"); v.a = short(a); }
      v.target = hex(next).replace(/^0x00/, "0x");
      if (d.kind === "link" || d.writes) { wrote = BigInt(pc + 4 >>> 0); used.add("mux2"); }
    }
    if (d.writes && d.kind !== "system") { on.add("rd").add("back"); used.add("regs"); v.rd = names[d.writes]; if (wrote !== null) v.back = short(wrote); }
    if (!taken) on.add("pc4");
    on.add("next");
    v.next = hex(next).replace(/^0x00/, "0x");
    for (const [id, p] of Object.entries(this.wires)) p.classList.toggle("on", on.has(id));
    for (const [id, g] of Object.entries(this.blocks)) g.classList.toggle("on", used.has(id));
    for (const [id, t] of Object.entries(this.values)) t.textContent = on.has(id) ? v[id] || "" : "";
    const S = { RegWrite: !!d.writes, ALUSrc: ["alui", "load", "store"].includes(d.kind), MemRead: d.kind === "load", MemWrite: d.kind === "store", MemtoReg: d.kind === "load", Branch: d.kind === "branch", Jump: d.kind === "jump" || d.kind === "link" };
    this.signals.replaceChildren(...Object.entries(S).map(([k, x]) => { const s = document.createElement("span"); s.className = x ? "on" : ""; s.textContent = `${k} ${x ? 1 : 0}`; return s; }), Object.assign(document.createElement("span"), { textContent: `ALU: ${d.alu || "not used"}` }));
  }
}
