// FoCT Virtual Labs - IoT Lab: LiquidCrystal_I2C, for a character LCD with a PCF8574 I2C backpack (address 0x27 or
// 0x3F), written for the lab (MIT). It has the functions of the widely used library of the same name:
//   LiquidCrystal_I2C lcd(0x27, 16, 2);   lcd.init();  (or lcd.begin();)   lcd.backlight();   lcd.print("Hi");
// The backpack's pins: P0 RS, P1 RW, P2 E, P3 backlight, P4-P7 the LCD's D4-D7.
#ifndef FOCT_LIQUIDCRYSTAL_I2C_H
#define FOCT_LIQUIDCRYSTAL_I2C_H
#include <Arduino.h>
#include <Print.h>
#include <Wire.h>

#ifndef LCD_CLEARDISPLAY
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
#endif
#define LCD_BACKLIGHT 0x08
#define LCD_NOBACKLIGHT 0x00

class LiquidCrystal_I2C : public Print {
 public:
  LiquidCrystal_I2C(uint8_t addr, uint8_t cols, uint8_t rows, uint8_t charsize = LCD_5x8DOTS)
    : _addr(addr), _cols(cols), _rows(rows), _size(charsize), _bl(LCD_BACKLIGHT) {}
  void init() { begin(); }
  void begin(uint8_t cols, uint8_t rows, uint8_t charsize = LCD_5x8DOTS) { _cols = cols; _rows = rows; _size = charsize; begin(); }
  void begin() {
    Wire.begin();
    _fn = LCD_4BITMODE | (_rows > 1 ? LCD_2LINE : LCD_1LINE) | (_size != LCD_5x8DOTS && _rows == 1 ? LCD_5x10DOTS : 0);
    delay(50);                                     // the display needs 40 ms after power comes up
    expander(_bl);
    delay(10);
    put4(0x30); delayMicroseconds(4500);           // into 4-bit mode: 3, 3, 3, then 2 on D7-D4
    put4(0x30); delayMicroseconds(4500);
    put4(0x30); delayMicroseconds(150);
    put4(0x20);
    command(LCD_FUNCTIONSET | _fn);
    _ctl = LCD_DISPLAYON | LCD_CURSOROFF | LCD_BLINKOFF;
    display();
    clear();
    _mode = LCD_ENTRYLEFT | LCD_ENTRYSHIFTDECREMENT;
    command(LCD_ENTRYMODESET | _mode);
    home();
  }
  void clear() { command(LCD_CLEARDISPLAY); delayMicroseconds(2000); }
  void home() { command(LCD_RETURNHOME); delayMicroseconds(2000); }
  void setCursor(uint8_t col, uint8_t row) {
    const uint8_t offsets[4] = {0x00, 0x40, _cols, (uint8_t)(0x40 + _cols)};   // rows 3 and 4 continue rows 1 and 2
    if (row >= _rows) row = _rows - 1;
    command(LCD_SETDDRAMADDR | (col + offsets[row & 3]));
  }
  void noDisplay() { _ctl &= ~LCD_DISPLAYON; command(LCD_DISPLAYCONTROL | _ctl); }
  void display() { _ctl |= LCD_DISPLAYON; command(LCD_DISPLAYCONTROL | _ctl); }
  void noCursor() { _ctl &= ~LCD_CURSORON; command(LCD_DISPLAYCONTROL | _ctl); }
  void cursor() { _ctl |= LCD_CURSORON; command(LCD_DISPLAYCONTROL | _ctl); }
  void noBlink() { _ctl &= ~LCD_BLINKON; command(LCD_DISPLAYCONTROL | _ctl); }
  void blink() { _ctl |= LCD_BLINKON; command(LCD_DISPLAYCONTROL | _ctl); }
  void cursor_on() { cursor(); }
  void cursor_off() { noCursor(); }
  void blink_on() { blink(); }
  void blink_off() { noBlink(); }
  void scrollDisplayLeft() { command(LCD_CURSORSHIFT | LCD_DISPLAYMOVE | LCD_MOVELEFT); }
  void scrollDisplayRight() { command(LCD_CURSORSHIFT | LCD_DISPLAYMOVE | LCD_MOVERIGHT); }
  void leftToRight() { _mode |= LCD_ENTRYLEFT; command(LCD_ENTRYMODESET | _mode); }
  void rightToLeft() { _mode &= ~LCD_ENTRYLEFT; command(LCD_ENTRYMODESET | _mode); }
  void autoscroll() { _mode |= LCD_ENTRYSHIFTINCREMENT; command(LCD_ENTRYMODESET | _mode); }
  void noAutoscroll() { _mode &= ~LCD_ENTRYSHIFTINCREMENT; command(LCD_ENTRYMODESET | _mode); }
  void backlight() { _bl = LCD_BACKLIGHT; expander(0); }
  void noBacklight() { _bl = LCD_NOBACKLIGHT; expander(0); }
  void setBacklight(uint8_t on) { if (on) backlight(); else noBacklight(); }
  bool getBacklight() { return _bl == LCD_BACKLIGHT; }
  void createChar(uint8_t n, const uint8_t rows[]) {
    command(LCD_SETCGRAMADDR | ((n & 7) << 3));
    for (uint8_t i = 0; i < 8; i++) write(rows[i]);
  }
  void createChar(uint8_t n, const char rows[]) { createChar(n, (const uint8_t *)rows); }
  void load_custom_character(uint8_t n, const uint8_t rows[]) { createChar(n, rows); }
  void printstr(const char s[]) { print(s); }
  virtual size_t write(uint8_t value) { send(value, 1); return 1; }
  void command(uint8_t value) { send(value, 0); }
  using Print::write;

 private:
  void send(uint8_t value, uint8_t rs) { put4((value & 0xF0) | rs); put4(((value << 4) & 0xF0) | rs); }
  void put4(uint8_t v) { expander(v); expander(v | 0x04); delayMicroseconds(1); expander(v & ~0x04); delayMicroseconds(50); }
  void expander(uint8_t v) { Wire.beginTransmission(_addr); Wire.write((int)(v | _bl)); Wire.endTransmission(); }
  uint8_t _addr, _cols, _rows, _size, _bl, _fn, _ctl, _mode;
};
#endif
