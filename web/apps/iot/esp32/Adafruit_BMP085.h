// FoCT Virtual Labs - IoT Lab: Adafruit_BMP085 for the lab's ESP32 (BMP085 and BMP180; written for the lab after the
// library's API, with the datasheet's integer compensation from the chip's 11 calibration values).
#ifndef FOCT_ADAFRUIT_BMP085_H
#define FOCT_ADAFRUIT_BMP085_H
#include "Arduino.h"
#include "Wire.h"

#define BMP085_DEBUG 0
#define BMP085_I2CADDR 0x77
#define BMP085_ULTRALOWPOWER 0
#define BMP085_STANDARD 1
#define BMP085_HIGHRES 2
#define BMP085_ULTRAHIGHRES 3

class Adafruit_BMP085 {
 public:
  Adafruit_BMP085() {}
  bool begin(uint8_t mode = BMP085_ULTRAHIGHRES, TwoWire *wire = &Wire) {
    _w = wire;
    _mode = mode > BMP085_ULTRAHIGHRES ? BMP085_ULTRAHIGHRES : mode;
    _w->begin();
    if (read8(0xD0) != 0x55) return false;
    ac1 = read16(0xAA); ac2 = read16(0xAC); ac3 = read16(0xAE); ac4 = read16(0xB0); ac5 = read16(0xB2); ac6 = read16(0xB4);
    b1 = read16(0xB6); b2 = read16(0xB8); mb = read16(0xBA); mc = read16(0xBC); md = read16(0xBE);
    return true;
  }
  uint16_t readRawTemperature() { write8(0xF4, 0x2E); delay(5); return read16(0xF6); }
  uint32_t readRawPressure() {
    write8(0xF4, 0x34 + (_mode << 6));
    static const uint8_t wait[] = {5, 8, 14, 26};
    delay(wait[_mode]);
    uint32_t raw = (uint32_t)read16(0xF6) << 8;
    raw |= read8(0xF8);
    return raw >> (8 - _mode);
  }
  float readTemperature() {
    int32_t b5 = computeB5(readRawTemperature());
    return ((b5 + 8) >> 4) / 10.0f;
  }
  int32_t readPressure() {
    int32_t ut = readRawTemperature(), up = readRawPressure();
    int32_t b5 = computeB5(ut);
    int32_t b6 = b5 - 4000;
    int32_t x1 = ((int32_t)b2 * ((b6 * b6) >> 12)) >> 11;
    int32_t x2 = ((int32_t)ac2 * b6) >> 11;
    int32_t x3 = x1 + x2;
    int32_t b3 = ((((int32_t)ac1 * 4 + x3) << _mode) + 2) / 4;
    x1 = ((int32_t)ac3 * b6) >> 13;
    x2 = ((int32_t)b1 * ((b6 * b6) >> 12)) >> 16;
    x3 = ((x1 + x2) + 2) >> 2;
    uint32_t b4 = ((uint32_t)ac4 * (uint32_t)(x3 + 32768)) >> 15;
    uint32_t b7 = ((uint32_t)up - b3) * (uint32_t)(50000UL >> _mode);
    int32_t p = b7 < 0x80000000 ? (int32_t)((b7 * 2) / b4) : (int32_t)((b7 / b4) * 2);
    x1 = (p >> 8) * (p >> 8);
    x1 = (x1 * 3038) >> 16;
    x2 = (-7357 * p) >> 16;
    return p + ((x1 + x2 + (int32_t)3791) >> 4);
  }
  int32_t readSealevelPressure(float altitude_meters = 0) { return (int32_t)(readPressure() / pow(1.0 - altitude_meters / 44330, 5.255)); }
  float readAltitude(float sealevelPressure = 101325) { return 44330 * (1.0 - pow(readPressure() / sealevelPressure, 0.1903)); }

 private:
  TwoWire *_w = &Wire;
  uint8_t _mode = BMP085_ULTRAHIGHRES;
  int16_t ac1 = 0, ac2 = 0, ac3 = 0, b1 = 0, b2 = 0, mb = 0, mc = 0, md = 0;
  uint16_t ac4 = 0, ac5 = 0, ac6 = 0;
  int32_t computeB5(int32_t ut) {
    int32_t x1 = (ut - (int32_t)ac6) * ((int32_t)ac5) >> 15;
    int32_t x2 = ((int32_t)mc << 11) / (x1 + (int32_t)md);
    return x1 + x2;
  }
  uint8_t read8(uint8_t r) { _w->beginTransmission(BMP085_I2CADDR); _w->write(r); _w->endTransmission(); _w->requestFrom((uint8_t)BMP085_I2CADDR, (uint8_t)1); return _w->read(); }
  uint16_t read16(uint8_t r) {
    _w->beginTransmission(BMP085_I2CADDR); _w->write(r); _w->endTransmission();
    _w->requestFrom((uint8_t)BMP085_I2CADDR, (uint8_t)2);
    uint16_t v = _w->read() << 8;
    return v | _w->read();
  }
  void write8(uint8_t r, uint8_t v) { _w->beginTransmission(BMP085_I2CADDR); _w->write(r); _w->write(v); _w->endTransmission(); }
};
#endif
