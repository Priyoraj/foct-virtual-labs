// FoCT Virtual Labs - IoT Lab: the boards. For each one: its pins (as the lab names them), the number a program uses for
// each, which pins are analog, PWM or I2C, its supply voltage, and its drawing with the header holes the wires go to.
// Parts above a board wire to its top header, parts below to its bottom one.

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const hole = (x, y, n) => `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#151515"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#3a3a3a" class="hole" data-pin="${n}"/>`;
const vlabel = (x, y, text, up, color = "#fff") => `<text x="${x}" y="${y}" transform="rotate(${up ? -90 : 90} ${x} ${y})" font-size="9" fill="${color}" dominant-baseline="middle">${text}</text>`;

// ------------------------------------------------------------------------------------------------ Arduino Uno
const UNO_TOP = ["SCL", "SDA", "AREF", "GND", "D13", "D12", "D11", "D10", "D9", "D8"].map((n, i) => [n, 172 + 18 * i, 16])
  .concat(["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"].map((n, i) => [n, 366 + 18 * i, 16]));
const UNO_BOTTOM = ["", "IOREF", "RESET", "3V3", "5V", "GND", "GND", "VIN"].map((n, i) => [n, 196 + 18 * i, 384])
  .concat(["A0", "A1", "A2", "A3", "A4", "A5"].map((n, i) => [n, 366 + 18 * i, 384]));
function unoSvg() {
  const label = (n) => n.replace(/^D/, "").replace(/^(3|5|6|9|10|11)$/, "~$1");
  const pins = (list, y, ly, up) => list.map(([n, x]) => hole(x, y, n) + (n ? vlabel(x, ly, label(n), up) : "")).join("");
  return `<svg class="board" viewBox="0 0 560 400" width="560" height="400" aria-label="Arduino Uno">
    <path d="M10 0H520l12 14V120l28 26V330l-28 26V386l-14 14H10a10 10 0 0 1-10-10V10A10 10 0 0 1 10 0z" fill="#0e7c86" stroke="#0a5d65" stroke-width="2"/>
    <rect x="-16" y="50" width="78" height="72" rx="3" fill="#c3c8cd" stroke="#8a9096"/><rect x="-16" y="60" width="18" height="52" fill="#9aa0a6"/>
    <rect x="-10" y="290" width="70" height="58" rx="4" fill="#1c1c1c"/><circle cx="20" cy="319" r="10" fill="#333"/>
    <g class="reset" style="cursor:pointer"><title>RESET: start the sketch again</title><rect x="66" y="10" width="26" height="26" rx="3" fill="#cfd4d9"/><circle cx="79" cy="23" r="8" fill="#d32f2f"/></g>
    <text x="79" y="48" font-size="8" fill="#fff" text-anchor="middle">RESET</text>
    <rect x="160" y="4" width="186" height="24" rx="2" fill="#111"/><rect x="354" y="4" width="150" height="24" rx="2" fill="#111"/>
    <rect x="184" y="372" width="150" height="24" rx="2" fill="#111"/><rect x="354" y="372" width="114" height="24" rx="2" fill="#111"/>
    ${pins(UNO_TOP, 16, 30, false)}${pins(UNO_BOTTOM, 384, 370, true)}
    <text x="400" y="88" font-size="11" fill="#fff" font-weight="700" letter-spacing="1">DIGITAL (PWM ~)</text>
    <text x="196" y="318" font-size="11" fill="#fff" font-weight="700">POWER</text><text x="366" y="318" font-size="11" fill="#fff" font-weight="700">ANALOG IN</text>
    <rect x="236" y="96" width="10" height="6" fill="#3a2e00"/><rect class="led-l" x="236" y="96" width="10" height="6" fill="#ffb300" opacity="0"/><text x="252" y="102" font-size="9" fill="#fff">L</text>
    <rect x="236" y="112" width="10" height="6" fill="#3a2e00"/><rect class="led-tx" x="236" y="112" width="10" height="6" fill="#ffb300" opacity="0"/><text x="252" y="118" font-size="9" fill="#fff">TX</text>
    <rect x="236" y="124" width="10" height="6" fill="#3a2e00"/><rect class="led-rx" x="236" y="124" width="10" height="6" fill="#ffb300" opacity="0"/><text x="252" y="130" font-size="9" fill="#fff">RX</text>
    <rect x="500" y="150" width="10" height="6" fill="#0d3a12"/><rect class="led-on" x="500" y="150" width="10" height="6" fill="#00e676" opacity="0"/><text x="490" y="156" font-size="9" fill="#fff" text-anchor="end">ON</text>
    <text x="300" y="196" font-size="44" font-weight="800" font-style="italic" fill="#fff" opacity=".95">UNO</text>
    <rect x="512" y="184" width="30" height="44" rx="2" fill="#111"/>${[0, 1, 2].map((r) => [0, 1].map((c) => `<rect x="${517 + c * 12}" y="${189 + r * 13}" width="6" height="6" fill="#3a3a3a"/>`).join("")).join("")}
    <rect x="200" y="226" width="38" height="16" rx="8" fill="#d0d4d8" stroke="#888"/><text x="219" y="256" font-size="7" fill="#fff" text-anchor="middle">16 MHz</text>
    <rect x="262" y="246" width="244" height="54" rx="3" fill="#1d1d1d"/>${range(0, 13).map((i) => `<rect x="${270 + i * 17}" y="240" width="7" height="7" fill="#b0b5ba"/><rect x="${270 + i * 17}" y="299" width="7" height="7" fill="#b0b5ba"/>`).join("")}
    <circle cx="276" cy="273" r="5" fill="#2c2c2c"/><text x="384" y="278" font-size="12" fill="#bbb" text-anchor="middle" font-family="monospace">ATMEGA328P</text>
  </svg>`;
}

// ------------------------------------------------------------------------------------------------ ESP32 DevKit (30 pins), USB on the left
const ESP_TOP = ["VIN", "GND", "GPIO13", "GPIO12", "GPIO14", "GPIO27", "GPIO26", "GPIO25", "GPIO33", "GPIO32", "GPIO35", "GPIO34", "GPIO39", "GPIO36", "EN"];
const ESP_BOTTOM = ["3V3", "GND", "GPIO15", "GPIO2", "GPIO4", "GPIO16", "GPIO17", "GPIO5", "GPIO18", "GPIO19", "GPIO21", "GPIO3", "GPIO1", "GPIO22", "GPIO23"];
const ESP_LABEL = { GPIO39: "VN", GPIO36: "VP", GPIO16: "RX2", GPIO17: "TX2", GPIO3: "RX0", GPIO1: "TX0" };
function espSvg() {
  const lab = (n) => ESP_LABEL[n] || n.replace(/^GPIO/, "D");
  const row = (list, y, ly, up) => list.map((n, i) => hole(96 + 18 * i, y, n) + vlabel(96 + 18 * i, ly, lab(n), up)).join("");
  return `<svg class="board" viewBox="0 0 450 220" width="450" height="220" aria-label="ESP32 DevKit">
    <rect x="0" y="0" width="450" height="220" rx="8" fill="#20252b" stroke="#0b0d10" stroke-width="2"/>
    <rect x="-14" y="82" width="46" height="56" rx="4" fill="#c3c8cd" stroke="#8a9096"/><rect x="-14" y="94" width="12" height="32" fill="#9aa0a6"/>
    <rect x="84" y="4" width="282" height="24" rx="2" fill="#111"/><rect x="84" y="192" width="282" height="24" rx="2" fill="#111"/>
    ${row(ESP_TOP, 16, 32, false)}${row(ESP_BOTTOM, 204, 188, true)}
    <g class="reset" style="cursor:pointer"><title>EN: restart the ESP32</title><rect x="44" y="40" width="22" height="18" rx="3" fill="#cfd4d9"/><rect x="49" y="44" width="12" height="10" rx="2" fill="#555"/></g>
    <text x="55" y="68" font-size="8" fill="#ddd" text-anchor="middle">EN</text>
    <rect x="44" y="162" width="22" height="18" rx="3" fill="#cfd4d9"/><rect x="49" y="166" width="12" height="10" rx="2" fill="#555"/><text x="55" y="158" font-size="8" fill="#ddd" text-anchor="middle">BOOT</text>
    <rect x="290" y="56" width="152" height="108" rx="3" fill="#b9bfc5" stroke="#7d848b"/><rect x="300" y="66" width="104" height="88" rx="2" fill="#a9afb5"/>
    <path d="M412 64v92M420 64v92M428 64v80M436 64v92" stroke="#7d848b" stroke-width="3"/><text x="352" y="104" font-size="10" fill="#444" text-anchor="middle" font-weight="700">ESP32</text>
    <text x="352" y="120" font-size="7.5" fill="#444" text-anchor="middle">WROOM-32</text>
    <rect x="96" y="96" width="10" height="6" fill="#3a0d0d"/><rect class="led-on" x="96" y="96" width="10" height="6" fill="#ff1744" opacity="0"/><text x="112" y="102" font-size="8" fill="#ddd">PWR</text>
    <rect x="96" y="118" width="10" height="6" fill="#0d1b3a"/><rect class="led-l" x="96" y="118" width="10" height="6" fill="#2979ff" opacity="0"/><text x="112" y="124" font-size="8" fill="#ddd">GPIO2</text>
    <rect x="160" y="86" width="56" height="48" rx="2" fill="#111"/><text x="188" y="114" font-size="7" fill="#999" text-anchor="middle">CP2102</text>
  </svg>`;
}

// ------------------------------------------------------------------------------------------------ Raspberry Pi Pico, USB on the left
const PICO_TOP = ["VBUS", "VSYS", "GND", "3V3_EN", "3V3", "ADC_VREF", "GP28", "AGND", "GP27", "GP26", "RUN", "GP22", "GND", "GP21", "GP20", "GP19", "GP18", "GND", "GP17", "GP16"];
const PICO_BOTTOM = ["GP0", "GP1", "GND", "GP2", "GP3", "GP4", "GP5", "GND", "GP6", "GP7", "GP8", "GP9", "GND", "GP10", "GP11", "GP12", "GP13", "GND", "GP14", "GP15"];
function picoSvg() {
  const lab = (n) => n.replace("3V3_EN", "3V3E").replace("ADC_VREF", "VREF");
  const row = (list, y, ly, up) => list.map((n, i) => `<circle cx="${70 + 18 * i}" cy="${y}" r="5.5" fill="#e8c35a"/><circle cx="${70 + 18 * i}" cy="${y}" r="2.8" fill="#2b2b2b" class="hole" data-pin="${n}"/>` + vlabel(70 + 18 * i, ly, lab(n), up)).join("");
  return `<svg class="board" viewBox="0 0 460 200" width="460" height="200" aria-label="Raspberry Pi Pico">
    <rect x="0" y="0" width="460" height="200" rx="6" fill="#2e7d32" stroke="#1b5e20" stroke-width="2"/>
    <rect x="-12" y="76" width="42" height="48" rx="4" fill="#c3c8cd" stroke="#8a9096"/>
    ${row(PICO_TOP, 12, 26, false)}${row(PICO_BOTTOM, 188, 174, true)}
    <rect x="200" y="62" width="76" height="76" rx="3" fill="#1d1d1d"/><text x="238" y="98" font-size="10" fill="#bbb" text-anchor="middle" font-weight="700">RP2040</text>
    <text x="238" y="112" font-size="7" fill="#999" text-anchor="middle">133 MHz</text>
    <rect x="300" y="78" width="44" height="44" rx="2" fill="#222"/><text x="322" y="104" font-size="6.5" fill="#888" text-anchor="middle">FLASH</text>
    <rect x="44" y="64" width="20" height="18" rx="3" fill="#f5f5f5" stroke="#999"/><text x="54" y="96" font-size="7" fill="#e8f5e9" text-anchor="middle">BOOTSEL</text>
    <rect x="62" y="122" width="10" height="6" fill="#0d3a12"/><rect class="led-l" x="62" y="122" width="10" height="6" fill="#00e676" opacity="0"/><text x="78" y="128" font-size="8" fill="#e8f5e9">GP25</text>
    <text x="400" y="104" font-size="16" fill="#e8f5e9" text-anchor="middle" font-weight="800">Pico</text>
  </svg>`;
}

// ------------------------------------------------------------------------------------------------ Raspberry Pi 4 (40-pin header) with an MCP3008 ADC
// Header pins, physical 1-40: odd pins on the inner row, even pins on the outer row
const PI_PHYS = ["3V3", "5V", "GPIO2", "5V", "GPIO3", "GND", "GPIO4", "GPIO14", "GND", "GPIO15", "GPIO17", "GPIO18", "GPIO27", "GND", "GPIO22", "GPIO23",
  "3V3", "GPIO24", "GPIO10", "GND", "GPIO9", "GPIO25", "GPIO11", "GPIO8", "GND", "GPIO7", "GPIO0", "GPIO1", "GPIO5", "GND", "GPIO6", "GPIO12",
  "GPIO13", "GND", "GPIO19", "GPIO16", "GPIO26", "GPIO20", "GND", "GPIO21"];
function piSvg() {
  let holes = "";
  PI_PHYS.forEach((n, i) => {
    const col = Math.floor(i / 2), outer = i % 2 === 1, x = 120 + 18 * col, y = outer ? 14 : 32;
    holes += `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="#151515"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#d4af37" class="hole" data-pin="${n}${/^(3V3|5V|GND)$/.test(n) ? "" : ""}"/>`;
    if (!outer) holes += vlabel(x, 48, n.replace("GPIO", ""), false, /^GPIO/.test(n) ? "#fff" : "#ffcdd2");
  });
  const outerLabels = PI_PHYS.map((n, i) => (i % 2 ? `<text x="${120 + 18 * Math.floor(i / 2)}" y="-4" font-size="7.5" fill="currentColor" text-anchor="middle">${n.replace("GPIO", "")}</text>` : "")).join("");
  const ch = range(0, 7).map((k) => hole(232 + 18 * k, 364, "CH" + k) + vlabel(232 + 18 * k, 348, "CH" + k, true)).join("");
  return `<svg class="board" viewBox="0 0 560 380" width="560" height="380" aria-label="Raspberry Pi 4" style="overflow:visible">
    <rect x="0" y="0" width="560" height="380" rx="14" fill="#2f8f3a" stroke="#1d5e25" stroke-width="2"/>
    <rect x="106" y="2" width="372" height="42" rx="2" fill="#111"/>${holes}${outerLabels}
    <rect x="200" y="120" width="96" height="96" rx="3" fill="#b8bdc2" stroke="#808890"/><text x="248" y="166" font-size="10" fill="#333" text-anchor="middle" font-weight="700">BCM2711</text>
    <rect x="320" y="128" width="80" height="80" rx="3" fill="#1d1d1d"/><text x="360" y="172" font-size="8" fill="#999" text-anchor="middle">RAM</text>
    <rect x="482" y="60" width="90" height="70" rx="3" fill="#c3c8cd" stroke="#8a9096"/><rect x="482" y="150" width="90" height="70" rx="3" fill="#c3c8cd" stroke="#8a9096"/><rect x="482" y="240" width="90" height="90" rx="3" fill="#d6dade" stroke="#8a9096"/>
    <text x="520" y="290" font-size="8" fill="#555" text-anchor="middle">ETHERNET</text>
    <rect x="60" y="372" width="60" height="16" rx="2" fill="#c3c8cd"/><rect x="134" y="372" width="40" height="16" rx="2" fill="#333"/>
    <rect x="20" y="70" width="10" height="6" fill="#3a0d0d"/><rect class="led-on" x="20" y="70" width="10" height="6" fill="#ff1744" opacity="0"/><text x="36" y="76" font-size="8" fill="#fff">PWR</text>
    <rect x="20" y="86" width="10" height="6" fill="#0d3a12"/><rect class="led-l" x="20" y="86" width="10" height="6" fill="#00e676" opacity="0"/><text x="36" y="92" font-size="8" fill="#fff">ACT</text>
    <text x="96" y="250" font-size="26" fill="#e8f5e9" font-weight="800">Raspberry Pi 4</text>
    <rect x="214" y="306" width="164" height="70" rx="4" fill="#1f63c7"/><rect x="262" y="314" width="68" height="24" rx="2" fill="#111"/><text x="296" y="330" font-size="8" fill="#ccc" text-anchor="middle">MCP3008</text>
    <rect x="220" y="352" width="152" height="24" rx="2" fill="#111"/>${ch}
    <text x="296" y="300" font-size="8" fill="#e8f5e9" text-anchor="middle">ADC on SPI0 (CE0): channels CH0-CH7</text>
  </svg>`;
}

// ------------------------------------------------------------------------------------------------ the boards
export const BOARDS = {
  uno: {
    id: "uno", name: "Arduino Uno", engine: "avr", lang: "ino", vcc: 5, width: 560, height: 400,
    pins: [...range(0, 13).map((n) => "D" + n), ...range(0, 5).map((n) => "A" + n)],
    aliases: Object.fromEntries([...range(0, 13).map((n) => [String(n), "D" + n]), ...range(0, 5).map((n) => [String(14 + n), "A" + n])]),
    analog: ["A0", "A1", "A2", "A3", "A4", "A5"], pwm: ["D3", "D5", "D6", "D9", "D10", "D11"], i2c: { sda: "A4", scl: "A5" }, spi: { sck: "D13", mosi: "D11", miso: "D12" },
    serial: ["D0", "D1"], led: "D13", interrupts: ["D2", "D3"], holes: holesOf([...UNO_TOP, ...UNO_BOTTOM]),
    side: (n) => (/^A/.test(n) ? "bottom" : "top"), svg: unoSvg,
    adc: { bits: 10, vref: 5 }, about: "ATmega328P at 16 MHz, 32 KB flash, 2 KB RAM, 5 V pins",
  },
  esp32: {
    id: "esp32", name: "ESP32 DevKit", engine: "esp32", lang: "ino", vcc: 3.3, width: 450, height: 220,
    pins: [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map((n) => "GPIO" + n),
    aliases: Object.fromEntries([0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].flatMap((n) => [[String(n), "GPIO" + n], ["D" + n, "GPIO" + n]])),
    byNumber: (n) => "GPIO" + n, numberOf: (name) => Number(name.replace(/^GPIO/, "")),
    analog: [32, 33, 34, 35, 36, 39, 25, 26, 27, 14, 12, 13, 15, 2, 4].map((n) => "GPIO" + n), inputOnly: ["GPIO34", "GPIO35", "GPIO36", "GPIO39"],
    pwm: null, i2c: { sda: "GPIO21", scl: "GPIO22" }, spi: { sck: "GPIO18", mosi: "GPIO23", miso: "GPIO19" }, serial: ["GPIO1", "GPIO3"], led: "GPIO2",
    holes: holesOf([...ESP_TOP.map((n, i) => [n, 96 + 18 * i, 16]), ...ESP_BOTTOM.map((n, i) => [n, 96 + 18 * i, 204])]),
    side: (n) => (ESP_BOTTOM.includes(n) ? "bottom" : "top"), svg: espSvg,
    adc: { bits: 12, vref: 3.3 }, about: "ESP32 (Wi-Fi), 3.3 V pins; analogRead gives 0-4095",
  },
  pico: {
    id: "pico", name: "Raspberry Pi Pico", engine: "rp2040", lang: "py", vcc: 3.3, width: 460, height: 200,
    pins: range(0, 28).filter((n) => n < 23 || n > 25).map((n) => "GP" + n).concat(["GP25"]),
    aliases: Object.fromEntries(range(0, 28).map((n) => [String(n), "GP" + n])),
    byNumber: (n) => "GP" + n, numberOf: (name) => Number(name.replace(/^GP/, "")),
    analog: ["GP26", "GP27", "GP28"], pwm: null, i2c: { sda: "GP4", scl: "GP5" }, spi: { sck: "GP18", mosi: "GP19", miso: "GP16" }, serial: ["GP0", "GP1"], led: "GP25",
    holes: holesOf([...PICO_TOP.map((n, i) => [n, 70 + 18 * i, 12]), ...PICO_BOTTOM.map((n, i) => [n, 70 + 18 * i, 188])]),
    side: (n) => (PICO_TOP.includes(n) ? "top" : "bottom"), svg: picoSvg,
    adc: { bits: 16, vref: 3.3 }, about: "RP2040 running MicroPython, 3.3 V pins; ADC on GP26-GP28",
  },
  pi: {
    id: "pi", name: "Raspberry Pi 4", engine: "pi", lang: "py", vcc: 3.3, width: 560, height: 380,
    pins: [...range(0, 27).map((n) => "GPIO" + n), ...range(0, 7).map((k) => "CH" + k)],
    aliases: Object.fromEntries(range(0, 27).flatMap((n) => [[String(n), "GPIO" + n], ["BCM" + n, "GPIO" + n]])),
    byNumber: (n) => "GPIO" + n, numberOf: (name) => (/^GPIO/.test(name) ? Number(name.slice(4)) : -1),
    analog: range(0, 7).map((k) => "CH" + k), pwm: null, i2c: { sda: "GPIO2", scl: "GPIO3" }, spi: { sck: "GPIO11", mosi: "GPIO10", miso: "GPIO9" }, serial: ["GPIO14", "GPIO15"], led: null,
    holes: holesOf([...PI_PHYS.map((n, i) => [n, 120 + 18 * Math.floor(i / 2), i % 2 ? 14 : 32]), ...range(0, 7).map((k) => ["CH" + k, 232 + 18 * k, 364])]),
    side: (n) => (/^CH/.test(n) ? "bottom" : "top"), svg: piSvg,
    adc: { bits: 10, vref: 3.3 }, about: "Python with gpiozero and RPi.GPIO, 3.3 V pins; an MCP3008 for analog inputs",
  },
};

/** { pin name: [x, y] } for the header holes the wires go to (the first hole of a name, power pins left out). */
function holesOf(list) {
  const out = {};
  for (const [n, x, y] of list) if (n && !/^(GND|3V3|5V|VIN|VBUS|VSYS|AGND|AREF|IOREF|RESET|RUN|EN|3V3_EN|ADC_VREF|SDA|SCL)$/.test(n) && !(n in out)) out[n] = [x, y];
  return out;
}

/** Pins a part's signal pin can go to on a board: analog ones for analog parts, all the board's pins otherwise. */
export function pinChoicesFor(board, analogPin, fixed) {
  if (fixed != null) return fixed ? [fixed] : [];
  const all = board.pins.filter((n) => board.holes[n]);
  return analogPin ? board.analog.filter((n) => board.holes[n]) : all.filter((n) => !/^CH\d/.test(n));
}
export const isPwmPin = (board, pin) => (board.pwm ? board.pwm.includes(pin) : !(board.inputOnly || []).includes(pin) && !/^CH\d/.test(pin));
