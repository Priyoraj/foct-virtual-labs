// Small compatibility layer so typical lab programs (Turbo C / Dev-C++ habits) compile with Clang+WASI.
import { COLORS_H, GRAPHICS_H, GRAPHICS_RT } from "./graphics-h.js";

export const COMPAT_H = `/* FoCT Virtual Labs: included automatically */
#ifndef FOCT_COMPAT_H
#define FOCT_COMPAT_H
#if !defined(__cplusplus) && defined(__STDC_VERSION__) && __STDC_VERSION__ >= 201112L
char *gets(char *) __attribute__((deprecated("gets() is unsafe, prefer fgets(buf, sizeof buf, stdin)")));
#endif
#endif
`;

export const CONIO_H = `/* conio.h for FoCT Virtual Labs (subset of the Turbo C / Windows API) */
#ifndef FOCT_CONIO_H
#define FOCT_CONIO_H
#include <stdio.h>
#ifdef __cplusplus
extern "C" {
#endif
int getch(void);
int getche(void);
int kbhit(void);
void clrscr(void);
void gotoxy(int x, int y);
void textcolor(int color);
void textbackground(int color);
int putch(int c);
int cputs(const char *s);
int cprintf(const char *format, ...);
#ifdef __cplusplus
}
#endif
${COLORS_H}#endif
`;

export const DOS_H = `/* dos.h for FoCT Virtual Labs */
#ifndef FOCT_DOS_H
#define FOCT_DOS_H
#include <unistd.h>
#ifdef __cplusplus
extern "C" {
#endif
void delay(unsigned int milliseconds);
void sound(unsigned int frequency);
void nosound(void);
struct WORDREGS { unsigned short ax, bx, cx, dx, si, di, cflag, flags; };
struct BYTEREGS { unsigned char al, ah, bl, bh, cl, ch, dl, dh; };
union REGS { struct WORDREGS x; struct BYTEREGS h; };
int int86(int number, union REGS *in, union REGS *out);   /* INT 33H only: the mouse, with graphics.h */
#ifdef __cplusplus
}
#endif
#endif
`;

export const WINDOWS_H = `/* windows.h for FoCT Virtual Labs: only Sleep() is available in the browser */
#ifndef FOCT_WINDOWS_H
#define FOCT_WINDOWS_H
#ifdef __cplusplus
extern "C" {
#endif
void Sleep(unsigned long milliseconds);
#ifdef __cplusplus
}
#endif
#endif
`;

const STD_HEADERS = [
  "cassert", "cctype", "cerrno", "cfloat", "climits", "clocale", "cmath", "cstdarg",
  "cstddef", "cstdio", "cstdlib", "cstring", "ctime", "cwchar", "cwctype", "cinttypes", "cstdint", "cfenv",
  "algorithm", "array", "bitset", "chrono", "complex", "deque", "exception", "fstream", "functional",
  "initializer_list", "iomanip", "ios", "iosfwd", "iostream", "istream", "iterator", "limits", "list",
  "locale", "map", "memory", "new", "numeric", "optional", "ostream", "queue", "random", "ratio", "regex",
  "set", "sstream", "stack", "stdexcept", "streambuf", "string", "string_view", "system_error", "tuple",
  "type_traits", "typeindex", "typeinfo", "unordered_map", "unordered_set", "utility", "valarray",
  "variant", "vector", "any", "charconv", "bit", "compare", "concepts", "numbers", "span", "ranges",
];
export const BITS_STDCPP_H = `/* bits/stdc++.h for FoCT Virtual Labs (libc++, no threads) */
#ifndef FOCT_BITS_STDCPP_H
#define FOCT_BITS_STDCPP_H
${STD_HEADERS.map((h) => `#include <${h}>`).join("\n")}
#endif
`;

export const RT_C = `/* FoCT Virtual Labs runtime support, linked into every program */
#include <stdio.h>
#include <stdlib.h>
#include <stdarg.h>
#include <time.h>
#include <unistd.h>

/* a program may have a function of its own with one of these names */
#define WEAK __attribute__((weak))

__attribute__((import_module("foct"), import_name("system")))
extern int __foct_host_system(const char *command);

/* Show prompts such as printf("Enter n: ") before the program waits for input. */
__attribute__((constructor)) static void __foct_init(void) { setvbuf(stdout, NULL, _IONBF, 0); }

int system(const char *command) { return __foct_host_system(command); }

/* Keys: from the picture of a program with graphics.h (-2: there is none), else from the output panel. */
__attribute__((import_module("foct"), import_name("getch"))) extern int __foct_host_getch(void);
__attribute__((import_module("foct"), import_name("kbhit"))) extern int __foct_host_kbhit(void);
__attribute__((import_module("foct"), import_name("sound"))) extern void __foct_host_sound(unsigned int frequency);
__attribute__((import_module("foct"), import_name("int86"))) extern int __foct_host_int86(int number, const void *in, void *out);

WEAK char *gets(char *s) {
    int c; char *p = s;
    while ((c = getchar()) != EOF && c != '\\n') *p++ = (char)c;
    if (c == EOF && p == s) return NULL;
    *p = 0;
    return s;
}

WEAK int getch(void) { int c = __foct_host_getch(); return c == -2 ? getchar() : c; }
WEAK int getche(void) { int c = __foct_host_getch(); return c == -2 ? getchar() : putchar(c); }
WEAK int kbhit(void) { return __foct_host_kbhit(); }
WEAK void clrscr(void) { fputs("\\x1b[2J\\x1b[H", stdout); }
WEAK void gotoxy(int x, int y) { (void)x; (void)y; }
WEAK void textcolor(int c) { (void)c; }
WEAK void textbackground(int c) { (void)c; }
WEAK int putch(int c) { return putchar(c); }
WEAK int cputs(const char *s) { return fputs(s, stdout); }
WEAK int cprintf(const char *fmt, ...) { va_list ap; va_start(ap, fmt); int n = vprintf(fmt, ap); va_end(ap); return n; }
/* The C library here knows only UTC: the PC's time zone comes from the browser (seconds east of Greenwich). */
__attribute__((import_module("foct"), import_name("zone"))) extern int __foct_host_zone(double seconds);
WEAK struct tm *localtime_r(const time_t *t, struct tm *tm) { time_t s = *t + __foct_host_zone((double)*t); return gmtime_r(&s, tm); }
WEAK struct tm *localtime(const time_t *t) { static struct tm tm; return localtime_r(t, &tm); }
WEAK time_t mktime(struct tm *tm) {
    time_t t = timegm(tm);
    t -= __foct_host_zone((double)(t - __foct_host_zone((double)t)));
    localtime_r(&t, tm);
    return t;
}

WEAK void delay(unsigned int ms) { usleep(ms * 1000u); }
WEAK void Sleep(unsigned long ms) { usleep((useconds_t)(ms * 1000u)); }
WEAK void sound(unsigned int f) { __foct_host_sound(f); }
WEAK void nosound(void) { __foct_host_sound(0); }
WEAK int int86(int n, const void *in, void *out) { return __foct_host_int86(n, in, out); }
${GRAPHICS_RT}`;

/* Wraps main() of C++ programs: WebAssembly exceptions that nobody catches would otherwise
   leave the program silently; print what g++ programs print and exit like abort(). */
export const EH_WRAPPER_CPP = `#include <exception>
#include <typeinfo>
#include <cstdio>
#include <cxxabi.h>

extern "C" int __real___main_void(void);

static void foct_report(const char *raw, const char *what) {
    int status = 0;
    char *name = raw ? abi::__cxa_demangle(raw, nullptr, nullptr, &status) : nullptr;
    std::fflush(stdout);
    std::fprintf(stderr, "terminate called after throwing an instance of '%s'\\n",
                 status == 0 && name ? name : (raw ? raw : "unknown"));
    if (what) std::fprintf(stderr, "  what():  %s\\n", what);
}

extern "C" int __wrap___main_void(void) {
    try {
        return __real___main_void();
    } catch (const std::exception &e) {
        foct_report(typeid(e).name(), e.what());
    } catch (...) {
        std::type_info *t = abi::__cxa_current_exception_type();
        foct_report(t ? t->name() : nullptr, nullptr);
    }
    return 134;
}
`;

// Functions of Turbo C's string.h and stdlib.h that a standard C library does not have. turboHeader() gives a program
// the ones that it uses and does not define or declare itself: writing one's own strrev() or itoa() is a common exercise.
const fn = (head, body) => `static inline __attribute__((unused)) ${head} { ${body} }\n`;
const LOWER = "x = (unsigned char)*a++; y = (unsigned char)*b++; if (x >= 'A' && x <= 'Z') x += 32; if (y >= 'A' && y <= 'Z') y += 32;";
const compare = (name) => fn(`int ${name}(const char *a, const char *b)`, `int x, y; do { ${LOWER} } while (x == y && x); return x - y;`);
const compareN = (name) => fn(`int ${name}(const char *a, const char *b, __SIZE_TYPE__ n)`, `int x, y; for (; n > 0; n--) { ${LOWER} if (x != y || !x) return x - y; } return 0;`);
const changeCase = (name, from, to, by) => fn(`char *${name}(char *s)`, `char *p = s; for (; *p; p++) if (*p >= '${from}' && *p <= '${to}') *p += ${by}; return s;`);
const DIGITS = fn("char *foct_digits(unsigned long v, char *s, int base)", 'char t[33], *p = s; int i = 0; if (base >= 2 && base <= 36) { ' +
  'do t[i++] = "0123456789abcdefghijklmnopqrstuvwxyz"[v % base]; while (v /= base); } while (i) *p++ = t[--i]; *p = 0; return s;');
const toText = (name, type) => fn(`char *${name}(${type} v, char *s, int base)`,
  "if (v < 0 && base == 10) { *s = '-'; foct_digits(0ul - v, s + 1, 10); } else foct_digits(v, s, base); return s;");
const TURBO_C = {
  strrev: fn("char *strrev(char *s)", "char *a = s, *b = s, t; while (*b) b++; while (a < b && a < --b) { t = *a; *a++ = *b; *b = t; } return s;"),
  strupr: changeCase("strupr", "a", "z", -32), strlwr: changeCase("strlwr", "A", "Z", 32),
  stricmp: compare("stricmp"), strcmpi: compare("strcmpi"), strnicmp: compareN("strnicmp"), strncmpi: compareN("strncmpi"),
  strset: fn("char *strset(char *s, int c)", "char *p = s; while (*p) *p++ = c; return s;"),
  strnset: fn("char *strnset(char *s, int c, __SIZE_TYPE__ n)", "char *p = s; while (*p && n-- > 0) *p++ = c; return s;"),
  itoa: toText("itoa", "int"), ltoa: toText("ltoa", "long"),
  ultoa: fn("char *ultoa(unsigned long v, char *s, int base)", "return foct_digits(v, s, base);"),
  randomize: "#include <stdlib.h>\n#include <time.h>\n" + fn("void randomize(void)", "srand((unsigned)time(0));"),
  random: "#include <stdlib.h>\n#define random(n) (rand() % (n))\n",       // (POSIX has a random() without a number)
};
const codeOnly = (sources) => sources.join("\n;\n").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (m) => (m[0] === "/" ? " " : '""'));
export function turboHeader(sources) {
  const code = codeOnly(sources);
  const plain = code.replace(/^[ \t]*#.*$/gm, ";");
  const own = (name) => new RegExp(`#[ \t]*define[ \t]+${name}\\b`).test(code) || [...plain.matchAll(new RegExp(`(?:^|[;{}])([^;{}]*?)\\b${name}\\s*\\(`, "g"))]
    .some(([, before]) => /^\s*(?:[A-Za-z_]\w*[\s*&]+)+$/.test(before) && !/^\s*(?:return|else|do|goto|case)\b/.test(before));
  const used = Object.keys(TURBO_C).filter((name) => new RegExp(`(?<![\\w.:]|->)${name}\\s*\\(${name === "random" ? "\\s*[^\\s)]" : ""}`).test(plain) && !own(name));
  if (!used.length) return "";
  return "/* FoCT Virtual Labs: Turbo C functions that this program uses */\n" + (used.some((n) => /toa$/.test(n)) ? DIGITS : "") + used.map((n) => TURBO_C[n]).join("");
}

/** void main(): WebAssembly starts only a main() that returns int. The program's own main is compiled under another name
 *  (-Dmain=foct_main), and this source file has the real one. "" when the program has no void main(). */
export function voidMain(sources) {
  const m = /\bvoid\s+main\s*\(([^()]*)\)\s*(?:[\w\s*,[\]]+;\s*)*\{/.exec(codeOnly(sources));
  if (!m) return "";
  const n = /^\s*(?:void)?\s*$/.test(m[1]) ? 0 : m[1].split(",").length;
  return `#undef main
extern char **environ;
void foct_main(${["int", "char **", "char **"].slice(0, n).join(", ") || "void"});
int main(int argc, char **argv) { (void)argc; (void)argv; foct_main(${["argc", "argv", "environ"].slice(0, n).join(", ")}); return 0; }
`;
}

/** Programs written for Turbo C++: a C++ main() may be void in them. */
const TURBO_HEADERS = /^[ \t]*#[ \t]*include[ \t]*[<"](?:graphics|conio|dos|iostream|fstream|iomanip)\.h[>"]/m;
export const isTurbo = (sources) => sources.some((text) => TURBO_HEADERS.test(text));
export const usesGraphics = (sources) => sources.some((text) => /^[ \t]*#[ \t]*include[ \t]*[<"]graphics\.h[>"]/m.test(text));

/** while(1); at the end of a graphics program keeps its picture on a DOS screen. Here such a loop has to sleep, or the
 *  last lines drawn would never appear. do { ... } while(1); stays as it is. */
export function restingLoops(text) {
  return text.replace(/([;{)}]|\belse)(\s*)(while\s*\(\s*(?:1|true)\s*\)|for\s*\(\s*;\s*;\s*\))(\s*);/g, (all, before, gap, loop, end, at) => {
    if (before === "}" && loop[0] === "w") {
      let depth = 0, i = at;
      for (; i >= 0; i--) if (text[i] === "}") depth++; else if (text[i] === "{" && !--depth) break;
      if (/\bdo\s*$/.test(text.slice(0, Math.max(0, i)))) return all;
    }
    return `${before}${gap}${loop}${end}delay(20);`;
  });
}

// The old names of C++'s headers, which Turbo C++ programs use without "using namespace std"
const OLD_CPP = (name) => `/* ${name}.h for FoCT Virtual Labs */\n#include <${name}>\nusing namespace std;\n`;

export const INCLUDE_DIR = {
  "graphics.h": GRAPHICS_H,
  "iostream.h": OLD_CPP("iostream"),
  "fstream.h": OLD_CPP("fstream"),
  "iomanip.h": OLD_CPP("iomanip"),
  "foct_compat.h": COMPAT_H,
  "conio.h": CONIO_H,
  "dos.h": DOS_H,
  "windows.h": WINDOWS_H,
  bits: { "stdc++.h": BITS_STDCPP_H },
};
