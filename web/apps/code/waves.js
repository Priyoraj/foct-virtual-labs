// Waveforms of a Verilog simulation (a VCD file, as $dumpfile and $dumpvars write it), like GTKWave: signals by module,
// zoom, a cursor with the value of every signal, buses in hexadecimal, decimal or binary.
import { downloadBlob } from "/assets/js/foct.js";

const ROW = 26, AXIS = 24, MOST = 4000;
const EXP = { s: 0, ms: -3, us: -6, ns: -9, ps: -12, fs: -15 }, UNITS = Object.entries(EXP);

export function parseVcd(text) {
  const ids = new Map(), signals = [], scope = [];
  let step = 1, exp = 0;
  const start = text.indexOf("$enddefinitions");
  for (const [, what, body] of text.slice(0, start < 0 ? text.length : start).matchAll(/\$(\w+)\s*([\s\S]*?)\s*\$end/g)) {
    if (what === "timescale") { const m = /(\d+)\s*(\w+)/.exec(body); if (m) { step = +m[1]; exp = EXP[m[2]] ?? 0; } }
    else if (what === "scope") scope.push(body.split(/\s+/)[1] || "");
    else if (what === "upscope") scope.pop();
    else if (what === "var") {
      const [type, size, id, ...name] = body.split(/\s+/);
      if (!ids.has(id)) ids.set(id, { t: [], v: [] });
      signals.push({ name: name.join(""), size: +size, type, scope: [...scope], data: ids.get(id) });
    }
  }
  let now = 0, at = start < 0 ? text.length : text.indexOf("\n", start) + 1;
  const put = (id, v) => { const d = ids.get(id); if (!d) return; const n = d.t.length; if (n && d.t[n - 1] === now) d.v[n - 1] = v; else if (!n || d.v[n - 1] !== v) { d.t.push(now); d.v.push(v); } };
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const c = text[at], line = text.slice(at, text[end - 1] === "\r" ? end - 1 : end);
    if (c === "#") now = Math.max(now, +line.slice(1) || 0);              // (the last line of a simulation that was stopped is cut)
    else if (c === "b" || c === "B" || c === "r" || c === "R" || c === "s") { const i = line.indexOf(" "); put(line.slice(i + 1), c === "b" || c === "B" ? line.slice(1, i).toLowerCase() : line.slice(1, i)); }
    else if (c === "0" || c === "1" || c === "x" || c === "z" || c === "X" || c === "Z") put(line.slice(1), c.toLowerCase());
    at = end + 1;
  }
  return { signals: signals.filter((s) => s.type !== "parameter" || s.data.t.length), end: now, step, exp };
}

/** The bits as text: "1010" -> "a", "10", "-6" ... */
export function shown(bits, size, radix) {
  if (bits === undefined) return "";
  if (size === 1 || !/^[01xz]+$/.test(bits)) return bits;
  const full = bits.padStart(size, bits[0] === "1" ? "0" : bits[0]);
  if (radix === "bin") return full;
  if (radix === "hex") return full.padStart(Math.ceil(size / 4) * 4, "0").replace(/.{4}/g, (q) => (/^x+$/.test(q) ? "x" : /^z+$/.test(q) ? "z" : /[xz]/.test(q) ? "X" : parseInt(q, 2).toString(16)));
  if (/[xz]/.test(full)) return /^z+$/.test(full) ? "z" : "x";
  const n = BigInt("0b" + full);
  if (radix === "ascii") return full.padStart(Math.ceil(size / 8) * 8, "0").replace(/.{8}/g, (b) => { const k = parseInt(b, 2); return k > 31 && k < 127 ? String.fromCharCode(k) : k ? "·" : ""; });
  return String(radix === "signed" && full[0] === "1" ? n - (1n << BigInt(size)) : n);
}

export class WaveView {
  constructor(root, name) {
    this.root = root;
    this.name = name;
    root.classList.add("waves");
    root.innerHTML = `<div class="wv-bar"><button type="button" class="btn btn-sm" data-do="in" title="Zoom in (Ctrl + mouse wheel)">+</button><button type="button" class="btn btn-sm" data-do="out" title="Zoom out">&minus;</button>
        <button type="button" class="btn btn-sm" data-do="fit" title="Show the whole simulation">Fit</button>
        <button type="button" class="btn btn-sm" data-do="prev" title="Cursor to the change before (&larr;)" aria-label="Change before">&larr;</button><button type="button" class="btn btn-sm" data-do="next" title="Cursor to the next change (&rarr;)" aria-label="Next change">&rarr;</button>
        <label>Buses <select><option value="hex">hex</option><option value="dec">decimal</option><option value="signed">signed</option><option value="bin">binary</option><option value="ascii">text</option></select></label>
        <span class="wv-time"></span><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-do="png">Save picture</button></div>
      <div class="wv-main"><div class="wv-names"><div class="wv-head">Signals</div><div class="wv-rows"></div></div><div class="wv-scroll" tabindex="0"><div class="wv-space"><canvas></canvas></div></div></div>
      <p class="hint wv-none">Run a test bench: the waveforms of its signals appear here.</p>`;
    const q = (s) => root.querySelector(s);
    Object.assign(this, { bar: q(".wv-bar"), rowsBox: q(".wv-rows"), scroll: q(".wv-scroll"), space: q(".wv-space"), canvas: q("canvas"), time: q(".wv-time"), radix: "dec", closed: new Set(), selected: null, vcd: null, cursor: null, scale: 1 });
    q("select").value = this.radix;
    q("select").onchange = (e) => { this.radix = e.target.value; this.draw(); };
    this.bar.addEventListener("click", (e) => { const what = e.target.closest("[data-do]")?.dataset.do; if (what) this[what](); });
    this.scroll.addEventListener("scroll", () => { this.rowsBox.style.transform = `translateY(${-this.scroll.scrollTop}px)`; this.draw(); });
    this.scroll.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX); }, { passive: false });
    this.scroll.addEventListener("pointerdown", (e) => { if (e.target === this.canvas) { this.pick(e.offsetX); this.drag = true; this.canvas.setPointerCapture(e.pointerId); } });
    this.scroll.addEventListener("pointermove", (e) => { if (this.drag) this.pick(e.offsetX); });
    this.scroll.addEventListener("pointerup", () => { this.drag = false; });
    this.scroll.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") this.prev(); else if (e.key === "ArrowRight") this.next(); else return; e.preventDefault(); });
    new ResizeObserver(() => this.vcd && this.size()).observe(this.scroll);
    window.addEventListener("foct-theme", () => setTimeout(() => this.draw(), 50));
    root.classList.add("empty");
  }

  show(text) {
    const old = this.vcd && this.vcd.signals.length;
    this.vcd = parseVcd(text);
    this.root.classList.toggle("empty", !this.vcd.signals.length);
    if (!old) this.closed = new Set(this.vcd.signals.length > 24 ? this.vcd.signals.filter((s) => s.scope.length > 1).map((s) => s.scope.slice(0, 2).join(".")) : []);
    this.cursor = null;
    this.list();
    this.fit();
  }

  /** The rows: a line for each module, then its signals. */
  list() {
    this.rows = [];
    let last = [];
    for (const s of this.vcd.signals) {
      for (let i = 1; i <= s.scope.length; i++) {
        const path = s.scope.slice(0, i).join(".");
        if (last.slice(0, i).join(".") !== path && !this.hidden(s.scope.slice(0, i - 1))) this.rows.push({ path, title: s.scope[i - 1], depth: i - 1 });
      }
      last = s.scope;
      if (!this.hidden(s.scope) && this.rows.length < MOST) this.rows.push({ s, depth: s.scope.length });
    }
    this.rowsBox.replaceChildren(...this.rows.map((r) => {
      const d = document.createElement("div");
      d.className = r.s ? "wv-row" : "wv-row wv-scope";
      d.style.paddingLeft = `${8 + r.depth * 12}px`;
      const n = document.createElement("span");
      n.textContent = r.s ? r.s.name : `${this.closed.has(r.path) ? "▸" : "▾"} ${r.title}`;
      n.title = r.s ? [...r.s.scope, r.s.name].join(".") : r.path;
      d.append(n);
      if (r.s) { r.value = document.createElement("span"); r.value.className = "wv-value"; d.append(r.value); }
      d.onclick = () => {
        if (r.s) { this.selected = this.selected === r.s ? null : r.s; this.draw(); return; }
        if (!this.closed.delete(r.path)) this.closed.add(r.path);
        this.list();
        this.size();
      };
      r.box = d;
      return d;
    }));
  }
  hidden(scope) { return scope.some((_, i) => this.closed.has(scope.slice(0, i + 1).join("."))); }

  // ---- place and size
  get wide() { return this.scroll.clientWidth; }
  size() {
    const w = this.wide, h = this.scroll.clientHeight, ratio = window.devicePixelRatio || 1;
    if (!w || !h || !this.vcd) return;
    this.space.style.width = `${Math.max(w, Math.ceil(this.vcd.end * this.scale) + 24)}px`;
    this.space.style.height = `${Math.max(h, AXIS + this.rows.length * ROW + 12)}px`;
    this.canvas.width = w * ratio;
    this.canvas.height = h * ratio;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.draw();
  }
  zoom(by, x = this.wide / 2) {
    if (!this.vcd) return;
    const least = Math.min(this.fitScale(), 40), t = (this.scroll.scrollLeft + x) / this.scale;
    this.scale = Math.min(120, Math.max(least, this.scale * by), 3e7 / (this.vcd.end || 1));
    this.size();
    this.scroll.scrollLeft = t * this.scale - x;
  }
  fitScale() { return Math.max(10, this.wide - 24) / (this.vcd.end || 1); }
  in() { this.zoom(1.6); }
  out() { this.zoom(1 / 1.6); }
  fit() { if (!this.vcd) return; this.fitted = this.wide > 0; this.scale = this.fitScale(); this.scroll.scrollLeft = 0; this.size(); }

  // ---- the cursor
  pick(x) {
    if (!this.vcd) return;
    const t = (this.scroll.scrollLeft + x) / this.scale;
    let best = Math.round(t), near = 6 / this.scale;                  // sticks to a change that is close
    for (const s of this.selected ? [this.selected] : this.rows.filter((r) => r.s).map((r) => r.s)) {
      const i = after(s.data.t, t);
      for (const c of [s.data.t[i - 1], s.data.t[i]]) if (c !== undefined && Math.abs(c - t) < near) { near = Math.abs(c - t); best = c; }
    }
    this.cursor = Math.min(this.vcd.end, Math.max(0, best));
    this.draw();
  }
  step(dir) {
    if (!this.vcd) return;
    const from = this.cursor ?? (dir > 0 ? -1 : this.vcd.end + 1);
    let to = null;
    for (const s of this.selected ? [this.selected] : this.rows.filter((r) => r.s).map((r) => r.s)) {
      const t = s.data.t, i = after(t, from), c = dir > 0 ? t[i] : t[t[i - 1] === from ? i - 2 : i - 1];
      if (c !== undefined && (to === null || (dir > 0 ? c < to : c > to))) to = c;
    }
    if (to === null) return;
    this.cursor = to;
    const x = to * this.scale - this.scroll.scrollLeft;
    if (x < 20 || x > this.wide - 20) this.scroll.scrollLeft = to * this.scale - this.wide / 2;
    this.draw();
  }
  prev() { this.step(-1); }
  next() { this.step(1); }
  text(t) {
    const all = t * this.vcd.step * 10 ** this.vcd.exp;
    if (!t) return "0";
    const [unit, e] = UNITS.find(([, x]) => all >= 0.99999 * 10 ** x) || UNITS[UNITS.length - 1];
    return `${+(all / 10 ** e).toPrecision(9)} ${unit}`;
  }

  // ---- drawing
  draw() {
    if (!this.vcd || !this.rows) return;
    const c = this.canvas.getContext("2d"), ratio = window.devicePixelRatio || 1, w = this.wide, h = this.scroll.clientHeight, left = this.scroll.scrollLeft, top = this.scroll.scrollTop, { scale } = this;
    if (!w || !h) return;
    const css = getComputedStyle(this.root), v = (n) => css.getPropertyValue(n).trim(), dark = document.documentElement.dataset.theme === "dark";
    const col = { back: v("--surface") || "#fff", line: v("--border") || "#ddd", text: v("--text") || "#111", dim: v("--muted") || "#777", one: dark ? "#6ee7a0" : "#15803d", bus: dark ? "#7dc4ff" : "#1d4ed8", bad: dark ? "#ff8a8a" : "#c81e1e", z: dark ? "#ffd166" : "#b45309", cursor: v("--gold") || "#e0a800" };
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = col.back;
    c.fillRect(0, 0, w, h);
    c.font = "12px " + (v("--mono") || "monospace");
    c.textBaseline = "middle";
    // the time axis
    const about = 90 / scale, p = 10 ** Math.floor(Math.log10(about)), gap = Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((k) => k >= about) || 10 * p);
    c.save();
    c.beginPath();
    c.rect(0, AXIS, w, h - AXIS);
    c.strokeStyle = col.line;
    const marks = [];
    for (let t = Math.floor(left / scale / gap) * gap; t * scale - left < w; t += gap) marks.push(t);
    c.clip();
    c.beginPath();
    for (const t of marks) { const x = Math.round(t * scale - left) + 0.5; c.moveTo(x, AXIS); c.lineTo(x, h); }
    c.stroke();
    this.rows.forEach((r, i) => {
      const y = AXIS + i * ROW - top;
      if (y > h || y + ROW < AXIS) return;
      if (r.s === this.selected && r.s) { c.fillStyle = dark ? "#ffffff14" : "#0000000d"; c.fillRect(0, y, w, ROW); }
      if (!r.s) return;
      this.signal(c, r.s, y + 5, ROW - 10, left, w, col);
    });
    c.restore();
    c.fillStyle = col.back;
    c.fillRect(0, 0, w, AXIS);
    c.fillStyle = col.dim;
    c.textAlign = "left";
    for (const t of marks) c.fillText(this.text(t), t * scale - left + 3, AXIS / 2);
    c.strokeStyle = col.line;
    c.beginPath();
    c.moveTo(0, AXIS + 0.5);
    c.lineTo(w, AXIS + 0.5);
    c.stroke();
    if (this.cursor !== null) {
      const x = Math.round(this.cursor * scale - left) + 0.5;
      c.strokeStyle = col.cursor;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
      c.lineWidth = 1;
    }
    this.time.textContent = this.cursor === null ? `Ends at ${this.text(this.vcd.end)}. Click into the waves for the values at a time.` : `Cursor: ${this.text(this.cursor)}`;
    for (const r of this.rows) {
      if (!r.s) continue;
      const i = this.cursor === null ? r.s.data.v.length - 1 : after(r.s.data.t, this.cursor) - 1;
      r.value.textContent = this.cursor === null ? "" : shown(r.s.data.v[i], r.s.size, this.radix);
      r.box.classList.toggle("on", r.s === this.selected);
    }
  }

  signal(c, s, y, high, left, w, col) {
    const { t, v } = s.data, { scale } = this, end = this.vcd.end * scale - left, bus = s.size > 1 || s.type === "real" || s.type === "integer";
    let i = Math.max(0, after(t, left / scale) - 1);
    let before = null;
    for (; i < t.length; i++) {
      const x0 = Math.max(-2, t[i] * scale - left);
      let x1 = i + 1 < t.length ? t[i + 1] * scale - left : end;
      if (x0 > w) break;
      if (x1 - x0 < 1.5 && i + 1 < t.length) {                       // many changes in one place: a block, not a line for each
        const from = x0;
        while (i + 1 < t.length && t[i + 1] * scale - left - x0 < 3) i++;
        x1 = i + 1 < t.length ? t[i + 1] * scale - left : end;
        c.fillStyle = bus ? col.bus : col.one;
        c.globalAlpha = 0.5;
        c.fillRect(from, y, Math.max(1, Math.min(w, x1) - from), high);
        c.globalAlpha = 1;
        before = null;
        continue;
      }
      const x = Math.min(w + 2, x1), val = v[i], bad = /x/.test(val), z = /^z+$/.test(val), mid = y + high / 2;
      c.strokeStyle = bad ? col.bad : z ? col.z : bus ? col.bus : col.one;
      c.fillStyle = c.strokeStyle;
      if (!bus) {
        const level = val === "1" ? y : val === "0" ? y + high : mid;
        if (val === "1" || bad) { c.globalAlpha = 0.14; c.fillRect(x0, y, x - x0, high); c.globalAlpha = 1; }
        c.beginPath();
        if (before !== null && before !== level) { c.moveTo(x0, before); c.lineTo(x0, level); } else c.moveTo(x0, level);
        c.lineTo(x, level);
        c.stroke();
        before = level;
      } else {
        const k = Math.min(4, (x - x0) / 2);
        c.beginPath();
        if (z) { c.moveTo(x0, mid); c.lineTo(x, mid); } else {
          c.moveTo(x0, mid); c.lineTo(x0 + k, y); c.lineTo(x - k, y); c.lineTo(x, mid); c.lineTo(x - k, y + high); c.lineTo(x0 + k, y + high); c.closePath();
          c.globalAlpha = 0.1; c.fill(); c.globalAlpha = 1;
        }
        c.stroke();
        const text = shown(val, s.size, this.radix), from = Math.max(x0, 0) + 6, room = x - from - 4;
        if (room > 7) {
          c.fillStyle = bad ? col.bad : col.text;
          c.textAlign = "left";
          const fits = Math.floor(room / 7.3);
          if (text.length <= fits) c.fillText(text, from, mid + 1); else if (fits > 1) c.fillText(text.slice(0, fits - 1) + "…", from, mid + 1);
        }
      }
    }
  }

  png() {
    if (!this.vcd) return;
    const ratio = window.devicePixelRatio || 1, names = 190, out = document.createElement("canvas"), css = getComputedStyle(this.root);
    out.width = this.canvas.width + names * ratio;
    out.height = this.canvas.height;
    const c = out.getContext("2d");
    c.scale(ratio, ratio);
    c.fillStyle = css.getPropertyValue("--surface") || "#fff";
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(this.canvas, names, 0, this.canvas.width / ratio, this.canvas.height / ratio);
    c.font = "12px monospace";
    c.textBaseline = "middle";
    c.fillStyle = css.getPropertyValue("--text") || "#000";
    this.rows.forEach((r, i) => { const y = AXIS + i * ROW - this.scroll.scrollTop + ROW / 2; if (y > AXIS) c.fillText((r.s ? r.s.name : r.title).slice(0, 24), 6 + r.depth * 10, y); });
    out.toBlob((b) => b && downloadBlob(`${this.name()}-waves.png`, b), "image/png");
  }
}

/** The index of the first time later than t. */
function after(list, t) {
  let a = 0, b = list.length;
  while (a < b) { const m = (a + b) >> 1; if (list[m] <= t) a = m + 1; else b = m; }
  return a;
}
