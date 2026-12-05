// FoCT Virtual Labs - IoT Lab: Adafruit_GFX's drawing functions for the lab's ESP32 (written for the lab, MIT): lines,
// rectangles, circles, triangles, bitmaps, and text in the classic 6x8 font at any size.
#ifndef FOCT_ADAFRUIT_GFX_H
#define FOCT_ADAFRUIT_GFX_H
#include "Arduino.h"

struct GFXfont;
class Adafruit_GFX : public Print {
 public:
  Adafruit_GFX(int16_t w, int16_t h) : WIDTH(w), HEIGHT(h), _width(w), _height(h) {}
  virtual void drawPixel(int16_t x, int16_t y, uint16_t color) = 0;
  virtual void startWrite() {}
  virtual void endWrite() {}
  virtual void drawFastVLine(int16_t x, int16_t y, int16_t h, uint16_t color);
  virtual void drawFastHLine(int16_t x, int16_t y, int16_t w, uint16_t color);
  virtual void fillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color);
  virtual void fillScreen(uint16_t color) { fillRect(0, 0, _width, _height, color); }
  void drawLine(int16_t x0, int16_t y0, int16_t x1, int16_t y1, uint16_t color);
  void drawRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color);
  void drawCircle(int16_t x0, int16_t y0, int16_t r, uint16_t color);
  void fillCircle(int16_t x0, int16_t y0, int16_t r, uint16_t color);
  void drawTriangle(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t x2, int16_t y2, uint16_t color);
  void fillTriangle(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t x2, int16_t y2, uint16_t color);
  void drawRoundRect(int16_t x, int16_t y, int16_t w, int16_t h, int16_t r, uint16_t color);
  void fillRoundRect(int16_t x, int16_t y, int16_t w, int16_t h, int16_t r, uint16_t color);
  void drawBitmap(int16_t x, int16_t y, const uint8_t bitmap[], int16_t w, int16_t h, uint16_t color);
  void drawBitmap(int16_t x, int16_t y, const uint8_t bitmap[], int16_t w, int16_t h, uint16_t color, uint16_t bg);
  void drawChar(int16_t x, int16_t y, unsigned char c, uint16_t color, uint16_t bg, uint8_t size) { drawChar(x, y, c, color, bg, size, size); }
  void drawChar(int16_t x, int16_t y, unsigned char c, uint16_t color, uint16_t bg, uint8_t sx, uint8_t sy);
  void getTextBounds(const char *s, int16_t x, int16_t y, int16_t *x1, int16_t *y1, uint16_t *w, uint16_t *h);
  void getTextBounds(const String &s, int16_t x, int16_t y, int16_t *x1, int16_t *y1, uint16_t *w, uint16_t *h) { getTextBounds(s.c_str(), x, y, x1, y1, w, h); }
  void setCursor(int16_t x, int16_t y) { cursor_x = x; cursor_y = y; }
  void setTextColor(uint16_t c) { textcolor = textbgcolor = c; }
  void setTextColor(uint16_t c, uint16_t bg) { textcolor = c; textbgcolor = bg; }
  void setTextSize(uint8_t s) { setTextSize(s, s); }
  void setTextSize(uint8_t sx, uint8_t sy) { textsize_x = sx ? sx : 1; textsize_y = sy ? sy : 1; }
  void setTextWrap(bool w) { wrap = w; }
  void cp437(bool x = true) { _cp437 = x; }
  void setFont(const GFXfont *f = nullptr) { (void)f; }
  void setRotation(uint8_t r) { rotation = r & 3; _width = (rotation & 1) ? HEIGHT : WIDTH; _height = (rotation & 1) ? WIDTH : HEIGHT; }
  uint8_t getRotation() const { return rotation; }
  int16_t width() const { return _width; }
  int16_t height() const { return _height; }
  int16_t getCursorX() const { return cursor_x; }
  int16_t getCursorY() const { return cursor_y; }
  size_t write(uint8_t c) override;
  using Print::write;
 protected:
  int16_t WIDTH, HEIGHT, _width, _height, cursor_x = 0, cursor_y = 0;
  uint16_t textcolor = 0xFFFF, textbgcolor = 0xFFFF;
  uint8_t textsize_x = 1, textsize_y = 1, rotation = 0;
  bool wrap = true, _cp437 = false;
};
#endif
