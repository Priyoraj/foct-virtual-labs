"""FoCT Virtual Labs - IoT Lab: spidev for the lab's Raspberry Pi. SPI0 CE0 has the board's MCP3008 analog inputs."""
import foct_pi as _js


class SpiDev:
    def __init__(self, bus=None, device=None):
        self.max_speed_hz, self.mode, self.bits_per_word = 1350000, 0, 8
        self._dev = None
        if bus is not None:
            self.open(bus, device)

    def open(self, bus, device):
        self._dev = (bus, device)

    def xfer2(self, data, speed_hz=0, delay_usecs=0, bits_per_word=0):
        if self._dev is None:
            raise OSError("Bad file descriptor: open() the device first")
        return [int(x) for x in _js.spi(self._dev[1], [int(v) & 255 for v in data]).to_py()]

    xfer = xfer2

    def readbytes(self, n):
        return self.xfer2([0] * n)

    def writebytes(self, data):
        self.xfer2(data)

    def close(self):
        self._dev = None
