// FoCT Virtual Labs - 8086 Microprocessor Lab: "Inside the 8086". The block diagram of the 8086 (the BIU with the
// segment registers, IP, the address adder and the 6-byte instruction queue; the EU with the decoder, the general
// registers, the ALU and the flags; memory and I/O outside), and each instruction shown as it goes through it: fetch,
// decode, the effective and physical address, the memory or port access, the ALU, the write back and the flags.
import { R16, SR, FLAGS, hex2, hex4, hex5 } from "./cpu.js";
import { escapeHtml } from "/assets/js/foct.js";

const esc = escapeHtml;
const PHASES = ["Fetch", "Decode", "Address", "Memory / port", "ALU", "Write back", "Flags", "Next"];

export class InsideView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.timer = 0; this.trace = null;
    const reg = (id, x, y, w, label) => `<g id="d-${id}"><rect class="blk" x="${x}" y="${y}" width="${w}" height="34" rx="7"/><text class="lab" x="${x + 8}" y="${y + 14}">${label}</text><text class="val" x="${x + w - 8}" y="${y + 26}" text-anchor="end" id="v-${id}">0000</text></g>`;
    el.innerHTML = `<div class="inside">
      <div class="phases" id="phases">${PHASES.map((p, k) => `<span data-p="${k}">${p}</span>`).join("")}</div>
      <div class="phasetext" id="phasetext">Step through a program (F8) to see each instruction go through the 8086.</div>
      <svg viewBox="0 0 900 440" role="img" aria-label="The 8086's bus interface unit and execution unit">
        <rect class="unit" x="10" y="10" width="640" height="168"/><text class="unitlab" x="24" y="32">BIU: BUS INTERFACE UNIT</text>
        <rect class="unit" x="10" y="196" width="640" height="236"/><text class="unitlab" x="24" y="218">EU: EXECUTION UNIT</text>
        ${reg("CS", 24, 44, 108, "CS")}${reg("DS", 24, 84, 108, "DS")}${reg("SS", 140, 44, 108, "SS")}${reg("ES", 140, 84, 108, "ES")}${reg("IP", 256, 44, 108, "IP")}
        <g id="d-ADD"><circle class="blk" cx="420" cy="78" r="30"/><text class="val" x="420" y="84" text-anchor="middle" font-size="20">&Sigma;</text><text class="small" x="420" y="124" text-anchor="middle">seg x 10H + offset</text></g>
        <g id="d-PHYS"><rect class="blk" x="470" y="58" width="104" height="40" rx="7"/><text class="lab" x="478" y="72">20-bit address</text><text class="val" x="566" y="90" text-anchor="end" id="v-PHYS">00000</text></g>
        <g id="d-BUSC"><rect class="blk" x="588" y="44" width="52" height="68" rx="7"/><text class="lab" x="614" y="70" text-anchor="middle">Bus</text><text class="lab" x="614" y="84" text-anchor="middle">control</text></g>
        <text class="lab" x="24" y="142">Instruction queue (6 bytes)</text>
        <g id="d-Q">${[0, 1, 2, 3, 4, 5].map((k) => `<rect class="q" x="${24 + k * 46}" y="148" width="42" height="24" rx="4" id="q${k}"/><text class="val" x="${45 + k * 46}" y="165" text-anchor="middle" id="qv${k}"></text>`).join("")}</g>
        <path class="bus" id="b-QDEC" d="M160 174 V 240"/>
        <g id="d-DEC"><rect class="blk" x="24" y="230" width="240" height="52" rx="7"/><text class="lab" x="32" y="246">Decoder and control</text><text class="val" x="32" y="270" id="v-DEC"></text></g>
        ${reg("AX", 24, 296, 110, "AX")}${reg("BX", 24, 336, 110, "BX")}${reg("CX", 24, 376, 110, "CX")}${reg("DX", 142, 296, 110, "DX")}
        ${reg("SP", 142, 336, 110, "SP")}${reg("BP", 142, 376, 110, "BP")}${reg("SI", 260, 296, 110, "SI")}${reg("DI", 260, 336, 110, "DI")}
        <g id="d-ALU"><path class="blk" d="M400 252 h120 l-24 70 h-72 z"/><text class="lab" x="460" y="270" text-anchor="middle">ALU</text>
          <text class="small" x="460" y="288" text-anchor="middle" id="v-ALU1"></text><text class="val" x="460" y="310" text-anchor="middle" id="v-ALU2"></text></g>
        <g id="d-FLAGS"><rect class="blk" x="388" y="336" width="250" height="56" rx="7"/><text class="lab" x="396" y="352">Flags</text>
          ${FLAGS.map(([n], k) => `<g id="f-${n}"><rect x="${396 + k * 26}" y="358" width="22" height="26" rx="4" class="q"/><text class="small" x="${407 + k * 26}" y="370" text-anchor="middle">${n[0]}</text><text class="val" x="${407 + k * 26}" y="382" text-anchor="middle" font-size="11" id="fv-${n}">0</text></g>`).join("")}</g>
        <path class="bus" id="b-EUBIU" d="M330 240 V 160 H 420 V 108"/>
        <path class="bus" id="b-ALU" d="M370 312 H 400"/>
        <path class="bus" id="b-MEM" d="M640 78 H 700"/>
        <path class="bus" id="b-IO" d="M640 100 H 680 V 330 H 700"/>
        <g id="d-MEM"><rect class="blk" x="700" y="30" width="190" height="130" rx="10"/><text class="lab" x="712" y="50">Memory (1 MB)</text>
          <text class="small" x="712" y="76">address</text><text class="val" x="878" y="76" text-anchor="end" id="v-MEMA"></text>
          <text class="small" x="712" y="100">data</text><text class="val" x="878" y="100" text-anchor="end" id="v-MEMD"></text>
          <text class="small" x="712" y="140" id="v-MEMW"></text></g>
        <g id="d-IO"><rect class="blk" x="700" y="300" width="190" height="90" rx="10"/><text class="lab" x="712" y="320">I/O ports</text>
          <text class="small" x="712" y="344">port</text><text class="val" x="878" y="344" text-anchor="end" id="v-IOP"></text>
          <text class="small" x="712" y="368">data</text><text class="val" x="878" y="368" text-anchor="end" id="v-IOD"></text></g>
      </svg>
      <div class="insidebar"><span>Clocks for this instruction: <b id="v-CLK">-</b></span><span>Bus cycles: <b id="v-BUS">-</b></span></div>
    </div>`;
    this.svg = el.querySelector("svg");
  }
  q(id) { return this.svg.querySelector("#" + id); }
  text(id, s) { const e = this.q(id); if (e && e.textContent !== s) e.textContent = s; }
  on(ids) {
    this.svg.querySelectorAll(".on").forEach((e) => e.classList.remove("on"));
    for (const id of ids) { const e = this.q(id); if (e) e.classList.add("on"); }
  }

  /** the registers and flags as they are now */
  regs(state) {
    const m = this.lab.machine, cpu = m.cpu;
    const r = state ? state.r : cpu.r, s = state ? state.s : cpu.s, f = state ? state.f : cpu.flags;
    R16.forEach((n, i) => this.text("v-" + n, hex4(r[i])));
    SR.forEach((n, i) => this.text("v-" + n, hex4(s[i])));
    this.text("v-IP", hex4(state ? state.ip : cpu.ip));
    for (const [n, mask] of FLAGS) this.text("fv-" + n, f & mask ? "1" : "0");
  }
  idle() { if (!this.el.closest("[hidden]") && !this.timer) this.regs(); }
  redraw() { if (this.trace && !this.timer) this.show(this.trace, 0); else this.regs(); }   // opening the view replays the last instruction

  show(t, ips) {
    if (!t || this.el.closest("[hidden]")) { this.trace = t; return; }
    clearTimeout(this.timer); this.timer = 0;
    this.trace = t;
    const m = this.lab.machine, steps = [], ev = t.events;
    const bytes = t.d.bytes, phys = (t.before.s[1] << 4) + t.ip0 & 0xFFFFF;
    const ea = ev.find((e) => e.k === "ea"), reads = ev.filter((e) => e.k === "r"), writes = ev.filter((e) => e.k === "w"), alu = ev.filter((e) => e.k === "alu");
    const io = ev.filter((e) => e.k === "io"), jmp = ev.find((e) => e.k === "jmp"), int = ev.find((e) => e.k === "int");
    const regsChanged = [];
    R16.forEach((n, i) => { if (t.before.r[i] !== m.cpu.r[i] && i !== 4) regsChanged.push("d-" + n); });
    SR.forEach((n, i) => { if (t.before.s[i] !== m.cpu.s[i]) regsChanged.push("d-" + n); });
    const flagsChanged = FLAGS.filter(([, mask]) => (t.before.f & mask) !== (m.cpu.flags & mask)).map(([n]) => "f-" + n);
    steps.push({ p: 0, ids: ["d-CS", "d-IP", "d-ADD", "d-PHYS", "d-BUSC", "b-MEM", "d-MEM", "d-Q"], text: `Fetch: CS x 10H + IP = <code>${hex4(t.before.s[1])}0H + ${hex4(t.ip0)}H = ${hex5(phys)}H</code>; the bytes <code>${bytes.map(hex2).join(" ")}</code> go into the queue`,
      set: () => { this.text("v-PHYS", hex5(phys)); this.text("v-MEMA", hex5(phys) + "H"); this.text("v-MEMD", bytes.map(hex2).join(" ")); this.text("v-MEMW", "instruction fetch"); bytes.slice(0, 6).forEach((b, k) => this.text("qv" + k, hex2(b))); for (let k = bytes.length; k < 6; k++) this.text("qv" + k, ""); } });
    steps.push({ p: 1, ids: ["d-Q", "b-QDEC", "d-DEC"], text: `Decode: <code>${esc(t.d.text)}</code>`, set: () => this.text("v-DEC", t.d.text.length > 26 ? t.d.text.slice(0, 25) + "…" : t.d.text) });
    if (ea) {
      const parts = ea.how.match(/BX|BP|SI|DI/g) || [];
      steps.push({ p: 2, ids: [...parts.map((r) => "d-" + r), "d-" + ea.seg, "b-EUBIU", "d-ADD", "d-PHYS"], text: `Address: EA = <code>${esc(ea.how)} = ${hex4(ea.off)}H</code>; physical = ${ea.seg} x 10H + EA = <code>${hex5(ea.a)}H</code>`, set: () => this.text("v-PHYS", hex5(ea.a)) });
    }
    if (reads.length) {
      const r0 = reads[0];
      steps.push({ p: 3, ids: ["d-PHYS", "d-BUSC", "b-MEM", "d-MEM"], text: `Memory read: <code>${r0.w === 2 ? hex4(r0.v) : hex2(r0.v)}H</code> from <code>${hex5(r0.a)}H</code>${reads.length > 1 ? ` (and ${reads.length - 1} more)` : ""}`,
        set: () => { this.text("v-MEMA", hex5(r0.a) + "H"); this.text("v-MEMD", (r0.w === 2 ? hex4(r0.v) : hex2(r0.v)) + "H"); this.text("v-MEMW", "read"); } });
    }
    for (const x of io) {
      steps.push({ p: 3, ids: ["d-BUSC", "b-IO", "d-IO", "d-AX"], text: `${x.dir === "in" ? "Port read" : "Port write"}: <code>${x.w === 2 ? hex4(x.v) : hex2(x.v)}H</code> ${x.dir === "in" ? "from" : "to"} port <code>${hex4(x.port)}H</code>`,
        set: () => { this.text("v-IOP", hex4(x.port) + "H"); this.text("v-IOD", (x.w === 2 ? hex4(x.v) : hex2(x.v)) + "H"); } });
    }
    if (alu.length) {
      const a = alu[alu.length - 1], w = a.w === 2 ? 4 : 2;
      const f = (v) => (v >>> 0).toString(16).toUpperCase().padStart(w, "0");
      steps.push({ p: 4, ids: ["d-ALU", "b-ALU", ...regsChanged.filter((x) => !/CS|IP/.test(x))], text: `ALU: <code>${a.op} ${f(a.a)}, ${f(a.b)} &rarr; ${f(a.r)}</code>`,
        set: () => { this.text("v-ALU1", `${a.op} ${f(a.a)}, ${f(a.b)}`); this.text("v-ALU2", f(a.r)); } });
    }
    if (writes.length || regsChanged.length) {
      const w0 = writes[0];
      steps.push({ p: 5, ids: [...regsChanged, ...(w0 ? ["d-BUSC", "b-MEM", "d-MEM", "d-PHYS"] : [])],
        text: w0 ? `Write back: <code>${w0.w === 2 ? hex4(w0.v) : hex2(w0.v)}H</code> to memory at <code>${hex5(w0.a)}H</code>${writes.length > 1 ? ` (and ${writes.length - 1} more)` : ""}` : `Write back: ${regsChanged.map((x) => x.slice(2)).join(", ")} changed`,
        set: () => { this.regs(); if (w0) { this.text("v-MEMA", hex5(w0.a) + "H"); this.text("v-MEMD", (w0.w === 2 ? hex4(w0.v) : hex2(w0.v)) + "H"); this.text("v-MEMW", "write"); } } });
    }
    if (flagsChanged.length) steps.push({ p: 6, ids: ["d-FLAGS", ...flagsChanged], text: `Flags: ${flagsChanged.map((x) => `${x.slice(2)} = ${m.cpu.flags & FLAGS.find(([n]) => n === x.slice(2))[1] ? 1 : 0}`).join(", ")}`, set: () => this.regs() });
    if (int) steps.push({ p: 7, ids: ["d-SS", "d-SP", "d-CS", "d-IP", "d-MEM", "b-MEM"], text: `Interrupt ${hex2(int.n)}H: FLAGS, CS and IP pushed; CS:IP from the vector at <code>0000:${hex4(int.n * 4)}</code>; the queue is emptied`, set: () => { this.regs(); for (let k = 0; k < 6; k++) this.text("qv" + k, ""); } });
    else if (jmp && jmp.taken) steps.push({ p: 7, ids: ["d-IP", "d-Q"], text: `Jump taken: IP = <code>${hex4(m.cpu.ip)}H</code>; the queue is emptied and refilled from there`, set: () => { this.regs(); for (let k = 0; k < 6; k++) this.text("qv" + k, ""); } });
    else steps.push({ p: 7, ids: ["d-IP"], text: `Next: IP = <code>${hex4(m.cpu.ip)}H</code>${jmp ? " (the condition was false: no jump)" : ""}`, set: () => this.regs() });
    this.text("v-CLK", `${t.cycles} = ${(t.cycles / (m.clock / 1e6)).toFixed(1)} µs`);
    this.text("v-BUS", String(reads.length + writes.length + io.length + Math.ceil(bytes.length / 2)));
    this.regs(t.before && { r: t.before.r, s: t.before.s, ip: t.ip0, f: t.before.f });
    const run = (k) => {
      const s = steps[k];
      if (!s) { this.timer = 0; this.regs(); return; }
      s.set && s.set();
      this.on(s.ids);
      this.el.querySelectorAll("#phases span").forEach((e) => e.classList.toggle("on", Number(e.dataset.p) === s.p));
      this.el.querySelector("#phasetext").innerHTML = s.text;
      const each = ips ? Math.min(650, 1000 / ips / steps.length) : 650;
      if (each < 40) { run(k + 1); return; }
      this.timer = setTimeout(() => run(k + 1), each);
    };
    if (ips > 30) {        // too fast to watch: show the whole instruction at once
      for (const s of steps) s.set && s.set();
      this.on(steps.flatMap((s) => s.ids));
      this.el.querySelector("#phasetext").innerHTML = esc(t.d.text);
      this.regs();
      return;
    }
    run(0);
  }
}
