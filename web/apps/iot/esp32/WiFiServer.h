// FoCT Virtual Labs - IoT Lab: a TCP server on the board (the lab's Web page view connects to it).
#ifndef FOCT_WIFISERVER_H
#define FOCT_WIFISERVER_H
#include "WiFiClient.h"

class WiFiServer {
 public:
  explicit WiFiServer(uint16_t port = 80, uint8_t max = 4) : _port(port) { (void)max; }
  void begin(uint16_t port = 0) { if (port) _port = port; foct_tcp_listen(_port); _on = true; }
  void end() { foct_tcp_unlisten(_port); _on = false; }
  void close() { end(); }
  void stop() { end(); }
  WiFiClient available() { return WiFiClient(_on ? foct_tcp_accept(_port) : -1); }
  WiFiClient accept() { return available(); }
  bool hasClient() { return false; }
  void setNoDelay(bool) {}
  operator bool() { return _on; }
 private:
  uint16_t _port;
  bool _on = false;
};
#endif
