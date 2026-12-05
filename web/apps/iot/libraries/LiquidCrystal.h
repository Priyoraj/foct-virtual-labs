// FoCT Virtual Labs - IoT Lab: LiquidCrystal for HD44780 character LCDs (16x2, 20x4), written for the lab (MIT).
// It has the classes and functions of the Arduino library of the same name, so the usual sketches build unchanged:
//   LiquidCrystal lcd(rs, en, d4, d5, d6, d7);   lcd.begin(16, 2);   lcd.print("Hello");
#ifndef FOCT_LIQUIDCRYSTAL_H
#define FOCT_LIQUIDCRYSTAL_H
#include <Arduino.h>
#include <Print.h>

#define LCD_CLEARDISPLAY 0x01
#define LCD_RETURNHOME 0x02
#define LCD_ENTRYMODESET 0x04
#define LCD_DISPLAYCONTROL 0x08
#define LCD_CURSORSHIFT 0x10
#define LCD_FUNCTIONSET 0x20
#define LCD_SETCGRAMADDR 0x40
#define LCD_SETDDRAMADDR 0x80
#define LCD_ENTRYRIGHT 0x00
#define LCD_ENTRYLEFT 0x02
#define LCD_ENTRYSHIFTINCREMENT 0x01
#define LCD_ENTRYSHIFTDECREMENT 0x00
#define LCD_DISPLAYON 0x04
#define LCD_DISPLAYOFF 0x00
#define LCD_CURSORON 0x02
#define LCD_CURSOROFF 0x00
#define LCD_BLINKON 0x01
#define LCD_BLINKOFF 0x00
#define LCD_DISPLAYMOVE 0x08
#define LCD_CURSORMOVE 0x00
#define LCD_MOVERIGHT 0x04
#define LCD_MOVELEFT 0x00
#define LCD_8BITMODE 0x10
#define LCD_4BITMODE 0x00
#define LCD_2LINE 0x08
#define LCD_1LINE 0x00
#define LCD_5x10DOTS 0x04
#define LCD_5x8DOTS 0x00

class LiquidCrystal : public Print {
 public:
  LiquidCrystal(uint8_t rs, uint8_t en, uint8_t d0, uint8_t d1, uint8_t d2, uint8_t d3, uint8_t d4, uint8_t d5, uint8_t d6, uint8_t d7) { setup(false, rs, 255, en, d0, d1, d2, d3, d4, d5, d6, d7); }
  LiquidCrystal(uint8_t rs, uint8_t rw, uint8_t en, uint8_t d0, uint8_t d1, uint8_t d2, uint8_t d3, uint8_t d4, uint8_t d5, uint8_t d6, uint8_t d7) { setup(false, rs, rw, en, d0, d1, d2, d3, d4, d5, d6, d7); }
  LiquidCrystal(uint8_t rs, uint8_t rw, uint8_t en, uint8_t d4, uint8_t d5, uint8_t d6, uint8_t d7) { setup(true, rs, rw, en, d4, d5, d6, d7, 0, 0, 0, 0); }
  LiquidCrystal(uint8_t rs, uint8_t en, uint8_t d4, uint8_t d5, uint8_t d6, uint8_t d7) { setup(true, rs, 255, en, d4, d5, d6, d7, 0, 0, 0, 0); }

  // Set up the display: the pins, then the power-on sequence of the HD44780's data sheet (it works whatever mode the
  // display was left in, so a reset of the Uno alone is fine).
  void begin(uint8_t cols, uint8_t lines, uint8_t dotsize = LCD_5x8DOTS) {
    _fn = (_fn & LCD_8BITMODE) | (lines > 1 ? LCD_2LINE : LCD_1LINE) | (dotsize != LCD_5x8DOTS && lines == 1 ? LCD_5x10DOTS : 0);
    _lines = lines;
    setRowOffsets(0x00, 0x40, 0x00 + cols, 0x40 + cols);
    pinMode(_rs, OUTPUT);
    if (_rw != 255) pinMode(_rw, OUTPUT);
    pinMode(_en, OUTPUT);
    for (uint8_t i = 0; i < ((_fn & LCD_8BITMODE) ? 8 : 4); i++) pinMode(_d[i], OUTPUT);
    delayMicroseconds(50000);                       // the display needs 40 ms after power comes up
    digitalWrite(_rs, LOW);
    digitalWrite(_en, LOW);
    if (_rw != 255) digitalWrite(_rw, LOW);
    if (!(_fn & LCD_8BITMODE)) {                    // into 4-bit mode: 3, 3, 3, then 2 on D7-D4
      put4(0x03); delayMicroseconds(4500);
      put4(0x03); delayMicroseconds(4500);
      put4(0x03); delayMicroseconds(150);
      put4(0x02);
    } else {
      command(LCD_FUNCTIONSET | _fn); delayMicroseconds(4500);
      command(LCD_FUNCTIONSET | _fn); delayMicroseconds(150);
      command(LCD_FUNCTIONSET | _fn);
    }
    command(LCD_FUNCTIONSET | _fn);
    _ctl = LCD_DISPLAYON | LCD_CURSOROFF | LCD_BLINKOFF;
    display();
    clear();
    _mode = LCD_ENTRYLEFT | LCD_ENTRYSHIFTDECREMENT;
    command(LCD_ENTRYMODESET | _mode);
  }
  void clear() { command(LCD_CLEARDISPLAY); delayMicroseconds(2000); }
  void home() { command(LCD_RETURNHOME); delayMicroseconds(2000); }
  void setRowOffsets(int r0, int r1, int r2, int r3) { _rows[0] = r0; _rows[1] = r1; _rows[2] = r2; _rows[3] = r3; }
  void setCursor(uint8_t col, uint8_t row) {
    if (row >= 4) row = 3;
    if (row >= _lines) row = _lines - 1;
    command(LCD_SETDDRAMADDR | (col + _rows[row]));
  }
  void noDisplay() { _ctl &= ~LCD_DISPLAYON; command(LCD_DISPLAYCONTROL | _ctl); }
  void display() { _ctl |= LCD_DISPLAYON; command(LCD_DISPLAYCONTROL | _ctl); }
  void noCursor() { _ctl &= ~LCD_CURSORON; command(LCD_DISPLAYCONTROL | _ctl); }
  void cursor() { _ctl |= LCD_CURSORON; command(LCD_DISPLAYCONTROL | _ctl); }
  void noBlink() { _ctl &= ~LCD_BLINKON; command(LCD_DISPLAYCONTROL | _ctl); }
  void blink() { _ctl |= LCD_BLINKON; command(LCD_DISPLAYCONTROL | _ctl); }
  void scrollDisplayLeft() { command(LCD_CURSORSHIFT | LCD_DISPLAYMOVE | LCD_MOVELEFT); }
  void scrollDisplayRight() { command(LCD_CURSORSHIFT | LCD_DISPLAYMOVE | LCD_MOVERIGHT); }
  void leftToRight() { _mode |= LCD_ENTRYLEFT; command(LCD_ENTRYMODESET | _mode); }
  void rightToLeft() { _mode &= ~LCD_ENTRYLEFT; command(LCD_ENTRYMODESET | _mode); }
  void autoscroll() { _mode |= LCD_ENTRYSHIFTINCREMENT; command(LCD_ENTRYMODESET | _mode); }
  void noAutoscroll() { _mode &= ~LCD_ENTRYSHIFTINCREMENT; command(LCD_ENTRYMODESET | _mode); }
  // One of 8 characters of your own (0-7): 8 rows of 5 dots each, then print it with write(n)
  void createChar(uint8_t n, const uint8_t rows[]) {
    command(LCD_SETCGRAMADDR | ((n & 7) << 3));
    for (uint8_t i = 0; i < 8; i++) write(rows[i]);
  }
  void createChar(uint8_t n, const char rows[]) { createChar(n, (const uint8_t *)rows); }
  virtual size_t write(uint8_t value) { send(value, HIGH); return 1; }
  void command(uint8_t value) { send(value, LOW); }
  using Print::write;

 private:
  void setup(bool four, uint8_t rs, uint8_t rw, uint8_t en, uint8_t d0, uint8_t d1, uint8_t d2, uint8_t d3, uint8_t d4, uint8_t d5, uint8_t d6, uint8_t d7) {
    _rs = rs; _rw = rw; _en = en;
    _d[0] = d0; _d[1] = d1; _d[2] = d2; _d[3] = d3; _d[4] = d4; _d[5] = d5; _d[6] = d6; _d[7] = d7;
    _fn = four ? LCD_4BITMODE : LCD_8BITMODE;
    _lines = 1;
    setRowOffsets(0x00, 0x40, 0x10, 0x50);
  }
  void send(uint8_t value, uint8_t mode) {
    digitalWrite(_rs, mode);
    if (_rw != 255) digitalWrite(_rw, LOW);
    if (_fn & LCD_8BITMODE) put8(value);
    else { put4(value >> 4); put4(value); }
  }
  void pulse() {                                    // the display takes the data as E falls
    digitalWrite(_en, LOW); delayMicroseconds(1);
    digitalWrite(_en, HIGH); delayMicroseconds(1);
    digitalWrite(_en, LOW); delayMicroseconds(100); // commands need more than 37 us
  }
  void put4(uint8_t v) { for (uint8_t i = 0; i < 4; i++) digitalWrite(_d[i], (v >> i) & 1); pulse(); }
  void put8(uint8_t v) { for (uint8_t i = 0; i < 8; i++) digitalWrite(_d[i], (v >> i) & 1); pulse(); }
  uint8_t _rs, _rw, _en, _d[8], _fn, _ctl, _mode, _lines, _rows[4];
};
#endif
