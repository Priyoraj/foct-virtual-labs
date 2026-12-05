// FoCT Virtual Labs - IoT Lab: the parts that can be wired to the Uno. Each one has a drawing, the controls a student
// uses (press, slide, move an object ...), and what it does electrically, to the clock cycle where that matters: an LED's
// brightness is the time its pin is HIGH (so PWM dims it), a servo turns to its pulse width, an ultrasonic sensor
// answers a trigger pulse with an echo as long as the sound's trip, a DHT11 sends its 40 bits in the sensor's timing.
import { FREQ, US, OUTPUT } from "./board.js";
import { HD44780, Backpack, SSD1306 } from "./displays.js";
import { MODULE_PARTS } from "./modules.js";
import { CHIP_PARTS } from "./chips.js";
import { PARTNER_PARTS } from "./partner.js";
import { esc, slider, holdButton, readout, pressable, set, text } from "./kit.js";

const VCC = (p) => p.board.vcc;   // the board's supply: 5 V on the Uno, 3.3 V on the others
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Watch the level of a part's pin: fn(level, cycles). */
const watch = (p, id, fn) => { if (p.pins[id] != null) p.board.watch(p.pins[id], fn); };
const pinOf = (p, id) => (p.pins[id] != null ? p.board.pin(p.pins[id]) : null);
const levelOf = (p, id) => { const q = pinOf(p, id); return q ? q.level : 0; };
const dutyOf = (p, id, now) => { const q = pinOf(p, id); return q ? p.board.duty(q, now) : 0; };
/** Is the Arduino driving this pin (OUTPUT)? */
const driven = (p, id) => { const q = pinOf(p, id); return !!q && q.mode === OUTPUT; };

const LED_COLORS = { red: "#ff3322", green: "#33ff44", yellow: "#ffe81f", blue: "#3d8bff", white: "#ffffff", orange: "#ff9a1f" };
const ledSvg = (on, legs = 2) => `
  <svg viewBox="0 0 60 92" class="led">
    <circle cx="30" cy="30" r="29" class="glow" fill="${on}" opacity="0" filter="url(#blur8)"/>
    <path d="M17 50V30a13 13 0 0 1 26 0v20z" fill="${on}" opacity=".28" stroke="rgba(0,0,0,.35)"/>
    <path d="M17 50V30a13 13 0 0 1 26 0v20z" class="lit" fill="${on}" opacity="0"/>
    <path d="M22 26a7 9 0 0 1 6-8" stroke="#fff" stroke-width="2.5" fill="none" opacity=".55" stroke-linecap="round"/>
    <rect x="14" y="49" width="32" height="5" rx="1.5" fill="${on}" opacity=".45"/>
    ${legs === 4 ? `<path d="M18 54v38M26 54v38M34 54v38M42 54v38" stroke="#9aa0a6" stroke-width="2.4"/>` : `<path d="M24 54v38M36 54v12l4 4v22" stroke="#9aa0a6" stroke-width="2.4" fill="none"/>`}
  </svg>`;

// ------------------------------------------------------------------------------------------------------------ the parts
export const PARTS = {
  led: {
    name: "LED", group: "Lights and displays", pins: [["a", "+"]], power: ["GND"],
    props: { color: ["Colour", Object.keys(LED_COLORS)] }, defaults: { color: "red" },
    about: "An LED with its 220 Ω resistor. analogWrite() on a PWM pin (~) dims it.",
    make: (p) => ({
      html: ledSvg(LED_COLORS[p.props.color] || LED_COLORS.red),
      frame(now) {
        const b = dutyOf(p, "a", now);
        p.b = p.b == null ? b : p.b + (b - p.b) * 0.5;
        const v = Math.pow(p.b, 0.6).toFixed(3);
        set(p.q(".lit"), "opacity", v); set(p.q(".glow"), "opacity", (p.b * 0.85).toFixed(3));
      },
    }),
  },

  rgb: {
    name: "RGB LED", group: "Lights and displays", pins: [["r", "R"], ["g", "G"], ["b", "B"]], power: ["GND"],
    about: "A common-cathode RGB LED: analogWrite() on each colour's pin mixes the colours.",
    make: (p) => ({
      html: ledSvg("#ffffff", 4),
      frame(now) {
        const c = ["r", "g", "b"].map((k) => dutyOf(p, k, now));
        p.c = p.c ? p.c.map((v, i) => v + (c[i] - v) * 0.5) : c;
        const m = Math.max(...p.c);
        const col = `rgb(${p.c.map((v) => Math.round(255 * Math.pow(m ? v / m : 0, 0.8))).join(",")})`;
        set(p.q(".lit"), "fill", col); set(p.q(".glow"), "fill", col);
        set(p.q(".lit"), "opacity", Math.pow(m, 0.6).toFixed(3)); set(p.q(".glow"), "opacity", (m * 0.85).toFixed(3));
      },
    }),
  },

  button: {
    name: "Push button", group: "Inputs", pins: [["s", "OUT"]], power: ["GND"],
    props: { wiring: ["Wiring", ["to GND (INPUT_PULLUP)", "to 5V, 10 kΩ pull-down"]], bounce: ["Contact bounce", ["yes", "no"]], color: ["Cap", ["red", "blue", "green", "yellow", "black"]] },
    defaults: { wiring: "to GND (INPUT_PULLUP)", bounce: "yes", color: "red" },
    about: "Pressed, it connects the pin to GND (read it with INPUT_PULLUP: pressed reads LOW) or to 5V (with a pull-down resistor: pressed reads HIGH). Real contacts bounce for about a millisecond.",
    make(p) {
      const caps = { red: "#d32f2f", blue: "#1e63c4", green: "#2e8b3a", yellow: "#e0b400", black: "#333" };
      const up = p.props.wiring.startsWith("to 5V");
      p.power = up ? ["5V", "GND"] : ["GND"];
      const level = (pressed) => (up ? (pressed ? 1 : 0) : pressed ? 0 : null);
      const press = (on) => {
        if (p.down === on) return;
        p.down = on;
        p.el.classList.toggle("pressed", on);
        const pin = p.pins.s;
        p.board.drive(pin, level(on));
        if (p.props.bounce === "yes" && p.board.live) {      // the contact opens and closes a few times, then settles
          let t = 0, state = on;
          for (const d of Math.random() < 0.5 ? [60, 110] : [60, 110, 170, 260]) {
            t += d * US * (0.6 + Math.random() * 0.8);
            state = !state;
            const v = level(state);
            p.board.at(t, () => p.board.drive(pin, v));
          }
          p.board.at(t + 600 * US, () => p.board.drive(pin, level(p.down)));
        }
      };
      return {
        html: `<svg viewBox="0 0 70 70"><rect x="4" y="4" width="62" height="62" rx="5" fill="#2b2f33"/><circle cx="10" cy="10" r="3" fill="#555"/><circle cx="60" cy="10" r="3" fill="#555"/><circle cx="10" cy="60" r="3" fill="#555"/><circle cx="60" cy="60" r="3" fill="#555"/>
          <circle class="cap" cx="35" cy="35" r="20" fill="${caps[p.props.color] || caps.red}" stroke="rgba(0,0,0,.4)" stroke-width="2"/><circle class="shine" cx="29" cy="29" r="7" fill="#fff" opacity=".25"/></svg>`,
        init() {
          p.board.drive(p.pins.s, level(false));
          pressable(p.q("svg"), () => press(true), () => press(false));
          p.key = () => press(true);
          p.keyUp = () => press(false);
        },
        pressed: () => p.down,
      };
    },
  },

  switch: {
    name: "Slide switch", group: "Inputs", pins: [["s", "OUT"]], power: ["5V", "GND"],
    defaults: { on: 0 },
    about: "Slid one way the pin is at 5V (HIGH), the other way at GND (LOW).",
    make(p) {
      const show = () => { set(p.q(".knob"), "x", p.props.on ? 38 : 14); text(p.q(".st"), p.props.on ? "HIGH" : "LOW"); };
      return {
        html: `<svg viewBox="0 0 76 56"><rect x="6" y="14" width="64" height="26" rx="4" fill="#2b2f33"/><rect x="10" y="18" width="56" height="18" rx="3" fill="#111"/>
          <rect class="knob" x="14" y="16" width="24" height="22" rx="3" fill="#cfd4d9" stroke="#888"/><text class="st" x="38" y="53" text-anchor="middle" font-size="10" fill="currentColor">LOW</text>
          <text x="10" y="10" font-size="8" fill="currentColor">GND</text><text x="66" y="10" font-size="8" text-anchor="end" fill="currentColor">5V</text></svg>`,
        init() {
          p.board.drive(p.pins.s, p.props.on ? 1 : 0);
          show();
          p.q("svg").style.cursor = "pointer";
          p.q("svg").addEventListener("click", () => { p.props.on = p.props.on ? 0 : 1; p.board.drive(p.pins.s, p.props.on); show(); p.changed(); });
          p.key = () => { p.props.on = p.props.on ? 0 : 1; p.board.drive(p.pins.s, p.props.on); show(); };
        },
      };
    },
  },

  pot: {
    name: "Potentiometer", group: "Inputs", pins: [["w", "SIG"]], power: ["5V", "GND"], analog: true,
    defaults: { value: 50 },
    about: "A 10 kΩ knob between 5V and GND: its middle pin gives 0 to 5 V, which analogRead() turns into 0 to 1023.",
    make(p) {
      const apply = () => { p.board.voltage(p.pins.w, VCC(p) * p.props.value / 100); set(p.q(".ptr"), "transform", `rotate(${-135 + 2.7 * p.props.value} 40 40)`); };
      return {
        html: `<svg viewBox="0 0 80 80"><rect x="8" y="8" width="64" height="64" rx="6" fill="#1f5fae"/><circle cx="40" cy="40" r="25" fill="#d9dde1" stroke="#8a9096" stroke-width="2"/>
          <g class="ptr"><circle cx="40" cy="40" r="18" fill="#eef0f2"/><rect x="38" y="20" width="4" height="16" rx="2" fill="#333"/></g></svg>`,
        init() {
          slider(p, "value", "Turn", 0, 100, 1, (v) => `${(VCC(p) * v / 100).toFixed(2)} V`, apply);
          apply();
          p.q("svg").addEventListener("wheel", (e) => { e.preventDefault(); p.props.value = clamp(p.props.value + (e.deltaY < 0 ? 2 : -2), 0, 100); p.ctl.querySelector("input").value = p.props.value; p.ctl.querySelector("input").dispatchEvent(new Event("input")); }, { passive: false });
        },
      };
    },
  },

  ldr: {
    name: "Light sensor (LDR)", group: "Sensors", pins: [["o", "AO"]], power: ["5V", "GND"], analog: true,
    defaults: { lux: 300 },
    about: "A light-dependent resistor with a 10 kΩ resistor to GND: more light, lower resistance, higher voltage on the pin.",
    make(p) {
      const apply = () => {
        const lux = Math.max(0.1, p.props.lux), r = 10000 * Math.pow(lux / 10, -0.7);
        p.board.voltage(p.pins.o, VCC(p) * 10000 / (10000 + r));
        set(p.q(".sun"), "opacity", (0.15 + 0.85 * Math.min(1, Math.log10(lux + 1) / 3)).toFixed(2));
      };
      return {
        html: `<svg viewBox="0 0 90 70"><rect x="4" y="22" width="82" height="44" rx="4" fill="#1f5fae"/><circle cx="30" cy="44" r="14" fill="#c94f1c"/><path d="M21 38h4v6h4v-6h4v6h4v-6" stroke="#f2c49a" stroke-width="2" fill="none"/>
          <circle cx="30" cy="44" r="14" fill="none" stroke="#fff" stroke-opacity=".5"/><g class="sun" opacity=".5"><circle cx="70" cy="18" r="9" fill="#ffc400"/><path d="M70 2v5M70 29v5M54 18h5M81 18h5M59 7l3 3M78 26l3 3M59 29l3-3M78 10l3-3" stroke="#ffc400" stroke-width="2"/></g></svg>`,
        init() { slider(p, "lux", "Light", 0, 1000, 1, (v) => `${v} lux`, apply); apply(); },
      };
    },
  },

  lm35: {
    name: "Temperature sensor (LM35)", group: "Sensors", pins: [["o", "OUT"]], power: ["5V", "GND"], analog: true,
    defaults: { t: 27 },
    about: "Gives 10 mV per °C: at 27 °C, 0.27 V. Temperature = analogRead() × 500 / 1024.",
    make(p) {
      const apply = () => p.board.voltage(p.pins.o, Math.max(0, p.props.t) * 0.01);
      return {
        html: `<svg viewBox="0 0 70 80"><path d="M17 40V22a18 18 0 0 1 36 0v18z" fill="#202326"/><text x="35" y="33" text-anchor="middle" font-size="9" fill="#ddd" font-family="monospace">LM35</text>
          <path d="M26 40v40M35 40v40M44 40v40" stroke="#9aa0a6" stroke-width="2.4"/></svg>`,
        init() { slider(p, "t", "Temperature", 0, 100, 0.5, (v) => `${v} °C`, apply); apply(); },
      };
    },
  },

  buzzer: {
    name: "Buzzer", group: "Outputs", pins: [["s", "+"]], power: ["GND"],
    props: { kind: ["Kind", ["passive (tone)", "active (beeps when HIGH)"]] }, defaults: { kind: "passive (tone)" },
    about: "A piezo buzzer. A passive one sounds the frequency tone() makes; an active one beeps by itself while its pin is HIGH.",
    make(p) {
      let rise = 0, last = -1e12, freq = 0;
      return {
        html: `<svg viewBox="0 0 90 70"><g class="waves" fill="none" stroke="currentColor" stroke-width="2" opacity="0"><path d="M64 22a18 18 0 0 1 0 26"/><path d="M71 15a28 28 0 0 1 0 40"/></g>
          <circle cx="38" cy="35" r="26" fill="#1c1e21"/><circle cx="38" cy="35" r="20" fill="#2a2d31" stroke="#000"/><circle cx="38" cy="35" r="4" fill="#000"/><text x="38" y="20" text-anchor="middle" font-size="7" fill="#aaa">+</text></svg>`,
        init() {
          p.r = readout(p);
          watch(p, "s", (lv, c) => {
            if (lv) { if (c - rise < FREQ / 20) freq = FREQ / (c - rise); rise = c; }
            last = c;
          });
        },
        frame(now) {
          const pin = pinOf(p, "s");
          const toggling = now - last < FREQ * 0.03 && freq > 20;
          const active = p.props.kind.startsWith("active");
          const f = toggling ? freq : active && pin && pin.level ? 2300 : 0;
          p.sound = f;
          set(p.q(".waves"), "opacity", f ? "0.9" : "0");
          text(p.r, f ? `${Math.round(f)} Hz` : "silent");
        },
      };
    },
  },

  servo: {
    name: "Servo motor", group: "Motors", pins: [["s", "SIG"]], power: ["5V", "GND"],
    about: "An SG90 servo: it turns to the angle its pulses ask for, 0.5 ms (0°) to 2.4 ms (180°) every 20 ms. Use the Servo library.",
    make(p) {
      let rise = 0, target = 90, angle = 90, width = 0;
      return {
        html: `<svg viewBox="0 0 120 92"><rect x="14" y="40" width="92" height="40" rx="4" fill="#1f63c7"/><rect x="4" y="52" width="112" height="10" rx="3" fill="#1f63c7"/>
          <circle cx="8" cy="57" r="2.5" fill="#fff"/><circle cx="112" cy="57" r="2.5" fill="#fff"/><text x="60" y="76" text-anchor="middle" font-size="8" fill="#cfe0ff">SG90</text>
          <circle cx="60" cy="40" r="11" fill="#e9ecef" stroke="#999"/><g class="horn"><path d="M60 34L22 38a3 3 0 0 0 0 4L60 46z" fill="#f8f9fa" stroke="#999"/><circle cx="60" cy="40" r="6" fill="#f8f9fa" stroke="#999"/></g>
          <path d="M18 34A44 44 0 0 1 102 34" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="2 3"/></svg>`,
        init() {
          p.r = readout(p);
          p.angle = () => (width ? target : null);          // the angle its pulses ask for (a check reads it)
          watch(p, "s", (lv, c) => {
            if (lv) rise = c;
            else if (rise) {
              const us = (c - rise) / US;
              if (us > 300 && us < 3000) { width = us; target = clamp((us - 544) / (2400 - 544) * 180, 0, 180); }
            }
          });
        },
        reset() { width = 0; rise = 0; },
        frame(now, dt) {
          const step = 600 * dt;                               // an SG90 turns about 60° in 0.1 s
          angle += clamp(target - angle, -step, step);
          set(p.q(".horn"), "transform", `rotate(${(angle).toFixed(1)} 60 40)`);
          text(p.r, width ? `${Math.round(angle)}°  (${(width / 1000).toFixed(2)} ms)` : "no pulses");
        },
      };
    },
  },

  lcd: {
    name: "LCD 16x2", group: "Lights and displays", wide: true,
    pins: [["rs", "RS"], ["e", "E"], ["d4", "D4"], ["d5", "D5"], ["d6", "D6"], ["d7", "D7"]], power: ["5V", "GND", "RW→GND"],
    props: { size: ["Size", ["16x2", "20x4"]] }, defaults: { size: "16x2" },
    about: "An HD44780 character display in 4-bit mode (RW to GND, contrast pot set). Use the LiquidCrystal library.",
    make(p) {
      const [cols, rows] = p.props.size === "20x4" ? [20, 4] : [16, 2];
      p.lcd = new HD44780(cols, rows);
      return {
        html: `<div class="lcdpcb"><div class="lcdbezel"><canvas class="lcd"></canvas></div></div>`,
        init() {
          watch(p, "e", (lv) => {
            if (lv) return;
            const n = (levelOf(p, "d7") << 3) | (levelOf(p, "d6") << 2) | (levelOf(p, "d5") << 1) | levelOf(p, "d4");
            p.lcd.bus(levelOf(p, "rs"), n << 4);
          });
        },
        frame(now) { if (p.lcd.dirty || p.lcd.blink) p.lcd.draw(p.q("canvas"), performance.now()); },
        powerOn() { p.lcd.powerOn(); },
        text: () => p.lcd.text(),
      };
    },
  },

  lcdi2c: {
    name: "LCD 16x2 (I2C)", group: "Lights and displays", wide: true, i2c: true,
    pins: [["sda", "SDA"], ["scl", "SCL"]], fixed: "i2c", power: ["5V", "GND"],
    props: { address: ["Address", ["0x27", "0x3F"]], size: ["Size", ["16x2", "20x4"]] }, defaults: { address: "0x27", size: "16x2" },
    about: "A character LCD with a PCF8574 I2C backpack: two wires, SDA on A4 and SCL on A5. Use LiquidCrystal_I2C.",
    make(p) {
      const [cols, rows] = p.props.size === "20x4" ? [20, 4] : [16, 2];
      p.lcd = new HD44780(cols, rows);
      p.lcd.backlight = false;
      return {
        html: `<div class="lcdpcb"><div class="lcdbezel"><canvas class="lcd"></canvas></div><div class="bp">I2C ${esc(p.props.address)}</div></div>`,
        init() { p.board.i2c(parseInt(p.props.address, 16), new Backpack(p.lcd)); },
        frame() { if (p.lcd.dirty || p.lcd.blink) p.lcd.draw(p.q("canvas"), performance.now()); },
        powerOn() { p.lcd.powerOn(); p.lcd.backlight = false; },
        text: () => p.lcd.text(),
      };
    },
  },

  oled: {
    name: "OLED 128x64 (I2C)", group: "Lights and displays", i2c: true, wide: true,
    pins: [["sda", "SDA"], ["scl", "SCL"]], fixed: "i2c", power: ["VCC", "GND"],
    props: { address: ["Address", ["0x3C", "0x3D"]] }, defaults: { address: "0x3C" },
    about: "An SSD1306 graphic display on I2C (SDA A4, SCL A5). Use the Adafruit_SSD1306 and Adafruit_GFX libraries.",
    make(p) {
      p.oled = new SSD1306();
      return {
        html: `<div class="oledpcb"><canvas class="oled" width="128" height="64"></canvas></div>`,
        init() { p.board.i2c(parseInt(p.props.address, 16), p.oled); },
        frame() { if (p.oled.dirty) p.oled.draw(p.q("canvas")); },
        powerOn() { p.oled.powerOn(); },
      };
    },
  },

  seg7: {
    name: "7-segment display", group: "Lights and displays",
    pins: [["a", "a"], ["b", "b"], ["c", "c"], ["d", "d"], ["e", "e"], ["f", "f"], ["g", "g"], ["dp", "dp"]], power: ["GND"],
    props: { common: ["Common pin", ["cathode (to GND)", "anode (to 5V)"]] }, defaults: { common: "cathode (to GND)" },
    about: "One digit of 8 LEDs, each with its resistor. Common cathode: a HIGH pin lights its segment; common anode: a LOW one.",
    make(p) {
      if (p.props.common.startsWith("anode")) p.power = ["5V"];
      return {
        html: `<svg viewBox="0 0 70 100"><rect x="2" y="2" width="66" height="96" rx="4" fill="#1b1b1b"/><g transform="translate(6 2) skewX(-5)">${segs()}</g></svg>`,
        frame(now) {
          const anode = p.props.common.startsWith("anode");
          for (const s of ["a", "b", "c", "d", "e", "f", "g", "dp"]) {
            let d = dutyOf(p, s, now);
            if (anode) d = driven(p, s) ? 1 - d : 0;
            set(p.q(".s-" + s), "fill-opacity", (0.12 + 0.88 * Math.pow(d, 0.6)).toFixed(3));
          }
        },
      };
    },
  },

  seg4: {
    name: "4-digit 7-segment", group: "Lights and displays", wide: true,
    pins: [["a", "a"], ["b", "b"], ["c", "c"], ["d", "d"], ["e", "e"], ["f", "f"], ["g", "g"], ["dp", "dp"], ["d1", "D1"], ["d2", "D2"], ["d3", "D3"], ["d4", "D4"]], power: [],
    about: "Four common-cathode digits that share their segment pins: show one digit at a time, switching fast (multiplexing). A digit lights when its D pin is LOW.",
    make(p) {
      const SEG = ["a", "b", "c", "d", "e", "f", "g", "dp"], IDS = [...SEG, "d1", "d2", "d3", "d4"];
      const acc = [0, 0, 0, 0].map(() => ({})), cur = {};
      let lastC = 0;
      const tally = (c) => {                     // each segment is lit for the time its digit's pin is LOW
        const dt = c - lastC;
        lastC = c;
        if (dt <= 0) return;
        for (let k = 0; k < 4; k++) {
          const dk = pinOf(p, "d" + (k + 1));
          if (!dk || cur["d" + (k + 1)] || dk.mode !== OUTPUT) continue;
          for (const s of SEG) if (cur[s]) acc[k][s] = (acc[k][s] || 0) + dt;
        }
      };
      return {
        html: `<svg viewBox="0 0 230 100"><rect x="2" y="2" width="226" height="96" rx="4" fill="#1b1b1b"/>${[0, 1, 2, 3].map((k) => `<g transform="translate(${8 + k * 55} 2) skewX(-5)" class="dg${k}">${segs()}</g>`).join("")}</svg>`,
        init() {
          lastC = p.board.cycles;
          for (const id of IDS) { cur[id] = levelOf(p, id); watch(p, id, (lv, c) => { tally(c); cur[id] = lv; }); }
        },
        frame(now) {
          tally(now);
          const span = Math.max(1, now - p.board.frameStart);
          for (let k = 0; k < 4; k++) {
            for (const s of SEG) {
              const d = clamp((acc[k][s] || 0) / span * 4, 0, 1);       // four digits share the time
              set(p.q(`.dg${k} .s-${s}`), "fill-opacity", (0.12 + 0.88 * Math.pow(d, 0.6)).toFixed(3));
              acc[k][s] = 0;
            }
          }
        },
        reset() { lastC = p.board.cycles; },
      };
    },
  },

  ultrasonic: {
    name: "Ultrasonic sensor (HC-SR04)", group: "Sensors", pins: [["trig", "TRIG"], ["echo", "ECHO"]], power: ["VCC", "GND"],
    defaults: { cm: 50 },
    about: "A 10 µs pulse on TRIG sends a burst of sound; ECHO then stays HIGH for the sound's trip there and back, 58 µs per cm. Read it with pulseIn(echo, HIGH).",
    make(p) {
      let rise = 0, busy = false, pinged = -1e12;
      return {
        html: `<svg viewBox="0 0 130 70"><rect x="4" y="16" width="122" height="50" rx="4" fill="#1f63c7"/><text x="65" y="27" text-anchor="middle" font-size="7" fill="#cfe0ff">HC-SR04</text>
          ${[34, 96].map((x) => `<circle cx="${x}" cy="44" r="18" fill="#c9cdd1" stroke="#8a9096" stroke-width="2"/><circle cx="${x}" cy="44" r="12" fill="#2b2f33"/><circle cx="${x}" cy="44" r="12" fill="url(#mesh)"/>`).join("")}
          <g class="ping" fill="none" stroke="currentColor" stroke-width="2" opacity="0"><path d="M24 12a16 16 0 0 1 20 0"/><path d="M18 6a26 26 0 0 1 32 0"/></g></svg>`,
        init() {
          p.board.drive(p.pins.echo, 0);
          slider(p, "cm", "Object at", 2, 450, 1, (v) => (v > 400 ? "out of range" : `${v} cm`), () => {});
          watch(p, "trig", (lv, c) => {
            if (lv) { rise = c; return; }
            if (busy || c - rise < 8 * US) return;
            busy = true; pinged = c;
            const cm = p.props.cm, echo = p.pins.echo;
            const width = cm > 400 ? 38000 : cm * 58.3;   // no echo: the sensor gives up after 38 ms
            p.board.at(460 * US, () => {
              p.board.drive(echo, 1);
              p.board.at(width * US, () => { p.board.drive(echo, 0); busy = false; });
            });
          });
        },
        reset() { busy = false; p.board.drive(p.pins.echo, 0); },
        frame(now) { set(p.q(".ping"), "opacity", now - pinged < FREQ * 0.08 ? "0.9" : "0"); },
      };
    },
  },

  dht: {
    name: "Temperature and humidity (DHT11)", group: "Sensors", pins: [["d", "DATA"]], power: ["VCC", "GND"],
    props: { model: ["Model", ["DHT11", "DHT22"]] }, defaults: { model: "DHT11", t: 27, h: 60 },
    about: "Pull DATA LOW to ask; the sensor answers with 40 bits: humidity, temperature and a checksum, each bit a HIGH pulse of 27 µs (0) or 70 µs (1). Use the DHT sensor library.",
    make(p) {
      let low = 0, busy = false;
      const dht22 = p.props.model === "DHT22";
      const answer = () => {
        const t = p.props.t, h = p.props.h;
        let b;
        if (dht22) {
          const hh = Math.round(h * 10), tt = Math.round(Math.abs(t) * 10) | (t < 0 ? 0x8000 : 0);
          b = [hh >> 8, hh & 255, tt >> 8, tt & 255];
        } else b = [Math.round(h), 0, Math.floor(t), Math.round((t - Math.floor(t)) * 10)];
        b.push(b.reduce((a, x) => a + x, 0) & 255);
        // [µs until the next change, the level after it]: 20 µs after the host lets go, LOW 80 µs and HIGH 80 µs,
        // then each bit: LOW 50 µs and HIGH 27 µs (0) or 70 µs (1); LOW 50 µs at the end, then the line is let go
        // (the module's pull-up resistor takes it HIGH).
        let k = 0;
        const steps = [[20, 0], [80, 1], [80, 0]];
        for (const byte of b) for (let i = 7; i >= 0; i--) steps.push([50, 1], [(byte >> i) & 1 ? 70 : 27, 0]);
        steps.push([50, 1]);
        const pin = p.pins.d;
        const next = () => {
          if (k >= steps.length) { busy = false; return; }
          const [wait, lv] = steps[k++];
          p.board.at(wait * US, () => { p.board.drive(pin, lv); next(); });
        };
        next();
      };
      return {
        html: `<svg viewBox="0 0 64 84"><rect x="6" y="2" width="52" height="64" rx="4" fill="${dht22 ? "#f1f3f4" : "#2a7fd4"}"/>
          ${[0, 1, 2, 3, 4, 5].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${12 + c * 11}" y="${8 + r * 9}" width="7" height="5" rx="1" fill="${dht22 ? "#c7ccd1" : "#16538f"}"/>`).join("")).join("")}
          <path d="M17 66v18M27 66v18M37 66v18M47 66v18" stroke="#9aa0a6" stroke-width="2.4"/></svg>`,
        init() {
          p.board.drive(p.pins.d, 1);         // the module's pull-up resistor on DATA
          slider(p, "t", "Temperature", dht22 ? -20 : 0, 50, 0.5, (v) => `${v} °C`, () => {});
          slider(p, "h", "Humidity", 20, 95, 1, (v) => `${v} %`, () => {});
          watch(p, "d", (lv, c, pin) => {
            if (busy) return;
            if (!lv && pin.mode === OUTPUT) low = c;
            else if (lv && low && pin.mode !== OUTPUT) {
              if (c - low >= (dht22 ? 500 : 800) * US) { busy = true; answer(); }
              low = 0;
            }
          });
        },
        reset() { busy = false; low = 0; p.board.drive(p.pins.d, 1); },
      };
    },
  },

  pir: {
    name: "Motion sensor (PIR)", group: "Sensors", pins: [["o", "OUT"]], power: ["VCC", "GND"],
    defaults: { hold: 3 },
    about: "An HC-SR501: OUT goes HIGH when something warm moves in front of it, and stays HIGH for the hold time.",
    make(p) {
      let until = 0;
      const trigger = () => {
        p.board.drive(p.pins.o, 1);
        if (!p.board.live) return;
        until = p.board.cycles + p.props.hold * FREQ;
        if (p.timer) p.board.cancel(p.timer);
        p.timer = p.board.at(p.props.hold * FREQ, () => { p.board.drive(p.pins.o, 0); p.timer = null; });
      };
      return {
        html: `<svg viewBox="0 0 80 70"><rect x="4" y="34" width="72" height="34" rx="3" fill="#2e7d32"/><path d="M14 40a26 26 0 0 1 52 0z" fill="#f5f5f5" stroke="#bbb"/>
          <path d="M22 36l6-12M34 31l2-14M46 31l-2-14M58 36l-6-12" stroke="#ddd" stroke-width="1.5"/><circle class="lamp" cx="66" cy="58" r="4" fill="#ff3d00" opacity=".15"/></svg>`,
        init() {
          p.board.drive(p.pins.o, 0);
          holdButton(p, "Walk past", trigger, () => {});
          slider(p, "hold", "Hold", 1, 10, 1, (v) => `${v} s`, () => {});
          p.key = trigger;
        },
        reset() { p.timer = null; p.board.drive(p.pins.o, 0); },
        frame() { set(p.q(".lamp"), "opacity", levelOf(p, "o") ? "1" : "0.15"); },
      };
    },
  },

  relay: {
    name: "Relay and lamp", group: "Outputs", pins: [["in", "IN"]], power: ["VCC", "GND"],
    props: { active: ["Turns on when IN is", ["HIGH", "LOW"]] }, defaults: { active: "HIGH" },
    about: "A 5 V relay module switching a 230 V lamp. Many modules turn on when IN is LOW (active-low).",
    make(p) {
      let was = false;
      return {
        html: `<svg viewBox="0 0 130 84"><rect x="4" y="30" width="62" height="50" rx="3" fill="#1f63c7"/><rect x="10" y="36" width="38" height="30" rx="2" fill="#1a3f8f" stroke="#0d2a66"/>
          <text x="29" y="54" text-anchor="middle" font-size="6" fill="#cfe0ff">SRD-05VDC</text><circle class="led" cx="58" cy="44" r="3.5" fill="#ff1744" opacity=".2"/>
          <path d="M66 50h18M66 64h28" stroke="#555" stroke-width="2"/><g transform="translate(104 34)"><circle class="glow" r="26" fill="#ffd54f" opacity="0" filter="url(#blur8)"/>
          <path d="M-12 8a14 14 0 1 1 24 0l-3 10h-18z" class="bulb" fill="#fff8e1" stroke="#999"/><rect x="-8" y="18" width="16" height="9" fill="#9e9e9e"/><path d="M-5 6l3-8 2 6 3-6 2 8" class="fil" stroke="#999" fill="none"/></g></svg>`,
        frame() {
          const pin = pinOf(p, "in");
          const on = !!pin && pin.mode === OUTPUT && pin.level === (p.props.active === "LOW" ? 0 : 1);
          if (on !== was) { was = on; p.el.classList.toggle("on", on); if (p.lab.sound) p.lab.click(); }
          set(p.q(".led"), "opacity", on ? "1" : "0.2");
          set(p.q(".glow"), "opacity", on ? "0.9" : "0");
          set(p.q(".bulb"), "fill", on ? "#ffe082" : "#fff8e1");
          set(p.q(".fil"), "stroke", on ? "#ff6f00" : "#999");
        },
      };
    },
  },

  motor: {
    name: "DC motor (L298N)", group: "Motors", pins: [["en", "ENA"], ["in1", "IN1"], ["in2", "IN2"]], power: ["12V", "GND"],
    about: "A DC motor through an L298N driver: IN1 and IN2 set the direction (HIGH/LOW one way, LOW/HIGH the other), and PWM on ENA the speed.",
    make(p) {
      let angle = 0, rpm = 0;
      return {
        html: `<svg viewBox="0 0 120 80"><rect x="2" y="44" width="54" height="34" rx="3" fill="#c62828"/><rect x="8" y="50" width="22" height="22" rx="2" fill="#222"/><text x="40" y="64" font-size="7" fill="#fff" text-anchor="middle">L298N</text>
          <rect x="62" y="34" width="40" height="30" rx="5" fill="#b0b5ba" stroke="#777"/><rect x="100" y="45" width="6" height="8" fill="#888"/>
          <g class="fan" transform="translate(106 49)"><path d="M0 0L-6 -30A8 8 0 0 1 6 -30z M0 0L30 -6A8 8 0 0 1 30 6z M0 0L6 30A8 8 0 0 1 -6 30z M0 0L-30 6A8 8 0 0 1 -30 -6z" fill="#90caf9" opacity=".9"/><circle r="4" fill="#555"/></g></svg>`,
        init() { p.r = readout(p); },
        frame(now, dt) {
          const sp = p.pins.en != null ? dutyOf(p, "en", now) : 1;
          const a = p.pins.in1 != null ? levelOf(p, "in1") : 1, b = p.pins.in2 != null ? levelOf(p, "in2") : 0;
          const target = (a === b ? 0 : a ? 1 : -1) * sp * 300;
          rpm += (target - rpm) * Math.min(1, dt * 4);
          angle = (angle + rpm * 6 * dt) % 360;
          set(p.q(".fan"), "transform", `translate(106 49) rotate(${angle.toFixed(1)})`);
          text(p.r, Math.abs(rpm) < 2 ? "stopped" : `${Math.round(Math.abs(rpm))} rpm ${rpm > 0 ? "↻" : "↺"}`);
        },
      };
    },
  },

  stepper: {
    name: "Stepper motor (28BYJ-48)", group: "Motors", pins: [["in1", "IN1"], ["in2", "IN2"], ["in3", "IN3"], ["in4", "IN4"]], power: ["5V", "GND"],
    about: "A 28BYJ-48 through a ULN2003 board: each change of the four coils' pattern turns it a step; 2048 full steps (4096 half steps) make a turn.",
    make(p) {
      const PH = [8, 12, 4, 6, 2, 3, 1, 9];          // the 8 half-step patterns (IN1 = 8)
      let phase = -1, half = 0;
      const coils = () => (levelOf(p, "in1") << 3) | (levelOf(p, "in2") << 2) | (levelOf(p, "in3") << 1) | levelOf(p, "in4");
      const turn = () => {
        const k = PH.indexOf(coils());
        if (k < 0) return;
        if (phase >= 0) { let d = (k - phase + 8) % 8; if (d > 4) d -= 8; if (Math.abs(d) <= 2) half += d; }
        phase = k;
      };
      return {
        html: `<svg viewBox="0 0 132 84"><circle cx="38" cy="44" r="34" fill="#c9a227" stroke="#8a6d10"/><circle cx="38" cy="44" r="24" fill="#1e5fbf"/>
          <g class="shaft"><circle cx="38" cy="44" r="6" fill="#ddd"/><rect x="36.5" y="22" width="3" height="18" fill="#eee"/></g>
          <rect x="80" y="20" width="48" height="60" rx="3" fill="#2e7d32"/><text x="104" y="32" text-anchor="middle" font-size="7" fill="#e8f5e9">ULN2003</text>
          ${["A", "B", "C", "D"].map((l, i) => `<circle class="c${i}" cx="${90 + i * 9.5}" cy="64" r="3.4" fill="#ff1744" opacity=".2"/><text x="${90 + i * 9.5}" y="76" font-size="6" text-anchor="middle" fill="#e8f5e9">${l}</text>`).join("")}</svg>`,
        init() { p.r = readout(p); for (const id of ["in1", "in2", "in3", "in4"]) watch(p, id, turn); },
        frame() {
          const deg = half / 4096 * 360;
          set(p.q(".shaft"), "transform", `rotate(${deg.toFixed(2)} 38 44)`);
          ["in1", "in2", "in3", "in4"].forEach((id, i) => set(p.q(".c" + i), "opacity", levelOf(p, id) ? "1" : "0.2"));
          text(p.r, `${(half / 2).toFixed(1)} steps, ${deg.toFixed(1)}°`);
        },
      };
    },
  },

  keypad: {
    name: "Keypad 4x4", group: "Inputs", wide: true,
    pins: [["r1", "R1"], ["r2", "R2"], ["r3", "R3"], ["r4", "R4"], ["c1", "C1"], ["c2", "C2"], ["c3", "C3"], ["c4", "C4"]], power: [],
    about: "16 keys at the crossings of 4 row and 4 column wires. Use the Keypad library: it drives each column LOW in turn and reads the rows.",
    make(p) {
      const KEYS = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];
      const down = new Set();
      // A pressed key joins its row and column: an Arduino output on one sets the level of the other.
      const settle = () => {
        const drives = {};
        for (const k of down) {
          const r = "r" + (Math.floor(k / 4) + 1), c = "c" + (k % 4 + 1);
          const pr = pinOf(p, r), pc = pinOf(p, c);
          if (!pr || !pc) continue;
          if (pc.mode === OUTPUT && pr.mode !== OUTPUT) drives[r] = drives[r] === 0 ? 0 : pc.out;
          if (pr.mode === OUTPUT && pc.mode !== OUTPUT) drives[c] = drives[c] === 0 ? 0 : pr.out;
        }
        for (const id of ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"]) {
          const pin = pinOf(p, id);
          if (!pin) continue;
          const v = id in drives ? drives[id] : null;
          if (pin.drive !== v) p.board.drive(p.pins[id], v);
        }
      };
      const press = (k, on) => { if (on) down.add(k); else down.delete(k); p.q(`[data-k="${k}"]`)?.classList.toggle("on", on); settle(); };
      return {
        html: `<div class="keypad">${KEYS.map((k, i) => `<button type="button" data-k="${i}" class="${/[A-D]/.test(k) ? "kx" : ""}">${k}</button>`).join("")}</div>`,
        init() {
          // a column becoming an output (pinMode) matters as much as a change of level
          for (const id of ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"]) if (p.pins[id] != null) p.board.watchAny(p.pins[id], () => { if (down.size) settle(); });
          p.el.querySelectorAll(".keypad button").forEach((b) => pressable(b, () => press(Number(b.dataset.k), true), () => press(Number(b.dataset.k), false)));
          p.keys = (ch, on) => { const i = KEYS.indexOf(ch.toUpperCase()); if (i < 0) return false; press(i, on); return true; };
        },
      };
    },
  },

  soil: {
    name: "Soil moisture sensor", group: "Sensors", pins: [["o", "AO"]], power: ["VCC", "GND"], analog: true,
    defaults: { m: 30 },
    about: "Two probes in the soil: wet soil conducts, so the reading falls as the soil gets wetter (dry ≈ 1023, in water ≈ 300).",
    make(p) {
      const apply = () => { p.board.voltage(p.pins.o, VCC(p) * (1 - 0.7 * p.props.m / 100)); set(p.q(".water"), "opacity", (0.1 + 0.8 * p.props.m / 100).toFixed(2)); };
      return {
        html: `<svg viewBox="0 0 80 84"><rect x="2" y="40" width="76" height="42" rx="3" fill="#6d4c41"/><rect class="water" x="2" y="40" width="76" height="42" rx="3" fill="#1565c0" opacity=".3"/>
          <path d="M28 4h24v14l-4 4v40l-4 6-4-6V22h0v40l-4 6-4-6V22l-4-4z" fill="#1f63c7"/><path d="M32 24v36M48 24v36" stroke="#e0c068" stroke-width="3"/></svg>`,
        init() { slider(p, "m", "Moisture", 0, 100, 1, (v) => `${v} %`, apply); apply(); },
      };
    },
  },

  gas: {
    name: "Gas sensor (MQ-2)", group: "Sensors", pins: [["ao", "AO"], ["do", "DO"]], power: ["VCC", "GND"], analog: true,
    defaults: { g: 10, th: 40 },
    about: "Smoke and LPG raise AO's voltage. DO goes LOW when the gas passes the level set on the board's own knob.",
    make(p) {
      const apply = () => {
        if (p.pins.ao != null) p.board.voltage(p.pins.ao, VCC(p) * (0.08 + 0.84 * p.props.g / 100));
        if (p.pins.do != null) p.board.drive(p.pins.do, p.props.g >= p.props.th ? 0 : 1);
        set(p.q(".smoke"), "opacity", (p.props.g / 100).toFixed(2));
      };
      return {
        html: `<svg viewBox="0 0 80 74"><rect x="4" y="34" width="72" height="38" rx="3" fill="#1f63c7"/><circle cx="40" cy="34" r="20" fill="#cfd4d9" stroke="#888"/><circle cx="40" cy="34" r="14" fill="url(#mesh)" stroke="#999"/>
          <g class="smoke" opacity=".1" fill="#9e9e9e"><circle cx="20" cy="12" r="7"/><circle cx="32" cy="8" r="8"/><circle cx="48" cy="9" r="7"/><circle cx="60" cy="13" r="6"/></g></svg>`,
        init() {
          slider(p, "g", "Gas", 0, 100, 1, (v) => `${v} %`, apply);
          slider(p, "th", "DO level", 5, 95, 1, (v) => `${v} %`, apply);
          apply();
        },
      };
    },
  },

  joystick: {
    name: "Joystick", group: "Inputs", pins: [["x", "VRx"], ["y", "VRy"], ["sw", "SW"]], power: ["5V", "GND"], analog: true,
    defaults: { x: 50, y: 50 },
    about: "Two potentiometers (X and Y, 0 to 1023, 512 in the middle) and a push switch to GND (use INPUT_PULLUP).",
    make(p) {
      const apply = () => {
        if (p.pins.x != null) p.board.voltage(p.pins.x, VCC(p) * p.props.x / 100);
        if (p.pins.y != null) p.board.voltage(p.pins.y, VCC(p) * p.props.y / 100);
        set(p.q(".stick"), "transform", `translate(${(p.props.x - 50) * 0.36} ${(50 - p.props.y) * 0.36})`);
      };
      return {
        html: `<svg viewBox="0 0 80 80"><rect x="4" y="4" width="72" height="72" rx="4" fill="#1a1a1a"/><circle cx="40" cy="40" r="26" fill="#333" stroke="#555"/><g class="stick"><circle cx="40" cy="40" r="15" fill="#444" stroke="#777"/><circle cx="40" cy="40" r="9" fill="#555"/></g></svg>`,
        init() {
          const svg = p.q("svg");
          svg.style.cursor = "grab"; svg.style.touchAction = "none";
          const move = (e) => {
            const r = svg.getBoundingClientRect();
            p.props.x = Math.round(clamp(50 + (e.clientX - r.left - r.width / 2) / (r.width * 0.36) * 50, 0, 100));
            p.props.y = Math.round(clamp(50 - (e.clientY - r.top - r.height / 2) / (r.height * 0.36) * 50, 0, 100));
            apply();
          };
          svg.addEventListener("pointerdown", (e) => { svg.setPointerCapture(e.pointerId); move(e); svg.onpointermove = move; });
          svg.addEventListener("pointerup", () => { svg.onpointermove = null; p.props.x = 50; p.props.y = 50; apply(); });
          if (p.pins.sw != null) holdButton(p, "Press", () => p.board.drive(p.pins.sw, 0), () => p.board.drive(p.pins.sw, null));
          apply();
        },
      };
    },
  },

  sensor: {
    name: "IR obstacle / flame sensor", group: "Sensors", pins: [["o", "OUT"]], power: ["VCC", "GND"],
    props: { kind: ["Sensor", ["IR obstacle", "flame", "sound", "tilt", "touch"]] }, defaults: { kind: "IR obstacle" },
    about: "A sensor module with a digital output: OUT goes LOW while it senses something (an obstacle, a flame, a loud sound), HIGH otherwise; a touch sensor's goes HIGH.",
    make(p) {
      const highWhen = p.props.kind === "touch";
      const icon = { "IR obstacle": "▣", flame: "🔥", sound: "🔊", tilt: "⤢", touch: "☝" }[p.props.kind] || "▣";
      const set1 = (on) => { p.board.drive(p.pins.o, on === highWhen ? 1 : 0); p.el.classList.toggle("sensing", on); };
      return {
        html: `<svg viewBox="0 0 86 60"><rect x="4" y="8" width="78" height="48" rx="3" fill="#1f63c7"/><circle cx="22" cy="28" r="9" fill="#333"/><circle cx="42" cy="28" r="9" fill="#111"/>
          <text x="66" y="34" text-anchor="middle" font-size="16">${icon}</text><circle class="lamp" cx="22" cy="48" r="3" fill="#00e676" opacity=".2"/></svg>`,
        init() { set1(false); holdButton(p, p.props.kind === "IR obstacle" ? "Obstacle" : p.props.kind === "flame" ? "Flame" : p.props.kind === "sound" ? "Clap" : p.props.kind === "tilt" ? "Tilt" : "Touch", () => set1(true), () => set1(false)); p.key = () => set1(true); p.keyUp = () => set1(false); },
        frame() { set(p.q(".lamp"), "opacity", p.el.classList.contains("sensing") ? "1" : "0.2"); },
      };
    },
  },

  shift595: {
    name: "Shift register (74HC595) + 8 LEDs", group: "Lights and displays", wide: true, pins: [["ds", "DS"], ["sh", "SH_CP"], ["st", "ST_CP"]], power: ["5V", "GND"],
    about: "Eight outputs from three pins: each rising edge of SH_CP (clock) shifts DS (data) in, and a rising edge of ST_CP (latch) shows the 8 bits on the LEDs. Use shiftOut().",
    make(p) {
      let reg = 0, out = 0;
      return {
        html: `<svg viewBox="0 0 200 74"><rect x="6" y="40" width="56" height="26" rx="2" fill="#222"/><text x="34" y="56" text-anchor="middle" font-size="7" fill="#ccc">74HC595</text>
          ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<g transform="translate(${186 - i * 16} 0)"><circle class="q${i}" cx="0" cy="30" r="6" fill="#ff3322" opacity=".15"/><text x="0" y="50" font-size="6" text-anchor="middle" fill="currentColor">Q${i}</text></g>`).join("")}</svg>`,
        init() {
          watch(p, "sh", (lv) => { if (lv) reg = ((reg << 1) | levelOf(p, "ds")) & 255; });
          watch(p, "st", (lv) => { if (lv) out = reg; });
        },
        frame() { for (let i = 0; i < 8; i++) set(p.q(".q" + i), "opacity", out >> i & 1 ? "1" : "0.15"); },
        powerOn() { reg = 0; out = 0; },
      };
    },
  },
};

function segs() {
  return `<polygon class="s-a" points="14,6 46,6 50,10 46,14 14,14 10,10" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-b" points="50,12 54,16 54,44 50,48 46,44 46,16" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-c" points="50,52 54,56 54,84 50,88 46,84 46,56" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-d" points="14,86 46,86 50,90 46,94 14,94 10,90" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-e" points="10,52 14,56 14,84 10,88 6,84 6,56" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-f" points="10,12 14,16 14,44 10,48 6,44 6,16" fill="#ff2a1a" fill-opacity=".12"/>
    <polygon class="s-g" points="14,46 46,46 50,50 46,54 14,54 10,50" fill="#ff2a1a" fill-opacity=".12"/>
    <circle class="s-dp" cx="58" cy="91" r="4" fill="#ff2a1a" fill-opacity=".12"/>`;
}

Object.assign(PARTS, MODULE_PARTS, CHIP_PARTS, PARTNER_PARTS);

/** Which pins a part's pin may go to on a board (boards.js): A0-A5 and the like for an analog part's signal. */
export function analogPin(def, id) {
  return !!def.analog && !(def === PARTS.gas && id === "do") && !(def === PARTS.joystick && id === "sw");
}
