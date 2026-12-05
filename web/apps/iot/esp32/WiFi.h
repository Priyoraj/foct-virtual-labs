// FoCT Virtual Labs - IoT Lab: the ESP32's Wi-Fi (Arduino-ESP32's WiFi object). WiFi.begin() joins the lab's network,
// whatever its name; addresses are the lab's, and only the lab cloud answers (the lab has no internet).
#ifndef FOCT_WIFI_H
#define FOCT_WIFI_H
#include "Arduino.h"
#include "IPAddress.h"
#include "WiFiClient.h"
#include "WiFiServer.h"

typedef enum { WL_NO_SHIELD = 255, WL_IDLE_STATUS = 0, WL_NO_SSID_AVAIL = 1, WL_SCAN_COMPLETED = 2, WL_CONNECTED = 3,
               WL_CONNECT_FAILED = 4, WL_CONNECTION_LOST = 5, WL_DISCONNECTED = 6 } wl_status_t;
typedef enum { WIFI_OFF = 0, WIFI_STA = 1, WIFI_AP = 2, WIFI_AP_STA = 3 } wifi_mode_t;
#define WIFI_MODE_NULL WIFI_OFF
#define WIFI_MODE_STA WIFI_STA
#define WIFI_MODE_AP WIFI_AP
#define WIFI_MODE_APSTA WIFI_AP_STA
#define WIFI_AUTH_OPEN 0
#define WIFI_AUTH_WPA2_PSK 3

class WiFiClass {
 public:
  wl_status_t begin(const char *ssid, const char *pass = nullptr, int32_t channel = 0, const uint8_t *bssid = nullptr, bool connect = true) {
    (void)channel; (void)bssid; (void)connect; foct_wifi_begin(ssid ? ssid : "", pass ? pass : ""); return status();
  }
  wl_status_t begin(const String &ssid, const String &pass) { return begin(ssid.c_str(), pass.c_str()); }
  wl_status_t status() { return (wl_status_t)foct_wifi_status(); }
  bool isConnected() { return status() == WL_CONNECTED; }
  bool disconnect(bool wifioff = false, bool eraseap = false) { (void)wifioff; (void)eraseap; foct_wifi_disconnect(); return true; }
  bool reconnect() { return true; }
  void setAutoReconnect(bool) {}
  void setAutoConnect(bool) {}
  void persistent(bool) {}
  bool setSleep(bool) { return true; }
  bool mode(wifi_mode_t m) { _mode = m; return true; }
  wifi_mode_t getMode() { return _mode; }
  bool config(IPAddress, IPAddress, IPAddress, IPAddress = IPAddress(), IPAddress = IPAddress()) { return true; }
  bool setHostname(const char *h) { _host = h; return true; }
  const char *getHostname() { return _host.c_str(); }
  IPAddress localIP() { return IPAddress(foct_wifi_ip(0)); }
  IPAddress gatewayIP() { return IPAddress(foct_wifi_ip(1)); }
  IPAddress subnetMask() { return IPAddress(foct_wifi_ip(2)); }
  IPAddress dnsIP(uint8_t = 0) { return IPAddress(foct_wifi_ip(3)); }
  String macAddress() { return String("A0:B1:C2:D3:E4:F5"); }
  uint8_t *macAddress(uint8_t *mac) { const uint8_t m[6] = {0xA0, 0xB1, 0xC2, 0xD3, 0xE4, 0xF5}; memcpy(mac, m, 6); return mac; }
  int32_t RSSI() { return foct_wifi_rssi(); }
  String SSID() { char b[40]; foct_wifi_ssid(b, sizeof b); return String(b); }
  String SSID(uint8_t i) { char b[40]; foct_wifi_scan_ssid(i, b, sizeof b); return String(b); }
  int32_t RSSI(uint8_t i) { return foct_wifi_scan_rssi(i); }
  uint8_t encryptionType(uint8_t i) { return i == 0 ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN; }
  int16_t scanNetworks(bool async = false, bool hidden = false) { (void)async; (void)hidden; return foct_wifi_scan(); }
  void scanDelete() {}
  bool softAP(const char *ssid, const char *pass = nullptr, int channel = 1, int hidden = 0, int max = 4) { (void)channel; (void)hidden; (void)max; _mode = WIFI_AP; return foct_wifi_ap(ssid, pass ? pass : ""); }
  bool softAPConfig(IPAddress, IPAddress, IPAddress) { return true; }
  IPAddress softAPIP() { return IPAddress(foct_wifi_ip(4)); }
  uint8_t softAPgetStationNum() { return 1; }
  int hostByName(const char *host, IPAddress &ip) { (void)host; ip = IPAddress(192, 168, 1, 2); return 1; }
 private:
  wifi_mode_t _mode = WIFI_STA;
  String _host = "esp32";
};
extern WiFiClass WiFi;
#endif
