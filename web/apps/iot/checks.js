// FoCT Virtual Labs - IoT Lab: hints and "Check my work" for the practicals (practicals.js). A check runs the student's
// program on the practical's circuit, on a clock it drives (check.js: run, press, slide, watch, lines ...), works the
// parts and says what is right. During an exam the lab server sends this file empty.

const f2 = (v) => Number(v).toFixed(2), f1 = (v) => Number(v).toFixed(1), pc = (v) => `${Math.round(v * 100)}%`;
/** the first number in each line printed after mark */
const firsts = (t, m, re) => t.lines(m).filter((l) => !re || re.test(l)).map((l) => Number((l.match(/-?\d+(?:\.\d+)?/) || [NaN])[0])).filter((n) => !Number.isNaN(n));
const last = (a) => a[a.length - 1];

/** A pin that blinks: an output, round in period seconds, on duty of the time. */
async function blinks(t, pin, period, duty, sec, what = "The LED") {
  const w = await t.watch(pin, sec);
  if (w.rises < 2) return t.no(`${what} on ${pin} did not blink: it went on ${w.rises} time(s) in ${sec} s${t.mode(pin) === "OUTPUT" ? "" : ` (and ${pin} is not an OUTPUT: pinMode)`}.`);
  t.expect(t.near(w.period, period, 0.08), `${what} goes round every ${f2(w.period)} s.`, `${what} goes round every ${f2(w.period)} s: it should take ${period} s.`);
  t.expect(Math.abs(w.duty - duty) <= 0.08, `It is on ${pc(w.duty)} of the time.`, `It is on ${pc(w.duty)} of the time, not ${pc(duty)}.`);
}
/** Each press of a (bouncing) button toggles an LED. */
async function toggles(t, pin, presses = 4) {
  await t.run(0.5);
  const start = t.level(pin), seen = [];
  for (let i = 0; i < presses; i++) { await t.click("button", 250); await t.run(0.4); seen.push(t.level(pin)); }
  const want = seen.map((_, i) => (i % 2 === 0 ? 1 - start : start));
  const good = seen.every((v, i) => v === want[i]);
  const states = seen.map((v) => (v ? "on" : "off")).join(", ");
  if (seen.every((v) => v === start)) return t.no(`${presses} presses: the LED on ${pin} never changed.`);
  return t.expect(good, `${presses} presses: the LED went ${states}.`, `${presses} presses left the LED ${states}: each press should switch it once (a bounce counted twice, or a press missed?).`);
}
/** The duty of a PWM pin follows a knob. */
async function follows(t, part, key, pin, points, sec = 0.5, tol = 0.06) {
  for (const v of points) {
    t.slide(part, key, v);
    await t.run(0.4);
    const d = await t.duty(pin, sec);
    t.expect(Math.abs(d - v / 100) <= tol, `Knob at ${v}%: the LED is on ${pc(d)} of the time.`, `Knob at ${v}%: the LED (${pin}) is on ${pc(d)} of the time; it should be about ${v}%.`);
  }
}
/** The board's web page has started (its server listens). */
async function served(t, port, sec = 8) {
  const ok = await t.until(() => t.serving().includes(port), sec, 0.1);
  const why = t.board.def.id === "pi" ? `app.run(host="0.0.0.0", port=${port})?` : "did the board join the Wi-Fi, and server.begin()?";
  t.expect(ok, `A web server listens on port ${port}.`, `No web server started on port ${port} in ${sec} s (${why}).`);
  return ok;
}

export const CHECKS = {
  // ------------------------------------------------------------------------------------------ Uno: digital output
  blink: {
    hint: "<code>pinMode(LED_BUILTIN, OUTPUT)</code> in <code>setup()</code>; in <code>loop()</code>: <code>digitalWrite(LED_BUILTIN, HIGH)</code>, <code>delay(1000)</code>, then LOW and another <code>delay(1000)</code>.",
    async run(t) { await t.run(0.3); await blinks(t, "D13", 2.0, 0.5, 6.5); },
  },
  led: {
    hint: "As Blink, with pin 8 and <code>delay(500)</code> twice.",
    async run(t) { await t.run(0.3); await blinks(t, "D8", 1.0, 0.5, 4.2); },
  },
  traffic: {
    hint: "A function <code>light(red, yellow, green, ms)</code> that writes the three pins and waits <code>ms</code> keeps <code>loop()</code> to four lines.",
    async run(t) {
      const state = () => `${t.level("D12") ? "R" : ""}${t.level("D11") ? "Y" : ""}${t.level("D10") ? "G" : ""}` || "-";
      const runs = t.runs(await t.sample(state, 19.6, 0.05)).slice(1, -1);
      const want = { G: 5, Y: 2, R: 5, RY: 1 }, next = { G: "Y", Y: "R", R: "RY", RY: "G" };
      const name = { G: "green", Y: "yellow", R: "red", RY: "red and yellow", "-": "all off" };
      if (runs.length < 4) return t.no(`The lights changed ${runs.length + 1} time(s) in 19 s: a whole cycle takes 13 s.`);
      let bad = 0;
      for (let i = 0; i < runs.length; i++) {
        const r = runs[i];
        if (!(r.v in want)) { t.no(`At ${f1(r.from)} s the lights were ${name[r.v] || r.v} for ${f1(r.len)} s: that is not a step of the cycle.`); bad++; continue; }
        if (Math.abs(r.len - want[r.v]) > 0.3) { t.no(`${name[r.v]} lasted ${f1(r.len)} s, not ${want[r.v]} s.`); bad++; }
        if (runs[i + 1] && runs[i + 1].v !== next[r.v]) { t.no(`After ${name[r.v]} came ${name[runs[i + 1].v] || runs[i + 1].v}, not ${name[next[r.v]]}.`); bad++; }
      }
      if (!bad) t.ok(`The steps came in order: ${runs.map((r) => `${name[r.v]} ${f1(r.len)} s`).join(", ")}.`);
    },
  },
  millis: {
    hint: "Keep <code>unsigned long last1, last2</code>; in <code>loop()</code>: <code>if (millis() - last1 &gt;= 500) { last1 = millis(); toggle pin 12; }</code>, and the same with 170 for pin 11. No <code>delay()</code>.",
    async run(t) {
      await t.run(0.3);
      const w = await t.watchAll(["D12", "D11"], 4.2);
      for (const [pin, half] of [["D12", 0.5], ["D11", 0.17]]) {
        if (w[pin].rises < 2) { t.no(`The LED on ${pin} does not blink.`); continue; }
        t.expect(t.near(w[pin].period, 2 * half, 0.08), `${pin} changes every ${Math.round(w[pin].period * 500)} ms.`, `${pin} changes every ${Math.round(w[pin].period * 500)} ms, not ${half * 1000}.`);
      }
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: inputs
  button: {
    hint: "<code>pinMode(2, INPUT_PULLUP)</code>: pressed reads LOW. Then <code>digitalWrite(13, digitalRead(2) == LOW)</code> in <code>loop()</code>.",
    async run(t) {
      await t.run(0.5);
      t.expect(!t.level("D13"), "Not pressed: the LED is off.", "With the button not pressed the LED on pin 13 is on (INPUT_PULLUP, and pressed is LOW).");
      t.press("button");
      await t.run(0.4);
      t.expect(t.level("D13"), "Held down: the LED lights.", "With the button held down the LED stays off.");
      t.release("button");
      await t.run(0.4);
      t.expect(!t.level("D13"), "Let go: the LED goes off.", "After the button is let go the LED stays on.");
    },
  },
  toggle: {
    hint: "Remember the button's last steady state. When the reading changes, note <code>millis()</code>; only when it has stayed the same for 30 ms or more is it the new steady state, and a new LOW is a press: <code>ledOn = !ledOn</code>.",
    async run(t) { await toggles(t, "D9", 4); },
  },
  count: {
    hint: "Count a press when the button goes from HIGH to LOW, then <code>delay(50)</code> (the bouncing is over) before reading it again; print the count each time.",
    async run(t) {
      await t.run(0.6);
      const m = t.mark();
      for (let i = 0; i < 3; i++) { await t.click("button", 200); await t.run(0.4); }
      const ns = firsts(t, m, /press/i);
      if (!ns.length) return t.no("Nothing like Presses: 1 was printed for three presses (9600 baud?).");
      t.expect(last(ns) === 3 && Math.max(...ns) === 3, `Three presses: it printed ${ns.join(", ")}.`, `Three presses printed ${ns.join(", ")}: the last should be 3${Math.max(...ns) > 3 ? " (each bounce was counted)" : ""}.`);
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: analog and PWM
  pot: {
    hint: "<code>Serial.println(analogRead(A0)); delay(100);</code>",
    async run(t) {
      await t.run(0.4);
      for (const [v, want] of [[20, 205], [80, 818]]) {
        t.slide("pot", "value", v);
        await t.run(0.3);
        const m = t.mark();
        await t.run(1.2);
        const ns = firsts(t, m);
        if (ns.length < 5) { t.no(`In 1.2 s it printed ${ns.length} reading(s): print at least five a second.`); continue; }
        t.expect(Math.abs(last(ns) - want) <= 12, `Knob at ${v}%: it prints ${last(ns)}.`, `Knob at ${v}%: it prints ${last(ns)}; analogRead(A0) gives about ${want}.`);
      }
    },
  },
  dimmer: {
    hint: "<code>analogWrite(9, map(analogRead(A0), 0, 1023, 0, 255));</code> in <code>loop()</code>.",
    async run(t) { await t.run(0.3); await follows(t, "pot", "value", "D9", [10, 50, 90]); },
  },
  fade: {
    hint: "Two <code>for</code> loops in <code>loop()</code>: <code>analogWrite(9, v)</code> for v from 0 up to 255, then back down, with a <code>delay(10)</code> or so at each step.",
    async run(t) {
      const levels = [];
      for (let k = 0; k < 60; k++) levels.push(await t.duty("D9", 0.1));
      const lo = Math.min(...levels), hi = Math.max(...levels), mid = levels.filter((d) => d > 0.2 && d < 0.8).length;
      t.expect(lo < 0.1, `It gets down to ${pc(lo)}.`, `It never gets darker than ${pc(lo)}: fade right down to off.`);
      t.expect(hi > 0.9, `It gets up to ${pc(hi)}.`, `It never gets brighter than ${pc(hi)}: fade right up to full.`);
      t.expect(mid >= 6, "It passes through the levels in between: it fades.", "It jumps between off and on: it should fade through the levels in between (analogWrite).");
    },
  },
  nightlamp: {
    hint: "Keep <code>bool on</code>: <code>if (!on &amp;&amp; light &lt; 500) on = true; if (on &amp;&amp; light &gt; 600) on = false;</code> then <code>digitalWrite(9, on)</code>.",
    async run(t) {
      await t.run(0.4);
      t.slide("ldr", "lux", 2);
      await t.run(1.0);
      t.expect(t.level("D9"), "In the dark the lamp is on.", "In the dark (A0 reads below 500) the lamp on pin 9 stays off.");
      t.slide("ldr", "lux", 1000);
      await t.run(1.0);
      t.expect(!t.level("D9"), "In bright light it goes off.", "In bright light (A0 above 600) the lamp stays on.");
    },
  },
  lm35: {
    hint: "<code>float c = analogRead(A1) * 500.0 / 1023;</code> (5 V is 500 °C for the LM35's 10 mV/°C); <code>Serial.println(c, 1)</code> every second.",
    async run(t) {
      await t.run(0.3);
      for (const c of [31, 18.5]) {
        t.slide("lm35", "t", c);
        await t.run(0.3);
        const m = t.mark();
        await t.run(2.4);
        const ns = firsts(t, m);
        if (!ns.length) { t.no("It printed no temperature in 2.4 s (9600 baud?)."); continue; }
        t.expect(Math.abs(last(ns) - c) <= 0.6, `At ${c} °C it prints ${last(ns)}.`, `At ${c} °C it prints ${last(ns)}.`);
      }
    },
  },
  doorbell: {
    hint: "<code>if (digitalRead(2) == LOW) { tone(8, 659, 400); delay(450); tone(8, 523, 700); delay(1000); }</code> with <code>pinMode(2, INPUT_PULLUP)</code>.",
    async run(t) {
      await t.run(0.5);
      let w = await t.watch("D8", 1.0);
      t.expect(w.rises < 3, "Silent while nobody presses.", "The buzzer sounds when nobody presses the button.");
      t.press("button");
      w = await t.watch("D8", 0.5);
      t.release("button");
      const f = w.rises / 0.5;
      t.expect(f >= 200 && f <= 3200, `A press: it sounds at about ${Math.round(f)} Hz.`, f ? `A press sounds at about ${Math.round(f)} Hz: use tone() with 200 to 3000 Hz.` : "A press of the button on pin 2 does not sound the buzzer on pin 8.");
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: displays
  lcd: {
    hint: "<code>LiquidCrystal lcd(12, 11, 5, 4, 3, 2);</code> <code>lcd.begin(16, 2)</code> and print the greeting in <code>setup()</code>; in <code>loop()</code> <code>lcd.setCursor(0, 1)</code> and print <code>millis() / 1000</code>.",
    async run(t) {
      await t.run(2.6);
      let L = t.lcd();
      t.expect(/Hello, World!/.test(L[0] || ""), `First line: ${(L[0] || "").trim()}`, `The first line shows "${(L[0] || "").trim()}", not Hello, World!`);
      const n1 = Number(((L[1] || "").match(/\d+/) || [NaN])[0]);
      await t.run(2);
      L = t.lcd();
      const n2 = Number(((L[1] || "").match(/\d+/) || [NaN])[0]);
      t.expect(Math.abs(n2 - t.time) <= 1.3 && n2 > n1, `Second line: ${(L[1] || "").trim()} (it has run ${f1(t.time)} s).`, `The second line shows "${(L[1] || "").trim()}" after ${f1(t.time)} s: it should count the seconds.`);
    },
  },
  lcdi2c: {
    hint: "<code>LiquidCrystal_I2C lcd(0x27, 16, 2);</code> <code>lcd.init(); lcd.backlight();</code> then in <code>loop()</code>: <code>lcd.setCursor(0, 1); lcd.print(analogRead(A1) * 500.0 / 1023, 1);</code>",
    async run(t) {
      for (const c of [27.5, 33]) {
        t.slide("lm35", "t", c);
        await t.run(2);
        const text = t.lcd().join(" ");
        const ns = (text.match(/-?\d+\.\d/g) || []).map(Number);
        t.expect(ns.some((n) => Math.abs(n - c) <= 0.6), `At ${c} °C the LCD shows: ${text.replace(/\s+/g, " ").trim()}`, `At ${c} °C the LCD shows "${text.replace(/\s+/g, " ").trim()}": the temperature with one decimal is not on it.`);
      }
    },
  },
  seg7: {
    hint: "Keep each digit's 7 segments as a byte (bit 0 = a ... bit 6 = g), e.g. <code>0x3F</code> for 0 and <code>0x06</code> for 1; write bit s of it to pin 2 + s.",
    async run(t) {
      const DIG = [[0x3f], [0x06], [0x5b], [0x4f], [0x66], [0x6d], [0x7d, 0x7c], [0x07, 0x27], [0x7f], [0x6f, 0x67]];
      const digit = () => { let v = 0; for (let s = 0; s < 7; s++) if (t.level("D" + (2 + s))) v |= 1 << s; return DIG.findIndex((d) => d.includes(v)); };
      const runs = t.runs(await t.sample(digit, 9.5, 0.05)).filter((r) => r.len > 0.15);
      const shown = runs.map((r) => (r.v < 0 ? "?" : r.v));
      if (runs.length < 5) return t.no(`The display showed only ${shown.join(", ")} in 9.5 s.`);
      let order = true;
      for (let i = 1; i < runs.length; i++) if (runs[i].v !== (runs[i - 1].v + 1) % 10) order = false;
      t.expect(order && runs.every((r) => r.v >= 0), `It counts: ${shown.join(", ")}.`, `It showed ${shown.join(", ")}: it should count 0, 1, 2 ... 9 (? is not a digit).`);
      const mid = runs.slice(1, -1).map((r) => r.len);
      if (mid.length) t.expect(mid.every((l) => Math.abs(l - 0.7) <= 0.1), "Each digit stays 0.7 s.", `The digits stay ${mid.map(f2).join(", ")} s: 0.7 s each.`);
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: sensors
  ultrasonic: {
    hint: "<code>digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW); long us = pulseIn(10, HIGH, 30000); float cm = us / 58.0;</code>",
    async run(t) {
      await t.run(0.3);
      for (const cm of [50, 123]) {
        t.slide("ultrasonic", "cm", cm);
        await t.run(0.4);
        const m = t.mark();
        await t.run(1.2);
        const ns = firsts(t, m);
        if (ns.length < 3) { t.no(`In 1.2 s it printed ${ns.length} distance(s): at least three a second.`); continue; }
        t.expect(Math.abs(last(ns) - cm) <= 2, `At ${cm} cm it prints ${last(ns)}.`, `At ${cm} cm it prints ${last(ns)}.`);
      }
    },
  },
  dht: {
    hint: "<code>DHT dht(2, DHT11);</code> <code>dht.begin()</code>; every 2 s <code>dht.readTemperature()</code> and <code>dht.readHumidity()</code>, each on its own line of the LCD.",
    async run(t) {
      t.slide("dht", "t", 31);
      t.slide("dht", "h", 64);
      await t.run(5);
      const text = t.lcd().join(" ");
      t.expect(/31/.test(text), "The LCD shows the temperature (31).", `The LCD shows "${text.trim()}": no temperature (31) on it.`);
      t.expect(/64/.test(text), "and the humidity (64).", `No humidity (64) on the LCD: "${text.trim()}".`);
    },
  },
  pir: {
    hint: "<code>bool moving = digitalRead(2);</code> <code>digitalWrite(13, moving);</code> and <code>if (moving) tone(8, 2000); else noTone(8);</code>",
    async run(t) {
      await t.run(0.6);
      t.expect(!t.level("D13"), "Nothing moves: the LED is off.", "The LED on pin 13 is on with no motion.");
      t.press("pir");
      await t.run(0.4);
      t.expect(t.level("D13"), "Motion: the LED lights.", "The PIR sees motion but the LED on pin 13 stays off.");
      const w = await t.watch("D8", 0.5);
      t.expect(w.rises > 50, "The buzzer sounds.", "The buzzer on pin 8 stays silent while there is motion.");
      await t.run(2.6);
      t.expect(!t.level("D13"), "When the motion is over, the LED goes off.", "The PIR went LOW but the LED stays on.");
    },
  },
  irsensor: {
    hint: "Count when the pin goes from HIGH to LOW (an object arrives): keep the last reading and compare. <code>digitalWrite(13, digitalRead(4) == LOW)</code>.",
    async run(t) {
      await t.run(0.5);
      const m = t.mark();
      let lit = true;
      for (let i = 0; i < 3; i++) { t.press("sensor"); await t.run(0.4); lit = lit && !!t.level("D13"); t.release("sensor"); await t.run(0.4); }
      const ns = firsts(t, m, /object/i);
      t.expect(ns.length && last(ns) === 3, `Three objects: it printed ${ns.join(", ")}.`, `Three objects passed and it printed ${ns.join(", ") || "no count"}: the last should be 3.`);
      t.expect(lit, "The LED lights while an object is there.", "The LED on pin 13 does not light while an object is there.");
    },
  },
  keypad: {
    hint: "<code>#include &lt;Keypad.h&gt;</code> with the keymap, <code>rowPins = {9, 8, 7, 6}</code>, <code>colPins = {5, 4, 3, 2}</code>; <code>char k = keypad.getKey(); if (k) Serial.println(k);</code>",
    async run(t) {
      await t.run(0.5);
      const m = t.mark();
      await t.keys("7A#0");
      await t.run(0.3);
      const got = t.lines(m).map((l) => l.trim().slice(-1)).join("");
      t.expect(got === "7A#0", `Keys 7, A, #, 0 printed as ${got.split("").join(", ")}.`, `Keys 7, A, #, 0 were pressed; it printed ${got ? got.split("").join(", ") : "nothing"}.`);
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: motors and commands
  knob: {
    hint: "<code>Servo servo; servo.attach(9);</code> then <code>servo.write(map(analogRead(A0), 0, 1023, 0, 180));</code> and a short <code>delay(15)</code>.",
    async run(t) {
      await t.run(0.3);
      for (const [v, a] of [[0, 0], [50, 90], [100, 180]]) {
        t.slide("pot", "value", v);
        await t.run(0.6);
        const got = t.servo();
        t.expect(got != null && Math.abs(got - a) <= 8, `Knob at ${v}%: the servo is at ${got}°.`, got == null ? "The servo on pin 9 gets no pulses (servo.attach(9)?)." : `Knob at ${v}%: the servo is at ${got}°, not ${a}°.`);
      }
    },
  },
  relay: {
    hint: "<code>if (Serial.available()) { String cmd = Serial.readStringUntil('\\n'); cmd.trim(); if (cmd == \"ON\") ... }</code>",
    async run(t) {
      await t.run(0.5);
      let m = t.mark();
      t.send("ON");
      await t.run(0.6);
      const on = t.expect(t.level("D7"), "ON: the relay (pin 7) switches on.", "After ON the relay's pin 7 is still LOW.");
      t.expect(/lamp on/i.test(t.since(m)), "and it answers Lamp on.", "After ON it does not print Lamp on.");
      m = t.mark();
      t.send("OFF");
      await t.run(0.6);
      if (on) t.expect(!t.level("D7"), "OFF: the relay switches off.", "After OFF pin 7 is still HIGH.");
      t.expect(/lamp off/i.test(t.since(m)), "and it answers Lamp off.", "After OFF it does not print Lamp off.");
    },
  },
  scanner: {
    hint: "<code>for (byte a = 1; a &lt; 127; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { Serial.print(\"0x\"); if (a &lt; 16) Serial.print('0'); Serial.println(a, HEX); } }</code>",
    async run(t) {
      await t.run(2.5);
      const out = t.out.toUpperCase();
      t.expect(out.includes("0X27"), "It found the LCD at 0x27.", "0x27 (the LCD) is not in what it printed.");
      t.expect(out.includes("0X3C"), "It found the OLED at 0x3C.", "0x3C (the OLED) is not in what it printed.");
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: clocks, motion, pressure
  rtc: {
    hint: "<code>DateTime now = rtc.now();</code> then print <code>now.hour()</code>, <code>now.minute()</code>, <code>now.second()</code> with a '0' in front of numbers under 10, and ':' between.",
    async run(t) {
      await t.run(2.3);
      const line = (t.lcd()[0] || "").trim(), m = /(\d\d):(\d\d):(\d\d)/.exec(line);
      if (!m) return t.no(`The LCD's first line is "${line}": no time as hh:mm:ss on it.`);
      const d = new Date(t.part("rtc").rtc.seconds() * 1000), shown = +m[1] * 3600 + +m[2] * 60 + +m[3];
      const real = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
      t.expect(Math.abs(shown - real) <= 2, `It shows the RTC's time: ${m[0]}.`, `It shows ${m[0]}, but the RTC's time is ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")}.`);
      await t.run(2);
      const again = /(\d\d):(\d\d):(\d\d)/.exec(t.lcd()[0] || "");
      t.expect(again && again[0] !== m[0], "It keeps up with the clock.", "The time on the LCD does not change.");
    },
  },
  mputilt: {
    hint: "<code>Wire.write(0x3B); Wire.endTransmission(false); Wire.requestFrom(0x68, 6);</code> then three <code>int16_t</code>s, high byte first; print <code>pitch:</code>, the pitch, <code>,roll:</code>, the roll.",
    async run(t) {
      for (const [roll, pitch] of [[30, 0], [0, -25]]) {
        t.slide("mpu6050", "roll", roll);
        t.slide("mpu6050", "pitch", pitch);
        await t.run(1.2);
        const line = last(t.lines().filter((l) => /pitch/i.test(l))) || "", m = /pitch:\s*(-?[\d.]+).*roll:\s*(-?[\d.]+)/i.exec(line);
        if (!m) { t.no(`No line like pitch:1.2,roll:3.4 was printed (the last was "${line}").`); continue; }
        t.expect(Math.abs(+m[1] - pitch) <= 3 && Math.abs(+m[2] - roll) <= 3, `Tilted roll ${roll}°, pitch ${pitch}°: it prints ${line}.`, `Tilted roll ${roll}°, pitch ${pitch}°, it prints ${line}.`);
      }
    },
  },
  bmp180: {
    hint: "<code>Adafruit_BMP085 bmp; bmp.begin();</code> then <code>bmp.readTemperature()</code> and <code>bmp.readPressure() / 100.0</code> every second.",
    async run(t) {
      for (const [c, hpa] of [[22, 990], [18.5, 950]]) {
        t.slide("bmp180", "temp", c);
        t.slide("bmp180", "hpa", hpa);
        await t.run(0.2);
        const m = t.mark();
        await t.run(2.2);
        const ns = (t.lines(m).slice(-2).join(" ").match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        t.expect(ns.some((n) => Math.abs(n - c) <= 0.5), `At ${c} °C the temperature is printed.`, `At ${c} °C no temperature near it was printed (${ns.join(", ")}).`);
        t.expect(ns.some((n) => Math.abs(n - hpa) <= 1.5), `At ${hpa} hPa the pressure in hPa is printed.`, `At ${hpa} hPa no pressure near it in hPa was printed (Pa / 100).`);
      }
    },
  },
  // ------------------------------------------------------------------------------------------ Uno: RFID, IR and wireless
  rfiduid: {
    hint: "<code>if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;</code> print <code>rfid.uid.uidByte[0..size-1]</code> in HEX, then <code>rfid.PICC_HaltA()</code> so it is read once.",
    async run(t) {
      await t.run(0.6);
      for (const [card, uid] of [[0, "A35F1B0C"], [1, "7E129C4D"]]) {
        const m = t.mark();
        await t.tap(card, 900);
        await t.run(0.4);
        const hex = t.since(m).toUpperCase().replace(/[^0-9A-F\n]/g, ""), n = hex.split(uid).length - 1;
        t.expect(n === 1, `Card ${card + 1}: it printed ${uid.match(/../g).join(" ")}, once.`, n ? `Card ${card + 1} was printed ${n} times while it was held: once (PICC_HaltA).` : `Card ${card + 1} (${uid.match(/../g).join(" ")}) is not in what it printed.`);
      }
    },
  },
  rfiddoor: {
    hint: "Compare <code>rfid.uid.uidByte</code> with the allowed 4 bytes (<code>memcmp</code>); open with <code>servo.write(90)</code>, <code>delay(3000)</code>, <code>servo.write(0)</code>.",
    async run(t) {
      await t.run(0.8);
      await t.tap(0, 600);
      const opened = t.expect(Math.abs((t.servo() ?? -99) - 90) <= 8, "The allowed card: the servo opens to 90°.", t.servo() == null ? "The allowed card: the servo on pin 6 gets no pulses (servo.attach(6)?)." : `The allowed card: the servo is at ${t.servo()}°, not 90°.`);
      t.expect(t.level("D4"), "and the green LED lights.", "The allowed card: the green LED (pin 4) is off.");
      await t.run(3.4);
      if (opened) t.expect(Math.abs(t.servo() ?? -99) <= 8 && !t.level("D4"), "After 3 s the door closes (0°).", `After 3 s the servo is at ${t.servo()}° and the green LED is ${t.level("D4") ? "on" : "off"}: it should close.`);
      t.part("rfid").tap(1, true);
      await t.run(0.4);
      const red = t.level("D5"), w = await t.watch("D8", 0.3);
      t.part("rfid").tap(1, false);
      t.expect(red, "Another card: the red LED lights.", "Another card: the red LED (pin 5) stays off.");
      t.expect(w.rises > 20, "and the buzzer sounds.", "Another card: the buzzer (pin 8) is silent.");
      t.expect(Math.abs(t.servo() ?? 0) <= 8, "The door stays shut for it.", "The servo moved for the wrong card.");
      await t.run(1.2);
    },
  },
  irremote: {
    hint: "<code>IrReceiver.begin(11);</code> then <code>if (IrReceiver.decode()) { if (!(IrReceiver.decodedIRData.flags &amp; IRDATA_FLAGS_IS_REPEAT)) switch (IrReceiver.decodedIRData.command) { ... } IrReceiver.resume(); }</code>",
    async run(t) {
      await t.run(0.5);
      const L = () => [t.level("D4"), t.level("D5"), t.level("D6")].join("");
      const steps = [["1", 0x0c, "100"], ["2", 0x18, "110"], ["1", 0x0c, "010"], ["3", 0x5e, "011"], ["0", 0x16, "000"]];
      let ok = true;
      for (const [k, cmd, want] of steps) {
        await t.ir(cmd);
        await t.run(0.2);
        if (L() !== want) { ok = false; t.no(`After key ${k} the LEDs (4, 5, 6) are ${L().replace(/1/g, "on ").replace(/0/g, "off ").trim()}; they should be ${want.replace(/1/g, "on ").replace(/0/g, "off ").trim()}.`); break; }
      }
      if (ok) t.ok("Keys 1, 2, 1, 3, 0 switched the LEDs as they should.");
    },
  },
  hc05: {
    hint: "<code>SoftwareSerial bt(10, 11); bt.begin(9600);</code> then <code>if (bt.available()) { char c = bt.read(); if (c == '1') { digitalWrite(13, HIGH); bt.println(\"LED ON\"); } ... }</code>",
    async run(t) {
      await t.run(0.6);
      const p = t.part("hc05");
      p.phone("1");
      await t.run(0.8);
      const on = t.expect(t.level("D13"), "The phone sends 1: the LED lights.", "The phone sent 1 but the LED on pin 13 stays off.");
      t.expect(p.received().some((l) => /LED ON/i.test(l)), "and the phone gets LED ON.", "The phone did not get LED ON back.");
      p.phone("0");
      await t.run(0.8);
      if (on) t.expect(!t.level("D13"), "It sends 0: the LED goes off.", "The phone sent 0 but the LED stays on.");
      t.expect(p.received().some((l) => /LED OFF/i.test(l)), "and the phone gets LED OFF.", "The phone did not get LED OFF back.");
    },
  },
  twounos: {
    hint: "<code>SoftwareSerial link(10, 11); link.begin(9600);</code> then send a command, and for 0.7 s print each <code>link.readStringUntil('\\n')</code> while <code>link.available()</code>.",
    async run(t) {
      const second = t.part("uno2").second;
      const s = await t.sample(() => second.pin("D13").level, 5, 0.05);
      t.expect(s.some((x) => x.v) && s.some((x) => !x.v), "The second Uno's LED goes on and off.", "The second Uno's LED does not go on and off (send 1 and 0 to it).");
      const out = t.out;
      t.expect(/LED on/i.test(out) && /LED off/i.test(out), "Its answers LED on and LED off are printed.", "Its answers (LED on, LED off) are not printed.");
      t.expect(/Knob\s+\d+/i.test(out), "and its knob's reading.", "Its knob's reading (the answer to R) is not printed.");
    },
  },
  // ------------------------------------------------------------------------------------------ ESP32
  esp32blink: {
    hint: "<code>pinMode(2, OUTPUT); pinMode(4, OUTPUT);</code> then write HIGH to one and LOW to the other, <code>delay(500)</code>, and the other way round.",
    async run(t) {
      await t.run(0.5);
      const w = await t.watchAll(["GPIO2", "GPIO4"], 4.2);
      for (const pin of ["GPIO2", "GPIO4"]) {
        if (w[pin].rises < 2) { t.no(`${pin} does not blink.`); continue; }
        t.expect(t.near(w[pin].period, 1.0, 0.08), `${pin} changes every ${Math.round(w[pin].period * 500)} ms.`, `${pin} changes every ${Math.round(w[pin].period * 500)} ms, not 500.`);
      }
      const s = await t.sample(() => t.level("GPIO2") !== t.level("GPIO4"), 2, 0.05);
      t.expect(s.filter((x) => x.v).length >= s.length * 0.9, "They take turns.", "They are on together: one should be on while the other is off.");
    },
  },
  esp32web: {
    hint: "<code>server.on(\"/led1/on\", []() { digitalWrite(4, HIGH); server.send(200, \"text/html\", page()); });</code> and so on; <code>server.handleClient()</code> in <code>loop()</code>.",
    async run(t) {
      if (!(await served(t, 80))) return;
      let r = await t.web("/led1/on");
      t.expect(r && r.status === 200 && t.level("GPIO4"), "/led1/on lights the LED on GPIO4.", `/led1/on answered ${r ? r.status : "nothing"} and GPIO4 is ${t.level("GPIO4") ? "HIGH" : "LOW"}.`);
      t.expect(r && /ON/.test(r.body), "The page says ON.", "The page /led1/on sends does not say ON.");
      r = await t.web("/led1/off");
      t.expect(r && !t.level("GPIO4"), "/led1/off puts it out.", "/led1/off left GPIO4 HIGH.");
      r = await t.web("/led2/on");
      t.expect(r && t.level("GPIO5"), "/led2/on lights the LED on GPIO5.", "/led2/on left GPIO5 LOW.");
      r = await t.web("/");
      t.expect(r && r.status === 200 && /ON/.test(r.body) && /OFF/.test(r.body), "The page / shows the states (ON and OFF).", "The page / does not show the two LEDs' states as ON and OFF.");
    },
  },
  esp32mqtt: {
    hint: "<code>mqtt.setServer(\"broker.hivemq.com\", 1883); mqtt.setCallback(message);</code> <code>mqtt.connect(\"student1\")</code> then <code>mqtt.subscribe(\"foct/student1/led\")</code>; <code>mqtt.loop()</code> in <code>loop()</code>.",
    async run(t) {
      const pressed = t.listen("foct/student1/button");
      await t.run(4);
      await t.publish("foct/student1/led", "ON");
      const on = t.expect(t.level("GPIO4"), "ON on foct/student1/led lights the LED.", "After ON on foct/student1/led, GPIO4 stays LOW.");
      await t.publish("foct/student1/led", "OFF");
      if (on) t.expect(!t.level("GPIO4"), "OFF puts it out.", "After OFF, GPIO4 stays HIGH.");
      await t.click("button", 300);
      await t.until(() => pressed.length > 0, 3, 0.1);
      t.expect(pressed.length === 1 && pressed[0].payload === "PRESSED", "A press publishes PRESSED to foct/student1/button.",
        pressed.length ? `A press published ${pressed.map((x) => x.payload).join(", ")} (${pressed.length} message(s)); once, PRESSED.` : "A press of GPIO18 published nothing to foct/student1/button.");
    },
  },
  esp32thingspeak: {
    hint: "<code>HTTPClient http; http.begin(url); int code = http.GET(); http.end();</code> with the url built from <code>String(t, 1)</code> and <code>String(h, 0)</code>; <code>delay(20000)</code>.",
    async run(t) {
      await t.run(26);
      const sent = t.requests.filter((r) => /api\.thingspeak\.com\/update/i.test(r.url));
      if (!sent.length) return t.no("In 26 s no request to api.thingspeak.com/update was sent.");
      const q = new URL(sent[0].url, "http://x").searchParams;
      t.expect(q.get("api_key"), "It sends an api_key.", "The request has no api_key.");
      t.expect(Math.abs(Number(q.get("field1")) - 28) <= 0.3, `field1 is the temperature (${q.get("field1")}).`, `field1 is ${q.get("field1")}; the temperature is 28.`);
      t.expect(Math.abs(Number(q.get("field2")) - 55) <= 1, `field2 is the humidity (${q.get("field2")}).`, `field2 is ${q.get("field2")}; the humidity is 55.`);
      if (sent.length > 1) t.expect(Math.abs(sent[1].t - sent[0].t - 20) <= 1.5, `They go every ${f1(sent[1].t - sent[0].t)} s.`, `Two requests came ${f1(sent[1].t - sent[0].t)} s apart, not 20.`);
      else t.no("Only one request in 26 s: send every 20 s.");
    },
  },
  esp32dash: {
    hint: "<code>server.on(\"/api\", []() { String j = \"{\\\"temperature\\\":\" + String(dht.readTemperature(), 1) + ...; server.send(200, \"application/json\", j); });</code>",
    async run(t) {
      if (!(await served(t, 80))) return;
      const r = await t.web("/api");
      let j = null;
      try { j = JSON.parse(r.body); } catch { /* not JSON */ }
      if (!j) return t.no(`/api answered ${r ? `"${String(r.body).slice(0, 60)}"` : "nothing"}: not JSON.`);
      t.expect(Math.abs(j.temperature - 26) <= 0.5, `temperature: ${j.temperature}`, `temperature is ${j.temperature}; the DHT22 says 26.`);
      t.expect(Math.abs(j.humidity - 60) <= 1, `humidity: ${j.humidity}`, `humidity is ${j.humidity}; the DHT22 says 60.`);
      t.expect(typeof j.light === "number" && j.light >= 0 && j.light <= 100, `light: ${j.light}%`, `light is ${j.light}: a percentage, 0 to 100.`);
    },
  },
  // ------------------------------------------------------------------------------------------ Raspberry Pi
  piblink: {
    hint: "<code>from gpiozero import LED</code>, <code>led = LED(17)</code>, <code>led.blink(on_time=0.5, off_time=0.5)</code> and <code>pause()</code> (from signal).",
    async run(t) { await t.run(0.5); await blinks(t, "GPIO17", 1.0, 0.5, 4.5); },
  },
  pibutton: {
    hint: "<code>button = Button(27, bounce_time=0.05)</code>, <code>button.when_pressed = led.toggle</code>, <code>pause()</code>.",
    async run(t) { await toggles(t, "GPIO17", 4); },
  },
  pidimmer: {
    hint: "<code>led = PWMLED(18)</code>, <code>pot = MCP3008(channel=0)</code>, <code>led.source = pot</code>, <code>pause()</code>.",
    async run(t) { await t.run(0.5); await follows(t, "pot", "value", "GPIO18", [20, 70], 0.5, 0.07); },
  },
  pidistance: {
    hint: "<code>lcd = CharLCD(\"PCF8574\", 0x27, cols=16, rows=2)</code>; in a loop: <code>lcd.clear()</code>, <code>lcd.write_string(\"%.1f cm\" % (sensor.distance * 100))</code>, <code>sleep(0.5)</code>.",
    async run(t) {
      for (const cm of [35, 120]) {
        t.slide("ultrasonic", "cm", cm);
        await t.run(1.5);
        const text = t.lcd().join(" "), ns = (text.match(/\d+\.\d/g) || []).map(Number);
        t.expect(ns.some((n) => Math.abs(n - cm) <= 0.5), `At ${cm} cm the LCD shows: ${text.replace(/\s+/g, " ").trim()}`, `At ${cm} cm the LCD shows "${text.replace(/\s+/g, " ").trim()}".`);
      }
    },
  },
  piflask: {
    hint: "<code>@app.route(\"/on\")</code> above a function that calls <code>led.on()</code> and returns the page; the same for <code>/off</code>; <code>app.run(host=\"0.0.0.0\", port=5000)</code>.",
    async run(t) {
      if (!(await served(t, 5000))) return;
      let r = await t.web("/on", 5000);
      t.expect(r && t.level("GPIO17") && /ON/.test(r.body), "/on lights the LED, and the page says ON.", `/on: GPIO17 is ${t.level("GPIO17") ? "HIGH" : "LOW"}${r && /ON/.test(r.body) ? "" : ", and the page does not say ON"}.`);
      r = await t.web("/off", 5000);
      t.expect(r && !t.level("GPIO17") && /OFF/.test(r.body), "/off puts it out, and the page says OFF.", `/off: GPIO17 is ${t.level("GPIO17") ? "HIGH" : "LOW"}${r && /OFF/.test(r.body) ? "" : ", and the page does not say OFF"}.`);
    },
  },
  pimqtt: {
    hint: "<code>client.loop_start()</code> runs the callbacks; in the main loop <code>client.publish(\"foct/student1/knob\", round(knob.value, 2))</code> and <code>time.sleep(2)</code>.",
    async run(t) {
      const knob = t.listen("foct/student1/knob");
      await t.run(5.5);
      t.expect(knob.length >= 2, `It published the knob ${knob.length} times in 5.5 s.`, `It published the knob ${knob.length} time(s) in 5.5 s: every 2 s.`);
      if (knob.length) t.expect(Math.abs(Number(knob[knob.length - 1].payload) - 0.4) <= 0.03, `The value is ${knob[knob.length - 1].payload} (the knob is at 0.4).`, `It published ${knob[knob.length - 1].payload}; the knob is at 0.4.`);
      await t.publish("foct/student1/led", "ON");
      const on = t.expect(t.level("GPIO17"), "ON on foct/student1/led lights the LED.", "After ON, GPIO17 stays LOW.");
      await t.publish("foct/student1/led", "OFF");
      if (on) t.expect(!t.level("GPIO17"), "OFF puts it out.", "After OFF, GPIO17 stays HIGH.");
    },
  },
  // ------------------------------------------------------------------------------------------ Pico
  picoblink: {
    hint: "<code>led = Pin(25, Pin.OUT)</code>, then <code>while True: led.toggle(); time.sleep(0.5)</code>",
    async run(t) { await t.run(0.3); await blinks(t, "GP25", 1.0, 0.5, 4.2, "The Pico's LED"); },
  },
  picobutton: {
    hint: "<code>button.irq(trigger=Pin.IRQ_FALLING, handler=pressed)</code>; in <code>pressed(pin)</code>: <code>global count; count += 1; led.toggle()</code>. The main loop prints when the count changes.",
    async run(t) {
      await t.run(0.5);
      const m = t.mark(), before = t.level("GP15");
      for (let i = 0; i < 3; i++) { await t.click("button", 200); await t.run(0.3); }
      const ns = firsts(t, m, /press/i);
      t.expect(ns.length && last(ns) === 3, `Three presses: it printed ${ns.join(", ")}.`, `Three presses printed ${ns.join(", ") || "no count"}: the last should be 3.`);
      t.expect(t.level("GP15") !== before, "The LED on GP15 toggled with them.", "The LED on GP15 did not change (three toggles leave it the other way).");
    },
  },
  picofade: {
    hint: "<code>led = PWM(Pin(15)); led.freq(1000)</code>, then in a loop <code>led.duty_u16(ADC(26).read_u16())</code> and <code>time.sleep(0.05)</code>.",
    async run(t) { await t.run(0.5); await follows(t, "pot", "value", "GP15", [25, 75], 0.3, 0.05); },
  },
  picotemp: {
    hint: "<code>v = ADC(4).read_u16() * 3.3 / 65535</code> and <code>27 - (v - 0.706) / 0.001721</code>; <code>print(\"%.1f\" % c)</code> every second.",
    async run(t) {
      const m = t.mark();
      await t.run(3.2);
      const ns = firsts(t, m);
      t.expect(ns.length >= 2, `It printed ${ns.length} readings in 3 s.`, `It printed ${ns.length} reading(s) in 3 s: one every second.`);
      if (ns.length) t.expect(Math.abs(last(ns) - 27) <= 0.6, `The chip is at ${last(ns)} °C (it is at 27).`, `It prints ${last(ns)}; the chip is at 27 °C.`);
    },
  },
};
