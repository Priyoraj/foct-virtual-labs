// Octave's figure windows, above the output: a tab for every figure, the mouse for zooming, moving and turning, Save picture.
import { downloadBlob } from "/assets/js/foct.js";
import { FigureView, readFigure } from "./figure-draw.js";

const num = (v) => (Math.abs(v) >= 1e6 || (v && Math.abs(v) < 1e-4) ? v.toExponential(4) : String(+v.toPrecision(6)));

export class FiguresWindow {
  /** root: an empty element; name(): the file name of a saved picture */
  constructor(root, name) {
    Object.assign(this, { root, name, figs: new Map(), current: 0, raf: 0 });
    root.className = "gfx figs";
    root.hidden = true;
    root.innerHTML = `<div class="gfx-bar"><span class="fig-tabs" role="tablist"></span><span class="spacer"></span><span class="gfx-size" role="status"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-do="reset" title="Back to the whole picture (double click)" hidden>Reset view</button>
        <button type="button" class="btn btn-ghost btn-sm" data-do="save" title="Save the figure as a picture (PNG)">Save picture</button>
        <button type="button" class="btn btn-ghost btn-sm" data-do="big" title="Large or normal size">Enlarge</button>
        <button type="button" class="btn btn-ghost btn-sm" data-do="hide" title="Hide the figures" aria-label="Hide the figures">&times;</button></div>
      <div class="gfx-stage"><canvas tabindex="0"></canvas><span class="fig-tip" hidden></span></div>`;
    this.canvas = root.querySelector("canvas");
    this.tip = root.querySelector(".fig-tip");
    this.note = root.querySelector(".gfx-size");
    root.querySelector(".gfx-bar").addEventListener("click", (e) => {
      const what = e.target.closest("[data-do]")?.dataset.do, tab = e.target.closest("[data-fig]");
      if (tab) this.select(+tab.dataset.fig);
      if (what === "save") this.picture(this.current).then((png) => png && downloadBlob(`${this.name()}-figure${this.current}.png`, png));
      if (what === "big") this.enlarge(!root.classList.contains("big"));
      if (what === "hide") { this.enlarge(false); root.hidden = true; }
      if (what === "reset") this.resetView();
    });
    this.mouse();
    new ResizeObserver(() => this.fit()).observe(root.parentElement);
    window.addEventListener("resize", () => this.fit());
  }

  get view() { return this.figs.get(this.current); }

  /** A figure from Octave: new, or drawn again. */
  show(buffer) {
    const fig = readFigure(buffer), n = fig.h, before = this.figs.get(n);
    this.figs.set(n, new FigureView(fig, before));
    this.current = n;
    if (!before) this.tabs();
    if (this.root.hidden) { this.root.hidden = false; this.tabs(); }
    this.fit();
  }

  /** Which figures exist: the others were closed. */
  keep(list) {
    let gone = false;
    for (const n of [...this.figs.keys()]) if (!list.includes(n)) { this.figs.delete(n); gone = true; }
    if (!gone) return;
    if (!this.figs.has(this.current)) this.current = [...this.figs.keys()].pop() || 0;
    if (!this.figs.size) { this.enlarge(false); this.root.hidden = true; } else { this.tabs(); this.fit(); }
  }
  clear() { this.keep([]); }

  select(n) { this.current = n; this.tabs(); this.fit(); }

  tabs() {
    const box = this.root.querySelector(".fig-tabs");
    box.textContent = "";
    for (const n of [...this.figs.keys()].sort((a, b) => a - b)) {
      const b = document.createElement("button"), f = this.figs.get(n).fig, name = f.name ? (f.numbertitle === "off" ? f.name : `Figure ${n}: ${f.name}`) : `Figure ${n}`;
      Object.assign(b, { type: "button", className: "fig-tab" + (n === this.current ? " active" : ""), textContent: name });
      b.dataset.fig = n;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", n === this.current);
      box.append(b);
    }
    this.canvas.setAttribute("aria-label", `Figure ${this.current}`);
  }

  /** As large as the panel allows, with some lines left for the output below it. */
  fit() {
    const v = this.view;
    if (this.root.hidden || !v) return;
    const big = this.root.classList.contains("big"), room = big ? document.documentElement : this.root.parentElement;
    const high = big ? room.clientHeight - this.root.firstElementChild.offsetHeight : Math.max(140, room.clientHeight * 0.62), width = Math.floor(Math.min(room.clientWidth, high * v.W / v.H));
    this.scale = width / v.W;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${Math.round(v.H * this.scale)}px`;
    this.draw();
  }

  draw() {
    if (this.raf) return;
    const go = () => { cancelAnimationFrame(this.raf); clearTimeout(this.late); this.raf = 0; this.paint(); };
    this.raf = requestAnimationFrame(go);
    this.late = setTimeout(go, 250);                                    // (a page in the background gets no animation frames)
  }

  paint() {
    const v = this.view;
    if (!v || this.root.hidden) return;
    const k = Math.min(3, Math.max(1, window.devicePixelRatio || 1)), w = Math.round(v.W * this.scale * k), h = Math.round(v.H * this.scale * k);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    v.draw(this.canvas.getContext("2d"), this.scale * k);
    this.root.querySelector("[data-do=reset]").hidden = !v.axes.some((a) => a.zoomed);
    if (v.controls) this.note.textContent = "Buttons and other controls are not shown";
  }

  /** The figure as a file: PNG or JPEG, resolution in dots per inch. */
  picture(n, { type = "image/png", dpi = 150 } = {}) {
    const v = this.figs.get(n);
    if (!v) return Promise.resolve(null);
    const c = document.createElement("canvas"), k = Math.min(8, dpi / 72);
    c.width = Math.round(v.W * k);
    c.height = Math.round(v.H * k);
    v.draw(c.getContext("2d"), k);
    return new Promise((r) => c.toBlob(r, type, 0.92));
  }

  resetView() { this.view?.axes.forEach((a) => a.reset()); this.draw(); }

  enlarge(on) {
    this.root.classList.toggle("big", on);
    this.root.querySelector("[data-do=big]").textContent = on ? "Normal size" : "Enlarge";
    this.fit();
  }

  // ---- the mouse: a wheel zooms; dragging moves a 2D picture and turns a 3D one; resting shows the point below it
  mouse() {
    const { canvas } = this;
    let drag = null;
    const place = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale]; };
    const usable = (p) => { const a = this.view?.at(...p); return a && a.ax.tag !== "colorbar" ? a : null; };
    const limits = (a, x, y) => { const f = (l, log) => (log ? l.map((v) => 10 ** v) : l); a.user.x = f(x, a.logs[0]); a.user.y = f(y, a.logs[1]); };
    canvas.addEventListener("pointerdown", (e) => {
      const p = place(e), a = usable(p);
      if (!a || e.button) return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* gone again */ }
      const flat = a.flat && !a.user.view;
      drag = { a, p, flat, view: a.user.view || a.ax.view, x: a.lim[0], y: a.lim[1] };
      this.tip.hidden = true;
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = place(e);
      if (!drag) { this.point(p); return; }
      const { a } = drag, dx = p[0] - drag.p[0], dy = p[1] - drag.p[1];
      if (!drag.moved && Math.hypot(dx, dy) * this.scale < 4) return;
      drag.moved = true;
      if (drag.flat) {
        const sx = dx / a.box.w * (drag.x[1] - drag.x[0]) * a.dir[0], sy = -dy / a.box.h * (drag.y[1] - drag.y[0]) * a.dir[1];
        limits(a, drag.x.map((v) => v - sx), drag.y.map((v) => v - sy));
      } else {
        a.fast = true;
        a.user.view = [drag.view[0] - dx * 0.5, Math.max(-90, Math.min(90, drag.view[1] + dy * 0.5))];
        this.note.textContent = `view(${Math.round(a.user.view[0])}, ${Math.round(a.user.view[1])})`;
      }
      this.draw();
    });
    const drop = () => { if (!drag) return; if (drag.a.fast) { drag.a.fast = false; this.draw(); } drag = null; };
    canvas.addEventListener("pointerup", drop);
    canvas.addEventListener("pointercancel", drop);
    canvas.addEventListener("pointerleave", () => { this.tip.hidden = true; });
    canvas.addEventListener("dblclick", (e) => { const a = usable(place(e)); if (a) { a.reset(); this.note.textContent = ""; this.draw(); } });
    canvas.addEventListener("wheel", (e) => {
      const p = place(e), a = usable(p);
      if (!a) return;
      e.preventDefault();
      const k = 1.15 ** (e.deltaY > 0 ? 1 : -1);
      if (a.flat && !a.user.view) {
        const fx = (p[0] - a.box.x) / a.box.w, fy = 1 - (p[1] - a.box.y) / a.box.h, zoom = ([lo, hi], f, d) => { const at = lo + (hi - lo) * (d > 0 ? f : 1 - f); return [at - (at - lo) * k, at + (hi - at) * k]; };
        limits(a, zoom(a.lim[0], fx, a.dir[0]), zoom(a.lim[1], fy, a.dir[1]));
      } else a.user.scale = Math.min(20, Math.max(0.3, (a.user.scale || 1) / k));
      this.draw();
    }, { passive: false });
  }

  point(p) {
    const a = this.view?.at(...p), q = a && a.nearest(...p), t = this.tip;
    if (!q) { t.hidden = true; return; }
    t.textContent = ["x", "y", "z"].slice(0, q.v.length).map((k, i) => `${k} = ${num(q.v[i])}`).join("   ");
    t.hidden = false;
    const c = this.canvas, x = c.offsetLeft + q.x * this.scale, y = c.offsetTop + q.y * this.scale;
    t.style.left = `${Math.min(c.offsetLeft + c.offsetWidth - t.offsetWidth - 4, x + 10)}px`;
    t.style.top = `${Math.max(2, y - 30)}px`;
  }
}
