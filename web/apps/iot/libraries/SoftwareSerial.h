// FoCT Virtual Labs - IoT Lab: SoftwareSerial, a serial port on any two pins of the Uno, written for the lab (MIT). It has
// the functions of the Arduino library of the same name:  SoftwareSerial esp(2, 3);  esp.begin(9600);  esp.println("AT");
// Sending times each bit with a counted delay, with interrupts off; receiving starts in the pin-change interrupt of the
// RX pin at the start bit, and reads the 8 bits in the middle of each. One port listens at a time; 9600 baud is safe.
#ifndef FOCT_SOFTWARESERIAL_H
#define FOCT_SOFTWARESERIAL_H
#include <Arduino.h>
#include <Stream.h>
#include <avr/interrupt.h>
#include <util/delay_basic.h>

#define _SS_MAX_RX_BUFF 64

class SoftwareSerial : public Stream {
 public:
  SoftwareSerial(uint8_t rx, uint8_t tx, bool inverse = false) : _rx(rx), _tx(tx), _inverse(inverse) {}
  ~SoftwareSerial() { end(); }
  void begin(long speed) {
    uint16_t bit = (uint16_t)(F_CPU / speed / 4);        // _delay_loop_2 counts 4 cycles a turn
    _txDelay = bit > 4 ? bit - 4 : 1;
    _rxCenter = bit > 30 ? bit / 2 - 19 : 1;            // from the interrupt's start to the middle of the start bit
    _rxBit = bit > 6 ? bit - 6 : 1;
    _rxStop = bit > 6 ? bit * 3 / 4 : 1;
    pinMode(_tx, OUTPUT);
    digitalWrite(_tx, _inverse ? LOW : HIGH);
    pinMode(_rx, INPUT_PULLUP);
    _txReg = portOutputRegister(digitalPinToPort(_tx));
    _txMask = digitalPinToBitMask(_tx);
    _rxReg = portInputRegister(digitalPinToPort(_rx));
    _rxMask = digitalPinToBitMask(_rx);
    volatile uint8_t *pcicr = digitalPinToPCICR(_rx);
    if (pcicr) {
      _pcmsk = digitalPinToPCMSK(_rx);
      _pcmskBit = _BV(digitalPinToPCMSKbit(_rx));
      *pcicr |= _BV(digitalPinToPCICRbit(_rx));
    }
    _speed = speed;
    listen();
  }
  void end() { if (active() == this) { if (_pcmsk) *_pcmsk &= ~_pcmskBit; active() = 0; } }
  bool listen() {
    if (!_speed) return false;
    if (active() && active() != this && active()->_pcmsk) *active()->_pcmsk &= ~active()->_pcmskBit;
    bool was = active() == this;
    active() = this;
    _head = _tail = 0;
    _overflow = false;
    if (_pcmsk) *_pcmsk |= _pcmskBit;
    return !was;
  }
  bool isListening() { return active() == this; }
  bool stopListening() { if (active() == this) { if (_pcmsk) *_pcmsk &= ~_pcmskBit; active() = 0; return true; } return false; }
  bool overflow() { bool o = _overflow; _overflow = false; return o; }
  int available() override { return active() == this ? (_tail + _SS_MAX_RX_BUFF - _head) % _SS_MAX_RX_BUFF : 0; }
  int read() override {
    if (active() != this || _head == _tail) return -1;
    uint8_t d = _buf[_head];
    _head = (_head + 1) % _SS_MAX_RX_BUFF;
    return d;
  }
  int peek() override { return active() == this && _head != _tail ? _buf[_head] : -1; }
  void flush() override {}
  operator bool() { return true; }
  size_t write(uint8_t b) override {
    if (!_txDelay) return 0;
    volatile uint8_t *reg = _txReg;
    uint8_t mask = _txMask, inv = ~mask;
    uint16_t d = _txDelay;
    uint8_t s = SREG;
    cli();
    if (_inverse) *reg |= mask; else *reg &= inv;     // start bit
    _delay_loop_2(d);
    for (uint8_t i = 0; i < 8; i++) {
      if ((b & 1) != _inverse) *reg |= mask; else *reg &= inv;
      _delay_loop_2(d);
      b >>= 1;
    }
    if (_inverse) *reg &= inv; else *reg |= mask;     // stop bit
    SREG = s;
    _delay_loop_2(d);
    return 1;
  }
  using Print::write;

  // the pin-change interrupt of the listening port: a whole byte is read here, as in the Arduino library
  static inline void handle() { if (active()) active()->recv(); }

 private:
  uint8_t _rx, _tx;
  bool _inverse;
  long _speed = 0;
  uint16_t _txDelay = 0, _rxCenter = 0, _rxBit = 0, _rxStop = 0;
  volatile uint8_t *_txReg = 0, *_rxReg = 0, *_pcmsk = 0;
  uint8_t _txMask = 0, _rxMask = 0, _pcmskBit = 0;
  volatile uint8_t _buf[_SS_MAX_RX_BUFF];
  volatile uint8_t _head = 0, _tail = 0;
  volatile bool _overflow = false;
  static SoftwareSerial *&active() { static SoftwareSerial *a = 0; return a; }
  inline bool rxLevel() { return (*_rxReg & _rxMask) ? !_inverse : _inverse; }
  void recv() {
    if (rxLevel()) return;                              // not a start bit (the edge that ends a byte)
    if (_pcmsk) *_pcmsk &= ~_pcmskBit;
    _delay_loop_2(_rxCenter);
    uint8_t d = 0;
    for (uint8_t i = 0; i < 8; i++) {
      _delay_loop_2(_rxBit);
      d >>= 1;
      if (rxLevel()) d |= 0x80;
    }
    uint8_t next = (_tail + 1) % _SS_MAX_RX_BUFF;
    if (next != _head) { _buf[_tail] = d; _tail = next; } else _overflow = true;
    _delay_loop_2(_rxStop);                             // into the stop bit
    if (_pcmsk) *_pcmsk |= _pcmskBit;
  }
};

#ifndef FOCT_SOFTWARESERIAL_NO_ISR
ISR(PCINT0_vect) { SoftwareSerial::handle(); }
ISR(PCINT1_vect, ISR_ALIASOF(PCINT0_vect));
ISR(PCINT2_vect, ISR_ALIASOF(PCINT0_vect));
#endif
#endif
