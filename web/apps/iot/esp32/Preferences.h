// FoCT Virtual Labs - IoT Lab: Preferences (keys and values kept by the board) over the lab's EEPROM, simply.
#ifndef FOCT_PREFERENCES_H
#define FOCT_PREFERENCES_H
#include "Arduino.h"
class Preferences {
 public:
  bool begin(const char *, bool = false) { return true; }
  void end() {}
  bool clear() { for (int i = 0; i < 16; i++) _k[i] = ""; return true; }
  size_t putInt(const char *k, int32_t v) { set(k, String(v)); return 4; }
  int32_t getInt(const char *k, int32_t d = 0) { int i = find(k); return i < 0 ? d : _v[i].toInt(); }
  size_t putUInt(const char *k, uint32_t v) { set(k, String(v)); return 4; }
  uint32_t getUInt(const char *k, uint32_t d = 0) { int i = find(k); return i < 0 ? d : (uint32_t)_v[i].toInt(); }
  size_t putFloat(const char *k, float v) { set(k, String(v, 6)); return 4; }
  float getFloat(const char *k, float d = 0) { int i = find(k); return i < 0 ? d : _v[i].toFloat(); }
  size_t putBool(const char *k, bool v) { set(k, v ? "1" : "0"); return 1; }
  bool getBool(const char *k, bool d = false) { int i = find(k); return i < 0 ? d : _v[i] == "1"; }
  size_t putString(const char *k, const String &v) { set(k, v); return v.length(); }
  String getString(const char *k, const String &d = String()) { int i = find(k); return i < 0 ? d : _v[i]; }
  bool isKey(const char *k) { return find(k) >= 0; }
  bool remove(const char *k) { int i = find(k); if (i >= 0) _k[i] = ""; return i >= 0; }
 private:
  String _k[16], _v[16];
  int find(const char *k) { for (int i = 0; i < 16; i++) if (_k[i] == k) return i; return -1; }
  void set(const char *k, const String &v) { int i = find(k); if (i < 0) for (i = 0; i < 16 && _k[i].length(); i++) {} if (i < 16) { _k[i] = k; _v[i] = v; } }
};
#endif
