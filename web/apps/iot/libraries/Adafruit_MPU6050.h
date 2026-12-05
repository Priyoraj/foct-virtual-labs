// FoCT Virtual Labs - IoT Lab: Adafruit_MPU6050, written for the lab after Adafruit's library API (begin, the ranges,
// the filter, getEvent with Adafruit_Sensor's events: acceleration in m/s², rotation in rad/s, temperature in °C).
#ifndef FOCT_ADAFRUIT_MPU6050_H
#define FOCT_ADAFRUIT_MPU6050_H
#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_Sensor.h>

#define MPU6050_I2CADDR_DEFAULT 0x68
#define MPU6050_DEVICE_ID 0x68
typedef enum { MPU6050_RANGE_2_G = 0, MPU6050_RANGE_4_G, MPU6050_RANGE_8_G, MPU6050_RANGE_16_G } mpu6050_accel_range_t;
typedef enum { MPU6050_RANGE_250_DEG = 0, MPU6050_RANGE_500_DEG, MPU6050_RANGE_1000_DEG, MPU6050_RANGE_2000_DEG } mpu6050_gyro_range_t;
typedef enum { MPU6050_BAND_260_HZ = 0, MPU6050_BAND_184_HZ, MPU6050_BAND_94_HZ, MPU6050_BAND_44_HZ, MPU6050_BAND_21_HZ, MPU6050_BAND_10_HZ, MPU6050_BAND_5_HZ } mpu6050_bandwidth_t;

class Adafruit_MPU6050 {
 public:
  bool begin(uint8_t addr = MPU6050_I2CADDR_DEFAULT, TwoWire *w = &Wire, int32_t sensorID = 0) {
    _a = addr; _w = w; _id = sensorID;
    _w->begin();
    if (read8(0x75) != MPU6050_DEVICE_ID) return false;
    write8(0x6B, 0x80);                    // reset
    delay(100);
    write8(0x68, 0x07);                    // signal paths reset
    delay(100);
    setSampleRateDivisor(0);
    setFilterBandwidth(MPU6050_BAND_260_HZ);
    setGyroRange(MPU6050_RANGE_500_DEG);
    setAccelerometerRange(MPU6050_RANGE_2_G);
    write8(0x6B, 0x01);                    // awake, clocked by the gyro's PLL
    delay(100);
    return true;
  }
  void setAccelerometerRange(mpu6050_accel_range_t r) { write8(0x1C, (read8(0x1C) & ~0x18) | (r << 3)); }
  mpu6050_accel_range_t getAccelerometerRange() { return (mpu6050_accel_range_t)((read8(0x1C) >> 3) & 3); }
  void setGyroRange(mpu6050_gyro_range_t r) { write8(0x1B, (read8(0x1B) & ~0x18) | (r << 3)); }
  mpu6050_gyro_range_t getGyroRange() { return (mpu6050_gyro_range_t)((read8(0x1B) >> 3) & 3); }
  void setFilterBandwidth(mpu6050_bandwidth_t b) { write8(0x1A, (read8(0x1A) & ~7) | b); }
  mpu6050_bandwidth_t getFilterBandwidth() { return (mpu6050_bandwidth_t)(read8(0x1A) & 7); }
  void setSampleRateDivisor(uint8_t d) { write8(0x19, d); }
  void enableSleep(bool s) { write8(0x6B, (read8(0x6B) & ~0x40) | (s ? 0x40 : 0)); }
  void reset() { write8(0x6B, 0x80); delay(100); }
  bool getEvent(sensors_event_t *accel, sensors_event_t *gyro, sensors_event_t *temp) {
    uint8_t b[14];
    _w->beginTransmission(_a); _w->write((uint8_t)0x3B); _w->endTransmission();
    _w->requestFrom(_a, (uint8_t)14);
    for (uint8_t i = 0; i < 14; i++) b[i] = _w->read();
    int16_t v[7];
    for (uint8_t i = 0; i < 7; i++) v[i] = (int16_t)((b[2 * i] << 8) | b[2 * i + 1]);
    const float aLsb = 16384.0f / (1 << getAccelerometerRange());
    const float gLsbs[] = {131.0f, 65.5f, 32.8f, 16.4f};
    const float gLsb = gLsbs[getGyroRange()];
    uint32_t t = millis();
    fill(accel, SENSOR_TYPE_ACCELEROMETER, t);
    accel->acceleration.x = v[0] / aLsb * SENSORS_GRAVITY_STANDARD;
    accel->acceleration.y = v[1] / aLsb * SENSORS_GRAVITY_STANDARD;
    accel->acceleration.z = v[2] / aLsb * SENSORS_GRAVITY_STANDARD;
    fill(gyro, SENSOR_TYPE_GYROSCOPE, t);
    gyro->gyro.x = v[4] / gLsb * SENSORS_DPS_TO_RADS;
    gyro->gyro.y = v[5] / gLsb * SENSORS_DPS_TO_RADS;
    gyro->gyro.z = v[6] / gLsb * SENSORS_DPS_TO_RADS;
    fill(temp, SENSOR_TYPE_AMBIENT_TEMPERATURE, t);
    temp->temperature = v[3] / 340.0f + 36.53f;
    return true;
  }

 private:
  uint8_t _a = 0x68;
  int32_t _id = 0;
  TwoWire *_w = &Wire;
  void fill(sensors_event_t *e, int type, uint32_t t) { memset(e, 0, sizeof(sensors_event_t)); e->version = sizeof(sensors_event_t); e->sensor_id = _id; e->type = type; e->timestamp = t; }
  uint8_t read8(uint8_t r) { _w->beginTransmission(_a); _w->write(r); _w->endTransmission(); _w->requestFrom(_a, (uint8_t)1); return _w->read(); }
  void write8(uint8_t r, uint8_t v) { _w->beginTransmission(_a); _w->write(r); _w->write(v); _w->endTransmission(); }
};
#endif
