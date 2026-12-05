// FoCT Virtual Labs - IoT Lab: Wire, the I2C bus (SDA GPIO21, SCL GPIO22) of the lab's ESP32.
#ifndef FOCT_WIRE_H
#define FOCT_WIRE_H
#include "Arduino.h"

class TwoWire : public Stream {
 public:
  bool begin() { return true; }
  bool begin(int sda, int scl, uint32_t freq = 0) { (void)sda; (void)scl; (void)freq; return true; }
  bool begin(uint8_t addr) { (void)addr; return true; }
  bool end() { return true; }
  void setClock(uint32_t) {}
  void setTimeOut(uint16_t) {}
  void beginTransmission(uint8_t addr) { _addr = addr; _n = 0; _tx = true; }
  void beginTransmission(int addr) { beginTransmission((uint8_t)addr); }
  uint8_t endTransmission(bool stop = true) { (void)stop; _tx = false; return (uint8_t)foct_i2c_write(_addr, _buf, _n); }
  uint8_t endTransmission(uint8_t stop) { return endTransmission(stop != 0); }
  uint8_t requestFrom(uint8_t addr, uint8_t n, bool stop = true) { (void)stop; if (n > sizeof _rx) n = sizeof _rx; _rn = foct_i2c_read(addr, _rx, n); _ri = 0; return _rn; }
  uint8_t requestFrom(int addr, int n) { return requestFrom((uint8_t)addr, (uint8_t)n); }
  uint8_t requestFrom(uint8_t addr, uint8_t n, uint8_t stop) { return requestFrom(addr, n, stop != 0); }
  size_t write(uint8_t c) override { if (!_tx || _n >= sizeof _buf) return 0; _buf[_n++] = c; return 1; }
  size_t write(const uint8_t *b, size_t n) override { size_t k = 0; while (n--) k += write(*b++); return k; }
  using Print::write;
  size_t write(int c) { return write((uint8_t)c); }
  int available() override { return _rn - _ri; }
  int read() override { return _ri < _rn ? _rx[_ri++] : -1; }
  int peek() override { return _ri < _rn ? _rx[_ri] : -1; }
  void flush() override {}
  void onReceive(void (*)(int)) {}
  void onRequest(void (*)(void)) {}
 private:
  uint8_t _addr = 0, _buf[128], _rx[128];
  size_t _n = 0;
  int _rn = 0, _ri = 0;
  bool _tx = false;
};
extern TwoWire Wire;
extern TwoWire Wire1;
#endif
