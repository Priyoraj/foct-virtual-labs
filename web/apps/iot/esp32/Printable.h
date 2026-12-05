// FoCT Virtual Labs - IoT Lab: things that print themselves (IPAddress ...).
#ifndef FOCT_PRINTABLE_H
#define FOCT_PRINTABLE_H
#include <stddef.h>
class Print;
class Printable {
 public:
  virtual size_t printTo(Print &p) const = 0;
  virtual ~Printable() {}
};
#endif
