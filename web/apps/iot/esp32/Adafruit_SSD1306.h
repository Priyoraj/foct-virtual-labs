// FoCT Virtual Labs - IoT Lab: Adafruit_SSD1306's functions for the lab's ESP32 (written for the lab, MIT): the OLED's
// memory is drawn into here, and display() sends it over I2C as the library does.
#ifndef FOCT_ADAFRUIT_SSD1306_H
#define FOCT_ADAFRUIT_SSD1306_H
#include "Adafruit_GFX.h"
#include "Wire.h"

#define SSD1306_BLACK 0
#define SSD1306_WHITE 1
#define SSD1306_INVERSE 2
#ifndef BLACK
#define BLACK SSD1306_BLACK
#define WHITE SSD1306_WHITE
#define INVERSE SSD1306_INVERSE
#endif
#define SSD1306_EXTERNALVCC 0x01
#define SSD1306_SWITCHCAPVCC 0x02
#define SSD1306_DISPLAYOFF 0xAE
#define SSD1306_DISPLAYON 0xAF
#define SSD1306_INVERTDISPLAY 0xA7
#define SSD1306_NORMALDISPLAY 0xA6
#define SSD1306_SETCONTRAST 0x81

class Adafruit_SSD1306 : public Adafruit_GFX {
 public:
  Adafruit_SSD1306(uint8_t w, uint8_t h, TwoWire *twi = &Wire, int8_t rst = -1, uint32_t c1 = 400000UL, uint32_t c2 = 100000UL)
    : Adafruit_GFX(w, h), wire(twi) { (void)rst; (void)c1; (void)c2; }
  explicit Adafruit_SSD1306(int8_t rst = -1) : Adafruit_GFX(128, 64), wire(&Wire) { (void)rst; }
  ~Adafruit_SSD1306() { free(buffer); }
  bool begin(uint8_t vcs = SSD1306_SWITCHCAPVCC, uint8_t addr = 0x3C, bool reset = true, bool periphBegin = true);
  void display();
  void clearDisplay() { if (buffer) memset(buffer, 0, WIDTH * ((HEIGHT + 7) / 8)); }
  void invertDisplay(bool i) { command(i ? SSD1306_INVERTDISPLAY : SSD1306_NORMALDISPLAY); }
  void dim(bool d) { command(SSD1306_SETCONTRAST); command(d ? 0 : 0xCF); }
  void drawPixel(int16_t x, int16_t y, uint16_t color) override;
  bool getPixel(int16_t x, int16_t y);
  uint8_t *getBuffer() { return buffer; }
  void ssd1306_command(uint8_t c) { command(c); }
  void startscrollright(uint8_t, uint8_t) {}
  void startscrollleft(uint8_t, uint8_t) {}
  void startscrolldiagright(uint8_t, uint8_t) {}
  void startscrolldiagleft(uint8_t, uint8_t) {}
  void stopscroll() {}
 private:
  TwoWire *wire;
  uint8_t *buffer = nullptr, addr = 0x3C;
  void command(uint8_t c) { wire->beginTransmission(addr); wire->write((uint8_t)0x00); wire->write(c); wire->endTransmission(); }
};
#endif
