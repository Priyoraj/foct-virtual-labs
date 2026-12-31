// What a circuit gives: histogram, state, Bloch spheres, matrix
import { el } from "/assets/js/lab.js";
import { angle } from "./edits.js";

const NS = "http://www.w3.org/2000/svg", svg = (tag, props = {}, ...c) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...c); return e; };
const bits = (i, n) => i.toString(2).padStart(n, "0"), percent = (p) => `${(p * 100).toFixed(p < 0.0995 && p > 0 ? 2 : 1).replace(/\.0+$/, "")} %`, hue = (a) => `hsl(${((a * 180) / Math.PI + 360) % 360} 62% 50%)`;

/** 0.7071… → 1/√2 when it is the root of a simple fraction */
export function root(x) {
  if (x < 1e-9) return "0";
  const s = x * x;
  for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 24, 32, 64, 128, 256, 512, 1024]) {
    const k = Math.round(s * d);
    if (!k || Math.abs(s * d - k) > 1e-8 * d || k > 60) continue;
    const r = Math.sqrt(d), t = Math.sqrt(k), top = Number.isInteger(t) ? String(t) : `√${k}`;
    if (d === 1) return top;
    return `${top}/${Number.isInteger(r) ? r : `√${d}`}`;
  }
  return x.toFixed(3);
}
export function amplitude(re, im) {
  const r = Math.hypot(re, im), a = Math.atan2(im, re), size = root(r);
  if (size === "0") return "0";
  const turn = angle(a, true), one = size === "1";
  if (Math.abs(a) < 1e-9) return size;
  if (Math.abs(Math.abs(a) - Math.PI) < 1e-9) return `−${size}`;
  if (Math.abs(a - Math.PI / 2) < 1e-9) return one ? "i" : size.startsWith("1/") ? `i${size.slice(1)}` : `i·${size}`;
  if (Math.abs(a + Math.PI / 2) < 1e-9) return one ? "−i" : size.startsWith("1/") ? `−i${size.slice(1)}` : `−i·${size}`;
  return /π/.test(turn) ? `${one ? "" : size + "·"}e^(${turn.startsWith("-") ? "−" : ""}i${turn.replace("-", "")})` : `(${re.toFixed(3)}${im < 0 ? "−" : "+"}${Math.abs(im).toFixed(3)}i)`;
}

export function histogram(box, { counts, exact, shots }, { names, sure = null }) {
  const n = names.length, all = new Set([...counts.keys(), ...(exact?.keys() || [])]), list = [...all].sort((a, b) => (a < b ? -1 : 1)), max = list.reduce((m, k) => Math.max(m, (counts.get(k) || 0) / (shots || 1), exact?.get(k) || 0), 1e-9);
  const order = `<b>${names.slice().reverse().join(" ")}</b>`, head = el("p", { class: "r-head" });
  if (sure) head.innerHTML = `Nothing is measured in this circuit. This is how likely each result would be if all qubits were measured now (<b>${names.slice(0, 1)}</b> is the last digit).`;
  else if (shots === 1) head.innerHTML = `One shot gave <b>${[...counts.keys()][0]}</b>. The digits are ${order}. Run it again: chance decides anew.`;
  else head.innerHTML = `${shots.toLocaleString("en")} shots, ${list.length} different result${list.length === 1 ? "" : "s"}. The digits are ${order}.${exact ? " The dashed line is the exact chance." : ""}`;
  box.replaceChildren(head);
  if (list.length <= 16) {
    box.append(el("div", { class: "bars" }, ...list.map((k) => { const p = shots ? (counts.get(k) || 0) / shots : exact.get(k), e = exact?.get(k); return el("div", { class: "col", title: `${k}: ${shots ? `${counts.get(k) || 0} of ${shots}, ` : ""}${percent(p)}${e !== undefined ? `; exactly ${percent(e)}` : ""}` }, el("span", {}, shots ? (counts.get(k) || 0).toLocaleString("en") : percent(p)), el("div", { class: "bar", style: `height:${(p / max) * 92}%` }), e !== undefined && shots ? el("div", { class: "exact", style: `bottom:${(e / max) * 92}%` }) : null); })), el("div", { class: "bar-names" }, ...list.map((k) => el("span", {}, k))));
    return;
  }
  const best = list.map((k) => [k, shots ? (counts.get(k) || 0) / shots : exact.get(k)]).sort((a, b) => b[1] - a[1]).slice(0, 128);
  box.append(el("div", { class: "rows" }, ...best.flatMap(([k, p]) => [el("b", {}, k), el("div", { class: "bar", style: `width:${(p / best[0][1]) * 100}%` }), el("span", {}, `${shots ? (counts.get(k) || 0).toLocaleString("en") + "  " : ""}${percent(p)}`)])));
  if (list.length > 128) box.append(el("p", { class: "hint" }, `The 128 most frequent of ${list.length} results.`));
}

const dial = (re, im) => { const r = Math.hypot(re, im), a = Math.atan2(im, re), s = svg("svg", { width: 22, height: 22 }); s.append(svg("circle", { cx: 11, cy: 11, r: 9, fill: "none", stroke: "var(--border-strong)" })); if (r > 1e-6) s.append(svg("path", { d: `M11 11L${11 + 9 * Math.cos(a)} ${11 - 9 * Math.sin(a)}`, stroke: hue(a), "stroke-width": 2.6, "stroke-linecap": "round" })); return s; };
export function table(box, state, names, note) {
  const n = state.n, list = [];
  for (let i = 0; i < state.re.length; i++) { const p = state.re[i] ** 2 + state.im[i] ** 2; if (p > 1e-10) list.push([i, state.re[i], state.im[i], p]); }
  const all = n <= 4 ? Array.from({ length: 2 ** n }, (_, i) => [i, state.re[i], state.im[i], state.re[i] ** 2 + state.im[i] ** 2]) : list.length > 256 ? [...list].sort((a, b) => b[3] - a[3]).slice(0, 256) : list;
  const ket = list.length <= 16 ? list.map(([i, re, im], k) => { let a = amplitude(re, im); const minus = a.startsWith("−"); if (minus) a = a.slice(1); if (a === "1") a = ""; return `${k ? (minus ? " − " : " + ") : minus ? "−" : ""}${a}|${bits(i, n)}⟩`; }).join("") : `a superposition of ${list.length.toLocaleString("en")} basis states`;
  box.replaceChildren(el("p", { class: "r-head" }, note, ` The digits are ${names.slice().reverse().join(" ")}: ${names[0]} is the last one.`), el("div", { class: "ket" }, `|ψ⟩ = ${ket}`),
    el("table", { class: "amps" }, el("tr", {}, ...["State", "Amplitude", "Phase", "Chance", ""].map((h) => el("th", {}, h))), ...all.map(([i, re, im, p]) => el("tr", {}, el("td", {}, `|${bits(i, n)}⟩`), el("td", { title: `${re.toFixed(6)} ${im < 0 ? "−" : "+"} ${Math.abs(im).toFixed(6)}i` }, amplitude(re, im)), el("td", { title: p > 1e-10 ? `${((Math.atan2(im, re) * 180) / Math.PI).toFixed(1)}°` : "" }, dial(re, im)), el("td", { class: "p" }, el("div", { style: `width:${p * 100}%` })), el("td", {}, percent(p))))),
    list.length > all.length ? el("p", { class: "hint" }, `The ${all.length} most likely of ${list.length}.`) : "");
}

export function spheres(box, state, names) {
  const C = 80, R = 62, X = (x, y) => C - x * R * 0.42 + y * R, Y = (x, z) => C + x * R * 0.36 - z * R;
  box.replaceChildren(el("p", { class: "r-head" }, "The arrow of each qubit. On the surface, the qubit has a state of its own; a shorter arrow means that it is entangled with others."), el("div", { class: "spheres" }, ...names.slice(0, 16).map((name, q) => {
    const [x, y, z] = state.bloch(q), r = Math.hypot(x, y, z), s = svg("svg", { width: 180, height: 164, viewBox: "0 0 180 164" }), line = (x1, y1, z1, x2, y2, z2, cls) => svg("path", { d: `M${X(x1, y1)} ${Y(x1, z1)}L${X(x2, y2)} ${Y(x2, z2)}`, class: cls });
    s.append(svg("circle", { cx: C, cy: C, r: R, class: "ball" }), svg("ellipse", { cx: C, cy: C, rx: R, ry: R * 0.36 }), line(-1, 0, 0, 1, 0, 0, "axis"), line(0, -1, 0, 0, 1, 0, "axis"), line(0, 0, -1, 0, 0, 1, "axis"));
    for (const [t, a, b, c, dx, dy] of [["|0⟩", 0, 0, 1, -10, -5], ["|1⟩", 0, 0, -1, -10, 15], ["x", 1, 0, 0, -11, 9], ["y", 0, 1, 0, 6, 4]]) s.append(svg("text", { x: X(a, b) + dx, y: Y(a, c) + dy }, t));
    if (r > 0.02) s.append(line(0, 0, 0, x, y, z, "arrow"), svg("circle", { cx: X(x, y), cy: Y(x, z), r: 5, class: "tip" })); else s.append(svg("circle", { cx: C, cy: C, r: 5, class: "tip" }));
    const th = r > 1e-6 ? (Math.acos(Math.max(-1, Math.min(1, z / r))) * 180) / Math.PI : 0, ph = Math.hypot(x, y) > 1e-6 ? (Math.atan2(y, x) * 180) / Math.PI : 0;
    return el("div", { class: "sphere" }, el("b", {}, name), s, el("span", {}, r > 0.999 ? `θ = ${th.toFixed(0)}°, φ = ${ph.toFixed(0)}°` : r < 0.001 ? "length 0: fully entangled or random" : `length ${r.toFixed(2)}`), el("br"), `chance of 1: ${percent((1 - z) / 2)}`);
  })));
}

export function matrix(box, U, n, why) {
  if (!U) { box.replaceChildren(el("p", { class: "r-head" }, why)); return; }
  const small = n <= 3, cell = ([re, im]) => { const r = Math.hypot(re, im); return r < 1e-9 ? "transparent" : `color-mix(in srgb, ${hue(Math.atan2(im, re))} ${Math.round(r * 78)}%, transparent)`; };
  box.replaceChildren(el("p", { class: "r-head" }, `The whole circuit is one matrix with ${2 ** n} rows. The column is the state that goes in, the row the one that comes out. Strong colours are large amplitudes; the colour is the phase.`),
    el("table", { class: `u${small ? "" : " dense"}` }, small ? el("tr", {}, el("th", {}), ...U.map((_, j) => el("th", {}, `|${bits(j, n)}⟩`))) : null, ...U.map((r, i) => el("tr", {}, small ? el("th", {}, `|${bits(i, n)}⟩`) : null, ...r.map((v, j) => el("td", { style: `background:${cell(v)}`, title: `|${bits(j, n)}⟩ → |${bits(i, n)}⟩: ${amplitude(...v)}` }, small ? amplitude(...v) : ""))))));
}
