// FoCT Virtual Labs - IoT Lab: EEPROM, the Uno's 1 KB of memory that keeps its bytes with the power off, written
// for the lab (MIT). It has the functions of the Arduino library of the same name:
//   EEPROM.read(a)  EEPROM.write(a, v)  EEPROM.update(a, v)  EEPROM.get(a, x)  EEPROM.put(a, x)  EEPROM[a]  EEPROM.length()
// It drives the chip's EEPROM registers itself (EEAR, EEDR, EECR); a write takes 3.4 ms, as on the chip.
#ifndef FOCT_EEPROM_H
#define FOCT_EEPROM_H
#include <Arduino.h>
#include <avr/io.h>
#include <avr/interrupt.h>

static inline uint8_t foct_ee_read(uint16_t a) {
  while (EECR & _BV(EEPE)) {}                     // a write still going on
  EEAR = a;
  EECR |= _BV(EERE);
  return EEDR;
}
static inline void foct_ee_write(uint16_t a, uint8_t v) {
  while (EECR & _BV(EEPE)) {}
  EEAR = a;
  EEDR = v;
  uint8_t s = SREG;
  cli();                                          // EEPE must follow EEMPE within 4 clock cycles
  EECR |= _BV(EEMPE);
  EECR |= _BV(EEPE);
  SREG = s;
}

struct EERef {
  EERef(int i) : index(i) {}
  uint8_t operator*() const { return foct_ee_read(index); }
  operator uint8_t() const { return **this; }
  EERef &operator=(const EERef &r) { return *this = *r; }
  EERef &operator=(uint8_t v) { foct_ee_write(index, v); return *this; }
  EERef &operator+=(uint8_t v) { return *this = **this + v; }
  EERef &operator-=(uint8_t v) { return *this = **this - v; }
  EERef &operator|=(uint8_t v) { return *this = **this | v; }
  EERef &operator&=(uint8_t v) { return *this = **this & v; }
  EERef &operator++() { return *this += 1; }
  EERef &operator--() { return *this -= 1; }
  uint8_t operator++(int) { uint8_t v = **this; ++(*this); return v; }
  uint8_t operator--(int) { uint8_t v = **this; --(*this); return v; }
  EERef &update(uint8_t v) { if (v != **this) *this = v; return *this; }
  int index;
};

struct EEPROMClass {
  EERef operator[](int i) { return EERef(i); }
  uint8_t read(int i) { return foct_ee_read(i); }
  void write(int i, uint8_t v) { foct_ee_write(i, v); }
  void update(int i, uint8_t v) { if (foct_ee_read(i) != v) foct_ee_write(i, v); }
  uint16_t length() { return E2END + 1; }
  template <typename T> T &get(int i, T &t) {
    uint8_t *p = (uint8_t *)&t;
    for (uint16_t n = 0; n < sizeof(T); n++) p[n] = foct_ee_read(i + n);
    return t;
  }
  template <typename T> const T &put(int i, const T &t) {
    const uint8_t *p = (const uint8_t *)&t;
    for (uint16_t n = 0; n < sizeof(T); n++) update(i + n, p[n]);
    return t;
  }
};
static EEPROMClass EEPROM;
#endif
