// FoCT Virtual Labs - 8086 Microprocessor Lab: the practicals of the 8086 microprocessor lab. Each has a task, a start
// file (the data, and the place for the code) and, for the interfacing ones, the boards it needs on J1 and J2.
// Hints and "Check my work" are in checks.js, the solutions in examples.js ("Practical N: ...").

const dos = (data, code = "        ; your program here") => `        .MODEL SMALL
        .STACK 100H
        .DATA
${data}
        .CODE
MAIN    PROC
        MOV     AX, @DATA
        MOV     DS, AX

${code}

        MOV     AH, 4CH         ; back to DOS
        INT     21H
MAIN    ENDP
        END     MAIN
`;
const J1 = `PA      EQU     0FFE0H          ; 8255 PPI-1 (J1): port A
PB      EQU     0FFE2H          ; port B
PC      EQU     0FFE4H          ; port C
CWR     EQU     0FFE6H          ; control word register`;
const vars = (list) => `<p>Use these names (the check fills them with its own data):</p><ul>${list.map(([n, d]) => `<li><code>${n}</code> ${d}</li>`).join("")}</ul>`;
const board = (text) => `<p class="intro">Board: ${text}. <b>Plug in the board</b> does it, and the Boards view shows it working.</p>`;

const P = [];
const add = (group, title, task, data, extra = {}) => P.push({ id: String(P.length + 1), group, title, task, file: `P${String(P.length + 1).padStart(2, "0")}.ASM`, start: extra.start ?? dos(data), ...extra });

const A = "Arithmetic";
add(A, "Add two 16-bit numbers", `<p>Add the words <code>NUM1</code> and <code>NUM2</code>. Store the sum in <code>SUM</code> and the carry (0 or 1) in <code>CARRY</code>.</p>` +
  vars([["NUM1", "DW, the first number"], ["NUM2", "DW, the second"], ["SUM", "DW, the 16-bit sum"], ["CARRY", "DB, 1 when the sum does not fit in 16 bits"]]),
`NUM1    DW      0FFFFH
NUM2    DW      0001H
SUM     DW      ?
CARRY   DB      ?`);
add(A, "Subtract two 16-bit numbers", `<p>Work out <code>NUM1 - NUM2</code> into <code>DIFF</code>, and the borrow (1 when <code>NUM1 &lt; NUM2</code>) into <code>BORROW</code>.</p>` +
  vars([["NUM1", "DW"], ["NUM2", "DW"], ["DIFF", "DW, the difference"], ["BORROW", "DB, 0 or 1"]]),
`NUM1    DW      1234H
NUM2    DW      5678H
DIFF    DW      ?
BORROW  DB      ?`);
add(A, "Multiply two 16-bit numbers", `<p>Multiply the unsigned words <code>NUM1</code> and <code>NUM2</code>. The 32-bit product goes to <code>PROD</code>: the low word at <code>PROD</code>, the high word at <code>PROD+2</code>.</p>` +
  vars([["NUM1", "DW"], ["NUM2", "DW"], ["PROD", "DW 2 DUP (?)"]]),
`NUM1    DW      1234H
NUM2    DW      5678H
PROD    DW      2 DUP (?)`);
add(A, "Divide a 32-bit number by a 16-bit number", `<p>Divide the unsigned 32-bit <code>DIVIDEND</code> (low word first) by <code>DIVISOR</code>. Store the quotient in <code>QUOT</code> and the remainder in <code>REM</code>. (The check's quotients fit in 16 bits.)</p>` +
  vars([["DIVIDEND", "DW 2 DUP: the low word, then the high word"], ["DIVISOR", "DW"], ["QUOT", "DW"], ["REM", "DW"]]),
`DIVIDEND DW     5678H, 0012H
DIVISOR DW      1234H
QUOT    DW      ?
REM     DW      ?`);
add(A, "Add two BCD numbers", `<p>Add the packed BCD bytes <code>BCD1</code> and <code>BCD2</code> (two decimal digits each, like <code>47H</code> for 47). <code>RESULT</code> holds the two-digit BCD sum and <code>CARRY</code> is 1 when it passed 99.</p>` +
  vars([["BCD1", "DB"], ["BCD2", "DB"], ["RESULT", "DB, packed BCD"], ["CARRY", "DB"]]),
`BCD1    DB      47H
BCD2    DB      35H
RESULT  DB      ?
CARRY   DB      ?`);

const B = "Arrays and strings";
add(B, "Sum of an array", `<p>Add the <code>COUNT</code> bytes of <code>ARR</code> (unsigned) into the word <code>SUM</code>.</p>` +
  vars([["ARR", "DB, the numbers"], ["COUNT", "DB, how many to add (the check may use fewer than ARR holds)"], ["SUM", "DW"]]),
`ARR     DB      12H, 0F0H, 34H, 0FFH, 07H, 99H, 21H, 0ABH, 05H, 60H
COUNT   DB      10
SUM     DW      ?`);
add(B, "Largest number in an array", `<p>Find the largest of the first <code>COUNT</code> unsigned bytes of <code>ARR</code> and store it in <code>LARGEST</code>.</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"], ["LARGEST", "DB"]]),
`ARR     DB      23H, 7AH, 11H, 0FEH, 42H, 0C3H, 05H
COUNT   DB      7
LARGEST DB      ?`);
add(B, "Smallest number in an array", `<p>Find the smallest of the first <code>COUNT</code> unsigned bytes of <code>ARR</code> and store it in <code>SMALLEST</code>.</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"], ["SMALLEST", "DB"]]),
`ARR     DB      23H, 7AH, 11H, 0FEH, 42H, 0C3H, 05H
COUNT   DB      7
SMALLEST DB     ?`);
add(B, "Sort an array in ascending order", `<p>Sort the first <code>COUNT</code> unsigned bytes of <code>ARR</code> in place, smallest first (bubble sort is fine). Bytes after them must not change.</p><p class="intro">Tip: watch the array as bars in the Memory view while it runs at a slow speed.</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"]]),
`ARR     DB      45H, 12H, 0F3H, 07H, 88H, 23H, 5CH, 01H
COUNT   DB      8`);
add(B, "Sort an array in descending order", `<p>Sort the first <code>COUNT</code> unsigned bytes of <code>ARR</code> in place, largest first.</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"]]),
`ARR     DB      45H, 12H, 0F3H, 07H, 88H, 23H, 5CH, 01H
COUNT   DB      8`);
add(B, "Count the even and odd numbers", `<p>Count how many of the first <code>COUNT</code> bytes of <code>ARR</code> are even (into <code>EVENS</code>) and how many are odd (into <code>ODDS</code>).</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"], ["EVENS", "DB"], ["ODDS", "DB"]]),
`ARR     DB      12H, 33H, 08H, 0FFH, 40H, 19H, 7EH
COUNT   DB      7
EVENS   DB      ?
ODDS    DB      ?`);
add(B, "Move a block of data", `<p>Copy <code>COUNT</code> bytes from <code>SRC</code> to <code>DST</code> (string instructions make it short: <code>REP MOVSB</code>).</p>` +
  vars([["SRC", "DB, the block"], ["DST", "DB, as long as SRC"], ["COUNT", "DB"]]),
`SRC     DB      11H, 22H, 33H, 44H, 55H, 66H, 77H, 88H
DST     DB      8 DUP (0)
COUNT   DB      8`);
add(B, "Search for a byte", `<p>Look for the byte <code>KEY</code> in the first <code>COUNT</code> bytes of <code>ARR</code>. Set <code>FOUND</code> to 1 and <code>POS</code> to its position (1 for the first byte) if it is there; otherwise both are 0.</p>` +
  vars([["ARR", "DB"], ["COUNT", "DB"], ["KEY", "DB"], ["FOUND", "DB"], ["POS", "DB"]]),
`ARR     DB      19H, 0A2H, 3CH, 7FH, 0E0H, 25H
COUNT   DB      6
KEY     DB      7FH
FOUND   DB      ?
POS     DB      ?`);
add(B, "Reverse a string", `<p>Copy the <code>LEN</code> characters of <code>TXT</code> into <code>REV</code> backwards, end it with <code>$</code>, and display it.</p>` +
  vars([["TXT", "DB, the string"], ["LEN", "DB, its length"], ["REV", "DB, room for the reversed string"]]),
`TXT     DB      'MICROPROCESSOR'
LEN     DB      14
REV     DB      20 DUP ('$')`);
add(B, "Is a string a palindrome?", `<p>Find out whether the <code>LEN</code> characters of <code>TXT</code> read the same backwards. Set <code>PAL</code> to 1 or 0, and display <i>Palindrome</i> or <i>Not a palindrome</i>.</p>` +
  vars([["TXT", "DB"], ["LEN", "DB"], ["PAL", "DB"]]),
`TXT     DB      'MALAYALAM'
LEN     DB      9
PAL     DB      ?
YES     DB      'Palindrome$'
NO      DB      'Not a palindrome$'`);

const C = "Code conversion";
add(C, "Binary to BCD", `<p>Convert the byte <code>BIN</code> (0-255) to BCD: <code>BCD</code> holds the hundreds in its high byte and the tens and ones (packed) in its low byte, so 0FFH (255) gives <code>0255H</code>.</p>` +
  vars([["BIN", "DB"], ["BCD", "DW"]]),
`BIN     DB      0FFH
BCD     DW      ?`);
add(C, "BCD to binary", `<p>Convert the packed BCD byte <code>BCD</code> (00-99) to binary in <code>BIN</code>: 99H gives 63H.</p>` +
  vars([["BCD", "DB"], ["BIN", "DB"]]),
`BCD     DB      99H
BIN     DB      ?`);

const D = "Procedures and recursion";
add(D, "Factorial with a recursive procedure", `<p>Write a procedure that works out n! by calling itself with n - 1. Use it for <code>N</code> (0 to 8) and store the result in the word <code>FACT</code>.</p>` +
  vars([["N", "DB"], ["FACT", "DW"]]),
`N       DB      5
FACT    DW      ?`);
add(D, "Fibonacci series", `<p>Store the first <code>N</code> Fibonacci numbers (0, 1, 1, 2, 3, 5, ...) as bytes in <code>FIB</code>. <code>N</code> is at most 13.</p>` +
  vars([["N", "DB"], ["FIB", "DB 20 DUP (?)"]]),
`N       DB      12
FIB     DB      20 DUP (?)`);
add(D, "GCD and LCM of two numbers", `<p>Work out the greatest common divisor (<code>GCD</code>) and the least common multiple (<code>LCM</code>) of the words <code>NUM1</code> and <code>NUM2</code>. (The check's LCMs fit in 16 bits.)</p>` +
  vars([["NUM1", "DW"], ["NUM2", "DW"], ["GCD", "DW"], ["LCM", "DW"]]),
`NUM1    DW      84
NUM2    DW      36
GCD     DW      ?
LCM     DW      ?`);

const E = "DOS and BIOS";
add(E, "Display a message", `<p>Display <code>HELLO 8086</code> on the screen with INT 21H function 09H.</p>`,
`MSG     DB      'HELLO 8086', 0DH, 0AH, '$'`);
add(E, "Read a string and display it reversed", `<p>Read a line from the keyboard with INT 21H function 0AH, then display it backwards on the next line.</p><p class="intro">When it runs, click the Screen view and type; Enter ends the line.</p>`,
`BUF     DB      40, ?, 40 DUP (?)   ; size, length typed, the characters
CRLF    DB      0DH, 0AH, '$'`);
add(E, "Display a number in decimal", `<p>Display the word <code>NUM</code> (0 to 65535) in decimal, with no leading zeros.</p>` + vars([["NUM", "DW"]]),
`NUM     DW      65535`);
add(E, "Display the time", `<p>Read the time with INT 21H function 2CH and display it as <code>HH:MM:SS</code>.</p>`,
`HOUR    DB      ?
MINUTE  DB      ?
SECOND  DB      ?`);
add(E, "Draw a rectangle in graphics mode", `<p>Switch to mode 13H (320 x 200, 256 colours) and draw the outline of a rectangle in colour 4 (red), from column 100 to 219 and row 50 to 149, with INT 10H function 0CH. Wait for a key, then go back to text mode (mode 3).</p>`,
`        ; no variables are needed`);

const F = "Interfacing";
add(F, "Logic controller: switches to LEDs", board("LEDs and switches on J1") + `<p>Program the 8255 for port A out and port B in. Then, forever, read the switches on port B and show their complement on the LEDs of port A.</p>`, J1, { boards: ["leds", null] });
add(F, "BCD counter on the LEDs", board("LEDs and switches on J1") + `<p>Count 00 to 99 in BCD on the LEDs (port A), then go on from 00, about 10 counts a second (a delay of about 0.1 s).</p><p class="intro">At 5 MHz a <code>LOOP</code> takes 17 clocks, so 0.1 s is about 29000 of them.</p>`, J1, { boards: ["leds", null] });
add(F, "Show 8086 on the 7-segment display", board("7-segment display on J1") + `<p>Show <b>8086</b> on the four digits, forever. Segments go out on port A (bit 0 = a ... bit 6 = g, 1 = on) and one digit at a time is turned on with PC0-PC3, about 1 ms each, so all four look steady.</p><table><tr><th>Digit</th><td>0</td><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7</td><td>8</td><td>9</td></tr><tr><th>Code</th><td>3F</td><td>06</td><td>5B</td><td>4F</td><td>66</td><td>6D</td><td>7D</td><td>07</td><td>7F</td><td>6F</td></tr></table>`, J1, { boards: ["seg7", null] });
add(F, "Turn the stepper motor one revolution", board("stepper motor on J1") + `<p>Turn the motor one revolution clockwise: 200 full steps, energizing coils A, B, C, D in turn (PA0-PA3: 1, 2, 4, 8), with about 2 ms between steps. Then stop.</p><p class="intro">Faster than about 1000 steps a second, the motor misses steps.</p>`, J1, { boards: ["stepper", null] });
add(F, "Square wave from the DAC", board("DAC and oscilloscope on J1") + `<p>Make a square wave of about 1 kHz: FFH and 00H on port A in turn, about 0.5 ms each. The oscilloscope measures it.</p>`, J1, { boards: ["dac", null] });
add(F, "Triangular wave from the DAC", board("DAC and oscilloscope on J1") + `<p>Make a triangular wave: port A goes up from 00H to FFH a step at a time, then down to 00H, forever.</p>`, J1, { boards: ["dac", null] });
add(F, "Read the ADC and show the value on LEDs", board("ADC 0809 on J1, LEDs on J2") + `<p>Forever: convert channel 0 (PC0-PC2 = 0, then a pulse on PC3, which is ALE and START: 1 latches the channel, 0 starts the conversion), wait for EOC (PC7 = 1), read the result from port A and show it on the LEDs of J2 (port A of the second 8255, at <code>0FFF0H</code>; its control word at <code>0FFF6H</code>). Turn knob IN0 and watch the LEDs.</p>`,
`APA     EQU     0FFE0H          ; ADC on J1: port A = data
APC     EQU     0FFE4H          ; port C: channel (PC0-2), ALE and START (PC3), EOC (PC7)
ACW     EQU     0FFE6H
LPA     EQU     0FFF0H          ; LEDs on J2: port A
LCW     EQU     0FFF6H`, { boards: ["adc", "leds"] });
add(F, "Traffic light controller", board("traffic lights on J1") + `<p>Run the junction forever: north-south green and east-west red for about 5 s, north-south amber for about 1 s, then east-west green and north-south red for 5 s, east-west amber for 1 s. Never green both ways.</p><table><tr><th></th><th>PA</th><th>PB</th></tr><tr><td>N-S green, E-W red</td><td>0CH</td><td>03H</td></tr><tr><td>N-S amber, E-W red</td><td>8AH</td><td>02H</td></tr><tr><td>E-W green, N-S red</td><td>61H</td><td>08H</td></tr><tr><td>E-W amber, N-S red</td><td>51H</td><td>04H</td></tr></table>`, J1, { boards: ["traffic", null] });
add(F, "Read the 4x4 keypad", board("4x4 keypad and LEDs on J1") + `<p>Forever: scan the keypad and show the number of the key that is down (0 to F) on the LEDs of port A. Select a row by putting 0 on its line (PC4-PC7), then read the columns (PC0-PC3): a 0 is a key down. Key = 4 x row + column. Control word <code>81H</code>.</p>`, J1, { boards: ["keypad", null] });
add(F, "Message on the LCD", board("16x2 LCD on J1") + `<p>Show <code>HELLO 8086</code> on the LCD's first line. Data goes on port A; PB0 is RS (0 command, 1 character), PB1 is R/W (0), PB2 is E: the LCD takes the byte when E goes from 1 to 0. Start with the commands 38H, 0CH, 01H, 06H, and wait about 2 ms after each byte.</p>`, J1 + `\nMSG     DB      'HELLO 8086$'`, { boards: ["lcd", null] });
add(F, "1 kHz square wave from the 8253", `<p>Program counter 0 of the 8253 (clock 1.5 MHz) for a 1 kHz square wave on OUT0: mode 3, binary, LSB then MSB. The 8253's view on the Boards tab shows OUT0.</p>`,
`T0      EQU     0FFC0H          ; 8253 counter 0
TCW     EQU     0FFC6H          ; 8253 control word`);
add(F, "Count interrupts with the 8259", board("LEDs and switches on J1") + `<p>Set up the 8259 (ICW1 13H, ICW2 40H so IR0 is INT 40H, ICW4 01H, mask FEH) and put your interrupt service routine in the vector of INT 40H. The routine adds 1 to <code>COUNT</code> and ends with an EOI (20H) and IRET. The main program shows <code>COUNT</code> on the LEDs forever (<code>HLT</code> waits for the next interrupt). Press IR0 on the Boards view.</p>` +
  vars([["COUNT", "DB, how many IR0 interrupts came"]]), J1 + `\nPIC0    EQU     0FFC8H          ; 8259, A0 = 0
PIC1    EQU     0FFCAH          ; 8259, A0 = 1
COUNT   DB      0`, { boards: ["leds", null] });
add(F, "1234 on the 8279's display", `<p>Show <b>1234</b> on the first four digits of the 8279's display: set the mode (8 digits, left entry), clear the display, then write the four segment codes to display RAM from digit 0 with auto-increment (command 90H).</p>`,
`KDATA   EQU     0FFD0H          ; 8279 data
KCMD    EQU     0FFD2H          ; 8279 command / status
CODES   DB      06H, 5BH, 4FH, 66H  ; 1 2 3 4`);
add(F, "Send a message through the 8251", `<p>Send <code>HELLO 8086</code> through the 8251 USART: reset it, give the mode (asynchronous, x16, 8 data bits, no parity, 1 stop bit: 4EH) and the command (37H), then each character when TxRDY (status bit 0) is 1. The terminal on the Boards view shows what arrives.</p>`,
`UDATA   EQU     0FFD8H          ; 8251 data
UCTL    EQU     0FFDAH          ; 8251 control / status
MSG     DB      'HELLO 8086', 0DH, '$'`);

export const PRACTICALS = P;
