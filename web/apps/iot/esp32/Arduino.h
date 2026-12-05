// FoCT Virtual Labs - IoT Lab: Arduino.h for the lab's ESP32 (an ESP32 DevKit's Arduino API, written for the lab, MIT).
// The functions are the Arduino-ESP32 core's; each pin, time and network call goes to the lab (foct_imports.h).
#ifndef FOCT_ARDUINO_H
#define FOCT_ARDUINO_H
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <string.h>
#include <stdlib.h>
#include <stdio.h>
#include <stdarg.h>
#include <math.h>
#include <ctype.h>
#include "foct_imports.h"
#include "pgmspace.h"

typedef uint8_t byte;
typedef bool boolean;
typedef uint16_t word;

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13
#define ANALOG 0xC0
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
#define ONLOW 0x04
#define ONHIGH 0x05
#define LED_BUILTIN 2
#define BUILTIN_LED 2
#define DEC 10
#define HEX 16
#define OCT 8
#define BIN 2
#define LSBFIRST 0
#define MSBFIRST 1

// analog pins of the ESP32 (ADC1: 32-39, ADC2: 0, 2, 4, 12-15, 25-27)
static const uint8_t A0 = 36, A3 = 39, A4 = 32, A5 = 33, A6 = 34, A7 = 35, A10 = 4, A11 = 0, A12 = 2, A13 = 15, A14 = 13, A15 = 12,
  A16 = 14, A17 = 27, A18 = 25, A19 = 26;
static const uint8_t T0 = 4, T1 = 0, T2 = 2, T3 = 15, T4 = 13, T5 = 12, T6 = 14, T7 = 27, T8 = 33, T9 = 32;
static const uint8_t DAC1 = 25, DAC2 = 26;
static const uint8_t SDA = 21, SCL = 22, SS = 5, MOSI = 23, MISO = 19, SCK = 18, TX = 1, RX = 3;

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105
#define EULER 2.718281828459045235360287471352
#define min(a, b) ((a) < (b) ? (a) : (b))
#define max(a, b) ((a) > (b) ? (a) : (b))
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
#define abs(x) ((x) > 0 ? (x) : -(x))
#define radians(deg) ((deg) * DEG_TO_RAD)
#define degrees(rad) ((rad) * RAD_TO_DEG)
#define sq(x) ((x) * (x))
#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
#define bitRead(value, bit) (((value) >> (bit)) & 0x01)
#define bitSet(value, bit) ((value) |= (1UL << (bit)))
#define bitClear(value, bit) ((value) &= ~(1UL << (bit)))
#define bitToggle(value, bit) ((value) ^= (1UL << (bit)))
#define bitWrite(value, bit, bitvalue) ((bitvalue) ? bitSet(value, bit) : bitClear(value, bit))
#define bit(b) (1UL << (b))
#define digitalPinToInterrupt(p) (p)
#define interrupts()
#define noInterrupts()
#define IRAM_ATTR
#define ARDUINO_ISR_ATTR
#define F(s) (s)

typedef void (*voidFuncPtr)(void);

#ifdef __cplusplus
// A function, a lambda (with or without captures) or nullptr, as std::function holds them; the lab's core has no
// C++ library, so handlers (WebServer, MQTT) are kept in this.
namespace foct {
template <typename A, typename B> struct same { static const bool value = false; };
template <typename A> struct same<A, A> { static const bool value = true; };
template <bool C, typename T = void> struct when {};
template <typename T> struct when<true, T> { typedef T type; };
template <typename T> class Func;
template <typename R, typename... A> class Func<R(A...)> {
  struct Base { virtual R call(A... a) = 0; virtual Base *copy() const = 0; virtual ~Base() {} };
  template <typename F> struct Of : Base { F f; Of(const F &g) : f(g) {} R call(A... a) override { return f(a...); } Base *copy() const override { return new Of(f); } };
  Base *p = nullptr;
 public:
  Func() {}
  Func(decltype(nullptr)) {}
  // taken by value, so that a function's name becomes a pointer to it
  template <typename F, typename = typename when<!same<F, Func>::value>::type> Func(F f) : p(new Of<F>(f)) {}
  Func(const Func &o) : p(o.p ? o.p->copy() : nullptr) {}
  Func &operator=(const Func &o) { if (this != &o) { delete p; p = o.p ? o.p->copy() : nullptr; } return *this; }
  ~Func() { delete p; }
  explicit operator bool() const { return p != nullptr; }
  R operator()(A... a) const { return p->call(a...); }
};
}  // namespace foct

#include "WString.h"
#include "Print.h"
#include "Stream.h"
#include "HardwareSerial.h"
#include "IPAddress.h"

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);
uint16_t analogRead(uint8_t pin);
uint32_t analogReadMilliVolts(uint8_t pin);
void analogReadResolution(uint8_t bits);
void analogSetAttenuation(int att);
void analogSetPinAttenuation(uint8_t pin, int att);
void analogWrite(uint8_t pin, int value);
void analogWriteResolution(uint8_t bits);
void analogWriteFrequency(uint32_t freq);
void analogWriteResolution(uint8_t pin, uint8_t bits);
void analogWriteFrequency(uint8_t pin, uint32_t freq);
double ledcSetup(uint8_t channel, double freq, uint8_t bits);
void ledcAttachPin(uint8_t pin, uint8_t channel);
void ledcDetachPin(uint8_t pin);
bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t bits);
bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t bits, uint8_t channel);
bool ledcDetach(uint8_t pin);
void ledcWrite(uint8_t chanOrPin, uint32_t duty);
double ledcWriteTone(uint8_t chanOrPin, double freq);
uint32_t ledcRead(uint8_t chanOrPin);
void dacWrite(uint8_t pin, uint8_t value);
uint16_t touchRead(uint8_t pin);
void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0);
void noTone(uint8_t pin);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);
unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder);
void attachInterrupt(uint8_t pin, void (*fn)(void), int mode);
void attachInterruptArg(uint8_t pin, void (*fn)(void *), void *arg, int mode);
void detachInterrupt(uint8_t pin);
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
unsigned long millis(void);
unsigned long micros(void);
void yield(void);
long random(long max);
long random(long min, long max);
void randomSeed(unsigned long seed);
long map(long x, long in_min, long in_max, long out_min, long out_max);
uint32_t esp_random(void);
void esp_restart(void);
inline int64_t esp_timer_get_time() { return (int64_t)foct_micros(); }
uint16_t makeWord(uint16_t w);
uint16_t makeWord(uint8_t h, uint8_t l);
template <typename T> inline T abs_(T x) { return x < 0 ? -x : x; }

class EspClass {
 public:
  void restart() { esp_restart(); }
  uint32_t getFreeHeap() { return 220000; }
  uint32_t getHeapSize() { return 327680; }
  const char *getChipModel() { return "ESP32-D0WD (lab)"; }
  uint8_t getChipRevision() { return 3; }
  uint8_t getChipCores() { return 2; }
  uint32_t getCpuFreqMHz() { return 240; }
  uint32_t getFlashChipSize() { return 4194304; }
  uint64_t getEfuseMac() { return 0x0000A0B1C2D3E4F5ULL; }
  const char *getSdkVersion() { return "lab"; }
};
extern EspClass ESP;

void setup(void);
void loop(void);
#endif  // __cplusplus
#endif
