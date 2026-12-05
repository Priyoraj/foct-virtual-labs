// FoCT Virtual Labs - IoT Lab: the Raspberry Pi 4. Its program is real Python 3 (Pyodide, run in the page) with the
// lab's own gpiozero, RPi.GPIO, smbus, spidev, Adafruit DHT, requests, paho-mqtt, Flask and RPLCD (./pi). Each GPIO,
// I2C, SPI and network call of those libraries comes here (the foct_pi module) and works the circuit's parts on the
// board's clock (virtual.js). time.sleep() and the network wait without stopping the page, thanks to WebAssembly's
// JavaScript Promise Integration (JSPI, in Edge and Chrome). The board's MCP3008 (SPI0, CE0) reads CH0-CH7.
import { VirtualBoard, INPUT, PULLUP, OUTPUT, PULLDOWN } from "./virtual.js";
import { cloud } from "./cloud.js";
import { net } from "./net.js";

const dec = new TextDecoder(), enc = new TextEncoder();
const LIB = "/usr/lib/python3/dist-packages";     // where the lab's libraries go, as on a Pi
const HOME = "/home/pi";                          // the program's tabs are its files
const SHIMS = ["_lab.py", "RPi/__init__.py", "RPi/GPIO.py", "gpiozero/__init__.py", "gpiozero/tools.py", "smbus.py", "smbus2.py", "spidev.py", "board.py",
  "adafruit_dht.py", "Adafruit_DHT/__init__.py", "requests.py", "paho/__init__.py", "paho/mqtt/__init__.py", "paho/mqtt/client.py",
  "paho/mqtt/publish.py", "flask.py", "RPLCD/__init__.py", "RPLCD/i2c.py", "picamera.py", "mpu6050.py", "Adafruit_BMP/__init__.py",
  "Adafruit_BMP/BMP085.py", "mfrc522/__init__.py"];
const OURS = new Set(SHIMS.map((f) => f.split("/")[0].replace(/\.py$/, "")));
const STATUS = { 200: "OK", 201: "Created", 204: "No Content", 302: "Found", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Internal Server Error" };
const MODES = { out: OUTPUT, up: PULLUP, down: PULLDOWN, in: INPUT };
const LIBRARIES = "gpiozero, RPi.GPIO, smbus and smbus2, spidev, adafruit_dht and Adafruit_DHT, requests, paho-mqtt, Flask, RPLCD, mpu6050, Adafruit_BMP and mfrc522, besides Python's own modules";

const BOOT = `
import sys, os, json, importlib
sys.path.insert(0, ${JSON.stringify(LIB)})
os.makedirs(${JSON.stringify(HOME)}, exist_ok=True)
os.chdir(${JSON.stringify(HOME)})
sys.path.insert(1, ${JSON.stringify(HOME)})

def _foct_check(path):
    try:
        with open(path, encoding="utf-8") as f:
            compile(f.read(), path, "exec")
    except SyntaxError as e:
        return json.dumps([e.lineno or 1, e.offset or 1, type(e).__name__ + ": " + (e.msg or "invalid syntax")])
    return None

def _foct_imports(src):
    from pyodide.code import find_imports
    try:
        return json.dumps([n for n in find_imports(src) if n not in sys.stdlib_module_names])
    except Exception:
        return "[]"
`;

let py = null, loading = null, active = null;    // Python (one for the page), and the board whose program runs
const arr = (v) => (v == null ? [] : typeof v.toJs === "function" ? v.toJs() : Array.from(v));

/** Python, started the first time a Pi program runs. */
function python(progress) {
  if (py) return Promise.resolve(py);
  if (!loading) {
    loading = (async () => {
      progress("Starting Python for the Raspberry Pi (the first time, this takes a few seconds)…");
      const { loadPyodide } = await import("/runtimes/pyodide/pyodide.mjs");
      const p = await loadPyodide({ indexURL: "/runtimes/pyodide/", env: { HOME, PYTHONIOENCODING: "utf-8" } });
      progress("Loading the Pi's libraries…");
      const files = await Promise.all(SHIMS.map(async (f) => {
        const r = await fetch(new URL("pi/" + f, import.meta.url), { cache: "no-cache" });
        if (!r.ok) throw new Error(`pi/${f}: ${r.status}`);
        return [f, await r.text()];
      }));
      for (const [f, text] of files) {
        const path = `${LIB}/${f}`;
        p.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
        p.FS.writeFile(path, text);
      }
      p.registerJsModule("foct_pi", BRIDGE);
      const out = { write: (b) => { if (active) active.serialWrite(b); return b.length; }, isatty: true };
      p.setStdout(out);
      p.setStderr(out);
      p.runPython(BOOT);
      py = p;
      return p;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

// ---------------------------------------------------------------------------------------------- what the libraries call
const BRIDGE = {
  now_us: () => active.micros(),
  stopped: () => !active || active.abort || !active.running,
  wall: () => performance.now(),
  pause: (s) => active.pause(Number(s) || 0),
  tick: (ms) => new Promise((r) => setTimeout(r, Math.max(0, Number(ms) || 0))),
  /** threading.Thread.start(): the thread's body runs on a stack of its own (JSPI), taking turns with the others. */
  spawn: (fn) => { setTimeout(() => { fn.callPromising().catch((e) => console.warn("A thread of the Pi's program:", e)).finally(() => { try { fn.destroy(); } catch { /* gone */ } }); }, 0); },
  delay_us: (us) => { active.delayUs(Math.max(0, Number(us) || 0)); },
  line: () => active.takeLine(),
  note: (text) => active.note(String(text)),
  ip: () => net.ip,
  // pins, by their BCM numbers
  watch: (bcm) => active.watchPin(bcm),
  events: () => active.takeEvents(),
  mode: (bcm, m) => { active.pinMode(active.gpio(bcm), MODES[m] ?? INPUT); },
  write: (bcm, v) => { active.write(active.gpio(bcm), v ? 1 : 0); },
  read: (bcm) => active.read(active.gpio(bcm)),
  pwm: (bcm, freq, duty) => { active.pwm(active.gpio(bcm), Number(freq), Number(duty)); },
  voltage: (bcm) => active.analog(active.gpio(bcm)) * active.vcc,
  pulse_in: (bcm, level, timeout) => Math.round(active.pulseIn(active.gpio(bcm), level ? 1 : 0, Number(timeout) || 1e6)),
  dht: (bcm, type) => active.readDht(active.gpio(bcm), Number(type)) ?? undefined,
  adc: (ch) => active.mcp3008(ch, true) / 1023,
  // buses
  i2c_write: (addr, data) => active.i2cWrite(Number(addr), arr(data)),
  i2c_read: (addr, n) => active.i2cRead(Number(addr), Number(n)) ?? undefined,
  spi: (dev, data) => active.spi(Number(dev), arr(data)),
  // network
  http: (method, url, headers, body) => active.http(method, url, headers, body),
  mqtt_subscribe: (f) => active.mqttSubscribe(String(f)),
  mqtt_unsubscribe: (id) => active.mqttUnsubscribe(id),
  mqtt_publish: (t, p, retain) => active.mqttPublish(String(t), String(p), !!retain),
  mqtt_next: (ids) => active.mqttNext(arr(ids)),
  web_listen: (port) => { net.listen(Number(port)); },
  web_next: (port) => active.webNext(Number(port)),
  web_reply: (id, status, type, body) => active.webReply(id, Number(status), String(type), String(body)),
};

export class PiBoard extends VirtualBoard {
  constructor(def, lab) {
    super(def);
    this.lab = lab;
    this.abort = false;          // Stop was pressed: every call of the program returns at once, and it unwinds
    this.wakers = new Set();     // the program's waits, woken by Stop
    this.edges = [];             // [bcm, level, t (s)] the program has not seen yet
    this.watched = new Map();    // bcm -> the watcher on its pin
    this.subs = new Map();       // MQTT subscriptions: id -> { q, stop }
    this.web = new Map();        // id -> the visitor's connection, while Flask works on its page
    this.subId = this.webId = 0;
    this.written = new Set();
    this.rxWall = 0;
  }
  get jspi() { return typeof WebAssembly.Suspending === "function" && typeof WebAssembly.promising === "function"; }

  /** A pin by its BCM number (an error the program sees otherwise). */
  gpio(bcm) {
    const p = Number.isInteger(bcm) && bcm >= 0 && bcm <= 27 ? this.pin("GPIO" + bcm) : null;
    if (!p) throw new Error(`GPIO${bcm} is not a GPIO pin of the Raspberry Pi: its BCM numbers go from 0 to 27.`);
    return p;
  }
  note(text) { this.serialWrite(enc.encode(`[lab] ${text}\n`)); }
  noteOnce(key, text) { (this.noted ||= new Set()); if (!this.noted.has(key)) { this.noted.add(key); this.note(text); } }
  send(bytes) { super.send(bytes); this.rxWall = performance.now(); }

  /** Check the program (Python's own syntax check) and load the Pyodide packages it imports: { main, path }, or null. */
  async build(files, main, ui) {
    if (!this.jspi) {
      ui.done({ ok: false, message: "The Raspberry Pi runs its Python with a feature of Edge and Chrome (JavaScript Promise Integration) this browser does not have. Use a current Edge or Chrome." });
      return null;
    }
    let p;
    try { p = await python((t) => ui.progress(t)); } catch (e) {
      ui.done({ ok: false, message: `Python could not start: ${e.message || e}. If this lab was just installed, run:  python tools/setup.py` });
      return null;
    }
    for (const f of this.written) if (!(f in files)) { try { p.FS.unlink(`${HOME}/${f}`); } catch { /* gone already */ } }
    this.written = new Set();
    for (const [name, text] of Object.entries(files)) {
      if (/[\\/]/.test(name) || name.startsWith(".")) continue;
      p.FS.writeFile(`${HOME}/${name}`, text);
      this.written.add(name);
    }
    // Python's syntax check of the program, and of the tabs it imports (the others are not part of this run)
    const imports = p.globals.get("_foct_imports"), check = p.globals.get("_foct_check"), diagnostics = [];
    const importsOf = (name) => { try { return JSON.parse(imports(files[name] || "")); } catch { return []; } };
    const mine = [main, ...importsOf(main).map((n) => `${n}.py`).filter((f) => f in files && f !== main)];
    try {
      for (const name of mine.filter((n) => /\.py$/i.test(n) && this.written.has(n))) {
        const r = check(`${HOME}/${name}`);
        if (r) { const [line, col, message] = JSON.parse(r); diagnostics.push({ file: name, line, col, severity: "error", message }); }
      }
    } catch (e) { imports.destroy(); throw e; } finally { check.destroy(); }
    if (diagnostics.length) {
      imports.destroy();
      ui.done({ ok: false, diagnostics, log: diagnostics.map((d) => `${d.file}:${d.line}:${d.col}: ${d.message}`) });
      return null;
    }
    // Pyodide's own packages that the program imports (numpy and others) load the first time
    const want = new Set();
    try {
      for (const name of mine) for (const n of importsOf(name)) if (!OURS.has(n) && !(`${n}.py` in files)) want.add(n);
    } finally { imports.destroy(); }
    if (want.size) {
      try { await p.loadPackagesFromImports([...want].map((n) => `import ${n}`).join("\n"), { messageCallback: (m) => ui.progress(m.trim()), errorCallback: () => {} }); } catch { /* a missing one shows when it is imported */ }
    }
    const version = p.runPython("import sys; sys.version.split()[0]");
    ui.done({ ok: true, summary: `${main} is ready: Python ${version} on the Raspberry Pi.` });
    return { main, path: `${HOME}/${main}` };
  }

  /** Run the program until it ends, or is stopped (a promise that rejects with "stopped"). */
  async start(program) {
    while (this.pyRun) await this.pyRun.catch(() => {});      // the last run is still on its way out
    active = this;
    this.abort = false;
    this.noted = new Set();
    this.edges = [];
    this.watched.clear();
    this.closeAll();
    this.serialWrite(enc.encode(`pi@raspberrypi:~ $ python3 ${program.main}\n`));
    const run = this.pyRun = py.runPythonAsync(`import _lab\n_lab.run(${JSON.stringify(program.path)})`);
    try {
      await run;
      if (this.abort || !this.running) throw new Error("stopped");
      return { message: "The program ended." };
    } catch (e) {
      if (this.abort || !this.running || (e && e.type === "Stopped")) throw new Error("stopped");
      throw pyError(e);
    } finally {
      if (this.pyRun === run) this.pyRun = null;
      if (active === this && this.abort) this.closeAll();
    }
  }
  halt() {
    this.abort = true;
    super.halt();
    for (const w of this.wakers) w();
    this.wakers.clear();
    this.closeAll();
  }
  closeAll() {
    for (const s of this.subs.values()) s.stop();
    this.subs.clear();
    for (const s of this.web.values()) s.close();
    this.web.clear();
    net.unlistenAll();
  }

  // ------------------------------------------------------------------------------------------ time, input, pin events
  /** time.sleep's wait (s seconds of the board's time): the page goes on meanwhile; Stop ends it at once. */
  pause(s) {
    if (this.abort || !this.running) return Promise.resolve();
    return new Promise((resolve) => {
      this.wakers.add(resolve);
      this.sleep(Math.max(0, s) * 1000).then(resolve, resolve).finally(() => this.wakers.delete(resolve));
    });
  }
  /** A line typed in the Serial Monitor (input()), or undefined while none has come. */
  takeLine() {
    const rx = this.rx;
    if (!rx.length) return undefined;
    let i = rx.findIndex((b) => b === 10 || b === 13);
    if (i < 0) { if (performance.now() - this.rxWall < 80) return undefined; i = rx.length; }   // sent with no line ending
    const line = rx.splice(0, i);
    if (rx[0] === 13) rx.shift();
    if (rx[0] === 10) rx.shift();
    return dec.decode(new Uint8Array(line));
  }
  watchPin(bcm) {
    const p = this.gpio(bcm);
    if (!this.watched.has(bcm)) this.watched.set(bcm, { p, fn: (level) => { this.edges.push([bcm, level, this.t / 1e6]); if (this.edges.length > 2000) this.edges.shift(); } });
    this.takeEvents(true);
  }
  /** The pin edges since the last look ([bcm, level, time]), or undefined. */
  takeEvents(armOnly) {
    for (const { p, fn } of this.watched.values()) if (!p.watchers.includes(fn)) p.watchers.push(fn);   // (the circuit was drawn again)
    if (armOnly || !this.edges.length) return undefined;
    return this.edges.splice(0);
  }

  // ------------------------------------------------------------------------------------------ the MCP3008 on SPI0
  /** The MCP3008's code for a channel (single-ended) or a pair (differential): 0-1023 of 3.3 V. */
  mcp3008(ch, single) {
    ch = Number(ch) & 7;
    const v = (k) => this.analog("CH" + k);
    const base = ch & 6, f = single ? v(ch) : Math.max(0, ch & 1 ? v(base + 1) - v(base) : v(base) - v(base + 1));
    return Math.max(0, Math.min(1023, Math.round(f * 1023)));
  }
  /** One SPI transfer (xfer2), with CE0 (GPIO8) or CE1 (GPIO7) held LOW: a chip wired to that select pin (an RFID
   *  reader), else on CE0 the board's MCP3008, bit by bit as its datasheet says (start bit, SGL/DIFF, D2-D0, a sample
   *  clock, a null bit, then B9-B0). */
  spi(dev, bytes) {
    this.sync();
    let out = bytes.map(() => 0);
    const chip = this.spiDevices.find((d) => d.ss === (dev === 0 ? "GPIO8" : "GPIO7"));
    if (chip) {
      if (!chip.ready || chip.ready()) { out = bytes.map((b) => chip.transfer(b & 255) & 255); chip.end(); }
    } else if (dev === 0) {
      let start = -1, cfg = 0, value = 0;
      for (let i = 0; i < bytes.length * 8; i++) {
        const bit = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
        let o = 0;
        if (start < 0) { if (bit) start = i; } else {
          const d = i - start;
          if (d <= 4) { cfg = (cfg << 1) | bit; if (d === 4) value = this.mcp3008(cfg & 7, !!(cfg & 8)); }
          else if (d >= 7 && d <= 16) o = (value >> (16 - d)) & 1;
          else if (d >= 17 && d <= 25) o = (value >> (d - 16)) & 1;
        }
        if (o) out[i >> 3] |= 0x80 >> (i & 7);
      }
    } else this.noteOnce("ce1", `SPI0 CE${dev} has nothing on it here: the board's MCP3008 is on CE0, spi.open(0, 0); an RFID reader's SDA goes to GPIO7 (CE1) or GPIO8 (CE0).`);
    const hex = (a) => a.map((x) => "0x" + (x & 255).toString(16).toUpperCase().padStart(2, "0")).join(" ");
    this.logI2c(`SPI0 CE${dev}: sent ${hex(bytes)}, got ${hex(out)}`);
    this.advanceTo(this.t + bytes.length * 8 / 1.35);      // at 1.35 MHz
    return out;
  }

  // ------------------------------------------------------------------------------------------ the network
  http(method, url, headers, body) {
    let h = {};
    try { h = JSON.parse(headers || "{}"); } catch { /* none */ }
    return cloud.http(String(method || "GET"), String(url), h, String(body ?? "")).then(
      (r) => (r.status < 0 ? [-1, r.error || `No route to ${url}: the lab has no internet.`] : [r.status, r.body]),
      (e) => [-1, String((e && e.message) || e)]);
  }
  mqttSubscribe(f) {
    const id = ++this.subId, q = [];
    this.subs.set(id, { q, stop: cloud.subscribe(f, (t, p) => { q.push([t, p]); if (q.length > 200) q.shift(); }) });
    return id;
  }
  mqttUnsubscribe(id) { const s = this.subs.get(id); if (s) { s.stop(); this.subs.delete(id); } }
  mqttPublish(topic, payload, retain) {
    if (!topic || /[+#]/.test(topic)) return false;
    cloud.publish(topic, payload, retain).catch(() => {});
    return true;
  }
  mqttNext(ids) { for (const id of ids) { const s = this.subs.get(id); if (s && s.q.length) return s.q.shift(); } return undefined; }
  /** The next visitor of Flask's port, as JSON { id, method, path, query, headers, body }, or undefined. */
  webNext(port) {
    const s = net.accept(port);
    if (!s) return undefined;
    const raw = dec.decode(new Uint8Array(s.read()));
    const end = raw.indexOf("\r\n\r\n"), head = (end >= 0 ? raw.slice(0, end) : raw).split("\r\n");
    const [method = "GET", target = "/"] = head[0].split(" ");
    const q = target.indexOf("?"), headers = {};
    for (const l of head.slice(1)) { const i = l.indexOf(":"); if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
    let path = q >= 0 ? target.slice(0, q) : target;
    try { path = decodeURIComponent(path); } catch { /* as it came */ }
    const id = ++this.webId;
    this.web.set(id, s);
    return JSON.stringify({ id, method: method.toUpperCase(), path, query: q >= 0 ? target.slice(q + 1) : "", headers, body: end >= 0 ? raw.slice(end + 4) : "" });
  }
  webReply(id, status, type, body) {
    const s = this.web.get(id);
    if (!s) return;
    this.web.delete(id);
    const b = enc.encode(body);
    const head = enc.encode(`HTTP/1.1 ${status} ${STATUS[status] || "OK"}\r\nContent-Type: ${type}${/charset/i.test(type) ? "" : "; charset=utf-8"}\r\nContent-Length: ${b.length}\r\nServer: Werkzeug (Flask on the lab's Pi)\r\nConnection: close\r\n\r\n`);
    const all = new Uint8Array(head.length + b.length);
    all.set(head);
    all.set(b, head.length);
    s.write(all);
    s.close();
  }
}

/** A Python traceback as the student needs it: from their own code on (not the lab's runner), the line it points at,
 *  and a hint for the usual first errors. */
function pyError(e) {
  const text = String((e && e.message) || e).replace(/\s+$/, "");
  if (!/^Traceback/m.test(text)) return new Error("The program stopped: " + text);
  const lines = text.split("\n");
  const frame = (l) => /^ {2}File "([^"]+)", line (\d+)/.exec(l);
  const mine = (f) => f.startsWith(HOME + "/") || /^[^/<]/.test(f);
  const first = lines.findIndex((l) => { const m = frame(l); return m && mine(m[1]); });
  const keep = first > 0 ? [lines[0], ...lines.slice(first)] : lines;
  let file = null, line = 0;
  for (const l of keep) { const m = frame(l); if (m && mine(m[1])) { file = m[1].replace(HOME + "/", ""); line = Number(m[2]); } }
  const last = keep[keep.length - 1];
  let hint = "";
  if (/^ModuleNotFoundError/.test(last)) hint = `\n[lab] The lab's Raspberry Pi has ${LIBRARIES} (and numpy and the other packages of the lab's Python).`;
  else if (/can't start new thread|cannot start new thread/i.test(last)) hint = "\n[lab] The lab's Pi runs one thread: use gpiozero's when_pressed / when_motion callbacks, or check each sensor in the main loop.";
  else if (/^KeyboardInterrupt/.test(last)) hint = "";
  const err = new Error(keep.join("\n") + hint);
  err.summary = (file ? `${file} line ${line}: ` : "") + last;
  err.file = file;
  err.line = line;
  return err;
}
