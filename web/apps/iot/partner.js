// FoCT Virtual Labs - IoT Lab: a second Arduino Uno, running the sketch in the tab Uno2.ino, wired to the board by a
// serial line: its TX to the board's RX pin and its RX to the board's TX pin (D0/D1 for the Uno's Serial, or two pins
// of SoftwareSerial). It is a whole Uno of its own (avr8js), stepped along with the board; its Serial is the link. It has
// its LED on D13, a push button on D2 (to GND: INPUT_PULLUP) and a knob on A0, for experiments where it reports or obeys.
import { Uno } from "./uno.js";
import { BOARDS } from "./boards.js";
import { Uart } from "./modules.js";
import { slider, text, esc } from "./kit.js";

export const PARTNER_TAB = "Uno2.ino";

export const PARTNER_PARTS = {
  uno2: {
    name: "Second Arduino Uno", group: "Communication", wide: true, pins: [["tx", "TX"], ["rx", "RX"]], power: ["5V", "GND"],
    props: { baud: ["Baud rate", ["9600", "4800", "19200", "38400"]] }, defaults: { baud: "9600", knob: 50 },
    about: `Another Uno, running the sketch in the tab ${PARTNER_TAB}. Its Serial is wired to the board: its TX to the board's RX pin and its RX to the board's TX pin (D0 and D1 for Serial, or two pins for SoftwareSerial), both at the same baud rate. It has an LED on D13, a push button on D2 (pressed: LOW, use INPUT_PULLUP) and a knob on A0.`,
    make(p) {
      const uno = new Uno(BOARDS.uno);
      p.second = uno;
      let last = 0, shown = [], line = "";
      const add = (t) => { shown.push(t); if (shown.length > 30) shown.shift(); const el = p.q(".u2-log"); if (el) { el.textContent = shown.join("\n"); el.scrollTop = el.scrollHeight; } };
      return {
        html: `<div class="u2"><svg viewBox="0 0 150 92"><rect x="2" y="2" width="146" height="88" rx="6" fill="#0e7c86" stroke="#0a5d65" stroke-width="2"/>
            <rect x="-4" y="12" width="26" height="24" rx="2" fill="#c3c8cd"/><rect x="56" y="34" width="62" height="20" rx="2" fill="#1d1d1d"/>
            <text x="87" y="47" font-size="7" fill="#bbb" text-anchor="middle" font-family="monospace">ATMEGA328P</text>
            <text x="120" y="80" font-size="13" font-weight="800" font-style="italic" fill="#fff">UNO 2</text>
            <rect x="30" y="60" width="8" height="5" fill="#3a2e00"/><rect class="u2-l" x="30" y="60" width="8" height="5" fill="#ffb300" opacity="0"/><text x="42" y="65" font-size="7" fill="#fff">L (D13)</text>
            <rect x="30" y="72" width="8" height="5" fill="#3a2e00"/><rect class="u2-tx" x="30" y="72" width="8" height="5" fill="#ffb300" opacity="0"/><text x="42" y="77" font-size="7" fill="#fff">TX</text>
            <g class="u2-btn" style="cursor:pointer"><title>The button on D2</title><rect x="104" y="8" width="30" height="22" rx="3" fill="#2b2f33"/><circle cx="119" cy="19" r="7" fill="#d32f2f"/></g>
            <text x="119" y="40" font-size="7" fill="#fff" text-anchor="middle">D2</text></svg>
          <div class="u2-side"><div class="u2-h">${esc(PARTNER_TAB)} · what it sends</div><pre class="u2-log"></pre></div></div>`,
        init() {
          p.uart = new Uart(p, "rx", "tx", (b) => { uno.send([b]); });       // the board's bytes: to the second Uno's RX
          p.uart.attach();
          uno.on("serial", (b) => {                                          // the second Uno's bytes: to the board
            p.uart.send([b]);
            const c = String.fromCharCode(b);
            if (c === "\n") { add(line); line = ""; } else if (c !== "\r") { line += c; if (line.length > 40) { add(line); line = ""; } }
          });
          slider(p, "knob", "Knob (A0)", 0, 100, 1, (v) => `${v}%`, () => uno.voltage("A0", 5 * p.props.knob / 100));
          const btn = p.q(".u2-btn");
          const press = (on) => { uno.drive("D2", on ? 0 : null); btn.querySelector("circle").setAttribute("fill", on ? "#8e1b1b" : "#d32f2f"); };
          btn.addEventListener("pointerdown", (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); press(true); });
          btn.addEventListener("pointerup", () => press(false));
          btn.addEventListener("pointercancel", () => press(false));
          p.press = press;
          p.status = document.createElement("div"); p.status.className = "pread"; p.ctl.appendChild(p.status);
        },
        detach() { p.uart.detach(); },
        /** The board's run starts: the second Uno starts its own sketch (built with the board's). */
        powerOn() {
          p.uart.reset(); shown = []; line = ""; add("");
          if (p.hex) { uno.load(p.hex); uno.voltage("A0", 5 * p.props.knob / 100); last = p.board.cycles; }
          text(p.status, p.hex ? `Running ${PARTNER_TAB}` : p.error || `Add a tab named ${PARTNER_TAB}: the second Uno runs it.`);
        },
        reset() { p.uart.reset(); },
        /** Each frame: the second Uno runs as many cycles as the board did. */
        frame(now) {
          if (!uno.program || !p.lab.running) return;
          let n = Math.max(0, Math.min(now - last, 16e6 * 0.25));
          last = now;
          try { while (n > 0) { const k = Math.min(n, 50000); uno.run(k); n -= k; } } catch (e) { text(p.status, "The second Uno stopped: " + (e.message || e)); uno.program = null; }
          const l = uno.pin("D13");
          p.q(".u2-l").setAttribute("opacity", Math.pow(uno.duty(l, uno.cycles), 0.6).toFixed(2));
          p.q(".u2-tx").setAttribute("opacity", uno.cycles - uno.txAt < 16e6 * 0.04 ? "1" : "0");
          uno.endFrame();
        },
      };
    },
  },
};
