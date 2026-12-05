"""FoCT Virtual Labs - IoT Lab: RPLCD's CharLCD on a PCF8574 I2C backpack (its functions; written for the lab, MIT).

    from RPLCD.i2c import CharLCD
    lcd = CharLCD("PCF8574", 0x27, cols=16, rows=2)
    lcd.write_string("Hello"); lcd.cursor_pos = (1, 0); lcd.write_string("Pi")
"""
import time
from smbus import SMBus

RS, EN, BL = 0x01, 0x04, 0x08


class CharLCD:
    def __init__(self, i2c_expander="PCF8574", address=0x27, expander_params=None, port=1, cols=20, rows=4, dotsize=8, charmap="A02", auto_linebreaks=True, backlight_enabled=True):
        self.address, self.cols, self.rows = address, cols, rows
        self._bus = SMBus(port)
        self._bl = BL if backlight_enabled else 0
        self.auto_linebreaks = auto_linebreaks
        self._pos = (0, 0)
        time.sleep(0.05)
        for v in (0x30, 0x30, 0x30, 0x20):
            self._nibble(v, 0)
            time.sleep(0.005)
        self.command(0x20 | (0x08 if rows > 1 else 0))
        self.command(0x0C)
        self.clear()
        self.command(0x06)

    def _write(self, v):
        self._bus.write_byte(self.address, v | self._bl)

    def _nibble(self, v, mode):
        self._write(v | mode)
        self._write(v | mode | EN)
        self._write((v | mode) & ~EN)

    def _send(self, v, mode):
        self._nibble(v & 0xF0, mode)
        self._nibble((v << 4) & 0xF0, mode)

    def command(self, v):
        self._send(v, 0)

    def write(self, v):
        self._send(v, RS)

    def clear(self):
        self.command(0x01)
        time.sleep(0.002)
        self._pos = (0, 0)

    def home(self):
        self.command(0x02)
        time.sleep(0.002)
        self._pos = (0, 0)

    @property
    def cursor_pos(self):
        return self._pos

    @cursor_pos.setter
    def cursor_pos(self, pos):
        row, col = pos
        offsets = [0x00, 0x40, self.cols, 0x40 + self.cols]
        self.command(0x80 | (offsets[row % 4] + col))
        self._pos = (row, col)

    def write_string(self, text):
        for ch in str(text):
            if ch == "\n":
                self.cursor_pos = ((self._pos[0] + 1) % self.rows, 0)
            elif ch == "\r":
                self.cursor_pos = (self._pos[0], 0)
            else:
                self.write(ord(ch) if ord(ch) < 256 else ord("?"))
                row, col = self._pos[0], self._pos[1] + 1
                if col >= self.cols and self.auto_linebreaks:
                    row, col = (row + 1) % self.rows, 0
                    self.cursor_pos = (row, col)
                self._pos = (row, col)

    @property
    def backlight_enabled(self):
        return bool(self._bl)

    @backlight_enabled.setter
    def backlight_enabled(self, on):
        self._bl = BL if on else 0
        self._write(0)

    def create_char(self, location, bitmap):
        self.command(0x40 | ((location & 7) << 3))
        for row in bitmap:
            self.write(row)
        self.cursor_pos = self._pos

    def crlf(self):
        self.cursor_pos = ((self._pos[0] + 1) % self.rows, 0)

    def close(self, clear=False):
        if clear:
            self.clear()
