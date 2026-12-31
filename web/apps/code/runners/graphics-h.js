// graphics.h, the graphics library of Turbo C (BGI), for programs of the C and C++ labs. The functions are imports of
// the program: graphics.js draws, in the program's worker, and the page shows the picture (../graphics.js).
// Turbo C's names and numbers, and those of WinBGIm, the version of it for Dev-C++ and Code::Blocks.

/** enum COLORS stands in conio.h and in graphics.h. */
export const COLORS_H = `#ifndef FOCT_COLORS
#define FOCT_COLORS
enum COLORS { BLACK, BLUE, GREEN, CYAN, RED, MAGENTA, BROWN, LIGHTGRAY, DARKGRAY,
              LIGHTBLUE, LIGHTGREEN, LIGHTCYAN, LIGHTRED, LIGHTMAGENTA, YELLOW, WHITE };
#endif
`;

const FUNCTIONS = `
void initgraph(int *graphdriver, int *graphmode, const char *path)
void closegraph(void)
void detectgraph(int *graphdriver, int *graphmode)
int graphresult(void)
void graphdefaults(void)
void cleardevice(void)
void clearviewport(void)
void restorecrtmode(void)
void setgraphmode(int mode)
int getgraphmode(void)
int getmaxmode(void)
void getmoderange(int graphdriver, int *lomode, int *himode)
int getmaxx(void)
int getmaxy(void)
int getmaxcolor(void)
int getx(void)
int gety(void)
void moveto(int x, int y)
void moverel(int dx, int dy)
void line(int x1, int y1, int x2, int y2)
void lineto(int x, int y)
void linerel(int dx, int dy)
void rectangle(int left, int top, int right, int bottom)
void bar(int left, int top, int right, int bottom)
void bar3d(int left, int top, int right, int bottom, int depth, int topflag)
void circle(int x, int y, int radius)
void arc(int x, int y, int stangle, int endangle, int radius)
void ellipse(int x, int y, int stangle, int endangle, int xradius, int yradius)
void fillellipse(int x, int y, int xradius, int yradius)
void pieslice(int x, int y, int stangle, int endangle, int radius)
void sector(int x, int y, int stangle, int endangle, int xradius, int yradius)
void drawpoly(int numpoints, const int *points)
void fillpoly(int numpoints, const int *points)
void floodfill(int x, int y, int border)
void putpixel(int x, int y, int color)
unsigned int getpixel(int x, int y)
void setcolor(int color)
int getcolor(void)
void setbkcolor(int color)
int getbkcolor(void)
void setfillstyle(int pattern, int color)
void setfillpattern(const char *pattern, int color)
void getfillpattern(char *pattern)
void setlinestyle(int linestyle, unsigned int pattern, int thickness)
void setwritemode(int mode)
void setpalette(int colornum, int color)
void setrgbpalette(int colornum, int red, int green, int blue)
int getpalettesize(void)
void setviewport(int left, int top, int right, int bottom, int clip)
void setactivepage(int page)
void setvisualpage(int page)
void setaspectratio(int xasp, int yasp)
void getaspectratio(int *xasp, int *yasp)
void outtext(const char *text)
void outtextxy(int x, int y, const char *text)
void settextstyle(int font, int direction, int charsize)
void settextjustify(int horiz, int vert)
void setusercharsize(int multx, int divx, int multy, int divy)
int textwidth(const char *text)
int textheight(const char *text)
unsigned int imagesize(int left, int top, int right, int bottom)
void getimage(int left, int top, int right, int bottom, void *bitmap)
void putimage(int left, int top, const void *bitmap, int op)
void getpalette(struct palettetype *palette)
void setallpalette(const struct palettetype *palette)
void getarccoords(struct arccoordstype *arccoords)
void getfillsettings(struct fillsettingstype *fillinfo)
void getlinesettings(struct linesettingstype *lineinfo)
void gettextsettings(struct textsettingstype *textinfo)
void getviewsettings(struct viewporttype *viewport)
int foct_initwindow(int width, int height, const char *title)
void swapbuffers(void)
int mousex(void)
int mousey(void)
int ismouseclick(int kind)
void clearmouseclick(int kind)
void foct_getmouseclick(int kind, int *x, int *y)
int converttorgb(int color)
`;

const declare = (line) => {
  const name = /(\w+)\(/.exec(line)[1];
  return `__attribute__((import_module("bgi"), import_name("${name}"))) extern ${line};`;
};

export const GRAPHICS_H = `/* graphics.h for FoCT Virtual Labs: the graphics library of Turbo C (BGI). The picture appears above the output. */
#ifndef FOCT_GRAPHICS_H
#define FOCT_GRAPHICS_H
#include <stdlib.h>
#ifndef far
#define far
#define near
#define huge
#endif
${COLORS_H}
enum graphics_errors { grOk = 0, grNoInitGraph = -1, grNotDetected = -2, grFileNotFound = -3, grInvalidDriver = -4,
  grNoLoadMem = -5, grNoScanMem = -6, grNoFloodMem = -7, grFontNotFound = -8, grNoFontMem = -9, grInvalidMode = -10,
  grError = -11, grIOerror = -12, grInvalidFont = -13, grInvalidFontNum = -14, grInvalidVersion = -18 };
enum graphics_drivers { CURRENT_DRIVER = -1, DETECT, CGA, MCGA, EGA, EGA64, EGAMONO, IBM8514, HERCMONO, ATT400, VGA, PC3270 };
enum graphics_modes { CGAC0 = 0, CGAC1 = 1, CGAC2 = 2, CGAC3 = 3, CGAHI = 4, MCGAC0 = 0, MCGAC1 = 1, MCGAC2 = 2, MCGAC3 = 3,
  MCGAMED = 4, MCGAHI = 5, EGALO = 0, EGAHI = 1, EGA64LO = 0, EGA64HI = 1, EGAMONOHI = 0, HERCMONOHI = 0, ATT400C0 = 0,
  ATT400C1 = 1, ATT400C2 = 2, ATT400C3 = 3, ATT400MED = 4, ATT400HI = 5, VGALO = 0, VGAMED = 1, VGAHI = 2, PC3270HI = 0,
  IBM8514LO = 0, IBM8514HI = 1 };
enum EGA_COLORS { EGA_BLACK = 0, EGA_BLUE = 1, EGA_GREEN = 2, EGA_CYAN = 3, EGA_RED = 4, EGA_MAGENTA = 5, EGA_BROWN = 20,
  EGA_LIGHTGRAY = 7, EGA_DARKGRAY = 56, EGA_LIGHTBLUE = 57, EGA_LIGHTGREEN = 58, EGA_LIGHTCYAN = 59, EGA_LIGHTRED = 60,
  EGA_LIGHTMAGENTA = 61, EGA_YELLOW = 62, EGA_WHITE = 63 };
enum line_styles { SOLID_LINE, DOTTED_LINE, CENTER_LINE, DASHED_LINE, USERBIT_LINE };
enum line_widths { NORM_WIDTH = 1, THICK_WIDTH = 3 };
enum font_names { DEFAULT_FONT, TRIPLEX_FONT, SMALL_FONT, SANS_SERIF_FONT, GOTHIC_FONT, SCRIPT_FONT, SIMPLEX_FONT,
  TRIPLEX_SCR_FONT, COMPLEX_FONT, EUROPEAN_FONT, BOLD_FONT };
enum fill_patterns { EMPTY_FILL, SOLID_FILL, LINE_FILL, LTSLASH_FILL, SLASH_FILL, BKSLASH_FILL, LTBKSLASH_FILL, HATCH_FILL,
  XHATCH_FILL, INTERLEAVE_FILL, WIDE_DOT_FILL, CLOSE_DOT_FILL, USER_FILL };
enum putimage_ops { COPY_PUT, XOR_PUT, OR_PUT, AND_PUT, NOT_PUT };
enum text_just { LEFT_TEXT = 0, CENTER_TEXT = 1, RIGHT_TEXT = 2, BOTTOM_TEXT = 0, TOP_TEXT = 2 };
#define HORIZ_DIR 0
#define VERT_DIR 1
#define USER_CHAR_SIZE 0
#define MAXCOLORS 15
struct palettetype { unsigned char size; signed char colors[MAXCOLORS + 1]; };
struct linesettingstype { int linestyle; unsigned int upattern; int thickness; };
struct textsettingstype { int font; int direction; int charsize; int horiz; int vert; };
struct fillsettingstype { int pattern; int color; };
struct pointtype { int x, y; };
struct viewporttype { int left, top, right, bottom; int clip; };
struct arccoordstype { int x, y; int xstart, ystart, xend, yend; };
typedef unsigned char fillpatterntype[8];

/* WinBGIm: mouse and keys */
enum foct_mouse { WM_MOUSEMOVE = 512, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_LBUTTONDBLCLK, WM_RBUTTONDOWN, WM_RBUTTONUP,
  WM_RBUTTONDBLCLK, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MBUTTONDBLCLK, NO_CLICK = -1 };
enum foct_keys { KEY_F1 = 59, KEY_F2, KEY_F3, KEY_F4, KEY_F5, KEY_F6, KEY_F7, KEY_F8, KEY_F9, KEY_F10, KEY_HOME = 71, KEY_UP,
  KEY_PGUP, KEY_LEFT = 75, KEY_CENTER, KEY_RIGHT, KEY_END = 79, KEY_DOWN, KEY_PGDN, KEY_INSERT, KEY_DELETE };
#define COLOR(r, g, b) (0x2000000 | ((r) & 255) | (((g) & 255) << 8) | (((b) & 255) << 16))
#define IS_BGI_COLOR(v) ((v) >= 0 && (v) < 16)
#define IS_RGB_COLOR(v) (((v) & 0x2000000) != 0)
#define RED_VALUE(v) (converttorgb(v) & 255)
#define GREEN_VALUE(v) ((converttorgb(v) >> 8) & 255)
#define BLUE_VALUE(v) ((converttorgb(v) >> 16) & 255)
#define getwindowwidth() (getmaxx() + 1)
#define getwindowheight() (getmaxy() + 1)
#define getmaxwidth() 1024
#define getmaxheight() 768

#ifdef __cplusplus
extern "C" {
#endif
${FUNCTIONS.trim().split("\n").map(declare).join("\n")}
char *grapherrormsg(int errorcode);
char *getdrivername(void);
char *getmodename(int mode);
struct palettetype *getdefaultpalette(void);
void delay(unsigned int milliseconds);
int getch(void);
int kbhit(void);
#ifdef __cplusplus
}
static inline int initwindow(int width, int height, const char *title = "Graphics", int = 0, int = 0, bool = false, bool = true) {
  return foct_initwindow(width, height, title);
}
static inline void closegraph(int) { closegraph(); }
static inline void getmouseclick(int kind, int &x, int &y) { foct_getmouseclick(kind, &x, &y); }
#else
#define initwindow(width, height, ...) foct_initwindow(width, height, "Graphics")
#define getmouseclick(kind, x, y) foct_getmouseclick(kind, &(x), &(y))
#endif
#define registerbgidriver(driver) 0
#define registerfarbgidriver(driver) 0
#define registerbgifont(font) 0
#define registerfarbgifont(font) 0
#define installuserfont(name) SANS_SERIF_FONT
#define setgraphbufsize(size) 4096
#endif
`;

/** The parts of graphics.h that are easier in C. In the runtime of every program; the linker leaves out what is not used. */
export const GRAPHICS_RT = `
WEAK char *grapherrormsg(int e) {
    switch (e) {
        case 0: return "No error";
        case -1: return "(BGI) graphics not installed (use initgraph)";
        case -2: return "Graphics hardware not detected";
        case -3: return "Device driver file not found";
        case -4: return "Invalid device driver file";
        case -10: return "Invalid graphics mode for selected driver";
        case -13: return "Invalid font file";
        case -14: return "Invalid font number";
    }
    return "Graphics error";
}
WEAK char *getdrivername(void) { return "EGAVGA"; }
WEAK char *getmodename(int mode) { return mode == 0 ? "640 x 200 VGA" : mode == 1 ? "640 x 350 VGA" : "640 x 480 VGA"; }
struct foct_palette { unsigned char size; signed char colors[16]; };
WEAK struct foct_palette *getdefaultpalette(void) {
    static struct foct_palette p = { 16, { 0, 1, 2, 3, 4, 5, 20, 7, 56, 57, 58, 59, 60, 61, 62, 63 } };
    return &p;
}
`;
