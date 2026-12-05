// FoCT Virtual Labs - IoT Lab: Arduino's Stream class (reading with a timeout) for the lab's ESP32.
#ifndef FOCT_STREAM_H
#define FOCT_STREAM_H
#include "Print.h"

class Stream : public Print {
 public:
  virtual int available() = 0;
  virtual int read() = 0;
  virtual int peek() = 0;
  void setTimeout(unsigned long ms) { _timeout = ms; }
  unsigned long getTimeout() { return _timeout; }
  bool find(const char *target);
  bool find(char target) { char t[2] = {target, 0}; return find(t); }
  bool findUntil(const char *target, const char *terminator);
  long parseInt();
  float parseFloat();
  size_t readBytes(char *buf, size_t n);
  size_t readBytes(uint8_t *buf, size_t n) { return readBytes((char *)buf, n); }
  size_t readBytesUntil(char terminator, char *buf, size_t n);
  String readString();
  String readStringUntil(char terminator);

 protected:
  unsigned long _timeout = 1000;
  int timedRead();
  int timedPeek();
  int peekNextDigit(bool dot);
};
#endif
