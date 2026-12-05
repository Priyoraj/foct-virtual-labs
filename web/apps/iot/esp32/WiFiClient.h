// FoCT Virtual Labs - IoT Lab: a TCP connection over the lab's Wi-Fi (Arduino's Client / WiFiClient).
#ifndef FOCT_WIFICLIENT_H
#define FOCT_WIFICLIENT_H
#include "Arduino.h"

class Client : public Stream {
 public:
  virtual int connect(IPAddress ip, uint16_t port) = 0;
  virtual int connect(const char *host, uint16_t port) = 0;
  virtual void stop() = 0;
  virtual uint8_t connected() = 0;
  virtual operator bool() = 0;
  virtual int read(uint8_t *buf, size_t n) = 0;
  using Stream::read;
};

class WiFiClient : public Client {
 public:
  WiFiClient() {}
  explicit WiFiClient(int s) : _s(s) {}
  int connect(IPAddress ip, uint16_t port) override { return connect(ip.toString().c_str(), port); }
  int connect(const char *host, uint16_t port) override { stop(); _s = foct_tcp_connect(host, port); return _s >= 0; }
  int connect(const String &host, uint16_t port) { return connect(host.c_str(), port); }
  int connect(const char *host, uint16_t port, int32_t) { return connect(host, port); }
  size_t write(uint8_t c) override { return _s >= 0 ? foct_tcp_write(_s, &c, 1) : 0; }
  size_t write(const uint8_t *buf, size_t n) override { return _s >= 0 ? foct_tcp_write(_s, buf, n) : 0; }
  using Print::write;
  int available() override { return _s >= 0 ? foct_tcp_available(_s) : 0; }
  int read() override { uint8_t c; return _s >= 0 && foct_tcp_read(_s, &c, 1) == 1 ? c : -1; }
  int read(uint8_t *buf, size_t n) override { return _s >= 0 ? foct_tcp_read(_s, buf, n) : -1; }
  int peek() override { return _s >= 0 ? foct_tcp_peek(_s) : -1; }
  void flush() override {}
  void stop() override { if (_s >= 0) foct_tcp_stop(_s); _s = -1; }
  uint8_t connected() override { return _s >= 0 && foct_tcp_connected(_s); }
  operator bool() override { return connected(); }
  bool operator==(const WiFiClient &o) const { return _s == o._s; }
  IPAddress remoteIP() { return IPAddress(192, 168, 1, 2); }
  uint16_t remotePort() { return 50000; }
  IPAddress localIP() { return IPAddress(foct_wifi_ip(0)); }
  void setInsecure() {}
  void setCACert(const char *) {}
  void setNoDelay(bool) {}
  int fd() const { return _s; }
 private:
  int _s = -1;
};
typedef WiFiClient WiFiClientSecure;
#endif
