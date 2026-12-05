// FoCT Virtual Labs - IoT Lab: the ESP32's SPI bus (VSPI: SCK 18, MISO 19, MOSI 23, SS 5).
#ifndef FOCT_SPI_H
#define FOCT_SPI_H
#include "Arduino.h"
#define SPI_MODE0 0
#define SPI_MODE1 1
#define SPI_MODE2 2
#define SPI_MODE3 3
class SPISettings {
 public:
  SPISettings(uint32_t = 1000000, uint8_t = MSBFIRST, uint8_t = SPI_MODE0) {}
};
class SPIClass {
 public:
  void begin(int8_t = -1, int8_t = -1, int8_t = -1, int8_t = -1) {}
  void end() {}
  void beginTransaction(SPISettings) {}
  void endTransaction() {}
  void setFrequency(uint32_t) {}
  void setDataMode(uint8_t) {}
  void setBitOrder(uint8_t) {}
  uint8_t transfer(uint8_t v) { return (uint8_t)foct_spi_transfer(v); }
  uint16_t transfer16(uint16_t v) { return (transfer(v >> 8) << 8) | transfer(v & 255); }
  void transfer(void *buf, size_t n) { uint8_t *p = (uint8_t *)buf; while (n--) { *p = transfer(*p); p++; } }
};
extern SPIClass SPI;
#endif
