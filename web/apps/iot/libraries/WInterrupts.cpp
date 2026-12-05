// FoCT Virtual Labs - IoT Lab: attachInterrupt() and detachInterrupt() for the Uno's two external interrupts, INT0 on
// pin 2 and INT1 on pin 3, written for the lab (MIT). The lab's build compiles this file into a sketch that uses them.
// The modes are the chip's own settings of EICRA: LOW 0, CHANGE 1, FALLING 2, RISING 3.
#include <Arduino.h>
#include <avr/interrupt.h>

typedef void (*foct_handler)(void);
static void foct_nothing(void) {}
static volatile foct_handler foct_handlers[2] = {foct_nothing, foct_nothing};

void attachInterrupt(uint8_t n, void (*fn)(void), int mode) {
  if (n > 1) return;
  foct_handlers[n] = fn;
  if (n == 0) {
    EICRA = (EICRA & ~(_BV(ISC00) | _BV(ISC01))) | ((mode & 3) << ISC00);
    EIMSK |= _BV(INT0);
  } else {
    EICRA = (EICRA & ~(_BV(ISC10) | _BV(ISC11))) | ((mode & 3) << ISC10);
    EIMSK |= _BV(INT1);
  }
}

void detachInterrupt(uint8_t n) {
  if (n == 0) EIMSK &= ~_BV(INT0);
  else if (n == 1) EIMSK &= ~_BV(INT1);
  else return;
  foct_handlers[n] = foct_nothing;
}

ISR(INT0_vect) { foct_handlers[0](); }
ISR(INT1_vect) { foct_handlers[1](); }
