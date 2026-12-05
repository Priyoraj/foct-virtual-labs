// FoCT Virtual Labs - IoT Lab: the Arduino Uno, an ATmega328P at 16 MHz emulated instruction by instruction by avr8js
// (/runtimes/iot/avr8js, MIT), with its pins as the parts see them (board.js), the serial port, the I2C bus, and
// events timed to the clock cycle. The parts' clock is the chip's own here: 16 cycles a microsecond.
import {
  CPU, avrInstruction, AVRTimer, timer0Config, timer1Config, timer2Config, AVRIOPort, portBConfig, portCConfig, portDConfig,
  AVRUSART, usart0Config, AVRADC, adcConfig, AVRTWI, twiConfig, AVRSPI, spiConfig, AVREEPROM, EEPROMMemoryBackend,
  AVRClock, clockConfig, AVRWatchdog, watchdogConfig,
} from "/runtimes/iot/avr8js/index.js";
import { BaseBoard, FREQ, INPUT, PULLUP, OUTPUT } from "./board.js";

export { FREQ, INPUT, PULLUP, OUTPUT };

/** Intel HEX into a byte array; returns the end of the program. */
export function loadHex(text, mem) {
  let base = 0, top = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line[0] !== ":") continue;
    const n = parseInt(line.substr(1, 2), 16), addr = parseInt(line.substr(3, 4), 16), type = parseInt(line.substr(7, 2), 16);
    if (type === 0) {
      for (let i = 0; i < n; i++) mem[base + addr + i] = parseInt(line.substr(9 + 2 * i, 2), 16);
      top = Math.max(top, base + addr + n);
    } else if (type === 2) base = parseInt(line.substr(9, 4), 16) << 4;
    else if (type === 4) base = parseInt(line.substr(9, 4), 16) << 16;
  }
  return top;
}

export class Uno extends BaseBoard {
  constructor(def) {
    super(def);
    for (const p of this.pins) {          // D0-D7 = PORTD, D8-D13 = PORTB, A0-A5 = PORTC
      p.port = p.index < 8 ? "D" : p.index < 14 ? "B" : "C";
      p.bit = p.index < 8 ? p.index : p.index < 14 ? p.index - 8 : p.index - 14;
    }
    this.eepromMem = new EEPROMMemoryBackend(1024);   // keeps its bytes when the board is reset
    this.program = null;
    this.rx = [];
  }
  get live() { return !!this.cpu; }

  load(hex) {
    this.program = new Uint16Array(0x4000);
    this.programBytes = loadHex(hex, new Uint8Array(this.program.buffer));
    this.reset();
  }

  /** Power on / press RESET: the chip starts again from address 0 (EEPROM kept). */
  reset() {
    if (!this.program) return;
    const cpu = this.cpu = new CPU(this.program, 0x800);
    this.clock = new AVRClock(cpu, FREQ, clockConfig);
    this.timers = [timer0Config, timer1Config, timer2Config].map((c) => new AVRTimer(cpu, c));
    this.ports = { B: new AVRIOPort(cpu, portBConfig), C: new AVRIOPort(cpu, portCConfig), D: new AVRIOPort(cpu, portDConfig) };
    this.usart = new AVRUSART(cpu, usart0Config, FREQ);
    this.adc = new AVRADC(cpu, adcConfig);
    this.twi = new AVRTWI(cpu, twiConfig, FREQ);
    this.spi = new AVRSPI(cpu, spiConfig, FREQ);
    this.eeprom = new AVREEPROM(cpu, this.eepromMem);
    this.watchdog = new AVRWatchdog(cpu, watchdogConfig, this.clock);
    this.rx.length = 0;
    this.txAt = this.rxAt = -1e12;
    for (const [name, port] of Object.entries(this.ports)) port.addListener((value) => this.portChanged(name, port, value));
    this.usart.onByteTransmit = (b) => { this.txAt = cpu.cycles; this.emit("serial", b); };
    this.usart.onRxComplete = () => this.feed();
    this.usart.onConfigurationChange = () => this.emit("baud", this.usart.baudRate);
    this.twi.eventHandler = this.i2cBus();
    this.spi.onByte = (v) => { const r = this.spiTransfer(v); cpu.addClockEvent(() => this.spi.completeTransfer(r), this.spi.transferCycles); };
    this.clearPins();
    this.emit("reset");
  }

  get cycles() { return this.cpu ? this.cpu.cycles : 0; }
  /** Call fn after a number of clock cycles (16 per microsecond). */
  at(cycles, fn) { return this.cpu ? this.cpu.addClockEvent(fn, Math.max(1, Math.round(cycles))) : null; }
  cancel(fn) { if (this.cpu && fn) this.cpu.clearClockEvent(fn); }

  /** Run the chip for some clock cycles. */
  run(cycles) {
    const cpu = this.cpu, end = cpu.cycles + cycles;
    while (cpu.cycles < end) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  applyInput(p, level) { this.ports[p.port].setPin(p.bit, !!level); }
  applyVoltage(p, v) { if (p.port === "C" && this.adc) this.adc.channelValues[p.bit] = v; }
  portChanged(name, port, value) {
    const d = this.cpu.data, ddr = d[port.portConfig.DDR], portv = d[port.portConfig.PORT];
    for (const p of this.pins) {
      if (p.port !== name) continue;
      const m = 1 << p.bit;
      this.setPin(p, ddr & m ? OUTPUT : portv & m ? PULLUP : INPUT, (value >> p.bit) & 1);
    }
  }

  // ------------------------------------------------------------------------------------------ serial port
  /** Bytes typed into the Serial Monitor go to the chip's RX pin, one character time apart. */
  send(bytes) { this.rx.push(...bytes); this.feed(); }
  feed() {
    const u = this.usart;
    if (!u) return;
    if (!u.rxEnable) { this.rx.length = 0; return; }
    while (this.rx.length && !u.rxBusy) {
      if (u.writeByte(this.rx[0]) === false) break;
      this.rx.shift();
      this.rxAt = this.cycles;
    }
  }
  get baud() { return this.usart && this.usart.txEnable ? this.usart.baudRate : 0; }

  // ------------------------------------------------------------------------------------------ the I2C bus (A4 = SDA, A5 = SCL)
  i2cBus() {
    const uno = this, twi = this.twi;
    let dev = null, addr = 0;
    const bit = () => FREQ / Math.max(1000, twi.sclFrequency);
    const hex = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
    return {
      start(repeated) { uno.logI2c(repeated ? "repeated START" : "START"); uno.at(bit(), () => twi.completeStart()); },
      stop() {
        uno.logI2c("STOP");
        if (dev && dev.stop) dev.stop();
        dev = null;
        uno.at(bit(), () => twi.completeStop());
      },
      connectToSlave(a, write) {
        addr = a;
        dev = uno.devices.get(a) || null;
        const ack = !!dev && (!dev.connect || dev.connect(write) !== false);
        uno.logI2c(`${hex(a)} ${write ? "write" : "read"} ${ack ? "ACK" : "NACK (no device at this address)"}`);
        if (!ack) dev = null;
        uno.at(9 * bit(), () => twi.completeConnect(ack));
      },
      writeByte(v) {
        const ack = !!dev && dev.write(v) !== false;
        uno.logI2c(`  ${hex(v)}${ack ? "" : " NACK"}`);
        uno.at(9 * bit(), () => twi.completeWrite(ack));
      },
      readByte(ack) {
        const v = dev ? dev.read(ack) & 0xff : 0xff;
        uno.logI2c(`  read ${hex(v)} (${hex(addr)})`);
        uno.at(9 * bit(), () => twi.completeRead(v));
      },
    };
  }
}
