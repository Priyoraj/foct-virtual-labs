// FoCT Virtual Labs - IoT Lab: Stepper, for stepper motors through a driver (ULN2003 with a 28BYJ-48, or an H-bridge),
// written for the lab (MIT). It has the functions of the Arduino library of the same name:
//   Stepper motor(2048, 8, 10, 9, 11);   motor.setSpeed(10);   motor.step(512);
// The four wires take the pattern 1010, 0110, 0101, 1001, one step each (two wires: 01, 11, 10, 00).
#ifndef FOCT_STEPPER_H
#define FOCT_STEPPER_H
#include <Arduino.h>

class Stepper {
 public:
  Stepper(int steps, int p1, int p2) : _steps(steps), _n(0), _delay(0), _wires(2) {
    _p[0] = p1; _p[1] = p2; _p[2] = _p[3] = 255;
    for (int i = 0; i < 2; i++) pinMode(_p[i], OUTPUT);
  }
  Stepper(int steps, int p1, int p2, int p3, int p4) : _steps(steps), _n(0), _delay(0), _wires(4) {
    _p[0] = p1; _p[1] = p2; _p[2] = p3; _p[3] = p4;
    for (int i = 0; i < 4; i++) pinMode(_p[i], OUTPUT);
  }
  // Speed in revolutions per minute
  void setSpeed(long rpm) { _delay = rpm > 0 ? 60L * 1000L * 1000L / _steps / rpm : 0; }
  // Turn so many steps (backwards if negative), waiting between steps for the speed set
  void step(int steps) {
    int left = abs(steps);
    bool fwd = steps > 0;
    unsigned long last = micros();
    while (left > 0) {
      unsigned long now = micros();
      if (now - last >= _delay) {
        last = now;
        if (fwd) { if (++_n == _steps) _n = 0; }
        else { if (_n == 0) _n = _steps; _n--; }
        left--;
        coils(_n % 4);
      }
    }
  }
  int version() { return 5; }

 private:
  void coils(int s) {
    static const uint8_t four[4] = {0b1010, 0b0110, 0b0101, 0b1001};
    static const uint8_t two[4] = {0b01, 0b11, 0b10, 0b00};
    if (_wires == 4) for (int i = 0; i < 4; i++) digitalWrite(_p[i], (four[s] >> (3 - i)) & 1);
    else for (int i = 0; i < 2; i++) digitalWrite(_p[i], (two[s] >> (1 - i)) & 1);
  }
  int _steps, _n;
  unsigned long _delay;
  int _wires;
  uint8_t _p[4];
};
#endif
