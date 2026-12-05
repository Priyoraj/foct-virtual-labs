// FoCT Virtual Labs - IoT Lab: what the parts' controls are made of (sliders, buttons, readouts), for parts.js, chips.js
// and partner.js.
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** A slider in a part's controls: returns the input. */
export function slider(p, key, label, min, max, step, fmt, onInput) {
  const l = document.createElement("label");
  l.className = "pc";
  l.innerHTML = `<span>${esc(label)}</span><input type="range" min="${min}" max="${max}" step="${step}"><b></b>`;
  const input = l.querySelector("input"), out = l.querySelector("b");
  input.dataset.key = key;            // (a check sets it by its key)
  input.value = String(p.props[key]);
  const show = () => { out.textContent = fmt(Number(input.value)); };
  input.addEventListener("input", () => { p.props[key] = Number(input.value); show(); onInput(Number(input.value)); p.changed(); });
  show();
  p.ctl.appendChild(l);
  return input;
}
/** A button in a part's controls, held down while pressed. */
export function holdButton(p, label, down, up) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "pbtn"; b.textContent = label;
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add("on"); down(); });
  const release = () => { if (b.classList.contains("on")) { b.classList.remove("on"); up(); } };
  b.addEventListener("pointerup", release);
  b.addEventListener("pointercancel", release);
  p.ctl.appendChild(b);
  return b;
}
export function readout(p) { const r = document.createElement("div"); r.className = "pread"; p.ctl.appendChild(r); return r; }
/** Press-and-hold on an element of the drawing. */
export function pressable(el, down, up) {
  el.style.cursor = "pointer";
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); down(); });
  el.addEventListener("pointerup", () => up());
  el.addEventListener("pointercancel", () => up());
}
export const set = (el, attr, v) => { if (el && el.getAttribute(attr) !== String(v)) el.setAttribute(attr, v); };
export const text = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
