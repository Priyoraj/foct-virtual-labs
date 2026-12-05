// FoCT Virtual Labs - IoT Lab: MPU6050, written for the lab after I2Cdevlib's MPU6050 class (initialize, testConnection,
// getMotion6 and the raw readings: 16-bit values, 16384 per g and 131 per °/s at the default ranges).
#ifndef FOCT_MPU6050_H
#define FOCT_MPU6050_H
#include "I2Cdev.h"

#define MPU6050_ADDRESS_AD0_LOW 0x68
#define MPU6050_ADDRESS_AD0_HIGH 0x69
#define MPU6050_DEFAULT_ADDRESS MPU6050_ADDRESS_AD0_LOW
#define MPU6050_ACCEL_FS_2 0x00
#define MPU6050_ACCEL_FS_4 0x01
#define MPU6050_ACCEL_FS_8 0x02
#define MPU6050_ACCEL_FS_16 0x03
#define MPU6050_GYRO_FS_250 0x00
#define MPU6050_GYRO_FS_500 0x01
#define MPU6050_GYRO_FS_1000 0x02
#define MPU6050_GYRO_FS_2000 0x03
#define MPU6050_CLOCK_PLL_XGYRO 0x01

class MPU6050 {
 public:
  MPU6050(uint8_t address = MPU6050_DEFAULT_ADDRESS) : _a(address) {}
  void initialize() {
    setClockSource(MPU6050_CLOCK_PLL_XGYRO);
    setFullScaleGyroRange(MPU6050_GYRO_FS_250);
    setFullScaleAccelRange(MPU6050_ACCEL_FS_2);
    setSleepEnabled(false);
  }
  bool testConnection() { return getDeviceID() == 0x34; }
  uint8_t getDeviceID() { uint8_t v = 0; I2Cdev::readByte(_a, 0x75, &v); return (v >> 1) & 0x3F; }
  void setClockSource(uint8_t s) { I2Cdev::writeBits(_a, 0x6B, 2, 3, s); }
  void setSleepEnabled(bool e) { I2Cdev::writeBit(_a, 0x6B, 6, e); }
  void setFullScaleGyroRange(uint8_t r) { I2Cdev::writeBits(_a, 0x1B, 4, 2, r); }
  void setFullScaleAccelRange(uint8_t r) { I2Cdev::writeBits(_a, 0x1C, 4, 2, r); }
  uint8_t getFullScaleGyroRange() { uint8_t v = 0; I2Cdev::readByte(_a, 0x1B, &v); return (v >> 3) & 3; }
  uint8_t getFullScaleAccelRange() { uint8_t v = 0; I2Cdev::readByte(_a, 0x1C, &v); return (v >> 3) & 3; }
  void setDLPFMode(uint8_t m) { I2Cdev::writeBits(_a, 0x1A, 2, 3, m); }
  void setRate(uint8_t r) { I2Cdev::writeByte(_a, 0x19, r); }
  void getMotion6(int16_t *ax, int16_t *ay, int16_t *az, int16_t *gx, int16_t *gy, int16_t *gz) {
    uint8_t b[14];
    I2Cdev::readBytes(_a, 0x3B, 14, b);
    *ax = (b[0] << 8) | b[1]; *ay = (b[2] << 8) | b[3]; *az = (b[4] << 8) | b[5];
    *gx = (b[8] << 8) | b[9]; *gy = (b[10] << 8) | b[11]; *gz = (b[12] << 8) | b[13];
  }
  void getAcceleration(int16_t *x, int16_t *y, int16_t *z) { uint8_t b[6]; I2Cdev::readBytes(_a, 0x3B, 6, b); *x = (b[0] << 8) | b[1]; *y = (b[2] << 8) | b[3]; *z = (b[4] << 8) | b[5]; }
  void getRotation(int16_t *x, int16_t *y, int16_t *z) { uint8_t b[6]; I2Cdev::readBytes(_a, 0x43, 6, b); *x = (b[0] << 8) | b[1]; *y = (b[2] << 8) | b[3]; *z = (b[4] << 8) | b[5]; }
  int16_t getAccelerationX() { return word16(0x3B); }
  int16_t getAccelerationY() { return word16(0x3D); }
  int16_t getAccelerationZ() { return word16(0x3F); }
  int16_t getTemperature() { return word16(0x41); }
  int16_t getRotationX() { return word16(0x43); }
  int16_t getRotationY() { return word16(0x45); }
  int16_t getRotationZ() { return word16(0x47); }

 private:
  uint8_t _a;
  int16_t word16(uint8_t r) { uint8_t b[2]; I2Cdev::readBytes(_a, r, 2, b); return (int16_t)((b[0] << 8) | b[1]); }
};
#endif
