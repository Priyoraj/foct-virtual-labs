// FoCT Virtual Labs - 8086 Microprocessor Lab: the bench on screen. The boards on J1 and J2 (LEDs and switches,
// 7-segment display, stepper motor, traffic lights, DAC with an oscilloscope, ADC with knobs, keypad, LCD) and the
// chips (8253 with its OUT waveforms and a speaker, 8259 with IR buttons, 8279 with its keys and display, 8251 with a
// terminal and the TxD waveform). Everything reacts to the program as it runs, and the switches, knobs, keys and IR
// buttons go back to it.
import { BOARDS, PRESETS, SEG7, StepperBoard } from "./devices.js";
import { escapeHtml, toast } from "/assets/js/foct.js";

const esc = escapeHtml;
const h4 = (v) => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
const h2 = (v) => (v & 0xFF).toString(16).toUpperCase().padStart(2, "0");
const NS = "http://www.w3.org/2000/svg";
const SEGS = [[10, 2, 20, 5], [31, 7, 5, 24], [31, 38, 5, 24], [10, 63, 20, 5], [4, 38, 5, 24], [4, 7, 5, 24], [10, 32.5, 20, 5]];

function digitSvg(cls = "") {
  return `<svg viewBox="0 0 46 72" width="34" height="54" class="dig ${cls}"><g transform="skewX(-6) translate(6 0)">${SEGS.map(([x, y, w, hh], k) => `<rect data-s="${k}" x="${x}" y="${y}" width="${w}" height="${hh}" rx="2.5"/>`).join("")}<circle data-s="7" cx="40" cy="66" r="3.2"/></g></svg>`;
}
function setDigit(svg, segs, glow = null) {
  const els = svg.querySelectorAll("[data-s]");
  els.forEach((el) => {
    const k = Number(el.dataset.s), b = glow ? glow[k] : (segs >> k) & 1 ? 1 : 0;
    el.setAttribute("fill", b > 0.04 ? `rgba(255,${40 + 30 * b | 0},20,${0.25 + 0.75 * b})` : "#3a0b0b");
    el.style.filter = b > 0.5 ? "drop-shadow(0 0 3px #ff3b1f)" : "";
  });
}

export class BenchView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.cards = {}; this.speakerOn = false; this.cars = []; this.scopeDiv = 1000;
    this.root = document.createElement("div");
    this.root.className = "bench";
    el.appendChild(this.root);
    this.rebuild();
    this.anim();
  }
  get bench() { return this.lab.bench; }
  moveTo(container) { if (this.root.parentElement !== container) container.appendChild(this.root); this.update(true); }
  now() { return this.lab.machine.now(); }

  rebuild() {
    const b = this.bench, p = PRESETS[b.preset];
    const range = (key, n) => `${h4(p[key][0])}H-${h4(p[key][0] + (n - 1) * p[key][1])}H`;
    this.root.innerHTML = `
      <div class="benchbar">
        <span>Ports: <b>${esc(p.label)}</b></span>
        <button class="btn btn-sm" data-b="ports" title="Change the port addresses">Ports&hellip;</button>
        <button class="btn btn-sm" data-b="speaker" title="The 8253's OUT1 drives a speaker">${this.speakerOn ? "Speaker on" : "Speaker off"}</button>
        <button class="btn btn-sm" data-b="reset" title="Reset the chips and boards (like the kit's RESET)">Reset chips</button>
        <span class="spacer"></span><span>Plug a board into J1 or J2 (the two 8255s); the chips below are always there.</span>
      </div>
      <div class="benchgrid">
        ${[0, 1].map((j) => `<div class="card" data-j="${j}">
          <h4>J${j + 1} &middot; 8255 PPI-${j + 1} <span class="portline">${range(j ? "ppi2" : "ppi1", 4)}</span><span class="spacer"></span>
            <select data-plug="${j}" aria-label="Board on J${j + 1}"><option value="">(nothing)</option>${Object.entries(BOARDS).map(([k, x]) => `<option value="${k}" ${b.boards[j] && b.boards[j].kind === k ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></h4>
          <div class="art" data-art="${j}"></div>
          <div class="regline" data-ppi="${j}"></div>
          <div class="pins" data-pins="${j}"></div>
        </div>`).join("")}
        <div class="card" data-chip="pit"><h4>8253 timer <span class="portline">${range("pit", 4)}</span></h4>
          <canvas class="scope" data-pitscope height="150"></canvas>
          <div class="regline" data-pit></div>
          <div class="pins">CLK0-2 = 1.5 MHz. OUT0 &rarr; 8259 IR0, OUT1 &rarr; speaker, OUT2 &rarr; 8251 clock. GATE: <label><input type="checkbox" data-gate="0" checked>0</label> <label><input type="checkbox" data-gate="1" checked>1</label> <label><input type="checkbox" data-gate="2" checked>2</label></div></div>
        <div class="card" data-chip="pic"><h4>8259 interrupt controller <span class="portline">${range("pic", 2)}</span></h4>
          <div data-picbits></div>
          <div class="irbtns">${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<button data-ir="${n}" title="Raise IR${n} (hold for a level)">IR${n}</button>`).join("")} <button data-nmi title="The 8086's NMI pin (INT 2)">NMI</button></div>
          <div class="pins" data-picnote></div></div>
        <div class="card" data-chip="kdc"><h4>8279 keyboard / display <span class="portline">${range("kdc", 2)}</span></h4>
          <div class="display7" data-kdcdisp>${[0, 1, 2, 3, 4, 5, 6, 7].map(() => digitSvg()).join("")}</div>
          <div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">
            <div class="keypad" data-kdckeys>${"0123456789ABCDEF".split("").map((c, k) => `<button data-kdc="${k}">${c}</button>`).join("")}</div>
            <div class="pins" data-kdcinfo style="flex:1;min-width:120px"></div></div></div>
        <div class="card" data-chip="usart"><h4>8251 USART <span class="portline">${range("usart", 2)}</span></h4>
          <div class="term" data-term title="What the 8086 sent"></div>
          <form class="terminput" data-termform><input data-termin placeholder="Type here to send to the 8086 (Enter sends)" autocomplete="off"><button class="btn btn-sm">Send</button></form>
          <canvas class="scope" data-txd height="70" style="height:70px"></canvas>
          <div class="regline" data-usart></div></div>
      </div>`;
    for (const j of [0, 1]) this.board(j);
    this.root.querySelectorAll("[data-plug]").forEach((s) => (s.onchange = () => {
      const j = Number(s.dataset.plug);
      this.bench.plug(j, s.value || null);
      this.lab.prefs && (this.lab.prefs.boards = this.bench.boards.map((x) => (x ? x.kind : null)));
      try { localStorage.setItem("foct.i8086.prefs", JSON.stringify(this.lab.prefs)); } catch { /* blocked */ }
      this.board(j);
      this.update(true);
    }));
    this.root.querySelector("[data-b=ports]").onclick = () => document.querySelector('#menu [data-cmd="ports"]').click();
    this.root.querySelector("[data-b=speaker]").onclick = (e) => { this.speakerOn = !this.speakerOn; e.target.textContent = this.speakerOn ? "Speaker on" : "Speaker off"; if (!this.speakerOn) this.tone(0); };
    this.root.querySelector("[data-b=reset]").onclick = () => { this.bench.reset(); toast("The chips and boards are reset."); this.update(true); };
    this.root.querySelectorAll("[data-gate]").forEach((c) => (c.onchange = () => this.bench.pit.setGate(Number(c.dataset.gate), c.checked, this.now())));
    this.root.querySelectorAll("[data-ir]").forEach((btn) => {
      const n = Number(btn.dataset.ir);
      btn.addEventListener("pointerdown", () => { this.bench.pic.setLine(n, true, this.now()); this.resume(); this.update(true); });
      const up = () => this.bench.pic.setLine(n, false, this.now());
      btn.addEventListener("pointerup", up); btn.addEventListener("pointerleave", up);
    });
    this.root.querySelector("[data-nmi]").onclick = () => { this.lab.machine.nmi = true; this.resume(); };
    this.root.querySelectorAll("[data-kdc]").forEach((btn) => btn.addEventListener("pointerdown", () => { this.bench.kdc.press(Number(btn.dataset.kdc), this.now()); this.resume(); this.update(true); }));
    this.root.querySelector("[data-termform]").onsubmit = (e) => {
      e.preventDefault();
      const inp = this.root.querySelector("[data-termin]");
      for (const ch of inp.value + "\r") this.bench.usart.send(ch.charCodeAt(0));
      inp.value = "";
      this.resume();
    };
  }
  /** a key, a button or a switch: a program waiting at HLT for an interrupt goes on */
  resume() { const m = this.lab.machine; if (this.lab.state === "running" || !m.cpu.halted) return; }

  board(j) {
    const art = this.root.querySelector(`[data-art="${j}"]`), b = this.bench.boards[j];
    const pins = this.root.querySelector(`[data-pins="${j}"]`);
    this.cards[j] = { kind: b ? b.kind : null };
    if (!b) { art.innerHTML = `<p class="intro">Nothing plugged in. Choose a board above.</p>`; pins.innerHTML = ""; return; }
    const info = BOARDS[b.kind];
    pins.innerHTML = info.pins.map((x) => esc(x)).join("<br>") + `<br>Control word for this board: <code>${info.cw}</code>`;
    const c = this.cards[j];
    switch (b.kind) {
      case "leds":
        art.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;align-items:center">
          <div style="display:flex;gap:8px">${[7, 6, 5, 4, 3, 2, 1, 0].map((k) => `<div style="text-align:center;font-size:.66rem;color:var(--faint)"><span class="led" data-led="${k}" style="width:18px;height:18px;margin:0"></span><br>PA${k}</div>`).join("")}</div>
          <div style="display:flex;gap:8px">${[7, 6, 5, 4, 3, 2, 1, 0].map((k) => `<button data-sw="${k}" title="Switch PB${k}" style="width:22px;height:34px;border-radius:5px;border:1px solid var(--border-strong);background:var(--surface);cursor:pointer;position:relative;padding:0"><span style="position:absolute;left:3px;right:3px;height:12px;border-radius:3px;background:#555;transition:top .1s"></span></button>`).join("")}</div>
          <div class="regline"><span>LEDs <b data-ledv></b></span><span>switches <b data-swv></b></span></div></div>`;
        art.querySelectorAll("[data-sw]").forEach((s) => (s.onclick = () => { b.switches ^= 1 << Number(s.dataset.sw); this.update(true); }));
        break;
      case "seg7":
        art.innerHTML = `<div class="display7">${[0, 1, 2, 3].map(() => digitSvg()).join("")}</div>`;
        c.digits = art.querySelectorAll("svg.dig");
        break;
      case "stepper":
        art.innerHTML = `<svg viewBox="0 0 220 150" width="300"><circle cx="75" cy="75" r="62" fill="#2d2f36" stroke="#111" stroke-width="3"/><circle cx="75" cy="75" r="44" fill="#4a4d57"/>
          <g data-rotor><rect x="71" y="18" width="8" height="57" rx="3" fill="#f6c400"/><circle cx="75" cy="75" r="10" fill="#ccc"/></g>
          ${["A", "B", "C", "D"].map((n, k) => { const a = (k * 90 - 90) * Math.PI / 180; return `<g data-coil="${k}"><circle cx="${75 + 54 * Math.cos(a)}" cy="${75 + 54 * Math.sin(a)}" r="9" fill="#333"/><text x="${75 + 54 * Math.cos(a)}" y="${79 + 54 * Math.sin(a)}" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">${n}</text></g>`; }).join("")}
          <text x="150" y="40" font-size="12" fill="currentColor" data-st1></text><text x="150" y="60" font-size="12" fill="currentColor" data-st2></text><text x="150" y="80" font-size="12" fill="currentColor" data-st3></text><text x="150" y="100" font-size="11" fill="#d93025" data-st4></text></svg>`;
        break;
      case "traffic":
        art.innerHTML = `<svg viewBox="0 0 260 260" width="300" data-junction>
          <rect width="260" height="260" fill="#3f7d3a"/><rect x="100" width="60" height="260" fill="#555"/><rect y="100" width="260" height="60" fill="#555"/>
          <path d="M130 0v95M130 165v95M0 130h95M165 130h95" stroke="#ddd" stroke-dasharray="8 8" stroke-width="2"/>
          ${[[100, 88, 60, 8], [100, 164, 60, 8], [88, 100, 8, 60], [164, 100, 8, 60]].map(([x, y, w, hh]) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="url(#zebra)" opacity=".85"/>`).join("")}
          <defs><pattern id="zebra" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="4" height="8" fill="#eee"/></pattern></defs>
          <g data-cars></g>
          ${[["N", 168, 40], ["E", 196, 168], ["S", 68, 196], ["W", 40, 68]].map(([d, x, y]) => `<g data-head="${d}"><rect x="${x}" y="${y}" width="20" height="52" rx="5" fill="#111"/>${["r", "y", "g"].map((c, k) => `<circle data-l="${c}" cx="${x + 10}" cy="${y + 10 + k * 16}" r="6" fill="#333"/>`).join("")}<text x="${x + 10}" y="${y - 4}" font-size="10" text-anchor="middle" fill="#fff">${d}</text></g>`).join("")}
          ${[["N", 112, 78], ["E", 178, 112], ["S", 140, 178], ["W", 74, 140]].map(([d, x, y]) => `<text data-walk="${d}" x="${x}" y="${y}" font-size="13" fill="#333">&#x1F6B6;</text>`).join("")}
          <text x="130" y="252" text-anchor="middle" font-size="12" font-weight="700" fill="#ffeb3b" data-warn></text></svg>`;
        break;
      case "dac":
        art.innerHTML = `<div style="width:100%"><canvas class="scope" data-scope height="170"></canvas>
          <div class="scopebar"><label>Time/div <select data-tdiv>${[[100, "100 µs"], [200, "200 µs"], [500, "500 µs"], [1000, "1 ms"], [2000, "2 ms"], [5000, "5 ms"], [10000, "10 ms"], [50000, "50 ms"], [200000, "200 ms"], [1000000, "1 s"]].map(([v, l]) => `<option value="${v}" ${v === this.scopeDiv ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <span data-meas></span></div></div>`;
        art.querySelector("[data-tdiv]").onchange = (e) => { this.scopeDiv = Number(e.target.value); };
        break;
      case "adc":
        art.innerHTML = `<div style="width:100%"><div class="knobs">${b.knobs.map((v, k) => `<label>IN${k} <input type="range" min="0" max="5" step="0.01" value="${v}" data-knob="${k}"><span data-kv="${k}">${v.toFixed(2)} V</span></label>`).join("")}</div>
          <div class="regline" style="margin-top:6px"><span>channel <b data-adch></b></span><span>EOC <span class="led g" data-eoc></span></span><span>last result <b data-adres></b></span></div></div>`;
        art.querySelectorAll("[data-knob]").forEach((k) => (k.oninput = () => { b.knobs[Number(k.dataset.knob)] = Number(k.value); art.querySelector(`[data-kv="${k.dataset.knob}"]`).textContent = Number(k.value).toFixed(2) + " V"; }));
        break;
      case "keypad":
        art.innerHTML = `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;justify-content:center"><div class="keypad">${"0123456789ABCDEF".split("").map((ch, k) => `<button data-key="${k}">${ch}</button>`).join("")}</div>
          <div><div style="display:flex;gap:6px">${[7, 6, 5, 4, 3, 2, 1, 0].map((k) => `<span class="led" data-led="${k}"></span>`).join("")}</div><div class="regline" style="margin-top:6px"><span>LEDs <b data-ledv></b></span></div><div class="pins">Hold a key down with the mouse while the program scans.</div></div></div>`;
        art.querySelectorAll("[data-key]").forEach((k) => {
          const n = Number(k.dataset.key);
          k.addEventListener("pointerdown", (e) => { k.setPointerCapture(e.pointerId); b.press(n, true, this.now()); k.classList.add("down"); });
          const up = () => { b.press(n, false, this.now()); k.classList.remove("down"); };
          k.addEventListener("pointerup", up); k.addEventListener("pointercancel", up);
        });
        break;
      case "lcd":
        art.innerHTML = `<div data-lcd style="background:#9bc53d;border-radius:8px;padding:10px 12px;box-shadow:inset 0 0 0 3px #4d6b14;font:700 18px/26px 'Cascadia Mono',Consolas,monospace;color:#1d2a05;letter-spacing:3px;white-space:pre"></div>
          <div class="regline"><span data-lcdinfo></span></div>`;
        break;
    }
  }

  update(force = false) {
    if (!this.root.isConnected || (this.root.closest("[hidden]") && !force)) return;
    const b = this.bench, now = this.now();
    for (const j of [0, 1]) {
      const board = b.boards[j], art = this.root.querySelector(`[data-art="${j}"]`);
      const ppiLine = this.root.querySelector(`[data-ppi="${j}"]`);
      const ppi = b.ppi[j];
      ppiLine.innerHTML = `<span>CW <b>${h2(ppi.cw)}H</b></span><span>A <b>${h2(ppi.aIn ? ppi.read(0, now) : ppi.a)}</b>${ppi.aIn ? " in" : ""}</span><span>B <b>${h2(ppi.bIn ? ppi.read(1, now) : ppi.b)}</b>${ppi.bIn ? " in" : ""}</span><span>C <b>${h2(ppi.c)}</b></span><span title="${esc(ppi.describe())}">${esc(ppi.describe().replace(/^Mode \d\/\d: /, ""))}</span>`;
      if (!board || !art) continue;
      if (this.cards[j].kind !== board.kind) this.board(j);
      switch (board.kind) {
        case "leds": case "keypad": {
          const v = board.kind === "leds" ? board.leds() : board.leds();
          art.querySelectorAll("[data-led]").forEach((el) => el.classList.toggle("on", v != null && !!(v & (1 << Number(el.dataset.led)))));
          const lv = art.querySelector("[data-ledv]");
          if (lv) lv.textContent = v == null ? "(port A is an input)" : `${h2(v)}H = ${v.toString(2).padStart(8, "0")}`;
          if (board.kind === "leds") {
            art.querySelectorAll("[data-sw]").forEach((s) => { const on = !!(board.switches & (1 << Number(s.dataset.sw))); const knob = s.firstElementChild; knob.style.top = on ? "3px" : "19px"; knob.style.background = on ? "#1f8f55" : "#777"; });
            art.querySelector("[data-swv]").textContent = `${h2(board.switches)}H = ${board.switches.toString(2).padStart(8, "0")}`;
          }
          break;
        }
        case "seg7": {
          const glow = board.glow(now);
          this.cards[j].digits.forEach((svg, k) => setDigit(svg, 0, glow[k]));
          break;
        }
        case "stepper": {
          const rot = art.querySelector("[data-rotor]");
          rot.setAttribute("transform", `rotate(${board.angle()} 75 75)`);
          const coils = board.coils || 0;
          art.querySelectorAll("[data-coil]").forEach((g) => g.querySelector("circle").setAttribute("fill", coils & (1 << Number(g.dataset.coil)) ? "#e53935" : "#333"));
          art.querySelector("[data-st1]").textContent = `Steps: ${board.steps}`;
          art.querySelector("[data-st2]").textContent = `Turned: ${board.angle().toFixed(1)}°`;
          art.querySelector("[data-st3]").textContent = board.rate ? `${Math.round(board.rate)} steps/s ${board.dir > 0 ? "↻" : board.dir < 0 ? "↺" : ""}` : "";
          const last = board.log[board.log.length - 1];
          art.querySelector("[data-st4]").textContent = last && last.miss && now - last.t < 2e6 ? (last.why === "too fast" ? "Too fast: steps missed" : "Skipped: opposite coils") : board.missed ? `${board.missed} steps missed` : "";
          break;
        }
        case "traffic": {
          const l = board.lights();
          for (const d of ["N", "E", "S", "W"]) {
            const g = art.querySelector(`[data-head="${d}"]`);
            g.querySelector('[data-l="r"]').setAttribute("fill", l[d].r ? "#ff3b2f" : "#333");
            g.querySelector('[data-l="y"]').setAttribute("fill", l[d].y ? "#ffb300" : "#333");
            g.querySelector('[data-l="g"]').setAttribute("fill", l[d].g ? "#36d64a" : "#333");
            art.querySelector(`[data-walk="${d}"]`).setAttribute("fill", l.walk[d] ? "#36d64a" : "#333");
            art.querySelector(`[data-walk="${d}"]`).style.opacity = l.walk[d] ? "1" : ".35";
          }
          art.querySelector("[data-warn]").textContent = board.conflict() ? "North-south and east-west are both green!" : "";
          break;
        }
        case "dac": this.scope(art.querySelector("[data-scope]"), board, now, art.querySelector("[data-meas]")); break;
        case "adc": {
          art.querySelector("[data-adch]").textContent = `IN${board.channel}`;
          art.querySelector("[data-eoc]").classList.toggle("on", now >= board.convEnd);
          const last = board.conversions[board.conversions.length - 1];
          art.querySelector("[data-adres]").textContent = last ? `${h2(last.v)}H = ${last.v} (IN${last.ch})` : "none yet";
          break;
        }
        case "lcd": {
          const box = art.querySelector("[data-lcd]"), [l1, l2] = board.text();
          const show = (s) => [...s].map((ch) => { const c = ch.charCodeAt(0); return c < 8 ? "▣" : c >= 32 && c < 127 ? ch : c === 0xDF ? "°" : "█"; }).join("");
          box.style.opacity = board.displayOn ? "1" : ".35";
          box.style.color = board.displayOn ? "#1d2a05" : "transparent";
          box.textContent = show(l1) + "\n" + show(l2);
          art.querySelector("[data-lcdinfo]").textContent = `${board.displayOn ? "Display on" : "Display off (send 0CH or 0EH)"} · ${board.eightBit ? "8-bit" : "4-bit"} · address ${h2(board.ac)}H${now < board.busyUntil ? " · busy" : ""}`;
          break;
        }
      }
    }
    this.chips(now);
  }

  scope(canvas, board, now, meas) {
    if (!canvas) return;
    const w = canvas.clientWidth || 300, hgt = 170;
    if (canvas.width !== w) canvas.width = w;
    canvas.height = hgt;
    const g = canvas.getContext("2d");
    g.fillStyle = "#0b1910"; g.fillRect(0, 0, w, hgt);
    g.strokeStyle = "rgba(120,200,140,.18)"; g.lineWidth = 1;
    for (let k = 1; k < 10; k++) { g.beginPath(); g.moveTo((w * k) / 10, 0); g.lineTo((w * k) / 10, hgt); g.stroke(); }
    for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(0, (hgt * k) / 5); g.lineTo(w, (hgt * k) / 5); g.stroke(); }
    const span = this.scopeDiv * 10, t0 = now - span;
    const colors = ["#ffe14d", "#4dd0ff"];
    for (let ch = 0; ch < 2; ch++) {
      const s = board.samples[ch];
      if (!s.length && board.v[ch] === 0 && ch === 1) continue;
      g.strokeStyle = colors[ch]; g.lineWidth = 2; g.beginPath();
      let i = s.length - 1;
      while (i > 0 && s[i].t > t0) i--;
      let v = i >= 0 && s.length ? (s[i].t <= t0 ? s[i].v : 0) : board.v[ch];
      const y = (val) => hgt - 6 - (val / 255) * (hgt - 12);
      g.moveTo(0, y(v));
      for (let k = Math.max(0, i); k < s.length; k++) {
        if (s[k].t < t0) continue;
        const x = ((s[k].t - t0) / span) * w;
        g.lineTo(x, y(v)); v = s[k].v; g.lineTo(x, y(v));
      }
      g.lineTo(w, y(board.v[ch]));
      g.stroke();
    }
    // frequency of channel 1 from its rising crossings of the middle
    const s = board.samples[0];
    let lo = 255, hi = 0;
    for (let k = s.length - 1; k >= 0 && s[k].t > now - 4 * span; k--) { lo = Math.min(lo, s[k].v); hi = Math.max(hi, s[k].v); }
    let text = `CH1 ${board.volts(0).toFixed(2)} V`;
    if (hi > lo + 8) {
      const mid = (hi + lo) / 2, ups = [];
      for (let k = 1; k < s.length; k++) if (s[k - 1].v < mid && s[k].v >= mid && s[k].t > now - 4 * span) ups.push(s[k].t);
      if (ups.length >= 3) {
        const per = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
        text += ` · period ${per >= 1000 ? (per / 1000).toFixed(2) + " ms" : per.toFixed(0) + " µs"} · ${(1e6 / per).toFixed(per < 1000 ? 0 : 1)} Hz`;
      }
      text += ` · ${((hi - lo) / 255 * 5).toFixed(2)} V peak to peak`;
    }
    if (meas) meas.textContent = text;
  }

  chips(now) {
    const b = this.bench;
    // 8253
    const pit = b.pit, pc = this.root.querySelector("[data-pitscope]");
    if (pc && pc.isConnected) {
      const w = pc.clientWidth || 300, hgt = 150;
      if (pc.width !== w) pc.width = w;
      pc.height = hgt;
      const g = pc.getContext("2d");
      g.fillStyle = "#0b1910"; g.fillRect(0, 0, w, hgt);
      const f = Math.max(pit.frequency(0), pit.frequency(1), pit.frequency(2));
      const span = f > 0 ? Math.min(2e6, Math.max(50, 4e6 / f)) : 10000;
      for (let i = 0; i < 3; i++) {
        const y0 = 18 + i * 46;
        g.fillStyle = "#7c9"; g.font = "11px monospace"; g.fillText(`OUT${i}`, 4, y0 + 12);
        g.strokeStyle = ["#ffe14d", "#ff8a65", "#4dd0ff"][i]; g.lineWidth = 2; g.beginPath();
        let prev = null;
        for (let x = 40; x < w; x++) {
          const t = now - span + ((x - 40) / (w - 40)) * span;
          const o = pit.outAt(i, t) ? 1 : 0, y = y0 + (o ? 0 : 26);
          if (prev == null) g.moveTo(x, y); else if (prev !== y) { g.lineTo(x, prev); g.lineTo(x, y); } else g.lineTo(x, y);
          prev = y;
        }
        g.stroke();
      }
      g.fillStyle = "#7c9"; g.fillText(`${span >= 1000 ? (span / 1000).toFixed(span >= 10000 ? 0 : 1) + " ms" : span.toFixed(0) + " µs"} across`, w - 90, hgt - 4);
      this.root.querySelector("[data-pit]").innerHTML = pit.c.map((c, i) => `<span>C${i}: ${c.programmed ? `mode ${c.mode}, N = ${c.loaded ? c.n() : "?"}${c.loaded ? `, now ${pit.value(i, now)}` : ""}${pit.frequency(i) ? `, ${fmtHz(pit.frequency(i))}` : ""}` : "not set"}</span>`).join("");
    }
    if (this.speakerOn && this.lab.running) this.tone(pit.frequency(1)); else this.tone(0);
    // 8259
    const pic = b.pic, bits = (name, v, cls) => `<div class="bits"><b>${name}</b>${[7, 6, 5, 4, 3, 2, 1, 0].map((k) => `<i class="${cls} ${v & (1 << k) ? "on" : ""}" title="IR${k}">${k}</i>`).join("")}</div>`;
    const pb = this.root.querySelector("[data-picbits]");
    if (pb) {
      pb.innerHTML = bits("IRR", pic.irr, "") + bits("ISR", pic.isr, "isr") + bits("IMR", pic.imr, "imr");
      this.root.querySelector("[data-picnote]").innerHTML = pic.initialized
        ? `Vectors ${h2(pic.base)}H-${h2(pic.base + 7)}H (IR0 = INT ${h2(pic.base)}H)${pic.aeoi ? ", automatic EOI" : ", the ISR ends with an EOI (OCW2 20H)"}${pic.level ? ", level triggered" : ""}. IR0 = 8253 OUT0, IR1 = 8279, IR2 = 8251 RxRDY.`
        : "Not initialized: the program sends ICW1, ICW2 (and ICW4) first. The CPU takes an interrupt only after STI.";
    }
    // 8279
    const k = b.kdc, disp = this.root.querySelectorAll("[data-kdcdisp] svg");
    disp.forEach((svg, i) => setDigit(svg, k.blankA && k.blankB ? 0 : k.ram[i]));
    const ki = this.root.querySelector("[data-kdcinfo]");
    if (ki) ki.innerHTML = `FIFO: ${k.fifo.length ? k.fifo.map((x) => h2(x)).join(" ") : "empty"}<br>Display RAM: ${[...k.ram.slice(0, 8)].map((x) => h2(x)).join(" ")}<br>Segments: bit 0 = a ... bit 6 = g, bit 7 = dp (1 = on), as on the 7-segment board.`;
    // 8251
    const u = b.usart, term = this.root.querySelector("[data-term]");
    if (term) {
      const text = u.received.slice(-3000);
      if (term.textContent !== text) { term.textContent = text; term.scrollTop = term.scrollHeight; }
      const f = u.frameBits();
      this.root.querySelector("[data-usart]").innerHTML = u.expectMode ? "<span>Waiting for the mode word (e.g. 4EH: 8 bits, no parity, 1 stop, x16)</span>"
        : `<span>${f.len} data bits, ${f.par ? (u.modeWord & 0x20 ? "even" : "odd") + " parity" : "no parity"}, ${f.stop} stop</span><span>${Math.round(1e6 / u.bitTime())} baud</span><span>${u.cmd & 1 ? "TxEN" : "Tx off"} ${u.cmd & 4 ? "RxE" : "Rx off"}</span>`;
      this.txWave(this.root.querySelector("[data-txd]"), u);
    }
  }

  txWave(canvas, u) {
    if (!canvas || !canvas.isConnected) return;
    const w = canvas.clientWidth || 300, hgt = 70;
    if (canvas.width !== w) canvas.width = w;
    canvas.height = hgt;
    const g = canvas.getContext("2d");
    g.fillStyle = "#0b1910"; g.fillRect(0, 0, w, hgt);
    const wave = u.waves[u.waves.length - 1];
    g.fillStyle = "#7c9"; g.font = "11px monospace";
    if (!wave) { g.fillText("TxD: the last character sent appears here", 8, 38); return; }
    const f = wave.bits, bits = [0];
    for (let k = 0; k < f.len; k++) bits.push((wave.ch >> k) & 1);
    if (f.par) { let p = 0; for (let k = 0; k < f.len; k++) p ^= (wave.ch >> k) & 1; bits.push(u.modeWord & 0x20 ? p : p ^ 1); }
    for (let k = 0; k < Math.ceil(f.stop); k++) bits.push(1);
    const n = bits.length + 2, bw = (w - 20) / n;
    g.strokeStyle = "#ffe14d"; g.lineWidth = 2; g.beginPath();
    let x = 10, y = (v) => (v ? 16 : 52);
    g.moveTo(x, y(1)); x += bw; g.lineTo(x, y(1));
    bits.forEach((v, k) => {
      g.lineTo(x, y(v)); g.lineTo(x + bw, y(v));
      g.fillText(k === 0 ? "S" : k <= f.len ? String(v) : f.par && k === f.len + 1 ? "P" : "1", x + bw / 2 - 3, 66);
      x += bw;
    });
    g.lineTo(x + bw, y(1)); g.stroke();
    g.fillText(`'${wave.ch >= 32 && wave.ch < 127 ? String.fromCharCode(wave.ch) : "?"}' ${h2(wave.ch)}H, LSB first`, 12, 11);
  }

  tone(freq) {
    if (!freq || freq < 20 || freq > 15000) { if (this.osc) { this.gain.gain.value = 0; } return; }
    try {
      if (!this.ctx) { this.ctx = new AudioContext(); this.osc = this.ctx.createOscillator(); this.gain = this.ctx.createGain(); this.osc.type = "square"; this.osc.connect(this.gain).connect(this.ctx.destination); this.gain.gain.value = 0; this.osc.start(); }
      this.osc.frequency.value = freq;
      this.gain.gain.value = 0.04;
    } catch { /* no audio */ }
  }

  /** the cars at the junction, and the boards between program steps */
  anim() {
    const loop = () => {
      requestAnimationFrame(loop);
      if (!this.root.isConnected || this.root.closest("[hidden]")) return;
      const j = this.bench.boards.findIndex((b) => b && b.kind === "traffic");
      if (j < 0) return;
      const board = this.bench.boards[j], g = this.root.querySelector(`[data-art="${j}"] [data-cars]`);
      if (!g) return;
      const l = board.lights();
      if (this.cars.length < 6 && Math.random() < 0.02) {
        const d = ["N", "E", "S", "W"][Math.floor(Math.random() * 4)];
        this.cars.push({ d, p: -20, el: null, color: ["#e53935", "#1e88e5", "#fdd835", "#8e24aa", "#fb8c00"][Math.floor(Math.random() * 5)] });
      }
      for (const c of this.cars) {
        const green = l[c.d].g || (l[c.d].y && c.p > 70);
        const stopAt = 78;
        const ahead = this.cars.filter((o) => o !== c && o.d === c.d && o.p > c.p).reduce((m, o) => Math.min(m, o.p), 999);
        let v = 1.4;
        if (!green && c.p < stopAt && c.p + v > stopAt - 2) v = Math.max(0, stopAt - 2 - c.p);
        if (ahead - c.p < 26) v = 0;
        c.p += v;
        if (!c.el) { c.el = document.createElementNS(NS, "rect"); c.el.setAttribute("rx", "3"); c.el.setAttribute("fill", c.color); g.appendChild(c.el); }
        const [x, y, w, hh] = { N: [134, c.p, 14, 22], S: [112, 260 - c.p - 22, 14, 22], E: [260 - c.p - 22, 134, 22, 14], W: [c.p, 112, 22, 14] }[c.d];
        c.el.setAttribute("x", x); c.el.setAttribute("y", y); c.el.setAttribute("width", w); c.el.setAttribute("height", hh);
      }
      this.cars = this.cars.filter((c) => { if (c.p > 290) { c.el?.remove(); return false; } return true; });
    };
    requestAnimationFrame(loop);
  }
}

function fmtHz(f) { return f >= 1000 ? `${(f / 1000).toFixed(f >= 100000 ? 0 : 2)} kHz` : `${f.toFixed(f < 10 ? 2 : 1)} Hz`; }
export { digitSvg, setDigit, StepperBoard, SEG7 };
