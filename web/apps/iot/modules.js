// FoCT Virtual Labs - IoT Lab: parts that talk over a serial line: the ESP-01 Wi-Fi module (the AT commands of its
// factory firmware) and the HC-05 Bluetooth module (a phone that sends and shows text). The line is the board's pins, read
// and driven a bit at a time on the board's clock like a real UART, or the Uno's hardware serial port on D0/D1.
import { US, OUTPUT } from "./board.js";
import { net } from "./net.js";

const enc = new TextEncoder(), dec = new TextDecoder("latin1");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** A UART on two of the board's pins (or the Uno's USART when they are D0 and D1). */
export class Uart {
  constructor(p, rxId, txId, onByte) {
    this.p = p; this.board = p.board; this.onByte = onByte;
    this.rxPin = p.pins[rxId];        // the module's RX: the board sends on it
    this.txPin = p.pins[txId];        // the module's TX: the module drives it
    this.queue = []; this.sending = false;
    this.hw = this.board.def.id === "uno" && this.rxPin === "D1" && this.txPin === "D0";
  }
  get bit() { return 1e6 / (Number(this.p.props.baud) || 9600) * US; }   // cycles a bit
  attach() {
    const b = this.board;
    if (this.hw) {                    // the USART's bytes, as the Serial Monitor sees them
      this.onSerial = (byte) => this.onByte(byte);
      b.on("serial", this.onSerial);
      return;
    }
    if (this.txPin) b.drive(this.txPin, 1);          // an idle line is HIGH
    if (!this.rxPin) return;
    let busy = false;
    this.quietAt = 0;
    b.watch(this.rxPin, (lv, c) => {
      this.quietAt = c + this.bit * 12;              // the board is sending: the module answers when it has finished
      if (lv || busy) return;                        // a falling edge on an idle line: a start bit
      busy = true;
      const bit = this.bit;
      let k = 0, v = 0;
      const sample = () => {
        const level = b.pin(this.rxPin).level;
        if (k < 8) { v |= level << k; k++; b.at(bit, sample); }
        else { busy = false; if (level) this.onByte(v); }   // a stop bit that is HIGH: a good byte
      };
      b.at(bit * 1.5, sample);
    });
  }
  detach() { if (this.onSerial) this.board.off("serial", this.onSerial); }
  reset() { this.queue.length = 0; this.sending = false; this.quietAt = 0; if (this.txPin && !this.hw) this.board.drive(this.txPin, 1); }
  /** Send bytes to the board, a character time each. */
  send(bytes) {
    if (!this.board.live) return;
    if (this.hw) { this.board.send([...bytes]); return; }
    if (!this.txPin) return;
    for (const x of bytes) this.queue.push(x);
    if (!this.sending) this.next();
  }
  next() {
    const b = this.board;
    if (!this.queue.length || !b.live) { this.sending = false; return; }
    this.sending = true;
    // SoftwareSerial cannot receive while it sends (its interrupts are off): wait for a quiet line
    if (this.quietAt && b.cycles < this.quietAt) { b.at(this.quietAt - b.cycles, () => this.next()); return; }
    const v = this.queue.shift(), bit = this.bit, levels = [0];
    for (let i = 0; i < 8; i++) levels.push((v >> i) & 1);
    levels.push(1);
    let i = 0;
    const step = () => {
      if (i < levels.length) { b.drive(this.txPin, levels[i++]); b.at(bit, step); }
      else this.next();
    };
    step();
  }
}

// ---------------------------------------------------------------------------------------------- the ESP-01's AT firmware
class AtModem {
  constructor(p, uart) {
    this.p = p; this.uart = uart;
    this.reset();
  }
  reset() {
    this.line = ""; this.echo = true; this.mode = 1; this.mux = 0; this.joined = null; this.ssid = "";
    this.sending = null; this.server = 0; this.links = new Map(); this.timers = [];
    this.status("ready");
  }
  status(text) { this.p.state = text; }
  out(text) { this.uart.send(enc.encode(text)); }
  later(ms, fn) { if (this.p.board.live) this.p.board.at(ms * 1000 * US, () => { if (this.p.board.live) fn(); }); }   // on the board's clock
  /** A byte from the board. */
  byte(b) {
    if (this.sending) {                    // AT+CIPSEND: the data itself, every byte as it comes
      if (this.sending.skipLF) { this.sending.skipLF = false; if (b === 10) return; }
      this.sending.data.push(b);
      if (this.sending.data.length >= this.sending.n) this.flushSend();
      return;
    }
    const cr = this.cr;
    this.cr = b === 13;
    if (b === 10 && cr) return;            // CR LF ends a command once
    const c = String.fromCharCode(b);
    if (this.echo) this.out(c === "\n" ? "\n" : c);
    if (c === "\r" || c === "\n") {
      const cmd = this.line.trim();
      this.line = "";
      if (cmd) this.command(cmd);
      return;
    }
    if (this.line.length < 300) this.line += c;
  }
  ok(extra = "") { this.out(`${extra}\r\nOK\r\n`); }
  err() { this.out("\r\nERROR\r\n"); }
  command(cmd) {
    const u = cmd.toUpperCase();
    this.p.last = cmd;
    let m;
    if (u === "AT") return this.ok();
    if (u === "AT+RST") { this.ok(); this.joined = null; this.closeAll(); this.later(400, () => { this.echo = true; this.out("\r\n ets Jan  8 2013,rst cause:2, boot mode:(3,6)\r\n\r\nready\r\n"); this.status("ready"); }); return; }
    if (u === "ATE0") { this.echo = false; return this.ok(); }
    if (u === "ATE1") { this.echo = true; return this.ok(); }
    if (u === "AT+GMR") return this.ok("\r\nAT version:1.7.4.0(FoCT lab)\r\nSDK version:3.0.4\r\ncompile time:Dec  4 2026 10:00:00\r\nBin version(Wroom 02):1.7.4");
    if ((m = /^AT\+CWMODE(?:_CUR|_DEF)?=(\d)$/.exec(u))) { this.mode = Number(m[1]); return this.ok(); }
    if (/^AT\+CWMODE(?:_CUR|_DEF)?\?$/.test(u)) return this.ok(`\r\n+CWMODE:${this.mode}`);
    if ((m = /^AT\+CWJAP(?:_CUR|_DEF)?="([^"]*)","([^"]*)"/i.exec(cmd))) {
      this.ssid = m[1];
      this.status(`joining ${m[1]}…`);
      this.later(1800, () => { this.joined = net.ip; this.status(`Wi-Fi ${this.ssid}, ${net.ip}`); this.out("WIFI CONNECTED\r\nWIFI GOT IP\r\n\r\nOK\r\n"); });
      return;
    }
    if (/^AT\+CWJAP(?:_CUR|_DEF)?\?$/.test(u)) return this.joined ? this.ok(`\r\n+CWJAP:"${this.ssid}","a0:b1:c2:d3:e4:f5",6,-48`) : this.ok("\r\nNo AP");
    if (u === "AT+CWQAP") { this.joined = null; this.status("ready"); this.out("\r\nOK\r\nWIFI DISCONNECT\r\n"); return; }
    if (u === "AT+CWLAP") return this.ok('\r\n+CWLAP:(3,"FoCT-IoT-Lab",-48,"a0:b1:c2:d3:e4:f5",6)\r\n+CWLAP:(4,"Lab-Printer",-71,"a0:b1:c2:d3:e4:f6",11)\r\n+CWLAP:(0,"Guest",-80,"a0:b1:c2:d3:e4:f7",1)');
    if (u === "AT+CIFSR") return this.ok(`\r\n+CIFSR:STAIP,"${this.joined || "0.0.0.0"}"\r\n+CIFSR:STAMAC,"5c:cf:7f:12:34:56"`);
    if ((m = /^AT\+CIPMUX=(\d)$/.exec(u))) { this.mux = Number(m[1]); return this.ok(); }
    if (u === "AT+CIPMUX?") return this.ok(`\r\n+CIPMUX:${this.mux}`);
    if ((m = /^AT\+CIPSTART=(?:(\d),)?"(TCP|UDP|SSL)","([^"]+)",(\d+)/i.exec(cmd))) return this.start(m[1] != null ? Number(m[1]) : 0, m[3], Number(m[4]));
    if ((m = /^AT\+CIPSEND=(?:(\d),)?(\d+)$/.exec(u))) {
      const id = this.mux ? Number(m[1] ?? 0) : 0, n = Number(m[2]);
      if (!this.links.has(id) || n < 1 || n > 2048) return this.err();
      this.sending = { id, n, data: [], skipLF: this.cr };   // the LF after the command's CR is not data
      this.out("\r\nOK\r\n> ");
      return;
    }
    if ((m = /^AT\+CIPCLOSE(?:=(\d))?$/.exec(u))) {
      const id = m[1] != null ? Number(m[1]) : 0;
      const s = this.links.get(id);
      if (!s) return this.err();
      this.close(id, true);
      return;
    }
    if ((m = /^AT\+CIPSERVER=(\d)(?:,(\d+))?$/.exec(u))) {
      if (m[1] === "1") {
        if (!this.mux) return this.err();
        this.server = Number(m[2] || 333);
        net.listen(this.server);
        this.status(`web server on port ${this.server}`);
        this.p.board.emit("note", `ESP-01: web server on port ${this.server}: open the Web page view (http://${net.ip}/).`);
        this.poll();
      } else { net.unlisten(this.server); this.server = 0; }
      return this.ok();
    }
    if (u === "AT+CIPSTATUS") return this.ok(`\r\nSTATUS:${this.links.size ? 3 : this.joined ? 2 : 5}`);
    if ((m = /^AT\+(?:UART(?:_CUR|_DEF)?|CIOBAUD)=(\d+)/.exec(u))) { this.ok(); this.later(30, () => { this.p.props.baud = m[1]; this.p.changed(); }); return; }
    if (/^AT\+(CIPSTO|CWDHCP|CWAUTOCONN|SLEEP|CIPMODE=0|CIPDINFO|CWHOSTNAME|SYSLOG|RFPOWER|CIPDNS)/.test(u)) return this.ok();
    this.err();
  }
  start(id, host, port) {
    if (!this.joined) { this.out("\r\nno ip\r\n\r\nERROR\r\n"); return; }
    if (this.links.has(id)) { this.out("ALREADY CONNECTED\r\n\r\nERROR\r\n"); return; }
    const s = net.connect(host, port);
    if (!s) { this.later(300, () => this.out("DNS Fail\r\n\r\nERROR\r\n")); this.p.board.emit("note", `ESP-01: ${host}: no internet in the lab (the lab cloud answers as api.thingspeak.com).`); return; }
    this.adopt(id, s);
    this.status(`TCP ${host}:${port}`);
    this.later(80, () => this.out(`${this.mux ? id + "," : ""}CONNECT\r\n\r\nOK\r\n`));
  }
  adopt(id, s) {
    this.links.set(id, s);
    s.onData = () => { if (!this.flushing) { this.flushing = true; setTimeout(() => this.forward(id), 20); } };
    s.onPeerClose = () => setTimeout(() => { this.forward(id); if (this.links.get(id) === s) this.close(id, false); }, 60);
  }
  forward(id) {
    this.flushing = false;
    const s = this.links.get(id);
    if (!s || !s.available) return;
    const data = s.read(1460);
    this.uart.send([...enc.encode(`\r\n+IPD,${this.mux ? id + "," : ""}${data.length}:`), ...data]);
    if (s.available) this.forward(id);
  }
  flushSend() {
    const { id, n, data } = this.sending;
    this.sending = null;
    const s = this.links.get(id);
    if (s) s.write(data);
    this.out(`\r\nRecv ${n} bytes\r\n\r\nSEND OK\r\n`);
  }
  close(id, asked) {
    const s = this.links.get(id);
    if (!s) return;
    this.links.delete(id);
    s.close();
    this.out(`${this.mux ? id + "," : ""}CLOSED\r\n${asked ? "\r\nOK\r\n" : ""}`);
    this.status(this.joined ? `Wi-Fi ${this.ssid}, ${this.joined}` : "ready");
  }
  closeAll() { for (const id of [...this.links.keys()]) this.close(id, false); if (this.server) net.unlisten(this.server); this.server = 0; }
  /** Visitors of the web server: each one is a link with the request in it. */
  poll() {
    if (!this.server || !this.p.board.live) return;
    let s;
    while ((s = net.accept(this.server))) {
      let id = 0;
      while (this.links.has(id) && id < 4) id++;
      if (id > 4) { s.close(); continue; }
      this.adopt(id, s);
      this.out(`${id},CONNECT\r\n`);
      setTimeout(() => this.forward(id), 30);
    }
    setTimeout(() => this.poll(), 50);
  }
}

export const MODULE_PARTS = {
  esp01: {
    name: "Wi-Fi module (ESP-01)", group: "Communication", pins: [["tx", "TX"], ["rx", "RX"]], power: ["3V3", "GND"],
    props: { baud: ["Baud rate", ["9600", "115200"]] }, defaults: { baud: "9600" },
    about: "An ESP8266 with its AT-command firmware: the Uno sends it AT commands on a serial line (SoftwareSerial on two pins, or Serial on D0/D1) to join the Wi-Fi, open TCP connections to the lab cloud and run a web server. Its TX goes to the Uno's RX pin, its RX to the Uno's TX pin.",
    make(p) {
      return {
        html: `<svg viewBox="0 0 120 64"><rect x="2" y="4" width="116" height="56" rx="3" fill="#1d3557"/><path d="M80 10h30v6h-24v6h24v6h-24v6h24" stroke="#d4af37" stroke-width="2" fill="none"/>
          <rect x="30" y="16" width="34" height="30" rx="2" fill="#222"/><text x="47" y="34" font-size="7" fill="#aaa" text-anchor="middle">ESP8266</text>
          <circle class="act" cx="14" cy="14" r="3" fill="#2979ff" opacity=".2"/><text x="14" y="54" font-size="6" fill="#ccc">ESP-01</text></svg>`,
        init() {
          p.state = "ready";
          p.uart = new Uart(p, "rx", "tx", (b) => { p.blink = performance.now(); p.modem.byte(b); });
          p.modem = new AtModem(p, p.uart);
          p.uart.attach();
          p.r = document.createElement("div"); p.r.className = "pread"; p.ctl.appendChild(p.r);
          p.lastEl = document.createElement("div"); p.lastEl.className = "pread pmono"; p.ctl.appendChild(p.lastEl);
        },
        detach() { p.uart.detach(); p.modem.closeAll(); },
        reset() { p.uart.reset(); p.modem.closeAll(); p.modem.reset(); },
        powerOn() { p.uart.reset(); p.modem.closeAll(); p.modem.reset(); },
        frame() {
          const on = performance.now() - (p.blink || 0) < 120;
          const a = p.q(".act"); if (a) a.setAttribute("opacity", on ? "1" : "0.2");
          if (p.r.textContent !== p.state) p.r.textContent = p.state;
          const l = p.last ? "> " + p.last : "";
          if (p.lastEl.textContent !== l) p.lastEl.textContent = l;
        },
      };
    },
  },

  hc05: {
    name: "Bluetooth module (HC-05)", group: "Communication", pins: [["tx", "TXD"], ["rx", "RXD"]], power: ["5V", "GND"],
    props: { baud: ["Baud rate", ["9600", "38400"]] }, defaults: { baud: "9600" },
    about: "A Bluetooth serial module paired with a phone: what the board sends shows on the phone, and what is typed (or a button) on the phone goes to the board. Wire its TXD to the board's RX pin and RXD to its TX pin.",
    make(p) {
      let shown = [];
      const add = (cls, text) => { shown.push([cls, text]); if (shown.length > 40) shown.shift(); draw(); };
      const draw = () => { const el = p.q(".phone-log"); if (el) { el.innerHTML = shown.map(([c, t]) => `<div class="${c}">${esc(t)}</div>`).join(""); el.scrollTop = el.scrollHeight; } };
      let line = "";
      return {
        html: `<div class="hc05"><svg viewBox="0 0 120 40"><rect x="2" y="6" width="116" height="30" rx="3" fill="#1f63c7"/><rect x="10" y="12" width="40" height="18" rx="2" fill="#2b2f33"/>
          <text x="30" y="24" font-size="7" fill="#ccc" text-anchor="middle">HC-05</text><circle class="act" cx="104" cy="20" r="3.5" fill="#ff1744" opacity=".3"/></svg>
          <div class="phone"><div class="phone-h">Phone · Bluetooth terminal</div><div class="phone-log"></div>
          <form class="phone-in"><input placeholder="Send to the board" aria-label="Text the phone sends"><button class="pbtn" type="submit">Send</button></form>
          <div class="phone-keys"><button class="pbtn" type="button" data-s="1">1</button><button class="pbtn" type="button" data-s="0">0</button><button class="pbtn" type="button" data-s="A">A</button><button class="pbtn" type="button" data-s="B">B</button></div></div></div>`,
        init() {
          p.uart = new Uart(p, "rx", "tx", (b) => {
            p.blink = performance.now();
            const c = String.fromCharCode(b);
            if (c === "\n") { add("in", line); line = ""; } else if (c !== "\r") { line += c; if (line.length > 60) { add("in", line); line = ""; } }
          });
          p.uart.attach();
          const sendText = (t) => { if (!t) return; add("out", "» " + t); p.uart.send(enc.encode(t)); };
          p.phone = sendText;                                                     // (a check types on the phone,
          p.received = () => shown.filter(([c]) => c === "in").map(([, t]) => t);  //  and reads what it got)
          p.el.querySelector(".phone-in").addEventListener("submit", (e) => { e.preventDefault(); const i = p.el.querySelector(".phone-in input"); sendText(i.value); i.value = ""; });
          p.el.querySelectorAll(".phone-keys button").forEach((btn) => btn.addEventListener("click", () => sendText(btn.dataset.s)));
          draw();
        },
        detach() { p.uart.detach(); },
        reset() { p.uart.reset(); line = ""; },
        powerOn() { p.uart.reset(); shown = []; line = ""; draw(); },
        frame() { const a = p.q(".act"); if (a) a.setAttribute("opacity", performance.now() - (p.blink || 0) < 150 || Math.floor(performance.now() / 1000) % 2 ? "1" : "0.3"); },
      };
    },
  },
};
