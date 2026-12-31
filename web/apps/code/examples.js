// FoCT code IDE: the example programs of each language (the "..." menu). During an exam the lab server sends
// this file empty (server/exam_mode.py, EXAMPLE_STUBS), so no lab has examples then.
import { CPP_HELLO, C_HELLO, JAVA_HELLO, PY_HELLO, R_HELLO } from "./langs.js";
import { EXAMPLES as LEX } from "./lexyacc-examples.js";

export const EXAMPLES = {
  c: {
      "Hello, World": C_HELLO,
      "Read two numbers (scanf)": `#include <stdio.h>

int main(void) {
    int a, b;
    printf("Enter two integers: ");
    scanf("%d %d", &a, &b);
    printf("Sum = %d\\n", a + b);
    printf("Product = %d\\n", a * b);
    if (b != 0)
        printf("Quotient = %.2f\\n", (double)a / b);
    return 0;
}
`,
      "Factorial and Fibonacci (recursion)": `#include <stdio.h>

long long factorial(int n) {
    return n <= 1 ? 1 : n * factorial(n - 1);
}

int fibonacci(int n) {
    return n < 2 ? n : fibonacci(n - 1) + fibonacci(n - 2);
}

int main(void) {
    int n;
    printf("Enter n: ");
    scanf("%d", &n);
    printf("%d! = %lld\\n", n, factorial(n));
    printf("First %d Fibonacci numbers:", n);
    for (int i = 0; i < n; i++)
        printf(" %d", fibonacci(i));
    printf("\\n");
    return 0;
}
`,
      "Bubble sort (arrays)": `#include <stdio.h>

void bubbleSort(int a[], int n) {
    for (int i = 0; i < n - 1; i++)
        for (int j = 0; j < n - 1 - i; j++)
            if (a[j] > a[j + 1]) {
                int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t;
            }
}

int main(void) {
    int n, a[100];
    printf("How many numbers? ");
    scanf("%d", &n);
    printf("Enter %d numbers: ", n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    bubbleSort(a, n);
    printf("Sorted:");
    for (int i = 0; i < n; i++) printf(" %d", a[i]);
    printf("\\n");
    return 0;
}
`,
      "Pointers: swap and arrays": `#include <stdio.h>

void swap(int *x, int *y) {
    int t = *x; *x = *y; *y = t;
}

int main(void) {
    int a = 10, b = 20;
    printf("Before swap: a = %d, b = %d\\n", a, b);
    swap(&a, &b);
    printf("After swap:  a = %d, b = %d\\n", a, b);

    int arr[] = {5, 10, 15, 20};
    int *p = arr;
    for (int i = 0; i < 4; i++)
        printf("*(p + %d) = %d at address %p\\n", i, *(p + i), (void *)(p + i));
    return 0;
}
`,
      "Structures: student records": `#include <stdio.h>
#include <string.h>

struct Student {
    int roll;
    char name[40];
    float marks;
};

int main(void) {
    struct Student s[3] = {
        {1, "Ananya", 88.5f}, {2, "Bikash", 92.0f}, {3, "Chandana", 79.5f}
    };
    int best = 0;
    printf("%-6s %-12s %s\\n", "Roll", "Name", "Marks");
    for (int i = 0; i < 3; i++) {
        printf("%-6d %-12s %.1f\\n", s[i].roll, s[i].name, s[i].marks);
        if (s[i].marks > s[best].marks) best = i;
    }
    printf("Topper: %s\\n", s[best].name);
    return 0;
}
`,
      "File handling (fopen / fprintf)": `#include <stdio.h>

int main(void) {
    FILE *fp = fopen("squares.txt", "w");
    if (!fp) { perror("fopen"); return 1; }
    for (int i = 1; i <= 10; i++)
        fprintf(fp, "%d %d\\n", i, i * i);
    fclose(fp);

    fp = fopen("squares.txt", "r");
    int n, sq, total = 0;
    while (fscanf(fp, "%d %d", &n, &sq) == 2)
        total += sq;
    fclose(fp);
    printf("Sum of squares 1..10 = %d\\n", total);
    printf("Open the Files tab to download squares.txt\\n");
    return 0;
}
`,
      "Matrix multiplication": `#include <stdio.h>

int main(void) {
    int a[2][3] = {{1, 2, 3}, {4, 5, 6}};
    int b[3][2] = {{7, 8}, {9, 10}, {11, 12}};
    int c[2][2] = {0};
    for (int i = 0; i < 2; i++)
        for (int j = 0; j < 2; j++)
            for (int k = 0; k < 3; k++)
                c[i][j] += a[i][k] * b[k][j];
    for (int i = 0; i < 2; i++) {
        for (int j = 0; j < 2; j++) printf("%5d", c[i][j]);
        printf("\\n");
    }
    return 0;
}
`,

    "Graphics: shapes and colours": `// Graphics: shapes and colours
// The picture appears above the output. Click it before you press keys.
#include <stdio.h>
#include <conio.h>
#include <graphics.h>

int main(void)
{
    int gd = DETECT, gm;
    int star[] = {500, 60, 515, 105, 562, 105, 524, 132, 538, 177, 500, 150, 462, 177, 476, 132, 438, 105, 485, 105};

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");      // 640 x 480 pixels, 16 colours

    setcolor(YELLOW);
    circle(100, 120, 60);                          // centre, radius
    setcolor(LIGHTCYAN);
    rectangle(200, 60, 390, 180);                  // left, top, right, bottom
    line(200, 60, 390, 180);
    line(390, 60, 200, 180);

    setcolor(WHITE);
    setfillstyle(SOLID_FILL, LIGHTRED);
    fillpoly(10, star);                            // 10 corners

    setfillstyle(HATCH_FILL, LIGHTGREEN);
    bar3d(60, 260, 160, 400, 25, 1);
    setfillstyle(SOLID_FILL, LIGHTBLUE);
    fillellipse(300, 330, 90, 50);
    setfillstyle(SOLID_FILL, BROWN);
    pieslice(510, 330, 30, 330, 70);               // from 30 to 330 degrees

    settextjustify(CENTER_TEXT, TOP_TEXT);
    outtextxy(100, 195, "circle");
    outtextxy(295, 195, "rectangle and lines");
    outtextxy(500, 195, "fillpoly");
    outtextxy(115, 415, "bar3d");
    outtextxy(300, 415, "fillellipse");
    outtextxy(510, 415, "pieslice");
    settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 3);
    outtextxy(320, 10, "Shapes of graphics.h");

    getch();                                       // wait for a key
    closegraph();
    return 0;
}
`,

    "Graphics: DDA line drawing algorithm": `// Graphics: DDA line drawing algorithm
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <conio.h>
#include <graphics.h>

void dda(int x1, int y1, int x2, int y2, int colour)
{
    int dx = x2 - x1, dy = y2 - y1;
    int steps = abs(dx) > abs(dy) ? abs(dx) : abs(dy);   // one pixel for each step
    float x = x1, y = y1;

    if (steps == 0) { putpixel(x1, y1, colour); return; }
    for (int i = 0; i <= steps; i++) {
        putpixel((int)floor(x + 0.5), (int)floor(y + 0.5), colour);
        x += (float)dx / steps;
        y += (float)dy / steps;
        delay(3);                                        // slowly, to see it grow
    }
}

int main(void)
{
    int gd = DETECT, gm, x1, y1, x2, y2;

    printf("Start point (x y), for example 50 60: ");
    scanf("%d %d", &x1, &y1);
    printf("End point (x y), for example 500 300: ");
    scanf("%d %d", &x2, &y2);

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    outtextxy(10, 10, "DDA line");
    dda(x1, y1, x2, y2, YELLOW);
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: Bresenham's line algorithm": `// Graphics: Bresenham's line algorithm (whole numbers only, for every slope)
#include <stdlib.h>
#include <conio.h>
#include <graphics.h>

void bresenham(int x1, int y1, int x2, int y2, int colour)
{
    int dx = abs(x2 - x1), dy = abs(y2 - y1);
    int sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
    int error = dx - dy;

    while (1) {
        putpixel(x1, y1, colour);
        if (x1 == x2 && y1 == y2) break;
        int e2 = 2 * error;
        if (e2 > -dy) { error -= dy; x1 += sx; }
        if (e2 <  dx) { error += dx; y1 += sy; }
    }
}

int main(void)
{
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    outtextxy(10, 10, "Bresenham lines from the middle to the border");

    int cx = getmaxx() / 2, cy = getmaxy() / 2;
    for (int x = 20; x <= 620; x += 40) {
        bresenham(cx, cy, x, 40, 1 + (x / 40) % 15);
        bresenham(cx, cy, x, 460, 1 + (x / 40) % 15);
        delay(60);
    }
    for (int y = 40; y <= 460; y += 30) {
        bresenham(cx, cy, 20, y, WHITE);
        bresenham(cx, cy, 620, y, WHITE);
        delay(60);
    }
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: midpoint circle algorithm": `// Graphics: midpoint circle algorithm
#include <stdio.h>
#include <conio.h>
#include <graphics.h>

// one point of the first octant gives eight points of the circle
void eightPoints(int xc, int yc, int x, int y, int colour)
{
    putpixel(xc + x, yc + y, colour);  putpixel(xc - x, yc + y, colour);
    putpixel(xc + x, yc - y, colour);  putpixel(xc - x, yc - y, colour);
    putpixel(xc + y, yc + x, colour);  putpixel(xc - y, yc + x, colour);
    putpixel(xc + y, yc - x, colour);  putpixel(xc - y, yc - x, colour);
}

void midpointCircle(int xc, int yc, int r, int colour)
{
    int x = 0, y = r, p = 1 - r;                 // p: the decision parameter
    while (x <= y) {
        eightPoints(xc, yc, x, y, colour);
        x++;
        if (p < 0)
            p += 2 * x + 1;                      // the midpoint is inside: keep y
        else {
            y--;
            p += 2 * (x - y) + 1;                // outside: one line further in
        }
        delay(8);
    }
}

int main(void)
{
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    outtextxy(10, 10, "Midpoint circle");
    line(0, 240, 639, 240);
    line(320, 0, 320, 479);
    for (int r = 40; r <= 200; r += 40)
        midpointCircle(320, 240, r, 8 + r / 40);
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: midpoint ellipse algorithm": `// Graphics: midpoint ellipse algorithm
#include <conio.h>
#include <graphics.h>

void fourPoints(int xc, int yc, int x, int y, int colour)
{
    putpixel(xc + x, yc + y, colour);  putpixel(xc - x, yc + y, colour);
    putpixel(xc + x, yc - y, colour);  putpixel(xc - x, yc - y, colour);
}

void midpointEllipse(int xc, int yc, long rx, long ry, int region1, int region2)
{
    long x = 0, y = ry, rx2 = rx * rx, ry2 = ry * ry;
    double p = ry2 - rx2 * ry + 0.25 * rx2;

    while (ry2 * x < rx2 * y) {                  // region 1: the slope is less than 1
        fourPoints(xc, yc, x, y, region1);
        x++;
        if (p < 0) p += 2 * ry2 * x + ry2;
        else { y--; p += 2 * ry2 * x - 2 * rx2 * y + ry2; }
        delay(6);
    }
    p = ry2 * (x + 0.5) * (x + 0.5) + rx2 * (y - 1.0) * (y - 1.0) - (double)rx2 * ry2;
    while (y >= 0) {                             // region 2: the slope is greater than 1
        fourPoints(xc, yc, x, y, region2);
        y--;
        if (p > 0) p += rx2 - 2 * rx2 * y;
        else { x++; p += 2 * ry2 * x - 2 * rx2 * y + rx2; }
        delay(6);
    }
}

int main(void)
{
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    outtextxy(10, 10, "Midpoint ellipse: region 1 is yellow, region 2 is light red");
    midpointEllipse(320, 240, 240, 130, YELLOW, LIGHTRED);
    midpointEllipse(320, 240, 90, 180, YELLOW, LIGHTRED);
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: boundary fill and flood fill": `// Graphics: boundary fill and flood fill, with a stack of our own
// (the recursive versions need a very deep recursion for large areas)
#include <conio.h>
#include <graphics.h>

#define MAX 200000
static int sx[MAX], sy[MAX], top;

void push(int x, int y) { if (top < MAX) { sx[top] = x; sy[top] = y; top++; } }

// fills up to a border of one colour
void boundaryFill(int x, int y, int fill, int border)
{
    int n = 0;
    top = 0;
    push(x, y);
    while (top > 0) {
        top--;
        x = sx[top]; y = sy[top];
        int c = getpixel(x, y);
        if (c == border || c == fill) continue;
        putpixel(x, y, fill);
        if (++n % 200 == 0) delay(5);
        push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
}

// replaces all connected pixels of one colour, whatever is around them
void floodFill(int x, int y, int fill, int old)
{
    int n = 0;
    if (fill == old) return;
    top = 0;
    push(x, y);
    while (top > 0) {
        top--;
        x = sx[top]; y = sy[top];
        if (getpixel(x, y) != old) continue;
        putpixel(x, y, fill);
        if (++n % 200 == 0) delay(5);
        push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
}

int main(void)
{
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");

    outtextxy(30, 90, "Boundary fill: one border colour");
    setcolor(WHITE);
    circle(180, 240, 70);
    rectangle(120, 180, 240, 300);
    boundaryFill(180, 240, LIGHTGREEN, WHITE);

    outtextxy(350, 90, "Flood fill: any border colours");
    setcolor(RED);    line(400, 170, 560, 170);
    setcolor(GREEN);  line(560, 170, 560, 310);
    setcolor(YELLOW); line(560, 310, 400, 310);
    setcolor(CYAN);   line(400, 310, 400, 170);
    floodFill(480, 240, LIGHTMAGENTA, BLACK);

    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: scan-line filling of a polygon": `// Graphics: scan-line filling of a polygon
#include <conio.h>
#include <graphics.h>

#define N 7
int px[N] = {120, 260, 330, 470, 540, 360, 230};
int py[N] = {120,  60, 180,  80, 330, 420, 300};

void scanFill(int colour)
{
    for (int y = 0; y <= getmaxy(); y++) {
        int cut[N], n = 0;
        for (int i = 0; i < N; i++) {            // where does this line cut the edges?
            int j = (i + 1) % N;
            int y1 = py[i], y2 = py[j], x1 = px[i], x2 = px[j];
            if ((y1 <= y && y < y2) || (y2 <= y && y < y1))
                cut[n++] = x1 + (y - y1) * (x2 - x1) / (y2 - y1);
        }
        for (int i = 0; i < n - 1; i++)          // sort the cuts from left to right
            for (int j = 0; j < n - 1 - i; j++)
                if (cut[j] > cut[j + 1]) { int t = cut[j]; cut[j] = cut[j + 1]; cut[j + 1] = t; }
        setcolor(colour);
        for (int i = 0; i + 1 < n; i += 2)       // fill between each pair
            line(cut[i], y, cut[i + 1], y);
        if (n) delay(8);
    }
}

int main(void)
{
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    outtextxy(10, 10, "Scan-line polygon fill");
    setcolor(WHITE);
    for (int i = 0; i < N; i++) line(px[i], py[i], px[(i + 1) % N], py[(i + 1) % N]);
    delay(500);
    scanFill(LIGHTCYAN);
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: 2D transformations": `// Graphics: translation, scaling, rotation, reflection and shearing with 3 x 3 matrices
#include <stdio.h>
#include <math.h>
#include <conio.h>
#include <graphics.h>

#define N 3
double shape[N][3] = {{100, 0, 1}, {160, 0, 1}, {130, 60, 1}};   // a triangle: x, y, 1

void draw(double p[N][3], int colour, const char *name)
{
    setcolor(colour);
    for (int i = 0; i < N; i++) {                                // (0, 0) is the middle, y goes up
        int j = (i + 1) % N;
        line(320 + p[i][0], 240 - p[i][1], 320 + p[j][0], 240 - p[j][1]);
    }
    outtextxy(320 + p[0][0], 246 - p[0][1], name);
}

void transform(double m[3][3], int colour, const char *name)
{
    double q[N][3];
    for (int i = 0; i < N; i++)
        for (int j = 0; j < 3; j++) {
            q[i][j] = 0;
            for (int k = 0; k < 3; k++) q[i][j] += shape[i][k] * m[k][j];
        }
    draw(q, colour, name);
}

int main(void)
{
    int gd = DETECT, gm;
    double a = 90 * M_PI / 180;
    double move[3][3]    = {{1, 0, 0}, {0, 1, 0}, {40, 120, 1}};
    double scale[3][3]   = {{1.6, 0, 0}, {0, 1.6, 0}, {0, 0, 1}};
    double turn[3][3]    = {{cos(a), sin(a), 0}, {-sin(a), cos(a), 0}, {0, 0, 1}};
    double mirror[3][3]  = {{-1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
    double shear[3][3]   = {{1, 0, 0}, {1, 1, 0}, {-60, -180, 1}};

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    setcolor(DARKGRAY);
    line(0, 240, 639, 240);
    line(320, 0, 320, 479);

    draw(shape, WHITE, "original");
    transform(move, YELLOW, "");
    outtextxy(440, 40, "translated by (40, 120)");
    transform(scale, LIGHTGREEN, "");
    outtextxy(530, 130, "scaled by 1.6");
    transform(turn, LIGHTCYAN, "rotated by 90");
    transform(mirror, LIGHTRED, "reflected");
    transform(shear, LIGHTMAGENTA, "sheared");
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: Cohen-Sutherland line clipping": `// Graphics: Cohen-Sutherland line clipping
#include <stdio.h>
#include <conio.h>
#include <graphics.h>

#define INSIDE 0
#define LEFT   1
#define RIGHT  2
#define BOTTOM 4
#define TOP    8

const int xmin = 180, ymin = 130, xmax = 460, ymax = 350;      // the window

int regionCode(double x, double y)
{
    int code = INSIDE;
    if (x < xmin) code |= LEFT;   else if (x > xmax) code |= RIGHT;
    if (y < ymin) code |= TOP;    else if (y > ymax) code |= BOTTOM;
    return code;
}

void clip(double x1, double y1, double x2, double y2)
{
    int c1 = regionCode(x1, y1), c2 = regionCode(x2, y2);
    while (1) {
        if (!(c1 | c2)) {                                      // both ends inside: draw it
            setcolor(LIGHTGREEN);
            line(x1, y1, x2, y2);
            return;
        }
        if (c1 & c2) return;                                   // both on the same outer side: nothing to see
        int out = c1 ? c1 : c2;
        double x, y;
        if (out & TOP)         { x = x1 + (x2 - x1) * (ymin - y1) / (y2 - y1); y = ymin; }
        else if (out & BOTTOM) { x = x1 + (x2 - x1) * (ymax - y1) / (y2 - y1); y = ymax; }
        else if (out & RIGHT)  { y = y1 + (y2 - y1) * (xmax - x1) / (x2 - x1); x = xmax; }
        else                   { y = y1 + (y2 - y1) * (xmin - x1) / (x2 - x1); x = xmin; }
        if (out == c1) { x1 = x; y1 = y; c1 = regionCode(x1, y1); }
        else           { x2 = x; y2 = y; c2 = regionCode(x2, y2); }
    }
}

int main(void)
{
    int gd = DETECT, gm;
    int lines[][4] = {{60, 100, 560, 400}, {100, 380, 600, 90}, {220, 200, 400, 300}, {30, 40, 600, 60}, {300, 60, 340, 440}, {60, 300, 250, 420}};
    int n = sizeof lines / sizeof lines[0];

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    rectangle(xmin, ymin, xmax, ymax);
    setcolor(DARKGRAY);
    for (int i = 0; i < n; i++) line(lines[i][0], lines[i][1], lines[i][2], lines[i][3]);
    setcolor(WHITE);
    outtextxy(10, 455, "Before clipping. Press a key.");
    getch();
    setfillstyle(SOLID_FILL, BLACK);
    bar(0, 450, 639, 479);
    for (int i = 0; i < n; i++) { clip(lines[i][0], lines[i][1], lines[i][2], lines[i][3]); delay(400); }
    setcolor(WHITE);
    rectangle(xmin, ymin, xmax, ymax);
    outtextxy(10, 455, "Green: what is left inside the window.");
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: Sutherland-Hodgman polygon clipping": `// Graphics: Sutherland-Hodgman polygon clipping
#include <conio.h>
#include <graphics.h>

#define MAX 40
typedef struct { double x, y; } Point;
const double xmin = 200, ymin = 120, xmax = 440, ymax = 340;

int inside(Point p, int edge)                    // 0 left, 1 right, 2 top, 3 bottom
{
    switch (edge) {
        case 0: return p.x >= xmin;
        case 1: return p.x <= xmax;
        case 2: return p.y >= ymin;
        default: return p.y <= ymax;
    }
}

Point cut(Point a, Point b, int edge)            // where the side a-b meets the edge of the window
{
    Point p;
    double m = (b.x != a.x) ? (b.y - a.y) / (b.x - a.x) : 0;
    if (edge < 2) {
        p.x = edge == 0 ? xmin : xmax;
        p.y = a.y + m * (p.x - a.x);
    } else {
        p.y = edge == 2 ? ymin : ymax;
        p.x = b.x != a.x ? a.x + (p.y - a.y) / m : a.x;
    }
    return p;
}

int clipEdge(Point in[], int n, Point out[], int edge)
{
    int m = 0;
    for (int i = 0; i < n; i++) {
        Point a = in[(i + n - 1) % n], b = in[i];
        if (inside(b, edge)) {
            if (!inside(a, edge)) out[m++] = cut(a, b, edge);
            out[m++] = b;
        } else if (inside(a, edge)) out[m++] = cut(a, b, edge);
    }
    return m;
}

void draw(Point p[], int n, int colour)
{
    setcolor(colour);
    for (int i = 0; i < n; i++) line(p[i].x, p[i].y, p[(i + 1) % n].x, p[(i + 1) % n].y);
}

int main(void)
{
    int gd = DETECT, gm, n = 5;
    Point p[MAX] = {{320, 50}, {520, 200}, {400, 420}, {150, 300}, {260, 220}}, q[MAX];

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    rectangle(xmin, ymin, xmax, ymax);
    draw(p, n, DARKGRAY);
    for (int edge = 0; edge < 4; edge++) {
        n = clipEdge(p, n, q, edge);
        for (int i = 0; i < n; i++) p[i] = q[i];
    }
    delay(700);
    setlinestyle(SOLID_LINE, 0, THICK_WIDTH);
    draw(p, n, YELLOW);
    outtextxy(10, 455, "Yellow: the polygon after clipping");
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: Bezier curve": `// Graphics: Bezier curve with four control points
#include <stdio.h>
#include <math.h>
#include <conio.h>
#include <graphics.h>

int main(void)
{
    int gd = DETECT, gm;
    int x[4] = {80, 200, 430, 560}, y[4] = {380, 80, 60, 360};
    char name[8];

    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    setcolor(DARKGRAY);
    setlinestyle(DASHED_LINE, 0, 1);
    for (int i = 0; i < 3; i++) line(x[i], y[i], x[i + 1], y[i + 1]);
    setlinestyle(SOLID_LINE, 0, 1);
    setcolor(LIGHTRED);
    for (int i = 0; i < 4; i++) {
        circle(x[i], y[i], 4);
        sprintf(name, "P%d", i);
        outtextxy(x[i] + 8, y[i] - 4, name);
    }
    for (double t = 0; t <= 1; t += 0.001) {
        double u = 1 - t;
        double px = u*u*u*x[0] + 3*u*u*t*x[1] + 3*u*t*t*x[2] + t*t*t*x[3];
        double py = u*u*u*y[0] + 3*u*u*t*y[1] + 3*u*t*t*y[2] + t*t*t*y[3];
        putpixel(px, py, YELLOW);
        delay(2);
    }
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: a moving car (animation)": `// Graphics: a moving car (animation). Press a key to stop it.
#include <conio.h>
#include <graphics.h>

void car(int x)
{
    setcolor(LIGHTRED);
    setfillstyle(SOLID_FILL, LIGHTRED);
    int body[] = {x, 340, x, 310, x + 35, 310, x + 60, 280, x + 120, 280, x + 145, 310, x + 180, 312, x + 180, 340};
    fillpoly(8, body);
    setcolor(BLACK);
    setfillstyle(SOLID_FILL, LIGHTCYAN);
    bar(x + 64, 286, x + 87, 308);
    bar(x + 93, 286, x + 116, 308);
    setfillstyle(SOLID_FILL, DARKGRAY);
    setcolor(WHITE);
    fillellipse(x + 40, 342, 17, 17);
    fillellipse(x + 140, 342, 17, 17);
    line(x + 40, 342, x + 40 + (x % 20 < 10 ? 15 : -15), 342 + (x % 40 < 20 ? 0 : 5));
    line(x + 140, 342, x + 140 + (x % 20 < 10 ? 15 : -15), 342 + (x % 40 < 20 ? 0 : 5));
}

int main(void)
{
    int gd = DETECT, gm, x = -180;
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");

    while (!kbhit()) {
        cleardevice();
        setfillstyle(SOLID_FILL, YELLOW);                       // the sun
        setcolor(YELLOW);
        fillellipse(560, 70, 30, 30);
        setcolor(WHITE);
        line(0, 360, 639, 360);                                 // the road
        for (int i = 0; i < 640; i += 60) line(i, 390, i + 30, 390);
        line(0, 420, 639, 420);
        car(x);
        x += 4;
        if (x > 640) x = -180;
        delay(25);
    }
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: a game with the arrow keys": `// Graphics: move the ball with the arrow keys, Esc ends the game
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <conio.h>
#include <graphics.h>

int main(void)
{
    int gd = DETECT, gm, x = 320, y = 240, fx = 450, fy = 150, points = 0;
    char text[40];

    srand(time(NULL));
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    while (1) {
        cleardevice();
        setcolor(WHITE);
        rectangle(20, 30, 619, 459);
        sprintf(text, "Points: %d    Arrow keys move, Esc ends", points);
        outtextxy(24, 12, text);
        setfillstyle(SOLID_FILL, LIGHTRED);
        fillellipse(fx, fy, 7, 7);                       // the fruit
        setfillstyle(SOLID_FILL, LIGHTGREEN);
        fillellipse(x, y, 14, 14);                       // the ball

        int key = getch();
        if (key == 27) break;
        if (key == 0) {                                  // special keys give 0 first, then their code
            key = getch();
            if (key == 72 && y > 50)  y -= 10;
            if (key == 80 && y < 440) y += 10;
            if (key == 75 && x > 40)  x -= 10;
            if (key == 77 && x < 600) x += 10;
        }
        if (abs(x - fx) < 20 && abs(y - fy) < 20) {      // caught
            points++;
            fx = 60 + rand() % 520;
            fy = 60 + rand() % 370;
        }
    }
    closegraph();
    printf("You caught %d.\\n", points);
    return 0;
}
`,

    "Graphics: a cube in 3D": `// Graphics: a cube turning in 3D (rotation and perspective projection)
#include <math.h>
#include <conio.h>
#include <graphics.h>

double corner[8][3] = {{-1, -1, -1}, {1, -1, -1}, {1, 1, -1}, {-1, 1, -1}, {-1, -1, 1}, {1, -1, 1}, {1, 1, 1}, {-1, 1, 1}};
int edge[12][2] = {{0, 1}, {1, 2}, {2, 3}, {3, 0}, {4, 5}, {5, 6}, {6, 7}, {7, 4}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};

int main(void)
{
    int gd = DETECT, gm, sx[8], sy[8];
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    for (double a = 0; !kbhit(); a += 0.03) {
        for (int i = 0; i < 8; i++) {
            double x = corner[i][0], y = corner[i][1], z = corner[i][2];
            double x1 = x * cos(a) + z * sin(a), z1 = -x * sin(a) + z * cos(a);            // about the y axis
            double y2 = y * cos(a / 2) - z1 * sin(a / 2), z2 = y * sin(a / 2) + z1 * cos(a / 2);   // about the x axis
            double d = 420 / (z2 + 4);                                                     // far things are smaller
            sx[i] = 320 + x1 * d;
            sy[i] = 240 - y2 * d;
        }
        cleardevice();
        for (int i = 0; i < 12; i++) {
            setcolor(i < 4 ? LIGHTRED : i < 8 ? LIGHTGREEN : YELLOW);
            line(sx[edge[i][0]], sy[edge[i][0]], sx[edge[i][1]], sy[edge[i][1]]);
        }
        setcolor(WHITE);
        outtextxy(10, 10, "A cube in 3D. Press a key to stop.");
        delay(30);
    }
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: analog clock": `// Graphics: analog clock (press a key to stop)
#include <stdio.h>
#include <math.h>
#include <time.h>
#include <conio.h>
#include <graphics.h>

void hand(double part, int length, int colour, int width)      // part of the full circle, 0 to 1
{
    double a = part * 2 * M_PI;
    setcolor(colour);
    setlinestyle(SOLID_LINE, 0, width);
    line(320, 240, 320 + length * sin(a), 240 - length * cos(a));
    setlinestyle(SOLID_LINE, 0, NORM_WIDTH);
}

int main(void)
{
    int gd = DETECT, gm;
    char text[20];
    initgraph(&gd, &gm, "C:\\\\TURBOC3\\\\BGI");
    settextjustify(CENTER_TEXT, CENTER_TEXT);
    while (!kbhit()) {
        time_t now = time(NULL);
        struct tm *t = localtime(&now);
        cleardevice();
        setcolor(LIGHTCYAN);
        circle(320, 240, 180);
        circle(320, 240, 184);
        for (int h = 1; h <= 12; h++) {
            double a = h * M_PI / 6;
            sprintf(text, "%d", h);
            outtextxy(320 + 160 * sin(a), 240 - 160 * cos(a), text);
        }
        hand((t->tm_hour % 12 + t->tm_min / 60.0) / 12, 90, WHITE, THICK_WIDTH);
        hand(t->tm_min / 60.0, 130, YELLOW, THICK_WIDTH);
        hand(t->tm_sec / 60.0, 145, LIGHTRED, NORM_WIDTH);
        strftime(text, sizeof text, "%H:%M:%S", t);
        setcolor(WHITE);
        outtextxy(320, 450, text);
        delay(200);
    }
    getch();
    closegraph();
    return 0;
}
`,
    },
  cpp: {
      "Hello, World": CPP_HELLO,
      "Classes and objects": `#include <iostream>
#include <string>
using namespace std;

class BankAccount {
    string owner;
    double balance;
public:
    BankAccount(string name, double initial) : owner(name), balance(initial) {}
    void deposit(double amount) { balance += amount; }
    bool withdraw(double amount) {
        if (amount > balance) return false;
        balance -= amount;
        return true;
    }
    void show() const { cout << owner << ": Rs. " << balance << endl; }
};

int main() {
    BankAccount acc("Priya", 1000);
    acc.deposit(500);
    if (!acc.withdraw(2000)) cout << "Insufficient balance!" << endl;
    acc.withdraw(300);
    acc.show();
    return 0;
}
`,
      "Inheritance and virtual functions": `#include <iostream>
#include <vector>
#include <memory>
using namespace std;

class Shape {
public:
    virtual double area() const = 0;
    virtual string name() const = 0;
    virtual ~Shape() = default;
};

class Circle : public Shape {
    double r;
public:
    explicit Circle(double r) : r(r) {}
    double area() const override { return 3.14159265 * r * r; }
    string name() const override { return "Circle"; }
};

class Rectangle : public Shape {
    double w, h;
public:
    Rectangle(double w, double h) : w(w), h(h) {}
    double area() const override { return w * h; }
    string name() const override { return "Rectangle"; }
};

int main() {
    vector<unique_ptr<Shape>> shapes;
    shapes.push_back(make_unique<Circle>(2.0));
    shapes.push_back(make_unique<Rectangle>(3.0, 4.5));
    for (const auto &s : shapes)
        cout << s->name() << " area = " << s->area() << '\\n';
    return 0;
}
`,
      "STL: vector, sort, map": `#include <iostream>
#include <vector>
#include <map>
#include <algorithm>
using namespace std;

int main() {
    vector<int> marks = {72, 95, 61, 88, 95, 40};
    sort(marks.begin(), marks.end(), greater<int>());
    cout << "Sorted (desc):";
    for (int m : marks) cout << ' ' << m;
    cout << "\\nHighest: " << marks.front() << ", Lowest: " << marks.back() << '\\n';

    map<string, int> wordCount;
    for (string w : {"lab", "code", "lab", "run", "code", "lab"}) wordCount[w]++;
    for (auto &[word, count] : wordCount)
        cout << word << " -> " << count << '\\n';
    return 0;
}
`,
      "Templates": `#include <iostream>
#include <string>
using namespace std;

template <typename T>
T maxOf(T a, T b) { return a > b ? a : b; }

template <typename T, int N>
class Stack {
    T items[N];
    int top = -1;
public:
    bool push(T x) { if (top == N - 1) return false; items[++top] = x; return true; }
    bool pop(T &x) { if (top < 0) return false; x = items[top--]; return true; }
};

int main() {
    cout << maxOf(3, 7) << ' ' << maxOf(2.5, 1.5) << ' ' << maxOf<string>("apple", "mango") << '\\n';
    Stack<int, 5> s;
    for (int i = 1; i <= 5; i++) s.push(i * 10);
    int x;
    while (s.pop(x)) cout << x << ' ';
    cout << '\\n';
}
`,
      "Operator overloading": `#include <iostream>
using namespace std;

class Complex {
    double re, im;
public:
    Complex(double r = 0, double i = 0) : re(r), im(i) {}
    Complex operator+(const Complex &o) const { return {re + o.re, im + o.im}; }
    Complex operator*(const Complex &o) const {
        return {re * o.re - im * o.im, re * o.im + im * o.re};
    }
    friend ostream &operator<<(ostream &os, const Complex &c) {
        return os << c.re << (c.im >= 0 ? " + " : " - ") << (c.im >= 0 ? c.im : -c.im) << "i";
    }
};

int main() {
    Complex a(2, 3), b(1, -4);
    cout << "a + b = " << a + b << endl;
    cout << "a * b = " << a * b << endl;
}
`,
      "Exception handling": `#include <iostream>
#include <stdexcept>
#include <vector>
using namespace std;

class InsufficientFunds : public runtime_error {
public:
    explicit InsufficientFunds(double need)
        : runtime_error("insufficient funds: need Rs. " + to_string((int)need) + " more") {}
};

class Account {
    double balance;
public:
    explicit Account(double b) : balance(b) {}
    void withdraw(double amount) {
        if (amount <= 0) throw invalid_argument("amount must be positive");
        if (amount > balance) throw InsufficientFunds(amount - balance);
        balance -= amount;
    }
    double getBalance() const { return balance; }
};

int main() {
    Account acc(5000);
    for (double amount : {1200.0, -50.0, 9000.0}) {
        try {
            acc.withdraw(amount);
            cout << "Withdrew " << amount << ", balance " << acc.getBalance() << endl;
        } catch (const InsufficientFunds &e) {
            cout << "Error: " << e.what() << endl;
        } catch (const exception &e) {
            cout << "Invalid request: " << e.what() << endl;
        }
    }
    try {
        vector<int> marks = {70, 80, 90};
        cout << marks.at(5) << endl;
    } catch (const out_of_range &e) {
        cout << "Caught out_of_range: index 5 does not exist" << endl;
    }
    return 0;
}
`,
      "Read input with cin": `#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    int age;
    cout << "What is your name? ";
    getline(cin, name);
    cout << "How old are you? ";
    cin >> age;
    cout << "Hello " << name << ", in 5 years you will be " << age + 5 << "." << endl;
}
`,
      "File streams (ofstream / ifstream)": `#include <iostream>
#include <fstream>
#include <string>
using namespace std;

int main() {
    ofstream out("notes.txt");
    out << "Line one\\nLine two\\nLine three\\n";
    out.close();

    ifstream in("notes.txt");
    string line;
    int n = 0;
    while (getline(in, line)) cout << ++n << ": " << line << '\\n';
    cout << "Download notes.txt from the Files tab." << endl;
}
`,

    "Graphics: shapes as classes": `// Graphics: shapes as classes (inheritance and virtual functions)
#include <iostream>
#include <memory>
#include <vector>
#include <conio.h>
#include <graphics.h>
using namespace std;

class Shape {
protected:
    int x, y, colour;
public:
    Shape(int x, int y, int colour) : x(x), y(y), colour(colour) {}
    virtual ~Shape() {}
    virtual void draw() const = 0;                    // every shape draws itself
    virtual double area() const = 0;
    void move(int dx, int dy) { x += dx; y += dy; }
};

class Circle : public Shape {
    int r;
public:
    Circle(int x, int y, int r, int colour) : Shape(x, y, colour), r(r) {}
    void draw() const override {
        setcolor(WHITE);
        setfillstyle(SOLID_FILL, colour);
        fillellipse(x, y, r, r);
    }
    double area() const override { return 3.14159265 * r * r; }
};

class Box : public Shape {
    int w, h;
public:
    Box(int x, int y, int w, int h, int colour) : Shape(x, y, colour), w(w), h(h) {}
    void draw() const override {
        setcolor(WHITE);
        setfillstyle(SOLID_FILL, colour);
        bar3d(x, y, x + w, y + h, 0, 0);
    }
    double area() const override { return double(w) * h; }
};

int main() {
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "");

    vector<unique_ptr<Shape>> shapes;
    shapes.push_back(make_unique<Circle>(100, 120, 50, LIGHTRED));
    shapes.push_back(make_unique<Box>(200, 70, 120, 80, LIGHTGREEN));
    shapes.push_back(make_unique<Circle>(60, 300, 30, YELLOW));
    shapes.push_back(make_unique<Box>(160, 280, 60, 120, LIGHTBLUE));

    for (int step = 0; step < 60; step++) {
        cleardevice();
        for (auto &s : shapes) { s->draw(); s->move(5, 0); }
        delay(30);
    }
    for (auto &s : shapes) cout << "area: " << s->area() << endl;
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: fractals (Koch, Sierpinski)": `// Graphics: fractals with recursion (Koch snowflake and Sierpinski triangle)
#include <cmath>
#include <string>
#include <conio.h>
#include <graphics.h>
using namespace std;

void koch(double x1, double y1, double x2, double y2, int depth) {
    if (depth == 0) { line(x1, y1, x2, y2); return; }
    double dx = (x2 - x1) / 3, dy = (y2 - y1) / 3;
    double ax = x1 + dx, ay = y1 + dy, bx = x2 - dx, by = y2 - dy;
    double a = -M_PI / 3;                                          // the tip: turned by 60 degrees
    double cx = ax + dx * cos(a) - dy * sin(a), cy = ay + dx * sin(a) + dy * cos(a);
    koch(x1, y1, ax, ay, depth - 1);
    koch(ax, ay, cx, cy, depth - 1);
    koch(cx, cy, bx, by, depth - 1);
    koch(bx, by, x2, y2, depth - 1);
}

void sierpinski(int x, int y, int size, int depth) {
    if (depth == 0) {
        int p[] = {x, y, x + size, y, x + size / 2, y - int(size * 0.866)};
        fillpoly(3, p);
        return;
    }
    int half = size / 2;
    sierpinski(x, y, half, depth - 1);
    sierpinski(x + half, y, half, depth - 1);
    sierpinski(x + half / 2, y - int(half * 0.866), half, depth - 1);
}

int main() {
    int gd = DETECT, gm;
    initgraph(&gd, &gm, "");
    setfillstyle(SOLID_FILL, LIGHTMAGENTA);
    for (int depth = 0; depth <= 4; depth++) {
        cleardevice();
        setcolor(LIGHTCYAN);
        koch(40, 170, 280, 170, depth);
        koch(280, 170, 160, 378, depth);
        koch(160, 378, 40, 170, depth);
        setcolor(LIGHTMAGENTA);
        sierpinski(350, 360, 256, depth);
        setcolor(WHITE);
        outtextxy(10, 10, ("Depth " + to_string(depth)).c_str());
        delay(900);
    }
    getch();
    closegraph();
    return 0;
}
`,

    "Graphics: paint with the mouse": `// Graphics: paint with the mouse. Click a colour, then draw. Esc ends, C clears.
#include <conio.h>
#include <graphics.h>

void palette() {
    for (int c = 0; c < 16; c++) {
        setfillstyle(SOLID_FILL, c);
        bar(c * 40, 450, c * 40 + 39, 479);
    }
    setcolor(WHITE);
    rectangle(0, 450, 639, 479);
}

int main() {
    int gd = DETECT, gm, colour = YELLOW, x, y, lastX = -1, lastY = -1;
    initgraph(&gd, &gm, "");
    outtextxy(10, 10, "Hold the left mouse button and draw. Colours are below. C clears, Esc ends.");
    palette();
    bool down = false;
    while (true) {
        if (kbhit()) {
            int key = getch();
            if (key == 27) break;
            if (key == 'c' || key == 'C') { cleardevice(); palette(); }
        }
        if (ismouseclick(WM_LBUTTONDOWN)) {
            getmouseclick(WM_LBUTTONDOWN, x, y);
            if (y >= 450) colour = x / 40;
            else { down = true; lastX = x; lastY = y; }
        }
        if (ismouseclick(WM_LBUTTONUP)) { clearmouseclick(WM_LBUTTONUP); down = false; }
        if (down) {
            x = mousex(); y = mousey();
            if (y < 448) {
                setcolor(colour);
                setlinestyle(SOLID_LINE, 0, THICK_WIDTH);
                line(lastX, lastY, x, y);
                setlinestyle(SOLID_LINE, 0, NORM_WIDTH);
                lastX = x; lastY = y;
            }
        }
        delay(10);
    }
    closegraph();
    return 0;
}
`,
    },
  java: {
      "Hello, World": JAVA_HELLO,
      "Scanner input": `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.print("How many numbers? ");
        int n = sc.nextInt();
        double sum = 0;
        for (int i = 1; i <= n; i++) {
            System.out.print("Number " + i + ": ");
            sum += sc.nextDouble();
        }
        System.out.printf("Sum = %.2f, Average = %.2f%n", sum, sum / n);
        sc.close();
    }
}
`,
      "Classes, inheritance, polymorphism": `abstract class Employee {
    protected final String name;
    Employee(String name) { this.name = name; }
    abstract double salary();
    @Override public String toString() {
        return String.format("%-10s %-10s %10.2f", getClass().getSimpleName(), name, salary());
    }
}

class Manager extends Employee {
    private final double base, bonus;
    Manager(String name, double base, double bonus) { super(name); this.base = base; this.bonus = bonus; }
    double salary() { return base + bonus; }
}

class Intern extends Employee {
    private final double stipend;
    Intern(String name, double stipend) { super(name); this.stipend = stipend; }
    double salary() { return stipend; }
}

public class Main {
    public static void main(String[] args) {
        Employee[] staff = { new Manager("Rahul", 60000, 15000), new Intern("Meera", 18000) };
        for (Employee e : staff) System.out.println(e);
    }
}
`,
      "Interfaces": `interface Shape {
    double area();
    default String describe() { return getClass().getSimpleName() + " with area " + String.format("%.2f", area()); }
}

class Circle implements Shape {
    private final double r;
    Circle(double r) { this.r = r; }
    public double area() { return Math.PI * r * r; }
}

class Square implements Shape {
    private final double side;
    Square(double side) { this.side = side; }
    public double area() { return side * side; }
}

public class Main {
    public static void main(String[] args) {
        Shape[] shapes = { new Circle(1.5), new Square(4) };
        for (Shape s : shapes) System.out.println(s.describe());
    }
}
`,
      "Collections: ArrayList and HashMap": `import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<String> cities = new ArrayList<>(List.of("Guwahati", "Shillong", "Agartala", "Imphal"));
        Collections.sort(cities);
        System.out.println("Sorted cities: " + cities);

        Map<String, Integer> marks = new HashMap<>();
        marks.put("Ananya", 91);
        marks.put("Bikash", 78);
        marks.put("Chandana", 85);
        for (Map.Entry<String, Integer> e : marks.entrySet())
            System.out.println(e.getKey() + " scored " + e.getValue());
        System.out.println("Topper: " + Collections.max(marks.entrySet(), Map.Entry.comparingByValue()).getKey());
    }
}
`,
      "Exception handling": `class InsufficientFundsException extends Exception {
    InsufficientFundsException(String message) { super(message); }
}

public class Main {
    static double balance = 5000;

    static void withdraw(double amount) throws InsufficientFundsException {
        if (amount > balance) throw new InsufficientFundsException("Cannot withdraw " + amount + ", balance is " + balance);
        balance -= amount;
    }

    public static void main(String[] args) {
        try {
            withdraw(1200);
            System.out.println("Withdrawn. Balance = " + balance);
            withdraw(9000);
        } catch (InsufficientFundsException e) {
            System.out.println("Error: " + e.getMessage());
        } finally {
            System.out.println("Transaction finished.");
        }
        try {
            int marks = Integer.parseInt("eighty");
            System.out.println("Marks = " + marks);
        } catch (NumberFormatException e) {
            System.out.println("Caught: " + e);
        }
    }
}
`,
      "Streams and lambdas": `import java.util.*;
import java.util.stream.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> nums = IntStream.rangeClosed(1, 20).boxed().collect(Collectors.toList());
        List<Integer> evenSquares = nums.stream().filter(n -> n % 2 == 0).map(n -> n * n).collect(Collectors.toList());
        System.out.println("Even squares: " + evenSquares);
        System.out.println("Sum = " + nums.stream().mapToInt(Integer::intValue).sum());
        String joined = Stream.of("java", "runs", "in", "the", "browser").map(String::toUpperCase).collect(Collectors.joining(" "));
        System.out.println(joined);
    }
}
`,
      "Recursion: Tower of Hanoi": `public class Main {
    static int moves = 0;

    static void hanoi(int n, char from, char to, char via) {
        if (n == 0) return;
        hanoi(n - 1, from, via, to);
        System.out.println("Move disk " + n + " from " + from + " to " + to);
        moves++;
        hanoi(n - 1, via, to, from);
    }

    public static void main(String[] args) {
        hanoi(3, 'A', 'C', 'B');
        System.out.println("Total moves: " + moves);
    }
}
`,

    "JDBC: student records (menu program)": `import java.sql.*;
import java.util.Scanner;

public class Main {
    static final Scanner in = new Scanner(System.in);

    static String ask(String question) {
        System.out.print(question);
        return in.nextLine().trim();
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:mysql://localhost:3306/records", "root", "root")) {
            con.createStatement().executeUpdate(
                "CREATE TABLE IF NOT EXISTS student (roll INT PRIMARY KEY, name VARCHAR(40), branch VARCHAR(10))");
            while (true) {
                System.out.println("\\n1 Add   2 Show all   3 Search   4 Change branch   5 Delete   6 Exit");
                switch (ask("Choice: ")) {
                    case "1" -> {
                        PreparedStatement ps = con.prepareStatement("INSERT INTO student VALUES (?, ?, ?)");
                        ps.setInt(1, Integer.parseInt(ask("Roll: ")));
                        ps.setString(2, ask("Name: "));
                        ps.setString(3, ask("Branch: "));
                        try {
                            ps.executeUpdate();
                            System.out.println("Added.");
                        } catch (SQLIntegrityConstraintViolationException e) {
                            System.out.println("That roll number is taken.");
                        }
                    }
                    case "2" -> show(con.prepareStatement("SELECT * FROM student ORDER BY roll"));
                    case "3" -> {
                        PreparedStatement ps = con.prepareStatement("SELECT * FROM student WHERE name LIKE ?");
                        ps.setString(1, "%" + ask("Part of the name: ") + "%");
                        show(ps);
                    }
                    case "4" -> {
                        PreparedStatement ps = con.prepareStatement("UPDATE student SET branch = ? WHERE roll = ?");
                        ps.setInt(2, Integer.parseInt(ask("Roll: ")));
                        ps.setString(1, ask("New branch: "));
                        System.out.println(ps.executeUpdate() == 1 ? "Changed." : "No such student.");
                    }
                    case "5" -> {
                        PreparedStatement ps = con.prepareStatement("DELETE FROM student WHERE roll = ?");
                        ps.setInt(1, Integer.parseInt(ask("Roll: ")));
                        System.out.println(ps.executeUpdate() == 1 ? "Deleted." : "No such student.");
                    }
                    case "6" -> { return; }
                    default -> System.out.println("Please type 1 to 6.");
                }
            }
        }
    }

    static void show(PreparedStatement query) throws SQLException {
        ResultSet rs = query.executeQuery();
        int n = 0;
        while (rs.next()) {
            System.out.printf("%5d  %-20s %s%n", rs.getInt("roll"), rs.getString("name"), rs.getString("branch"));
            n++;
        }
        System.out.println(n + " student(s)");
    }
}
`,

    "JDBC: connect, create, insert, select": `import java.sql.*;

public class Main {
    public static void main(String[] args) {
        // The lab has its own database (H2). Addresses such as jdbc:mysql://localhost:3306/college work too.
        String url = "jdbc:mysql://localhost:3306/college", user = "root", password = "root";

        try (Connection con = DriverManager.getConnection(url, user, password);     // closed by itself at the end
             Statement st = con.createStatement()) {

            st.executeUpdate("DROP TABLE IF EXISTS student");
            st.executeUpdate("CREATE TABLE student (roll INT PRIMARY KEY, name VARCHAR(40), cgpa DOUBLE)");

            int rows = st.executeUpdate("INSERT INTO student VALUES (1, 'Asha', 8.4), (2, 'Rahul', 7.1), (3, 'Meena', 9.0)");
            System.out.println(rows + " rows inserted");

            ResultSet rs = st.executeQuery("SELECT * FROM student ORDER BY cgpa DESC");
            while (rs.next())                                                       // one row after the other
                System.out.printf("%-4d %-10s %.1f%n", rs.getInt("roll"), rs.getString("name"), rs.getDouble("cgpa"));

        } catch (SQLException e) {
            System.out.println("Database error: " + e.getMessage());
        }
    }
}
`,

    "JDBC: PreparedStatement with input": `import java.sql.*;
import java.util.Scanner;

public class Main {
    public static void main(String[] args) throws SQLException {
        Scanner in = new Scanner(System.in);
        try (Connection con = DriverManager.getConnection("jdbc:mysql://localhost:3306/shop", "root", "")) {
            con.createStatement().executeUpdate(
                "CREATE TABLE IF NOT EXISTS product (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(40), price DOUBLE)");

            // The ? are filled in later. What the user types can never change the SQL itself (no SQL injection).
            PreparedStatement insert = con.prepareStatement("INSERT INTO product (name, price) VALUES (?, ?)");
            System.out.print("How many products? ");
            int n = Integer.parseInt(in.nextLine().trim());
            for (int i = 1; i <= n; i++) {
                System.out.print("Name of product " + i + ": ");
                insert.setString(1, in.nextLine());
                System.out.print("Price: ");
                insert.setDouble(2, Double.parseDouble(in.nextLine().trim()));
                insert.executeUpdate();
            }

            PreparedStatement find = con.prepareStatement("SELECT * FROM product WHERE price >= ? ORDER BY price");
            System.out.print("Show products that cost at least: ");
            find.setDouble(1, Double.parseDouble(in.nextLine().trim()));
            ResultSet rs = find.executeQuery();
            while (rs.next())
                System.out.println(rs.getInt("id") + "  " + rs.getString("name") + "  " + rs.getDouble("price"));
        }
        // Run it again: the products of the last run are still there.
    }
}
`,

    "JDBC: update, delete, group by": `import java.sql.*;

public class Main {
    static void show(Connection con, String title) throws SQLException {
        System.out.println("-- " + title);
        ResultSet rs = con.createStatement().executeQuery("SELECT * FROM employee ORDER BY id");
        while (rs.next())
            System.out.println("   " + rs.getInt(1) + "  " + rs.getString(2) + "  " + rs.getString(3) + "  " + rs.getInt(4));
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:oracle:thin:@localhost:1521:xe", "scott", "tiger")) {
            Statement st = con.createStatement();
            st.execute("DROP TABLE IF EXISTS employee");
            st.execute("CREATE TABLE employee (id NUMBER(4) PRIMARY KEY, name VARCHAR2(30), dept VARCHAR2(20), salary NUMBER(8))");
            st.executeUpdate("INSERT INTO employee VALUES (1, 'Anita', 'CSE', 52000), (2, 'Bikash', 'ECE', 47000), (3, 'Chitra', 'CSE', 61000), (4, 'Dev', 'ME', 39000)");
            show(con, "at the start");

            int n = st.executeUpdate("UPDATE employee SET salary = salary + 5000 WHERE dept = 'CSE'");
            System.out.println(n + " employees got a raise");
            show(con, "after UPDATE");

            n = st.executeUpdate("DELETE FROM employee WHERE salary < 40000");
            System.out.println(n + " employee deleted");
            show(con, "after DELETE");

            ResultSet rs = st.executeQuery("SELECT dept, COUNT(*) AS people, AVG(salary) AS average FROM employee GROUP BY dept ORDER BY dept");
            System.out.println("-- by department");
            while (rs.next())
                System.out.printf("   %-5s %d  %.0f%n", rs.getString("dept"), rs.getInt("people"), rs.getDouble("average"));
        }
    }
}
`,

    "JDBC: transactions (commit, rollback)": `import java.sql.*;

public class Main {
    static void transfer(Connection con, int from, int to, double amount) throws SQLException {
        con.setAutoCommit(false);                          // from here on, all or nothing
        try {
            PreparedStatement ps = con.prepareStatement("UPDATE account SET balance = balance + ? WHERE no = ?");
            ps.setDouble(1, -amount);
            ps.setInt(2, from);
            ps.executeUpdate();                            // may break the rule balance >= 0
            ps.setDouble(1, amount);
            ps.setInt(2, to);
            if (ps.executeUpdate() == 0) throw new SQLException("no account " + to);
            con.commit();
            System.out.println("Moved " + amount + " from " + from + " to " + to);
        } catch (SQLException e) {
            con.rollback();                                // the first update is undone as well
            System.out.println("Nothing moved: " + e.getMessage().split(";")[0]);
        } finally {
            con.setAutoCommit(true);
        }
    }

    static void balances(Connection con) throws SQLException {
        ResultSet rs = con.createStatement().executeQuery("SELECT no, balance FROM account ORDER BY no");
        while (rs.next()) System.out.println("   account " + rs.getInt(1) + ": " + rs.getDouble(2));
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:h2:mem:bank", "sa", "")) {
            Statement st = con.createStatement();
            st.execute("CREATE TABLE account (no INT PRIMARY KEY, balance DOUBLE CONSTRAINT not_negative CHECK (balance >= 0))");
            st.execute("INSERT INTO account VALUES (101, 5000), (102, 1000)");
            balances(con);
            transfer(con, 101, 102, 1500);
            balances(con);
            transfer(con, 101, 999, 500);                  // no such account
            transfer(con, 102, 101, 90000);                // not enough money
            balances(con);
        }
    }
}
`,

    "JDBC: metadata, any query as a table": `import java.sql.*;

public class Main {
    /** Prints the result of any query as a table. */
    static void print(ResultSet rs) throws SQLException {
        ResultSetMetaData md = rs.getMetaData();
        int columns = md.getColumnCount();
        for (int i = 1; i <= columns; i++) System.out.printf("%-16s", md.getColumnLabel(i));
        System.out.println();
        for (int i = 1; i <= columns; i++) System.out.printf("%-16s", "(" + md.getColumnTypeName(i).split(" ")[0] + ")");
        System.out.println("\\n" + "-".repeat(16 * columns));
        while (rs.next()) {
            for (int i = 1; i <= columns; i++) System.out.printf("%-16s", rs.getString(i));
            System.out.println();
        }
        System.out.println();
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:h2:mem:library")) {
            Statement st = con.createStatement();
            st.execute("CREATE TABLE book (id INT PRIMARY KEY, title VARCHAR(40), price DECIMAL(8,2), bought DATE)");
            st.execute("INSERT INTO book VALUES (1, 'Operating Systems', 650, '2025-07-01'), (2, 'Let Us C', 299.50, '2025-08-15'), (3, 'Compilers', 899, '2026-01-10')");

            print(st.executeQuery("SELECT * FROM book"));
            print(st.executeQuery("SELECT title, price * 0.9 AS offer FROM book WHERE price > 300"));

            DatabaseMetaData db = con.getMetaData();
            System.out.println("Database: " + db.getDatabaseProductName() + " " + db.getDatabaseMajorVersion());
            System.out.println("Driver:   " + db.getDriverName());
            ResultSet tables = db.getTables(null, "PUBLIC", "%", new String[] {"BASE TABLE"});
            while (tables.next()) System.out.println("Table:    " + tables.getString("TABLE_NAME"));
        }
    }
}
`,

    "JDBC: CallableStatement": `import java.sql.*;

public class Main {
    // In H2 a stored procedure is a Java method. It gets the connection, then the parameters of the call.
    public static double total(Connection con, int roll) throws SQLException {
        PreparedStatement ps = con.prepareStatement("SELECT SUM(marks) FROM result WHERE roll = ?");
        ps.setInt(1, roll);
        ResultSet rs = ps.executeQuery();
        rs.next();
        return rs.getDouble(1);
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:h2:mem:marks")) {
            Statement st = con.createStatement();
            st.execute("CREATE TABLE result (roll INT, subject VARCHAR(20), marks INT)");
            st.execute("INSERT INTO result VALUES (1, 'DBMS', 78), (1, 'OS', 66), (1, 'Java', 91), (2, 'DBMS', 55), (2, 'OS', 71), (2, 'Java', 64)");
            st.execute("CREATE ALIAS total FOR \\"Main.total\\"");

            // { ? = call name(parameters) }: the first ? is the result
            CallableStatement call = con.prepareCall("{ ? = call total(?) }");
            call.registerOutParameter(1, Types.DOUBLE);
            for (int roll = 1; roll <= 2; roll++) {
                call.setInt(2, roll);
                call.execute();
                System.out.println("Total of roll " + roll + ": " + call.getDouble(1));
            }
        }
    }
}
`,

    "JDBC: student records (menu program)": `import java.sql.*;
import java.util.Scanner;

public class Main {
    static final Scanner in = new Scanner(System.in);

    static String ask(String question) {
        System.out.print(question);
        return in.nextLine().trim();
    }

    public static void main(String[] args) throws SQLException {
        try (Connection con = DriverManager.getConnection("jdbc:mysql://localhost:3306/records", "root", "root")) {
            con.createStatement().executeUpdate(
                "CREATE TABLE IF NOT EXISTS student (roll INT PRIMARY KEY, name VARCHAR(40), branch VARCHAR(10))");
            while (true) {
                System.out.println("\\n1 Add   2 Show all   3 Search   4 Change branch   5 Delete   6 Exit");
                switch (ask("Choice: ")) {
                    case "1" -> {
                        PreparedStatement ps = con.prepareStatement("INSERT INTO student VALUES (?, ?, ?)");
                        ps.setInt(1, Integer.parseInt(ask("Roll: ")));
                        ps.setString(2, ask("Name: "));
                        ps.setString(3, ask("Branch: "));
                        try {
                            ps.executeUpdate();
                            System.out.println("Added.");
                        } catch (SQLIntegrityConstraintViolationException e) {
                            System.out.println("That roll number is taken.");
                        }
                    }
                    case "2" -> show(con.prepareStatement("SELECT * FROM student ORDER BY roll"));
                    case "3" -> {
                        PreparedStatement ps = con.prepareStatement("SELECT * FROM student WHERE name LIKE ?");
                        ps.setString(1, "%" + ask("Part of the name: ") + "%");
                        show(ps);
                    }
                    case "4" -> {
                        PreparedStatement ps = con.prepareStatement("UPDATE student SET branch = ? WHERE roll = ?");
                        ps.setInt(2, Integer.parseInt(ask("Roll: ")));
                        ps.setString(1, ask("New branch: "));
                        System.out.println(ps.executeUpdate() == 1 ? "Changed." : "No such student.");
                    }
                    case "5" -> {
                        PreparedStatement ps = con.prepareStatement("DELETE FROM student WHERE roll = ?");
                        ps.setInt(1, Integer.parseInt(ask("Roll: ")));
                        System.out.println(ps.executeUpdate() == 1 ? "Deleted." : "No such student.");
                    }
                    case "6" -> { return; }
                    default -> System.out.println("Please type 1 to 6.");
                }
            }
        }
    }

    static void show(PreparedStatement query) throws SQLException {
        ResultSet rs = query.executeQuery();
        int n = 0;
        while (rs.next()) {
            System.out.printf("%5d  %-20s %s%n", rs.getInt("roll"), rs.getString("name"), rs.getString("branch"));
            n++;
        }
        System.out.println(n + " student(s)");
    }
}
`,
    },
  python: {
      "Hello, World": PY_HELLO,
      "Input and conditions": `name = input("Your name: ")
marks = float(input("Your marks (out of 100): "))

if marks >= 90:
    grade = "O"
elif marks >= 80:
    grade = "A+"
elif marks >= 70:
    grade = "A"
elif marks >= 60:
    grade = "B+"
elif marks >= 50:
    grade = "B"
else:
    grade = "F"

print(f"{name}, your grade is {grade}")
`,
      "Functions and recursion": `def factorial(n):
    return 1 if n <= 1 else n * factorial(n - 1)

def is_prime(n):
    if n < 2:
        return False
    return all(n % d for d in range(2, int(n ** 0.5) + 1))

n = int(input("Enter a number: "))
print(f"{n}! = {factorial(n)}")
print("Primes up to", n, ":", [p for p in range(n + 1) if is_prime(p)])
`,
      "Lists, dictionaries, comprehensions": `marks = {"Ananya": 91, "Bikash": 78, "Chandana": 85, "Dipankar": 66}

topper = max(marks, key=marks.get)
average = sum(marks.values()) / len(marks)
passed = [name for name, m in marks.items() if m >= 70]

print("Topper:", topper)
print(f"Class average: {average:.1f}")
print("Scored 70+:", ", ".join(sorted(passed)))

squares = {x: x * x for x in range(1, 6)}
print(squares)
`,
      "Classes and objects": `class Student:
    college = "Assam down town University"

    def __init__(self, name, roll):
        self.name = name
        self.roll = roll
        self.marks = []

    def add_mark(self, m):
        self.marks.append(m)

    def average(self):
        return sum(self.marks) / len(self.marks) if self.marks else 0

    def __str__(self):
        return f"{self.roll}: {self.name} ({self.college}) avg={self.average():.1f}"

s = Student("Riya", 101)
for m in (78, 85, 92):
    s.add_mark(m)
print(s)
`,
      "File handling": `with open("data.txt", "w") as f:
    for i in range(1, 6):
        f.write(f"{i},{i * i}\\n")

with open("data.txt") as f:
    rows = [line.strip().split(",") for line in f]

total = sum(int(sq) for _, sq in rows)
print("Rows:", rows)
print("Sum of squares:", total)
print("Download data.txt from the Files tab.")
`,
      "NumPy basics": `import numpy as np

a = np.arange(1, 10).reshape(3, 3)
print("Matrix A:\\n", a)
print("Transpose:\\n", a.T)
print("A @ A.T:\\n", a @ a.T)
print("Mean of each column:", a.mean(axis=0))
b = np.array([[2, 1], [1, 3]])
print("Determinant of B:", round(np.linalg.det(b), 2))
print("Inverse of B:\\n", np.linalg.inv(b))
`,
      "pandas DataFrame": `import pandas as pd

df = pd.DataFrame({
    "name": ["Ananya", "Bikash", "Chandana", "Dipankar", "Esha"],
    "dept": ["CSE", "IT", "CSE", "IT", "CSE"],
    "marks": [91, 78, 85, 66, 88],
})
print(df)
print()
print(df.groupby("dept")["marks"].agg(["mean", "max", "count"]))
print()
print("Above 80:")
print(df[df["marks"] > 80].sort_values("marks", ascending=False).to_string(index=False))
df.to_csv("marks.csv", index=False)
`,
      "Matplotlib plot": `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 200)
plt.figure(figsize=(7, 4))
plt.plot(x, np.sin(x), label="sin(x)")
plt.plot(x, np.cos(x), label="cos(x)", linestyle="--")
plt.title("Trigonometric functions")
plt.xlabel("x (radians)")
plt.grid(alpha=0.3)
plt.legend()
plt.show()
`,
      "Machine learning (scikit-learn)": `from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier
from sklearn.metrics import accuracy_score, classification_report

X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.3, random_state=42)

model = DecisionTreeClassifier(max_depth=3, random_state=42)
model.fit(X_train, y_train)
pred = model.predict(X_test)

print("Accuracy:", round(accuracy_score(y_test, pred), 3))
print(classification_report(y_test, pred, target_names=load_iris().target_names))
`,
    },
  r: {
      "Hello, World": R_HELLO,
      "Input and conditions": `name <- readline("Your name: ")
marks <- as.numeric(readline("Your marks (out of 100): "))

if (marks >= 90) {
  grade <- "O"
} else if (marks >= 80) {
  grade <- "A+"
} else if (marks >= 70) {
  grade <- "A"
} else if (marks >= 60) {
  grade <- "B+"
} else if (marks >= 50) {
  grade <- "B"
} else {
  grade <- "F"
}

cat(name, ", your grade is ", grade, "\\n", sep = "")
`,
      "Vectors and loops": `marks <- c(Ananya = 91, Bikash = 78, Chandana = 85, Dipankar = 66)

marks["Bikash"]
marks[marks >= 70]
sort(marks, decreasing = TRUE)
cat("Average:", mean(marks), "  Standard deviation:", round(sd(marks), 2), "\\n\\n")

for (name in names(marks)) {
  stars <- strrep("*", marks[[name]] %/% 10)
  cat(sprintf("%-10s %3d  %s\\n", name, marks[[name]], stars))
}
`,
      "Functions and recursion": `fact <- function(n) {
  if (n <= 1) 1 else n * fact(n - 1)
}

is_prime <- function(n) {
  if (n < 2) return(FALSE)
  if (n < 4) return(TRUE)
  all(n %% 2:floor(sqrt(n)) != 0)
}

n <- as.integer(readline("Enter a number: "))
cat(n, "! = ", fact(n), "\\n", sep = "")
cat("Primes up to ", n, ": ", paste(Filter(is_prime, 1:n), collapse = ", "), "\\n", sep = "")
`,
      "Matrices": `A <- matrix(c(2, 1,
              1, 3), nrow = 2, byrow = TRUE)
B <- matrix(1:4, nrow = 2)

A
B
A %*% B             # matrix product (A * B multiplies number by number)
t(B)                # transpose
det(A)              # determinant
solve(A)            # inverse
solve(A, c(3, 5))   # the x in  A x = (3, 5)
apply(B, 1, sum)    # the sum of each row
`,
      "Data frames": `students <- data.frame(
  name  = c("Ananya", "Bikash", "Chandana", "Dipankar", "Eva"),
  dept  = c("CSE", "ECE", "CSE", "ME", "ECE"),
  marks = c(91, 78, 85, 66, 73)
)
str(students)
summary(students$marks)

students$result <- ifelse(students$marks >= 75, "distinction", "pass")
students[order(-students$marks), ]
subset(students, dept == "CSE", select = c(name, marks))
aggregate(marks ~ dept, data = students, FUN = mean)
table(students$dept, students$result)
`,
      "Files (CSV)": `marks <- data.frame(
  roll  = 101:105,
  name  = c("Ananya", "Bikash", "Chandana", "Dipankar", "Eva"),
  marks = c(91, 78, 85, 46, 73)
)
write.csv(marks, "marks.csv", row.names = FALSE)   # see the Files tab

d <- read.csv("marks.csv")
d$grade <- cut(d$marks, breaks = c(0, 50, 60, 70, 80, 101), right = FALSE,
               labels = c("F", "B", "B+", "A", "A+"))
d
cat("\\nThe file itself:\\n")
cat(readLines("marks.csv"), sep = "\\n")
`,
      "Charts: bar, pie, histogram, box": `marks <- c(Ananya = 91, Bikash = 78, Chandana = 85, Dipankar = 66)

par(mfrow = c(2, 2), mar = c(4, 4, 2, 1))     # four charts on one page
barplot(marks, col = "steelblue", main = "Marks", cex.names = 0.7)
pie(table(mtcars$cyl), col = c("gold", "tomato", "skyblue"),
    main = "Cars by cylinders")
hist(iris$Sepal.Length, col = "orange", xlab = "cm",
     main = "Sepal length of irises")
boxplot(mpg ~ cyl, data = mtcars, col = "lightgreen",
        main = "Mileage by cylinders")
`,
      "Charts with ggplot2": `library(ggplot2)

ggplot(iris, aes(x = Petal.Length, y = Petal.Width, colour = Species)) +
  geom_point(size = 2) +
  geom_smooth(method = "lm", formula = y ~ x, se = FALSE) +
  labs(title = "Petals of three kinds of iris",
       x = "Length (cm)", y = "Width (cm)") +
  theme_minimal()

ggplot(mpg, aes(x = class, fill = drv)) +
  geom_bar() +
  coord_flip() +
  labs(title = "Cars by class and drive", x = NULL,
       y = "Number of cars", fill = "Drive")
`,
      "Tables with dplyr": `library(dplyr)

mtcars %>%
  mutate(km_per_litre = round(mpg * 0.425, 1)) %>%
  filter(hp > 100) %>%
  group_by(cyl) %>%
  summarise(cars = n(), average = mean(km_per_litre),
            best = max(km_per_litre)) %>%
  arrange(desc(average))

starwars %>%
  select(name, height, mass, species) %>%
  filter(species == "Droid", !is.na(mass)) %>%
  arrange(height)
`,
      "Statistical tests": `# Do automatic (0) and manual (1) cars differ in mileage?
t.test(mpg ~ am, data = mtcars)

# Do hair colour and sex depend on each other?
hair <- margin.table(HairEyeColor, c(1, 3))
hair
chisq.test(hair)

# How strongly are weight and mileage related?
cor.test(mtcars$wt, mtcars$mpg)

# Do three diets for chickens differ? (analysis of variance)
summary(aov(weight ~ feed, data = chickwts))
`,
      "Linear regression": `model <- lm(dist ~ speed, data = cars)
summary(model)

plot(cars, pch = 19, col = "steelblue",
     xlab = "Speed (mph)", ylab = "Distance (ft)",
     main = "How far does a car go until it stops?")
abline(model, col = "red", lwd = 2)

new <- data.frame(speed = c(10, 15, 21))
cbind(new, distance = round(predict(model, new), 1))
`,
      "Decision tree": `library(rpart)
library(rpart.plot)

set.seed(1)
rows  <- sample(nrow(iris), 100)
train <- iris[rows, ]
test  <- iris[-rows, ]

tree <- rpart(Species ~ ., data = train, method = "class")
rpart.plot(tree, main = "Which iris is it?")

guess <- predict(tree, test, type = "class")
table(guess, actual = test$Species)
cat("Accuracy:", round(100 * mean(guess == test$Species), 1), "%\\n")
`,
      "Clusters (k-means)": `set.seed(20)
flowers <- iris[, c("Petal.Length", "Petal.Width")]
groups  <- kmeans(flowers, centers = 3, nstart = 20)

groups$centers
table(cluster = groups$cluster, species = iris$Species)

plot(flowers, col = groups$cluster + 1, pch = 19, main = "Three clusters")
points(groups$centers, pch = 8, cex = 3, lwd = 2)
`,
      "Association rules (market baskets)": `library(arules)

baskets <- list(
  c("bread", "milk"),
  c("bread", "butter", "eggs"),
  c("milk", "butter", "tea"),
  c("bread", "milk", "butter"),
  c("bread", "milk", "tea"),
  c("bread", "milk", "butter", "eggs")
)
trans <- as(baskets, "transactions")
inspect(trans)

rules <- apriori(trans,
                 parameter = list(supp = 0.3, conf = 0.7, minlen = 2),
                 control = list(verbose = FALSE))
inspect(sort(rules, by = "lift"))
itemFrequencyPlot(trans, col = "steelblue", main = "What people buy")
`,
      "Time series forecast": `library(forecast)

plot(decompose(AirPassengers))

# It tries many models and takes the best: some seconds
model <- auto.arima(log(AirPassengers))
model
future <- forecast(model, h = 24)
plot(future, main = "Air passengers (log), and the next two years")
round(exp(future$mean))
`,
      "Word cloud": `library(tm)
library(wordcloud)

text <- "The river gives water to the fields, and the fields give
  rice to the people. In the rain the river rises, in the sun the
  river falls. People fish in the river, people sing by the river,
  and the river goes on through the fields to the sea."

words <- VCorpus(VectorSource(text))
words <- tm_map(words, content_transformer(tolower))
words <- tm_map(words, removePunctuation)
words <- tm_map(words, removeWords, stopwords("english"))
count <- rowSums(as.matrix(TermDocumentMatrix(words)))
count <- sort(count, decreasing = TRUE)
head(count, 8)

set.seed(4)
wordcloud(names(count), count, min.freq = 1, scale = c(7, 1.5),
          colors = brewer.pal(8, "Dark2"))
`,
      "Classes: S3, S4 and reference classes": `# S3: a list with a class; a method is a function named after both
student <- function(name, marks) {
  structure(list(name = name, marks = marks), class = "student")
}
print.student <- function(x, ...) {
  cat("Student", x$name, "- average", mean(x$marks), "\\n")
}
student("Riya", c(78, 85, 92))

# S4: fields have types, and methods belong to generic functions
setClass("Shape", representation(name = "character", "VIRTUAL"))
setClass("Circle", contains = "Shape", representation(r = "numeric"))
setClass("Square", contains = "Shape", representation(side = "numeric"))
setGeneric("area", function(shape) standardGeneric("area"))
setMethod("area", "Circle", function(shape) pi * shape@r^2)
setMethod("area", "Square", function(shape) shape@side^2)
shapes <- list(new("Circle", name = "circle", r = 2),
               new("Square", name = "square", side = 3))
for (s in shapes) {
  cat("Area of the", s@name, "=", round(area(s), 2), "\\n")
}

# Reference classes: objects that change, as in Java
Account <- setRefClass("Account",
  fields = list(owner = "character", balance = "numeric"),
  methods = list(
    deposit = function(x) { balance <<- balance + x; invisible(.self) },
    withdraw = function(x) {
      if (x > balance) stop("not enough money")
      balance <<- balance - x
      invisible(.self)
    }
  ))
a <- Account$new(owner = "Bikash", balance = 500)
a$deposit(250)$withdraw(100)
cat(a$owner, "has", a$balance, "\\n")
tryCatch(a$withdraw(5000),
         error = function(e) cat("Error:", conditionMessage(e), "\\n"))
`,
      "Probability distributions": `# 10 coins: how likely are 0, 1, 2 ... heads?
p <- dbinom(0:10, size = 10, prob = 0.5)
names(p) <- 0:10
round(p, 3)
barplot(p, col = "steelblue", main = "10 coins",
        xlab = "Heads", ylab = "Probability")

# Heights are about normal: how many people are taller than 180 cm?
100 * (1 - pnorm(180, mean = 165, sd = 8))

curve(dnorm(x, 165, 8), from = 135, to = 195, lwd = 2,
      xlab = "Height (cm)", ylab = "", main = "Normal distribution")
x <- seq(180, 195, by = 0.1)
polygon(c(180, x, 195), c(0, dnorm(x, 165, 8), 0), col = "tomato")
`,
    },
  lex: LEX,
};
