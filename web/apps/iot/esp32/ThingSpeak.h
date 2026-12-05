// FoCT Virtual Labs - IoT Lab: ThingSpeak's Arduino library (its functions; written for the lab, MIT). The lab cloud
// answers for api.thingspeak.com, so channel numbers and keys are the lab's channels.
#ifndef FOCT_THINGSPEAK_H
#define FOCT_THINGSPEAK_H
#include "Arduino.h"
#include "WiFiClient.h"

#define TS_OK_SUCCESS 200
#define TS_ERR_BADAPIKEY 400
#define TS_ERR_BADURL 404
#define TS_ERR_OUT_OF_RANGE (-101)
#define TS_ERR_INVALID_FIELD_NUM (-201)
#define TS_ERR_SETFIELD_NOT_CALLED (-210)
#define TS_ERR_CONNECT_FAILED (-301)
#define TS_ERR_UNEXPECTED_FAIL (-302)
#define TS_ERR_BAD_RESPONSE (-303)
#define TS_ERR_TIMEOUT (-304)
#define TS_ERR_NOT_INSERTED (-401)

class ThingSpeakClass {
 public:
  bool begin(Client &c) { (void)c; return true; }
  int setField(unsigned int f, const String &v) { if (f < 1 || f > 8) return TS_ERR_INVALID_FIELD_NUM; _f[f - 1] = v; return TS_OK_SUCCESS; }
  int setField(unsigned int f, const char *v) { return setField(f, String(v)); }
  int setField(unsigned int f, int v) { return setField(f, String(v)); }
  int setField(unsigned int f, long v) { return setField(f, String(v)); }
  int setField(unsigned int f, unsigned int v) { return setField(f, String(v)); }
  int setField(unsigned int f, unsigned long v) { return setField(f, String(v)); }
  int setField(unsigned int f, float v) { return setField(f, String(v, 5)); }
  int setField(unsigned int f, double v) { return setField(f, String(v, 5)); }
  int setStatus(const String &s) { _status = s; return TS_OK_SUCCESS; }
  int writeField(unsigned long ch, unsigned int f, const String &v, const char *key) { clear(); int r = setField(f, v); return r == TS_OK_SUCCESS ? writeFields(ch, key) : r; }
  int writeField(unsigned long ch, unsigned int f, const char *v, const char *key) { return writeField(ch, f, String(v), key); }
  int writeField(unsigned long ch, unsigned int f, int v, const char *key) { return writeField(ch, f, String(v), key); }
  int writeField(unsigned long ch, unsigned int f, long v, const char *key) { return writeField(ch, f, String(v), key); }
  int writeField(unsigned long ch, unsigned int f, float v, const char *key) { return writeField(ch, f, String(v, 5), key); }
  int writeField(unsigned long ch, unsigned int f, double v, const char *key) { return writeField(ch, f, String(v, 5), key); }
  int writeFields(unsigned long ch, const char *key) {
    (void)ch;
    String url = String("http://api.thingspeak.com/update?api_key=") + key;
    bool any = _status.length() > 0;
    for (int i = 0; i < 8; i++) if (_f[i].length()) { url += String("&field") + (i + 1) + "=" + _f[i]; any = true; }
    if (_status.length()) url += String("&status=") + _status;
    clear();
    if (!any) return TS_ERR_SETFIELD_NOT_CALLED;
    int code = foct_http_request("GET", url.c_str(), "", "", 0);
    if (code < 0) return TS_ERR_CONNECT_FAILED;
    char b[24] = {0};
    foct_http_body(b, sizeof b);
    return code == 200 ? (atol(b) > 0 ? TS_OK_SUCCESS : TS_ERR_NOT_INSERTED) : code;
  }
  String readStringField(unsigned long ch, unsigned int f, const char *readKey = nullptr) {
    (void)readKey;
    String url = String("http://api.thingspeak.com/channels/") + ch + "/fields/" + f + "/last.txt";
    int code = foct_http_request("GET", url.c_str(), "", "", 0);
    _last = code < 0 ? TS_ERR_CONNECT_FAILED : code == 200 ? TS_OK_SUCCESS : code;
    if (code != 200) return String();
    int len = foct_http_body(nullptr, 0);
    char *b = (char *)malloc(len + 1);
    if (!b) return String();
    foct_http_body(b, len + 1); b[len] = 0;
    String s(b); free(b);
    return s;
  }
  float readFloatField(unsigned long ch, unsigned int f, const char *k = nullptr) { return readStringField(ch, f, k).toFloat(); }
  long readLongField(unsigned long ch, unsigned int f, const char *k = nullptr) { return readStringField(ch, f, k).toInt(); }
  int readIntField(unsigned long ch, unsigned int f, const char *k = nullptr) { return (int)readStringField(ch, f, k).toInt(); }
  int getLastReadStatus() { return _last; }
 private:
  String _f[8], _status;
  int _last = 0;
  void clear() { for (int i = 0; i < 8; i++) _f[i] = ""; _status = ""; }
};
extern ThingSpeakClass ThingSpeak;
#endif
