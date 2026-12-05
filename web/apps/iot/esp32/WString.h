// FoCT Virtual Labs - IoT Lab: Arduino's String class for the lab's ESP32 (written for the lab, MIT).
#ifndef FOCT_WSTRING_H
#define FOCT_WSTRING_H
#include <stdint.h>
#include <stddef.h>

class __FlashStringHelper;
class String {
 public:
  String(const char *s = "");
  String(const String &s);
  String(String &&s);
  explicit String(char c);
  explicit String(unsigned char v, unsigned char base = 10);
  explicit String(int v, unsigned char base = 10);
  explicit String(unsigned int v, unsigned char base = 10);
  explicit String(long v, unsigned char base = 10);
  explicit String(unsigned long v, unsigned char base = 10);
  explicit String(long long v, unsigned char base = 10);
  explicit String(unsigned long long v, unsigned char base = 10);
  explicit String(float v, unsigned int decimals = 2);
  explicit String(double v, unsigned int decimals = 2);
  ~String();
  String &operator=(const String &s);
  String &operator=(String &&s);
  String &operator=(const char *s);
  bool reserve(unsigned int n);
  unsigned int length() const { return len; }
  bool isEmpty() const { return len == 0; }
  const char *c_str() const { return buf ? buf : ""; }
  char *begin() { return buf; }
  char *end() { return buf + len; }

  bool concat(const String &s);
  bool concat(const char *s);
  bool concat(const char *s, unsigned int n);
  bool concat(char c);
  bool concat(unsigned char v);
  bool concat(int v);
  bool concat(unsigned int v);
  bool concat(long v);
  bool concat(unsigned long v);
  bool concat(long long v);
  bool concat(unsigned long long v);
  bool concat(float v);
  bool concat(double v);
  template <typename T> String &operator+=(const T &v) { concat(v); return *this; }
  String &operator+=(const char *s) { concat(s); return *this; }

  int compareTo(const String &s) const;
  bool equals(const String &s) const;
  bool equals(const char *s) const;
  bool equalsIgnoreCase(const String &s) const;
  bool operator==(const String &s) const { return equals(s); }
  bool operator==(const char *s) const { return equals(s); }
  bool operator!=(const String &s) const { return !equals(s); }
  bool operator!=(const char *s) const { return !equals(s); }
  bool operator<(const String &s) const { return compareTo(s) < 0; }
  bool operator>(const String &s) const { return compareTo(s) > 0; }
  bool operator<=(const String &s) const { return compareTo(s) <= 0; }
  bool operator>=(const String &s) const { return compareTo(s) >= 0; }
  bool startsWith(const String &s) const;
  bool startsWith(const String &s, unsigned int offset) const;
  bool endsWith(const String &s) const;

  char charAt(unsigned int i) const;
  void setCharAt(unsigned int i, char c);
  char operator[](unsigned int i) const;
  char &operator[](unsigned int i);
  void getBytes(unsigned char *out, unsigned int n, unsigned int index = 0) const;
  void toCharArray(char *out, unsigned int n, unsigned int index = 0) const { getBytes((unsigned char *)out, n, index); }

  int indexOf(char c) const;
  int indexOf(char c, unsigned int from) const;
  int indexOf(const String &s) const;
  int indexOf(const String &s, unsigned int from) const;
  int lastIndexOf(char c) const;
  int lastIndexOf(char c, unsigned int from) const;
  int lastIndexOf(const String &s) const;
  int lastIndexOf(const String &s, unsigned int from) const;
  String substring(unsigned int from) const;
  String substring(unsigned int from, unsigned int to) const;

  void replace(char a, char b);
  void replace(const String &a, const String &b);
  void remove(unsigned int index);
  void remove(unsigned int index, unsigned int count);
  void toLowerCase();
  void toUpperCase();
  void trim();

  long toInt() const;
  float toFloat() const;
  double toDouble() const;

 private:
  char *buf = nullptr;
  unsigned int len = 0, cap = 0;
  void set(const char *s, unsigned int n);
};

String operator+(const String &a, const String &b);
String operator+(const String &a, const char *b);
String operator+(const char *a, const String &b);
String operator+(const String &a, char b);
String operator+(char a, const String &b);
String operator+(const String &a, int b);
String operator+(const String &a, unsigned int b);
String operator+(const String &a, long b);
String operator+(const String &a, unsigned long b);
String operator+(const String &a, float b);
String operator+(const String &a, double b);
#endif
