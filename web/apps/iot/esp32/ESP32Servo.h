// FoCT Virtual Labs - IoT Lab: ESP32Servo's Servo class: 50 pulses a second, 0.5 to 2.4 ms wide for 0 to 180 degrees.
#ifndef FOCT_ESP32SERVO_H
#define FOCT_ESP32SERVO_H
#include "Arduino.h"

class Servo {
 public:
  int attach(int pin, int minUs = 544, int maxUs = 2400) { _pin = pin; _min = minUs; _max = maxUs; writeMicroseconds(_us); return 1; }
  void detach() { if (_pin >= 0) foct_pwm(_pin, 0, 0); _pin = -1; }
  void write(int v) {
    if (v < _min) { if (v < 0) v = 0; if (v > 180) v = 180; _angle = v; writeMicroseconds(_min + (long)(_max - _min) * v / 180); }
    else writeMicroseconds(v);
  }
  void writeMicroseconds(int us) { if (us < _min) us = _min; if (us > _max) us = _max; _us = us; if (_pin >= 0) foct_pwm(_pin, _hz, us / (1e6 / _hz)); }
  int read() { return (int)((long)(_us - _min) * 180 / (_max - _min)); }
  int readMicroseconds() { return _us; }
  bool attached() { return _pin >= 0; }
  void setPeriodHertz(int hz) { _hz = hz > 0 ? hz : 50; }
 private:
  int _pin = -1, _min = 544, _max = 2400, _us = 1472, _angle = 90, _hz = 50;
};
class ESP32PWM {
 public:
  static void allocateTimer(int) {}
};
#endif
