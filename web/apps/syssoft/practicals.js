// FoCT Virtual Labs - System Software Lab: the practicals, drawn from the system software / system programming labs
// of Indian universities (SPPU, Mumbai, GTU, Anna University, KTU, VTU, Delhi University) and the systems labs of the
// IITs. Each has a task and its sample input files; hints and "Check my work" are in checks.js, the solutions are
// examples (examples.js). During an exam the lab server sends both of those empty, so an exam shows the tasks alone.
//   files: the program(s) the student writes (the check looks for name.c, name.cpp or name.py)
//   inputs: sample input files, put into the editor's tabs with "Sample input"
export const PRACTICALS = [
  {
    id: "1", group: "Basics", title: "A symbol table", files: ["symtab"], task: `
<p>Write <code>symtab.c</code>, a symbol table with these operations. It reads commands, one per line, from its input
until <code>quit</code> (or the end of the input):</p>
<pre>insert NAME ADDRESS     modify NAME ADDRESS     search NAME     delete NAME     display</pre>
<ul>
  <li><code>search</code> prints the symbol and its address, or <code>not found</code>.</li>
  <li><code>display</code> prints every symbol and its address, one per line.</li>
  <li>Inserting a name that is already there is an error: say so.</li>
</ul>
<p>Try it: <code>./symtab &lt; commands.txt</code></p>`,
    inputs: { "commands.txt": "insert ALPHA 1000\ninsert BETA 1003\ninsert GAMMA 1006\nsearch BETA\nmodify BETA 2000\nsearch BETA\ndelete ALPHA\nsearch ALPHA\ninsert BETA 4000\ndisplay\nquit\n" },
  },
  {
    id: "2", group: "Assembler (hypothetical machine)", title: "Pass I of a two-pass assembler", files: ["pass1"], task: `
<p>Write <code>pass1.c</code>, Pass I of a two-pass assembler for the hypothetical machine of D. M. Dhamdhere's
<i>Systems Programming</i>. It reads the assembly program from the file named on the command line
(<code>./pass1 input.asm</code>) and produces, printed and in files for Pass II:</p>
<ul>
  <li>the symbol table SYMTAB (symbol, address), the literal table LITTAB (literal, address) and POOLTAB;</li>
  <li>the intermediate code, such as <code>(IS,04) (1) (L,01)</code> for <code>MOVER AREG, ='5'</code>.</li>
</ul>
<p>Mnemonics: IS: STOP 00, ADD 01, SUB 02, MULT 03, MOVER 04, MOVEM 05, COMP 06, BC 07, DIV 08, READ 09, PRINT 10;
AD: START 01, END 02, ORIGIN 03, EQU 04, LTORG 05; DL: DC 01, DS 02. Registers AREG..DREG are 1 to 4, and the
condition codes of BC: LT 1, LE 2, EQ 3, GT 4, GE 5, ANY 6. <i>Tools</i> shows the right tables for any program.</p>`,
    inputs: { "input.asm": `        START   200
        MOVER   AREG, ='5'
        MOVEM   AREG, A
LOOP    MOVER   AREG, A
        MOVER   CREG, B
        ADD     CREG, ='1'
        BC      ANY, NEXT
        LTORG
NEXT    SUB     AREG, ='1'
        BC      LT, BACK
LAST    STOP
        ORIGIN  LOOP+2
        MULT    CREG, B
        ORIGIN  LAST+1
A       DS      1
BACK    EQU     LOOP
B       DS      1
        END
` },
  },
  {
    id: "3", group: "Assembler (hypothetical machine)", title: "Pass II of a two-pass assembler", files: ["pass2"], task: `
<p>Write <code>pass2.c</code>, Pass II: from the intermediate code and the tables Pass I wrote, produce the machine code,
one instruction per line with its address, such as <code>200 + 04 1 206</code> (opcode, register, memory address).
DC gives its constant (<code>+ 00 0 005</code>), the literals theirs, and DS reserves words without code.</p>
<p>The check runs <code>./pass1 input.asm</code>, then <code>./pass2</code>, in the same folder (or one program,
<code>assembler.c</code>, if you wrote both passes in it).</p>`,
    inputs: { "input.asm": "@2" },
  },
  {
    id: "4", group: "Macro processor", title: "Pass I of a two-pass macro processor", files: ["macro1"], task: `
<p>Write <code>macro1.c</code>, Pass I of a two-pass macro processor. From the program named on the command line
(<code>./macro1 macro.asm</code>) it builds and prints:</p>
<ul>
  <li>MNT, the macro name table: name, number of positional and keyword parameters, MDT pointer, KPDTAB pointer;</li>
  <li>MDT, the macro definition table: the model statements with each parameter as <code>(P,n)</code>, its number in
    PNTAB, and <code>MEND</code>;</li>
  <li>PNTAB and KPDTAB (keyword parameters and their defaults, as in <code>&amp;REG=AREG</code>);</li>
  <li>the intermediate code: the program without the macro definitions.</li>
</ul>`,
    inputs: { "macro.asm": `MACRO
INCR    &MEM_VAL, &INCR_VAL, &REG=AREG
        MOVER   &REG, &MEM_VAL
        ADD     &REG, &INCR_VAL
        MOVEM   &REG, &MEM_VAL
MEND
MACRO
DECR    &A, &B, &REG=BREG
        MOVER   &REG, &A
        SUB     &REG, &B
        MOVEM   &REG, &A
MEND
        START   100
        READ    N1
        READ    N2
        INCR    N1, N2, REG=CREG
        DECR    N1, N2
        STOP
N1      DS      1
N2      DS      1
        END
` },
  },
  {
    id: "5", group: "Macro processor", title: "Pass II of a two-pass macro processor", files: ["macro2"], task: `
<p>Write <code>macro2.c</code>, Pass II: using Pass I's tables, expand every macro call in the intermediate code. For a
call, fill the actual parameter table APTAB (positional parameters in order, keyword ones by name, defaults from
KPDTAB), then print the call's model statements with the actual parameters, each line starting with <code>+</code>.
Lines that are not calls are copied as they are.</p>
<p>The check runs <code>./macro1 macro.asm</code>, then <code>./macro2</code> (or one program, <code>macro.c</code>).</p>`,
    inputs: { "macro.asm": "@4" },
  },
  {
    id: "6", group: "SIC assembler (Beck)", title: "Pass one of a SIC assembler", files: ["sicpass1"], task: `
<p>Write <code>sicpass1.c</code>, pass one of a two-pass assembler for the SIC machine of L. L. Beck's <i>System
Software</i>. It reads the program named on the command line (<code>./sicpass1 copy.asm</code>), keeps the location
counter LOCCTR, and prints the symbol table SYMTAB (symbol and address in hex), the intermediate file (each line with
its address) and the program's length. START gives the starting address in hex; WORD takes 3 bytes, RESW 3 bytes a
word, RESB a byte each, and BYTE as many bytes as its constant (<code>C'EOF'</code> 3, <code>X'F1'</code> 1).</p>`,
    inputs: { "copy.asm": `COPY    START   1000
FIRST   STL     RETADR
CLOOP   JSUB    RDREC
        LDA     LENGTH
        COMP    ZERO
        JEQ     ENDFIL
        JSUB    WRREC
        J       CLOOP
ENDFIL  LDA     EOF
        STA     BUFFER
        LDA     THREE
        STA     LENGTH
        JSUB    WRREC
        LDL     RETADR
        RSUB
EOF     BYTE    C'EOF'
THREE   WORD    3
ZERO    WORD    0
RETADR  RESW    1
LENGTH  RESW    1
BUFFER  RESB    4096
.       SUBROUTINE TO READ RECORD INTO BUFFER
RDREC   LDX     ZERO
        LDA     ZERO
RLOOP   TD      INPUT
        JEQ     RLOOP
        RD      INPUT
        COMP    ZERO
        JEQ     EXIT
        STCH    BUFFER,X
        TIX     MAXLEN
        JLT     RLOOP
EXIT    STX     LENGTH
        RSUB
INPUT   BYTE    X'F1'
MAXLEN  WORD    4096
.       SUBROUTINE TO WRITE RECORD FROM BUFFER
WRREC   LDX     ZERO
WLOOP   TD      OUTPUT
        JEQ     WLOOP
        LDCH    BUFFER,X
        WD      OUTPUT
        TIX     LENGTH
        JLT     WLOOP
        RSUB
OUTPUT  BYTE    X'05'
        END     FIRST
`, "optab.txt": "ADD 18\nAND 40\nCOMP 28\nDIV 24\nJ 3C\nJEQ 30\nJGT 34\nJLT 38\nJSUB 48\nLDA 00\nLDCH 50\nLDL 08\nLDX 04\nMUL 20\nOR 44\nRD D8\nRSUB 4C\nSTA 0C\nSTCH 54\nSTL 14\nSTSW E8\nSTX 10\nSUB 1C\nTD E0\nTIX 2C\nWD DC\n" },
  },
  {
    id: "7", group: "SIC assembler (Beck)", title: "Pass two of a SIC assembler", files: ["sicpass2"], task: `
<p>Write <code>sicpass2.c</code>, pass two: the object code of each instruction (opcode, the index bit and the 15-bit
address), and the object program with its Header, Text and End records, such as</p>
<pre>H^COPY  ^001000^00107A
T^001000^1E^141033482039...
E^001000</pre>
<p>The check runs <code>./sicpass1 copy.asm</code>, then <code>./sicpass2</code>, in the same folder (or one program,
<code>sicasm.c</code>), then loads your object program and compares the memory it fills.</p>`,
    inputs: { "copy.asm": "@6", "optab.txt": "@6" },
  },
  {
    id: "8", group: "SIC assembler (Beck)", title: "A single-pass (load-and-go) assembler", files: ["onepass"], task: `
<p>Write <code>onepass.c</code>, a single-pass assembler for SIC: a forward reference (a symbol used before it is
defined) goes on a list in its SYMTAB entry, and when the symbol is defined the instructions on the list are
completed, as extra Text records. Print the object program (<code>./onepass copy.asm</code>). The check loads it and
compares the memory it fills with the two-pass result.</p>`,
    inputs: { "copy.asm": "@6", "optab.txt": "@6" },
  },
  {
    id: "9", group: "Loaders and linkers", title: "An absolute loader", files: ["absloader"], task: `
<p>Write <code>absloader.c</code>: read an object program (<code>./absloader abs.obj</code>), check its Header record,
put the bytes of each Text record into memory at the address it gives, and print the memory that was loaded, an
address and its bytes on each line (as <code>001000 14 10 33 48</code>, or Beck's <code>001000 14103348 20390010
...</code>). Say where execution begins (the End record).</p>`,
    inputs: { "abs.obj": `H^COPY  ^001000^00107A
T^001000^1E^141033^482039^001036^281030^301015^482061^3C1003^00102A^0C1039^00102D
T^00101E^15^0C1036^482061^081033^4C0000^454F46^000003^000000
T^002039^1E^041030^001030^E0205D^30203F^D8205D^281030^302057^549039^2C205E^38203F
T^002057^1C^101036^4C0000^F1^001000^041030^E02079^302064^509039^DC2079^2C1036
T^002073^07^382064^4C0000^05
E^001000
` },
  },
  {
    id: "10", group: "Loaders and linkers", title: "A relocating loader", files: ["relocloader"], task: `
<p>Write <code>relocloader.c</code>: load a relocatable object program at the address given on the command line, in
hex (<code>./relocloader reloc.obj 4000</code>). Every Text record moves by the difference between that address and
the one in the Header record, and each Modification record (<code>M^000007^05</code>: 5 half-bytes at 000007) adds
the load address to the field it names. Print the loaded memory as in practical 9.</p>`,
    inputs: { "reloc.obj": `H^COPY  ^000000^001077
T^000000^1D^17202D^69202D^4B101036^032026^290000^332007^4B10105D^3F2FEC^032010
T^00001D^13^0F2016^010003^0F200D^4B10105D^3E2003^454F46
T^001036^1D^B410^B400^B440^75101000^E32019^332FFA^DB2013^A004^332008^57C003^B850
T^001053^1D^3B2FEA^134000^4F0000^F1^B410^774000^E32011^332FFA^53C003^DF2008^B850
T^001070^07^3B2FEF^4F0000^05
M^000007^05
M^000014^05
M^000027^05
E^000000
` },
  },
  {
    id: "11", group: "Loaders and linkers", title: "A linking loader", files: ["linkloader"], task: `
<p>Write <code>linkloader.c</code>, a two-pass linking loader (<code>./linkloader link.obj 4000</code>): the object
program has several control sections. Pass 1 gives each section its address, starting at the address on the command
line, and builds the external symbol table ESTAB from the Header and Define records. Pass 2 loads the Text records and
applies each Modification record with the address of the symbol it names (<code>M^000004^05^+RDREC</code>). Print
ESTAB (each control section and symbol with its address) and the loaded memory.</p>`,
    inputs: { "link.obj": `H^COPY  ^000000^001033
D^BUFFER^000033^BUFEND^001033^LENGTH^00002D
R^RDREC ^WRREC
T^000000^1D^172027^4B100000^032023^290000^332007^4B100000^3F2FEC^032016^0F2016
T^00001D^0D^010003^0F200A^4B100000^3E2000
T^000030^03^454F46
M^000004^05^+RDREC
M^000011^05^+WRREC
M^000024^05^+WRREC
E^000000
H^RDREC ^000000^00002B
R^BUFFER^LENGTH^BUFEND
T^000000^1D^B410^B400^B440^77201F^E3201B^332FFA^DB2015^A004^332009^57900000^B850
T^00001D^0E^3B2FE9^13100000^4F0000^F1^000000
M^000018^05^+BUFFER
M^000021^05^+LENGTH
M^000028^06^+BUFEND
M^000028^06^-BUFFER
E
H^WRREC ^000000^00001C
R^LENGTH^BUFFER
T^000000^1C^B410^77100000^E32012^332FFA^53900000^DF2008^B850^3B2FEE^4F0000^05
M^000003^05^+LENGTH
M^00000D^05^+BUFFER
E
` },
  },
  {
    id: "12", group: "Lexical analysis", title: "A lexical analyser in C", files: ["lexer"], task: `
<p>Write <code>lexer.c</code>: read a C program (<code>./lexer test.c</code>) and print each token with its class:
<i>keyword</i>, <i>identifier</i>, <i>constant</i> (numbers and characters), <i>string</i>, <i>operator</i> or
<i>special symbol</i> (punctuation such as <code>( ) { } ; ,</code>), one token per line. Skip spaces and
comments.</p>`,
    inputs: { "test.c": `/* sum of the first n numbers */
int main() {
    int n = 10, sum = 0;
    float avg;
    for (int i = 1; i <= n; i++) {
        sum = sum + i;   // add it
    }
    avg = sum / 2.5;
    printf("%d %f\\n", sum, avg);
    return 0;
}
` },
  },
  {
    id: "13", group: "Lexical analysis", title: "A calculator with lex and yacc", files: [], task: `
<p>With <code>flex</code> and <code>bison</code> (or <code>lex</code> and <code>yacc</code>) in the terminal, write
<code>calc.l</code> and <code>calc.y</code>: a calculator that reads one expression per line (numbers,
<code>+ - * /</code>, parentheses, the usual precedence) and prints its value.</p>
<pre>bison -d calc.y          # or: yacc -d calc.y
flex calc.l              # or: lex calc.l
gcc calc.tab.c lex.yy.c -o calc
./calc</pre>`,
    inputs: {},
  },
  {
    id: "14", group: "Machine level", title: "x86 assembly with NASM", files: [], task: `
<p>Write two programs for 32-bit Linux in NASM, using system calls (<code>int 0x80</code>) and no C library:</p>
<ul>
  <li><code>hello.asm</code> prints <code>Hello from NASM</code> and exits;</li>
  <li><code>sum.asm</code> adds the numbers 1 to 10 in a loop and exits with the sum (55) as its exit status.</li>
</ul>
<pre>nasm -f elf32 hello.asm -o hello.o
ld -m elf_i386 hello.o -o hello
./hello
./sum; echo $?</pre>
<p>Then look at what the assembler made: <code>objdump -d hello.o</code>, <code>readelf -h hello</code>,
<code>nm hello.o</code>.</p>`,
    inputs: {},
  },
  {
    id: "15", group: "Machine level", title: "Static and shared libraries", files: [], task: `
<p>Make a library of your own, both ways, and link a program with each:</p>
<ul>
  <li><code>mymath.c</code> has <code>int add(int a, int b)</code> and <code>int multiply(int a, int b)</code>, declared in
    <code>mymath.h</code>; <code>main.c</code> prints <code>add(2, 3)</code> and <code>multiply(4, 5)</code>.</li>
  <li>A static library <code>libmymath.a</code> (<code>ar</code>), and <code>prog_static</code> linked with it.</li>
  <li>A shared library <code>libmymath.so</code> (<code>-fPIC -shared</code>), and <code>prog_shared</code> linked with
    it, which runs with <code>LD_LIBRARY_PATH=.</code></li>
</ul>
<p>Look at them with <code>nm</code>, <code>readelf -d</code>, <code>ldd</code> and <code>objdump -r main.o</code> (the
relocations the linker completes).</p>`,
    inputs: {},
  },
  {
    id: "16", group: "Machine level", title: "Finding a bug with gdb", files: ["average"], task: `
<p><code>average.c</code> should print <code>Average = 5.50</code> for the six numbers in it, but it does not. Find the
two mistakes with the debugger, not by guessing:</p>
<pre>gcc -g average.c -o average
gdb ./average
(gdb) break main
(gdb) run
(gdb) next          (and: step, print i, print sum, watch sum, display, backtrace, continue)</pre>
<p>Then fix <code>average.c</code>.</p>`,
    inputs: { "average.c": `#include <stdio.h>

/* The average of the numbers: it should print "Average = 5.50". */
int main(void) {
    int numbers[6] = {2, 4, 6, 8, 7, 6};
    int n = 6, sum = 0;
    for (int i = 1; i <= n; i++)
        sum += numbers[i];
    float average = sum / n;
    printf("Average = %.2f\\n", average);
    return 0;
}
` },
  },
  {
    id: "17", group: "Machine level", title: "Building with make", files: [], task: `
<p>Write a <code>Makefile</code> for a program in three files, <code>main.c</code>, <code>util.c</code> and
<code>util.h</code> (<code>util.c</code> has <code>int square(int)</code>; <code>main.c</code> prints
<code>square(7)</code>):</p>
<ul>
  <li><code>make</code> builds <code>app</code> from <code>main.o</code> and <code>util.o</code>;</li>
  <li>a second <code>make</code> does nothing, and after a change to <code>util.c</code> only <code>util.o</code> and
    <code>app</code> are made again;</li>
  <li><code>make clean</code> removes <code>app</code> and the <code>.o</code> files.</li>
</ul>`,
    inputs: {},
  },
  {
    id: "18", group: "Machine level", title: "Macros of the C preprocessor", files: [], task: `
<p>Write <code>mymacros.h</code> with these macros, then see what the preprocessor makes of a program that uses them
with <code>gcc -E</code>:</p>
<ul>
  <li><code>SQUARE(x)</code> and <code>MAX(a, b)</code>, correct for any expression (<code>SQUARE(i + 1)</code> is
    <code>(i+1)*(i+1)</code>);</li>
  <li><code>STR(x)</code>, which makes its argument a string (<code>#</code>), and <code>CONCAT(a, b)</code>, which joins
    two names into one (<code>##</code>);</li>
  <li><code>DEBUG_PRINT(msg)</code>, which prints <code>DEBUG: msg</code> only when the program is compiled with
    <code>-DDEBUG</code>, and does nothing otherwise.</li>
</ul>`,
    inputs: {},
  },
  {
    id: "19", group: "Basics", title: "A simple text editor", files: ["editor"], task: `
<p>Write <code>editor.c</code>, a line editor working on a file (<code>./editor notes.txt</code>), with commands to
display the lines with their numbers, append a line, insert a line before line <i>n</i>, delete line <i>n</i>, replace
a word in every line, and save. Try each command on a file of your own.</p>`,
    inputs: { "notes.txt": "The quick brown fox\njumps over\nthe lazy dog.\n" },
  },
];

/** A practical's sample input files ("@N": the same file as practical N's). */
export function inputsOf(p) {
  const out = {};
  for (const [name, text] of Object.entries(p.inputs || {})) {
    out[name] = text.startsWith("@") ? PRACTICALS.find((q) => q.id === text.slice(1)).inputs[name] : text;
  }
  return out;
}
