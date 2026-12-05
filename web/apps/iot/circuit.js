// FoCT Virtual Labs - IoT Lab: the circuit view. The board (boards.js) with its parts in a row above it and below it,
// each part's pins wired to the board's header; a wire glows while its pin is HIGH (dimmer for PWM). The parts' pins
// and settings can be changed, and parts added or taken away.
import { PARTS, analogPin } from "./parts.js";
import { pinChoicesFor, isPwmPin } from "./boards.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** The bus a part's pin belongs to (its pins' third entry, as ["sck", "SCK", "spi"]): it goes to the board's pin for it. */
const busOf = (def, id) => (def.fixed === "i2c" ? "i2c" : (def.pins.find(([i]) => i === id) || [])[2] || null);
const WIRE_COLORS = ["#f4511e", "#43a047", "#1e88e5", "#fdd835", "#8e24aa", "#00acc1", "#e91e63", "#7cb342", "#ff9800", "#5c6bc0", "#26a69a", "#ab47bc"];

export class Circuit {
  constructor(root, lab) {
    this.root = root; this.lab = lab;
    this.parts = []; this.spec = [];
    root.innerHTML = `<div class="bench"><div class="prow top"></div><div class="lanes top"></div><div class="boardbox"></div><div class="lanes bottom"></div><div class="prow bottom"></div>
      <svg class="wires"></svg></div><div class="pedit" hidden></div>
      <svg width="0" height="0" style="position:absolute"><defs><filter id="blur8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
      <pattern id="mesh" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#9aa0a6"/><circle cx="1.5" cy="1.5" r=".9" fill="#2b2f33"/></pattern></defs></svg>`;
    this.bench = root.querySelector(".bench");
    this.wires = root.querySelector(".wires");
    this.editor = root.querySelector(".pedit");
    this.boardBox = root.querySelector(".boardbox");
    new ResizeObserver(() => this.fit()).observe(root);
    root.addEventListener("pointerdown", (e) => { if (!e.target.closest(".pedit") && !e.target.closest(".pgear")) this.closeEditor(); });
    root.tabIndex = 0;
    root.addEventListener("keydown", (e) => this.key(e, true));
    root.addEventListener("keyup", (e) => this.key(e, false));
  }

  get board() { return this.lab.board; }
  get bdef() { return this.lab.board.def; }

  /** Draw the board (when the sketch's board changes). */
  showBoard() {
    if (this.shownBoard === this.bdef.id) return;
    this.shownBoard = this.bdef.id;
    this.boardBox.innerHTML = this.bdef.svg();
    this.boardSvg = this.boardBox.querySelector("svg");
    const reset = this.boardSvg.querySelector(".reset");
    if (reset) reset.addEventListener("click", () => this.lab.resetBoard());
  }

  /** Build the parts of a circuit: [{ type, pins: { id: "D13" }, props: {} }] */
  load(spec) {
    this.closeEditor();
    this.spec = (spec || []).filter((s) => PARTS[s.type]).map((s, i) => ({ type: s.type, pins: { ...s.pins }, props: { ...s.props }, id: "p" + i }));
    this.render();
  }

  /** The pin a part's pin is wired to on this board: its own setting, or the board's I2C pins for an I2C part. */
  pinFor(def, id, wanted) {
    const bus = busOf(def, id);
    if (bus) return (this.bdef[bus] || {})[id] || null;
    const p = this.board.pin(wanted);
    return p && this.bdef.holes[p.name] ? p.name : null;
  }

  render() {
    this.showBoard();
    const lab = this.lab, board = this.board, bdef = this.bdef;
    for (const p of this.parts) { try { if (p.m.detach) p.m.detach(); } catch (e) { console.error(e); } }
    for (const p of board.pins) { p.drive = null; p.voltage = null; }
    board.unwatchAll();
    board.devices.clear();
    board.spiDevices.length = 0;
    const top = this.root.querySelector(".prow.top"), bottom = this.root.querySelector(".prow.bottom");
    top.innerHTML = bottom.innerHTML = "";
    this.parts = [];
    for (const s of this.spec) {
      const def = PARTS[s.type];
      const props = { ...(def.defaults || {}), ...s.props };
      for (const [k, [, opts]] of Object.entries(def.props || {})) if (!opts.includes(props[k])) props[k] = opts[0];
      s.props = props;
      const pins = {};
      for (const [id] of def.pins) { const n = this.pinFor(def, id, s.pins[id]); if (n) pins[id] = n; }
      s.pins = Object.fromEntries(Object.entries(pins).filter(([id]) => !busOf(def, id)));   // (bus pins follow the board)
      const el = document.createElement("div");
      el.className = "part" + (def.wide ? " wide" : "");
      el.dataset.id = s.id;
      const p = { def, type: s.type, id: s.id, spec: s, pins, props, board, uno: board, lab, el, power: def.power || [] };
      p.q = (sel) => el.querySelector(sel);
      p.changed = () => lab.saveCircuit();
      const m = def.make(p);
      p.m = m;
      el.innerHTML = `<div class="phead"><span class="pname" title="${esc(def.about || "")}">${esc(def.name)}</span><button type="button" class="pgear" title="Pins and settings">&#9881;</button></div>
        <div class="pdraw">${m.html}</div><div class="pctl"></div>
        <div class="pins">${def.pins.map(([id, label]) => `<span class="term" data-pin="${id}" title="${esc(label)} → ${pins[id] || "not wired"}"><i></i><b>${esc(label)}</b><em>${pins[id] ? esc(pins[id].replace(/^GPIO/, "")) : "–"}</em></span>`).join("")}${p.power.map((n) => `<span class="term pwr ${/GND/.test(n) ? "gnd" : "vcc"}"><i></i><b>${esc(n)}</b></span>`).join("")}</div>`;
      p.ctl = el.querySelector(".pctl");
      const lower = def.pins.length && Object.keys(pins).length && Object.values(pins).every((n) => bdef.side(n) === "bottom");
      (lower ? bottom : top).appendChild(el);
      p.row = lower ? "bottom" : "top";
      el.querySelector(".pgear").addEventListener("click", (e) => { e.stopPropagation(); this.openEditor(p); });
      this.parts.push(p);
    }
    // order each row by where its wires reach the board, so that they cross less
    for (const row of [top, bottom]) {
      const xs = (el) => { const p = this.parts.find((q) => q.el === el); const ws = Object.values(p.pins).map((n) => bdef.holes[n]?.[0] ?? 0); return ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : 0; };
      [...row.children].sort((a, b) => xs(a) - xs(b)).forEach((el) => row.appendChild(el));
    }
    for (const p of this.parts) { try { p.m.init && p.m.init(); } catch (e) { console.error(e); } }
    if (!this.parts.length) top.innerHTML = `<div class="empty">No parts yet: choose an experiment, or add parts with <b>Add a part</b>.</div>`;
    requestAnimationFrame(() => this.route());
  }

  /** The wires: from each part's pin down (or up) to a lane of its own, across, and into the board's header. */
  route() {
    const scale = this.scale || 1, bdef = this.bdef;
    const b = this.bench.getBoundingClientRect();
    const pos = (el) => { const r = el.getBoundingClientRect(); return [(r.left + r.width / 2 - b.left) / scale, (r.top + r.height / 2 - b.top) / scale]; };
    const u = this.boardSvg.getBoundingClientRect();
    const ux = (u.left - b.left) / scale, uy = (u.top - b.top) / scale, us = u.width / scale / bdef.width;
    const wires = [];
    let k = 0;
    for (const p of this.parts) {
      for (const [id] of p.def.pins) {
        const name = p.pins[id];
        if (!name || !bdef.holes[name]) continue;
        const [x1, y1] = pos(p.el.querySelector(`.term[data-pin="${id}"] i`));
        const [hx, hy] = bdef.holes[name];
        const color = p.def.i2c ? (id === "sda" ? "#1e88e5" : "#fdd835") : WIRE_COLORS[k++ % WIRE_COLORS.length];
        wires.push({ p, id, name, x1, y1, x2: ux + hx * us, y2: uy + hy * us, color, row: p.row });
      }
    }
    const lanes = { top: wires.filter((w) => w.row === "top"), bottom: wires.filter((w) => w.row === "bottom") };
    const gap = 9;
    const topLanes = this.root.querySelector(".lanes.top"), botLanes = this.root.querySelector(".lanes.bottom");
    const want = (n) => `${Math.max(26, 18 + n * gap)}px`;
    if (topLanes.style.height !== want(lanes.top.length) || botLanes.style.height !== want(lanes.bottom.length)) {
      topLanes.style.height = want(lanes.top.length);
      botLanes.style.height = want(lanes.bottom.length);
      requestAnimationFrame(() => this.route());
      return;
    }
    let svg = "";
    for (const [row, list] of Object.entries(lanes)) {
      list.sort((a, b) => Math.abs(b.x1 - b.x2) - Math.abs(a.x1 - a.x2));
      list.forEach((w, i) => {
        const y = row === "top" ? w.y1 + 12 + i * gap : w.y1 - 12 - i * gap;
        const d = `M${w.x1.toFixed(1)} ${w.y1.toFixed(1)}V${y.toFixed(1)}H${w.x2.toFixed(1)}V${w.y2.toFixed(1)}`;
        svg += `<path d="${d}" stroke="#000" stroke-opacity=".35" stroke-width="5" fill="none" stroke-linejoin="round"/><path d="${d}" stroke="${w.color}" stroke-width="3.2" fill="none" stroke-linejoin="round"/>
          <path class="hi" data-pin="${w.name}" d="${d}" stroke="#fff" stroke-width="1.6" fill="none" stroke-linejoin="round" opacity="0"/>
          <circle cx="${w.x2.toFixed(1)}" cy="${w.y2.toFixed(1)}" r="3.2" fill="${w.color}" stroke="#000" stroke-width="1"/><circle cx="${w.x1.toFixed(1)}" cy="${w.y1.toFixed(1)}" r="3" fill="${w.color}"/>`;
      });
    }
    const W = this.bench.scrollWidth, H = this.bench.scrollHeight;
    this.wires.setAttribute("viewBox", `0 0 ${W} ${H}`);
    this.wires.setAttribute("width", W);
    this.wires.setAttribute("height", H);
    this.wires.innerHTML = svg;
    this.hi = [...this.wires.querySelectorAll(".hi")].map((el) => ({ el, pin: el.dataset.pin, v: -1 }));
    this.fit();
  }

  fit() {
    const r = this.root.getBoundingClientRect();
    this.bench.style.transform = "none";
    const W = this.bench.scrollWidth, H = this.bench.scrollHeight;
    if (!W || !H || !r.width) return;
    const s = Math.min((r.width - 16) / W, (r.height - 16) / H, 1.35);
    this.scale = s;
    this.bench.style.transform = `translate(${Math.max(8, (r.width - W * s) / 2)}px, ${Math.max(8, (r.height - H * s) / 2)}px) scale(${s})`;
  }

  /** Every animation frame: the parts, the wires and the board's LEDs. */
  frame(now, dt) {
    const board = this.board;
    for (const p of this.parts) { try { p.m.frame && p.m.frame(now, dt); } catch (e) { console.error(e); } }
    if (this.hi) for (const h of this.hi) {
      const pin = board.pin(h.pin);
      const v = pin && board.live ? Math.round(board.duty(pin, now) * 20) / 20 : 0;
      if (v !== h.v) { h.v = v; h.el.setAttribute("opacity", (0.95 * v).toFixed(2)); }
    }
    const svg = this.boardSvg;
    if (!svg) return;
    const set = (sel, v) => { const el = svg.querySelector(sel); if (!el) return; const s = v.toFixed(2); if (el.getAttribute("opacity") !== s) el.setAttribute("opacity", s); };
    const running = board.live && this.lab.running;
    const led = this.bdef.led ? board.pin(this.bdef.led) : null;
    set(".led-l", led && board.live ? Math.pow(board.duty(led, now), 0.6) : board.ledLevel ? board.ledLevel() : 0);
    set(".led-tx", running && board.cycles - board.txAt < 16e6 * 0.04 ? 1 : 0);
    set(".led-rx", running && board.cycles - board.rxAt < 16e6 * 0.04 ? 1 : 0);
    set(".led-on", this.lab.powered ? 1 : 0);
  }

  powerOn() { for (const p of this.parts) if (p.m.powerOn) p.m.powerOn(); }
  resetParts() { for (const p of this.parts) if (p.m.reset) p.m.reset(); }

  // ------------------------------------------------------------------------------------------ changing the circuit
  choices(def, id) { const bus = busOf(def, id); return pinChoicesFor(this.bdef, analogPin(def, id), bus ? (this.bdef[bus] || {})[id] || "" : null); }
  openEditor(p) {
    const def = p.def, ed = this.editor, bdef = this.bdef;
    const pinSel = (id, label) => {
      const fixed = !!busOf(def, id);
      return `<label><span>${esc(label)}</span><select data-pin="${id}" ${fixed ? "disabled" : ""}><option value="">not wired</option>${this.choices(def, id).map((o) => `<option value="${o}" ${p.pins[id] === o ? "selected" : ""}>${o}${bdef.pwm && isPwmPin(bdef, o) ? " ~" : ""}</option>`).join("")}</select></label>`;
    };
    const propSel = (k, [label, opts]) => `<label><span>${esc(label)}</span><select data-prop="${k}">${opts.map((o) => `<option ${p.props[k] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
    ed.innerHTML = `<div class="pe-h"><b>${esc(def.name)}</b><button type="button" class="pe-x" title="Close">&times;</button></div><p>${esc(def.about || "")}</p>
      <div class="pe-g">${def.pins.map(([id, label]) => pinSel(id, label)).join("")}${Object.entries(def.props || {}).map(([k, v]) => propSel(k, v)).join("")}</div>
      <div class="pe-b"><button type="button" class="btn btn-sm pe-del">Remove this part</button></div>`;
    ed.hidden = false;
    const r = p.el.getBoundingClientRect(), rr = this.root.getBoundingClientRect();
    ed.style.left = `${Math.max(6, Math.min(rr.width - 300, r.left - rr.left))}px`;
    ed.style.top = `${Math.max(6, Math.min(rr.height - ed.offsetHeight - 6, r.bottom - rr.top + 6))}px`;
    ed.querySelector(".pe-x").onclick = () => this.closeEditor();
    ed.querySelector(".pe-del").onclick = () => { this.spec = this.spec.filter((s) => s !== p.spec); this.closeEditor(); this.changed(); };
    ed.querySelectorAll("select").forEach((s) => s.addEventListener("change", () => {
      if (s.dataset.pin) p.spec.pins[s.dataset.pin] = s.value || null;
      else p.spec.props[s.dataset.prop] = s.value;
      this.changed();
      const again = this.parts.find((q) => q.spec === p.spec);
      if (again) this.openEditor(again);
    }));
  }
  closeEditor() { this.editor.hidden = true; }
  changed() { this.render(); this.lab.saveCircuit(); this.lab.circuitChanged(); }

  /** A new part, on pins nothing else uses (and not the board's serial or I2C pins). */
  add(type) {
    const def = PARTS[type], bdef = this.bdef;
    const used = new Set(this.spec.flatMap((s) => Object.values(s.pins || {})));
    const keep = new Set([...(bdef.serial || []), ...(def.i2c ? [] : Object.values(bdef.i2c || {}))]);
    const pins = {};
    for (const [id] of def.pins) {
      if (busOf(def, id)) continue;
      const free = this.choices(def, id).filter((n) => !used.has(n) && !keep.has(n) && !(bdef.inputOnly || []).includes(n));
      const pick = free.find((n) => (["led", "servo", "motor", "rgb"].includes(type) && bdef.pwm ? isPwmPin(bdef, n) : true)) || free[0];
      if (pick) { pins[id] = pick; used.add(pick); }
    }
    this.spec.push({ type, pins, props: {}, id: "p" + Date.now() });
    this.spec.forEach((s, i) => { s.id = "p" + i; });
    this.changed();
  }
  toSpec() { return this.spec.map((s) => ({ type: s.type, pins: { ...s.pins }, props: { ...s.props } })); }

  /** The keyboard works the parts while the circuit has the focus: digits and A-D, *, # on a keypad; space presses the first button. */
  key(e, down) {
    if (e.target.closest("input, select, textarea")) return;
    for (const p of this.parts) if (p.keys && e.key.length === 1 && p.keys(e.key, down)) { e.preventDefault(); return; }
    if (e.key === " ") {
      const p = this.parts.find((q) => q.key);
      if (p) { e.preventDefault(); if (down && !e.repeat) p.key(); else if (!down && p.keyUp) p.keyUp(); }
    }
  }
}
