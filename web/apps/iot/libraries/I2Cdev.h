// FoCT Virtual Labs - IoT Lab: I2Cdev, written for the lab after I2Cdevlib's register helpers (over Wire).
#ifndef FOCT_I2CDEV_H
#define FOCT_I2CDEV_H
#include <Arduino.h>
#include <Wire.h>

#define I2CDEV_ARDUINO_WIRE 2
#define I2CDEV_IMPLEMENTATION I2CDEV_ARDUINO_WIRE

class I2Cdev {
 public:
  static int8_t readBytes(uint8_t dev, uint8_t reg, uint8_t length, uint8_t *data, uint16_t timeout = 1000) {
    (void)timeout;
    Wire.beginTransmission(dev);
    Wire.write(reg);
    if (Wire.endTransmission() != 0) return -1;
    Wire.requestFrom(dev, length);
    int8_t n = 0;
    while (Wire.available() && n < length) data[n++] = Wire.read();
    return n;
  }
  static int8_t readByte(uint8_t dev, uint8_t reg, uint8_t *data, uint16_t timeout = 1000) { return readBytes(dev, reg, 1, data, timeout); }
  static int8_t readBit(uint8_t dev, uint8_t reg, uint8_t bit, uint8_t *data) { uint8_t b = 0; int8_t n = readByte(dev, reg, &b); *data = (b >> bit) & 1; return n; }
  static int8_t readBits(uint8_t dev, uint8_t reg, uint8_t start, uint8_t length, uint8_t *data) {
    uint8_t b = 0;
    int8_t n = readByte(dev, reg, &b);
    *data = (b >> (start - length + 1)) & ((1 << length) - 1);
    return n;
  }
  static bool writeBytes(uint8_t dev, uint8_t reg, uint8_t length, uint8_t *data) {
    Wire.beginTransmission(dev);
    Wire.write(reg);
    for (uint8_t i = 0; i < length; i++) Wire.write(data[i]);
    return Wire.endTransmission() == 0;
  }
  static bool writeByte(uint8_t dev, uint8_t reg, uint8_t data) { return writeBytes(dev, reg, 1, &data); }
  static bool writeBit(uint8_t dev, uint8_t reg, uint8_t bit, uint8_t value) {
    uint8_t b = 0;
    readByte(dev, reg, &b);
    b = value ? (b | (1 << bit)) : (b & ~(1 << bit));
    return writeByte(dev, reg, b);
  }
  static bool writeBits(uint8_t dev, uint8_t reg, uint8_t start, uint8_t length, uint8_t value) {
    uint8_t b = 0;
    readByte(dev, reg, &b);
    uint8_t mask = ((1 << length) - 1) << (start - length + 1);
    b = (b & ~mask) | ((value << (start - length + 1)) & mask);
    return writeByte(dev, reg, b);
  }
};
#endif
