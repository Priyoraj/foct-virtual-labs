// FoCT Virtual Labs - IoT Lab: IRremote, written for the lab after Arduino-IRremote's API (both the classic
// IRrecv / decode_results and IrReceiver.decodedIRData), for NEC remotes. An IR receiver module's OUT is HIGH, and LOW
// while it sees the remote's light (a "mark"). On the Uno, a Timer2 interrupt samples the pin every 50 µs as the real
// library does (so tone() cannot be used with it); on the ESP32 a pin-change interrupt times the edges.
#ifndef FOCT_IRREMOTE_H
#define FOCT_IRREMOTE_H
#include <Arduino.h>

typedef enum { UNKNOWN = 0, NEC = 8 } decode_type_t;
#define REPEAT 0xFFFFFFFFUL
#define IRDATA_FLAGS_IS_REPEAT 0x01
#define IRDATA_FLAGS_IS_AUTO_REPEAT 0x02
#define IRDATA_FLAGS_PARITY_FAILED 0x04
#define ENABLE_LED_FEEDBACK true
#define DISABLE_LED_FEEDBACK false
#define USE_DEFAULT_FEEDBACK_LED_PIN 0
#define FOCT_IR_MAX 80

struct IRData {
  decode_type_t protocol;
  uint16_t address;
  uint16_t command;
  uint16_t extra;
  uint8_t numberOfBits;
  uint8_t flags;
  uint32_t decodedRawData;
};

class decode_results {
 public:
  decode_type_t decode_type = UNKNOWN;
  unsigned long value = 0;
  int bits = 0;
  unsigned int address = 0;
  unsigned int command = 0;
  bool overflow = false;
};

/** The captured marks and spaces, in µs (shared by every IRrecv: the receiver has one pin). */
struct FoctIrCapture {
  volatile uint16_t buf[FOCT_IR_MAX];
  volatile uint8_t len = 0;
  volatile uint8_t state = 0;         // 0 idle, 1 in a mark, 2 in a space, 3 a whole frame is waiting
  volatile uint32_t last = 0;
  uint8_t pin = 2;
};
static FoctIrCapture foct_ir;

#if defined(ARDUINO_ARCH_AVR)
static volatile uint16_t foct_ir_ticks = 0;
static volatile uint8_t *foct_ir_port;
static uint8_t foct_ir_mask;
ISR(TIMER2_COMPA_vect) {                 // every 50 µs
  bool mark = !(*foct_ir_port & foct_ir_mask);
  if (foct_ir_ticks < 0xFFFF) foct_ir_ticks++;
  switch (foct_ir.state) {
    case 0:
      if (mark) {
        if (foct_ir_ticks < 100) foct_ir_ticks = 0;          // a gap under 5 ms: not the start of a frame
        else { foct_ir.len = 0; foct_ir_ticks = 0; foct_ir.state = 1; }
      }
      break;
    case 1:
      if (!mark) { if (foct_ir.len < FOCT_IR_MAX) foct_ir.buf[foct_ir.len++] = foct_ir_ticks * 50; foct_ir_ticks = 0; foct_ir.state = 2; }
      break;
    case 2:
      if (mark) { if (foct_ir.len < FOCT_IR_MAX) foct_ir.buf[foct_ir.len++] = foct_ir_ticks * 50; foct_ir_ticks = 0; foct_ir.state = 1; }
      else if (foct_ir_ticks > 100) foct_ir.state = 3;         // 5 ms of space: the frame has ended
      break;
    default:
      if (mark) foct_ir_ticks = 0;
  }
}
static void foct_ir_start(uint8_t pin) {
  foct_ir.pin = pin;
  pinMode(pin, INPUT);
  foct_ir_port = portInputRegister(digitalPinToPort(pin));
  foct_ir_mask = digitalPinToBitMask(pin);
  foct_ir_ticks = 200;
  cli();
  TCCR2A = _BV(WGM21);                   // CTC
  TCCR2B = _BV(CS21);                    // 16 MHz / 8
  OCR2A = 99;                            // / 100: 50 µs
  TCNT2 = 0;
  TIMSK2 = _BV(OCIE2A);
  sei();
}
static bool foct_ir_ready() { return foct_ir.state == 3; }
#else
static void IRAM_ATTR foct_ir_edge() {
  uint32_t now = micros(), d = now - foct_ir.last;
  foct_ir.last = now;
  bool mark = !digitalRead(foct_ir.pin);
  if (foct_ir.state == 3) return;
  if (mark) {
    if (foct_ir.state == 0 || d > 5000) { foct_ir.len = 0; foct_ir.state = 1; return; }     // a frame begins
    if (foct_ir.len < FOCT_IR_MAX) foct_ir.buf[foct_ir.len++] = d > 0xFFFF ? 0xFFFF : d;    // the space that ended
    foct_ir.state = 1;
  } else if (foct_ir.state == 1) {
    if (foct_ir.len < FOCT_IR_MAX) foct_ir.buf[foct_ir.len++] = d > 0xFFFF ? 0xFFFF : d;    // the mark that ended
    foct_ir.state = 2;
  }
}
static void foct_ir_start(uint8_t pin) {
  foct_ir.pin = pin;
  pinMode(pin, INPUT);
  foct_ir.state = 0;
  foct_ir.last = micros();
  attachInterrupt(digitalPinToInterrupt(pin), foct_ir_edge, CHANGE);
}
static bool foct_ir_ready() {
  if (foct_ir.state == 2 && micros() - foct_ir.last > 5000) foct_ir.state = 3;
  return foct_ir.state == 3;
}
#endif

class IRrecv {
 public:
  IRrecv() {}
  IRrecv(uint8_t pin) : _pin(pin) {}
  IRrecv(uint8_t pin, uint8_t feedbackPin) : _pin(pin) { (void)feedbackPin; }
  IRData decodedIRData = {};
  // IRremote 3 and 4
  void begin(uint8_t pin, bool ledFeedback = false, uint8_t feedbackPin = 0) { _pin = pin; (void)ledFeedback; (void)feedbackPin; enableIRIn(); }
  void start() { enableIRIn(); }
  void stop() {}
  bool available() { return foct_ir_ready(); }
  bool isIdle() { return foct_ir.state == 0 || foct_ir.state == 3; }
  bool decode() {
    if (!foct_ir_ready()) return false;
    IRData d = {};
    if (!parse(d)) { resume(); return false; }
    decodedIRData = d;
    return true;
  }
  void printIRResultShort(Print *out) {
    out->print(F("Protocol="));
    out->print(decodedIRData.protocol == NEC ? "NEC" : "UNKNOWN");
    out->print(F(" Address=0x")); out->print(decodedIRData.address, HEX);
    out->print(F(" Command=0x")); out->print(decodedIRData.command, HEX);
    if (decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) out->print(F(" Repeat"));
    else { out->print(F(" Raw-Data=0x")); out->print(decodedIRData.decodedRawData, HEX); out->print(F(" 32 bits LSB first")); }
    out->println();
  }
  void printIRSendUsage(Print *out) {
    out->print(F("Send with: IrSender.sendNEC(0x")); out->print(decodedIRData.address, HEX);
    out->print(F(", 0x")); out->print(decodedIRData.command, HEX); out->println(F(", <numberOfRepeats>);"));
  }
  // IRremote 2
  void enableIRIn() { foct_ir_start(_pin); }
  void blink13(bool) {}
  bool decode(decode_results *r) {
    if (!foct_ir_ready()) return false;
    IRData d = {};
    if (!parse(d)) { resume(); return false; }
    decodedIRData = d;
    r->decode_type = d.protocol;
    r->bits = d.flags & IRDATA_FLAGS_IS_REPEAT ? 0 : 32;
    r->address = d.address;
    r->command = d.command;
    r->value = d.flags & IRDATA_FLAGS_IS_REPEAT ? REPEAT : _msbValue;
    return true;
  }
  void resume() { foct_ir.state = 0; foct_ir.len = 0; }

 private:
  uint8_t _pin = 2;
  uint32_t _msbValue = 0;
  uint16_t _lastAddress = 0, _lastCommand = 0;
  static bool near(uint16_t us, uint16_t want) { return us > want * 3 / 4 && us < want * 5 / 4 + 100; }
  /** NEC: a 9 ms mark, a 4.5 ms space, then 32 bits (562 µs marks, 562 or 1687 µs spaces), LSB first; or a repeat
   *  code: 9 ms, 2.25 ms, 562 µs. */
  bool parse(IRData &d) {
    uint8_t n = foct_ir.len;
    if (n < 3 || !near(foct_ir.buf[0], 9000)) return false;
    if (near(foct_ir.buf[1], 2250) && n <= 4) {
      d.protocol = NEC; d.address = _lastAddress; d.command = _lastCommand; d.flags = IRDATA_FLAGS_IS_REPEAT; d.numberOfBits = 0;
      return true;
    }
    if (!near(foct_ir.buf[1], 4500) || n < 2 + 64) return false;
    uint32_t lsb = 0, msb = 0;
    for (uint8_t i = 0; i < 32; i++) {
      bool one = foct_ir.buf[3 + 2 * i] > 1120;
      if (one) lsb |= 1UL << i;
      msb = (msb << 1) | (one ? 1 : 0);
    }
    uint8_t a = lsb & 0xFF, na = (lsb >> 8) & 0xFF, c = (lsb >> 16) & 0xFF, nc = (lsb >> 24) & 0xFF;
    d.protocol = NEC;
    d.address = (uint8_t)~na == a ? a : (lsb & 0xFFFF);
    d.command = c;
    d.flags = (uint8_t)~nc == c ? 0 : IRDATA_FLAGS_PARITY_FAILED;
    d.numberOfBits = 32;
    d.decodedRawData = lsb;
    _msbValue = msb;
    _lastAddress = d.address;
    _lastCommand = d.command;
    return true;
  }
};

static IRrecv IrReceiver;
#endif
