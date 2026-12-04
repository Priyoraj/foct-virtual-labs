// FoCT Virtual Labs - 8086 Microprocessor Lab: worked examples. "Practical N: ..." is the solution of that practical
// (practicals.js); the others show the lab. They assemble here and in the DOS machine (MASM / JWasm). During an exam
// the lab server sends this file empty.

const dos = (data, code, procs = "") => `        .MODEL SMALL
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
${procs}        END     MAIN
`;
const J1 = `PA      EQU     0FFE0H          ; 8255 PPI-1 (J1): port A
PB      EQU     0FFE2H          ; port B
PC      EQU     0FFE4H          ; port C
CWR     EQU     0FFE6H          ; control word register
`;
const DELAY = (name, count, note) => `${name.padEnd(8)}PROC    NEAR            ; ${note}
        PUSH    CX
        MOV     CX, ${count}
${(name + "1:").padEnd(8)}LOOP    ${name}1
        POP     CX
        RET
${name.padEnd(8)}ENDP
`;

export const EXAMPLES = [
  { title: "Practical 1: Add two 16-bit numbers", about: "ADD, then ADC catches the carry", files: { "P01.ASM": dos(
`NUM1    DW      0FFFFH
NUM2    DW      0001H
SUM     DW      ?
CARRY   DB      ?`,
`        MOV     AX, NUM1
        ADD     AX, NUM2        ; AX = NUM1 + NUM2, CF = the carry out of bit 15
        MOV     SUM, AX
        MOV     CARRY, 0
        ADC     CARRY, 0        ; CARRY = 0 + 0 + CF`) } },
  { title: "Practical 2: Subtract two 16-bit numbers", about: "SUB, and the borrow in CF", files: { "P02.ASM": dos(
`NUM1    DW      1234H
NUM2    DW      5678H
DIFF    DW      ?
BORROW  DB      ?`,
`        MOV     AX, NUM1
        SUB     AX, NUM2        ; AX = NUM1 - NUM2, CF = 1 when NUM1 < NUM2
        MOV     DIFF, AX
        MOV     BORROW, 0
        ADC     BORROW, 0`) } },
  { title: "Practical 3: Multiply two 16-bit numbers", about: "MUL: DX:AX = AX x the operand", files: { "P03.ASM": dos(
`NUM1    DW      1234H
NUM2    DW      5678H
PROD    DW      2 DUP (?)       ; the low word, then the high word`,
`        MOV     AX, NUM1
        MUL     NUM2            ; DX:AX = AX x NUM2
        MOV     PROD, AX
        MOV     PROD+2, DX`) } },
  { title: "Practical 4: Divide a 32-bit number by a 16-bit number", about: "DIV: AX = DX:AX / operand, DX = remainder", files: { "P04.ASM": dos(
`DIVIDEND DW     5678H, 0012H    ; 00125678H: the low word first
DIVISOR DW      1234H
QUOT    DW      ?
REM     DW      ?`,
`        MOV     AX, DIVIDEND    ; low word
        MOV     DX, DIVIDEND+2  ; high word
        DIV     DIVISOR         ; AX = quotient, DX = remainder
        MOV     QUOT, AX
        MOV     REM, DX`) } },
  { title: "Practical 5: Add two BCD numbers", about: "ADD then DAA keeps the result in BCD", files: { "P05.ASM": dos(
`BCD1    DB      47H
BCD2    DB      35H
RESULT  DB      ?
CARRY   DB      ?`,
`        MOV     AL, BCD1
        ADD     AL, BCD2        ; binary sum
        DAA                     ; decimal adjust: 47 + 35 = 82
        MOV     RESULT, AL
        MOV     CARRY, 0
        ADC     CARRY, 0        ; 1 when the sum passed 99`) } },
  { title: "Practical 6: Sum of an array", about: "A loop over the array with SI, adding into AX", files: { "P06.ASM": dos(
`ARR     DB      12H, 0F0H, 34H, 0FFH, 07H, 99H, 21H, 0ABH, 05H, 60H
COUNT   DB      10
SUM     DW      ?`,
`        LEA     SI, ARR
        MOV     CL, COUNT
        MOV     CH, 0
        XOR     AX, AX          ; the sum
NEXT:   ADD     AL, [SI]
        ADC     AH, 0           ; carry into the high byte
        INC     SI
        LOOP    NEXT
        MOV     SUM, AX`) } },
  { title: "Practical 7: Largest number in an array", about: "Keep the biggest so far in AL", files: { "P07.ASM": dos(
`ARR     DB      23H, 7AH, 11H, 0FEH, 42H, 0C3H, 05H
COUNT   DB      7
LARGEST DB      ?`,
`        LEA     SI, ARR
        MOV     CL, COUNT
        MOV     CH, 0
        MOV     AL, [SI]        ; the first is the largest so far
        DEC     CX
        JCXZ    DONE
NEXT:   INC     SI
        CMP     AL, [SI]
        JAE     SKIP            ; unsigned: AL >= the next
        MOV     AL, [SI]
SKIP:   LOOP    NEXT
DONE:   MOV     LARGEST, AL`) } },
  { title: "Practical 8: Smallest number in an array", about: "Keep the smallest so far in AL", files: { "P08.ASM": dos(
`ARR     DB      23H, 7AH, 11H, 0FEH, 42H, 0C3H, 05H
COUNT   DB      7
SMALLEST DB     ?`,
`        LEA     SI, ARR
        MOV     CL, COUNT
        MOV     CH, 0
        MOV     AL, [SI]
        DEC     CX
        JCXZ    DONE
NEXT:   INC     SI
        CMP     AL, [SI]
        JBE     SKIP            ; unsigned: AL <= the next
        MOV     AL, [SI]
SKIP:   LOOP    NEXT
DONE:   MOV     SMALLEST, AL`) } },
  { title: "Practical 9: Sort an array in ascending order", about: "Bubble sort: COUNT-1 passes, swapping neighbours", files: { "P09.ASM": dos(
`ARR     DB      45H, 12H, 0F3H, 07H, 88H, 23H, 5CH, 01H
COUNT   DB      8`,
`        MOV     CL, COUNT
        MOV     CH, 0
        DEC     CX              ; COUNT - 1 passes
        JCXZ    SORTED
OUTER:  PUSH    CX
        LEA     SI, ARR
INNER:  MOV     AL, [SI]
        CMP     AL, [SI+1]
        JBE     NOSWAP          ; in order already
        XCHG    AL, [SI+1]      ; swap the two
        MOV     [SI], AL
NOSWAP: INC     SI
        LOOP    INNER
        POP     CX
        LOOP    OUTER
SORTED:`) } },
  { title: "Practical 10: Sort an array in descending order", about: "Bubble sort, the other way round", files: { "P10.ASM": dos(
`ARR     DB      45H, 12H, 0F3H, 07H, 88H, 23H, 5CH, 01H
COUNT   DB      8`,
`        MOV     CL, COUNT
        MOV     CH, 0
        DEC     CX
        JCXZ    SORTED
OUTER:  PUSH    CX
        LEA     SI, ARR
INNER:  MOV     AL, [SI]
        CMP     AL, [SI+1]
        JAE     NOSWAP
        XCHG    AL, [SI+1]
        MOV     [SI], AL
NOSWAP: INC     SI
        LOOP    INNER
        POP     CX
        LOOP    OUTER
SORTED:`) } },
  { title: "Practical 11: Count the even and odd numbers", about: "TEST AL, 1 looks at bit 0", files: { "P11.ASM": dos(
`ARR     DB      12H, 33H, 08H, 0FFH, 40H, 19H, 7EH
COUNT   DB      7
EVENS   DB      ?
ODDS    DB      ?`,
`        LEA     SI, ARR
        MOV     CL, COUNT
        MOV     CH, 0
        XOR     BX, BX          ; BL = evens, BH = odds
NEXT:   MOV     AL, [SI]
        TEST    AL, 1           ; bit 0: 1 = odd
        JNZ     ODDNUM
        INC     BL
        JMP     SHORT GO
ODDNUM: INC     BH
GO:     INC     SI
        LOOP    NEXT
        MOV     EVENS, BL
        MOV     ODDS, BH`) } },
  { title: "Practical 12: Move a block of data", about: "REP MOVSB copies CX bytes from DS:SI to ES:DI", files: { "P12.ASM": dos(
`SRC     DB      11H, 22H, 33H, 44H, 55H, 66H, 77H, 88H
DST     DB      8 DUP (0)
COUNT   DB      8`,
`        PUSH    DS
        POP     ES              ; ES = DS: both blocks are in this segment
        LEA     SI, SRC
        LEA     DI, DST
        MOV     CL, COUNT
        MOV     CH, 0
        CLD                     ; SI and DI go up
        REP     MOVSB`) } },
  { title: "Practical 13: Search for a byte", about: "REPNE SCASB finds AL in the array", files: { "P13.ASM": dos(
`ARR     DB      19H, 0A2H, 3CH, 7FH, 0E0H, 25H
COUNT   DB      6
KEY     DB      7FH
FOUND   DB      ?
POS     DB      ?`,
`        PUSH    DS
        POP     ES
        LEA     DI, ARR
        MOV     CL, COUNT
        MOV     CH, 0
        MOV     AL, KEY
        CLD
        REPNE   SCASB           ; compare AL with [DI] until equal or CX = 0
        JNE     NOTF
        MOV     FOUND, 1
        MOV     AX, DI
        SUB     AX, OFFSET ARR  ; DI is past the match: its position from 1
        MOV     POS, AL
        JMP     SHORT DONE
NOTF:   MOV     FOUND, 0
        MOV     POS, 0
DONE:`) } },
  { title: "Practical 14: Reverse a string", about: "Copy from the end to a new string, and show it", files: { "P14.ASM": dos(
`TXT     DB      'MICROPROCESSOR'
LEN     DB      14
REV     DB      20 DUP ('$')`,
`        LEA     SI, TXT
        MOV     CL, LEN
        MOV     CH, 0
        ADD     SI, CX
        DEC     SI              ; SI = the last character
        LEA     DI, REV
NEXT:   MOV     AL, [SI]
        MOV     [DI], AL
        DEC     SI
        INC     DI
        LOOP    NEXT
        MOV     BYTE PTR [DI], '$'
        LEA     DX, REV         ; show it
        MOV     AH, 09H
        INT     21H`) } },
  { title: "Practical 15: Is a string a palindrome?", about: "Compare from both ends towards the middle", files: { "P15.ASM": dos(
`TXT     DB      'MALAYALAM'
LEN     DB      9
PAL     DB      ?
YES     DB      'Palindrome$'
NO      DB      'Not a palindrome$'`,
`        LEA     SI, TXT
        LEA     DI, TXT
        MOV     CL, LEN
        MOV     CH, 0
        ADD     DI, CX
        DEC     DI              ; DI = the last character
        SHR     CX, 1           ; half the length
        MOV     PAL, 1
        JCXZ    SHOW
CMPL:   MOV     AL, [SI]
        CMP     AL, [DI]
        JNE     NOTPAL
        INC     SI
        DEC     DI
        LOOP    CMPL
        JMP     SHORT SHOW
NOTPAL: MOV     PAL, 0
SHOW:   LEA     DX, YES
        CMP     PAL, 1
        JE      PRINT
        LEA     DX, NO
PRINT:  MOV     AH, 09H
        INT     21H`) } },
  { title: "Practical 16: Binary to BCD", about: "Divide by 100, then by 10", files: { "P16.ASM": dos(
`BIN     DB      0FFH
BCD     DW      ?               ; 0255H for 0FFH (255)`,
`        MOV     AL, BIN
        MOV     AH, 0
        MOV     BL, 100
        DIV     BL              ; AL = hundreds, AH = the rest
        MOV     DH, AL
        MOV     AL, AH
        MOV     AH, 0
        MOV     BL, 10
        DIV     BL              ; AL = tens, AH = ones
        MOV     CL, 4
        SHL     AL, CL          ; tens into the high nibble
        OR      AL, AH
        MOV     DL, AL
        MOV     BCD, DX         ; DH = hundreds, DL = tens and ones`) } },
  { title: "Practical 17: BCD to binary", about: "tens x 10 + ones", files: { "P17.ASM": dos(
`BCD     DB      99H
BIN     DB      ?               ; 63H for 99`,
`        MOV     AL, BCD
        MOV     BL, AL
        AND     BL, 0FH         ; ones
        MOV     CL, 4
        SHR     AL, CL          ; tens
        MOV     BH, 10
        MUL     BH              ; AX = tens x 10
        ADD     AL, BL
        MOV     BIN, AL`) } },
  { title: "Practical 18: Factorial with a recursive procedure", about: "FACTP calls itself with n - 1", files: { "P18.ASM": dos(
`N       DB      5
FACT    DW      ?`,
`        MOV     AL, N
        MOV     AH, 0
        CALL    FACTP
        MOV     FACT, AX`,
`FACTP   PROC    NEAR            ; AX = n  ->  AX = n!
        CMP     AX, 1
        JA      RECUR
        MOV     AX, 1           ; 0! = 1! = 1
        RET
RECUR:  PUSH    AX
        DEC     AX
        CALL    FACTP           ; AX = (n - 1)!
        POP     BX
        MUL     BX              ; n x (n - 1)!
        RET
FACTP   ENDP
`) } },
  { title: "Practical 19: Fibonacci series", about: "Each term is the sum of the two before it", files: { "P19.ASM": dos(
`N       DB      12
FIB     DB      20 DUP (?)`,
`        LEA     SI, FIB
        MOV     CL, N
        MOV     CH, 0
        MOV     AL, 0           ; the first two terms
        MOV     BL, 1
NEXT:   MOV     [SI], AL
        INC     SI
        MOV     DL, AL
        ADD     DL, BL          ; the next term
        MOV     AL, BL
        MOV     BL, DL
        LOOP    NEXT`) } },
  { title: "Practical 20: GCD and LCM of two numbers", about: "Euclid's algorithm; LCM = NUM1 / GCD x NUM2", files: { "P20.ASM": dos(
`NUM1    DW      84
NUM2    DW      36
GCD     DW      ?
LCM     DW      ?`,
`        MOV     AX, NUM1
        MOV     BX, NUM2
AGAIN:  CMP     BX, 0
        JE      DONEG
        XOR     DX, DX
        DIV     BX              ; DX = AX mod BX
        MOV     AX, BX
        MOV     BX, DX
        JMP     AGAIN
DONEG:  MOV     GCD, AX
        MOV     AX, NUM1
        XOR     DX, DX
        DIV     GCD             ; AX = NUM1 / GCD
        MUL     NUM2            ; DX:AX = LCM
        MOV     LCM, AX`) } },
  { title: "Practical 21: Display a message", about: "INT 21H function 09H prints up to the $", files: { "P21.ASM": dos(
`MSG     DB      'HELLO 8086', 0DH, 0AH, '$'`,
`        LEA     DX, MSG
        MOV     AH, 09H
        INT     21H`) } },
  { title: "Practical 22: Read a string and display it reversed", about: "INT 21H function 0AH, then function 02H a character at a time", files: { "P22.ASM": dos(
`BUF     DB      40, ?, 40 DUP (?)   ; size, length typed, the characters
CRLF    DB      0DH, 0AH, '$'`,
`        LEA     DX, BUF
        MOV     AH, 0AH         ; read a line
        INT     21H
        LEA     DX, CRLF
        MOV     AH, 09H
        INT     21H
        MOV     CL, BUF+1       ; how many were typed
        MOV     CH, 0
        JCXZ    DONE
        LEA     SI, BUF+2
        ADD     SI, CX
        DEC     SI              ; the last one
NEXT:   MOV     DL, [SI]
        MOV     AH, 02H
        INT     21H
        DEC     SI
        LOOP    NEXT
DONE:`) } },
  { title: "Practical 23: Display a number in decimal", about: "Divide by 10, push the remainders, pop and print", files: { "P23.ASM": dos(
`NUM     DW      65535`,
`        MOV     AX, NUM
        MOV     BX, 10
        XOR     CX, CX          ; how many digits
DIVL:   XOR     DX, DX
        DIV     BX              ; DX = the last digit
        PUSH    DX
        INC     CX
        OR      AX, AX
        JNZ     DIVL
PRINT:  POP     DX
        ADD     DL, '0'
        MOV     AH, 02H
        INT     21H
        LOOP    PRINT`) } },
  { title: "Practical 24: Display the time", about: "INT 21H function 2CH, then AAM splits each number into two digits", files: { "P24.ASM": dos(
`HOUR    DB      ?
MINUTE  DB      ?
SECOND  DB      ?`,
`        MOV     AH, 2CH         ; CH = hours, CL = minutes, DH = seconds
        INT     21H
        MOV     HOUR, CH
        MOV     MINUTE, CL
        MOV     SECOND, DH
        MOV     AL, HOUR
        CALL    SHOW2
        CALL    COLON
        MOV     AL, MINUTE
        CALL    SHOW2
        CALL    COLON
        MOV     AL, SECOND
        CALL    SHOW2`,
`SHOW2   PROC    NEAR            ; prints AL (0-99) as two digits
        AAM                     ; AH = tens, AL = ones
        ADD     AX, 3030H       ; to ASCII
        PUSH    AX
        MOV     DL, AH
        MOV     AH, 02H
        INT     21H
        POP     AX
        MOV     DL, AL
        MOV     AH, 02H
        INT     21H
        RET
SHOW2   ENDP
COLON   PROC    NEAR
        MOV     DL, ':'
        MOV     AH, 02H
        INT     21H
        RET
COLON   ENDP
`) } },
  { title: "Practical 25: Draw a rectangle in graphics mode", about: "Mode 13H (320 x 200, 256 colours) and INT 10H function 0CH", files: { "P25.ASM": dos(
`        ; no variables`,
`        MOV     AX, 0013H       ; graphics mode 13H
        INT     10H
        MOV     CX, 100         ; the top and bottom edges
TOPB:   MOV     DX, 50
        CALL    DOT
        MOV     DX, 149
        CALL    DOT
        INC     CX
        CMP     CX, 220
        JB      TOPB
        MOV     DX, 50          ; the left and right edges
SIDES:  MOV     CX, 100
        CALL    DOT
        MOV     CX, 219
        CALL    DOT
        INC     DX
        CMP     DX, 150
        JB      SIDES
        MOV     AH, 00H         ; wait for a key
        INT     16H
        MOV     AX, 0003H       ; back to text mode
        INT     10H`,
`DOT     PROC    NEAR            ; a red pixel at column CX, row DX
        MOV     AH, 0CH
        MOV     AL, 4
        MOV     BH, 0
        INT     10H
        RET
DOT     ENDP
`) } },
  { title: "Practical 26: Logic controller: switches to LEDs", about: "8255: port B in, port A out (control word 82H)", boards: ["leds", null], files: { "P26.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 82H         ; mode 0: A out, B in, C out
        OUT     DX, AL
AGAIN:  MOV     DX, PB
        IN      AL, DX          ; the switches
        NOT     AL              ; their complement
        MOV     DX, PA
        OUT     DX, AL          ; to the LEDs
        JMP     AGAIN`) } },
  { title: "Practical 27: BCD counter on the LEDs", about: "Count 00-99 with DAA, a delay between counts", boards: ["leds", null], files: { "P27.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 80H         ; all ports out
        OUT     DX, AL
        MOV     AL, 0
AGAIN:  MOV     DX, PA
        OUT     DX, AL
        CALL    DELAY
        ADD     AL, 1
        DAA                     ; 09 + 1 = 10, 99 + 1 = 00
        JMP     AGAIN`, DELAY("DELAY", 29000, "about 0.1 s at 5 MHz (29000 x 17 clocks)")) } },
  { title: "Practical 28: Show 8086 on the 7-segment display", about: "Multiplexing: one digit at a time, fast enough to look steady", boards: ["seg7", null], files: { "P28.ASM": dos(J1 + `CODES   DB      7FH, 3FH, 7FH, 7DH  ; 8 0 8 6 (dp g f e d c b a)`,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
SCAN:   LEA     SI, CODES
        MOV     BL, 01H         ; digit 1 (PC0)
        MOV     CX, 4
DIGIT:  MOV     AL, 0
        MOV     DX, PC
        OUT     DX, AL          ; all digits off while the segments change
        MOV     AL, [SI]
        MOV     DX, PA
        OUT     DX, AL          ; the segments
        MOV     AL, BL
        MOV     DX, PC
        OUT     DX, AL          ; this digit on
        CALL    DELAY
        INC     SI
        SHL     BL, 1           ; the next digit
        LOOP    DIGIT
        JMP     SCAN`, DELAY("DELAY", 300, "about 1 ms a digit")) } },
  { title: "Practical 29: Turn the stepper motor one revolution", about: "Coils A B C D in turn, 200 steps, a delay between steps", boards: ["stepper", null], files: { "P29.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
        MOV     BX, 201         ; 201 patterns: the first holds the rotor, 200 steps follow
        MOV     AL, 11H         ; coil A (in both halves, so ROL keeps going round)
STEP:   MOV     DX, PA
        OUT     DX, AL
        CALL    DELAY
        ROL     AL, 1           ; A -> B -> C -> D: clockwise
        DEC     BX
        JNZ     STEP`, DELAY("DELAY", 600, "about 2 ms a step: 500 steps a second")) } },
  { title: "Practical 30: Square wave from the DAC", about: "FFH and 00H in turn, about 0.5 ms each: 1 kHz", boards: ["dac", null], files: { "P30.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
        MOV     DX, PA
AGAIN:  MOV     AL, 0FFH
        OUT     DX, AL
        CALL    HALF
        MOV     AL, 00H
        OUT     DX, AL
        CALL    HALF
        JMP     AGAIN`, DELAY("HALF", 140, "about 0.5 ms")) } },
  { title: "Practical 31: Triangular wave from the DAC", about: "Up from 00H to FFH, then down again", boards: ["dac", null], files: { "P31.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
        MOV     DX, PA
        MOV     AL, 0
UP:     OUT     DX, AL
        INC     AL
        CMP     AL, 0FFH
        JNE     UP
DOWN:   OUT     DX, AL
        DEC     AL
        JNZ     DOWN
        JMP     UP`) } },
  { title: "Practical 32: Read the ADC and show the value on LEDs", about: "ADC 0809 on J1 (control word 98H), LEDs on J2", boards: ["adc", "leds"], files: { "P32.ASM": dos(
`APA     EQU     0FFE0H          ; ADC on J1: port A = data
APC     EQU     0FFE4H          ; port C: channel (PC0-2), ALE and START (PC3), EOC (PC7)
ACW     EQU     0FFE6H
LPA     EQU     0FFF0H          ; LEDs on J2: port A
LCW     EQU     0FFF6H`,
`        MOV     DX, ACW
        MOV     AL, 98H         ; A in, C upper in (EOC), C lower out
        OUT     DX, AL
        MOV     DX, LCW
        MOV     AL, 80H
        OUT     DX, AL
AGAIN:  MOV     DX, APC
        MOV     AL, 00H         ; channel 0, START = 0
        OUT     DX, AL
        MOV     AL, 08H         ; ALE and START = 1: channel 0 is latched
        OUT     DX, AL
        MOV     AL, 00H         ; START = 0: the conversion begins
        OUT     DX, AL
WAITE:  IN      AL, DX
        TEST    AL, 80H         ; EOC (PC7) = 1: done
        JZ      WAITE
        MOV     DX, APA
        IN      AL, DX          ; the result
        MOV     DX, LPA
        OUT     DX, AL          ; on the LEDs
        JMP     AGAIN`) } },
  { title: "Practical 33: Traffic light controller", about: "North-south and east-west in turn: green 5 s, amber 1 s", boards: ["traffic", null], files: { "P33.ASM": dos(J1 + `STATES  DB      0CH, 03H, 50    ; PA, PB, tenths of a second: N-S green, E-W red
        DB      8AH, 02H, 10    ; N-S amber, E-W red
        DB      61H, 08H, 50    ; E-W green, N-S red
        DB      51H, 04H, 10    ; E-W amber, N-S red`,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
CYCLE:  LEA     SI, STATES
        MOV     CX, 4
NEXT:   MOV     AL, [SI]
        MOV     DX, PA
        OUT     DX, AL
        MOV     AL, [SI+1]
        MOV     DX, PB
        OUT     DX, AL
        MOV     BL, [SI+2]
        CALL    WAITBL
        ADD     SI, 3
        LOOP    NEXT
        JMP     CYCLE`,
`WAITBL  PROC    NEAR            ; waits BL tenths of a second
        PUSH    CX
TENTH:  MOV     CX, 29000
T1:     LOOP    T1
        DEC     BL
        JNZ     TENTH
        POP     CX
        RET
WAITBL  ENDP
`) } },
  { title: "Practical 34: Read the 4x4 keypad", about: "Select each row (0 on PC4-PC7), read the columns (PC0-PC3)", boards: ["keypad", null], files: { "P34.ASM": dos(J1,
`        MOV     DX, CWR
        MOV     AL, 81H         ; A out (LEDs), C upper out (rows), C lower in (columns)
        OUT     DX, AL
SCAN:   MOV     BL, 0           ; the row
        MOV     BH, 0EFH        ; row 0 selected: PC4 = 0
ROW:    MOV     AL, BH
        MOV     DX, PC
        OUT     DX, AL
        IN      AL, DX
        AND     AL, 0FH         ; the columns
        CMP     AL, 0FH
        JNE     FOUND           ; a key of this row is down
        ROL     BH, 1           ; the next row
        INC     BL
        CMP     BL, 4
        JB      ROW
        JMP     SCAN
FOUND:  MOV     CL, 0           ; which column is 0
COLS:   SHR     AL, 1
        JNC     GOTC
        INC     CL
        JMP     COLS
GOTC:   MOV     AL, BL
        SHL     AL, 1
        SHL     AL, 1           ; row x 4
        ADD     AL, CL          ; + column = the key
        MOV     DX, PA
        OUT     DX, AL
        JMP     SCAN`) } },
  { title: "Practical 35: Message on the LCD", about: "Commands 38H 0CH 01H 06H, then the characters; E high then low takes each", boards: ["lcd", null], files: { "P35.ASM": dos(J1 + `MSG     DB      'HELLO 8086$'`,
`        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
        MOV     AL, 38H         ; 8-bit data, 2 lines
        CALL    CMD
        MOV     AL, 0CH         ; display on, no cursor
        CALL    CMD
        MOV     AL, 01H         ; clear
        CALL    CMD
        MOV     AL, 06H         ; move right after each character
        CALL    CMD
        LEA     SI, MSG
NEXT:   MOV     AL, [SI]
        CMP     AL, '$'
        JE      DONE
        CALL    PUTCH
        INC     SI
        JMP     NEXT
DONE:`,
`CMD     PROC    NEAR            ; sends the command in AL
        MOV     DX, PA
        OUT     DX, AL
        MOV     DX, PB
        MOV     AL, 04H         ; RS = 0, R/W = 0, E = 1
        OUT     DX, AL
        MOV     AL, 00H         ; E = 0: the LCD takes it
        OUT     DX, AL
        CALL    WAIT2
        RET
CMD     ENDP
PUTCH   PROC    NEAR            ; shows the character in AL
        MOV     DX, PA
        OUT     DX, AL
        MOV     DX, PB
        MOV     AL, 05H         ; RS = 1, E = 1
        OUT     DX, AL
        MOV     AL, 01H         ; RS = 1, E = 0
        OUT     DX, AL
        CALL    WAIT2
        RET
PUTCH   ENDP
${DELAY("WAIT2", 600, "about 2 ms: longer than any LCD command takes")}`) } },
  { title: "Practical 36: 1 kHz square wave from the 8253", about: "Counter 0, mode 3, count 1500 (1.5 MHz / 1 kHz)", files: { "P36.ASM": dos(
`T0      EQU     0FFC0H          ; 8253 counter 0
TCW     EQU     0FFC6H          ; 8253 control word`,
`        MOV     DX, TCW
        MOV     AL, 36H         ; counter 0, LSB then MSB, mode 3, binary
        OUT     DX, AL
        MOV     DX, T0
        MOV     AX, 1500        ; 1.5 MHz / 1500 = 1 kHz
        OUT     DX, AL          ; LSB
        MOV     AL, AH
        OUT     DX, AL          ; MSB`) } },
  { title: "Practical 37: Count interrupts with the 8259", about: "ICW1 13H, ICW2 40H, ICW4 01H, mask FEH; the ISR counts and sends EOI", boards: ["leds", null], files: { "P37.ASM": dos(J1 + `PIC0    EQU     0FFC8H          ; 8259, A0 = 0
PIC1    EQU     0FFCAH          ; 8259, A0 = 1
COUNT   DB      0`,
`        CLI
        XOR     AX, AX
        MOV     ES, AX          ; the interrupt vectors are at 0000:0000
        MOV     WORD PTR ES:[40H*4], OFFSET ISR
        MOV     ES:[40H*4+2], CS    ; INT 40H -> ISR (IR0)
        MOV     DX, PIC0
        MOV     AL, 13H         ; ICW1: edge, single, ICW4 follows
        OUT     DX, AL
        MOV     DX, PIC1
        MOV     AL, 40H         ; ICW2: IR0 = INT 40H
        OUT     DX, AL
        MOV     AL, 01H         ; ICW4: 8086 mode, normal EOI
        OUT     DX, AL
        MOV     AL, 0FEH        ; OCW1: only IR0
        OUT     DX, AL
        MOV     DX, CWR
        MOV     AL, 80H
        OUT     DX, AL
        STI
FOREVER: MOV    AL, COUNT
        MOV     DX, PA
        OUT     DX, AL          ; the count on the LEDs
        HLT                     ; wait for the next interrupt
        JMP     FOREVER`,
`ISR     PROC    FAR
        PUSH    AX
        PUSH    DX
        INC     COUNT
        MOV     DX, PIC0
        MOV     AL, 20H         ; OCW2: end of interrupt
        OUT     DX, AL
        POP     DX
        POP     AX
        IRET
ISR     ENDP
`) } },
  { title: "Practical 38: 1234 on the 8279's display", about: "Mode set, clear, write display RAM with auto-increment", files: { "P38.ASM": dos(
`KDATA   EQU     0FFD0H          ; 8279 data
KCMD    EQU     0FFD2H          ; 8279 command / status
CODES   DB      06H, 5BH, 4FH, 66H  ; 1 2 3 4`,
`        MOV     DX, KCMD
        MOV     AL, 00H         ; 8 digits, left entry
        OUT     DX, AL
        MOV     AL, 0D0H        ; clear the display
        OUT     DX, AL
        MOV     AL, 90H         ; write display RAM from digit 0, auto-increment
        OUT     DX, AL
        MOV     DX, KDATA
        LEA     SI, CODES
        MOV     CX, 4
NEXT:   MOV     AL, [SI]
        OUT     DX, AL
        INC     SI
        LOOP    NEXT`) } },
  { title: "Practical 39: Send a message through the 8251", about: "Reset, mode 4EH, command 37H, then each character when TxRDY = 1", files: { "P39.ASM": dos(
`UDATA   EQU     0FFD8H          ; 8251 data
UCTL    EQU     0FFDAH          ; 8251 control / status
MSG     DB      'HELLO 8086', 0DH, '$'`,
`        MOV     DX, UCTL
        MOV     AL, 0
        OUT     DX, AL          ; three 00H and 40H: a sure reset
        OUT     DX, AL
        OUT     DX, AL
        MOV     AL, 40H
        OUT     DX, AL
        MOV     AL, 4EH         ; mode: asynchronous, x16, 8 bits, no parity, 1 stop bit
        OUT     DX, AL
        MOV     AL, 37H         ; command: transmit and receive on
        OUT     DX, AL
        LEA     SI, MSG
NEXT:   MOV     DX, UCTL
WAITT:  IN      AL, DX
        TEST    AL, 01H         ; TxRDY
        JZ      WAITT
        MOV     AL, [SI]
        CMP     AL, '$'
        JE      DONE
        MOV     DX, UDATA
        OUT     DX, AL
        INC     SI
        JMP     NEXT
DONE:   MOV     DX, UCTL
WAITE:  IN      AL, DX
        TEST    AL, 04H         ; TxEMPTY: the last character has gone
        JZ      WAITE`) } },
  { title: "Hello, 8086 (DOS)", about: "The smallest DOS program that prints", files: { "HELLO.ASM": dos(
`MSG     DB      'Hello from the 8086!', 0DH, 0AH, '$'`,
`        LEA     DX, MSG
        MOV     AH, 09H
        INT     21H`) } },
  { title: "Trainer kit: largest number (key it in)", about: "A kit program: no segments, ORG 1000H, data at 1200H, result at 1300H", files: { "KIT.ASM": `; A trainer-kit program: key the listing's bytes in at 1000H with EB, the data at 1200H,
; then GO 1000 and EXEC. The count is at 1200H and the numbers follow; the largest goes to 1300H.
        ORG     1000H
        MOV     SI, 1200H
        MOV     CL, [SI]        ; the count
        INC     SI
        MOV     AL, [SI]
        DEC     CL
L1:     INC     SI
        CMP     AL, [SI]
        JNC     SKIP
        MOV     AL, [SI]
SKIP:   DEC     CL
        JNZ     L1
        MOV     [1300H], AL
        HLT

        ORG     1200H
        DB      05H, 23H, 7AH, 11H, 0FEH, 42H
` } },
  { title: "Graphics: colour bars", about: "Mode 13H, 16 bars drawn by writing video memory at A000:0000", files: { "BARS.ASM": dos(
`        ; no variables`,
`        MOV     AX, 0013H
        INT     10H
        MOV     AX, 0A000H
        MOV     ES, AX          ; the graphics screen
        XOR     DI, DI
        MOV     DX, 200         ; rows
ROWS:   MOV     AL, 0           ; colour
        MOV     BX, 16          ; bars
BAR:    MOV     CX, 20          ; 20 pixels a bar
        REP     STOSB
        INC     AL
        DEC     BX
        JNZ     BAR
        DEC     DX
        JNZ     ROWS
        MOV     AH, 0
        INT     16H             ; wait for a key
        MOV     AX, 0003H
        INT     10H`) } },
  { title: "Siren on the 8253's speaker", about: "Counter 1 (OUT1 drives the speaker), two notes in turn; turn the speaker on in Boards", files: { "SIREN.ASM": dos(
`T1      EQU     0FFC2H          ; 8253 counter 1
TCW     EQU     0FFC6H`,
`        MOV     DX, TCW
        MOV     AL, 76H         ; counter 1, LSB then MSB, mode 3
        OUT     DX, AL
        MOV     BX, 8           ; 8 times
TWO:    MOV     AX, 2500        ; 600 Hz
        CALL    NOTE
        MOV     AX, 1875        ; 800 Hz
        CALL    NOTE
        DEC     BX
        JNZ     TWO
        MOV     DX, TCW
        MOV     AL, 70H         ; counter 1 mode 0: quiet
        OUT     DX, AL`,
`NOTE    PROC    NEAR            ; count in AX, then about 0.25 s
        MOV     DX, T1
        OUT     DX, AL
        MOV     AL, AH
        OUT     DX, AL
        MOV     CX, 0
        MOV     SI, 1
N1:     LOOP    N1              ; 65536 x 17 clocks = 0.22 s
        RET
NOTE    ENDP
`) } },
];
