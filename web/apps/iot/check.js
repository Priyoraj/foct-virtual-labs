// FoCT Virtual Labs - IoT Lab: "Check my work". The student's program runs on the lab's board and the practical's circuit,
// on a clock the check drives (as fast as this PC goes, not in real time): the check presses buttons, turns knobs, taps
// cards and sends IR codes at moments of the board's own time, and reads the pins, what the program prints, and the
// displays. The tasks are in practicals.js, the checks and hints in checks.js (during an exam the lab server sends that
// file empty).
import { FREQ, US } from "./board.js";
import { cloud } from "./cloud.js";
import { net } from "./net.js";

const MODES = { 0: "INPUT", 1: "INPUT_PULLUP", 2: "OUTPUT", 3: "INPUT_PULLDOWN" };
const dec = new TextDecoder("latin1"), enc = new TextEncoder();
const tick = () => new Promise((r) => setTimeout(r, 0));

export class Tester {
  constructor(lab, board, stepped) {
    this.lab = lab; this.board = board; this.circuit = lab.circuit; this.stepped = stepped;
    this.results = [];
    this.bytes = [];
    this.onSerial = (b) => this.bytes.push(b);
    board.on("serial", this.onSerial);
    this.ended = null;                  // how a program that stopped by itself stopped
    this.lastFrame = board.cycles;
    this.cloud = cloud;
    this.requests = [];                 // the board's HTTP requests to the lab cloud: { method, url, body, t }
    this.stops = [];
    cloud.tap = (method, url, body) => this.requests.push({ method, url, body, t: this.time });
  }
  close() {
    this.board.off("serial", this.onSerial);
    cloud.tap = null;
    for (const stop of this.stops) stop();
  }

  // ------------------------------------------------------------------------------------------ the lab cloud
  /** The messages published to topics matching filter from now on: [{ topic, payload, t }] (it fills while the board runs). */
  listen(filter) {
    const got = [];
    this.stops.push(cloud.subscribe(filter, (topic, payload) => got.push({ topic, payload: String(payload), t: this.time })));
    return got;
  }
  /** Publish a message to the board (as the Cloud view does), the board running while it travels. On the lab server the
   *  message comes back through the cloud's poll, to the board's subscription and to the check's own in the same delivery:
   *  the check waits for it (in board time, the board runs on meanwhile), then gives the program half a second. */
  async publish(topic, payload) {
    let done = false, back = false;
    const stop = cloud.subscribe(topic, (t, p, retained) => { if (!retained && String(p) === String(payload)) back = true; });
    try {
      await this.run(0.02);
      cloud.publish(topic, payload).catch(() => { back = true; }).finally(() => { done = true; });
      for (let i = 0; i < 400 && !(done && back); i++) await this.run(0.01);
    } finally { stop(); }
    await this.run(0.5);
  }
  /** Wait (the board running) until cond() is true or sec seconds of its time pass: true if it came. */
  async until(cond, sec, step = 0.05) {
    for (let k = 0; k * step < sec; k++) { if (cond()) return true; await this.run(step); }
    return !!cond();
  }

  // ------------------------------------------------------------------------------------------ the board's time
  get time() { return this.board.seconds; }
  /** Run the board for sec seconds of its own time. */
  async run(sec) {
    const b = this.board, end = b.cycles + sec * FREQ;
    const budget = performance.now() + 8000 + sec * 6000;
    let wall = performance.now();
    while (b.cycles < end - 1 && !this.ended) {
      if (performance.now() > budget) throw new Error("the program is too slow to check here (it ran out of time)");
      if (this.stepped) {
        b.run(Math.min(end - b.cycles, FREQ / 100));
        this.frame();
        if (performance.now() - wall > 25) { await tick(); wall = performance.now(); }
      } else {
        // to the end of the program's earliest wait (it is parked: nothing happens before but the parts' events), or
        // 50 ms on when it is not waiting (a loop that never waits, a request on its way)
        const wake = b.nextWake();
        const to = Math.min(end, wake < Infinity ? wake * US : b.cycles + 0.05 * FREQ);
        b.step(Math.max(to, b.cycles) / US);
        this.frame();
        await tick();
      }
    }
  }
  /** The parts' animation (some parts work in it: a second Uno, a moving sensor) every 10 ms of the board's time. */
  frame() {
    const b = this.board;
    if (b.cycles < this.lastFrame) this.lastFrame = 0;       // (the time was that of an earlier run: the board starts from 0)
    if (b.cycles - this.lastFrame < FREQ / 100) return;
    this.circuit.frame(b.cycles, (b.cycles - this.lastFrame) / FREQ);
    b.endFrame();
    this.lastFrame = b.cycles;
  }

  // ------------------------------------------------------------------------------------------ what the program prints
  get out() { return dec.decode(new Uint8Array(this.bytes)); }
  mark() { return this.bytes.length; }
  since(m = 0) { return dec.decode(new Uint8Array(this.bytes.slice(m))); }
  lines(m = 0) { return this.since(m).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("[lab]") && !/^pi@raspberrypi|^MicroPython v|^>>>/.test(l)); }
  numbers(m = 0) { return (this.since(m).replace(/\[lab\][^\n]*/g, "").match(/-?\d+(?:\.\d+)?/g) || []).map(Number); }
  /** Send text to the program, as the Serial Monitor does (a newline after it). */
  send(text, eol = "\n") { this.board.send([...enc.encode(text + eol)]); }

  // ------------------------------------------------------------------------------------------ pins
  pin(name) { return this.board.pin(name); }
  level(name) { const p = this.pin(name); return p ? p.level : 0; }
  mode(name) { const p = this.pin(name); return p ? MODES[p.mode] : "?"; }
  /** Run sec seconds watching a pin: its changes [{ t (s), level }], how many times it rose, the fraction it was HIGH,
   *  and the mean time from one rise to the next (s). */
  async watch(name, sec) { return (await this.watchAll([name], sec))[name]; }
  async watchAll(names, sec) {
    const b = this.board, start = b.cycles, w = {};
    for (const name of names) {
      const p = this.pin(name);
      if (!p) throw new Error(`the board has no pin ${name}`);
      const s = w[name] = { p, edges: [], lv: p.level, since: b.cycles, high: 0 };
      s.fn = (level, c) => { if (s.lv) s.high += c - s.since; s.since = c; s.lv = level; s.edges.push({ t: c / FREQ, level }); };
      p.watchers.push(s.fn);
    }
    try { await this.run(sec); } finally { for (const s of Object.values(w)) { const i = s.p.watchers.indexOf(s.fn); if (i >= 0) s.p.watchers.splice(i, 1); } }
    const out = {};
    for (const [name, s] of Object.entries(w)) {
      if (s.lv) s.high += b.cycles - s.since;
      const rises = s.edges.filter((e) => e.level).map((e) => e.t);
      const gaps = rises.slice(1).map((t, i) => t - rises[i]);
      out[name] = { edges: s.edges, rises: rises.length, duty: s.high / Math.max(1, b.cycles - start), period: gaps.length ? gaps.reduce((a, x) => a + x, 0) / gaps.length : 0 };
    }
    return out;
  }
  /** fn() every step seconds for sec seconds: [{ t, v }] */
  async sample(fn, sec, step = 0.05) {
    const out = [];
    for (let k = 0; k * step < sec; k++) { out.push({ t: this.time, v: fn() }); await this.run(step); }
    return out;
  }
  /** Runs of equal values in samples: [{ v, from, len }] (len in seconds) */
  runs(samples) {
    const out = [];
    for (const s of samples) {
      const last = out[out.length - 1];
      if (last && last.v === s.v) last.len = s.t - last.from + (samples[1] ? samples[1].t - samples[0].t : 0);
      else out.push({ v: s.v, from: s.t, len: samples[1] ? samples[1].t - samples[0].t : 0 });
    }
    return out;
  }
  /** The fraction of time a pin is HIGH over sec seconds. */
  async duty(name, sec = 0.5) { return (await this.watch(name, sec)).duty; }

  // ------------------------------------------------------------------------------------------ the parts
  part(type, i = 0) {
    const p = this.circuit.parts.filter((x) => x.type === type)[i];
    if (!p) throw new Error(`the check's circuit has no ${type} part`);
    return p;
  }
  press(type, i = 0) { const p = this.part(type, i); if (p.press) p.press(true); else p.key(); }
  release(type, i = 0) { const p = this.part(type, i); if (p.press) p.press(false); else if (p.keyUp) p.keyUp(); }
  /** Press, hold ms milliseconds of the board's time, release. */
  async click(type, ms = 200, i = 0) { this.press(type, i); await this.run(ms / 1000); this.release(type, i); }
  /** Set a slider of a part (as a student drags it): the potentiometer's value, a sensor's temperature ... */
  slide(type, key, value, i = 0) {
    const p = this.part(type, i), input = p.ctl.querySelector(`input[data-key="${key}"]`);
    if (!input) throw new Error(`the ${type} part has no ${key} control`);
    input.value = String(value);
    input.dispatchEvent(new Event("input"));
  }
  /** Keys of a keypad, one after the other. */
  async keys(text, i = 0) { const p = this.part("keypad", i); for (const k of text) { p.keys(k, true); await this.run(0.12); p.keys(k, false); await this.run(0.12); } }
  lcd(i = 0) { const p = this.circuit.parts.filter((x) => x.type === "lcd" || x.type === "lcdi2c")[i]; return p ? p.m.text() : []; }
  oledLit(i = 0) { const o = this.part("oled", i).oled; let n = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) n += o.pixel(x, y); return o.on ? n : 0; }
  servo(i = 0) { const a = this.part("servo", i).angle(); return a == null ? null : Math.round(a); }
  async tap(card = 0, ms = 800, i = 0) { const p = this.part("rfid", i); p.tap(card, true); await this.run(ms / 1000); p.tap(card, false); }
  async ir(cmd, i = 0) { this.part("ir", i).send(cmd, 60); await this.run(0.2); }
  /** The board's web page (its web server): { status, body }, the board running meanwhile. */
  async web(path, port) {
    port = port ?? (net.serving.includes(80) ? 80 : net.serving[0]);
    if (port == null) return null;
    let r = null, done = false;
    net.request(port, "GET", path).then((x) => { r = x; done = true; });
    for (let i = 0; i < 400 && !done; i++) await this.run(0.01);
    return r;
  }
  serving() { return net.serving; }

  // ------------------------------------------------------------------------------------------ the results
  ok(text) { this.results.push({ kind: "ok", text }); return true; }
  no(text) { this.results.push({ kind: "no", text }); return false; }
  note(text) { this.results.push({ kind: "note", text }); }
  expect(cond, okText, noText) { return cond ? this.ok(okText) : this.no(noText); }
  /** a ≈ b within a fraction (or an absolute amount, abs) */
  near(a, b, frac = 0.1, abs = 0) { return Math.abs(a - b) <= Math.max(Math.abs(b) * frac, abs); }
}
