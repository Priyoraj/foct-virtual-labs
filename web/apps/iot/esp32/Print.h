// FoCT Virtual Labs - IoT Lab: Arduino's Print class for the lab's ESP32 (written for the lab, MIT).
#ifndef FOCT_PRINT_H
#define FOCT_PRINT_H
#include <stdint.h>
#include <stddef.h>
#include <stdarg.h>
#include "WString.h"
#include "Printable.h"

#ifndef DEC
#define DEC 10
#define HEX 16
#define OCT 8
#define BIN 2
#endif

class Print {
 public:
  virtual ~Print() {}
  virtual size_t write(uint8_t c) = 0;
  virtual size_t write(const uint8_t *buf, size_t n) { size_t k = 0; while (n--) k += write(*buf++); return k; }
  size_t write(const char *s) { return s ? write((const uint8_t *)s, __builtin_strlen(s)) : 0; }
  size_t write(const char *buf, size_t n) { return write((const uint8_t *)buf, n); }
  virtual int availableForWrite() { return 0; }
  virtual void flush() {}

  size_t print(const char *s);
  size_t print(const String &s);
  size_t print(char c);
  size_t print(unsigned char v, int base = DEC);
  size_t print(int v, int base = DEC);
  size_t print(unsigned int v, int base = DEC);
  size_t print(long v, int base = DEC);
  size_t print(unsigned long v, int base = DEC);
  size_t print(long long v, int base = DEC);
  size_t print(unsigned long long v, int base = DEC);
  size_t print(double v, int digits = 2);
  size_t print(const Printable &x);

  size_t println();
  size_t println(const char *s);
  size_t println(const String &s);
  size_t println(char c);
  size_t println(unsigned char v, int base = DEC);
  size_t println(int v, int base = DEC);
  size_t println(unsigned int v, int base = DEC);
  size_t println(long v, int base = DEC);
  size_t println(unsigned long v, int base = DEC);
  size_t println(long long v, int base = DEC);
  size_t println(unsigned long long v, int base = DEC);
  size_t println(double v, int digits = 2);
  size_t println(const Printable &x);

  size_t printf(const char *fmt, ...) __attribute__((format(printf, 2, 3)));

 private:
  size_t number(unsigned long long n, int base);
  size_t real(double v, int digits);
};
#endif
