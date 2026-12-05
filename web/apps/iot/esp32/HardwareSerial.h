// FoCT Virtual Labs - IoT Lab: the ESP32's serial ports. Serial is the USB port: the lab's Serial Monitor.
#ifndef FOCT_HARDWARESERIAL_H
#define FOCT_HARDWARESERIAL_H
#include "Stream.h"
#include "foct_imports.h"

#define SERIAL_8N1 0x800001c
#define SERIAL_8E1 0x800001e
#define SERIAL_8O1 0x800001f
class HardwareSerial : public Stream {
 public:
  explicit HardwareSerial(int port) : _port(port) {}
  void begin(unsigned long baud, uint32_t config = SERIAL_8N1, int8_t rx = -1, int8_t tx = -1) { (void)config; (void)rx; (void)tx; foct_serial_begin(_port, baud); }
  void end() {}
  int available() override { return foct_serial_available(_port); }
  int read() override { return foct_serial_read(_port, 0); }
  int peek() override { return foct_serial_read(_port, 1); }
  void flush() override {}
  size_t write(uint8_t c) override { foct_serial_write(_port, &c, 1); return 1; }
  size_t write(const uint8_t *buf, size_t n) override { foct_serial_write(_port, buf, n); return n; }
  using Print::write;
  int availableForWrite() override { return 128; }
  operator bool() const { return true; }
  void setDebugOutput(bool) {}
  void setRxBufferSize(size_t) {}
 private:
  int _port;
};
extern HardwareSerial Serial;
extern HardwareSerial Serial1;
extern HardwareSerial Serial2;
#endif
