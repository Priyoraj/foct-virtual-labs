"""FoCT Virtual Labs - IoT Lab: mpu6050, written for the lab after the mpu6050-raspberrypi package (MIT).

    from mpu6050 import mpu6050
    sensor = mpu6050(0x68)
    print(sensor.get_accel_data(), sensor.get_gyro_data(), sensor.get_temp())
"""
from smbus import SMBus


class mpu6050:
    GRAVITIY_MS2 = 9.80665
    ACCEL_SCALE_MODIFIER_2G, ACCEL_SCALE_MODIFIER_4G, ACCEL_SCALE_MODIFIER_8G, ACCEL_SCALE_MODIFIER_16G = 16384.0, 8192.0, 4096.0, 2048.0
    GYRO_SCALE_MODIFIER_250DEG, GYRO_SCALE_MODIFIER_500DEG, GYRO_SCALE_MODIFIER_1000DEG, GYRO_SCALE_MODIFIER_2000DEG = 131.0, 65.5, 32.8, 16.4
    ACCEL_RANGE_2G, ACCEL_RANGE_4G, ACCEL_RANGE_8G, ACCEL_RANGE_16G = 0x00, 0x08, 0x10, 0x18
    GYRO_RANGE_250DEG, GYRO_RANGE_500DEG, GYRO_RANGE_1000DEG, GYRO_RANGE_2000DEG = 0x00, 0x08, 0x10, 0x18
    FILTER_BW_256, FILTER_BW_188, FILTER_BW_98, FILTER_BW_42, FILTER_BW_20, FILTER_BW_10, FILTER_BW_5 = 0, 1, 2, 3, 4, 5, 6
    PWR_MGMT_1, PWR_MGMT_2 = 0x6B, 0x6C
    ACCEL_XOUT0, ACCEL_YOUT0, ACCEL_ZOUT0, TEMP_OUT0 = 0x3B, 0x3D, 0x3F, 0x41
    GYRO_XOUT0, GYRO_YOUT0, GYRO_ZOUT0 = 0x43, 0x45, 0x47
    ACCEL_CONFIG, GYRO_CONFIG, MPU_CONFIG = 0x1C, 0x1B, 0x1A

    def __init__(self, address=0x68, bus=1):
        self.address = address
        self.bus = SMBus(bus)
        self.bus.write_byte_data(self.address, self.PWR_MGMT_1, 0x00)        # wake it up

    def read_i2c_word(self, register):
        high = self.bus.read_byte_data(self.address, register)
        low = self.bus.read_byte_data(self.address, register + 1)
        value = (high << 8) + low
        return value - 65536 if value >= 0x8000 else value

    def get_temp(self):
        return self.read_i2c_word(self.TEMP_OUT0) / 340.0 + 36.53

    def set_accel_range(self, accel_range):
        self.bus.write_byte_data(self.address, self.ACCEL_CONFIG, 0x00)
        self.bus.write_byte_data(self.address, self.ACCEL_CONFIG, accel_range)

    def read_accel_range(self, raw=False):
        v = self.bus.read_byte_data(self.address, self.ACCEL_CONFIG) & 0x18
        return v if raw else {0x00: 2, 0x08: 4, 0x10: 8, 0x18: 16}[v]

    def get_accel_data(self, g=False):
        x, y, z = (self.read_i2c_word(r) for r in (self.ACCEL_XOUT0, self.ACCEL_YOUT0, self.ACCEL_ZOUT0))
        scale = {0x00: self.ACCEL_SCALE_MODIFIER_2G, 0x08: self.ACCEL_SCALE_MODIFIER_4G, 0x10: self.ACCEL_SCALE_MODIFIER_8G, 0x18: self.ACCEL_SCALE_MODIFIER_16G}[self.read_accel_range(True)]
        x, y, z = x / scale, y / scale, z / scale
        if g:
            return {"x": x, "y": y, "z": z}
        return {"x": x * self.GRAVITIY_MS2, "y": y * self.GRAVITIY_MS2, "z": z * self.GRAVITIY_MS2}

    def set_gyro_range(self, gyro_range):
        self.bus.write_byte_data(self.address, self.GYRO_CONFIG, 0x00)
        self.bus.write_byte_data(self.address, self.GYRO_CONFIG, gyro_range)

    def set_filter_range(self, filter_range=FILTER_BW_256):
        ext = self.bus.read_byte_data(self.address, self.MPU_CONFIG) & 0b00111000
        return self.bus.write_byte_data(self.address, self.MPU_CONFIG, ext | filter_range)

    def read_gyro_range(self, raw=False):
        v = self.bus.read_byte_data(self.address, self.GYRO_CONFIG) & 0x18
        return v if raw else {0x00: 250, 0x08: 500, 0x10: 1000, 0x18: 2000}[v]

    def get_gyro_data(self):
        x, y, z = (self.read_i2c_word(r) for r in (self.GYRO_XOUT0, self.GYRO_YOUT0, self.GYRO_ZOUT0))
        scale = {0x00: self.GYRO_SCALE_MODIFIER_250DEG, 0x08: self.GYRO_SCALE_MODIFIER_500DEG, 0x10: self.GYRO_SCALE_MODIFIER_1000DEG, 0x18: self.GYRO_SCALE_MODIFIER_2000DEG}[self.read_gyro_range(True)]
        return {"x": x / scale, "y": y / scale, "z": z / scale}

    def get_all_data(self):
        return [self.get_accel_data(), self.get_gyro_data(), self.get_temp()]
