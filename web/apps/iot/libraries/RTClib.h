// FoCT Virtual Labs - IoT Lab: RTClib, written for the lab after Adafruit's RTClib (its DateTime, TimeSpan, RTC_DS3231,
// RTC_DS1307 and RTC_Millis; MIT). The clock chips are on the I2C bus at 0x68, their time in BCD registers 0x00-0x06.
#ifndef FOCT_RTCLIB_H
#define FOCT_RTCLIB_H
#include <Arduino.h>
#include <Wire.h>

#define SECONDS_PER_DAY 86400L
#define SECONDS_FROM_1970_TO_2000 946684800UL
#define DS1307_ADDRESS 0x68
#define DS3231_ADDRESS 0x68

class TimeSpan {
 public:
  TimeSpan(int32_t seconds = 0) : _s(seconds) {}
  TimeSpan(int16_t days, int8_t hours, int8_t minutes, int8_t seconds) : _s((int32_t)days * 86400L + (int32_t)hours * 3600 + (int32_t)minutes * 60 + seconds) {}
  int16_t days() const { return _s / 86400L; }
  int8_t hours() const { return _s / 3600 % 24; }
  int8_t minutes() const { return _s / 60 % 60; }
  int8_t seconds() const { return _s % 60; }
  int32_t totalseconds() const { return _s; }
  TimeSpan operator+(const TimeSpan &r) const { return TimeSpan(_s + r._s); }
  TimeSpan operator-(const TimeSpan &r) const { return TimeSpan(_s - r._s); }
 private:
  int32_t _s;
};

enum timestampOpt { TIMESTAMP_FULL, TIMESTAMP_TIME, TIMESTAMP_DATE };

class DateTime {
 public:
  DateTime(uint32_t t = SECONDS_FROM_1970_TO_2000) { setUnix(t); }
  DateTime(uint16_t year, uint8_t month, uint8_t day, uint8_t hour = 0, uint8_t min = 0, uint8_t sec = 0)
      : yOff(year >= 2000 ? year - 2000 : year), m(month), d(day), hh(hour), mm(min), ss(sec) {}
  DateTime(const char *date, const char *time) { parse(date, time); }
  DateTime(const __FlashStringHelper *date, const __FlashStringHelper *time) {
    char a[12], b[9];
    memcpy_P(a, (const char *)date, 11); a[11] = 0;
    memcpy_P(b, (const char *)time, 8); b[8] = 0;
    parse(a, b);
  }
  /** "2026-12-04T15:30:00" (ISO 8601), or "2026-12-04 15:30:00" */
  DateTime(const char *iso8601) {
    yOff = num(iso8601, 4) - 2000; m = num(iso8601 + 5, 2); d = num(iso8601 + 8, 2);
    hh = num(iso8601 + 11, 2); mm = num(iso8601 + 14, 2); ss = num(iso8601 + 17, 2);
  }
  bool isValid() const {
    if (yOff >= 100 || m < 1 || m > 12 || d < 1 || d > daysIn(m, yOff) || hh > 23 || mm > 59 || ss > 59) return false;
    return true;
  }
  uint16_t year() const { return 2000U + yOff; }
  uint8_t month() const { return m; }
  uint8_t day() const { return d; }
  uint8_t hour() const { return hh; }
  uint8_t twelveHour() const { return hh % 12 == 0 ? 12 : hh % 12; }
  uint8_t isPM() const { return hh >= 12; }
  uint8_t minute() const { return mm; }
  uint8_t second() const { return ss; }
  /** 0 = Sunday ... 6 = Saturday */
  uint8_t dayOfTheWeek() const { return (days() + 6) % 7; }
  uint32_t secondstime() const { return (uint32_t)days() * 86400UL + hh * 3600UL + mm * 60UL + ss; }
  uint32_t unixtime() const { return secondstime() + SECONDS_FROM_1970_TO_2000; }
  DateTime operator+(const TimeSpan &s) const { return DateTime(unixtime() + s.totalseconds()); }
  DateTime operator-(const TimeSpan &s) const { return DateTime(unixtime() - s.totalseconds()); }
  TimeSpan operator-(const DateTime &r) const { return TimeSpan((int32_t)(unixtime() - r.unixtime())); }
  bool operator<(const DateTime &r) const { return unixtime() < r.unixtime(); }
  bool operator>(const DateTime &r) const { return r < *this; }
  bool operator<=(const DateTime &r) const { return !(r < *this); }
  bool operator>=(const DateTime &r) const { return !(*this < r); }
  bool operator==(const DateTime &r) const { return unixtime() == r.unixtime(); }
  bool operator!=(const DateTime &r) const { return !(*this == r); }
  /** buffer holds a format: YYYY YY MM MMM DD DDD hh mm ss AP ap; it is filled in place. */
  char *toString(char *buf) const {
    static const char *const MON[] = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
    static const char *const DAY[] = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
    for (size_t i = 0; buf[i]; i++) {
      char *p = buf + i;
      if (p[0] == 'h' && p[1] == 'h') { two(p, hh); i++; }
      else if (p[0] == 'm' && p[1] == 'm') { two(p, mm); i++; }
      else if (p[0] == 's' && p[1] == 's') { two(p, ss); i++; }
      else if (p[0] == 'D' && p[1] == 'D' && p[2] == 'D') { memcpy(p, DAY[dayOfTheWeek()], 3); i += 2; }
      else if (p[0] == 'D' && p[1] == 'D') { two(p, d); i++; }
      else if (p[0] == 'M' && p[1] == 'M' && p[2] == 'M') { memcpy(p, MON[(m + 11) % 12], 3); i += 2; }
      else if (p[0] == 'M' && p[1] == 'M') { two(p, m); i++; }
      else if (p[0] == 'Y' && p[1] == 'Y' && p[2] == 'Y' && p[3] == 'Y') { p[0] = '2'; p[1] = '0'; two(p + 2, yOff % 100); i += 3; }
      else if (p[0] == 'Y' && p[1] == 'Y') { two(p, yOff % 100); i++; }
      else if ((p[0] == 'A' || p[0] == 'a') && (p[1] == 'P' || p[1] == 'p')) { p[0] = hh >= 12 ? (p[0] == 'A' ? 'P' : 'p') : p[0]; p[1] = p[1] == 'P' ? 'M' : 'm'; i++; }
    }
    return buf;
  }
  String timestamp(timestampOpt opt = TIMESTAMP_FULL) const {
    char b[20];
    if (opt == TIMESTAMP_TIME) { strcpy(b, "hh:mm:ss"); return String(toString(b)); }
    if (opt == TIMESTAMP_DATE) { strcpy(b, "YYYY-MM-DD"); return String(toString(b)); }
    strcpy(b, "YYYY-MM-DDThh:mm:ss");
    return String(toString(b));
  }

 protected:
  uint8_t yOff = 0, m = 1, d = 1, hh = 0, mm = 0, ss = 0;
  static bool leap(uint8_t y) { return (y % 4) == 0; }
  static uint8_t daysIn(uint8_t month, uint8_t y) { static const uint8_t n[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31}; return month == 2 && leap(y) ? 29 : n[(month + 11) % 12]; }
  uint16_t days() const {
    uint16_t n = d;
    for (uint8_t i = 1; i < m; i++) n += daysIn(i, yOff);
    return n + 365 * yOff + (yOff + 3) / 4 - 1;
  }
  void setUnix(uint32_t t) {
    t -= SECONDS_FROM_1970_TO_2000;
    ss = t % 60; t /= 60; mm = t % 60; t /= 60; hh = t % 24;
    uint16_t days = t / 24;
    for (yOff = 0;; yOff++) { uint16_t y = leap(yOff) ? 366 : 365; if (days < y) break; days -= y; }
    for (m = 1;; m++) { uint8_t n = daysIn(m, yOff); if (days < n) break; days -= n; }
    d = days + 1;
  }
  static uint8_t num(const char *p, int n) { int v = 0; while (n--) { v = v * 10 + (*p >= '0' && *p <= '9' ? *p - '0' : 0); p++; } return v; }
  static void two(char *p, uint8_t v) { p[0] = '0' + v / 10 % 10; p[1] = '0' + v % 10; }
  /** __DATE__ "Dec  4 2026" and __TIME__ "15:30:00" */
  void parse(const char *date, const char *time) {
    yOff = num(date + 9, 2);
    static const char MON[] = "JanFebMarAprMayJunJulAugSepOctNovDec";
    m = 1;
    for (uint8_t i = 0; i < 12; i++) if (date[0] == MON[3 * i] && date[1] == MON[3 * i + 1] && date[2] == MON[3 * i + 2]) m = i + 1;
    d = num(date + 4, 2);
    hh = num(time, 2); mm = num(time + 3, 2); ss = num(time + 6, 2);
  }
};

/** The registers of a DS3231 / DS1307, over Wire. */
class RTC_I2C {
 protected:
  TwoWire *_w = &Wire;
  static uint8_t bcd2bin(uint8_t v) { return v - 6 * (v >> 4); }
  static uint8_t bin2bcd(uint8_t v) { return v + 6 * (v / 10); }
  bool probe() { _w->beginTransmission(0x68); return _w->endTransmission() == 0; }
  uint8_t readReg(uint8_t r) { _w->beginTransmission(0x68); _w->write(r); _w->endTransmission(); _w->requestFrom((uint8_t)0x68, (uint8_t)1); return _w->read(); }
  void writeReg(uint8_t r, uint8_t v) { _w->beginTransmission(0x68); _w->write(r); _w->write(v); _w->endTransmission(); }
  DateTime readTime() {
    _w->beginTransmission(0x68); _w->write((uint8_t)0); _w->endTransmission();
    _w->requestFrom((uint8_t)0x68, (uint8_t)7);
    uint8_t s = bcd2bin(_w->read() & 0x7F), mi = bcd2bin(_w->read()), hr = _w->read();
    _w->read();
    uint8_t d = bcd2bin(_w->read()), mo = bcd2bin(_w->read() & 0x7F), y = bcd2bin(_w->read());
    uint8_t h = hr & 0x40 ? bcd2bin(hr & 0x1F) % 12 + (hr & 0x20 ? 12 : 0) : bcd2bin(hr & 0x3F);
    return DateTime(2000 + y, mo, d, h, mi, s);
  }
  void writeTime(const DateTime &dt, uint8_t secFlags) {
    _w->beginTransmission(0x68);
    _w->write((uint8_t)0);
    _w->write(bin2bcd(dt.second()) | secFlags);
    _w->write(bin2bcd(dt.minute()));
    _w->write(bin2bcd(dt.hour()));
    _w->write(dt.dayOfTheWeek() == 0 ? 7 : dt.dayOfTheWeek());
    _w->write(bin2bcd(dt.day()));
    _w->write(bin2bcd(dt.month()));
    _w->write(bin2bcd(dt.year() - 2000));
    _w->endTransmission();
  }
};

class RTC_DS3231 : public RTC_I2C {
 public:
  bool begin(TwoWire *w = &Wire) { _w = w; _w->begin(); return probe(); }
  void adjust(const DateTime &dt) {
    writeTime(dt, 0);
    writeReg(0x0F, readReg(0x0F) & ~0x80);          // clear OSF: the clock is set now
  }
  bool lostPower() { return readReg(0x0F) >> 7; }
  DateTime now() { return readTime(); }
  float getTemperature() {
    _w->beginTransmission(0x68); _w->write((uint8_t)0x11); _w->endTransmission();
    _w->requestFrom((uint8_t)0x68, (uint8_t)2);
    int8_t msb = (int8_t)_w->read();
    uint8_t lsb = _w->read();
    return msb + (lsb >> 6) * 0.25f;
  }
  void disable32K() { writeReg(0x0F, readReg(0x0F) & ~0x08); }
  void enable32K() { writeReg(0x0F, readReg(0x0F) | 0x08); }
  bool isEnabled32K() { return (readReg(0x0F) >> 3) & 1; }
};

class RTC_DS1307 : public RTC_I2C {
 public:
  bool begin(TwoWire *w = &Wire) { _w = w; _w->begin(); return probe(); }
  void adjust(const DateTime &dt) { writeTime(dt, 0); }
  uint8_t isrunning() { return !(readReg(0) >> 7); }
  DateTime now() { return readTime(); }
  uint8_t readnvram(uint8_t address) { return readReg(8 + address); }
  void writenvram(uint8_t address, uint8_t data) { writeReg(8 + address, data); }
};

/** A clock kept by millis() (no chip). */
class RTC_Millis {
 public:
  void begin(const DateTime &dt) { adjust(dt); }
  void adjust(const DateTime &dt) { _t = dt.unixtime(); _ms = millis(); }
  DateTime now() { return DateTime(_t + (millis() - _ms) / 1000); }
 private:
  uint32_t _t = SECONDS_FROM_1970_TO_2000, _ms = 0;
};
#endif
