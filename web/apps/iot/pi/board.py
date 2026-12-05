"""FoCT Virtual Labs - IoT Lab: CircuitPython's board pins on the lab's Raspberry Pi (board.D4 is GPIO4)."""


class Pin:
    def __init__(self, n):
        self.id = n

    def __repr__(self):
        return "board.D%d" % self.id


for _n in range(28):
    globals()["D%d" % _n] = Pin(_n)
SDA, SCL = Pin(2), Pin(3)
MOSI, MISO, SCLK, SCK, CE0, CE1 = Pin(10), Pin(9), Pin(11), Pin(11), Pin(8), Pin(7)
TX, RX = Pin(14), Pin(15)
