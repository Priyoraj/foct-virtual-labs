// FoCT Virtual Labs - IoT Lab: an IPv4 address, as Arduino's IPAddress.
#ifndef FOCT_IPADDRESS_H
#define FOCT_IPADDRESS_H
#include <stdint.h>
#include "Printable.h"
#include "WString.h"

class IPAddress : public Printable {
 public:
  IPAddress() { b[0] = b[1] = b[2] = b[3] = 0; }
  IPAddress(uint8_t a, uint8_t c, uint8_t d, uint8_t e) { b[0] = a; b[1] = c; b[2] = d; b[3] = e; }
  IPAddress(uint32_t v) { for (int i = 0; i < 4; i++) b[i] = (v >> (8 * i)) & 255; }
  operator uint32_t() const { return b[0] | (b[1] << 8) | (b[2] << 16) | ((uint32_t)b[3] << 24); }
  bool operator==(const IPAddress &o) const { return (uint32_t)*this == (uint32_t)o; }
  bool operator!=(const IPAddress &o) const { return !(*this == o); }
  uint8_t operator[](int i) const { return b[i & 3]; }
  uint8_t &operator[](int i) { return b[i & 3]; }
  bool fromString(const char *s);
  bool fromString(const String &s) { return fromString(s.c_str()); }
  String toString() const;
  size_t printTo(Print &p) const override;
 private:
  uint8_t b[4];
};
extern const IPAddress INADDR_NONE;
#endif
