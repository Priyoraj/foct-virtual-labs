// FoCT Virtual Labs - IoT Lab: the lab's ESP32 network and device objects: WiFi, the WebServer's request handling,
// ThingSpeak, Wire, EEPROM and SPI (written for the lab, MIT).
#include "Arduino.h"
#include "WiFi.h"
#include "WebServer.h"
#include "ThingSpeak.h"
#include "Wire.h"
#include "EEPROM.h"
#include "SPI.h"

WiFiClass WiFi;
ThingSpeakClass ThingSpeak;
TwoWire Wire;
TwoWire Wire1;
EEPROMClass EEPROM;
SPIClass SPI;

String WebServer::WiFiClass_ip() { return WiFi.localIP().toString(); }

static int hexval(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
static String urldecode(const String &s) {
  String out;
  for (unsigned int i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '+') out += ' ';
    else if (c == '%' && i + 2 < s.length() && hexval(s[i + 1]) >= 0 && hexval(s[i + 2]) >= 0) { out += (char)(hexval(s[i + 1]) * 16 + hexval(s[i + 2])); i += 2; }
    else out += c;
  }
  return out;
}
void WebServer::parseArgs(const String &q) {
  unsigned int i = 0;
  while (i < q.length() && _argc < 16) {
    int amp = q.indexOf('&', i);
    String part = q.substring(i, amp < 0 ? q.length() : amp);
    i = amp < 0 ? q.length() : amp + 1;
    if (!part.length()) continue;
    int eq = part.indexOf('=');
    _argn[_argc] = urldecode(eq < 0 ? part : part.substring(0, eq));
    _argv[_argc] = urldecode(eq < 0 ? String() : part.substring(eq + 1));
    _argc++;
  }
}
String WebServer::arg(const String &name) {
  if (name == "plain") return _argc ? _argv[_argc - 1] : String();
  for (int i = 0; i < _argc; i++) if (_argn[i] == name) return _argv[i];
  return String();
}
bool WebServer::hasArg(const String &name) { for (int i = 0; i < _argc; i++) if (_argn[i] == name) return true; return false; }
void WebServer::send(int code, const char *type, const String &content) {
  if (!_client) return;
  const char *reason = code == 200 ? "OK" : code == 302 || code == 303 ? "Found" : code == 404 ? "Not Found" : code == 400 ? "Bad Request" : code == 500 ? "Internal Server Error" : "OK";
  String head = String("HTTP/1.1 ") + code + " " + reason + "\r\nContent-Type: " + (type && *type ? type : "text/html") +
                "\r\nContent-Length: " + content.length() + "\r\n" + _extra + "Connection: close\r\n\r\n";
  _client.print(head);
  _client.print(content);
  _sent = true;
  _extra = "";
}
void WebServer::handleClient() {
  WiFiClient c = _server.available();
  if (!c) return;
  String req;
  unsigned long t = millis();
  int headEnd = -1, need = 0;
  while (millis() - t < 2000) {
    while (c.available()) req += (char)c.read();
    if (headEnd < 0) {
      headEnd = req.indexOf("\r\n\r\n");
      if (headEnd >= 0) {
        String low = req.substring(0, headEnd);
        low.toLowerCase();
        int k = low.indexOf("content-length:");
        need = k >= 0 ? low.substring(k + 15).toInt() : 0;
      }
    }
    if (headEnd >= 0 && (int)req.length() >= headEnd + 4 + need) break;
    if (!c.connected()) break;
    delay(1);
  }
  int sp1 = req.indexOf(' '), sp2 = req.indexOf(' ', sp1 + 1);
  String m = req.substring(0, sp1), target = req.substring(sp1 + 1, sp2 < 0 ? req.indexOf('\r') : sp2);
  _method = m == "POST" ? HTTP_POST : m == "PUT" ? HTTP_PUT : m == "DELETE" ? HTTP_DELETE : m == "PATCH" ? HTTP_PATCH : m == "HEAD" ? HTTP_HEAD : m == "OPTIONS" ? HTTP_OPTIONS : HTTP_GET;
  int qm = target.indexOf('?');
  _uri = urldecode(qm < 0 ? target : target.substring(0, qm));
  _argc = 0;
  if (qm >= 0) parseArgs(target.substring(qm + 1));
  if (headEnd >= 0 && need > 0) {
    String body = req.substring(headEnd + 4, headEnd + 4 + need);
    if (body.indexOf('=') > 0 && body.indexOf('{') < 0) parseArgs(body);
    else if (_argc < 16) { _argn[_argc] = "plain"; _argv[_argc] = body; _argc++; }
  }
  _client = c;
  _sent = false;
  _extra = "";
  bool found = false;
  for (int i = 0; i < _n; i++) {
    if (_routes[i].uri == _uri && (_routes[i].method == HTTP_ANY || _routes[i].method == _method)) { _routes[i].fn(); found = true; break; }
  }
  if (!found) {
    if (_notFound) _notFound();
    else send(404, "text/plain", String("Not found: ") + _uri);
  }
  if (!_sent) send(200, "text/plain", "");
  c.stop();
  _client = WiFiClient();
}
