// Draws a figure of Octave on a canvas from its graphics objects (octave-lab.m sends them): axes in 2D and 3D, lines, patches,
// surfaces, images, scatter plots, texts with TeX marks. Lengths are in points of the figure, whose usual size is 560 x 420.

const dec = new TextDecoder();
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const FAMILY = 'Arial, "Liberation Sans", Helvetica, sans-serif';

/** The figure as octave-lab.m writes it: numbers first, then JSON that points into them, then where the JSON starts. */
export function readFigure(buffer) {
  const u = new Uint8Array(buffer), start = +dec.decode(u.subarray(u.length - 16));
  return JSON.parse(dec.decode(u.subarray(start, u.length - 16)), (k, v) => {
    if (!v || typeof v !== "object" || v.at === undefined || !v.size) return v;
    const n = v.size.reduce((a, b) => a * b, 1);
    return { size: v.size, cls: v.class, data: v.kind === "u" ? new Uint8Array(buffer, v.at, n) : new Float64Array(buffer, v.at, n) };
  });
}

// ------------------------------------------------------------------ colours
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const isColor = (c) => Array.isArray(c) && c.length === 3;

/** cdata -> colour of element k: a colormap index, or red, green, blue in planes (or columns). */
function colors(c, ax, mapping, truecolor) {
  const { data, size, cls } = c, map = ax.colormap, n = map.size[0], [lo, hi] = ax.clim, count = truecolor ? data.length / 3 : data.length;
  if (truecolor) {
    const f = cls === "uint8" ? 1 / 255 : cls === "uint16" ? 1 / 65535 : 1;
    return (k) => [data[k] * f, data[k + count] * f, data[k + 2 * count] * f].map((x) => Math.min(1, Math.max(0, x)));
  }
  const direct = mapping === "direct", zero = direct && /^u?int/.test(cls) ? 0 : 1;
  const at = (v) => (direct ? Math.floor(v) - zero : hi > lo ? Math.floor((v - lo) / (hi - lo) * n) : 0);
  return (k) => {
    const v = data[k];
    if (v !== v) return null;
    const i = Math.min(n - 1, Math.max(0, at(v)));
    return [map.data[i], map.data[i + n], map.data[i + 2 * n]];
  };
}

// ------------------------------------------------------------------ text with TeX marks
const SIGNS = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π",
  rho: "ρ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ", phi: "φ", varphi: "ϕ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "ϒ", Phi: "Φ",
  Psi: "Ψ", Omega: "Ω", infty: "∞", pm: "±", mp: "∓", times: "×", div: "÷", cdot: "⋅", ast: "∗", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", cong: "≅", propto: "∝",
  partial: "∂", nabla: "∇", int: "∫", sum: "∑", prod: "∏", surd: "√", sqrt: "√", circ: "∘", deg: "°", degree: "°", bullet: "•", rightarrow: "→", to: "→", leftarrow: "←", uparrow: "↑", downarrow: "↓", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", in: "∈", ni: "∋", notin: "∉", subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇", cup: "∪", cap: "∩", forall: "∀", exists: "∃", neg: "¬", wedge: "∧", vee: "∨",
  oplus: "⊕", otimes: "⊗", angle: "∠", perp: "⊥", mid: "∣", ldots: "…", dots: "…", cdots: "⋯", Re: "ℜ", Im: "ℑ", aleph: "ℵ", hbar: "ħ", ell: "ℓ", prime: "′", copyright: "©", clubsuit: "♣", diamondsuit: "♦", heartsuit: "♥", spadesuit: "♠", langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉" };

function runs(text, how, base) {
  const out = [];
  const push = (t, st) => { const l = out[out.length - 1]; if (l && l.st === st) l.t += t; else out.push({ t, st }); };
  if (how === "none") { push(text, base); return out; }
  if (how === "latex") text = text.replace(/\$+/g, "").replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2").replace(/\\(left|right|displaystyle|mathrm|mathbf|text|textbf|textrm|,|;|!|quad)\b ?/g, "").replace(/\\[,;!]/g, " ");
  const group = (s, i) => { let d = 0; for (let k = i; k < s.length; k++) { if (s[k] === "\\") k++; else if (s[k] === "{") d++; else if (s[k] === "}" && !--d) return k; } return s.length; };
  const walk = (s, st) => {
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === "\\") {
        const m = /^\\([A-Za-z]+|[^])?/.exec(s.slice(i)), w = m[1] || "\\";
        i += m[0].length;
        if (w === "bf") st = { ...st, bold: true }; else if (w === "it" || w === "sl") st = { ...st, italic: true }; else if (w === "rm") st = { ...st, bold: false, italic: false };
        else if (/^(fontsize|fontname|color)$/.test(w)) {
          const a = /^(\[[^\]]*\])?\{([^}]*)\}/.exec(s.slice(i));
          if (a) { i += a[0].length; if (w === "fontsize" && +a[2]) st = { ...st, size: +a[2] }; if (w === "color") st = { ...st, color: a[1] ? css(a[2].split(/[ ,]+/).map(Number)) : a[2] }; }
        } else push(SIGNS[w] || (w.length > 1 ? "\\" + w : w), st);
        continue;
      }
      if (c === "{") { const e = group(s, i); walk(s.slice(i + 1, e), st); i = e + 1; continue; }
      if (c === "}") { i++; continue; }
      if ((c === "^" || c === "_") && i + 1 < s.length) {
        const cmd = /^\\[A-Za-z]+/.exec(s.slice(i + 1)), e = s[i + 1] === "{" ? group(s, i + 1) : 0, part = e ? s.slice(i + 2, e) : cmd ? cmd[0] : s[i + 1];
        walk(part, { ...st, size: st.size * 0.72, dy: st.dy + (c === "^" ? -0.42 : 0.22) * st.size });
        i = e ? e + 1 : i + 1 + part.length;
        continue;
      }
      push(c, st);
      i++;
    }
  };
  walk(text, base);
  return out;
}
const font = (st) => `${st.italic ? "italic " : ""}${st.bold ? "bold " : ""}${st.size}px ${st.family}`;

/** Lines of text at (x, y): o = { size, bold, italic, font, color, ha, va, rot, how, box, edge }. Returns its width and height. */
function drawText(g, lines, x, y, o) {
  const base = { size: o.size, bold: o.bold, italic: o.italic, dy: 0, family: o.font && o.font !== "*" ? `"${o.font}", ${FAMILY}` : FAMILY };
  const parts = lines.map((l) => { const r = runs(l, o.how, base); let w = 0; for (const p of r) { g.font = font(p.st); p.w = g.measureText(p.t).width; w += p.w; } return { r, w }; });
  const width = Math.max(0, ...parts.map((p) => p.w)), step = o.size * 1.2, height = step * lines.length;
  if (o.measure) return { width, height };
  g.save();
  g.translate(x, y);
  if (o.rot) g.rotate(-o.rot * Math.PI / 180);
  const top = o.va === "top" || o.va === "cap" ? 0 : o.va === "middle" ? -height / 2 : o.va === "baseline" ? -step * 0.8 - (lines.length - 1) * step : -height, left = o.ha === "center" ? -width / 2 : o.ha === "right" ? -width : 0;
  if (o.box || o.edge) {
    const m = o.margin ?? 3;
    if (o.box) { g.fillStyle = o.box; g.fillRect(left - m, top - m, width + 2 * m, height + 2 * m); }
    if (o.edge) { g.strokeStyle = o.edge; g.lineWidth = o.lw || 0.8; g.setLineDash([]); g.strokeRect(left - m, top - m, width + 2 * m, height + 2 * m); }
  }
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  parts.forEach((p, k) => {
    let at = o.ha === "center" ? -p.w / 2 : o.ha === "right" ? -p.w : 0;
    for (const { t, st, w } of p.r) { g.font = font(st); g.fillStyle = st.color || o.color; g.fillText(t, at, top + step * (k + 0.8) + st.dy); at += w; }
  });
  g.restore();
  return { width, height };
}

// ------------------------------------------------------------------ lines and markers
const width = (lw) => Math.max(0.9, (lw || 0.5) * 1.25);
function dashes(style, lw) {
  const k = Math.max(1, width(lw));
  return style === "--" ? [6 * k, 4 * k] : style === ":" ? [1.2 * k, 2.8 * k] : style === "-." ? [6 * k, 2.6 * k, 1.2 * k, 2.6 * k] : [];
}

function marker(g, shape, x, y, s, fill, edge) {
  const r = s / 2;
  g.beginPath();
  switch (shape) {
    case "o": g.arc(x, y, r, 0, 7); break;
    case ".": g.arc(x, y, Math.max(1, s / 5), 0, 7); if (edge) { g.fillStyle = edge; g.fill(); } return;
    case "+": g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); fill = null; break;
    case "x": { const d = r * 0.8; g.moveTo(x - d, y - d); g.lineTo(x + d, y + d); g.moveTo(x - d, y + d); g.lineTo(x + d, y - d); fill = null; break; }
    case "*": for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; g.moveTo(x - r * Math.cos(a), y - r * Math.sin(a)); g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } fill = null; break;
    case "_": g.moveTo(x - r, y); g.lineTo(x + r, y); fill = null; break;
    case "|": g.moveTo(x, y - r); g.lineTo(x, y + r); fill = null; break;
    case "s": case "square": { const d = r * 0.9; g.rect(x - d, y - d, 2 * d, 2 * d); break; }
    case "d": case "diamond": g.moveTo(x, y - r * 1.1); g.lineTo(x + r * 0.85, y); g.lineTo(x, y + r * 1.1); g.lineTo(x - r * 0.85, y); g.closePath(); break;
    case "p": case "pentagram": case "h": case "hexagram": {
      const n = shape[0] === "p" ? 5 : 6, q = n === 5 ? 0.382 : 0.577;
      for (let k = 0; k < 2 * n; k++) { const a = k * Math.PI / n - Math.PI / 2, d = k % 2 ? r * q : r; g[k ? "lineTo" : "moveTo"](x + d * Math.cos(a), y + d * Math.sin(a)); }
      g.closePath();
      break;
    }
    case "^": case "v": case "<": case ">": {
      const a = { "^": -90, v: 90, "<": 180, ">": 0 }[shape] * Math.PI / 180;
      for (let k = 0; k < 3; k++) g[k ? "lineTo" : "moveTo"](x + r * 1.1 * Math.cos(a + k * 2.0944), y + r * 1.1 * Math.sin(a + k * 2.0944));
      g.closePath();
      break;
    }
    default: return;
  }
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (edge) { g.strokeStyle = edge; g.stroke(); }
}

// ------------------------------------------------------------------ one axes object
const nice = (x) => { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
const short = (v) => (v === 0 ? "0" : Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4 ? v.toExponential(2).replace(/\.?0+e/, "e") : String(+v.toPrecision(6)));

export class AxesView {
  constructor(ax, W, H) {
    Object.assign(this, { ax, W, H, user: {}, dots: [] });
    this.legend = ax.tag === "legend";
    this.flat = !(ax.view && (Math.abs(ax.view[1] - 90) > 1e-9 || ax.view[0] % 360));
    const f = { normalized: [W, H], pixels: [1, 1], points: [1, 1], inches: [72, 72], centimeters: [28.35, 28.35], characters: [6, 12] }[ax.units] || [W, H], [x, y, w, h] = ax.position;
    this.pos = { x: x * f[0], y: H - (y + h) * f[1], w: w * f[0], h: h * f[1] };
  }

  get zoomed() { return !!(this.user.x || this.user.y || this.user.view || this.user.scale); }
  reset() { this.user = {}; }

  /** The way from numbers to places on the paper. */
  measure() {
    const { ax, user, pos } = this, L = (k) => { let [a, b] = user[k] || ax[k + "lim"]; if (ax[k + "scale"] === "log") { a = Math.log10(Math.max(a, 1e-300)); b = Math.log10(Math.max(b, 1e-300)); } return a === b ? [a - 0.5, b + 0.5] : [a, b]; };
    const lx = L("x"), ly = L("y"), lz = L("z"), logs = ["x", "y", "z"].map((k) => ax[k + "scale"] === "log"), dir = ["x", "y", "z"].map((k) => (ax[k + "dir"] === "reverse" ? -1 : 1));
    this.lim = [lx, ly, lz]; this.logs = logs; this.dir = dir;
    const dar = ax.dataaspectratiomode === "manual", pbar = ax.plotboxaspectratiomode === "manual";
    const tx = logs[0] ? Math.log10 : (v) => v, ty = logs[1] ? Math.log10 : (v) => v, tz = logs[2] ? Math.log10 : (v) => v;
    if (this.flat && !user.view) {
      let b = pos;
      if (dar || pbar) {
        const first = user.x || user.y ? { x: ax.xlim, y: ax.ylim } : null, rx = first ? first.x[1] - first.x[0] : lx[1] - lx[0], ry = first ? first.y[1] - first.y[0] : ly[1] - ly[0];
        const a = dar ? (rx / ax.dataaspectratio[0]) / (ry / ax.dataaspectratio[1]) : ax.plotboxaspectratio[0] / ax.plotboxaspectratio[1], w = Math.min(pos.w, pos.h * a), h = w / a;
        b = { x: pos.x + (pos.w - w) / 2, y: pos.y + (pos.h - h) / 2, w, h };
      }
      this.box = b;
      const kx = b.w / (lx[1] - lx[0]) * dir[0], ky = -b.h / (ly[1] - ly[0]) * dir[1], x0 = dir[0] > 0 ? b.x : b.x + b.w, y0 = dir[1] > 0 ? b.y + b.h : b.y;
      this.px = (x) => x0 + (tx(x) - lx[0]) * kx;
      this.py = (y) => y0 + (ty(y) - ly[0]) * ky;
      this.at = (x, y) => [this.px(x), this.py(y), 0];
      this.back = (px, py) => { const x = (px - x0) / kx + lx[0], y = (py - y0) / ky + ly[0]; return [logs[0] ? 10 ** x : x, logs[1] ? 10 ** y : y]; };
      return;
    }
    // 3D: a box of the size pb, seen from azimuth and elevation, then fitted into the place of the axes
    const [az, el] = (user.view || ax.view).map((d) => d * Math.PI / 180), ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), range = [lx[1] - lx[0], ly[1] - ly[0], lz[1] - lz[0]];
    let pb = dar ? range.map((r, i) => r / ax.dataaspectratio[i]) : pbar ? ax.plotboxaspectratio : [1, 1, 1];
    const big = Math.max(...pb);
    pb = pb.map((p) => p / big);
    const turn = (u, v, w) => [u * ca + v * sa, -u * se * sa + v * se * ca + w * ce, u * ce * sa - v * ce * ca + w * se];
    const corners = [-0.5, 0.5].flatMap((u) => [-0.5, 0.5].flatMap((v) => [-0.5, 0.5].map((w) => turn(u * pb[0], v * pb[1], w * pb[2]))));
    const ex = 2 * Math.max(...corners.map((c) => c[0])), ey = 2 * Math.max(...corners.map((c) => c[1]));
    let kx = pos.w / ex, ky = pos.h / ey;
    if (dar || pbar) kx = ky = Math.min(kx, ky);
    kx *= user.scale || 1; ky *= user.scale || 1;
    const cx = pos.x + pos.w / 2, cy = pos.y + pos.h / 2;
    this.box = pos;
    this.eye = turn;
    this.towards = [ce * sa, -ce * ca, se];
    this.pb = pb;
    /** from the box (-0.5 .. 0.5 in every direction) to the paper */
    this.cube = (u, v, w) => { const t = turn(u * pb[0], v * pb[1], w * pb[2]); return [cx + t[0] * kx, cy - t[1] * ky, t[2]]; };
    const mx = (lx[0] + lx[1]) / 2, my = (ly[0] + ly[1]) / 2, mz = (lz[0] + lz[1]) / 2;
    this.inBox = (x, y, z) => [(tx(x) - mx) / range[0] * dir[0], (ty(y) - my) / range[1] * dir[1], (tz(z) - mz) / range[2] * dir[2]];
    // what is outside the limits is not shown
    const cut = Object.values(user).length === 0 || user.view || user.scale, edge = 0.5 + 1e-6;
    this.at = (x, y, z = 0) => { const p = this.inBox(x, y, z); return cut && (Math.abs(p[0]) > edge || Math.abs(p[1]) > edge || Math.abs(p[2]) > edge) ? [NaN, NaN, NaN] : this.cube(...p); };
  }

  /** Tick places (as numbers of the axis) and their labels. */
  ticks(k) {
    const { ax } = this, i = "xyz".indexOf(k), [lo, hi] = this.lim[i], log = this.logs[i], eps = (hi - lo) * 1e-6, t = (v) => (log ? Math.log10(v) : v);
    let places, labels = null;
    if (this.user[k] && ax[k + "tickmode"] !== "manual") {
      places = [];
      if (log && hi - lo > 1.5) for (let e = Math.ceil(lo - 1e-9); e <= hi + 1e-9; e += Math.max(1, Math.round((hi - lo) / 6))) places.push(10 ** e);
      else { const a = log ? 10 ** lo : lo, b = log ? 10 ** hi : hi, s = nice((b - a) / 6); for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-9; v += s) places.push(Math.abs(v) < s * 1e-9 ? 0 : v); }
      labels = places.map((v) => (log && Number.isInteger(+Math.log10(v).toFixed(9)) ? `10^{${Math.round(Math.log10(v))}}` : short(v)));
    } else {
      places = list(ax[k + "tick"]);
      const l = list(ax[k + "ticklabel"]);
      labels = places.map((v, n) => (l.length ? String(l[n % l.length] ?? "") : ""));
      if (ax[k + "ticklabelmode"] === "manual" && l.length < places.length) labels = places.map((v, n) => String(l[n] ?? ""));
    }
    const minor = [];
    if (ax[k + "minortick"] === "on" || ax[k + "minorgrid"] === "on") {
      if (log) { for (let e = Math.floor(lo); e <= hi; e++) for (let m = 2; m < 10; m++) { const v = e + Math.log10(m); if (v > lo && v < hi) minor.push(v); } } else {
        const p = places.map(t), s = p.length > 1 ? (p[1] - p[0]) / 5 : 0;
        if (s > 0) for (let v = p[0] - 5 * s; v < hi; v += s) if (v > lo) minor.push(v);
      }
    }
    const major = places.map((v, n) => [t(v), labels[n]]).filter(([v]) => v >= lo - eps && v <= hi + eps);
    return { major, minor };
  }

  color(c) { return isColor(c) ? css(c) : null; }
  textOf(o, more = {}) {
    const lines = list(o.string).flatMap((s) => String(s).split("\n"));
    return [lines, { size: o.fontsize || 10, bold: o.fontweight === "bold", italic: /italic|oblique/.test(o.fontangle), font: o.fontname, color: this.color(o.color) || "#000", ha: o.horizontalalignment, va: o.verticalalignment, rot: o.rotation, how: o.interpreter,
      box: this.color(o.backgroundcolor), edge: this.color(o.edgecolor), lw: o.linewidth, margin: o.margin, ...more }];
  }

  draw(g) {
    this.measure();
    this.dots = [];
    if (this.flat && !this.user.view) this.draw2D(g); else this.draw3D(g);
    g.setLineDash([]);
  }

  // ---------------------------------------------------------------- 2D
  draw2D(g) {
    const { ax, box: b } = this, on = ax.visible !== "off", X = this.ticks("x"), Y = this.ticks("y");
    const px = (v) => (this.dir[0] > 0 ? b.x + (v - this.lim[0][0]) / (this.lim[0][1] - this.lim[0][0]) * b.w : b.x + b.w - (v - this.lim[0][0]) / (this.lim[0][1] - this.lim[0][0]) * b.w);
    const py = (v) => (this.dir[1] > 0 ? b.y + b.h - (v - this.lim[1][0]) / (this.lim[1][1] - this.lim[1][0]) * b.h : b.y + (v - this.lim[1][0]) / (this.lim[1][1] - this.lim[1][0]) * b.h);
    const grid = () => {
      if (!on) return;
      const line = (style, alpha) => { g.strokeStyle = css(isColor(ax.gridcolor) ? ax.gridcolor : [0.15, 0.15, 0.15], alpha); g.lineWidth = 0.7; g.setLineDash(dashes(style, 0.5)); g.beginPath(); };
      line(ax.minorgridlinestyle, 0.16);
      if (ax.xminorgrid === "on") for (const v of X.minor) { g.moveTo(px(v), b.y); g.lineTo(px(v), b.y + b.h); }
      if (ax.yminorgrid === "on") for (const v of Y.minor) { g.moveTo(b.x, py(v)); g.lineTo(b.x + b.w, py(v)); }
      g.stroke();
      line(ax.gridlinestyle, Math.max(0.15, ax.gridalpha || 0.15));
      if (ax.xgrid === "on") for (const [v] of X.major) { g.moveTo(px(v), b.y); g.lineTo(px(v), b.y + b.h); }
      if (ax.ygrid === "on") for (const [v] of Y.major) { g.moveTo(b.x, py(v)); g.lineTo(b.x + b.w, py(v)); }
      g.stroke();
      g.setLineDash([]);
    };
    if (on && isColor(ax.color)) { g.fillStyle = css(ax.color); g.fillRect(b.x, b.y, b.w, b.h); }
    if (ax.layer !== "top") grid();
    const texts = [];
    g.save();
    g.beginPath();
    g.rect(b.x - 0.6, b.y - 0.6, b.w + 1.2, b.h + 1.2);
    this.clip = () => g.clip();
    for (const o of this.flatten(ax.children)) this.object2D(g, o, texts);
    g.restore();
    if (ax.layer === "top") grid();
    if (on) this.frame(g, X, Y, px, py);
    for (const o of texts) this.text(g, o);
    this.labels2D(g, X, Y, on);
  }

  flatten(kids) { return list(kids).flatMap((o) => (o.type === "hggroup" || o.type === "hgtransform" ? this.flatten(o.children) : [o])); }

  frame(g, X, Y, px, py) {
    const { ax, box: b } = this, tl = Math.max(b.w, b.h) * (list(ax.ticklength)[0] ?? 0.01), out = ax.tickdir === "out" ? -1 : 1, colorbar = ax.tag === "colorbar";
    g.lineWidth = width(ax.linewidth); g.setLineDash([]);
    const zero = (k, f, lo, hi) => Math.min(hi, Math.max(lo, f(Math.min(this.lim[k][1], Math.max(this.lim[k][0], 0)))));
    const top = ax.xaxislocation === "top", right = ax.yaxislocation === "right", ox = /origin|zero/.test(ax.xaxislocation), oy = /origin|zero/.test(ax.yaxislocation);
    const yAt = ox ? zero(1, py, b.y, b.y + b.h) : top ? b.y : b.y + b.h, xAt = oy ? zero(0, px, b.x, b.x + b.w) : right ? b.x + b.w : b.x, xc = this.color(ax.xcolor), yc = this.color(ax.ycolor), full = ax.box === "on";
    if (this.legend) { if (full) { g.strokeStyle = xc || "#000"; g.strokeRect(b.x, b.y, b.w, b.h); } return; }
    const both = (list_, f, d) => { for (const v of list_) f(v, d); };
    if (xc) {
      g.strokeStyle = xc; g.beginPath(); g.moveTo(b.x, yAt); g.lineTo(b.x + b.w, yAt);
      if (full) { const o = top ? b.y + b.h : b.y; g.moveTo(b.x, o); g.lineTo(b.x + b.w, o); }
      const s = (top ? 1 : -1) * out, mark = (v, d) => { const x = px(v); g.moveTo(x, yAt); g.lineTo(x, yAt + s * d); if (full && !ox && out > 0) { const o = top ? b.y + b.h : b.y; g.moveTo(x, o); g.lineTo(x, o - s * d); } };
      both(X.major.map((t) => t[0]), mark, tl); if (ax.xminortick === "on") both(X.minor, mark, tl / 2);
      g.stroke();
    }
    if (yc) {
      g.strokeStyle = yc; g.beginPath(); g.moveTo(xAt, b.y); g.lineTo(xAt, b.y + b.h);
      if (full) { const o = right ? b.x : b.x + b.w; g.moveTo(o, b.y); g.lineTo(o, b.y + b.h); }
      const s = (right ? -1 : 1) * out, d0 = colorbar ? Math.min(tl, b.w / 3) : tl, mark = (v, d) => { const y = py(v); g.moveTo(xAt, y); g.lineTo(xAt + s * d, y); if (full && !oy && out > 0) { const o = right ? b.x : b.x + b.w; g.moveTo(o, y); g.lineTo(o - s * d, y); } };
      both(Y.major.map((t) => t[0]), mark, d0); if (ax.yminortick === "on") both(Y.minor, mark, d0 / 2);
      g.stroke();
    }
    const size = ax.fontsize || 10, pad = 3 + (out < 0 ? tl : 0), look = { size, bold: ax.fontweight === "bold", italic: ax.fontangle === "italic", font: ax.fontname, how: ax.ticklabelinterpreter };
    this.room = { x: 0, y: 0 };
    const turn = +ax.xticklabelrotation || 0;
    if (xc) for (const [v, t] of X.major) if (t) { const m = drawText(g, [t], px(v), yAt + (top ? -pad : pad), { ...look, color: xc, ha: turn ? (turn > 0 !== top ? "right" : "left") : "center", va: turn ? "middle" : top ? "bottom" : "top", rot: turn }); this.room.x = Math.max(this.room.x, turn ? Math.abs(Math.sin(turn * Math.PI / 180)) * m.width + size * 0.7 : m.height); }
    if (yc) for (const [v, t] of Y.major) if (t) { const m = drawText(g, [t], xAt + (right ? pad + 1 : -pad - 1), py(v), { ...look, color: yc, ha: right ? "left" : "right", va: "middle" }); this.room.y = Math.max(this.room.y, m.width); }
    this.room.x += pad; this.room.y += pad + 1;
  }

  labels2D(g, X, Y, on) {
    const { ax, box: b } = this, room = this.room || { x: 0, y: 0 }, top = ax.xaxislocation === "top", right = ax.yaxislocation === "right", cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const put = (o, x, y, more) => { if (o && list(o.string).join("") !== "") drawText(g, this.textOf(o)[0], x, y, this.textOf(o, more)[1]); };
    if (on) {
      put(ax.xlabel, cx, top ? b.y - room.x - 2 : b.y + b.h + room.x + 2, { ha: "center", va: top ? "bottom" : "top", rot: 0 });
      put(ax.ylabel, right ? b.x + b.w + room.y + 4 : b.x - room.y - 4, cy, { ha: "center", va: right ? "top" : "bottom", rot: ax.ylabel?.rotation ?? 90 });
    }
    // without axes the title belongs to the picture, which may fill only the middle of its place
    let above = b.y;
    if (!on) { const tops = this.flatten(ax.children).filter((o) => o.type === "image" && o.cdata).map((o) => { const y = list(o.ydata), m = o.cdata.size[0]; return Math.min(this.py((y[0] ?? 1) - 0.5), this.py((y.length > 1 ? y[y.length - 1] : (y[0] ?? 1) + m - 1) + 0.5)); }); if (tops.length) above = Math.max(b.y, Math.min(...tops)); }
    put(ax.title, cx, above - (ax.tag === "polaraxes" ? 17 : 5) - (top && on ? room.x : 0), { ha: "center", va: "bottom", rot: 0 });
  }

  text(g, o) {
    const p = list(o.position), b = this.box, [lines, look] = this.textOf(o);
    let x, y;
    if (o.units === "normalized") { x = b.x + p[0] * b.w; y = b.y + b.h - p[1] * b.h; } else if (o.units === "data" || !o.units) [x, y] = this.at(p[0], p[1], p[2] || 0); else { x = b.x + p[0]; y = b.y + b.h - p[1]; }
    if (isFinite(x) && isFinite(y)) drawText(g, lines, x, y, look);
  }

  object2D(g, o, texts) {
    switch (o.type) {
      case "text": texts.push(o); break;
      case "line": {
        const { xdata: x, ydata: y } = o;
        if (!x || !y) break;
        const n = Math.min(x.data.length, y.data.length), xs = new Float64Array(n), ys = new Float64Array(n);
        for (let i = 0; i < n; i++) { xs[i] = this.px(x.data[i]); ys[i] = this.py(y.data[i]); }
        this.path(g, o, xs, ys, o.clipping !== "off" && !this.legend);
        if (!this.legend) this.dots.push({ xs, ys, x: x.data, y: y.data });
        break;
      }
      case "image": this.image(g, o); break;
      case "patch": case "surface": case "scatter": { g.save(); if (!this.legend) this.clipBox(g); const p = this.painter(g, o); if (p) for (let k = 0; k < p.count; k++) p.paint(k); g.restore(); break; }
    }
  }
  clipBox(g) { const b = this.box; g.beginPath(); g.rect(b.x - 0.6, b.y - 0.6, b.w + 1.2, b.h + 1.2); g.clip(); }

  /** A curve with its markers. */
  path(g, o, xs, ys, clip) {
    const n = xs.length, color = this.color(o.color), far = 4000, b = this.box, lim = { l: b.x - 0.5, r: b.x + b.w + 0.5, t: b.y - 0.5, d: b.y + b.h + 0.5 };
    if (o.linestyle !== "none" && color) {
      g.save();
      if (clip) this.clipBox(g);
      g.strokeStyle = color; g.lineWidth = width(o.linewidth); g.lineJoin = "round"; g.setLineDash(dashes(o.linestyle, o.linewidth));
      g.beginPath();
      let pen = false, lx = 0, ly = 0;
      const step = n > 60000 ? Math.ceil(n / 60000) : 1;
      for (let i = 0; i < n; i += step) {
        const x = xs[i], y = ys[i];
        if (!(Math.abs(x) < 1e7 && Math.abs(y) < 1e7)) { if (x === x && y === y && pen) g.lineTo(Math.max(-far, Math.min(far, x)), Math.max(-far, Math.min(far, y))); pen = false; continue; }
        const away = pen && ((x < lim.l && lx < lim.l) || (x > lim.r && lx > lim.r) || (y < lim.t && ly < lim.t) || (y > lim.d && ly > lim.d));
        if (!pen || (away && clip)) g.moveTo(x, y); else g.lineTo(x, y);
        pen = true; lx = x; ly = y;
      }
      g.stroke();
      g.restore();
    }
    if (o.marker && o.marker !== "none") {
      const edge = o.markeredgecolor === "none" ? null : this.color(o.markeredgecolor) || color, fill = o.markerfacecolor === "auto" ? this.color(this.ax.color) || "#fff" : this.color(o.markerfacecolor);
      g.lineWidth = width(o.linewidth); g.setLineDash([]);
      for (let i = 0; i < n; i++) if (xs[i] === xs[i] && ys[i] === ys[i] && (!clip || (xs[i] >= lim.l && xs[i] <= lim.r && ys[i] >= lim.t && ys[i] <= lim.d))) marker(g, o.marker, xs[i], ys[i], o.markersize || 6, fill, edge);
    }
  }

  image(g, o) {
    const c = o.cdata;
    if (!c || !this.ax.colormap) return;
    const [m, n, planes] = c.size;
    if (!o.canvas) {
      const im = document.createElement("canvas"), color = colors(c, this.ax, o.cdatamapping, planes === 3), px = new ImageData(n, m), a = o.alphadata && o.alphadata.data.length === m * n ? o.alphadata.data : null, all = o.alphadata && o.alphadata.data.length === 1 ? o.alphadata.data[0] : 1;
      im.width = n; im.height = m;
      for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const q = color(i + j * m), k = 4 * (j + i * n); if (q) { px.data[k] = q[0] * 255 + 0.5; px.data[k + 1] = q[1] * 255 + 0.5; px.data[k + 2] = q[2] * 255 + 0.5; px.data[k + 3] = 255 * (a ? a[i + j * m] : all); } }
      im.getContext("2d").putImageData(px, 0, 0);
      o.canvas = im;
    }
    const ends = (v, k) => { const d = list(v), a = d[0] ?? 1, b = d.length > 1 ? d[d.length - 1] : a + k - 1, s = k > 1 ? (b - a) / (k - 1) : 1; return [a - s / 2, b + s / 2]; };
    const [x0, x1] = ends(o.xdata, n), [y0, y1] = ends(o.ydata, m), p = this.at(x0, y0), q = this.at(x1, y0), r = this.at(x0, y1);
    g.save();
    if (this.flat && !this.user.view) this.clipBox(g);
    g.transform((q[0] - p[0]) / n, (q[1] - p[1]) / n, (r[0] - p[0]) / m, (r[1] - p[1]) / m, p[0], p[1]);
    const shown = Math.abs(q[0] - p[0]) * (g.getTransform ? 1 : 1);
    g.imageSmoothingEnabled = shown < n * 0.8;
    g.drawImage(o.canvas, 0, 0);
    g.restore();
  }

  // ---------------------------------------------------------------- patches, surfaces, scatter: many small parts
  /** { count, depth(k), paint(k) } of an object: its parts can be painted from back to front. */
  painter(g, o) {
    return o.type === "surface" ? this.surface(g, o) : o.type === "patch" ? this.patch(g, o) : this.scatter(g, o);
  }

  scatter(g, o) {
    const x = o.xdata, y = o.ydata, z = o.zdata, c = o.cdata, s = o.sizedata;
    if (!x || !y) return null;
    const n = x.data.length, xs = new Float64Array(n), ys = new Float64Array(n), ds = new Float64Array(n), per = c && (c.size[0] === n && c.size[1] === 3 && n !== 1 ? "rgb" : c.data.length === n && n !== 3 ? "map" : c.data.length === 3 ? "one" : c.data.length === n ? "map" : "one");
    for (let i = 0; i < n; i++) [xs[i], ys[i], ds[i]] = this.at(x.data[i], y.data[i], z ? z.data[i] : 0);
    const map = per === "map" && this.ax.colormap ? colors(c, this.ax, "scaled", false) : null, own = (i) => (per === "rgb" ? [c.data[i], c.data[i + n], c.data[i + 2 * n]] : per === "map" ? map && map(i) : c ? Array.from(c.data.subarray(0, 3)) : [0, 0, 1]);
    const pick = (spec, alpha, i) => (spec === "none" ? null : isColor(spec) ? css(spec, alpha) : own(i) && css(own(i), alpha));
    this.dots.push({ xs, ys, x: x.data, y: y.data, z: z && z.data });
    return { count: n, depth: (i) => ds[i] + 1e-3, paint: (i) => { if (!isFinite(xs[i]) || !isFinite(ys[i])) return; g.lineWidth = width(o.linewidth); g.setLineDash([]); marker(g, o.marker || "o", xs[i], ys[i], Math.sqrt((s ? s.data[s.data.length === 1 ? 0 : i] : 36)), pick(o.markerfacecolor, o.markerfacealpha ?? 1, i), pick(o.markeredgecolor, o.markeredgealpha ?? 1, i)); } };
  }

  patch(g, o) {
    const F = o.faces, V = o.vertices;
    if (!F || !V) return null;
    const nf = F.size[0], per = F.size[1], nv = V.size[0], has3 = V.size[1] > 2, xs = new Float64Array(nv), ys = new Float64Array(nv), ds = new Float64Array(nv), C = o.facevertexcdata;
    for (let i = 0; i < nv; i++) [xs[i], ys[i], ds[i]] = this.at(V.data[i], V.data[i + nv], has3 ? V.data[i + 2 * nv] : 0);
    const rows = C ? C.size[0] : 0, color = C && this.ax.colormap ? colors(C, this.ax, o.cdatamapping, C.size[1] === 3) : null, light = this.lights && o.facelighting !== "none" && has3;
    const face = (k) => { const r = []; for (let j = 0; j < per; j++) { const v = F.data[k + j * nf]; if (v === v && v > 0) r.push(v - 1); } return r; };
    const flat = (k, f) => (color ? color(rows === nf && rows !== nv ? k : rows === 1 ? 0 : rows === nf && o.facecolor === "flat" && rows !== nv ? k : f[0]) : null);
    const mean = (f) => { const q = f.map((v) => color(rows === 1 ? 0 : v)).filter(Boolean); return q.length ? [0, 1, 2].map((i) => q.reduce((a, c) => a + c[i], 0) / q.length) : null; };
    const shade = (c, f) => (light && c && f.length > 2 ? this.lit(c, this.normal(...[0, 1, 2].map((i) => [V.data[f[i]], V.data[f[i] + nv], V.data[f[i] + 2 * nv]])), o) : c);
    const path = (f) => { g.beginPath(); f.forEach((v, i) => g[i ? "lineTo" : "moveTo"](xs[v], ys[v])); };
    return {
      count: nf, depth: (k) => { const f = face(k); return f.reduce((a, v) => a + ds[v], 0) / (f.length || 1); },
      paint: (k) => {
        const f = face(k);
        if (!f.length) return;
        const closed = f.length > 2;
        if (closed && o.facecolor !== "none") {
          const c = isColor(o.facecolor) ? o.facecolor : o.facecolor === "interp" && color && rows === nv ? null : flat(k, f);
          if (c) { path(f); g.closePath(); g.fillStyle = css(shade(c, f), o.facealpha ?? 1); g.fill(); if (o.edgecolor === "none" && nf > 1 && (o.facealpha ?? 1) === 1) { g.strokeStyle = g.fillStyle; g.lineWidth = 0.5; g.setLineDash([]); g.stroke(); } } else if (o.facecolor === "interp" && color) this.blend(g, f.map((v) => [xs[v], ys[v]]), f.map((v) => color(v)), nf > 400 ? 1 : 8, o.facealpha ?? 1);
        }
        if (o.edgecolor !== "none" && o.linestyle !== "none") {
          g.lineWidth = width(o.linewidth); g.setLineDash(dashes(o.linestyle, o.linewidth)); g.lineJoin = "round";
          if (o.edgecolor === "interp" && color && rows === nv) for (let i = 0; i < f.length - (closed ? 0 : 1); i++) { const a = f[i], b = f[(i + 1) % f.length], c = mean([a, b]); if (c && xs[a] === xs[a] && xs[b] === xs[b]) { g.strokeStyle = css(c); g.beginPath(); g.moveTo(xs[a], ys[a]); g.lineTo(xs[b], ys[b]); g.stroke(); } } else {
            const c = isColor(o.edgecolor) ? o.edgecolor : flat(k, f);
            if (c) { path(f); if (closed) g.closePath(); g.strokeStyle = css(c, o.edgealpha ?? 1); g.stroke(); }
          }
        }
        if (o.marker && o.marker !== "none") for (const v of f) { const c = isColor(o.edgecolor) ? o.edgecolor : color ? color(rows === nv ? v : 0) : [0, 0, 0]; g.setLineDash([]); g.lineWidth = width(o.linewidth); marker(g, o.marker, xs[v], ys[v], o.markersize || 6, this.color(o.markerfacecolor), this.color(o.markeredgecolor) || (c && css(c))); }
      },
    };
  }

  /** A polygon whose corners have colours: cut into small pieces of one colour each. */
  blend(g, pts, cs, k, alpha) {
    if (cs.some((c) => !c)) return;
    for (let t = 1; t + 1 < pts.length; t++) {
      const A = pts[0], B = pts[t], C = pts[t + 1], a = cs[0], b = cs[t], c = cs[t + 1], at = (u, v) => [A[0] + (B[0] - A[0]) * u + (C[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v];
      for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) for (const up of j < k - i - 1 ? [1, 0] : [1]) {
        const p = up ? [[i, j], [i + 1, j], [i, j + 1]] : [[i + 1, j], [i + 1, j + 1], [i, j + 1]], u = (p[0][0] + p[1][0] + p[2][0]) / 3 / k, v = (p[0][1] + p[1][1] + p[2][1]) / 3 / k;
        g.beginPath(); p.forEach(([x, y], n) => { const q = at(x / k, y / k); g[n ? "lineTo" : "moveTo"](q[0], q[1]); }); g.closePath();
        g.fillStyle = css([0, 1, 2].map((n) => a[n] * (1 - u - v) + b[n] * u + c[n] * v), alpha); g.fill(); if (alpha === 1) { g.strokeStyle = g.fillStyle; g.lineWidth = 0.5; g.setLineDash([]); g.stroke(); }
      }
    }
  }

  surface(g, o) {
    const Z = o.zdata, X = o.xdata, Y = o.ydata, C = o.cdata;
    if (!Z || !X || !Y) return null;
    const [m, n] = Z.size, full = (A) => A.size[0] === m && A.size[1] === n, fx = full(X), fy = full(Y), N = m * n, xs = new Float64Array(N), ys = new Float64Array(N), ds = new Float64Array(N);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < m; i++, k++) [xs[k], ys[k], ds[k]] = this.at(fx ? X.data[k] : X.data[j], fy ? Y.data[k] : Y.data[i], Z.data[k]);
    const cm = C ? C.size[0] : 0, cn = C ? C.size[1] : 0, color = C && this.ax.colormap ? colors(C, this.ax, o.cdatamapping, C.size[2] === 3) : null, same = cm === m && cn === n;
    const cAt = (i, j) => (color ? color(same ? i + j * m : Math.min(cm - 1, Math.floor(i / Math.max(1, m - 1) * cm)) + Math.min(cn - 1, Math.floor(j / Math.max(1, n - 1) * cn)) * cm) : null);
    const mid = (...c) => (c.some((x) => !x) ? null : [0, 1, 2].map((q) => c.reduce((a, x) => a + x[q], 0) / c.length)), alpha = typeof o.facealpha === "number" ? o.facealpha : 1, light = this.lights && o.facelighting !== "none";
    const P = (k) => [fx ? X.data[k] : X.data[Math.floor(k / m)], fy ? Y.data[k] : Y.data[k % m], Z.data[k]], qm = m - 1, count = qm * (n - 1), edges = o.edgecolor !== "none" && o.linestyle !== "none", fine = count > 1500, half = o.meshstyle;
    // lighting gouraud: every corner looks where the surface around it does (a closed surface goes on at its seam)
    const normals = [], shut = (a, b) => { const p = P(a), q = P(b); return p.every((x, i) => Math.abs(x - q[i]) < 1e-9 * (1 + Math.abs(x))); }, ring = light && o.facelighting === "gouraud" && n > 2 && shut(Math.floor(m / 2), Math.floor(m / 2) + (n - 1) * m);
    const smooth = light && o.facelighting === "gouraud" ? (i, j) => (normals[i + j * m] ||= (() => { const l = ring && j === 0 ? n - 2 : Math.max(0, j - 1), r = ring && j === n - 1 ? 1 : Math.min(n - 1, j + 1), u = Math.max(0, i - 1), d = Math.min(m - 1, i + 1); return this.normal(P(u + j * m), P(d + j * m), P(i + l * m), P(i + r * m)); })()) : null;
    return {
      count, depth: (q) => { const j = Math.floor(q / qm), k = q % qm + j * m; return (ds[k] + ds[k + 1] + ds[k + m] + ds[k + m + 1]) / 4; },
      paint: (q) => {
        const j = Math.floor(q / qm), i = q % qm, k = i + j * m, a = k, b = k + 1, c = k + m + 1, d = k + m;
        if (!(xs[a] + xs[b] + xs[c] + xs[d] + ys[a] + ys[b] + ys[c] + ys[d] < Infinity)) return;
        const quad = () => { g.beginPath(); g.moveTo(xs[a], ys[a]); g.lineTo(xs[b], ys[b]); g.lineTo(xs[c], ys[c]); g.lineTo(xs[d], ys[d]); g.closePath(); };
        if (o.facecolor !== "none") {
          let f = isColor(o.facecolor) ? o.facecolor : o.facecolor === "interp" && same ? mid(cAt(i, j), cAt(i + 1, j), cAt(i + 1, j + 1), cAt(i, j + 1)) : cAt(i, j);
          if (f) {
            if (o.facecolor === "interp" && same && !fine && !light) this.blend(g, [[xs[a], ys[a]], [xs[b], ys[b]], [xs[c], ys[c]], [xs[d], ys[d]]], [cAt(i, j), cAt(i + 1, j), cAt(i + 1, j + 1), cAt(i, j + 1)], count > 500 ? 3 : 6, alpha); else {
              if (light && smooth) { this.blend(g, [a, b, c, d].map((v) => [xs[v], ys[v]]), [[a, i, j], [b, i + 1, j], [c, i + 1, j + 1], [d, i, j + 1]].map(([v, p, q]) => this.lit(isColor(o.facecolor) ? o.facecolor : o.facecolor === "interp" && same ? cAt(p, q) || f : f, smooth(p, q), o)), count > 2500 ? 1 : count > 800 ? 2 : 4, alpha); if (!edges) return; } else {
              if (light) f = this.lit(f, this.normal(P(a), P(c), P(b), P(d)), o);
              quad(); g.fillStyle = css(f, alpha); g.fill();
              if (!edges && alpha === 1) { g.strokeStyle = g.fillStyle; g.lineWidth = 0.6; g.setLineDash([]); g.stroke(); }
              }
            }
          }
        }
        if (edges) {
          const e = isColor(o.edgecolor) ? o.edgecolor : o.edgecolor === "interp" && same ? mid(cAt(i, j), cAt(i + 1, j + 1)) : cAt(i, j);
          if (!e) return;
          g.strokeStyle = css(e, o.edgealpha ?? 1); g.lineWidth = isColor(o.edgecolor) ? Math.max(0.5, (o.linewidth || 0.5) * 1.1) : width(o.linewidth); g.setLineDash(dashes(o.linestyle, o.linewidth));
          if (half === "row" || half === "column") { g.beginPath(); if (half === "column") { g.moveTo(xs[a], ys[a]); g.lineTo(xs[b], ys[b]); g.moveTo(xs[d], ys[d]); g.lineTo(xs[c], ys[c]); } else { g.moveTo(xs[a], ys[a]); g.lineTo(xs[d], ys[d]); g.moveTo(xs[b], ys[b]); g.lineTo(xs[c], ys[c]); } } else quad();
          g.stroke();
        }
      },
    };
  }

  /** The direction in which a small flat part looks: its corners p, q, r, or its diagonals p-q and r-s. */
  normal(p, q, r, s) {
    const at = (v) => this.inBox(...v).map((x, i) => x * this.pb[i]), P = at(p), Q = at(q), R = at(r), S = s && at(s), a = [0, 1, 2].map((i) => Q[i] - P[i]), b = [0, 1, 2].map((i) => (S ? S[i] - R[i] : R[i] - P[i]));
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = Math.hypot(...N) || 1;
    return N.map((x) => x / len);
  }

  /** The colour c of a part that looks towards N, under the lights. */
  lit(c, N, o) {
    const eye = this.towards;
    if (N[0] * eye[0] + N[1] * eye[1] + N[2] * eye[2] < 0) N = N.map((x) => -x);
    let k = o.ambientstrength ?? 0.3, shine = 0;
    for (const L of this.lights) {
      const nl = N[0] * L[0] + N[1] * L[1] + N[2] * L[2];
      if (nl <= 0) continue;
      k += (o.diffusestrength ?? 0.6) * nl;
      const rv = 2 * nl * (N[0] * eye[0] + N[1] * eye[1] + N[2] * eye[2]) - (L[0] * eye[0] + L[1] * eye[1] + L[2] * eye[2]);
      if (rv > 0) shine += (o.specularstrength ?? 0.9) * rv ** (o.specularexponent ?? 10) * 0.6;
    }
    return c.map((x) => Math.min(1, x * k + shine));
  }

  // ---------------------------------------------------------------- 3D
  draw3D(g) {
    const { ax } = this, on = ax.visible !== "off", T = { x: this.ticks("x"), y: this.ticks("y"), z: this.ticks("z") }, e = this.towards, wall = [e[0] > 0 ? -0.5 : 0.5, e[1] > 0 ? -0.5 : 0.5, e[2] > 0 ? -0.5 : 0.5];
    const part = (k, v) => ((v - this.lim[k][0]) / (this.lim[k][1] - this.lim[k][0]) - 0.5) * this.dir[k], P = (k, a, b, c) => { const q = [0, 0, 0]; q[k] = a; q[(k + 1) % 3] = b; q[(k + 2) % 3] = c; return this.cube(...q); };
    const line = (p, q) => { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); };
    if (on) {
      if (isColor(ax.color)) for (let k = 0; k < 3; k++) { if (Math.abs(e[k]) < 1e-6) continue; g.beginPath(); [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([b, c], i) => { const p = P(k, wall[k], b, c); g[i ? "lineTo" : "moveTo"](p[0], p[1]); }); g.closePath(); g.fillStyle = css(ax.color); g.fill(); }
      g.strokeStyle = css(isColor(ax.gridcolor) ? ax.gridcolor : [0.15, 0.15, 0.15], 0.18); g.lineWidth = 0.7; g.setLineDash(dashes(ax.gridlinestyle, 0.5)); g.beginPath();
      "xyz".split("").forEach((k, i) => {                                          // the lines of a tick run over the two walls that touch its axis
        if (ax[k + "grid"] !== "on") return;
        const j = (i + 1) % 3, l = (i + 2) % 3;
        for (const [v] of T[k].major) { const a = part(i, v), q = (x, y) => { const p = [0, 0, 0]; p[i] = a; p[j] = x; p[l] = y; return this.cube(...p); }; line(q(wall[j], -0.5), q(wall[j], 0.5)); line(q(-0.5, wall[l]), q(0.5, wall[l])); }
      });
      g.stroke();
      g.strokeStyle = css([0.15, 0.15, 0.15], 0.35); g.setLineDash([]); g.beginPath();
      for (let k = 0; k < 3; k++) if (Math.abs(e[k]) > 1e-6) { const c = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([b, d]) => P(k, wall[k], b, d)); c.forEach((p, i) => line(p, c[(i + 1) % 4])); }
      g.stroke();
    }
    const objects = this.flatten(ax.children), texts = objects.filter((o) => o.type === "text");
    this.lights = objects.filter((o) => o.type === "light").map((o) => { const p = o.style === "local" ? this.inBox(...o.position) : o.position.map((x, i) => x / ((this.lim[i][1] - this.lim[i][0]) || 1) * this.dir[i]), n = Math.hypot(...p) || 1; return p.map((x) => x / n); });
    if (!this.lights.length) this.lights = null;
    for (const o of objects) if (o.type === "image") this.image(g, o);
    const parts = objects.filter((o) => /^(patch|surface|scatter)$/.test(o.type)).map((o) => this.painter(g, o)).filter(Boolean), solid = parts.length > 0;
    for (const o of objects) {
      if (o.type !== "line" || !o.xdata || !o.ydata) continue;
      const n = Math.min(o.xdata.data.length, o.ydata.data.length), xs = new Float64Array(n), ys = new Float64Array(n), ds = new Float64Array(n), z = o.zdata && o.zdata.data;
      for (let i = 0; i < n; i++) [xs[i], ys[i], ds[i]] = this.at(o.xdata.data[i], o.ydata.data[i], z ? z[i] : 0);
      this.dots.push({ xs, ys, x: o.xdata.data, y: o.ydata.data, z });
      if (!solid) { this.path(g, o, xs, ys, false); continue; }
      const color = this.color(o.color), dash = dashes(o.linestyle, o.linewidth);
      let run = 0;
      const upto = Float64Array.from(xs, (x, i) => (run += i && x === x && xs[i - 1] === xs[i - 1] ? Math.hypot(x - xs[i - 1], ys[i] - ys[i - 1]) : 0));
      if (o.linestyle !== "none" && color) parts.push({ count: Math.max(0, n - 1), depth: (i) => (ds[i] + ds[i + 1]) / 2 + 0.012, paint: (i) => { if (!(xs[i] + xs[i + 1] + ys[i] + ys[i + 1] < Infinity)) return; g.strokeStyle = color; g.lineWidth = width(o.linewidth); g.lineCap = dash.length ? "butt" : "round"; g.setLineDash(dash); g.lineDashOffset = upto[i]; g.beginPath(); g.moveTo(xs[i], ys[i]); g.lineTo(xs[i + 1], ys[i + 1]); g.stroke(); g.lineDashOffset = 0; } });
      if (o.marker && o.marker !== "none") parts.push({ count: n, depth: (i) => ds[i] + 0.015, paint: (i) => { if (!(xs[i] + ys[i] < Infinity)) return; g.setLineDash([]); g.lineWidth = width(o.linewidth); marker(g, o.marker, xs[i], ys[i], o.markersize || 6, this.color(o.markerfacecolor), o.markeredgecolor === "none" ? null : this.color(o.markeredgecolor) || color); } });
    }
    if (parts.length) {
      const total = parts.reduce((a, p) => a + p.count, 0), depth = new Float64Array(total), order = new Uint32Array(total), first = [];
      let i = 0;
      for (const p of parts) { first.push(i); for (let k = 0; k < p.count; k++, i++) { const d = p.depth(k); depth[i] = d === d ? d : -Infinity; order[i] = i; } }
      order.sort((a, b) => depth[a] - depth[b] || a - b);
      const owner = (x) => { let lo = 0, hi = first.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (first[m] <= x) lo = m; else hi = m - 1; } return lo; };
      const step = this.fast && total > 14000 ? Math.ceil(total / 9000) : 1;                    // while it is being turned
      for (let q = 0; q < total; q += step) { const x = order[q], w = first.length === 1 ? 0 : owner(x); parts[w].paint(x - first[w]); }
    }
    g.setLineDash([]); g.lineCap = "butt";
    if (on) this.frame3D(g, T, P, line, part, wall);
    for (const o of texts) this.text(g, o);
    const b = this.box, t = ax.title;
    if (t && list(t.string).join("") !== "") drawText(g, this.textOf(t)[0], b.x + b.w / 2, b.y - 5, this.textOf(t, { ha: "center", va: "bottom", rot: 0 })[1]);
  }

  frame3D(g, T, P, line, part, wall) {
    const { ax } = this, size = ax.fontsize || 10, look = { size, bold: ax.fontweight === "bold", font: ax.fontname, how: ax.ticklabelinterpreter }, mid = this.cube(0, 0, 0);
    if (ax.box === "on") { g.strokeStyle = css([0.15, 0.15, 0.15], 0.8); g.lineWidth = 0.8; g.beginPath(); for (let k = 0; k < 3; k++) for (const b of [-0.5, 0.5]) for (const c of [-0.5, 0.5]) line(P(k, -0.5, b, c), P(k, 0.5, b, c)); g.stroke(); }
    ["x", "y", "z"].forEach((k, i) => {
      const color = this.color(ax[k + "color"]);
      if (!color) return;
      const edges = [-0.5, 0.5].flatMap((b) => [-0.5, 0.5].map((c) => { const a = P(i, -0.5, b, c), z = P(i, 0.5, b, c); return { b, c, a, z, m: [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2] }; }));
      // x and y: the lowest edge on the paper; z: the one farthest to the left
      const E = edges.sort((p, q) => (i < 2 ? q.m[1] - p.m[1] || q.a[2] + q.z[2] - p.a[2] - p.z[2] : p.m[0] - q.m[0] || q.m[1] - p.m[1]))[0], len = Math.hypot(E.z[0] - E.a[0], E.z[1] - E.a[1]);
      if (len < 12) return;
      // outwards, away from the middle of the box
      let nx = -(E.z[1] - E.a[1]) / len, ny = (E.z[0] - E.a[0]) / len;
      if (nx * (E.m[0] - mid[0]) + ny * (E.m[1] - mid[1]) < 0) { nx = -nx; ny = -ny; }
      g.strokeStyle = color; g.lineWidth = width(ax.linewidth); g.beginPath(); line(E.a, E.z);
      let room = 0;
      const every = Math.max(1, Math.ceil(T[k].major.length * (i === 2 ? size * 1.15 : size * 1.9 * Math.abs(ny) + size * 1.1 * Math.abs(nx)) / len));
      T[k].major.forEach(([v, t], n) => {
        const p = P(i, part(i, v), E.b, E.c);
        line(p, [p[0] + nx * 4, p[1] + ny * 4]);
        if (t && n % every === 0) { const m = drawText(g, [t], p[0] + nx * 7, p[1] + ny * 7, { ...look, color, ha: nx < -0.35 ? "right" : nx > 0.35 ? "left" : "center", va: ny > 0.6 ? "top" : ny < -0.6 ? "bottom" : "middle" }); room = Math.max(room, Math.abs(nx) * m.width + Math.abs(ny) * m.height); }
      });
      g.stroke();
      const l = ax[k + "label"];
      if (l && list(l.string).join("") !== "") { const d = room + 11, s = i === 2; drawText(g, this.textOf(l)[0], E.m[0] + nx * d, E.m[1] + ny * d, this.textOf(l, s ? { ha: "center", va: nx < 0 ? "bottom" : "top", rot: 90 } : { ha: nx < -0.35 ? "right" : nx > 0.35 ? "left" : "center", va: "top", rot: 0 })[1]); }
    });
  }

  /** The point of a curve next to a place on the paper: [x, y, z?] and where it is. */
  nearest(x, y) {
    let best = null, d = 14 * 14;
    for (const c of this.dots) { const n = c.xs.length, step = n > 50000 ? Math.ceil(n / 50000) : 1; for (let i = 0; i < n; i += step) { const q = (c.xs[i] - x) ** 2 + (c.ys[i] - y) ** 2; if (q < d) { d = q; best = { x: c.xs[i], y: c.ys[i], v: [c.x[i], c.y[i], ...(c.z ? [c.z[i]] : [])] }; } } }
    return best;
  }
  contains(x, y) { const b = this.box || this.pos; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }
}

/** The small version of Octave does not know how large a text is, so it cannot lay out a legend: done here, the way the full
 *  version does it. Its children come as icons (a line, its marker, a patch) followed by their text. */
function layLegend(view, axes, g) {
  const { ax } = view, main = axes.find((a) => a.ax.h === ax.of), items = [];
  let icons = [];
  for (const o of list(ax.children)) if (o.type === "text") { if (list(o.string).join("")) items.push({ icons, text: o }); icons = []; } else icons.push(o);
  if (!main || !items.length) return;
  const size = ax.fontsize || 9, row = size * 1.14, at = (v) => ({ size: [1, v.length], cls: "double", data: Float64Array.from(v) }), across = ax.orientation === "horizontal", b = main.pos, where = ax.location || "northeast";
  for (const i of items) i.w = drawText(g, list(i.text.string), 0, 0, { size, how: i.text.interpreter, measure: true }).width + 21;
  const W = across ? items.reduce((s, i) => s + i.w + 4, 3) : Math.max(...items.map((i) => i.w)) + 6, H = (across ? 1 : items.length) * row + 4;
  let x = 3;
  items.forEach((i, n) => {
    const y = 2 + row * ((across ? 0 : n) + 0.5);
    i.text.position = [x + 18, y, 0]; i.text.units = "data"; i.text.verticalalignment = "middle"; i.text.horizontalalignment = "left"; i.text.fontsize = size;
    i.icons.forEach((o, k) => {
      if (o.type === "patch") Object.assign(o, { faces: at([1, 2, 3, 4]), vertices: { size: [4, 2], cls: "double", data: Float64Array.of(x, x + 15, x + 15, x, y - row * 0.31, y - row * 0.31, y + row * 0.31, y + row * 0.31) } });
      else if (k || o.type === "scatter") Object.assign(o, { xdata: at([x + 7.5]), ydata: at([y]) }); else Object.assign(o, { xdata: at([x, x + 15]), ydata: at([y, y]) });
      if (o.zdata) o.zdata = null;
    });
    if (across) x += i.w + 4;
  });
  const out = /outside/.test(where), m = 6, left = /west/.test(where), right = /east/.test(where) || where === "best", top = /north/.test(where) || where === "best", low = /south/.test(where);
  if (out && !main.shrunk) {                                                    // beside the axes: they give up the room
    main.shrunk = true;
    if (left || right) { b.w -= W + 2 * m - Math.max(0, right ? view.W - b.x - b.w : b.x - 40) + 4; if (left) b.x += W + 2 * m; } else { b.h -= H + 3 * m; if (top) b.y += H + 3 * m; }
  }
  const px = left ? (out ? b.x - W - 40 : b.x + m) : right ? (out ? b.x + b.w + m : b.x + b.w - W - m) : b.x + (b.w - W) / 2, py = top ? (out && !left && !right ? b.y - H - m : b.y + m) : low ? (out && !left && !right ? b.y + b.h + 24 : b.y + b.h - H - m) : b.y + (b.h - H) / 2;
  view.pos = { x: px, y: py, w: W, h: H };
  Object.assign(ax, { xlim: [0, W], ylim: [0, H], ydir: "reverse", xdir: "normal", xscale: "linear", yscale: "linear", dataaspectratiomode: "auto", plotboxaspectratiomode: "auto" });
}

/** A whole figure. */
export class FigureView {
  constructor(fig, before) {
    this.fig = fig;
    const p = list(fig.position);
    this.W = Math.max(80, p[2] || 560); this.H = Math.max(60, p[3] || 420);
    this.axes = list(fig.children).filter((o) => o.type === "axes").map((o) => new AxesView(o, this.W, this.H));
    if (fig.plain) for (const a of this.axes) if (a.legend) layLegend(a, this.axes, document.createElement("canvas").getContext("2d"));
    // the same axes drawn again (a program that animates, or adds to it): the student's view of it stays
    if (before) for (const a of this.axes) { const old = before.axes.find((b) => b.ax.h === a.ax.h); if (old && old.user.view && String(old.ax.view) === String(a.ax.view)) a.user = { view: old.user.view, scale: old.user.scale }; }
    this.controls = list(fig.children).some((o) => /^ui/.test(o.type));
  }
  draw(g, scale) {
    g.save();
    g.scale(scale, scale);
    g.fillStyle = isColor(this.fig.color) ? css(this.fig.color) : "#fff";
    g.fillRect(0, 0, this.W, this.H);
    for (const a of this.axes) if (a.pos.w > 0 && a.pos.h > 0) a.draw(g);
    g.restore();
  }
  at(x, y) { return this.axes.filter((a) => !a.legend && a.contains(x, y)).pop() || null; }
}
