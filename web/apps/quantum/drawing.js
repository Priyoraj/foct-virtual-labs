// The circuit as a drawing: wires, gates in columns, measurements. Gates can be put in, moved, changed and taken out;
// every change is a change of the program's text (edits.js).
import { angle } from "./edits.js";

const NS = "http://www.w3.org/2000/svg", COL = 46, ROW = 46, TOP = 22, SIZE = 34;
const svg = (tag, props = {}, ...children) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined) e.setAttribute(k, v); e.append(...children.filter((c) => c !== null && c !== undefined)); return e; };

/** Gives every op its column: as far left as its wires allow. Returns how many columns there are. */
export function layout(circuit) {
  const n = circuit.qubits.length, free = new Array(n).fill(0), bits = new Array(circuit.bits.length).fill(0);
  let columns = 0;
  for (const op of circuit.ops) {
    const q = op.qubits.length ? op.qubits : [0];
    let from = Math.min(...q), to = Math.max(...q), col = 0;
    if (op.type === "measure" || op.cond) to = n - 1;                                                     // its line goes down to the bits
    if (op.type === "barrier") { for (const k of q) col = Math.max(col, free[k]); } else for (let k = from; k <= to; k++) col = Math.max(col, free[k]);
    for (const [b] of op.cond || []) col = Math.max(col, bits[b]);
    if (op.type === "measure") col = Math.max(col, bits[op.bit]);
    op.col = col; op.wide = op.label && op.label.length + (op.params?.length ? 2 : 0) > 4 ? 2 : 1;
    if (op.type === "barrier") for (const k of q) free[k] = col + 1; else for (let k = from; k <= to; k++) free[k] = col + 1;
    if (op.type === "measure") bits[op.bit] = col + 1;
    columns = Math.max(columns, col + 1);
  }
  return columns;
}

const COLORS = { h: "g-h", x: "g-x", y: "g-x", z: "g-z", s: "g-z", sdg: "g-z", t: "g-z", tdg: "g-z", p: "g-z", rz: "g-z", rx: "g-r", ry: "g-r", u: "g-r", u2: "g-r", sx: "g-x", sxdg: "g-x" };
/** One gate as a picture of its own, for the palette */
export function tile(name, label) { return svg("svg", { width: 34, height: 34, viewBox: "0 0 34 34", "aria-hidden": "true" }, ...face(name, label, 17, 17)); }
function face(name, label, x, y, w = SIZE, h = SIZE) {
  if (name === "cx" || name === "ccx") { const two = name === "ccx", r = two ? 7.5 : 8.5, c = y + 15 - r; return [svg("path", { d: `M${x} ${y - 13}V${c + r}M${x - r} ${c}H${x + r}`, class: "g-plus" }), svg("circle", { cx: x, cy: c, r, class: "g-plus open" }), svg("circle", { cx: x, cy: y - 13, r: 3.4, class: "g-dot" }), two ? svg("circle", { cx: x, cy: y - 5, r: 3.4, class: "g-dot" }) : null]; }
  if (name === "cz") return [svg("path", { d: `M${x} ${y - 11}V${y + 11}`, class: "g-line" }), svg("circle", { cx: x, cy: y - 11, r: 4.4, class: "g-dot" }), svg("circle", { cx: x, cy: y + 11, r: 4.4, class: "g-dot" })];
  if (name === "swap") return [svg("path", { d: `M${x} ${y - 10}V${y + 10}M${x - 5} ${y - 15}l10 10m0 -10l-10 10M${x - 5} ${y + 5}l10 10m0 -10l-10 10`, class: "g-line" })];
  if (name === "measure") return [svg("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 4, class: "g-box g-m" }), svg("path", { d: `M${x - 10} ${y + 7}a10 10 0 0 1 20 0M${x} ${y + 7}l7 -13`, class: "g-needle" })];
  if (name === "barrier") return [svg("path", { d: `M${x} ${y - 15}V${y + 15}`, class: "g-barrier" })];
  if (name === "reset") return [svg("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 4, class: "g-box" }), svg("text", { x, y: y + 5, class: "g-text" }, "|0⟩")];
  if (name === "cp") name = "p";
  return [svg("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 4, class: `g-box ${COLORS[name] || "g-own"}` }), svg("text", { x, y: y + 5, class: `g-text${label.length > 3 ? " small" : ""}` }, label)];
}

export class Drawing {
  /** act: { select(op), move(op, qubit, col, part), place(name, qubit, col), step(col), open(op) } */
  constructor(box, act) {
    this.box = box; this.act = act; this.selected = null; this.step = null;
    box.addEventListener("pointerdown", (e) => this.down(e));
    box.addEventListener("dblclick", (e) => { const op = this.hit(e); if (op) act.open(op); });
  }
  x(col) { return this.left + col * COL + COL / 2; }
  y(q) { return TOP + q * ROW + ROW / 2; }
  draw(circuit, columns, { selected = null, step = columns, labels = [] } = {}) {
    Object.assign(this, { circuit, columns, selected, step });
    const n = circuit.qubits.length, names = circuit.qubits, classic = circuit.bits.length > 0;
    const classics = [...circuit.cregs.keys()].join(" "), classicName = classics.length > 10 ? "bits" : classics;
    this.left = 16 + Math.max(2, classicName.length, ...names.map((s) => s.length)) * 8.4;
    const width = this.left + Math.max(columns + 3, 9) * COL, bottom = TOP + n * ROW, height = bottom + (classic ? ROW : 8), s = svg("svg", { width, height, class: "circuit", role: "img", "aria-label": `Circuit with ${n} qubits and ${circuit.ops.length} operations` });
    for (let c = 0; c <= columns; c++) s.append(svg("rect", { x: this.x(c) - COL / 2 - 9, y: 0, width: 18, height: TOP - 2, class: "c-tick", "data-step": c }, svg("title", {}, c ? `The state after column ${c}` : "The state at the start")), svg("path", { d: `M${this.x(c) - COL / 2} ${TOP - 9}V${TOP - 4}`, class: "c-tickline" }));
    names.forEach((name, q) => s.append(svg("path", { d: `M${this.left} ${this.y(q)}H${width - 8}`, class: "c-wire" }), svg("text", { x: this.left - 6, y: this.y(q) + 5, class: "c-name" }, name)));
    const cy = bottom + ROW / 2 - 6;
    if (classic) s.append(svg("path", { d: `M${this.left} ${cy - 1.8}H${width - 8}M${this.left} ${cy + 1.8}H${width - 8}`, class: "c-bits" }), svg("text", { x: this.left - 6, y: cy + 5, class: "c-name" }, classicName));
    const ops = circuit.ops.length > 1500 ? circuit.ops.slice(0, 1500) : circuit.ops;
    ops.forEach((op, k) => {
      const g = svg("g", { class: `c-op${op === selected ? " on" : ""}${op.col >= step ? " later" : ""}`, "data-op": k, tabindex: "-1" }), x = this.x(op.col), q = op.qubits, hi = Math.max(...q), lo = Math.min(...q);
      g.append(svg("title", {}, `${describe(op, circuit)}${op.inner ? `\n(from the ${op.inner === "for" ? "loop" : "block"} in line ${op.line})` : ""}`));
      if (op.cond) { g.append(svg("path", { d: `M${x - 1.8} ${this.y(hi)}V${cy}M${x + 1.8} ${this.y(hi)}V${cy}`, class: "c-bits" }), svg("circle", { cx: x, cy, r: 4.5, class: op.cond.every(([, v]) => v) ? "g-dot" : "g-ring" }), svg("text", { x: x + 7, y: cy + 16, class: "c-index" }, op.cond.map(([b, v]) => `${b}${v ? "" : "=0"}`).join(","))); }
      if (op.type === "barrier") { for (const w of q) g.append(svg("path", { d: `M${x} ${this.y(w) - ROW / 2 + 3}V${this.y(w) + ROW / 2 - 3}`, class: "g-barrier" }), svg("rect", { x: x - 7, y: this.y(w) - ROW / 2, width: 14, height: ROW, fill: "transparent" })); s.append(g); return; }
      if (op.type === "measure") { g.append(svg("path", { d: `M${x - 1.8} ${this.y(q[0])}V${cy - 7}M${x + 1.8} ${this.y(q[0])}V${cy - 7}`, class: "c-bits" }), svg("path", { d: `M${x - 5} ${cy - 8}h10l-5 7z`, class: "c-arrow" }), svg("text", { x: x + 7, y: cy + 16, class: "c-index" }, String(op.bit)), ...face("measure", "", x, this.y(q[0]))); s.append(g); return; }
      if (op.type === "reset") { g.append(...face("reset", "", x, this.y(q[0]))); s.append(g); return; }
      const controls = q.slice(0, op.controls), targets = q.slice(op.controls);
      if (q.length > 1) g.append(svg("path", { d: `M${x} ${this.y(lo)}V${this.y(hi)}`, class: "g-line" }));
      controls.forEach((w, i) => g.append(svg("circle", { cx: x, cy: this.y(w), r: 5.4, class: op.pattern[i] === 0 ? "g-ring" : "g-dot", "data-part": i }), svg("rect", { x: x - 13, y: this.y(w) - 13, width: 26, height: 26, fill: "transparent", "data-part": i })));
      if (op.type === "phase") { if (!q.length) g.append(...face("p", "e^iθ", x, TOP - 2, 30, 16)); s.append(g); return; }
      if (op.name === "x" && !op.params.length && op.controls && !op.changed || /^(cx|ccx|c3x|c4x|mcx)$/.test(op.name) && !op.changed) { const y = this.y(targets[0]); g.append(svg("circle", { cx: x, cy: y, r: 13, class: "g-plus" }), svg("path", { d: `M${x - 13} ${y}H${x + 13}M${x} ${y - 13}V${y + 13}`, class: "g-plus" }), svg("rect", { x: x - 14, y: y - 14, width: 28, height: 28, fill: "transparent", "data-part": op.controls })); }
      else if (/^c?swap$/.test(op.name) && !op.changed) targets.forEach((w, i) => { const y = this.y(w); g.append(svg("path", { d: `M${x - 7} ${y - 7}l14 14m0 -14l-14 14`, class: "g-line thick" }), svg("rect", { x: x - 13, y: y - 13, width: 26, height: 26, fill: "transparent", "data-part": op.controls + i })); });
      else if (op.name === "cz" && !op.changed) { const y = this.y(targets[0]); g.append(svg("circle", { cx: x, cy: y, r: 5.4, class: "g-dot", "data-part": 1 }), svg("rect", { x: x - 13, y: y - 13, width: 26, height: 26, fill: "transparent", "data-part": 1 })); }
      else {
        const a = Math.min(...targets), b = Math.max(...targets), near = b - a + 1 === targets.length, note = op.params.length ? op.params.map((p) => angle(p, true)).join(",") : "";
        for (const [from, to] of near ? [[a, b]] : targets.map((w) => [w, w])) {
          const y = (this.y(from) + this.y(to)) / 2, tall = (to - from) * ROW + SIZE;
          g.append(...face(op.own ? "own" : op.name.replace(/^c(?=(h|y|z|s|sdg|sx|rx|ry|rz|p|u|u3)$)/, ""), op.label.length > 7 ? op.label.slice(0, 6) + "…" : op.label, x, y, SIZE + (op.label.length > 3 || note.length > 5 ? 6 : 0), tall));
          if (note) { const t = g.lastChild; t.setAttribute("y", y + 1); g.append(svg("text", { x, y: y + 13, class: "g-note" }, note.length > 8 ? note.slice(0, 7) + "…" : note)); }
        }
        if (targets.length > 1) targets.forEach((w, i) => g.append(svg("text", { x: x - SIZE / 2 + (op.label.length > 3 ? -1 : 2), y: this.y(w) + 14, class: "g-pin" }, String(i))));
        targets.forEach((w, i) => g.append(svg("rect", { x: x - SIZE / 2, y: this.y(w) - SIZE / 2, width: SIZE, height: SIZE, fill: "transparent", "data-part": op.controls + i })));
      }
      s.append(g);
    });
    const at = this.x(step) - COL / 2;
    s.append(svg("path", { d: `M${at} ${TOP - 4}V${height - 4}`, class: "c-step" }), svg("path", { d: `M${at - 6} ${TOP - 13}h12l-6 9z`, class: "c-stephead" }));
    labels.forEach((l, q) => { if (l) s.append(svg("text", { x: this.x(columns) + 4, y: this.y(q) + 5, class: "c-end" }, l)); });
    this.box.replaceChildren(s);
    this.svg = s;
  }
  hit(e) { const g = e.target.closest?.("[data-op]"); return g ? this.circuit.ops[+g.dataset.op] : null; }
  /** Qubit and column under the pointer; null outside */
  spot(e) {
    const r = this.svg.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, q = Math.floor((py - TOP) / ROW), view = this.box.getBoundingClientRect();
    if (e.clientX < view.left || e.clientX > view.right || e.clientY < view.top || e.clientY > view.bottom + 10 || q < 0 || q >= this.circuit.qubits.length || px < this.left - 20) return null;
    return { q, col: Math.max(0, Math.min(this.columns, Math.floor((px - this.left) / COL))), between: ((px - this.left) / COL) % 1 };
  }
  mark(spot, count = 1) {
    this.svg.querySelector(".c-drop")?.remove();
    if (!spot) return;
    const q = Math.min(spot.q, this.circuit.qubits.length - 1);
    this.svg.append(svg("rect", { x: this.x(spot.col) - SIZE / 2 - 2, y: this.y(q) - SIZE / 2 - 2, width: SIZE + 4, height: SIZE + 4, rx: 6, class: "c-drop" }));
  }
  down(e) {
    if (e.button) return;
    const tick = e.target.closest?.("[data-step]");
    if (tick) { this.act.step(+tick.dataset.step); return; }
    const op = this.hit(e), part = +(e.target.dataset?.part ?? 0), from = this.spot(e);
    if (!op) { this.act.select(null); return; }
    e.preventDefault();
    let moved = false, to = null;
    const move = (m) => { if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return; moved = true; to = this.spot(m); this.mark(to); this.box.style.cursor = "grabbing"; };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); this.box.style.cursor = ""; this.mark(null); if (!moved) this.act.select(op); else if (to && from && (to.q !== op.qubits[part] || to.col !== op.col)) this.act.move(op, to.q, to.col, part); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }
  /** Drags a gate from the palette into the drawing; a click puts it at the end of the first free wire. */
  carry(e, name, ghost) {
    e.preventDefault();
    let to = null, moved = false;
    ghost.classList.add("ghost"); document.body.append(ghost);
    const place = (m) => { ghost.style.left = `${m.clientX - 17}px`; ghost.style.top = `${m.clientY - 17}px`; };
    place(e); ghost.hidden = true;
    const move = (m) => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 5) { moved = true; ghost.hidden = false; } place(m); to = this.spot(m); this.mark(to); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); ghost.remove(); this.mark(null); if (moved && to) this.act.place(name, to.q, to.col); else if (!moved) this.act.place(name, null, null); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }
}
export function describe(op, circuit) {
  const q = op.qubits.map((k) => circuit.qubits[k]), when = op.cond ? `if ${op.cond.map(([b, v]) => `${circuit.bits[b]} = ${v}`).join(" and ")}: ` : "";
  if (op.type === "measure") return `${when}measure ${q[0]} into ${circuit.bits[op.bit]}`;
  return `${when}${op.name}${op.params?.length ? `(${op.params.map((p) => angle(p)).join(", ")})` : ""} on ${q.join(", ")}${op.controls ? ` (control${op.controls > 1 ? "s" : ""}: ${q.slice(0, op.controls).join(", ")})` : ""}`;
}
