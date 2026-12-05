// FoCT Virtual Labs - IoT Lab: Adafruit_GFX's drawing and Adafruit_SSD1306's OLED for the lab's ESP32 (written for the
// lab, MIT). The font is the classic 5x7 one (characters 32-127), the same as the lab's LCD; 0xF7 and 0xB0 draw a
// degree sign.
#include "Adafruit_SSD1306.h"

static const uint8_t FONT[96][5] = {
  0x00, 0x00, 0x00, 0x00, 0x00,  //  
  0x00, 0x00, 0x5F, 0x00, 0x00,  // !
  0x00, 0x07, 0x00, 0x07, 0x00,  // "
  0x14, 0x7F, 0x14, 0x7F, 0x14,  // #
  0x24, 0x2A, 0x7F, 0x2A, 0x12,  // $
  0x23, 0x13, 0x08, 0x64, 0x62,  // %
  0x36, 0x49, 0x55, 0x22, 0x50,  // &
  0x00, 0x05, 0x03, 0x00, 0x00,  // '
  0x00, 0x1C, 0x22, 0x41, 0x00,  // (
  0x00, 0x41, 0x22, 0x1C, 0x00,  // )
  0x08, 0x2A, 0x1C, 0x2A, 0x08,  // *
  0x08, 0x08, 0x3E, 0x08, 0x08,  // +
  0x00, 0x50, 0x30, 0x00, 0x00,  // ,
  0x08, 0x08, 0x08, 0x08, 0x08,  // -
  0x00, 0x60, 0x60, 0x00, 0x00,  // .
  0x20, 0x10, 0x08, 0x04, 0x02,  // /
  0x3E, 0x51, 0x49, 0x45, 0x3E,  // 0
  0x00, 0x42, 0x7F, 0x40, 0x00,  // 1
  0x42, 0x61, 0x51, 0x49, 0x46,  // 2
  0x21, 0x41, 0x45, 0x4B, 0x31,  // 3
  0x18, 0x14, 0x12, 0x7F, 0x10,  // 4
  0x27, 0x45, 0x45, 0x45, 0x39,  // 5
  0x3C, 0x4A, 0x49, 0x49, 0x30,  // 6
  0x01, 0x71, 0x09, 0x05, 0x03,  // 7
  0x36, 0x49, 0x49, 0x49, 0x36,  // 8
  0x06, 0x49, 0x49, 0x29, 0x1E,  // 9
  0x00, 0x36, 0x36, 0x00, 0x00,  // :
  0x00, 0x56, 0x36, 0x00, 0x00,  // ;
  0x00, 0x08, 0x14, 0x22, 0x41,  // <
  0x14, 0x14, 0x14, 0x14, 0x14,  // =
  0x41, 0x22, 0x14, 0x08, 0x00,  // >
  0x02, 0x01, 0x51, 0x09, 0x06,  // ?
  0x32, 0x49, 0x79, 0x41, 0x3E,  // @
  0x7E, 0x11, 0x11, 0x11, 0x7E,  // A
  0x7F, 0x49, 0x49, 0x49, 0x36,  // B
  0x3E, 0x41, 0x41, 0x41, 0x22,  // C
  0x7F, 0x41, 0x41, 0x22, 0x1C,  // D
  0x7F, 0x49, 0x49, 0x49, 0x41,  // E
  0x7F, 0x09, 0x09, 0x01, 0x01,  // F
  0x3E, 0x41, 0x41, 0x51, 0x32,  // G
  0x7F, 0x08, 0x08, 0x08, 0x7F,  // H
  0x00, 0x41, 0x7F, 0x41, 0x00,  // I
  0x20, 0x40, 0x41, 0x3F, 0x01,  // J
  0x7F, 0x08, 0x14, 0x22, 0x41,  // K
  0x7F, 0x40, 0x40, 0x40, 0x40,  // L
  0x7F, 0x02, 0x04, 0x02, 0x7F,  // M
  0x7F, 0x04, 0x08, 0x10, 0x7F,  // N
  0x3E, 0x41, 0x41, 0x41, 0x3E,  // O
  0x7F, 0x09, 0x09, 0x09, 0x06,  // P
  0x3E, 0x41, 0x51, 0x21, 0x5E,  // Q
  0x7F, 0x09, 0x19, 0x29, 0x46,  // R
  0x46, 0x49, 0x49, 0x49, 0x31,  // S
  0x01, 0x01, 0x7F, 0x01, 0x01,  // T
  0x3F, 0x40, 0x40, 0x40, 0x3F,  // U
  0x1F, 0x20, 0x40, 0x20, 0x1F,  // V
  0x7F, 0x20, 0x18, 0x20, 0x7F,  // W
  0x63, 0x14, 0x08, 0x14, 0x63,  // X
  0x03, 0x04, 0x78, 0x04, 0x03,  // Y
  0x61, 0x51, 0x49, 0x45, 0x43,  // Z
  0x00, 0x7F, 0x41, 0x41, 0x00,  // [
  0x02, 0x04, 0x08, 0x10, 0x20,  // backslash
  0x00, 0x41, 0x41, 0x7F, 0x00,  // ]
  0x04, 0x02, 0x01, 0x02, 0x04,  // ^
  0x40, 0x40, 0x40, 0x40, 0x40,  // _
  0x00, 0x01, 0x02, 0x04, 0x00,  // `
  0x20, 0x54, 0x54, 0x54, 0x78,  // a
  0x7F, 0x48, 0x44, 0x44, 0x38,  // b
  0x38, 0x44, 0x44, 0x44, 0x20,  // c
  0x38, 0x44, 0x44, 0x48, 0x7F,  // d
  0x38, 0x54, 0x54, 0x54, 0x18,  // e
  0x08, 0x7E, 0x09, 0x01, 0x02,  // f
  0x08, 0x14, 0x54, 0x54, 0x3C,  // g
  0x7F, 0x08, 0x04, 0x04, 0x78,  // h
  0x00, 0x44, 0x7D, 0x40, 0x00,  // i
  0x20, 0x40, 0x44, 0x3D, 0x00,  // j
  0x00, 0x7F, 0x10, 0x28, 0x44,  // k
  0x00, 0x41, 0x7F, 0x40, 0x00,  // l
  0x7C, 0x04, 0x18, 0x04, 0x78,  // m
  0x7C, 0x08, 0x04, 0x04, 0x78,  // n
  0x38, 0x44, 0x44, 0x44, 0x38,  // o
  0x7C, 0x14, 0x14, 0x14, 0x08,  // p
  0x08, 0x14, 0x14, 0x18, 0x7C,  // q
  0x7C, 0x08, 0x04, 0x04, 0x08,  // r
  0x48, 0x54, 0x54, 0x54, 0x20,  // s
  0x04, 0x3F, 0x44, 0x40, 0x20,  // t
  0x3C, 0x40, 0x40, 0x20, 0x7C,  // u
  0x1C, 0x20, 0x40, 0x20, 0x1C,  // v
  0x3C, 0x40, 0x30, 0x40, 0x3C,  // w
  0x44, 0x28, 0x10, 0x28, 0x44,  // x
  0x0C, 0x50, 0x50, 0x50, 0x3C,  // y
  0x44, 0x64, 0x54, 0x4C, 0x44,  // z
  0x00, 0x08, 0x36, 0x41, 0x00,  // {
  0x00, 0x00, 0x7F, 0x00, 0x00,  // |
  0x00, 0x41, 0x36, 0x08, 0x00,  // }
  0x08, 0x04, 0x08, 0x10, 0x08,  // ~
  0x00, 0x00, 0x00, 0x00, 0x00,  // 0x7f
};

static const uint8_t DEGREE[5] = {0x06, 0x09, 0x09, 0x06, 0x00};

static inline void swap16(int16_t &a, int16_t &b) { int16_t t = a; a = b; b = t; }

void Adafruit_GFX::drawFastVLine(int16_t x, int16_t y, int16_t h, uint16_t c) { for (int16_t i = 0; i < h; i++) drawPixel(x, y + i, c); }
void Adafruit_GFX::drawFastHLine(int16_t x, int16_t y, int16_t w, uint16_t c) { for (int16_t i = 0; i < w; i++) drawPixel(x + i, y, c); }
void Adafruit_GFX::fillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t c) { for (int16_t i = 0; i < w; i++) drawFastVLine(x + i, y, h, c); }
void Adafruit_GFX::drawLine(int16_t x0, int16_t y0, int16_t x1, int16_t y1, uint16_t c) {
  bool steep = abs(y1 - y0) > abs(x1 - x0);
  if (steep) { swap16(x0, y0); swap16(x1, y1); }
  if (x0 > x1) { swap16(x0, x1); swap16(y0, y1); }
  int16_t dx = x1 - x0, dy = abs(y1 - y0), err = dx / 2, ystep = y0 < y1 ? 1 : -1;
  for (; x0 <= x1; x0++) {
    if (steep) drawPixel(y0, x0, c); else drawPixel(x0, y0, c);
    err -= dy;
    if (err < 0) { y0 += ystep; err += dx; }
  }
}
void Adafruit_GFX::drawRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t c) {
  drawFastHLine(x, y, w, c); drawFastHLine(x, y + h - 1, w, c); drawFastVLine(x, y, h, c); drawFastVLine(x + w - 1, y, h, c);
}
void Adafruit_GFX::drawCircle(int16_t x0, int16_t y0, int16_t r, uint16_t c) {
  int16_t f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r;
  drawPixel(x0, y0 + r, c); drawPixel(x0, y0 - r, c); drawPixel(x0 + r, y0, c); drawPixel(x0 - r, y0, c);
  while (x < y) {
    if (f >= 0) { y--; ddy += 2; f += ddy; }
    x++; ddx += 2; f += ddx;
    drawPixel(x0 + x, y0 + y, c); drawPixel(x0 - x, y0 + y, c); drawPixel(x0 + x, y0 - y, c); drawPixel(x0 - x, y0 - y, c);
    drawPixel(x0 + y, y0 + x, c); drawPixel(x0 - y, y0 + x, c); drawPixel(x0 + y, y0 - x, c); drawPixel(x0 - y, y0 - x, c);
  }
}
void Adafruit_GFX::fillCircle(int16_t x0, int16_t y0, int16_t r, uint16_t c) {
  for (int16_t dy = -r; dy <= r; dy++) {
    int16_t dx = (int16_t)sqrtf((float)(r * r - dy * dy) + 0.25f);
    drawFastHLine(x0 - dx, y0 + dy, 2 * dx + 1, c);
  }
}
void Adafruit_GFX::drawTriangle(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t x2, int16_t y2, uint16_t c) {
  drawLine(x0, y0, x1, y1, c); drawLine(x1, y1, x2, y2, c); drawLine(x2, y2, x0, y0, c);
}
void Adafruit_GFX::fillTriangle(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t x2, int16_t y2, uint16_t c) {
  if (y0 > y1) { swap16(y0, y1); swap16(x0, x1); }
  if (y1 > y2) { swap16(y2, y1); swap16(x2, x1); }
  if (y0 > y1) { swap16(y0, y1); swap16(x0, x1); }
  if (y0 == y2) { int16_t a = min(x0, min(x1, x2)), b = max(x0, max(x1, x2)); drawFastHLine(a, y0, b - a + 1, c); return; }
  for (int16_t y = y0; y <= y2; y++) {
    float xa = x0 + (float)(x2 - x0) * (y - y0) / (y2 - y0);
    float xb = y < y1 ? (y1 == y0 ? x0 : x0 + (float)(x1 - x0) * (y - y0) / (y1 - y0)) : (y2 == y1 ? x1 : x1 + (float)(x2 - x1) * (y - y1) / (y2 - y1));
    if (xa > xb) { float t = xa; xa = xb; xb = t; }
    drawFastHLine((int16_t)(xa + 0.5f), y, (int16_t)(xb + 0.5f) - (int16_t)(xa + 0.5f) + 1, c);
  }
}
void Adafruit_GFX::drawRoundRect(int16_t x, int16_t y, int16_t w, int16_t h, int16_t r, uint16_t c) {
  drawFastHLine(x + r, y, w - 2 * r, c); drawFastHLine(x + r, y + h - 1, w - 2 * r, c);
  drawFastVLine(x, y + r, h - 2 * r, c); drawFastVLine(x + w - 1, y + r, h - 2 * r, c);
  for (int16_t i = 0; i <= r; i++) {
    int16_t d = r - (int16_t)sqrtf((float)(r * r - (r - i) * (r - i)) + 0.25f);
    drawPixel(x + d, y + i, c); drawPixel(x + w - 1 - d, y + i, c); drawPixel(x + d, y + h - 1 - i, c); drawPixel(x + w - 1 - d, y + h - 1 - i, c);
  }
}
void Adafruit_GFX::fillRoundRect(int16_t x, int16_t y, int16_t w, int16_t h, int16_t r, uint16_t c) {
  for (int16_t i = 0; i < h; i++) {
    int16_t d = 0;
    if (i < r) d = r - (int16_t)sqrtf((float)(r * r - (r - i) * (r - i)) + 0.25f);
    else if (i >= h - r) d = r - (int16_t)sqrtf((float)(r * r - (i - (h - 1 - r)) * (i - (h - 1 - r))) + 0.25f);
    drawFastHLine(x + d, y + i, w - 2 * d, c);
  }
}
void Adafruit_GFX::drawBitmap(int16_t x, int16_t y, const uint8_t bm[], int16_t w, int16_t h, uint16_t c) {
  int16_t bw = (w + 7) / 8;
  for (int16_t j = 0; j < h; j++) for (int16_t i = 0; i < w; i++) if (bm[j * bw + i / 8] & (128 >> (i & 7))) drawPixel(x + i, y + j, c);
}
void Adafruit_GFX::drawBitmap(int16_t x, int16_t y, const uint8_t bm[], int16_t w, int16_t h, uint16_t c, uint16_t bg) {
  int16_t bw = (w + 7) / 8;
  for (int16_t j = 0; j < h; j++) for (int16_t i = 0; i < w; i++) drawPixel(x + i, y + j, (bm[j * bw + i / 8] & (128 >> (i & 7))) ? c : bg);
}
void Adafruit_GFX::drawChar(int16_t x, int16_t y, unsigned char ch, uint16_t c, uint16_t bg, uint8_t sx, uint8_t sy) {
  const uint8_t *g = (ch == 0xF7 || ch == 0xB0 || ch == 0xF8) ? DEGREE : (ch >= 32 && ch < 128) ? FONT[ch - 32] : FONT['?' - 32];
  for (int8_t i = 0; i < 6; i++) {
    uint8_t line = i < 5 ? g[i] : 0;
    for (int8_t j = 0; j < 8; j++, line >>= 1) {
      if (line & 1) { if (sx == 1 && sy == 1) drawPixel(x + i, y + j, c); else fillRect(x + i * sx, y + j * sy, sx, sy, c); }
      else if (bg != c) { if (sx == 1 && sy == 1) drawPixel(x + i, y + j, bg); else fillRect(x + i * sx, y + j * sy, sx, sy, bg); }
    }
  }
}
size_t Adafruit_GFX::write(uint8_t c) {
  if (c == '\n') { cursor_x = 0; cursor_y += textsize_y * 8; }
  else if (c != '\r') {
    if (wrap && cursor_x + textsize_x * 6 > _width) { cursor_x = 0; cursor_y += textsize_y * 8; }
    drawChar(cursor_x, cursor_y, c, textcolor, textbgcolor, textsize_x, textsize_y);
    cursor_x += textsize_x * 6;
  }
  return 1;
}
void Adafruit_GFX::getTextBounds(const char *s, int16_t x, int16_t y, int16_t *x1, int16_t *y1, uint16_t *w, uint16_t *h) {
  int16_t cx = x, cy = y, maxx = x, maxy = y;
  bool any = false;
  for (; *s; s++) {
    if (*s == '\n') { cx = 0; cy += textsize_y * 8; continue; }
    if (*s == '\r') continue;
    if (wrap && cx + textsize_x * 6 > _width) { cx = 0; cy += textsize_y * 8; }
    any = true;
    cx += textsize_x * 6;
    if (cx - 1 > maxx) maxx = cx - 1;
    if (cy + textsize_y * 8 - 1 > maxy) maxy = cy + textsize_y * 8 - 1;
  }
  *x1 = x; *y1 = y;
  *w = any ? maxx - x + 1 : 0; *h = any ? maxy - y + 1 : 0;
}

// ------------------------------------------------------------------------------------------------ the SSD1306
bool Adafruit_SSD1306::begin(uint8_t vcs, uint8_t a, bool reset, bool periphBegin) {
  (void)reset; (void)periphBegin;
  addr = a ? a : 0x3C;
  if (!buffer) buffer = (uint8_t *)malloc(WIDTH * ((HEIGHT + 7) / 8));
  if (!buffer) return false;
  clearDisplay();
  wire->beginTransmission(addr);
  if (wire->endTransmission() != 0) return false;            // nothing answers at that address
  const uint8_t init[] = {0xAE, 0xD5, 0x80, 0xA8, (uint8_t)(HEIGHT - 1), 0xD3, 0x00, 0x40, 0x8D, (uint8_t)(vcs == SSD1306_EXTERNALVCC ? 0x10 : 0x14),
                          0x20, 0x00, 0xA1, 0xC8, 0xDA, (uint8_t)(HEIGHT == 32 ? 0x02 : 0x12), 0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0x2E, 0xAF};
  for (uint8_t c : init) command(c);
  return true;
}
void Adafruit_SSD1306::display() {
  if (!buffer) return;
  const uint8_t setup[] = {0x22, 0x00, 0xFF, 0x21, 0x00, (uint8_t)(WIDTH - 1)};
  wire->beginTransmission(addr);
  wire->write((uint8_t)0x00);
  for (uint8_t c : setup) wire->write(c);
  wire->endTransmission();
  int n = WIDTH * ((HEIGHT + 7) / 8);
  for (int i = 0; i < n; i += 32) {
    wire->beginTransmission(addr);
    wire->write((uint8_t)0x40);
    for (int k = i; k < i + 32 && k < n; k++) wire->write(buffer[k]);
    wire->endTransmission();
  }
}
void Adafruit_SSD1306::drawPixel(int16_t x, int16_t y, uint16_t color) {
  if (!buffer) return;
  switch (rotation) {
    case 1: { int16_t t = x; x = WIDTH - 1 - y; y = t; break; }
    case 2: x = WIDTH - 1 - x; y = HEIGHT - 1 - y; break;
    case 3: { int16_t t = x; x = y; y = HEIGHT - 1 - t; break; }
  }
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  uint8_t &b = buffer[x + (y / 8) * WIDTH], m = 1 << (y & 7);
  if (color == SSD1306_WHITE) b |= m; else if (color == SSD1306_BLACK) b &= ~m; else b ^= m;
}
bool Adafruit_SSD1306::getPixel(int16_t x, int16_t y) {
  if (!buffer || x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return false;
  return buffer[x + (y / 8) * WIDTH] & (1 << (y & 7));
}
