// FoCT Virtual Labs - IoT Lab: HTTPClient (Arduino-ESP32's), for HTTP requests to the lab cloud.
#ifndef FOCT_HTTPCLIENT_H
#define FOCT_HTTPCLIENT_H
#include "Arduino.h"
#include "WiFiClient.h"

#define HTTPC_ERROR_CONNECTION_REFUSED (-1)
#define HTTPC_ERROR_SEND_HEADER_FAILED (-2)
#define HTTPC_ERROR_SEND_PAYLOAD_FAILED (-3)
#define HTTPC_ERROR_NOT_CONNECTED (-4)
#define HTTPC_ERROR_CONNECTION_LOST (-5)
#define HTTPC_ERROR_NO_HTTP_SERVER (-7)
#define HTTPC_ERROR_READ_TIMEOUT (-11)
enum t_http_codes { HTTP_CODE_OK = 200, HTTP_CODE_CREATED = 201, HTTP_CODE_NO_CONTENT = 204, HTTP_CODE_MOVED_PERMANENTLY = 301,
  HTTP_CODE_FOUND = 302, HTTP_CODE_BAD_REQUEST = 400, HTTP_CODE_UNAUTHORIZED = 401, HTTP_CODE_FORBIDDEN = 403,
  HTTP_CODE_NOT_FOUND = 404, HTTP_CODE_INTERNAL_SERVER_ERROR = 500 };

class HTTPClient {
 public:
  bool begin(const String &url) { _url = url; _headers = ""; _code = 0; return true; }
  bool begin(const char *url) { return begin(String(url)); }
  bool begin(WiFiClient &c, const String &url) { (void)c; return begin(url); }
  bool begin(WiFiClient &c, const char *url) { (void)c; return begin(String(url)); }
  bool begin(const String &host, uint16_t port, const String &uri, bool https = false) { return begin(String(https ? "https://" : "http://") + host + ":" + String((unsigned)port) + uri); }
  bool begin(WiFiClient &c, const String &host, uint16_t port, const String &uri, bool https = false) { (void)c; return begin(host, port, uri, https); }
  void end() {}
  void addHeader(const String &name, const String &value, bool = false, bool = true) { _headers += name + ": " + value + "\r\n"; }
  void setAuthorization(const char *, const char *) {}
  void setTimeout(uint16_t) {}
  void setConnectTimeout(int32_t) {}
  void setReuse(bool) {}
  void setUserAgent(const String &) {}
  void useHTTP10(bool) {}
  void setFollowRedirects(int) {}
  int GET() { return sendRequest("GET", (const uint8_t *)"", 0); }
  int POST(const String &body) { return sendRequest("POST", (const uint8_t *)body.c_str(), body.length()); }
  int POST(const uint8_t *body, size_t n) { return sendRequest("POST", body, n); }
  int PUT(const String &body) { return sendRequest("PUT", (const uint8_t *)body.c_str(), body.length()); }
  int PATCH(const String &body) { return sendRequest("PATCH", (const uint8_t *)body.c_str(), body.length()); }
  int sendRequest(const char *method, const String &body) { return sendRequest(method, (const uint8_t *)body.c_str(), body.length()); }
  int sendRequest(const char *method, const uint8_t *body, size_t n) {
    _code = foct_http_request(method, _url.c_str(), _headers.c_str(), (const char *)body, n);
    int len = foct_http_body(nullptr, 0);
    _body = "";
    if (len > 0) { char *b = (char *)malloc(len + 1); if (b) { foct_http_body(b, len + 1); b[len] = 0; _body = b; free(b); } }
    return _code;
  }
  String getString() { return _body; }
  int getSize() { return _body.length(); }
  bool connected() { return false; }
  static String errorToString(int e) {
    switch (e) {
      case HTTPC_ERROR_CONNECTION_REFUSED: return "connection refused";
      case HTTPC_ERROR_NOT_CONNECTED: return "not connected";
      case HTTPC_ERROR_CONNECTION_LOST: return "connection lost";
      case HTTPC_ERROR_READ_TIMEOUT: return "read Timeout";
      default: return String("error ") + e;
    }
  }
 private:
  String _url, _headers, _body;
  int _code = 0;
};
#endif
