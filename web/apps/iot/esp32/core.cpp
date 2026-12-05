// FoCT Virtual Labs - IoT Lab: the lab's Arduino-ESP32 core (written for the lab, MIT): String, Print, Stream, the serial
// ports, the pin and time functions over the lab's calls (foct_imports.h), and main(), which runs setup() and loop().
#include "Arduino.h"

// ------------------------------------------------------------------------------------------------ C++ without its library
void *operator new(size_t n) { void *p = malloc(n ? n : 1); return p; }
void *operator new[](size_t n) { return operator new(n); }
void operator delete(void *p) noexcept { free(p); }
void operator delete[](void *p) noexcept { free(p); }
void operator delete(void *p, size_t) noexcept { free(p); }
void operator delete[](void *p, size_t) noexcept { free(p); }
void *operator new(size_t, void *p) noexcept { return p; }
extern "C" void __cxa_pure_virtual() { foct_note("A pure virtual function was called."); abort(); }

// ------------------------------------------------------------------------------------------------ String
void String::set(const char *s, unsigned int n) {
  if (!reserve(n)) return;
  memcpy(buf, s, n);
  buf[n] = 0;
  len = n;
}
String::String(const char *s) { set(s ? s : "", s ? strlen(s) : 0); }
String::String(const String &s) { set(s.c_str(), s.len); }
String::String(String &&s) { buf = s.buf; len = s.len; cap = s.cap; s.buf = nullptr; s.len = s.cap = 0; }
String::String(char c) { char t[2] = {c, 0}; set(t, 1); }
// (String(v, HEX) gives lowercase digits, as Arduino's String does; Serial.print(v, HEX) uppercase, as its Print does)
static void utoa_base(unsigned long long v, char *out, int base, char a = 'a') {
  char t[66]; int i = 0;
  if (base < 2 || base > 36) base = 10;
  do { int d = v % base; t[i++] = d < 10 ? '0' + d : a + d - 10; v /= base; } while (v);
  int k = 0; while (i) out[k++] = t[--i]; out[k] = 0;
}
static void itoa_base(long long v, char *out, int base) {
  if (v < 0 && base == 10) { *out++ = '-'; utoa_base((unsigned long long)(-v), out, base); }
  else utoa_base((unsigned long long)v, out, base);
}
String::String(unsigned char v, unsigned char base) { char t[66]; utoa_base(v, t, base); set(t, strlen(t)); }
String::String(int v, unsigned char base) { char t[66]; itoa_base(base == 10 ? (long long)v : (long long)(unsigned int)v, t, base); set(t, strlen(t)); }
String::String(unsigned int v, unsigned char base) { char t[66]; utoa_base(v, t, base); set(t, strlen(t)); }
String::String(long v, unsigned char base) { char t[66]; itoa_base(base == 10 ? (long long)v : (long long)(unsigned long)v, t, base); set(t, strlen(t)); }
String::String(unsigned long v, unsigned char base) { char t[66]; utoa_base(v, t, base); set(t, strlen(t)); }
String::String(long long v, unsigned char base) { char t[66]; itoa_base(v, t, base); set(t, strlen(t)); }
String::String(unsigned long long v, unsigned char base) { char t[66]; utoa_base(v, t, base); set(t, strlen(t)); }
String::String(float v, unsigned int d) { char t[48]; snprintf(t, sizeof t, "%.*f", (int)(d > 15 ? 15 : d), (double)v); set(t, strlen(t)); }
String::String(double v, unsigned int d) { char t[48]; snprintf(t, sizeof t, "%.*f", (int)(d > 15 ? 15 : d), v); set(t, strlen(t)); }
String::~String() { free(buf); }
String &String::operator=(const String &s) { if (this != &s) set(s.c_str(), s.len); return *this; }
String &String::operator=(String &&s) { if (this != &s) { free(buf); buf = s.buf; len = s.len; cap = s.cap; s.buf = nullptr; s.len = s.cap = 0; } return *this; }
String &String::operator=(const char *s) { set(s ? s : "", s ? strlen(s) : 0); return *this; }
bool String::reserve(unsigned int n) {
  if (buf && cap >= n) return true;
  char *p = (char *)realloc(buf, n + 1);
  if (!p) return false;
  if (!buf) p[0] = 0;
  buf = p; cap = n;
  return true;
}
bool String::concat(const char *s, unsigned int n) {
  if (!s) return false;
  if (!reserve(len + n)) return false;
  memmove(buf + len, s, n);
  len += n; buf[len] = 0;
  return true;
}
bool String::concat(const String &s) { return concat(s.c_str(), s.len); }
bool String::concat(const char *s) { return s ? concat(s, strlen(s)) : false; }
bool String::concat(char c) { return concat(&c, 1); }
bool String::concat(unsigned char v) { return concat(String(v)); }
bool String::concat(int v) { return concat(String(v)); }
bool String::concat(unsigned int v) { return concat(String(v)); }
bool String::concat(long v) { return concat(String(v)); }
bool String::concat(unsigned long v) { return concat(String(v)); }
bool String::concat(long long v) { return concat(String(v)); }
bool String::concat(unsigned long long v) { return concat(String(v)); }
bool String::concat(float v) { return concat(String(v)); }
bool String::concat(double v) { return concat(String(v)); }
int String::compareTo(const String &s) const { return strcmp(c_str(), s.c_str()); }
bool String::equals(const String &s) const { return len == s.len && strcmp(c_str(), s.c_str()) == 0; }
bool String::equals(const char *s) const { return strcmp(c_str(), s ? s : "") == 0; }
bool String::equalsIgnoreCase(const String &s) const {
  if (len != s.len) return false;
  for (unsigned int i = 0; i < len; i++) if (tolower((unsigned char)buf[i]) != tolower((unsigned char)s.buf[i])) return false;
  return true;
}
bool String::startsWith(const String &s) const { return s.len <= len && strncmp(c_str(), s.c_str(), s.len) == 0; }
bool String::startsWith(const String &s, unsigned int off) const { return off + s.len <= len && strncmp(c_str() + off, s.c_str(), s.len) == 0; }
bool String::endsWith(const String &s) const { return s.len <= len && strcmp(c_str() + len - s.len, s.c_str()) == 0; }
char String::charAt(unsigned int i) const { return i < len ? buf[i] : 0; }
void String::setCharAt(unsigned int i, char c) { if (i < len) buf[i] = c; }
char String::operator[](unsigned int i) const { return charAt(i); }
char &String::operator[](unsigned int i) { static char dummy; if (i >= len || !buf) { dummy = 0; return dummy; } return buf[i]; }
void String::getBytes(unsigned char *out, unsigned int n, unsigned int index) const {
  if (!n || !out) return;
  if (index >= len) { out[0] = 0; return; }
  unsigned int k = len - index;
  if (k > n - 1) k = n - 1;
  memcpy(out, buf + index, k);
  out[k] = 0;
}
int String::indexOf(char c) const { return indexOf(c, 0); }
int String::indexOf(char c, unsigned int from) const { if (from >= len) return -1; const char *p = strchr(c_str() + from, c); return p ? (int)(p - buf) : -1; }
int String::indexOf(const String &s) const { return indexOf(s, 0); }
int String::indexOf(const String &s, unsigned int from) const { if (from > len) return -1; const char *p = strstr(c_str() + from, s.c_str()); return p ? (int)(p - c_str()) : -1; }
int String::lastIndexOf(char c) const { return lastIndexOf(c, len ? len - 1 : 0); }
int String::lastIndexOf(char c, unsigned int from) const { if (!len) return -1; if (from >= len) from = len - 1; for (int i = from; i >= 0; i--) if (buf[i] == c) return i; return -1; }
int String::lastIndexOf(const String &s) const { return lastIndexOf(s, len); }
int String::lastIndexOf(const String &s, unsigned int from) const {
  if (s.len == 0 || s.len > len) return -1;
  if (from > len - s.len) from = len - s.len;
  for (int i = from; i >= 0; i--) if (strncmp(buf + i, s.c_str(), s.len) == 0) return i;
  return -1;
}
String String::substring(unsigned int from) const { return substring(from, len); }
String String::substring(unsigned int from, unsigned int to) const {
  if (from > to) { unsigned int t = from; from = to; to = t; }
  String out;
  if (from >= len) return out;
  if (to > len) to = len;
  out.set(buf + from, to - from);
  return out;
}
void String::replace(char a, char b) { for (unsigned int i = 0; i < len; i++) if (buf[i] == a) buf[i] = b; }
void String::replace(const String &a, const String &b) {
  if (!a.len || !len) return;
  String out;
  unsigned int i = 0;
  while (i < len) {
    if (i + a.len <= len && strncmp(buf + i, a.c_str(), a.len) == 0) { out.concat(b); i += a.len; }
    else out.concat(buf[i++]);
  }
  *this = out;
}
void String::remove(unsigned int index) { if (index < len) { len = index; buf[len] = 0; } }
void String::remove(unsigned int index, unsigned int count) {
  if (index >= len || !count) return;
  if (count > len - index) count = len - index;
  memmove(buf + index, buf + index + count, len - index - count + 1);
  len -= count;
}
void String::toLowerCase() { for (unsigned int i = 0; i < len; i++) buf[i] = tolower((unsigned char)buf[i]); }
void String::toUpperCase() { for (unsigned int i = 0; i < len; i++) buf[i] = toupper((unsigned char)buf[i]); }
void String::trim() {
  if (!len) return;
  unsigned int a = 0, b = len;
  while (a < b && isspace((unsigned char)buf[a])) a++;
  while (b > a && isspace((unsigned char)buf[b - 1])) b--;
  memmove(buf, buf + a, b - a);
  len = b - a; buf[len] = 0;
}
long String::toInt() const { return len ? atol(buf) : 0; }
float String::toFloat() const { return len ? (float)atof(buf) : 0; }
double String::toDouble() const { return len ? atof(buf) : 0; }
String operator+(const String &a, const String &b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, const char *b) { String s(a); s.concat(b); return s; }
String operator+(const char *a, const String &b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, char b) { String s(a); s.concat(b); return s; }
String operator+(char a, const String &b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, int b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, unsigned int b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, long b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, unsigned long b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, float b) { String s(a); s.concat(b); return s; }
String operator+(const String &a, double b) { String s(a); s.concat(b); return s; }

// ------------------------------------------------------------------------------------------------ Print
size_t Print::number(unsigned long long n, int base) { char t[66]; utoa_base(n, t, base, 'A'); return write(t); }
size_t Print::real(double v, int digits) {
  if (isnan(v)) return write("nan");
  if (isinf(v)) return write(v < 0 ? "-inf" : "inf");
  char t[64];
  snprintf(t, sizeof t, "%.*f", digits < 0 ? 0 : digits > 15 ? 15 : digits, v);
  return write(t);
}
size_t Print::print(const char *s) { return write(s); }
size_t Print::print(const String &s) { return write((const uint8_t *)s.c_str(), s.length()); }
size_t Print::print(char c) { return write((uint8_t)c); }
size_t Print::print(unsigned char v, int base) { return print((unsigned long)v, base); }
size_t Print::print(int v, int base) { return print((long)v, base); }
size_t Print::print(unsigned int v, int base) { return print((unsigned long)v, base); }
size_t Print::print(long v, int base) {
  if (base == 0) return write((uint8_t)v);
  if (base == 10 && v < 0) return write('-') + number((unsigned long long)(-(long long)v), 10);
  return number(base == 10 ? (unsigned long long)v : (unsigned long long)(unsigned long)v, base);
}
size_t Print::print(unsigned long v, int base) { return base == 0 ? write((uint8_t)v) : number(v, base); }
size_t Print::print(long long v, int base) { if (base == 10 && v < 0) return write('-') + number((unsigned long long)(-v), 10); return number((unsigned long long)v, base); }
size_t Print::print(unsigned long long v, int base) { return number(v, base); }
size_t Print::print(double v, int digits) { return real(v, digits); }
size_t Print::print(const Printable &x) { return x.printTo(*this); }
size_t Print::println() { return write("\r\n"); }
size_t Print::println(const char *s) { return print(s) + println(); }
size_t Print::println(const String &s) { return print(s) + println(); }
size_t Print::println(char c) { return print(c) + println(); }
size_t Print::println(unsigned char v, int base) { return print(v, base) + println(); }
size_t Print::println(int v, int base) { return print(v, base) + println(); }
size_t Print::println(unsigned int v, int base) { return print(v, base) + println(); }
size_t Print::println(long v, int base) { return print(v, base) + println(); }
size_t Print::println(unsigned long v, int base) { return print(v, base) + println(); }
size_t Print::println(long long v, int base) { return print(v, base) + println(); }
size_t Print::println(unsigned long long v, int base) { return print(v, base) + println(); }
size_t Print::println(double v, int digits) { return print(v, digits) + println(); }
size_t Print::println(const Printable &x) { return print(x) + println(); }
size_t Print::printf(const char *fmt, ...) {
  char small[128];
  va_list ap;
  va_start(ap, fmt);
  int n = vsnprintf(small, sizeof small, fmt, ap);
  va_end(ap);
  if (n < 0) return 0;
  if (n < (int)sizeof small) return write((const uint8_t *)small, n);
  char *big = (char *)malloc(n + 1);
  if (!big) return 0;
  va_start(ap, fmt);
  vsnprintf(big, n + 1, fmt, ap);
  va_end(ap);
  size_t k = write((const uint8_t *)big, n);
  free(big);
  return k;
}

// ------------------------------------------------------------------------------------------------ Stream
int Stream::timedRead() { unsigned long t = millis(); do { int c = read(); if (c >= 0) return c; delay(1); } while (millis() - t < _timeout); return -1; }
int Stream::timedPeek() { unsigned long t = millis(); do { int c = peek(); if (c >= 0) return c; delay(1); } while (millis() - t < _timeout); return -1; }
int Stream::peekNextDigit(bool dot) {
  for (;;) {
    int c = timedPeek();
    if (c < 0 || c == '-' || (c >= '0' && c <= '9') || (dot && c == '.')) return c;
    read();
  }
}
bool Stream::find(const char *target) { return findUntil(target, nullptr); }
bool Stream::findUntil(const char *target, const char *term) {
  size_t n = strlen(target), k = 0, tn = term ? strlen(term) : 0, tk = 0;
  if (!n) return true;
  int c;
  while ((c = timedRead()) >= 0) {
    if (c == target[k]) { if (++k >= n) return true; } else k = (c == target[0]) ? 1 : 0;
    if (tn) { if (c == term[tk]) { if (++tk >= tn) return false; } else tk = 0; }
  }
  return false;
}
long Stream::parseInt() {
  bool neg = false; long v = 0;
  int c = peekNextDigit(false);
  if (c < 0) return 0;
  for (;;) {
    if (c == '-') neg = true; else if (c >= '0' && c <= '9') v = v * 10 + c - '0';
    read();
    c = timedPeek();
    if (!((c >= '0' && c <= '9'))) break;
  }
  return neg ? -v : v;
}
float Stream::parseFloat() {
  bool neg = false, frac = false; double v = 0, scale = 1;
  int c = peekNextDigit(true);
  if (c < 0) return 0;
  for (;;) {
    if (c == '-') neg = true;
    else if (c == '.') frac = true;
    else if (c >= '0' && c <= '9') { v = v * 10 + c - '0'; if (frac) scale *= 10; }
    read();
    c = timedPeek();
    if (!((c >= '0' && c <= '9') || (c == '.' && !frac))) break;
  }
  v /= scale;
  return neg ? -v : v;
}
size_t Stream::readBytes(char *buf, size_t n) { size_t k = 0; while (k < n) { int c = timedRead(); if (c < 0) break; buf[k++] = (char)c; } return k; }
size_t Stream::readBytesUntil(char term, char *buf, size_t n) { size_t k = 0; while (k < n) { int c = timedRead(); if (c < 0 || c == term) break; buf[k++] = (char)c; } return k; }
String Stream::readString() { String s; int c; while ((c = timedRead()) >= 0) s += (char)c; return s; }
String Stream::readStringUntil(char term) { String s; int c; while ((c = timedRead()) >= 0 && c != term) s += (char)c; return s; }

HardwareSerial Serial(0);
HardwareSerial Serial1(1);
HardwareSerial Serial2(2);
EspClass ESP;

// ------------------------------------------------------------------------------------------------ IPAddress
const IPAddress INADDR_NONE(0, 0, 0, 0);
bool IPAddress::fromString(const char *s) {
  unsigned v[4] = {0, 0, 0, 0}; int k = 0, digits = 0;
  for (; *s; s++) {
    if (*s >= '0' && *s <= '9') { v[k] = v[k] * 10 + (*s - '0'); if (v[k] > 255 || ++digits > 3) return false; }
    else if (*s == '.' && digits && k < 3) { k++; digits = 0; }
    else return false;
  }
  if (k != 3 || !digits) return false;
  for (int i = 0; i < 4; i++) b[i] = v[i];
  return true;
}
String IPAddress::toString() const { char t[16]; snprintf(t, sizeof t, "%u.%u.%u.%u", b[0], b[1], b[2], b[3]); return String(t); }
size_t IPAddress::printTo(Print &p) const { return p.print(toString()); }

// ------------------------------------------------------------------------------------------------ pins and time
static uint8_t adcBits = 12;
static uint8_t pwmBits = 8;
static uint32_t pwmFreq = 1000;
void pinMode(uint8_t pin, uint8_t mode) { foct_pin_mode(pin, mode); }
void digitalWrite(uint8_t pin, uint8_t val) { foct_digital_write(pin, val ? 1 : 0); }
int digitalRead(uint8_t pin) { return foct_digital_read(pin); }
uint16_t analogRead(uint8_t pin) { double f = foct_analog_read(pin); uint32_t top = (1u << adcBits) - 1; long v = (long)(f * top + 0.5); return v < 0 ? 0 : v > (long)top ? top : v; }
uint32_t analogReadMilliVolts(uint8_t pin) { return (uint32_t)(foct_analog_read(pin) * 3300 + 0.5); }
void analogReadResolution(uint8_t bits) { adcBits = bits < 9 ? 9 : bits > 12 ? 12 : bits; }
void analogSetAttenuation(int) {}
void analogSetPinAttenuation(uint8_t, int) {}
void analogWrite(uint8_t pin, int value) { uint32_t top = (1u << pwmBits) - 1; foct_pwm(pin, pwmFreq, value <= 0 ? 0 : value >= (int)top ? 1 : (double)value / top); }
void analogWriteResolution(uint8_t bits) { pwmBits = bits < 1 ? 1 : bits > 16 ? 16 : bits; }
void analogWriteFrequency(uint32_t freq) { pwmFreq = freq ? freq : 1000; }
void analogWriteResolution(uint8_t, uint8_t bits) { analogWriteResolution(bits); }
void analogWriteFrequency(uint8_t, uint32_t freq) { analogWriteFrequency(freq); }

// LEDC: 16 channels (core 2.x: ledcSetup + ledcAttachPin + ledcWrite(channel)), or pins (core 3.x: ledcAttach + ledcWrite(pin))
static struct { double freq; uint8_t bits; uint32_t duty; int pins; } chan[16];
static struct { int8_t channel; double freq; uint8_t bits; uint32_t duty; bool own, att; } lpin[40];
static void ledcApply(int pin) {
  if (pin < 0 || pin >= 40) return;
  double freq = lpin[pin].own ? lpin[pin].freq : chan[lpin[pin].channel].freq;
  uint8_t bits = lpin[pin].own ? lpin[pin].bits : chan[lpin[pin].channel].bits;
  uint32_t duty = lpin[pin].own ? lpin[pin].duty : chan[lpin[pin].channel].duty;
  uint32_t top = (1u << bits) - 1;
  foct_pwm(pin, freq, duty >= top ? 1.0 : (double)duty / top);
}
double ledcSetup(uint8_t c, double freq, uint8_t bits) { if (c < 16) { chan[c].freq = freq; chan[c].bits = bits ? bits : 8; } return freq; }
void ledcAttachPin(uint8_t pin, uint8_t c) { if (pin < 40 && c < 16) { lpin[pin].channel = c; lpin[pin].own = false; lpin[pin].att = true; chan[c].pins |= 1; ledcApply(pin); } }
void ledcDetachPin(uint8_t pin) { if (pin < 40) { lpin[pin].channel = -1; lpin[pin].own = false; lpin[pin].att = false; foct_pwm(pin, 0, 0); } }
bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t bits) { if (pin >= 40) return false; lpin[pin].own = true; lpin[pin].att = true; lpin[pin].channel = -1; lpin[pin].freq = freq; lpin[pin].bits = bits ? bits : 8; lpin[pin].duty = 0; ledcApply(pin); return true; }
bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t bits, uint8_t c) { ledcSetup(c, freq, bits); ledcAttachPin(pin, c); return true; }
bool ledcDetach(uint8_t pin) { ledcDetachPin(pin); return true; }
void ledcWrite(uint8_t x, uint32_t duty) {
  bool done = false;
  if (x < 16 && chan[x].pins) { chan[x].duty = duty; for (int p = 0; p < 40; p++) if (lpin[p].att && !lpin[p].own && lpin[p].channel == x) { ledcApply(p); done = true; } }
  if (!done && x < 40 && lpin[x].own) { lpin[x].duty = duty; ledcApply(x); }
}
double ledcWriteTone(uint8_t x, double freq) {
  if (x < 16 && chan[x].pins) { for (int p = 0; p < 40; p++) if (lpin[p].att && !lpin[p].own && lpin[p].channel == x) foct_pwm(p, freq, freq > 0 ? 0.5 : 0); }
  else if (x < 40) foct_pwm(x, freq, freq > 0 ? 0.5 : 0);
  return freq;
}
uint32_t ledcRead(uint8_t x) { if (x < 16 && chan[x].pins) return chan[x].duty; return x < 40 ? lpin[x].duty : 0; }
void dacWrite(uint8_t pin, uint8_t value) { foct_pwm(pin, 100000, value / 255.0); }
uint16_t touchRead(uint8_t pin) { return foct_touch_read(pin); }
void tone(uint8_t pin, unsigned int f, unsigned long duration) {
  foct_pwm(pin, f, f ? 0.5 : 0);
  if (duration) { delay(duration); foct_pwm(pin, 0, 0); }
}
void noTone(uint8_t pin) { foct_pwm(pin, 0, 0); }
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) { return foct_pulse_in(pin, state ? 1 : 0, timeout); }
unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout) { return foct_pulse_in(pin, state ? 1 : 0, timeout); }
void shiftOut(uint8_t data, uint8_t clock, uint8_t order, uint8_t val) {
  for (int i = 0; i < 8; i++) {
    digitalWrite(data, order == LSBFIRST ? (val >> i) & 1 : (val >> (7 - i)) & 1);
    digitalWrite(clock, HIGH);
    digitalWrite(clock, LOW);
  }
}
uint8_t shiftIn(uint8_t data, uint8_t clock, uint8_t order) {
  uint8_t v = 0;
  for (int i = 0; i < 8; i++) {
    digitalWrite(clock, HIGH);
    if (order == LSBFIRST) v |= digitalRead(data) << i; else v |= digitalRead(data) << (7 - i);
    digitalWrite(clock, LOW);
  }
  return v;
}

// interrupts: the lab calls foct_isr(n) at each edge it was asked about
static void (*isrFn[40])(void);
static void (*isrArgFn[40])(void *);
static void *isrArg[40];
// (inside one, nothing may wait: millis() and delayMicroseconds() use the lab's calls that never do)
static volatile int isrDepth = 0;
extern "C" __attribute__((export_name("foct_isr"))) void foct_isr(int n) {
  if (n < 0 || n >= 40) return;
  isrDepth++;
  if (isrFn[n]) isrFn[n]();
  else if (isrArgFn[n]) isrArgFn[n](isrArg[n]);
  isrDepth--;
}
static int isrMode(int mode) { return mode == RISING ? 3 : mode == FALLING ? 2 : 1; }
void attachInterrupt(uint8_t pin, void (*fn)(void), int mode) { if (pin < 40) { isrFn[pin] = fn; isrArgFn[pin] = nullptr; foct_attach_isr(pin, isrMode(mode), pin); } }
void attachInterruptArg(uint8_t pin, void (*fn)(void *), void *arg, int mode) { if (pin < 40) { isrFn[pin] = nullptr; isrArgFn[pin] = fn; isrArg[pin] = arg; foct_attach_isr(pin, isrMode(mode), pin); } }
void detachInterrupt(uint8_t pin) { if (pin < 40) { isrFn[pin] = nullptr; isrArgFn[pin] = nullptr; foct_detach_isr(pin); } }

void delay(uint32_t ms) { if (isrDepth) foct_note("delay() does not wait inside an interrupt's function: keep it short (set a flag, and act on it in loop())."); else foct_delay(ms); }
void delayMicroseconds(uint32_t us) { if (isrDepth) foct_delay_us_now(us); else foct_delay_us(us); }
unsigned long millis(void) { return isrDepth ? foct_millis_now() : foct_millis(); }
unsigned long micros(void) { return foct_micros(); }
void yield(void) { if (!isrDepth) foct_yield(); }
static unsigned long seed = 0;
long random(long max) { if (max <= 0) return 0; return (long)(foct_random() % (unsigned long)max); }
long random(long min, long max) { if (min >= max) return min; return min + random(max - min); }
void randomSeed(unsigned long s) { seed = s; }
long map(long x, long a, long b, long c, long d) { if (b == a) return c; return (x - a) * (d - c) / (b - a) + c; }
uint32_t esp_random(void) { return foct_random(); }
void esp_restart(void) { foct_restart(); }
uint16_t makeWord(uint16_t w) { return w; }
uint16_t makeWord(uint8_t h, uint8_t l) { return (h << 8) | l; }

int main() {
  setup();
  for (;;) {
    loop();
    foct_yield();
  }
}
