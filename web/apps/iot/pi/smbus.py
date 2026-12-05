"""FoCT Virtual Labs - IoT Lab: smbus (SMBus(1), the Pi's I2C on GPIO2 SDA and GPIO3 SCL) for the lab's Raspberry Pi."""
import foct_pi as _js


class SMBus:
    def __init__(self, bus=1, force=False):
        self.bus = bus

    def _w(self, addr, data):
        r = _js.i2c_write(int(addr), [int(x) & 255 for x in data])
        if r != 0:
            raise OSError(121, "Remote I/O error (no device at 0x%02X)" % int(addr))

    def _r(self, addr, n):
        r = _js.i2c_read(int(addr), int(n))
        if r is None:
            raise OSError(121, "Remote I/O error (no device at 0x%02X)" % int(addr))
        return [int(x) for x in r.to_py()]

    def write_quick(self, addr):
        self._w(addr, [])

    def write_byte(self, addr, value):
        self._w(addr, [value])

    def read_byte(self, addr):
        return self._r(addr, 1)[0]

    def write_byte_data(self, addr, register, value):
        self._w(addr, [register, value])

    def read_byte_data(self, addr, register):
        self._w(addr, [register])
        return self._r(addr, 1)[0]

    def write_word_data(self, addr, register, value):
        self._w(addr, [register, value & 255, (value >> 8) & 255])

    def read_word_data(self, addr, register):
        self._w(addr, [register])
        b = self._r(addr, 2)
        return b[0] | (b[1] << 8)

    def write_i2c_block_data(self, addr, register, data):
        self._w(addr, [register] + list(data))

    def read_i2c_block_data(self, addr, register, length=32):
        self._w(addr, [register])
        return self._r(addr, length)

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
