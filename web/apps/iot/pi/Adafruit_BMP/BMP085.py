"""FoCT Virtual Labs - IoT Lab: Adafruit_BMP.BMP085, written for the lab after Adafruit's Python library (MIT), with the
datasheet's integer compensation (C's integer division, as the chip's makers wrote it).

    import Adafruit_BMP.BMP085 as BMP085
    sensor = BMP085.BMP085()
    print(sensor.read_temperature(), sensor.read_pressure(), sensor.read_altitude())
"""
import time
from smbus import SMBus

BMP085_I2CADDR = 0x77
BMP085_ULTRALOWPOWER, BMP085_STANDARD, BMP085_HIGHRES, BMP085_ULTRAHIGHRES = 0, 1, 2, 3


def _div(a, b):
    """C's integer division (towards zero)."""
    q = abs(a) // abs(b)
    return q if (a >= 0) == (b > 0) else -q


class BMP085(object):
    def __init__(self, mode=BMP085_STANDARD, address=BMP085_I2CADDR, i2c=None, busnum=1, **kwargs):
        if mode not in (BMP085_ULTRALOWPOWER, BMP085_STANDARD, BMP085_HIGHRES, BMP085_ULTRAHIGHRES):
            raise ValueError("Unexpected mode value {0}.  Set mode to one of BMP085_ULTRALOWPOWER, BMP085_STANDARD, BMP085_HIGHRES, or BMP085_ULTRAHIGHRES".format(mode))
        self._mode, self._address, self._bus = mode, address, SMBus(busnum)
        self._load_calibration()

    def _u8(self, reg):
        return self._bus.read_byte_data(self._address, reg)

    def _u16(self, reg):
        return (self._u8(reg) << 8) | self._u8(reg + 1)

    def _s16(self, reg):
        v = self._u16(reg)
        return v - 65536 if v > 32767 else v

    def _load_calibration(self):
        if self._u8(0xD0) != 0x55:
            raise RuntimeError("No BMP085/BMP180 at 0x%02X (its chip id at 0xD0 should be 0x55)" % self._address)
        self.cal_AC1, self.cal_AC2, self.cal_AC3 = self._s16(0xAA), self._s16(0xAC), self._s16(0xAE)
        self.cal_AC4, self.cal_AC5, self.cal_AC6 = self._u16(0xB0), self._u16(0xB2), self._u16(0xB4)
        self.cal_B1, self.cal_B2, self.cal_MB, self.cal_MC, self.cal_MD = (self._s16(r) for r in (0xB6, 0xB8, 0xBA, 0xBC, 0xBE))

    def read_raw_temp(self):
        self._bus.write_byte_data(self._address, 0xF4, 0x2E)
        time.sleep(0.005)
        return self._u16(0xF6)

    def read_raw_pressure(self):
        self._bus.write_byte_data(self._address, 0xF4, 0x34 + (self._mode << 6))
        time.sleep({0: 0.005, 1: 0.008, 2: 0.014, 3: 0.026}[self._mode])
        msb, lsb, xlsb = self._u8(0xF6), self._u8(0xF7), self._u8(0xF8)
        return ((msb << 16) + (lsb << 8) + xlsb) >> (8 - self._mode)

    def _b5(self, ut):
        x1 = ((ut - self.cal_AC6) * self.cal_AC5) >> 15
        x2 = _div(self.cal_MC << 11, x1 + self.cal_MD)
        return x1 + x2

    def read_temperature(self):
        return ((self._b5(self.read_raw_temp()) + 8) >> 4) / 10.0

    def read_pressure(self):
        ut, up = self.read_raw_temp(), self.read_raw_pressure()
        b6 = self._b5(ut) - 4000
        x1 = (self.cal_B2 * ((b6 * b6) >> 12)) >> 11
        x2 = (self.cal_AC2 * b6) >> 11
        b3 = _div(((self.cal_AC1 * 4 + x1 + x2) << self._mode) + 2, 4)
        x1 = (self.cal_AC3 * b6) >> 13
        x2 = (self.cal_B1 * ((b6 * b6) >> 12)) >> 16
        x3 = ((x1 + x2) + 2) >> 2
        b4 = (self.cal_AC4 * ((x3 + 32768) & 0xFFFFFFFF)) >> 15
        b7 = (((up - b3) & 0xFFFFFFFF) * (50000 >> self._mode)) & 0xFFFFFFFF
        p = (b7 * 2) // b4 if b7 < 0x80000000 else (b7 // b4) * 2
        x1 = ((p >> 8) * (p >> 8) * 3038) >> 16
        x2 = (-7357 * p) >> 16
        return p + ((x1 + x2 + 3791) >> 4)

    def read_altitude(self, sealevel_pa=101325.0):
        return 44330.0 * (1.0 - pow(float(self.read_pressure()) / sealevel_pa, 1.0 / 5.255))

    def read_sealevel_pressure(self, altitude_m=0.0):
        return float(self.read_pressure()) / pow(1.0 - altitude_m / 44330.0, 5.255)
