// FoCT Virtual Labs - IoT Lab: builds ESP32 sketches into WebAssembly in this worker, with the lab's Clang 22 (the C/C++
// lab's compiler, /runtimes/clang) and the lab's own Arduino-ESP32 core (./esp32: Arduino.h, WiFi, HTTPClient,
// PubSubClient, WebServer, ThingSpeak, DHT, Wire, Servo ...). The sketch runs in the page (esp32.js): its pins, delays and
// Wi-Fi are calls into the lab. The core is compiled once per page and kept.
import { runClang, Exit } from "/runtimes/clang/bundle.js";
import { sketchCpp } from "./sketch.js";

const CORE = new URL("esp32/", self.location.href);
const OWN = new URL("libraries/", self.location.href);
const HEADERS = ["Arduino.h", "foct_imports.h", "WString.h", "Print.h", "Printable.h", "Stream.h", "HardwareSerial.h", "IPAddress.h", "WiFi.h", "WiFiClient.h",
  "WiFiServer.h", "WiFiClientSecure.h", "HTTPClient.h", "PubSubClient.h", "WebServer.h", "ThingSpeak.h", "DHT.h", "Wire.h", "ESP32Servo.h", "Servo.h",
  "ESP8266WiFi.h", "ESP8266HTTPClient.h", "ESP8266WebServer.h", "EEPROM.h", "SPI.h", "Adafruit_GFX.h", "Adafruit_SSD1306.h", "pgmspace.h", "Preferences.h", "Adafruit_Sensor.h", "Adafruit_BMP085.h"];
const SOURCES = ["core.cpp", "wifi.cpp", "gfx.cpp"];
const OWN_HEADERS = ["LiquidCrystal_I2C.h", "LiquidCrystal.h", "Keypad.h", "Stepper.h", "RTClib.h", "MFRC522.h", "IRremote.h", "Adafruit_MPU6050.h", "MPU6050.h", "I2Cdev.h"];
const FLAGS = ["-O1", "-std=gnu++17", "-fno-exceptions", "-fno-rtti", "-fno-color-diagnostics", "-Wno-unused-command-line-argument",
  "-DESP32", "-DARDUINO=10819", "-DARDUINO_ARCH_ESP32", "-DARDUINO_ESP32_DEV", "-DFOCT_LAB", "-isystem", "esp32", "-isystem", "lib", "-I", "."];

let coreTree = null, coreObjects = null;
async function text(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${decodeURIComponent(new URL(url).pathname)}: HTTP ${r.status}`); return r.text(); }
async function tree() {
  if (coreTree) return coreTree;
  const [h, own, src] = await Promise.all([
    Promise.all(HEADERS.map(async (n) => [n, await text(new URL(n, CORE))])),
    Promise.all(OWN_HEADERS.map(async (n) => [n, await text(new URL(n, OWN)).catch(() => null)])),
    Promise.all(SOURCES.map(async (n) => [n, await text(new URL(n, CORE))])),
  ]);
  coreTree = { esp32: Object.fromEntries(h), lib: Object.fromEntries(own.filter(([, t]) => t != null)), src: Object.fromEntries(src) };
  return coreTree;
}

async function clang(args, files) {
  const dec = new TextDecoder();
  let log = "";
  const sink = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  try {
    const out = await runClang(args, files, { stdout: sink, stderr: sink });
    return { ok: true, out, log };
  } catch (e) {
    if (e instanceof Exit) return { ok: false, code: e.code, log };
    return { ok: false, log: log + String((e && e.stack) || e) };
  }
}

/** The core's objects, compiled once. */
async function core(say) {
  if (coreObjects) return coreObjects;
  const t = await tree();
  say("Preparing the ESP32's Arduino core (once per page)…");
  const objs = {};
  for (const name of SOURCES) {
    const r = await clang(["clang++", ...FLAGS, "-c", name, "-o", name.replace(/\.cpp$/, ".o")], { esp32: t.esp32, lib: t.lib, [name]: t.src[name] });
    if (!r.ok || !r.out[name.replace(/\.cpp$/, ".o")]) throw new Error(`The lab's ESP32 core (${name}) did not compile:\n${r.log}`);
    objs[name.replace(/\.cpp$/, ".o")] = r.out[name.replace(/\.cpp$/, ".o")];
  }
  coreObjects = objs;
  return objs;
}

const MSG = /^(.*?):(\d+)(?::(\d+))?: (fatal error|error|warning|note): (.*)$/;
function diagnostics(log, known) {
  const out = [];
  for (const line of log.split("\n")) {
    const m = MSG.exec(line);
    if (!m || !known.has(m[1])) continue;
    out.push({ file: m[1], line: Number(m[2]), col: Number(m[3] || 1), severity: m[4] === "note" ? "info" : m[4] === "warning" ? "warning" : "error", message: m[5] });
  }
  return out;
}
const tidy = (log) => log.split("\n").filter((l) => l.trim()).map((l) => l.replace(/^(esp32|lib)\//, "")).filter((l) => !/^wasm-ld: warning: function signature mismatch/.test(l));

async function build({ files, main }, say) {
  const t0 = performance.now();
  const t = await tree();
  const objs = await core(say);
  say("Compiling for the ESP32…");
  const known = new Set(Object.keys(files));
  const sketch = {};
  for (const [n, txt] of Object.entries(files)) if (n !== main && /\.(h|hpp)$/i.test(n)) sketch[n] = txt;
  const units = [[main + ".cpp", sketchCpp(main, files[main])]];
  for (const [n, txt] of Object.entries(files)) {
    const base = n.replace(/\.(cpp|c)$/i, "");
    if (n !== main && /\.(cpp|c)$/i.test(n) && new RegExp(`#\\s*include\\s*"${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.h"`).test(files[main])) units.push([n, txt]);
  }
  const fileTree = { esp32: t.esp32, lib: t.lib, ...sketch, ...objs, ...Object.fromEntries(units) };
  const r = await clang(["clang++", ...FLAGS, ...units.map(([n]) => n), ...Object.keys(objs), "-o", "sketch.wasm", "-nostdlib++",
    "-Wl,--export=foct_isr", "-Wl,--export=malloc", "-Wl,--export=free", "-Wl,-z,stack-size=262144", "-Wl,--initial-memory=4194304"], fileTree);
  const log = tidy(r.log);
  const diags = diagnostics(r.log, known);
  if (!r.ok || !r.out["sketch.wasm"]) {
    const undef = [...new Set([...r.log.matchAll(/undefined symbol: ([^\s]+)/g)].map((m) => m[1]))];
    return { ok: false, log, diagnostics: diags, message: undef.length ? `${undef.slice(0, 3).join(", ")} is used but not defined anywhere: check the spelling, or the library is not one the lab's ESP32 has.` : null, ms: performance.now() - t0 };
  }
  const wasm = r.out["sketch.wasm"];
  return { ok: true, wasm, log, diagnostics: diags, ms: performance.now() - t0, summary: `Compiled for the ESP32: ${(wasm.length / 1024).toFixed(0)} KB of WebAssembly (${((performance.now() - t0) / 1000).toFixed(1)} s).` };
}

self.onmessage = async (e) => {
  const { id, job, probe } = e.data;
  try {
    if (probe) { const r = await clang(probe.args, probe.files); self.postMessage({ id, result: { ok: r.ok, log: r.log, out: r.out && Object.fromEntries(Object.entries(r.out).map(([k, v]) => [k, v])) } }); return; }
    const result = await build(job, (text) => self.postMessage({ id, progress: text }));
    self.postMessage({ id, result }, result.wasm ? [result.wasm.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
