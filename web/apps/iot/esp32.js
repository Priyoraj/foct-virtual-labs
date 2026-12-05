// FoCT Virtual Labs - IoT Lab: the ESP32 DevKit. Its sketch is compiled to WebAssembly (esp32build.js, the lab's clang
// with the lab's Arduino-ESP32 core in ./esp32) and runs in the page: each pin, delay, Serial, I2C, Wi-Fi, HTTP and MQTT
// call of the sketch comes here (foct_imports.h). delay() and the network calls wait without stopping the page, thanks
// to WebAssembly's JavaScript Promise Integration (JSPI, in Edge and Chrome).
import { VirtualBoard, INPUT, PULLUP, OUTPUT, PULLDOWN } from "./virtual.js";
import { cloud } from "./cloud.js";
import { net } from "./net.js";

const dec = new TextDecoder(), enc = new TextEncoder();
const ADC2 = new Set([0, 2, 4, 12, 13, 14, 15, 25, 26, 27]);
const MODES = { 0x01: INPUT, 0x03: OUTPUT, 0x04: PULLUP, 0x05: PULLUP, 0x08: PULLDOWN, 0x09: PULLDOWN, 0x13: OUTPUT, 0xC0: INPUT };
// the calls that may wait (they return a promise): JSPI's suspending imports. Every other call is a plain import.
const WAITS = new Set(["delay", "delay_us", "millis", "yield", "serial_available", "wifi_status", "tcp_connect", "tcp_available", "tcp_connected",
  "tcp_accept", "http_request", "mqtt_connect", "mqtt_next"]);
const NETWORKS = [["FoCT-IoT-Lab", -48], ["Lab-Printer", -71], ["Guest", -80]];

export class Esp32Board extends VirtualBoard {
  constructor(def, lab) {
    super(def);
    this.lab = lab;
    this.eepromBytes = new Uint8Array(4096).fill(255);
  }
  get jspi() { return typeof WebAssembly.Suspending === "function" && typeof WebAssembly.promising === "function"; }

  /** Compile the sketch: the WebAssembly, or null (the result went to ui.done either way). */
  build(files, main, ui) {
    if (!this.jspi) {
      ui.done({ ok: false, message: "The ESP32 runs its sketches with a feature of Edge and Chrome (JavaScript Promise Integration) this browser does not have. Use a current Edge or Chrome." });
      return Promise.resolve(null);
    }
    const key = main + "\0" + JSON.stringify(files);
    if (this.wasmKey === key && this.wasm) { ui.done({ ok: true, summary: this.summary }); return Promise.resolve(this.wasm); }
    if (!this.worker) {
      this.worker = new Worker("esp32build.js", { type: "module" });
      this.jobs = 0;
    }
    ui.progress("Compiling for the ESP32…");
    const id = ++this.jobs;
    return new Promise((resolve) => {
      this.worker.onmessage = (e) => {
        if (e.data.id !== id) return;
        if (e.data.progress) { ui.progress(e.data.progress); return; }
        if (e.data.error) { ui.done({ ok: false, message: e.data.error, log: e.data.error.split("\n") }); resolve(null); return; }
        const r = e.data.result;
        ui.done(r);
        if (r.ok) { this.wasm = r.wasm; this.wasmKey = key; this.summary = r.summary; }
        resolve(r.ok ? r.wasm : null);
      };
      this.worker.onerror = (e) => { ui.done({ ok: false, message: "The ESP32 compiler stopped: " + (e.message || "error") }); this.worker = null; resolve(null); };
      this.worker.postMessage({ id, job: { files, main } });
    });
  }

  note(text) { this.serialWrite(enc.encode(`[lab] ${text}\r\n`)); }
  noteOnce(key, text) { (this.noted ||= new Set()); if (!this.noted.has(key)) { this.noted.add(key); this.note(text); } }

  /** Run the sketch until it is stopped (a promise that rejects with "stopped"). */
  async start(wasm) {
    for (;;) {
      this.noted = new Set();
      this.wifi = { state: 0, ssid: "", at: 0 };
      this.sockets = new Map();
      this.mqtt = new Map();
      this.depth = 0;
      this.lastYield = performance.now();
      net.unlistenAll();
      net.log = (t) => this.note(t);
      const module = this.module && this.moduleOf === wasm ? this.module : (this.module = await WebAssembly.compile(wasm), this.moduleOf = wasm, this.module);
      const instance = await WebAssembly.instantiate(module, this.imports());
      this.exports = instance.exports;
      this.memory = instance.exports.memory;
      try {
        await WebAssembly.promising(instance.exports._start)();
        return { message: "The sketch's program ended." };
      } catch (e) {
        if (e && e.message === "restart" && this.running) { this.note("ESP.restart(): the ESP32 starts again."); this.powerOn(); continue; }
        if (!this.running || (e && e.message === "stopped")) throw new Error("stopped");
        throw new Error(friendly(e));
      } finally {
        for (const m of this.mqtt.values()) for (const stop of m.subs.values()) stop();
        for (const s of this.sockets.values()) s.close();
        net.unlistenAll();
      }
    }
  }
  halt() { super.halt(); net.unlistenAll(); }

  // ------------------------------------------------------------------------------------------ the calls a sketch makes
  imports() {
    const b = this;
    const u8 = () => new Uint8Array(b.memory.buffer);
    const str = (p) => { if (!p) return ""; const m = u8(); let e = p; while (m[e]) e++; return dec.decode(m.subarray(p, e)); };
    const bytes = (p, n) => u8().slice(p, p + n);
    const put = (p, data, max) => { const n = Math.min(data.length, max); u8().set(data.subarray ? data.subarray(0, n) : data.slice(0, n), p); return n; };
    const putStr = (p, s, max) => { if (!p || max <= 0) return; const e = enc.encode(s).subarray(0, max - 1); const m = u8(); m.set(e, p); m[p + e.length] = 0; };
    const live = () => { if (!b.running) throw new Error("stopped"); };
    const pinOk = (n) => { const p = b.pin(n); if (!p) b.noteOnce("pin" + n, `GPIO${n} is not a pin of the ESP32 DevKit here (GPIO6-11 hold the flash).`); return p; };
    /** Let the page draw now and then while the sketch keeps calling (busy loops). */
    const breathe = (ms = 30, value) => {
      if (b.depth > 0 || performance.now() - b.lastYield < ms) return undefined;
      return new Promise((r) => setTimeout(() => { b.lastYield = performance.now(); r(value); }, 0));
    };
    const inIsr = () => { if (b.depth === 0) return false; b.noteOnce("isrnet", "The network cannot be used inside an interrupt's function: set a flag, and act on it in loop()."); return true; };
    const needWifi = () => {
      if (b.wifi.state !== 2 || b.t < b.wifi.at) { b.noteOnce("nowifi", "The network was used before Wi-Fi had connected: wait for WiFi.status() == WL_CONNECTED."); return false; }
      return true;
    };
    const foct = {
      pin_mode(pin, mode) {
        live();
        const p = pinOk(pin);
        if (!p) return;
        const m = MODES[mode] ?? INPUT;
        if (m === OUTPUT && (b.def.inputOnly || []).includes(p.name)) b.noteOnce("io" + pin, `${p.name} is input only: it cannot be an OUTPUT.`);
        if ((m === PULLUP || m === PULLDOWN) && (b.def.inputOnly || []).includes(p.name)) b.noteOnce("pu" + pin, `${p.name} has no pull-up or pull-down resistor of its own: add one outside.`);
        b.pinMode(p, m);
      },
      digital_write(pin, v) { live(); if (pinOk(pin)) b.write(pin, v); },
      digital_read(pin) { live(); return pinOk(pin) ? b.read(pin) : 0; },
      analog_read(pin) {
        live();
        const p = pinOk(pin);
        if (!p) return 0;
        if (!b.def.analog.includes(p.name)) { b.noteOnce("an" + pin, `${p.name} has no ADC: analog inputs are GPIO32-39 (and ADC2's pins when Wi-Fi is off).`); return 0; }
        if (ADC2.has(pin) && b.wifi.state) { b.noteOnce("adc2", `${p.name} is on ADC2, which the ESP32 cannot read while Wi-Fi is on: use GPIO32-39.`); return 0; }
        return b.analog(pin);
      },
      pwm(pin, freq, duty) { live(); if (pinOk(pin)) b.pwm(pin, freq, duty); },
      touch_read(pin) { live(); const p = pinOk(pin); return p && p.level && p.drive === 1 ? 12 : 72; },
      pulse_in(pin, level, timeout) { live(); return pinOk(pin) ? Math.round(b.pulseIn(pin, level, timeout)) : 0; },
      attach_isr(pin, mode, index) {
        live();
        if (!pinOk(pin)) return;
        // The interrupt's function runs at once, inside whatever the board was doing: nothing in it may wait, so its
        // millis() and delayMicroseconds() are the calls that never do (the core's isrDepth), and the network fails.
        b.attachInterrupt(pin, mode, () => {
          b.depth++;
          try { b.exports.foct_isr(index); } catch (e) { console.warn("ESP32 interrupt:", e); b.noteOnce("isr", "An interrupt's function stopped: " + friendly(e)); } finally { b.depth--; }
        });
      },
      detach_isr(pin) { b.detachInterrupt(pin); },
      delay(ms) {
        live();
        if (b.depth > 0) { b.noteOnce("isrdelay", "delay() does not wait inside an interrupt's function: keep it short (set a flag, and act on it in loop())."); return undefined; }
        b.lastYield = performance.now();
        return b.sleep(ms >>> 0);
      },
      delay_us(us) { live(); us >>>= 0; if (us >= 2000 && b.depth === 0) { b.lastYield = performance.now(); return b.sleep(us / 1000); } b.delayUs(us); return breathe(); },
      millis() { live(); const v = Math.floor(b.millis()) >>> 0; return breathe(50, v) ?? v; },
      millis_now() { live(); return Math.floor(b.millis()) >>> 0; },
      delay_us_now(us) { live(); b.delayUs(us >>> 0); },
      micros() { live(); return Math.floor(b.micros()) >>> 0; },
      yield() { live(); return breathe(15); },
      restart() { throw new Error("restart"); },
      random() { return crypto.getRandomValues(new Uint32Array(1))[0]; },
      note(p) { b.note(str(p)); },
      serial_begin(port, baud) { if (port === 0) { b.baudRate = baud >>> 0; b.emit("baud", b.baudRate); } },
      serial_write(port, p, n) { if (port === 0) b.serialWrite(bytes(p, n)); },
      serial_available(port) { live(); if (port !== 0) return 0; return b.rx.length || (breathe(30, 0) ?? 0); },
      serial_read(port, peek) { if (port !== 0 || !b.rx.length) return -1; return peek ? b.rx[0] : b.rx.shift(); },
      i2c_write(addr, p, n) { live(); return b.i2cWrite(addr, bytes(p, n)); },
      i2c_read(addr, p, n) { live(); const r = b.i2cRead(addr, n); if (!r) return 0; return put(p, Uint8Array.from(r), n); },
      spi_transfer(v) { live(); return b.spiTransfer(v); },
      dht_read(pin, type, out) { live(); const r = b.readDht(pin, type); if (!r) return 0; put(out, Uint8Array.from(r), 5); return 1; },
      eeprom(op, addr, v) { if (addr < 0 || addr >= b.eepromBytes.length) return op === 2 ? b.eepromBytes.length : 255; if (op === 1) { b.eepromBytes[addr] = v & 255; return 0; } return op === 2 ? b.eepromBytes.length : b.eepromBytes[addr]; },
      // Wi-Fi
      wifi_begin(ps, pp) {
        live();
        const ssid = str(ps);
        b.wifi = { state: 2, ssid, at: b.t + 1200e3 };
        b.note(`Wi-Fi: joining "${ssid}" (the lab's network answers to any name). The board's address will be ${net.ip}.`);
      },
      wifi_status() { live(); const w = b.wifi; const s = w.state === 2 ? (b.t >= w.at ? 3 : 6) : w.state === 3 ? 3 : 6; return s === 3 ? s : (breathe(20, s) ?? s); },
      wifi_disconnect() { b.wifi = { state: 0, ssid: "", at: 0 }; },
      wifi_ip(which) {
        const ip = which === 0 ? (b.wifi.state === 2 && b.t >= b.wifi.at ? net.ip : "0.0.0.0") : which === 1 || which === 3 ? "192.168.1.1" : which === 2 ? "255.255.255.0" : "192.168.4.1";
        const [a, c, d, e] = ip.split(".").map(Number);
        return (a | (c << 8) | (d << 16) | (e << 24)) >>> 0;
      },
      wifi_rssi() { return b.wifi.state === 2 && b.t >= b.wifi.at ? -48 - Math.round(Math.random() * 4) : 0; },
      wifi_ap(ps) { b.wifi = { state: 3, ssid: str(ps), at: b.t }; b.note(`Access point "${str(ps)}" on: the board's own network is 192.168.4.1.`); return 1; },
      wifi_scan() { live(); b.delayUs(1500); return NETWORKS.length; },
      wifi_scan_ssid(i, p, n) { putStr(p, (NETWORKS[i] || [""])[0], n); return 0; },
      wifi_scan_rssi(i) { return (NETWORKS[i] || [0, 0])[1]; },
      wifi_ssid(p, n) { putStr(p, b.wifi.ssid || "", n); return 0; },
      // TCP
      tcp_connect(ph, port) {
        live();
        if (inIsr() || !needWifi()) return -1;
        const host = str(ph), s = net.connect(host, port);
        if (!s) { b.noteOnce("noroute" + host, `${host}:${port}: no internet in the lab. The lab cloud answers as api.thingspeak.com (or as the lab server), and MQTT brokers are the lab's.`); return b.sleep(30).then(() => -1); }
        b.sockets.set(s.id, s);
        return b.sleep(20).then(() => s.id);
      },
      tcp_write(id, p, n) { live(); const s = b.sockets.get(id); return s ? s.write(bytes(p, n)) : 0; },
      tcp_available(id) { live(); const s = b.sockets.get(id); const n = s ? s.available : 0; return n || (breathe(5, 0) ?? 0); },
      tcp_read(id, p, n) { live(); const s = b.sockets.get(id); if (!s) return -1; const got = s.read(n); return got.length ? put(p, Uint8Array.from(got), n) : -1; },
      tcp_peek(id) { const s = b.sockets.get(id); return s && s.inbox.length ? s.inbox[0] : -1; },
      tcp_connected(id) { live(); const s = b.sockets.get(id); const c = s ? (s.connected ? 1 : 0) : 0; return c === 1 && !s.available ? (breathe(5, 1) ?? 1) : c; },
      tcp_stop(id) { const s = b.sockets.get(id); if (s) { s.close(); b.sockets.delete(id); } },
      tcp_listen(port) { net.listen(port); b.note(`Web server on port ${port}: open the Web page view to visit http://${net.ip}${port === 80 ? "" : ":" + port}/`); },
      tcp_unlisten(port) { net.unlisten(port); },
      tcp_accept(port) { live(); const s = net.accept(port); if (!s) return breathe(10, -1) ?? -1; b.sockets.set(s.id, s); return s.id; },
      // HTTP and MQTT, high level
      http_request(pm, pu, ph, pb, n) {
        live();
        if (inIsr() || !needWifi()) return -1;
        const method = str(pm) || "GET", url = str(pu), headers = {};
        for (const line of str(ph).split("\r\n")) { const i = line.indexOf(":"); if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
        const body = n ? dec.decode(bytes(pb, n)) : "";
        return cloud.http(method, url, headers, body).then((r) => {
          if (r.status < 0) { b.noteOnce("http" + url.split("/")[2], r.error || "No answer."); b.httpBody = enc.encode(""); return -1; }
          b.httpBody = enc.encode(r.body);
          return r.status;
        });
      },
      http_body(p, n) { const body = b.httpBody || new Uint8Array(0); if (p && n) put(p, body, n); return body.length; },
      mqtt_connect(ph, port, pid) {
        live();
        if (inIsr() || !needWifi()) return -1;
        const host = str(ph), id = b.mqtt.size + 1;
        b.mqtt.set(id, { subs: new Map(), queue: [], on: true });
        b.noteOnce("mqtt" + host, `MQTT: ${host}:${port} is the lab's broker here (the lab has no internet). Client "${str(pid)}" connected.`);
        return b.sleep(40).then(() => id);
      },
      mqtt_connected(c) { const m = b.mqtt.get(c); return m && m.on ? 1 : 0; },
      mqtt_disconnect(c) { const m = b.mqtt.get(c); if (m) { m.on = false; for (const stop of m.subs.values()) stop(); m.subs.clear(); } },
      mqtt_publish(c, pt, pp, n, retain) {
        live();
        const m = b.mqtt.get(c);
        if (!m || !m.on) return 0;
        const topic = str(pt);
        if (!topic || /[+#]/.test(topic)) { b.noteOnce("badtopic", `MQTT: "${topic}" cannot be published to (no + or # in a topic).`); return 0; }
        cloud.publish(topic, dec.decode(bytes(pp, n)), !!retain).catch(() => {});
        return 1;
      },
      mqtt_subscribe(c, pf) {
        const m = b.mqtt.get(c), f = str(pf);
        if (!m || !m.on) return 0;
        if (!m.subs.has(f)) m.subs.set(f, cloud.subscribe(f, (t, p) => { if (m.on) { m.queue.push([t, p]); if (m.queue.length > 200) m.queue.shift(); } }));
        return 1;
      },
      mqtt_unsubscribe(c, pf) { const m = b.mqtt.get(c), f = str(pf); if (m && m.subs.has(f)) { m.subs.get(f)(); m.subs.delete(f); } return 1; },
      mqtt_next(c, pt, tn, pp, pn) {
        live();
        const m = b.mqtt.get(c);
        if (!m || !m.queue.length) return breathe(10, -1) ?? -1;
        const [t, p] = m.queue.shift();
        putStr(pt, t, tn);
        return put(pp, enc.encode(p), pn);
      },
    };
    const suspending = Object.fromEntries(Object.entries(foct).map(([k, fn]) => [k, WAITS.has(k) ? new WebAssembly.Suspending(fn) : fn]));
    const wasi = {
      fd_write(fd, iovs, n, nw) {
        const dv = new DataView(b.memory.buffer);
        let total = 0;
        for (let i = 0; i < n; i++) { const p = dv.getUint32(iovs + i * 8, true), l = dv.getUint32(iovs + i * 8 + 4, true); if (fd === 1 || fd === 2) b.serialWrite(bytes(p, l)); total += l; }
        dv.setUint32(nw, total, true);
        return 0;
      },
      fd_read: () => 8, fd_close: () => 0, fd_seek: () => 70, fd_fdstat_get: () => 0, fd_prestat_get: () => 8, fd_prestat_dir_name: () => 8,
      proc_exit(code) { throw new Error(code ? `The sketch ended (exit ${code}).` : "The sketch ended."); },
      environ_sizes_get(a, c) { const dv = new DataView(b.memory.buffer); dv.setUint32(a, 0, true); dv.setUint32(c, 0, true); return 0; },
      environ_get: () => 0,
      args_sizes_get(a, c) { const dv = new DataView(b.memory.buffer); dv.setUint32(a, 0, true); dv.setUint32(c, 0, true); return 0; },
      args_get: () => 0,
      clock_time_get(id, prec, p) { new DataView(b.memory.buffer).setBigUint64(p, BigInt(Math.round(b.micros() * 1000)), true); return 0; },
      random_get(p, n) { crypto.getRandomValues(new Uint8Array(b.memory.buffer, p, n)); return 0; },
      sched_yield: () => 0, poll_oneoff: () => 52,
    };
    return { foct: suspending, wasi_snapshot_preview1: new Proxy(wasi, { get: (o, k) => o[k] || (() => 52) }) };
  }
}

function friendly(e) {
  const m = String((e && e.message) || e);
  if (/unreachable/.test(m)) return "The sketch crashed (it reached an impossible point: often a function that should return a value did not, or an array was read out of its bounds).";
  if (/memory access out of bounds/.test(m)) return "The sketch crashed: it read or wrote memory outside its own (a pointer or array index out of bounds).";
  if (/call stack|recursion/i.test(m)) return "The sketch crashed: too deep a recursion (the stack is full).";
  if (/SuspendError|suspend/i.test(m)) return "A function that waits (delay, the network) was called where the ESP32 cannot wait: in an interrupt.";
  return "The sketch stopped: " + m;
}
