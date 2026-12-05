// FoCT Virtual Labs - IoT Lab: builds an Arduino sketch into the Uno's program (Intel HEX) inside this worker, with
// avr-gcc 7.3 (the Arduino IDE 1.8's compiler) and GNU binutils compiled to WebAssembly. tools/setup.py (step iot)
// puts them in /runtimes/iot/avrgcc with the Arduino AVR core and its libraries precompiled (lib/libarduino.a).
//
// Like the Arduino IDE: the .ino gets #include <Arduino.h> and prototypes of its functions, and #line keeps the
// compiler's messages on the editor's lines. Libraries the lab adds of its own (LiquidCrystal, Keypad ...) are
// header files in ./libraries.

import { sketchCpp } from "./sketch.js";

const GCC = new URL("/runtimes/iot/avrgcc/", self.location.href);
const OWN = new URL("libraries/", self.location.href);
export const OWN_LIBRARIES = ["LiquidCrystal.h", "LiquidCrystal_I2C.h", "EEPROM.h", "Keypad.h", "Stepper.h", "SoftwareSerial.h", "RTClib.h", "MFRC522.h",
  "IRremote.h", "Adafruit_MPU6050.h", "MPU6050.h", "I2Cdev.h"];
// Files of the Arduino core that the package's precompiled core leaves out, and what in a sketch needs each
const CORE_EXTRA = { "WInterrupts.cpp": /\b(attachInterrupt|detachInterrupt)\s*\(/ };
const FLASH = 32256, RAM = 2048;

const INCLUDES = ["/sketch", "/foct", "/arduino/core", "/arduino/variant", "/arduino/libraries/Wire/src", "/arduino/libraries/Wire/src/utility",
  "/arduino/libraries/SPI/src", "/libraries/Servo/src", "/libraries/Servo/src/avr", "/libraries/Firmata", "/libraries/Firmata/utility",
  "/libraries/Adafruit_BMP085_Library", "/libraries/DHT_sensor_library", "/libraries/Adafruit_GFX_Library", "/libraries/Adafruit_SSD1306",
  "/libraries/VL53L0X", "/libraries/Adafruit_BusIO", "/libraries/Adafruit_Unified_Sensor"];
const DEFINES = ["-D__AVR_ATmega328P__", "-D__AVR_DEVICE_NAME__=atmega328p", "-DF_CPU=16000000L", "-DARDUINO=10819", "-DARDUINO_AVR_UNO", "-DARDUINO_ARCH_AVR"];
const CFLAGS = ["-mn-flash=1", "-mno-skip-bug", "-mmcu=avr5", "-Os", "-std=gnu++11", "-fpermissive", "-fno-exceptions", "-fno-threadsafe-statics",
  "-fno-rtti", "-fno-enforce-eh-specs", "-ffunction-sections", "-fdata-sections", "-fno-diagnostics-color"];

// ---------------------------------------------------------------------------------------------- the tools and their files
const cache = new Map();
function once(key, make) {
  if (!cache.has(key)) cache.set(key, make().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}
async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${decodeURIComponent(new URL(url).pathname)}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
function tool(name) {
  return once("tool:" + name, async () => {
    const [mod, wasm] = await Promise.all([
      import(new URL(`tools/${name}.mjs`, GCC).href),
      bytes(new URL(`tools/${name}.wasm`, GCC)).then((b) => WebAssembly.compile(b)),
    ]);
    return { factory: mod.default, wasm };
  });
}
const headers = () => once("headers", async () => {
  const [index, blob, own] = await Promise.all([
    fetch(new URL("headers.json", GCC)).then((r) => { if (!r.ok) throw new Error("headers.json: HTTP " + r.status); return r.json(); }),
    bytes(new URL("headers.bin", GCC)),
    Promise.all(OWN_LIBRARIES.map((n) => bytes(new URL(n, OWN)).then((b) => ["/foct/" + n, b], () => null))),
  ]);
  return [...index.files.map(([path, off, len]) => [path, blob.subarray(off, off + len)]), ...own.filter(Boolean)];
});
const libraries = () => once("libs", async () => Promise.all(
  ["crtatmega328p.o", "libarduino.a", "libc.a", "libm.a", "libgcc.a", "avr5.xn"].map(async (n) => [n === "avr5.xn" ? "/ldscripts/avr5.xn" : "/lib/" + n, await bytes(new URL("lib/" + n, GCC))])));

/** Run one of the programs on a fresh copy of itself: { status, log, FS }. */
async function run(name, args, files) {
  const { factory, wasm } = await tool(name);
  const log = [];
  const mod = await factory({
    noInitialRun: true,
    print: (s) => log.push(s), printErr: (s) => log.push(s),
    instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then((inst) => done(inst, wasm)); return {}; },
  });
  mod.FS.mkdirTree("/build");                    // where the outputs go
  for (const [path, data] of files) {
    const dir = path.slice(0, path.lastIndexOf("/"));
    if (dir) mod.FS.mkdirTree(dir);
    mod.FS.writeFile(path, data);
  }
  let status = 0;
  try {
    const r = mod.callMain(args);
    if (typeof r === "number") status = r;
  } catch (e) {
    if (e && typeof e.status === "number") status = e.status;
    else if (/exit\((\d+)\)/.test(String(e && e.message))) status = Number(RegExp.$1);
    else throw e;
  }
  return { status, log, FS: mod.FS };
}
const read = (FS, path) => { try { return FS.readFile(path); } catch { return null; } };

// ---------------------------------------------------------------------------------------------- messages
const MSG = /^(.*?):(\d+)(?::(\d+))?: (fatal error|error|warning|note): (.*)$/;
export function diagnostics(log, files) {
  const out = [];
  for (const line of log) {
    const m = MSG.exec(line);
    if (!m) continue;
    const file = m[1].replace(/^\/(sketch|build)\//, "");
    if (!files.has(file)) continue;
    out.push({ file, line: Number(m[2]), col: Number(m[3] || 1), severity: m[4] === "note" ? "info" : m[4] === "warning" ? "warning" : "error", message: m[5] });
  }
  return out;
}
/** The compiler's messages with the lab's paths taken out. */
const tidy = (log) => log.map((l) => l.replace(/^\.\/this\.program: /, "").replace(/\/(sketch|build)\//g, "").replace(/\.ino\.(cpp|o)\b/g, ".ino")
  .replace(/\/(sysroot|arduino|libraries|foct|lib)\/[^\s:]*\//g, (p) => p.split("/").slice(-2).join("/")));

function linkerHelp(log) {
  const out = [];
  for (const l of log) {
    let m = /undefined reference to `([^'`(]+)/.exec(l);
    if (m) { out.push(`${m[1]} is used but not defined anywhere: check its spelling, and that the library it comes from is included.`); continue; }
    m = /multiple definition of `([^'`(]+)/.exec(l);
    if (m) out.push(`${m[1]} is defined twice${/__vector_/.test(m[1]) ? " (two interrupt handlers for the same interrupt: a library you use may already have one)" : ""}.`);
  }
  return [...new Set(out)];
}

/** Flash and RAM a program uses, from the ELF's section headers. */
function sizes(elf) {
  const dv = new DataView(elf.buffer, elf.byteOffset, elf.byteLength);
  const shoff = dv.getUint32(32, true), shentsize = dv.getUint16(46, true), shnum = dv.getUint16(48, true), shstrndx = dv.getUint16(50, true);
  const sec = (i) => ({ name: dv.getUint32(shoff + i * shentsize, true), size: dv.getUint32(shoff + i * shentsize + 20, true), offset: dv.getUint32(shoff + i * shentsize + 16, true) });
  const strs = sec(shstrndx).offset;
  const name = (o) => { let s = ""; for (let i = strs + o; elf[i]; i++) s += String.fromCharCode(elf[i]); return s; };
  const by = {};
  for (let i = 0; i < shnum; i++) { const s = sec(i); by[name(s.name)] = s.size; }
  return { flash: (by[".text"] || 0) + (by[".data"] || 0), ram: (by[".data"] || 0) + (by[".bss"] || 0) + (by[".noinit"] || 0), flashMax: FLASH, ramMax: RAM };
}

// ---------------------------------------------------------------------------------------------- the build
/**
 * files: { name: text } (the editor's tabs); main: the .ino to build. Other .ino tabs are left out (each is a sketch
 * of its own); .h tabs can be included, and a .cpp tab is compiled when the sketch includes the .h of the same name.
 */
async function build({ files, main }, say) {
  const t0 = performance.now();
  const enc = new TextEncoder();
  const units = [[main, sketchCpp(main, files[main])]];
  let all = [files[main], ...Object.entries(files).filter(([n]) => /\.(h|hpp)$/i.test(n)).map(([, t]) => t)].join("\n");   // what this sketch is made of
  for (const n of Object.keys(files)) {
    const base = n.replace(/\.(cpp|c)$/i, "");
    if (n !== main && /\.(cpp|c)$/i.test(n) && new RegExp(`#\\s*include\\s*"${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.h"`).test(all)) units.push([n, files[n]]);
  }
  all += "\n" + units.slice(1).map(([, t]) => t).join("\n");
  const known = new Set(Object.keys(files));
  const sketchFiles = Object.entries(files).filter(([n]) => !/\.ino$/i.test(n) || n === main).map(([n, t]) => ["/sketch/" + n, enc.encode(t)]);
  say(cache.has("tool:cc1plus") ? "Compiling…" : "Compiling (the first build loads the compiler: about 15 MB)…");
  const [hdrs] = await Promise.all([headers(), tool("cc1plus"), tool("avr-as")]);
  const log = [], objects = [];
  let diags = [];
  /** One source file to an object file: { obj } or { stage } when it failed. */
  const unit = async (name, src, text, theirs) => {
    const out = `/build/${name}.s`;
    const cc = await run("cc1plus", ["-quiet", "-imultilib", "avr5", ...DEFINES, "-isystem", "/sysroot/gcc/include", "-isystem", "/sysroot/avr/include",
      ...INCLUDES.flatMap((d) => ["-I", d]), src, ...CFLAGS, "-dumpbase", name, "-auxbase-strip", out, "-o", out],
      [...hdrs, ...(theirs ? sketchFiles : []), [src, enc.encode(text)]]);
    log.push(...cc.log);
    if (theirs) diags = diags.concat(diagnostics(cc.log, known));
    const asm = cc.status === 0 && read(cc.FS, out);
    if (!asm) return { stage: "compile" };
    const as = await run("avr-as", ["-mmcu=atmega328p", "-o", `/build/${name}.o`, out], [[out, asm]]);
    log.push(...as.log);
    const obj = as.status === 0 && read(as.FS, `/build/${name}.o`);
    return obj ? { obj } : { stage: "assemble" };
  };
  for (const [name, text] of units) {
    const r = await unit(name, /\.ino$/i.test(name) ? `/build/${name}.cpp` : `/sketch/${name}`, text, true);
    if (!r.obj) return { ok: false, stage: r.stage, log: tidy(log), diagnostics: diags, ms: performance.now() - t0 };
    objects.push([`/build/${name}.o`, r.obj]);
  }
  // Parts of the Arduino core the package does not have, compiled once (and kept) for the sketches that use them
  for (const [file, used] of Object.entries(CORE_EXTRA)) {
    if (!used.test(all)) continue;
    const obj = await once("core:" + file, async () => {
      const r = await unit(file, "/foct/core/" + file, new TextDecoder().decode(await bytes(new URL(file, OWN))), false);
      if (!r.obj) throw new Error(`${file} of the lab's core did not compile: ${tidy(log).filter((l) => /error/.test(l)).slice(0, 3).join(" | ")}`);
      return r.obj;
    });
    objects.push([`/build/${file}.o`, obj]);
  }
  say("Linking…");
  const libs = await libraries();
  const ld = await run("avr-ld", ["-m", "avr5", "-Tdata=0x800100", "--gc-sections", "-o", "/build/sketch.elf", "/lib/crtatmega328p.o",
    ...objects.map(([p]) => p), "--start-group", "/lib/libarduino.a", "-L/lib", "-lm", "-lc", "-lgcc", "--end-group"], [...libs, ...objects]);
  log.push(...ld.log);
  const elf = ld.status === 0 && read(ld.FS, "/build/sketch.elf");
  if (!elf) return { ok: false, stage: "link", log: tidy(log), help: linkerHelp(ld.log), diagnostics: diags, ms: performance.now() - t0 };
  const oc = await run("avr-objcopy", ["-O", "ihex", "-R", ".eeprom", "/build/sketch.elf", "/build/sketch.hex"], [["/build/sketch.elf", elf]]);
  const hex = oc.status === 0 && read(oc.FS, "/build/sketch.hex");
  if (!hex) return { ok: false, stage: "objcopy", log: tidy(log.concat(oc.log)), diagnostics: diags, ms: performance.now() - t0 };
  const size = sizes(elf);
  return { ok: size.flash <= FLASH, stage: size.flash <= FLASH ? "done" : "size", hex: new TextDecoder().decode(hex), size, log: tidy(log), diagnostics: diags, ms: performance.now() - t0 };
}

self.onmessage = async (e) => {
  const { id, job } = e.data;
  try {
    const result = await build(job, (text) => self.postMessage({ id, progress: text }));
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
