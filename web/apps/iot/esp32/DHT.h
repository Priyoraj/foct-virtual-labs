// FoCT Virtual Labs - IoT Lab: the DHT sensor library's functions (DHT11, DHT22) for the lab's ESP32 (MIT). The lab
// sends the start pulse and reads the sensor's 40 bits on the board's clock, as the library does with its timing loops.
#ifndef FOCT_DHT_H
#define FOCT_DHT_H
#include "Arduino.h"

#define DHT11 11
#define DHT12 12
#define DHT21 21
#define DHT22 22
#define AM2301 21

class DHT {
 public:
  DHT(uint8_t pin, uint8_t type, uint8_t count = 6) : _pin(pin), _type(type) { (void)count; }
  void begin(uint8_t usec = 55) { (void)usec; pinMode(_pin, INPUT_PULLUP); _last = millis() - 2100; }
  float readTemperature(bool fahrenheit = false, bool force = false) {
    if (!read(force)) return NAN;
    float t;
    if (_type == DHT11 || _type == DHT12) { t = _d[2]; if (_d[3] & 0x80) t = -1 - t; t += (_d[3] & 0x0f) * 0.1f; }
    else { t = ((uint16_t)(_d[2] & 0x7F) << 8 | _d[3]) * 0.1f; if (_d[2] & 0x80) t = -t; }
    return fahrenheit ? t * 1.8f + 32 : t;
  }
  float readHumidity(bool force = false) {
    if (!read(force)) return NAN;
    if (_type == DHT11 || _type == DHT12) return _d[0] + _d[1] * 0.1f;
    return ((uint16_t)_d[0] << 8 | _d[1]) * 0.1f;
  }
  float convertCtoF(float c) { return c * 1.8f + 32; }
  float convertFtoC(float f) { return (f - 32) * 0.55555f; }
  float computeHeatIndex(bool fahrenheit = true) { return computeHeatIndex(readTemperature(fahrenheit), readHumidity(), fahrenheit); }
  float computeHeatIndex(float t, float h, bool fahrenheit = true) {
    float f = fahrenheit ? t : convertCtoF(t);
    float hi = 0.5f * (f + 61.0f + ((f - 68.0f) * 1.2f) + (h * 0.094f));
    if (hi > 79) {
      hi = -42.379f + 2.04901523f * f + 10.14333127f * h - 0.22475541f * f * h - 0.00683783f * f * f - 0.05481717f * h * h +
           0.00122874f * f * f * h + 0.00085282f * f * h * h - 0.00000199f * f * f * h * h;
      if (h < 13 && f >= 80 && f <= 112) hi -= ((13.0f - h) * 0.25f) * sqrtf((17.0f - fabsf(f - 95.0f)) * 0.05882f);
      else if (h > 85 && f >= 80 && f <= 87) hi += ((h - 85.0f) * 0.1f) * ((87.0f - f) * 0.2f);
    }
    return fahrenheit ? hi : convertFtoC(hi);
  }
  bool read(bool force = false) {
    unsigned long now = millis();
    if (!force && now - _last < 2000) return _ok;    // the sensor answers at most every 2 s
    _last = now;
    _ok = foct_dht_read(_pin, _type, _d) == 1;
    return _ok;
  }
 private:
  uint8_t _pin, _type, _d[5] = {0, 0, 0, 0, 0};
  unsigned long _last = 0;
  bool _ok = false;
};
#endif
