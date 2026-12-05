// FoCT Virtual Labs - IoT Lab: a NodeMCU (ESP8266) sketch on the lab's ESP32. The Wi-Fi functions are the same; the
// NodeMCU's pin names D0-D8 are its GPIO numbers (D1 is GPIO5, D2 GPIO4 ...): wire the parts to those on the ESP32.
#ifndef FOCT_ESP8266WIFI_H
#define FOCT_ESP8266WIFI_H
#include "WiFi.h"
#define ESP8266
#ifndef D0
static const uint8_t D0 = 16, D1 = 5, D2 = 4, D3 = 0, D4 = 2, D5 = 14, D6 = 12, D7 = 13, D8 = 15;
#endif
#endif
