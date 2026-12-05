"""FoCT Virtual Labs - IoT Lab: adafruit_dht (CircuitPython's DHT11 / DHT22) for the lab's Raspberry Pi.

    import adafruit_dht, board
    dht = adafruit_dht.DHT11(board.D4)
    print(dht.temperature, dht.humidity)
"""
import _lab
import foct_pi as _js


class DHTBase:
    def __init__(self, pin, use_pulseio=True):
        self._pin = pin.id if hasattr(pin, "id") else int(pin)
        self._last = -10.0
        self._t = self._h = None

    def measure(self):
        if _lab.now() - self._last < 2.0 and self._t is not None:
            return
        self._last = _lab.now()
        d = _js.dht(self._pin, self._type)
        if d is None:
            raise RuntimeError("A full buffer was not returned. Try again.")
        d = [int(x) for x in d.to_py()]
        if self._type == 11:
            self._h = d[0] + d[1] * 0.1
            t = d[2] + (d[3] & 0x0F) * 0.1
            self._t = -t if d[3] & 0x80 else t
        else:
            self._h = ((d[0] << 8) | d[1]) / 10
            t = (((d[2] & 0x7F) << 8) | d[3]) / 10
            self._t = -t if d[2] & 0x80 else t

    @property
    def temperature(self):
        self.measure()
        return self._t

    @property
    def humidity(self):
        self.measure()
        return self._h

    def exit(self):
        pass


class DHT11(DHTBase):
    _type = 11


class DHT22(DHTBase):
    _type = 22


DHT21 = DHT22
