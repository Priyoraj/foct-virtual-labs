// FoCT Virtual Labs - IoT Lab: WebServer (Arduino-ESP32's), a web server on the board. The lab's Web page view visits it.
#ifndef FOCT_WEBSERVER_H
#define FOCT_WEBSERVER_H
#include "Arduino.h"
#include "WiFiServer.h"

enum HTTPMethod { HTTP_ANY = 0, HTTP_GET = 1, HTTP_HEAD = 2, HTTP_POST = 3, HTTP_PUT = 4, HTTP_PATCH = 5, HTTP_DELETE = 6, HTTP_OPTIONS = 7 };
#define CONTENT_LENGTH_UNKNOWN ((size_t)-1)

class WebServer {
 public:
  typedef foct::Func<void(void)> THandlerFunction;
  explicit WebServer(int port = 80) : _server(port) {}
  void begin() { _server.begin(); }
  void begin(uint16_t port) { _server.begin(port); }
  void stop() { _server.end(); }
  void close() { stop(); }
  void on(const String &uri, THandlerFunction fn) { on(uri, HTTP_ANY, fn); }
  void on(const String &uri, HTTPMethod m, THandlerFunction fn) { if (_n < 24) { _routes[_n].uri = uri; _routes[_n].method = m; _routes[_n].fn = fn; _n++; } }
  void onNotFound(THandlerFunction fn) { _notFound = fn; }
  void handleClient();
  String uri() { return _uri; }
  HTTPMethod method() { return _method; }
  String arg(const String &name);
  String arg(int i) { return i >= 0 && i < _argc ? _argv[i] : String(); }
  String argName(int i) { return i >= 0 && i < _argc ? _argn[i] : String(); }
  int args() { return _argc; }
  bool hasArg(const String &name);
  String header(const String &name) { (void)name; return String(); }
  bool hasHeader(const String &) { return false; }
  String hostHeader() { return WiFiClass_ip(); }
  WiFiClient &client() { return _client; }
  void sendHeader(const String &name, const String &value, bool first = false) { (void)first; _extra += name + ": " + value + "\r\n"; }
  void setContentLength(size_t n) { _length = n; }
  void send(int code, const char *type = nullptr, const String &content = String(""));
  void send(int code, const String &type, const String &content) { send(code, type.c_str(), content); }
  void send(int code, const char *type, const char *content) { send(code, type, String(content)); }
  void send_P(int code, PGM_P type, PGM_P content) { send(code, type, String(content)); }
  void sendContent(const String &s) { if (_client) _client.print(s); }
  bool authenticate(const char *, const char *) { return true; }
  void requestAuthentication() {}
 private:
  static String WiFiClass_ip();
  WiFiServer _server;
  WiFiClient _client;
  struct Route { String uri; HTTPMethod method = HTTP_ANY; THandlerFunction fn; } _routes[24];
  int _n = 0, _argc = 0;
  THandlerFunction _notFound;
  String _uri, _argn[16], _argv[16], _extra;
  HTTPMethod _method = HTTP_GET;
  size_t _length = CONTENT_LENGTH_UNKNOWN;
  bool _sent = false;
  void parseArgs(const String &q);
};
#endif
