// FoCT Virtual Labs - IoT Lab: the ESP32's EEPROM (flash kept for the board; begin(size), then commit() to keep it).
#ifndef FOCT_EEPROM_ESP_H
#define FOCT_EEPROM_ESP_H
#include "Arduino.h"

class EEPROMClass {
 public:
  bool begin(size_t size) { _size = size > 4096 ? 4096 : size; return true; }
  void end() {}
  uint8_t read(int a) { return a >= 0 && a < (int)_size ? (uint8_t)foct_eeprom(0, a, 0) : 0xFF; }
  void write(int a, uint8_t v) { if (a >= 0 && a < (int)_size) foct_eeprom(1, a, v); }
  void update(int a, uint8_t v) { if (read(a) != v) write(a, v); }
  bool commit() { return true; }
  size_t length() { return _size; }
  template <typename T> T &get(int a, T &t) { uint8_t *p = (uint8_t *)&t; for (size_t i = 0; i < sizeof(T); i++) p[i] = read(a + i); return t; }
  template <typename T> const T &put(int a, const T &t) { const uint8_t *p = (const uint8_t *)&t; for (size_t i = 0; i < sizeof(T); i++) write(a + i, p[i]); return t; }
  uint8_t operator[](int a) { return read(a); }
 private:
  size_t _size = 512;
};
extern EEPROMClass EEPROM;
#endif
