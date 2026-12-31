"""Examples a teacher adds to the labs while they run (/__examples on the server PC), written by an AI.

The page on the server PC writes a prompt for the lab chosen: what that lab can run, its sample databases, and
the exact form the answer must take. The teacher pastes the prompt into any AI chat (Gemini, ChatGPT, Copilot,
Claude ...) and pastes the reply back, or, with a free Gemini API key saved here, the server asks Gemini itself.
The reply is read into examples (read_reply), checked for the lab, shown to the teacher (who can try each one
in the lab first) and added. From then on the lab lists them under "From your teacher" in its examples menu,
on every PC, without a reload of the server.

During an exam the students' PCs get no examples: /__examples/lab/<lab>.json is empty for them, Jupyter's
Examples folder is left out, and serve.py stops sending the labs' own example files (exam_mode.example_file).

Several lab servers share their examples as they share Python packages: the lab's other servers are the ones
listed on the Python packages page, and the newest change to an example wins.

Files: examples/examples.json, and examples/gemini.json with the API key, next to the web folder.
Only the Python standard library is used.
"""
import base64
import json
import os
import re
import secrets
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import builtin              # the labs' own examples: their titles, and their files without the hidden ones
from exam_mode import CATEGORIES   # the home page's groups of labs
import manual               # reading a lab manual (PDF or Word): its experiments and their programs
import packages             # the lab's other servers (listed on the Python packages page) and how to reach them

UA = "FoCT-Virtual-Labs-server"
GEMINI_URL = os.environ.get("FOCT_GEMINI_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
GEMINI_MODEL = "gemini-flash-latest"         # Google's name for its newest Flash model, which the free tier includes
GEMINI_TIMEOUT = 300                         # seconds: writing several examples can take a minute or two
REPLY_MAX = 2 << 20                          # characters in a pasted reply
TEXT_MAX = 200 << 10                         # characters in one example
PER_REPLY = 20                               # examples read from one reply
PER_LAB = 300                                # examples kept for one lab
SYNC_EVERY = 60                              # seconds between looks at the other servers
PING_GAP = 3
MANUALS_KEPT = 8                             # lab manuals kept on the server PC (the newest)
GEMINI_PDF_MAX = 15 << 20                    # a manual Gemini reads itself travels in the request (about 20 MB at most)
PER_PROMPT = 10                              # experiments in one prompt

LABS = {   # the labs examples can be written for (the ids are exam_mode.LABS's)
    "c": {"name": "C", "page": "/apps/code/?lang=c"},
    "cpp": {"name": "C++", "page": "/apps/code/?lang=cpp"},
    "java": {"name": "Java", "page": "/apps/code/?lang=java"},
    "python": {"name": "Python IDE", "page": "/apps/code/?lang=python"},
    "r": {"name": "R", "page": "/apps/code/?lang=r"},
    "octave": {"name": "Octave", "page": "/apps/code/?lang=octave"},
    "prolog": {"name": "Prolog", "page": "/apps/code/?lang=prolog"},
    "web": {"name": "Web Programming", "page": "/apps/web/"},
    "git": {"name": "Git Lab", "page": "/apps/git/"},
    "lex": {"name": "Lex & Yacc", "page": "/apps/code/?lang=lex"},
    "oslab": {"name": "OS Lab", "page": "/apps/oslab/"},
    "linux": {"name": "Linux Lab", "page": "/apps/linux/"},
    "syssoft": {"name": "System Software Lab", "page": "/apps/syssoft/"},
    "verilog": {"name": "Verilog", "page": "/apps/code/?lang=verilog"},
    "i8086": {"name": "8086 Microprocessor Lab", "page": "/apps/i8086/"},
    "asm": {"name": "MIPS and RISC-V Lab", "page": "/apps/asm/"},
    "iot": {"name": "IoT Lab", "page": "/apps/iot/"},
    "sql": {"name": "SQL", "page": "/apps/sql/"},
    "mongo": {"name": "MongoDB", "page": "/apps/mongo/"},
    "chain": {"name": "Blockchain Lab", "page": "/apps/chain/"},
    "quantum": {"name": "Quantum Circuits", "page": "/apps/quantum/"},
    "spice": {"name": "SPICE", "page": "/apps/spice/"},
    "netsim": {"name": "Network simulator", "page": "/apps/netsim/"},
    "cdtools": {"name": "Compiler design tools", "page": "/apps/cdtools/"},
    "jupyter": {"name": "Jupyter", "page": "/apps/notebook/lab/index.html"},
}
# The labs whose examples a teacher can hide or show: those above, and the third-party ones with ready-made examples
POLICY_LABS = dict(LABS, circuit={"name": "Circuit simulator", "page": "/apps/circuit/"},
                   drawio={"name": "Diagrams (draw.io)", "page": "/apps/drawio/index.html"},
                   packets={"name": "Packet Analyzer", "page": "/apps/packets/"})


def clean_policy(p):
    """The teacher's switches: {"off": every example hidden, "labs_off": [labs], "hidden": {lab: [built-in keys]}, "at"}."""
    p = p if isinstance(p, dict) else {}
    hidden = p.get("hidden") if isinstance(p.get("hidden"), dict) else {}
    return {"off": bool(p.get("off")),
            "labs_off": sorted({str(x) for x in p.get("labs_off") or [] if x in POLICY_LABS}),
            "hidden": {lab: sorted({str(k)[:300] for k in keys if isinstance(k, str)})[:2000]
                       for lab, keys in hidden.items() if lab in POLICY_LABS and isinstance(keys, list) and keys},
            "at": float(p.get("at") or 0) if isinstance(p.get("at"), (int, float)) else 0.0}


CD_TOOLS = {"grammar": "FIRST, FOLLOW & LL(1), and LR parsing", "operator": "Operator precedence",
            "regex": "Regex to NFA to DFA", "code": "Intermediate code"}
CD_TABS = {"grammar": "grammar", "operator": "op", "regex": "regex", "code": "icg"}
LEVELS = {"beginner": "for beginners: short and simple, with a comment on almost every step",
          "intermediate": "for students who know the basics",
          "advanced": "for final-year students: fuller programs, closer to real use"}
SQL_DATA = {"company": "company", "emp": "company", "university": "university", "student": "university",
            "library": "library"}
MONGO_DATA = {"college": "college", "shop": "shop", "library": "library"}
NOTEBOOK_DIR = "Examples"                    # Jupyter's folder of the teacher's notebooks


class Problem(Exception):
    """Something the teacher must fix; the message says what."""


# ---------------------------------------------------------------- what each lab can run (for the prompt)
SQL_SAMPLES = """Sample databases (the lab loads the one an example names before running it):
  - company: dept(deptno, dname, loc), emp(empno, ename, job, mgr -> emp.empno, hiredate, sal, comm, deptno -> dept),
    salgrade(grade, losal, hisal) - the classic EMP/DEPT data (14 employees, 4 departments, 5 grades);
  - university: department(dept_id like 'CSE', dept_name, building), student(roll_no, name, dept_id, semester 1-8,
    city, cgpa), course(course_id, title, dept_id, credits), enrollment(roll_no, course_id, marks 0-100);
  - library: book(book_id, title, author, publisher, year, copies), member(member_id, name, type 'student' or
    'faculty', joined), issue(issue_id, book_id, member_id, issue_date, return_date NULL until returned)."""

MONGO_SAMPLES = """Sample databases (the lab loads the one an example names, which then starts with: use <name>):
  - college: students {rollno, name, gender, dept like "CSE", year, cgpa, marks: {dbms, os, cn}, skills: [...],
    address: {city, state, pin}, hostel, email, joined, phone (some students only)}, courses {_id like "CS301",
    title, dept, semester, credits, faculty}, departments {_id like "CSE", name, hod, block, intake},
    enrolments {rollno, course, semester, marks, grade};
  - shop: customers {_id, name, email, city, membership, joined}, products {_id like "P101", name, category,
    price, stock, tags: [...], rating}, orders {_id, customer_id, order_date, status "delivered" / "shipped" /
    "pending" / "cancelled", payment "UPI" / "card" / "COD", items: [{product_id, qty, price}], total, city};
  - library: books {_id, isbn, title, authors: [...], year, genres: [...], publisher, pages,
    copies: {total, available}, summary, ratings: [...]}, members {_id like "M001", name, type, dept},
    loans {_id, book_id, member_id, issued, due, returned (null until returned)}."""

# The IoT Lab's parts an example's circuit may have (web/apps/iot/parts.js, modules.js, chips.js): type -> (what it
# is, its pins). Parts on I2C, and the RFID reader's SPI pins, sit on the board's bus pins and have no pins here.
IOT_PARTS = {
    "led": ("an LED; color=red, green, yellow, blue, white or orange", ["a"]),
    "rgb": ("an RGB LED, common cathode", ["r", "g", "b"]),
    "button": ("a push button to GND", ["s"]),
    "switch": ("a slide switch, HIGH when on", ["s"]),
    "pot": ("a potentiometer, analog", ["w"]),
    "ldr": ("a light sensor (LDR), analog, brighter is higher", ["o"]),
    "lm35": ("an LM35 temperature sensor, analog, 10 mV per degree", ["o"]),
    "buzzer": ("a buzzer; kind=passive (tone()) or active (sounds when HIGH)", ["s"]),
    "servo": ("a servo motor", ["s"]),
    "lcd": ("a 16x2 LCD in 4-bit mode", ["rs", "e", "d4", "d5", "d6", "d7"]),
    "lcdi2c": ("a 16x2 LCD with an I2C backpack at 0x27", []),
    "oled": ("an SSD1306 OLED, 128x64, I2C at 0x3C", []),
    "seg7": ("a 7-segment display, common cathode (a segment lights when HIGH)", ["a", "b", "c", "d", "e", "f", "g", "dp"]),
    "seg4": ("a 4-digit 7-segment display, common cathode, multiplexed: a digit lights while its D pin is LOW", ["a", "b", "c", "d", "e", "f", "g", "dp", "d1", "d2", "d3", "d4"]),
    "ultrasonic": ("an HC-SR04 ultrasonic distance sensor", ["trig", "echo"]),
    "dht": ("a DHT11 or DHT22; model=DHT11 or DHT22", ["d"]),
    "pir": ("a PIR motion sensor, HIGH on motion", ["o"]),
    "relay": ("a relay module switching a lamp, on when IN is HIGH", ["in"]),
    "motor": ("a DC motor on an L298N driver", ["en", "in1", "in2"]),
    "stepper": ("a 28BYJ-48 stepper on a ULN2003 driver", ["in1", "in2", "in3", "in4"]),
    "keypad": ("a 4x4 keypad", ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"]),
    "soil": ("a soil moisture sensor, analog, wetter is lower", ["o"]),
    "gas": ("an MQ-2 gas sensor, analog AO and a digital DO that goes LOW on gas", ["ao", "do"]),
    "joystick": ("a joystick, two analog axes and a push switch to GND", ["x", "y", "sw"]),
    "sensor": ("a digital sensor module, LOW when it senses (touch: HIGH); kind=IR obstacle, flame, sound, tilt or touch", ["o"]),
    "shift595": ("a 74HC595 shift register with 8 LEDs", ["ds", "sh", "st"]),
    "esp01": ("an ESP-01 Wi-Fi module with AT commands, for the Uno; its TX to the Uno's RX pin", ["tx", "rx"]),
    "hc05": ("an HC-05 Bluetooth module (the student types as a phone would)", ["tx", "rx"]),
    "rtc": ("a DS3231 real-time clock, I2C", []),
    "mpu6050": ("an MPU6050 accelerometer and gyroscope, I2C at 0x68", []),
    "bmp180": ("a BMP180 pressure and temperature sensor, I2C", []),
    "rfid": ("an RC522 RFID reader on SPI, with two cards to tap", ["ss", "rst"]),
    "ir": ("an IR receiver and a remote (NEC codes)", ["o"]),
}
IOT_PART_NAMES = {   # what an answer may call a part
    "lcd_i2c": "lcdi2c", "i2c_lcd": "lcdi2c", "lcd1602_i2c": "lcdi2c", "hc-sr04": "ultrasonic", "hcsr04": "ultrasonic",
    "sr04": "ultrasonic", "dht11": "dht", "dht22": "dht", "pushbutton": "button", "push_button": "button",
    "potentiometer": "pot", "rc522": "rfid", "mfrc522": "rfid", "ds3231": "rtc", "ds1307": "rtc", "ssd1306": "oled",
    "74hc595": "shift595", "l298n": "motor", "dc_motor": "motor", "28byj-48": "stepper", "uln2003": "stepper",
    "mq2": "gas", "mq-2": "gas", "esp-01": "esp01", "esp8266": "esp01", "hc-05": "hc05", "bluetooth": "hc05",
    "ir_receiver": "ir", "irremote": "ir", "mpu-6050": "mpu6050", "bmp-180": "bmp180", "bmp085": "bmp180",
    "photoresistor": "ldr", "light_sensor": "ldr", "relay_module": "relay", "rgb_led": "rgb", "7segment": "seg7",
    "seven_segment": "seg7", "pir_sensor": "pir", "buzzer_module": "buzzer", "slide_switch": "switch",
    "soil_moisture": "soil", "lm-35": "lm35",
}
IOT_BOARDS = {"uno": "Arduino Uno", "esp32": "ESP32 DevKit", "pi": "Raspberry Pi 4", "pico": "Raspberry Pi Pico"}
IOT_PINS = {   # web/apps/iot/boards.js
    "uno": {f"D{n}" for n in range(14)} | {f"A{n}" for n in range(6)},
    "esp32": {f"GPIO{n}" for n in (0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39)},
    "pico": {f"GP{n}" for n in range(29) if n < 23 or n > 24},
    "pi": {f"GPIO{n}" for n in range(28)} | {f"CH{n}" for n in range(8)},
}
IOT_ANALOG_PINS = {"uno": {f"A{n}" for n in range(6)}, "pico": {"GP26", "GP27", "GP28"}, "pi": {f"CH{n}" for n in range(8)},
                   "esp32": {f"GPIO{n}" for n in (32, 33, 34, 35, 36, 39, 25, 26, 27, 14, 12, 13, 15, 2, 4)}}
IOT_I2C = {"uno": {"A4", "A5"}, "esp32": {"GPIO21", "GPIO22"}, "pico": {"GP4", "GP5"}, "pi": {"GPIO2", "GPIO3"}}
IOT_ANALOG = {"pot": {"w"}, "ldr": {"o"}, "lm35": {"o"}, "soil": {"o"}, "gas": {"ao"}, "joystick": {"x", "y"}}
IOT_OPTIONAL = {"gas": {"ao", "do"}, "joystick": {"sw"}, "seg7": {"dp"}, "seg4": {"dp"}}

ABOUT = {
    "octave": [
        "GNU Octave 10 running inside the browser: programs in MATLAB's language. Each example is one file, main.m, which runs "
        "from top to bottom; functions may stand in the same file, after a first command such as 1;",
        "There: matrices, strings, cells, structures, polynomials, fzero, fminsearch, ode45, quad, interp1, fft, and the packages "
        "symbolic, control, signal, image, statistics, optim, communications, fuzzy-logic-toolkit and others: write pkg load signal, for example.",
        "plot, subplot, bar, hist, contour, surf, mesh, title, xlabel, legend and the like draw in a window beside the output.",
        "input() asks the student in the console. Print results with disp or printf.",
        "Not available: Simulink, windows of one's own (GUIDE, uicontrol), xlsread, and downloading.",
    ],
    "prolog": [
        "SWI-Prolog 10 running inside the browser. Each example is one file, main.pl, with facts and rules; the student types the "
        "queries at the ?- prompt.",
        "Write the queries to try as comments at the top, one per line, exactly like this:  %   ?- grandparent(X, ram).  The lab "
        "shows them as buttons.",
        "The usual libraries are there: lists, apply, aggregate, dcg/basics, clpfd (:- use_module(library(clpfd)).), format/2, "
        "assertz and retract (declare such predicates with :- dynamic).",
        "read/1 reads a term that the student types, ending in a full stop. Not available: XPCE windows, sockets and packs.",
    ],
    "web": [
        "HTML5, CSS and JavaScript in a page of its own, and PHP 8.4 with MySQL as on a XAMPP server, all inside the browser. An "
        "example is one or more files of one web site, in one folder: index.html, style.css, script.js, save.php ...",
        "PHP: $_GET, $_POST, $_SESSION, cookies, file uploads, mysqli and PDO work. The database server is localhost with the user root "
        "and no password; make the database and its tables in the program (CREATE DATABASE IF NOT EXISTS ...).",
        "jQuery and Bootstrap 5 load from their usual CDN addresses, which the lab answers itself. Nothing else comes from the internet: "
        "no other libraries, fonts, pictures or web services.",
        "Pictures: draw them with SVG or CSS. There is no Node.js and no build step.",
        "The first page is index.html or index.php.",
    ],
    "git": [
        "A terminal with real Git and the usual commands of the shell, and beside it a guide. An example is such a guide: short "
        "explanations with the commands to type.",
        "The guide is plain text. A line that starts with  $  is a command that the student types or clicks, for example:  $ git status",
        "A line that starts with  !  is a command that prepares the folder before the student begins, unseen:  ! git init -q  . The first "
        "line is  @ name  with the name of the folder. A line that starts with  #  is a heading.",
        "A line that starts with  ?  is a check for an exercise: a text, then  ::  and a shell command that succeeds when it is done, such as  "
        "? There are three commits :: test \"$(git rev-list --count HEAD)\" -ge 3",
        "All other lines are text; `code` and **bold** work, and an empty line starts a new paragraph.",
        "Files are written with echo and printf ('line 1\\nline 2\\n'). git commit always gets its message with -m. The branch is main.",
        "The lab's own server answers to addresses such as https://github.com/foct/notes.git; the first git push -u origin main makes the "
        "repository there. Not available: the internet, submodules, git add -p, hooks.",
    ],
    "verilog": [
        "Icarus Verilog 12 running inside the browser, with a waveform viewer. An example has the design in one file and its test bench "
        "in another one (testbench.v), both plain Verilog (IEEE 1364-2005; some SystemVerilog works).",
        "The test bench has no ports, sets the inputs with # delays, prints with $display or $monitor, and ends with $finish.",
        "For the waveforms it starts with  initial begin $dumpfile(\"wave.vcd\"); $dumpvars(0, testbench); end",
        "There is no synthesis and no FPGA board.",
    ],
    "asm": [
        "Assembly for MIPS32 (as in the MARS and SPIM simulators) or RISC-V RV32IMFD (as in RARS). Each example is one program; its first "
        "comment says which processor it is for.",
        "Programs have .data and .text parts and start at main. Printing and reading use system calls: for MIPS syscall with the service in "
        "$v0 (1 print integer, 4 print string, 5 read integer, 8 read string, 10 exit, 11 print character), for RISC-V ecall with the "
        "service in a7 (the same numbers).",
        "Every program ends with the exit call. Pseudo-instructions (li, la, move, mv, blt ...) work. Give each step a comment.",
    ],
    "chain": [
        "Solidity 0.8.39 on an Ethereum chain of the lab's own, inside the browser. Begin with // SPDX-License-Identifier: MIT and "
        "pragma solidity ^0.8.0; . An example is one file or several, each with one or more contracts.",
        "The student deploys the contract with a button and calls its functions with forms: ten accounts with 100 Ether each, a value to "
        "send, and a clock that can be put forward. Say in about what to deploy and call.",
        "import \"@openzeppelin/contracts/...\" works (version 5: Ownable takes the owner in its constructor); other files are imported "
        "with import \"./Name.sol\";",
        "Use events, and require with a message or custom errors, so that the student sees what happens. Not available: oracles, other "
        "networks, web pages with ethers.js.",
    ],
    "quantum": [
        "Quantum circuits in OpenQASM, drawn and simulated inside the browser, with up to 20 qubits. Each example is one program.",
        "Write OpenQASM 3: OPENQASM 3.0; include \"stdgates.inc\"; qubit[2] q; bit[2] c; then gates such as h q[0]; cx q[0], q[1]; "
        "rx(pi/2) q[0]; and c = measure q; or c[0] = measure q[0];",
        "Also there: if (c[0] == 1) x q[1]; loops as for int i in [0:3] { h q[i]; }, const int n = 4;, gate definitions, barrier, reset, and "
        "the modifiers ctrl @, negctrl @, inv @ and pow(2) @.",
        "Not available: def, while, switch, timing and pulses. The first qubit is the last digit of a result, as in Qiskit.",
        "Explain each step with a // comment, and say what the result should be.",
    ],
    "c": [
        "Programs are C17, compiled by clang to WebAssembly and run inside the browser. Each example is one file, main.c.",
        "The C standard library is there: stdio.h, stdlib.h, string.h, math.h, ctype.h, time.h, limits.h, stdbool.h ...",
        "Not available: fork, threads, signals and sockets. Write standard C, without void main() and system().",
        "For drawing (only when the topic asks for graphics): Turbo C's graphics.h works, with initgraph(&gd, &gm, \"\"), "
        "640 x 480 pixels, 16 colours, fill patterns, text, getimage, putimage; delay() is in dos.h, getch() and kbhit() in "
        "conio.h. End such a program with getch(); closegraph();",
        "Input: scanf, getchar and fgets read what the student types in the console. Print a prompt before each input.",
        "A program may create, write and read its own files in the current folder.",
    ],
    "cpp": [
        "Programs are C++20, compiled by clang to WebAssembly and run inside the browser. Each example is one file, main.cpp.",
        "The standard library is there: iostream, iomanip, string, vector, map, set, stack, queue, algorithm, memory, "
        "exceptions, templates ...; write each #include rather than bits/stdc++.h.",
        "Not available: threads (std::thread) and sockets. Write standard C++, without conio.h, windows.h and system().",
        "For drawing (only when the topic asks for graphics): graphics.h (Turbo C's, and WinBGIm's mouse functions) works, with "
        "initgraph(&gd, &gm, \"\") and 640 x 480 pixels; delay() is in dos.h, getch() and kbhit() in conio.h. End such a "
        "program with getch(); closegraph();",
        "Input with cin. Print a prompt before each input.",
    ],
    "java": [
        "Java 21. Each example is one file, Main.java: the class with main() is public class Main, and any other "
        "classes go in the same file without the word public.",
        "Input with java.util.Scanner(System.in). Print a prompt before each input.",
        "Stay with java.lang and java.util. Threads work: Thread, Runnable, synchronized, wait and notify.",
        "On PCs that open the labs over plain HTTP these do not work: files, JDBC, and the thread pools and locks of "
        "java.util.concurrent.",
        "JDBC (only when the topic asks for a database): java.sql works with the lab's own database, H2. Use "
        "DriverManager.getConnection(\"jdbc:mysql://localhost:3306/college\", \"root\", \"root\") or a jdbc:oracle:thin or "
        "jdbc:h2:mem address, make the tables in the program itself (DROP TABLE IF EXISTS first), and close the connection. "
        "Stored procedures of MySQL and Oracle do not work.",
        "Not available: networking, Swing, AWT and JavaFX windows. Avoid reflection.",
    ],
    "python": [
        "Python 3.14 (Pyodide) running inside the browser. Each example is one file, main.py.",
        "The standard library is there, and numpy, pandas, matplotlib, scipy, sympy, networkx and scikit-learn load "
        "by themselves when imported. plt.show() shows a plot below the program's output.",
        "input() reads what the student types in the console.",
        "Not available: threads, multiprocessing, sockets and the internet, tkinter, turtle and pip install.",
    ],
    "r": [
        "R 4.6 (webR) running inside the browser. Each example is one file, main.R, which runs from top to bottom as Rscript "
        "does it: a value that is not assigned is printed, and an error ends the program.",
        "These packages load by themselves with library(): the tidyverse (ggplot2, dplyr, tidyr, readr, stringr, lubridate), "
        "data.table, reshape2, MASS, rpart, rpart.plot, party, class, cluster, e1071, caret, randomForest, nnet, neuralnet, "
        "glmnet, gbm, arules, factoextra, forecast, tseries, tm, wordcloud, corrplot, gridExtra, igraph, survival, psych "
        "and car. Leave install.packages() out.",
        "Take R's own data sets (iris, mtcars, airquality, AirPassengers ...), or make the data in the program. There are no "
        "files to read, except those that the program writes first (write.csv, then read.csv).",
        "Plots of plot(), hist(), barplot() and so on, and of ggplot2, appear below the program's output.",
        "readline() and scan() read what the student types in the console.",
        "Not available: the internet, windows (View, tcltk, shiny, plotly), packages written in Java (xlsx, RWeka), keras and "
        "tensorflow.",
    ],
    "lex": [
        "flex 2.5 (lex) and Berkeley yacc (byacc) run inside the browser; the C they write is compiled by clang (C17).",
        "A scanner on its own is one .l file. A parser is a .y file together with a .l file: the .l file includes "
        "\"y.tab.h\" for the token names, and main() is in the .y file.",
        "Every program has main(); a .l file defines int yywrap(void) { return 1; } (or uses %option noyywrap), and a .y "
        "file defines void yyerror(const char *s).",
        "The program reads standard input: the student types the input and presses Ctrl+D to end it. Say in about what "
        "to type.",
    ],
    "oslab": [
        "A real Linux (Alpine 3.24, 32-bit x86, one CPU) running inside the browser, with gcc 15, g++, tcc, Python 3.14 "
        "and bash. Each example is one file in the student's home folder: a .c, .cpp, .py or .sh file.",
        "C is compiled with gcc -Wall -pthread ... -lm. POSIX works: fork, exec, wait, pipes and FIFOs, System V and POSIX "
        "shared memory, message queues and semaphores, signals, pthreads with mutexes, condition variables and "
        "semaphores, and /proc. The student can use ps, top, pstree, kill, ipcs and strace beside the program.",
        "There is one CPU and threads switch only now and then: to show a race condition, do a little work between "
        "reading and writing the shared data (usleep(1000), say).",
        "No internet, no installing packages (apk, pip) and no windows (GUI).",
        "Every program ends by itself within a few seconds and prints what it is doing (process ids and so on), so the "
        "student can follow it.",
    ],
    "linux": [
        "A Linux server laid out like Red Hat Enterprise Linux 5/6 (Alpine Linux underneath), running inside the browser: "
        "station1.example.com, 192.168.0.1, where the student is root. A second machine, client.example.com "
        "(192.168.0.100), is on the same network (192.168.0.0/24) and has a terminal of its own.",
        "Red Hat's ways work: service and chkconfig, runlevels in /etc/inittab, /etc/sysconfig/network-scripts/ifcfg-* "
        "with ifup and ifdown, and rpm. Packages to install are on the machine's CD, in /media/cdrom/Server: ftp, vsftpd, "
        "telnet, tree, zsh and dhcp. Installed already: useradd, chage, setfacl, crontab and at, iptables (service "
        "iptables save), fdisk, mdadm, LVM, quota tools, NFS and autofs, BIND, Apache (httpd), Samba, Postfix and mail, "
        "sudo, ssh, scp and rsync, tar and cpio, gcc, vi and nano.",
        "/dev/sdb is a blank 1 GB disk for partitions, RAID, LVM and quotas. root's password is foct123.",
        "There is no yum and no internet, and no graphical desktop (X). SELinux's commands change only the setting: the "
        "kernel does not enforce it.",
        "Write the commands as the student types them, one per line, each with a # comment line above it saying what it "
        "does. Give an interactive program (fdisk, ftp) its input as a heredoc or as the lines that follow it. A line "
        "#@ client makes the commands after it run on client.example.com, and #@ station1 brings them back.",
    ],
    "syssoft": [
        "A real Linux (Alpine 3.24, 32-bit x86) running inside the browser, for the system software (system programming) "
        "course. Each example is one file in the student's home folder: a C program (.c), an input file for one (.asm "
        "with an assembly program for the student's own assembler, .obj with an object program, .txt), a NASM program "
        "for 32-bit Linux (.asm), or a lex (.l) or yacc (.y) file.",
        "There: gcc and tcc for C, g++, python3, flex and bison, nasm, as, ld, ar, nm, objdump, readelf, make and gdb.",
        "The course's machines: D. M. Dhamdhere's hypothetical machine (IS: STOP 00, ADD 01, SUB 02, MULT 03, MOVER 04, "
        "MOVEM 05, COMP 06, BC 07, DIV 08, READ 09, PRINT 10; AD: START 01, END 02, ORIGIN 03, EQU 04, LTORG 05; DL: DC 01, "
        "DS 02; registers AREG to DREG are 1 to 4), and L. L. Beck's SIC and SIC/XE, whose object programs have H, D, R, T, "
        "M and E records.",
        "A C program reads its input file named on the command line (argv[1]) and prints its tables and results, so the "
        "student can follow it. No internet, no installing packages.",
    ],
    "i8086": [
        "A simulated Intel 8086 in the browser, for the microprocessor lab, and a DOS machine (FreeDOS) with MASM "
        "(JWasm), LINK and DEBUG. Each example is one MASM / TASM program (.ASM) that assembles with MASM 6 or TASM.",
        "A DOS program: .MODEL SMALL, .STACK 100H, .DATA with the variables, .CODE with MAIN PROC, MOV AX, @DATA / "
        "MOV DS, AX first and MOV AH, 4CH / INT 21H at the end, END MAIN. 8086 instructions only (no 80186 or later: "
        "no PUSH of a number, no shift by a number other than 1 or CL, no IMUL with more than one operand). Ports above "
        "255 are used through DX (MOV DX, port / OUT DX, AL). Hexadecimal numbers end with H and start with a digit "
        "(0FFH). The services are INT 21H (console, strings, files, time), INT 10H (text, and graphics mode 13H) and "
        "INT 16H.",
        "The trainer kit's chips are at these I/O ports: 8255 PPI-1 port A 0FFE0H, B 0FFE2H, C 0FFE4H, control 0FFE6H; "
        "8255 PPI-2 at 0FFF0H, 0FFF2H, 0FFF4H, 0FFF6H; 8253 counters 0FFC0H, 0FFC2H, 0FFC4H, control 0FFC6H (clock "
        "1.5 MHz); 8259 0FFC8H (A0 = 0) and 0FFCAH (A0 = 1); 8279 data 0FFD0H, command 0FFD2H; 8251 data 0FFD8H, "
        "control 0FFDAH. The boards on the 8255s: LEDs on port A and switches on port B; a 4-digit 7-segment display "
        "(segments on port A, bit 0 = a ... bit 6 = g, 1 = on; digits on PC0-PC3, one at a time); a stepper motor "
        "(coils A-D on PA0-PA3); traffic lights; a DAC (port A) with an oscilloscope; an ADC 0809 (data on port A, "
        "channel on PC0-PC2, ALE and START on PC3, EOC on PC7); a 4x4 keypad (rows PC4-PC7, columns PC0-PC3); a 16x2 "
        "LCD (data on port A, RS PB0, R/W PB1, E PB2). The CPU runs at 5 MHz: a LOOP takes 17 clocks.",
        "Comment the program line by line, in the style of a lab record.",
    ],
    "iot": [
        "An IoT lab with simulated boards inside the browser: the program runs on the board, and the parts of its "
        "circuit (LEDs, buttons, sensors with sliders the student moves, displays ...) behave as the real ones. Each "
        "example is ONE program file for one board, and the circuit it needs.",
        "board: uno, an Arduino Uno (ATmega328P at 16 MHz, 5 V; the sketch is real Arduino C++ compiled for it; pins "
        "D0-D13 and A0-A5, PWM on D3, D5, D6, D9, D10, D11, I2C on A4/A5, SPI on D13/D11/D12, its own LED on D13, "
        "interrupts on D2 and D3; analogRead gives 0-1023). Libraries: Servo, Wire, SPI, EEPROM, SoftwareSerial, "
        "LiquidCrystal, LiquidCrystal_I2C, Adafruit_SSD1306 with Adafruit_GFX, DHT, Keypad, Stepper, RTClib, MFRC522, "
        "IRremote, Adafruit_MPU6050 or MPU6050, Adafruit_BMP085. The Uno has no Wi-Fi: it reaches the network only "
        "through an ESP-01 module with AT commands on SoftwareSerial.",
        "board: esp32, an ESP32 DevKit (Arduino C++, 3.3 V; pins GPIO0-GPIO39 as on the DevKit, GPIO34-39 input only, "
        "analogRead 0-4095 on the ADC pins such as GPIO32-36 and GPIO39, I2C on GPIO21/GPIO22, SPI on "
        "GPIO18/GPIO23/GPIO19, its own LED on GPIO2; ledcAttach or analogWrite for PWM). Wi-Fi: WiFi.begin(\"FoCT-IoT-Lab\", "
        "\"iotlab123\"). Libraries besides the Uno's: WiFi, HTTPClient, WebServer (its pages open in the lab's Web view), "
        "PubSubClient (MQTT), ThingSpeak, ESP32Servo, Preferences.",
        "board: pi, a Raspberry Pi 4 running Python 3 (the file is .py): gpiozero (LED, PWMLED, RGBLED, Button, "
        "MotionSensor, DistanceSensor, Buzzer, Servo, AngularServo, Motor, LEDBoard, TrafficLights, MCP3008 ...), "
        "RPi.GPIO, smbus2, spidev, adafruit_dht, requests, paho-mqtt, Flask (its pages open in the Web view), RPLCD, "
        "mpu6050, Adafruit_BMP and mfrc522. Pins are BCM numbers, GPIO2-GPIO27 (I2C on GPIO2/GPIO3, SPI on GPIO10 "
        "MOSI, GPIO9 MISO and GPIO11 SCLK, with CE0 on GPIO8); the Pi has no analog inputs: analog parts go to an "
        "MCP3008 on SPI CE0, channels CH0-CH7, read with gpiozero's MCP3008(channel=n).",
        "board: pico, a Raspberry Pi Pico running MicroPython (the file is .py): machine (Pin, PWM, ADC, I2C, SoftI2C, "
        "SPI, UART, Timer), time (sleep, sleep_ms, ticks_ms), dht and framebuf; no Wi-Fi and no display drivers, so "
        "write any LCD or OLED driver in the program itself. Pins GP0-GP22 and GP26-GP28, ADC on GP26-GP28 "
        "(read_u16 gives 0-65535), I2C(0) on GP4 (SDA) and GP5 (SCL), its own LED on GP25 (Pin(\"LED\") works too).",
        "The lab's cloud stands in for the internet: http://api.thingspeak.com/update?api_key=<the channel's Write API "
        "key>&field1=...&field2=... adds to a channel the student makes in the lab's Cloud view (write the key as "
        "\"YOUR_WRITE_API_KEY\" for the student to replace), and any MQTT broker name (broker.hivemq.com, port 1883) "
        "means the lab's own broker, whose topics the Cloud view shows and publishes to; use topics like "
        "foct/<something>/temperature. Nothing else on the internet can be reached.",
        "The circuit lists the parts, one per line: the part's type, then each of its pins and the board pin it is "
        "wired to, like  led a=D8  or  dht d=GPIO15 model=DHT22 . The types and their pins: " + "; ".join(
            f"{t} ({about}{': ' + ', '.join(pins) if pins else ''})" for t, (about, pins) in IOT_PARTS.items()) + ". "
        "Parts on I2C (lcdi2c at 0x27, oled at 0x3C, rtc, mpu6050 at 0x68, bmp180) need no pins: they are on the "
        "board's I2C pins. The rfid reader's SCK, MOSI and MISO are on the board's SPI pins; give its ss and rst. "
        "Analog parts (pot, ldr, lm35, soil, gas ao, joystick x and y) go to analog pins (A0-A5, the ESP32's ADC pins, "
        "GP26-GP28, or CH0-CH7 on the Pi). A button is wired to GND: read it with INPUT_PULLUP (pressed is LOW), "
        "gpiozero's Button(pin) or Pin(n, Pin.IN, Pin.PULL_UP).",
        "Each program runs for ever (loop(), or a while True loop with a short sleep) and prints what it does on the "
        "Serial Monitor (Serial.begin(9600) on the Uno, 115200 on the ESP32; print() on the Pi and the Pico), so the "
        "student can follow it. The student types into the Serial Monitor (Serial.read(), Serial.parseInt(), input()).",
    ],
    "sql": [
        "SQLite 3 (the default) or PostgreSQL 18, running inside the browser.",
        SQL_SAMPLES,
        "Instead of a sample database, an example may create and fill its own tables first (begin with "
        "DROP TABLE IF EXISTS).",
        "End every statement with a semicolon. Comments start with --.",
        "Choose engine: postgresql only for what SQLite cannot do: stored functions and procedures (PL/pgSQL), "
        "sequences, roles and grants.",
    ],
    "mongo": [
        "A MongoDB shell (mongosh commands) running inside the browser: use <db>, show dbs, show collections, "
        "db.<collection>.insertOne / insertMany / find / findOne / updateOne / updateMany / replaceOne / deleteOne / "
        "deleteMany / countDocuments / distinct / aggregate / createIndex / getIndexes / drop, cursor .sort() .limit() "
        ".skip() .count() .explain(), print() and printjson(), and JavaScript variables, loops and functions.",
        "Query and update operators, the aggregation pipeline ($match, $group, $project, $sort, $lookup, $unwind, "
        "$addFields, $facet, $bucket ...), unique indexes, $text search with a text index, $jsonSchema validators and "
        "mapReduce all work.",
        MONGO_SAMPLES,
        "Instead of a sample database, an example may use its own (use labdemo) and insert its own documents first.",
        "Write one command per line (a long command may continue on the next lines); no semicolons are needed.",
    ],
    "spice": [
        "ngspice 45 running inside the browser.",
        "A netlist has a title on its first line, then one component per line (R, C, L, V, I, D, Q, M, E, F, G, H, B, X), "
        "node 0 is ground, one analysis line (.tran, .ac, .dc or .op) and .end on the last line.",
        "Sources: DC, AC 1, PULSE(...), SIN(...) and PWL(...).",
        "Built-in models, used by name with no .model line: diodes 1N4148, 1N4007, 1N4733 (5.1 V Zener), 1N750 (4.7 V "
        "Zener) and LED; transistors 2N2222, 2N3904, 2N3906, BC547, BC557; MOSFETs 2N7000, BS250, NMOS1, PMOS1; "
        "op-amps UA741, LM358, TL081 and OPAMP (ideal), with the pins +in -in V+ V- out, e.g. XU1 0 inv vcc vee out UA741.",
        "The lab plots every node voltage and source current by itself: no .plot, .print, .probe or .control lines. "
        ".step is not supported; .param, .model and .subckt lines are fine.",
    ],
    "netsim": [
        "FoCT NetSim, a network simulator inside the browser: PCs, laptops, servers, hubs, switches and routers, static "
        "IPv4 addresses, masks, default gateways and static routes; Ethernet with MAC learning, ARP, and ICMP ping and "
        "tracert typed in a device's terminal. There is no DHCP, DNS, VLANs, routing protocols, TCP or UDP.",
        "An example is a network, written as JSON in this form:",
        '{"format": "foct-netsim", "version": 1, "devices": [...], "links": [...]}',
        'Each device: {"id": 1, "type": "pc", "name": "PC1", "x": 150, "y": 200, ...}. type is pc, laptop, server, '
        "switch, hub or router; x and y place it on a canvas about 900 wide and 500 high (keep devices 150 or more apart).",
        'A pc, laptop or server has one port, Fa0: "ifaces": [{"name": "Fa0", "ip": "192.168.1.10", "mask": '
        '"255.255.255.0"}] and, to reach other networks, "gateway": "192.168.1.1".',
        'A router has four ports, Gig0/0 to Gig0/3: "ifaces": [{"name": "Gig0/0", "ip": "...", "mask": "..."}, ...] '
        'and "routes": [{"network": "10.0.3.0", "mask": "255.255.255.0", "nextHop": "172.16.0.2"}] for static routes.',
        'A switch has the ports Fa0/1 to Fa0/8, a hub "Port 1" to "Port 6"; neither has settings.',
        'links: [[1, "Fa0", 3, "Fa0/1"], ...]: a cable from device 1\'s port Fa0 to device 3\'s port Fa0/1. A port '
        "takes one cable.",
    ],
    "jupyter": [
        "JupyterLite: Python 3.14 (Pyodide) running inside the browser, with numpy, pandas, matplotlib, scipy, "
        "scikit-learn, statsmodels, sympy, networkx and opencv (they load when imported).",
        "There is no internet: a notebook makes its own data (with numpy or pandas, or typed in), or uses "
        "scikit-learn's built-in datasets such as load_iris, load_wine, load_digits, load_diabetes and "
        "load_breast_cancer (the fetch_ ones need the internet).",
        "Plots: matplotlib, with plt.show(). Avoid input().",
        "An example is a notebook: cells in order, starting with a markdown cell that has the title (# ...) and what the "
        "notebook shows; each code cell has a markdown cell before it that explains it.",
        "Notebooks are in Python, or in R 4.6 where the topics ask for R: then all of its code cells are in R, its language is "
        "r, a value that is not assigned appears below the cell (a data frame as a table), and library() loads the "
        "tidyverse, caret, rpart, randomForest, e1071, forecast, tm and others (leave install.packages() out).",
    ],
}
CD_ABOUT = {
    "grammar": [
        "The Compiler Design Tools page computes FIRST and FOLLOW sets, the LL(1) table and an LL(1) parse, and LR(0), "
        "SLR(1), LALR(1) and canonical LR(1) item sets and tables with a parse trace.",
        "A grammar is written one rule per line, like  E -> E + T | T ; the left side of the first rule is the start "
        "symbol. Separate the symbols with spaces; ε (or #) is the empty string. Nonterminals are the symbols on the "
        "left of the rules, and every other symbol is a terminal (id, num, +, (, ...).",
        "The input is a string of terminals separated by spaces, such as  id + id * id .",
        "Good examples show a property: left recursion, left factoring, a grammar that is or is not LL(1), SLR(1), "
        "LALR(1) or LR(1), ambiguity.",
    ],
    "operator": [
        "The Compiler Design Tools page checks an operator grammar, computes LEADING and TRAILING, the operator "
        "precedence relations and functions, and traces the parse of an input.",
        "A grammar is written one rule per line, like  E -> E + T | T ; the left side of the first rule is the start "
        "symbol; separate the symbols with spaces. An operator grammar has no ε and no two nonterminals side by side.",
        "The input is a string of terminals separated by spaces, such as  id + id * id .",
    ],
    "regex": [
        "The Compiler Design Tools page turns a regular expression into Thompson's ε-NFA, the subset-construction DFA "
        "and the minimal DFA, with the followpos method, and tests an input string.",
        "A regular expression uses single characters, | (or), * (zero or more), + (one or more), ? (optional), "
        "parentheses, ε, [abc] and [a-z]. With plus: yes, + means or instead, as in the textbook notation (a+b)*abb.",
        "The input is a string of those characters to test, such as  aababb .",
    ],
    "code": [
        "The Compiler Design Tools page turns assignments into a syntax tree, three-address code, quadruples, triples, "
        "indirect triples, postfix, and the DAG of the basic block with the optimised code it gives.",
        "The input is one or more assignments, one per line, like  x = a + b * -c ; operators + - * / % ^ (power), "
        "unary minus and parentheses, names and numbers. There are no if, while or arrays.",
        "Good examples show common subexpressions, constant folding, precedence and associativity.",
    ],
}

# The form of the answer: what each example has after title and about
FORM = {
    "c": ([], [("code", "<the whole program>")]),
    "cpp": ([], [("code", "<the whole program>")]),
    "java": ([], [("code", "<the whole of Main.java>")]),
    "python": ([], [("code", "<the whole program>")]),
    "r": ([], [("code", "<the whole program>")]),
    "octave": ([], [("code", "<the whole program>")]),
    "prolog": ([], [("code", "<the whole program, with the queries to try as comments at the top>")]),
    "web": ([], [("file: index.html", "<the first page; index.php when it needs PHP>"),
                 ("file: <name>", "<each other file: style.css, script.js, save.php ...; leave this part out when there is none>")]),
    "git": ([], [("guide", "<the guide: text, and the lines that start with @ ! $ ? #>")]),
    "verilog": ([], [("file: <name>.v", "<the design>"), ("file: testbench.v", "<its test bench>")]),
    "asm": ([], [("code", "<the whole program>")]),
    "chain": ([], [("file: <Name>.sol", "<the contract; more files in the same way when it needs them>")]),
    "quantum": ([], [("code", "<the whole program>")]),
    "lex": ([], [("file: <name>.l", "<the lex scanner>"),
                 ("file: <name>.y", "<the yacc parser; leave this part out for a scanner on its own>")]),
    "oslab": ([("file", "<a short file name ending in .c, .cpp, .py or .sh, such as fork-wait.c>")],
              [("code", "<the whole program or script>")]),
    "linux": ([], [("commands", "<the commands, one per line, each with a # comment line above it>")]),
    "syssoft": ([("file", "<a short file name: .c, .asm, .obj, .l, .y or .txt, such as pass1.c>")],
                [("code", "<the whole file>")]),
    "i8086": ([("file", "<a DOS file name of at most 8 letters ending in .ASM, such as SORT.ASM>")],
              [("code", "<the whole program>")]),
    "iot": ([("board", "<uno, esp32, pi or pico>"),
             ("file", "<a short file name: .ino for the Uno or the ESP32, .py for the Pi or the Pico, such as RoomMonitor.ino>")],
            [("circuit", "<the parts, one per line, like  led a=D8  (or none when the board alone is enough)>"),
             ("code", "<the whole program>")]),
    "sql": ([("database", "<company, university, library, or none when the script makes its own tables>"),
             ("engine", "<sqlite or postgresql>")], [("sql", "<the SQL script>")]),
    "mongo": ([("database", "<college, shop, library, or none when the script makes its own data>")],
              [("script", "<the shell commands>")]),
    "spice": ([], [("netlist", "<the netlist, from the title line to .end>")]),
    "netsim": ([("try", "<what to do once it is open, such as: On PC1, open the terminal and type ping 192.168.2.10>")],
               [("network", "<the JSON of the network>")]),
    "jupyter": ([("file", "<a short file name ending in .ipynb, such as linear-regression.ipynb>"),
                 ("language", "<python or r>")],
                [("markdown", "# <title>\n<what the notebook shows>"), ("code", "<the first code cell>"),
                 ("markdown", "<what the next cell does>"), ("code", "<the next code cell>")]),
}
CD_FORM = {
    "grammar": ([("tool", "grammar")], [("grammar", "<the rules, one per line>"), ("input", "<a string to parse>")]),
    "operator": ([("tool", "operator")], [("grammar", "<the rules, one per line>"), ("input", "<a string to parse>")]),
    "regex": ([("tool", "regex"), ("plus", "<no, or yes when + means or>")],
              [("regex", "<the regular expression>"), ("input", "<a string to test>")]),
    "code": ([("tool", "code")], [("statements", "<the assignments, one per line>")]),
}
SECTIONS = {   # the section names each lab reads (other lines that look like  --- x ---  stay in the text)
    "c": {"code"}, "cpp": {"code"}, "java": {"code"}, "python": {"code"}, "r": {"code"}, "lex": {"file"}, "oslab": {"code"}, "linux": {"commands"}, "syssoft": {"code"}, "i8086": {"code"},
    "iot": {"circuit", "code"},
    "octave": {"code"}, "prolog": {"code"}, "asm": {"code"}, "quantum": {"code"}, "git": {"guide"},
    "web": {"file"}, "verilog": {"file"}, "chain": {"file"},
    "sql": {"sql"}, "mongo": {"script"}, "spice": {"netlist"}, "netsim": {"network"},
    "cdtools": {"grammar", "regex", "statements", "input"}, "jupyter": {"markdown", "code"},
}
SECTION_ALIASES = {"program": "code", "source": "code", "script": "script", "query": "sql", "queries": "sql",
                   "circuit": "netlist", "json": "network", "md": "markdown", "text": "markdown", "python": "code", "r": "code",
                   "rules": "grammar", "expression": "regex", "string": "input", "test": "input", "code cell": "code",
                   "markdown cell": "markdown", "assignments": "statements",
                   "command": "commands", "shell": "commands", "bash": "commands", "steps": "commands"}
# The labs whose examples have several files: what their names may end in, and the usual names of a part without one
FILE_LABS = {
    "lex": (r"l|lex|y|yacc|h|c", {}),
    "web": (r"html?|css|js|mjs|php|json|txt|xml|svg|sql|csv", {"html": "index.html", "css": "style.css", "js": "script.js", "javascript": "script.js", "php": "index.php", "sql": "database.sql"}),
    "verilog": (r"v|sv|vh|svh|txt|hex|mem|dat", {"design": "design.v", "module": "design.v", "code": "design.v", "verilog": "design.v", "testbench": "testbench.v", "test bench": "testbench.v"}),
    "chain": (r"sol|txt", {"contract": "Contract.sol", "solidity": "Contract.sol", "code": "Contract.sol"}),
}
WARN_USES = {   # things a lab does not have, and how to spot them in an example
    "octave": [(r"\b(uicontrol|uifigure|guide|simulink|sim|xlsread|readtable|webread)\s*\(", "uses {0}, which the Octave lab does not have")],
    "prolog": [(r"\b(pce|xpce|http/http_open|pack_install)\b", "uses {0}, which does not work in the browser")],
    "web": [(r"(?:src|href)\s*=\s*[\"'](https?://(?!(?:code\.jquery\.com|cdn\.jsdelivr\.net/npm/(?:bootstrap|jquery)|maxcdn\.bootstrapcdn\.com|stackpath\.bootstrapcdn\.com|ajax\.googleapis\.com/ajax/libs/jquery|cdnjs\.cloudflare\.com/ajax/libs/(?:jquery|bootstrap|twitter-bootstrap)))[^\"'\s]+\.(?:js|css|png|jpe?g|gif|svg|webp))[\"']",
             "loads {0} from the internet, which the lab does not have"),
            (r"\b(require\s*\(\s*['\"](?:express|mongoose|mysql2?|react)['\"]\s*\))", "uses Node.js ({0}), which the lab does not have")],
    "git": [(r"(?m)^\$ (git (?:submodule|add -p|add --patch|lfs)|npm|pip|gh)\b", "uses {0}, which the Git lab does not have")],
    "asm": [(r"(?m)^\s*(mov|int)\s+\w", "looks like 8086 assembly ({0}): that belongs into the 8086 Lab")],
    "chain": [(r"(chainlink|hardhat/console|@uniswap)", "imports {0}, which the lab does not have (only @openzeppelin/contracts)")],
    "quantum": [(r"(?m)^\s*(from\s+qiskit|import\s+qiskit|import\s+cirq)", "is a Python program ({0}): the lab reads OpenQASM")],
    "c": [(r"#\s*include\s*<(pthread|sys/(?:socket|wait|ipc|shm|sem|msg))\.h>", "includes <{0}.h>, which the C lab does not have"),
          (r"\bfork\s*\(", "calls fork(), which only the OS Lab has")],
    "cpp": [(r"#\s*include\s*<(thread|mutex|future)>", "includes <{0}>, which the C++ lab does not have")],
    "java": [(r"\b(javax\.swing|java\.awt|javafx|java\.net)\b", "uses {0}, which the Java lab does not have"),
             (r"\b(java\.sql)\b", "uses JDBC ({0}), which needs full Java: student PCs have it in secure mode (HTTPS) only"),
             (r"\b(FileReader|FileWriter|File(?:In|Out)putStream|RandomAccessFile|java\.nio\.file|ExecutorService|Executors|CompletableFuture|"
              r"ReentrantLock|CountDownLatch|Semaphore)\b", "uses {0}, which needs full Java: student PCs have it in secure mode (HTTPS) only")],
    "python": [(r"^\s*(?:import|from)\s+(tkinter|turtle|threading|multiprocessing|socket|requests|urllib\.request)\b",
                "imports {0}, which does not work in the browser")],
    "r": [(r"\b(?:library|require)\s*\(\s*[\"']?(shiny|plotly|leaflet|xlsx|RWeka|rJava|xgboost|ranger|C50|Cubist|keras|tensorflow|torch|tcltk|rattle|klaR)\b",
           "uses the package {0}, which the R lab does not have"),
          (r"\b(install\.packages|setwd|file\.choose)\s*\(", "calls {0}(), which has no use in the browser")],
    "iot-uno": [(r"#\s*include\s*<(WiFi|HTTPClient|WebServer|PubSubClient|ThingSpeak|ESP32Servo|Preferences)\.h>",
                 "includes <{0}.h>, which only the ESP32 has (the Uno needs an ESP-01 with AT commands for the network)")],
    "iot-esp32": [(r"#\s*include\s*<(SoftwareSerial|Servo|avr/\w+)\.h>", "includes <{0}.h>, which the ESP32 does not have (ESP32Servo, Serial2)")],
    "iot-pi": [(r"^\s*(?:import|from)\s+(machine|utime|network|board|busio|digitalio|neopixel)\b",
                "imports {0}, which the Raspberry Pi here does not have (gpiozero, RPi.GPIO, smbus2, spidev ...)")],
    "iot-pico": [(r"^\s*(?:import|from)\s+(gpiozero|RPi|network|urequests|requests|umqtt|ssd1306|board|busio)\b",
                  "imports {0}, which the Pico here does not have (machine, time, dht, framebuf)")],
    "jupyter": [(r"^\s*(?:import|from)\s+(tkinter|turtle|requests|urllib\.request)\b", "imports {0}, which does not work in the browser"),
                (r"\bfetch_\w+\s*\(", "downloads a dataset ({0}), which needs the internet"),
                (r"\binput\s*\(", "uses input(), which Jupyter here allows only in secure mode")],
}


def build_prompt(lab, topics, count=3, level="intermediate", notes="", tool=None, tasks=None, use_code=False, attached=None):
    """The prompt for an AI chat (or Gemini) that asks for examples in the reply form read_reply() reads.
    tasks: experiments of a lab manual (manual.split_experiments), one example each, with the manual's programs to
    rewrite when use_code; attached: which experiments of a manual attached to the chat as a file ("1-5", "all")."""
    if lab not in LABS:
        raise Problem("Choose a lab.")
    topics = re.sub(r"\s+", " ", str(topics or "")).strip()
    if not topics and not tasks and not attached:
        raise Problem("Say what the examples should be about, or choose experiments from your lab manual.")
    if len(topics) > 2000:
        raise Problem("Please shorten the topics (at most 2000 characters).")
    notes = str(notes or "").strip()[:2000]
    count = max(1, min(int(count or 3), 10))
    if tasks:
        tasks = tasks[:PER_PROMPT]
        count = len(tasks)
    level = level if level in LEVELS else "intermediate"
    name = LABS[lab]["name"]
    if lab == "cdtools":
        tool = tool if tool in CD_TOOLS else "grammar"
        about, (meta, sections) = CD_ABOUT[tool], CD_FORM[tool]
        name = f"{name} ({CD_TOOLS[tool]})"
    else:
        about, (meta, sections) = ABOUT[lab], FORM[lab]
    what = {"jupyter": "notebook", "netsim": "network", "spice": "circuit", "sql": "script", "mongo": "script",
            "cdtools": "example", "web": "web site", "git": "guide", "verilog": "design", "chain": "smart contract",
            "quantum": "quantum circuit"}.get(lab, "program")
    plural = "" if count == 1 else "s"
    lines = [
        f"You are helping a university teacher prepare ready-made examples for the students of a computer lab. "
        f"The examples will be added to the {name}{'' if name.lower().endswith(' lab') else ' lab'} of FoCT Virtual "
        f"Labs, which runs entirely in the students' web browsers.",
        "",
    ]
    numbered = "Begin each title with the experiment's number, like this: Experiment 3: Bubble sort."
    if tasks:
        lines += [f"Write one example {what} for each of these {count} experiment{plural} from the teacher's lab manual. "
                  f"{numbered}", "", manual.tasks_text(tasks, use_code)]
        if topics:
            lines += ["", f"Keep this in mind as well: {topics}"]
    elif attached:
        lines += [f"The attached file is the teacher's lab manual. Write one example {what} for each of these experiments "
                  f"in it: {attached} (at most {count} examples). {numbered}"]
        if topics:
            lines += [f"Keep this in mind as well: {topics}"]
    else:
        lines += [f"Write {count} example {what}{plural} about: {topics}"]
    lines += [f"Level: {LEVELS[level]}."]
    if notes:
        lines += ["", "The teacher also asks:", notes]
    lines += ["", "About the lab, so that every example works there as it is:"]
    lines += [f"- {a}" for a in about]
    lines += [
        "",
        "Each example must:",
        "- be complete and correct, and work in this lab as it is, with nothing to add or change;",
        "- show one idea clearly, with short comments that explain the important steps;",
        "- use made-up data only, never real people's personal details;",
        "- be different from the other examples.",
        "",
        "Reply with the examples only, all inside ONE code block (``` on the line before the first example and ``` on "
        "the line after the last), in exactly this form:",
        "",
        "=== EXAMPLE ===",
        "title: <a short title, at most 60 characters>",
        "about: <one sentence: what the example shows, and what to type or try>",
    ]
    lines += [f"{k}: {v}" for k, v in meta]
    for sec, body in sections:
        lines += [f"--- {sec} ---", body]
    lines += ["=== END ==="]
    if lab == "jupyter":
        lines += ["", "Write as many markdown and code cells as the notebook needs, in order, each starting with its "
                      "--- markdown --- or --- code --- line."]
    lines += [
        "",
        f"Repeat that for every example. Write the lines that start with === and ---, and the words before the colons, "
        f"exactly as shown. Do not use ``` inside the examples, and write nothing outside the code block.",
    ]
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------- reading a reply
START_RE = re.compile(r"^\s*[*#>]*\s*={2,}\s*example\b[^\n]*$", re.I)
END_RE = re.compile(r"^\s*[*#>]*\s*={2,}\s*end\b[^\n]*$", re.I)
SECTION_RE = re.compile(r"^\s*-{3,}\s*([A-Za-z][^\n]*?)\s*-{3,}\s*$")
META_RE = re.compile(r"^\s*[-*]?\s*[*_`]*\s*([A-Za-z][A-Za-z _-]{0,24}?)\s*[*_`]*\s*:\s*(.*?)\s*$")
FENCE_RE = re.compile(r"^\s*(`{3,}|~{3,})[^`]*$")
META_KEYS = {"title", "about", "file", "database", "engine", "tool", "plus", "try", "description", "name", "db", "board",
             "language"}


def _section(line, lab):
    """('code', None), or ('file', 'calc.l') for Lex & Yacc, when a line starts a section this lab reads, else None.
    A program's own lines that happen to look like  --- x ---  (an SQL comment, say) stay in its text."""
    m = SECTION_RE.match(line)
    if not m:
        return None
    text = m.group(1).strip().strip("*_`").strip()
    low = text.lower()
    fm = re.match(r"(?:file|filename|file name)\s*[:=]?\s*(\S.*)$", text, re.I)
    fname = fm.group(1).strip().strip("`'\"") if fm else (text if re.fullmatch(r"[\w.-]+\.[A-Za-z]{1,6}", text) else None)
    if lab in FILE_LABS and lab != "lex":
        usual = FILE_LABS[lab][1].get(low)
        return ("file", fname or usual) if fname or usual else None
    if lab == "git" and low in ("code", "text", "markdown", "commands", "steps"):
        return "guide", None
    if lab == "lex":
        if fname:
            return "file", fname
        if low in ("lex", "flex", "scanner", "lex file", "lex program", "lex scanner"):
            return "file", "scanner.l"
        if low in ("yacc", "byacc", "bison", "parser", "yacc file", "yacc program", "yacc parser"):
            return "file", "parser.y"
        return None
    if fname and (SECTIONS[lab] == {"code"} or lab == "iot"):
        return "code", fname
    if lab == "iot":
        low = {"netlist": "circuit", "parts": "circuit", "wiring": "circuit", "connections": "circuit", "components": "circuit",
               "sketch": "code", "arduino": "code", "c++": "code", "cpp": "code", "micropython": "code"}.get(low, low)
        if low == "circuit":
            return "circuit", None
    low = SECTION_ALIASES.get(low, low)
    low = {"mongo": {"code": "script", "js": "script", "javascript": "script", "commands": "script", "mongosh": "script"},
           "sql": {"code": "sql", "script": "sql"}, "spice": {"code": "netlist"},
           "netsim": {"code": "network", "network json": "network"}}.get(lab, {}).get(low, low)
    return (low, None) if low in SECTIONS[lab] else None


def _clean_text(lines):
    """A section's lines as text: no blank lines at the ends, and no ``` fences the AI wrapped around it."""
    lines = [ln.rstrip() for ln in lines]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    if len(lines) >= 2 and FENCE_RE.match(lines[0]) and FENCE_RE.match(lines[-1]):
        lines = lines[1:-1]
    if sum(1 for ln in lines if FENCE_RE.match(ln)) % 2:          # one fence left over: the reply's own
        if lines and FENCE_RE.match(lines[-1]):
            lines = lines[:-1]
        elif lines and FENCE_RE.match(lines[0]):
            lines = lines[1:]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(lines) + ("\n" if lines else "")


def _blocks(text, lab):
    """The examples in a reply, as (meta, [(section, arg, text)]) pairs."""
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("﻿", "").replace("​", "").replace(" ", " ")
    lines = text.split("\n")
    out, i = [], 0
    while i < len(lines):
        if not START_RE.match(lines[i]):
            i += 1
            continue
        i += 1
        meta, sections, cur, last_key = {}, [], None, None
        while i < len(lines) and not START_RE.match(lines[i]) and not END_RE.match(lines[i]):
            line = lines[i]
            sec = _section(line, lab)
            if sec:
                cur = [sec[0], sec[1], []]
                sections.append(cur)
            elif cur is not None:
                cur[2].append(line)
            elif not FENCE_RE.match(line) and line.strip():
                m = META_RE.match(line)
                key = m.group(1).strip().lower().replace(" ", "") if m else None
                if key in META_KEYS:
                    meta[key] = m.group(2).strip().strip("*_`").strip()
                    last_key = key
                elif last_key in ("about", "try", "description") and not m:   # a long value written on two lines
                    meta[last_key] += " " + line.strip()
            i += 1
        out.append((meta, [(s, a, _clean_text(t)) for s, a, t in sections]))
        if i < len(lines) and END_RE.match(lines[i]):
            i += 1
    return out


def _one_line(text, limit):
    text = re.sub(r"\s+", " ", str(text or "")).strip().strip("*_`").strip()
    return text[:limit].rstrip()


def _slug(text, limit=40):
    s = re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")
    return s[:limit].strip("-") or "example"


def _need_text(text, what):
    if not text or not text.strip():
        raise Problem(f"It has no {what}.")
    if len(text) > TEXT_MAX:
        raise Problem(f"Its {what} is too long (more than {TEXT_MAX // 1024} KB).")
    return text


def _java_main(code, warnings):
    """Main.java needs public class Main: rename the class with main() when the AI called it something else."""
    if re.search(r"\bclass\s+Main\b", code):
        return code
    at = re.search(r"\bstatic\s+(?:public\s+)?void\s+main\s*\(", code) or re.search(r"\bvoid\s+main\s*\(", code)
    if not at:
        raise Problem("It has no main() method.")
    names = [m for m in re.finditer(r"\bclass\s+([A-Za-z_]\w*)", code) if m.start() < at.start()]
    if not names:
        raise Problem("It has no class with main().")
    old = names[-1].group(1)
    warnings.append(f"The class {old} was renamed to Main: the Java lab runs Main.java.")
    return re.sub(rf"\b{re.escape(old)}\b", "Main", code)


def _strict_json(text):
    """json.loads, after taking out the comments and trailing commas that AI answers sometimes put in JSON."""
    try:
        return json.loads(text)
    except ValueError:
        pass
    out, i, q = [], 0, None
    while i < len(text):
        ch = text[i]
        if q:
            out.append(ch)
            if ch == "\\" and i + 1 < len(text):
                out.append(text[i + 1])
                i += 1
            elif ch == q:
                q = None
        elif ch == '"':
            q = ch
            out.append(ch)
        elif text.startswith("//", i):
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = len(text) if end < 0 else end + 2
            continue
        else:
            out.append(ch)
        i += 1
    cleaned = re.sub(r",(\s*[}\]])", r"\1", "".join(out))
    try:
        return json.loads(cleaned)
    except ValueError as e:
        raise Problem(f"Its network is not valid JSON ({e}).") from None


# ---------------------------------------------------------------- NetSim networks
NET_PORTS = {"pc": ["Fa0"], "laptop": ["Fa0"], "server": ["Fa0"], "router": [f"Gig0/{i}" for i in range(4)],
             "switch": [f"Fa0/{i}" for i in range(1, 9)], "hub": [f"Port {i}" for i in range(1, 7)]}
IP_RE = re.compile(r"(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}")


def _port(name, kind):
    """A port name as NetSim writes it (Fa0/1, Gig0/2, Port 3), or None."""
    s = re.sub(r"\s+", " ", str(name or "")).strip()
    s = re.sub(r"(?i)^fastethernet\s*", "Fa", s)
    s = re.sub(r"(?i)^gigabitethernet\s*|^gi(?:g)?\s*(?=\d)", "Gig", s)
    s = re.sub(r"(?i)^(fa|gig|port)\s*", lambda m: {"fa": "Fa", "gig": "Gig", "port": "Port "}[m.group(1).lower()], s)
    for p in NET_PORTS[kind]:
        if s.lower() == p.lower():
            return p
    if kind in ("pc", "laptop", "server") and s.lower() in ("fa0/0", "eth0", "nic", "fa 0", "fa0/1"):
        return "Fa0"
    if kind == "hub" and re.fullmatch(r"\d", s):
        return f"Port {s}"
    return None


def check_network(data, warnings):
    """A NetSim network from an AI answer, checked and put in the form the lab loads (Network.fromJSON)."""
    if isinstance(data, dict) and "devices" not in data and isinstance(data.get("data"), dict):
        data = data["data"]
    if not isinstance(data, dict) or not isinstance(data.get("devices"), list) or not data["devices"]:
        raise Problem('Its network has no "devices" list.')
    if len(data["devices"]) > 40:
        raise Problem("Its network has more than 40 devices.")
    devices, ids, names = [], {}, {}
    for n, d in enumerate(data["devices"], 1):
        if not isinstance(d, dict):
            raise Problem("A device of its network is not an object.")
        kind = str(d.get("type", "")).strip().lower()
        kind = {"computer": "pc", "host": "pc", "pc": "pc"}.get(kind, kind)
        if kind not in NET_PORTS:
            raise Problem(f'Its network has a device of type "{d.get("type")}"; NetSim has pc, laptop, server, switch, hub and router.')
        dev_id = d.get("id", n)
        if not isinstance(dev_id, int) or isinstance(dev_id, bool) or dev_id in ids.values():
            dev_id = max([0, *ids.values()]) + 1
        name = _one_line(d.get("name") or f"{kind.title()}{n}", 24)
        out = {"id": dev_id, "type": kind, "name": name}
        for axis in ("x", "y"):
            v = d.get(axis)
            out[axis] = round(float(v)) if isinstance(v, (int, float)) and not isinstance(v, bool) and -100 < v < 3000 else None
        ifaces = d.get("ifaces") or d.get("interfaces") or []
        if not ifaces and d.get("ip"):                  # a host written with its address on the device itself
            ifaces = [{"name": NET_PORTS[kind][0], "ip": d.get("ip"), "mask": d.get("mask") or d.get("netmask")}]
        if isinstance(ifaces, dict):
            ifaces = [dict(v, name=k) if isinstance(v, dict) else {"name": k, "ip": v} for k, v in ifaces.items()]
        slots = [None] * len(NET_PORTS[kind])
        for k, fi in enumerate(ifaces if isinstance(ifaces, list) else []):
            if not isinstance(fi, dict):
                continue
            ip, mask = str(fi.get("ip") or "").strip(), str(fi.get("mask") or fi.get("netmask") or "").strip()
            if "/" in ip and not mask:
                ip, _, bits = ip.partition("/")
                if bits.isdigit() and int(bits) <= 32:
                    mask = ".".join(str((0xFFFFFFFF << (32 - int(bits)) >> s) & 255) for s in (24, 16, 8, 0))
            if ip and not IP_RE.fullmatch(ip):
                warnings.append(f"{name}: {ip} is not an IPv4 address; it was left out.")
                ip = ""
            if mask and not IP_RE.fullmatch(mask):
                mask = ""
            p = _port(fi.get("name"), kind) if fi.get("name") else None
            slot = NET_PORTS[kind].index(p) if p else (k if k < len(slots) else None)
            if slot is None or slots[slot] is not None:
                slot = next((j for j, s in enumerate(slots) if s is None), None)
            if slot is not None:
                slots[slot] = {"name": NET_PORTS[kind][slot], "ip": ip, "mask": mask}
        if kind != "switch" and kind != "hub":
            out["ifaces"] = [s or {"name": NET_PORTS[kind][j]} for j, s in enumerate(slots)]
        if kind in ("pc", "laptop", "server"):
            gw = str(d.get("gateway") or d.get("gw") or "").strip()
            out["gateway"] = gw if IP_RE.fullmatch(gw) else ""
        if kind == "router":
            routes = []
            for r in d.get("routes") or []:
                if not isinstance(r, dict):
                    continue
                net, mask = str(r.get("network") or "").strip(), str(r.get("mask") or "").strip()
                hop = str(r.get("nextHop") or r.get("next_hop") or r.get("via") or "").strip()
                if "/" in net and not mask:
                    net, _, bits = net.partition("/")
                    if bits.isdigit() and int(bits) <= 32:
                        mask = ".".join(str((0xFFFFFFFF << (32 - int(bits)) >> s) & 255) for s in (24, 16, 8, 0))
                if IP_RE.fullmatch(net) and IP_RE.fullmatch(mask) and IP_RE.fullmatch(hop):
                    routes.append({"network": net, "mask": mask, "nextHop": hop})
                else:
                    warnings.append(f"{name}: a static route was not complete and was left out.")
            out["routes"] = routes
        ids[n] = dev_id
        names[name.lower()] = dev_id
        devices.append(out)
    by_id = {d["id"]: d for d in devices}
    orig = {}
    for n, d in enumerate(data["devices"], 1):
        if isinstance(d, dict) and isinstance(d.get("id"), int):
            orig.setdefault(d["id"], ids[n])

    def dev_of(ref):
        if isinstance(ref, str) and ref.strip().isdigit():
            ref = int(ref)
        if isinstance(ref, int) and not isinstance(ref, bool):
            return by_id.get(orig.get(ref, ref))
        return by_id.get(names.get(str(ref).strip().lower(), -1))

    links, used = [], set()
    for ln in data.get("links") or []:
        if isinstance(ln, dict):
            ln = [ln.get("from") or ln.get("a"), ln.get("fromPort") or ln.get("portA"), ln.get("to") or ln.get("b"),
                  ln.get("toPort") or ln.get("portB")]
        if not isinstance(ln, (list, tuple)) or len(ln) != 4:
            warnings.append("A link of its network was not [device, port, device, port]; it was left out.")
            continue
        a, b = dev_of(ln[0]), dev_of(ln[2])
        pa = _port(ln[1], a["type"]) if a else None
        pb = _port(ln[3], b["type"]) if b else None
        if not (a and b and pa and pb) or a is b or (a["id"], pa) in used or (b["id"], pb) in used:
            warnings.append(f"The link {ln[0]} {ln[1]} - {ln[2]} {ln[3]} does not fit the devices' ports; it was left out.")
            continue
        used |= {(a["id"], pa), (b["id"], pb)}
        links.append([a["id"], pa, b["id"], pb])
    xy = [(d["x"], d["y"]) for d in devices]
    crowded = any(x is None or y is None for x, y in xy) or any(
        abs(p[0] - q[0]) < 70 and abs(p[1] - q[1]) < 60 for i, p in enumerate(xy) for q in xy[i + 1:])
    if crowded:                                     # place the devices on a grid instead
        cols = max(2, min(6, round((len(devices) * 1.8) ** 0.5)))
        for k, d in enumerate(devices):
            d["x"], d["y"] = 110 + (k % cols) * 160, 110 + (k // cols) * 150
        warnings.append("The devices were placed on a grid (drag them where you like).")
    return {"format": "foct-netsim", "version": 1, "devices": devices, "links": links}


# ---------------------------------------------------------------- one example of a lab, checked
def _code_uses(lab, text, warnings):
    for pat, msg in WARN_USES.get(lab, []):
        m = re.search(pat, text, re.M)
        if m:
            warnings.append("It " + msg.format(m.group(1) if m.groups() else m.group(0)) + ".")


def make_data(lab, meta, sections, warnings, tool=None):
    """The example's content in the form the lab uses, from the meta lines and the sections of a reply."""
    sec = {}
    for name, arg, text in sections:
        if name != "file" and name not in sec and lab != "jupyter":
            sec[name] = text
    first = next((t for n, a, t in sections if t.strip()), "")
    if lab in ("octave", "prolog", "asm", "quantum"):
        code = _need_text(sec.get("code") or first, "program")
        _code_uses(lab, code, warnings)
        return {"code": code}
    if lab == "git":
        guide = _need_text(sec.get("guide") or first, "guide")
        _code_uses(lab, guide, warnings)
        return {"code": guide}
    if lab in FILE_LABS and lab != "lex":
        files = {}
        for name, arg, text in sections:
            if name == "file" and text.strip():
                files[re.sub(r"[^\w.-]+", "", str(arg or "").replace("\\", "/").split("/")[-1]).strip(".")] = _need_text(text, "file")
        _code_uses(lab, "\n".join(files.values()), warnings)
        return {"files": clean_files(files, warnings, lab)}
    if lab in ("c", "cpp", "java", "python", "r"):
        code = _need_text(sec.get("code") or first, "program")
        if lab == "java":
            code = _java_main(code, warnings)
        if lab in ("c", "cpp") and not re.search(r"\bmain\s*\(", code):
            raise Problem("It has no main() function.")
        _code_uses(lab, code, warnings)
        return {"code": code}
    if lab == "lex":
        files = {}
        for name, arg, text in sections:
            if name != "file" or not text.strip():
                continue
            fname = re.sub(r"[^\w.-]+", "", str(arg or "")).strip(".")
            if not re.fullmatch(r"[\w-]{1,40}\.(l|lex|y|yacc|h|c)", fname, re.I):
                fname = ("scanner.l" if "%%" in text and not re.search(r"^%token\b", text, re.M) else "parser.y")
            files[fname] = _need_text(text, "file")
        return {"files": clean_files(files, warnings)}
    if lab == "oslab":
        code = _need_text(sec.get("code") or first, "program")
        given = meta.get("file") or next((a for n, a, t in sections if n == "code" and a), None) or meta.get("name") or ""
        return {"name": _os_name(given, code, meta.get("title", "")), "text": code}
    if lab == "linux":
        return {"text": _need_text(sec.get("commands") or first, "commands")}
    if lab == "syssoft":
        code = _need_text(sec.get("code") or first, "file")
        given = meta.get("file") or next((a for n, a, t in sections if n == "code" and a), None) or meta.get("name") or ""
        return {"name": _ss_name(given, code, meta.get("title", "")), "text": code}
    if lab == "i8086":
        code = _need_text(sec.get("code") or first, "program")
        given = meta.get("file") or next((a for n, a, t in sections if n == "code" and a), None) or meta.get("name") or ""
        return {"name": _asm_name(given, meta.get("title", "")), "text": code}
    if lab == "iot":
        code = _need_text(sec.get("code") or next((t for n, a, t in sections if n != "circuit" and t.strip()), ""), "program")
        given = meta.get("file") or next((a for n, a, t in sections if n == "code" and a), None) or meta.get("name") or ""
        board = _iot_board(meta.get("board"), given, code)
        return {"name": _iot_name(given, board, meta.get("title", ""), warnings), "text": code, "board": board,
                "parts": iot_circuit(sec.get("circuit", ""), board, warnings)}
    if lab == "sql":
        return {"sql": _need_text(sec.get("sql") or first, "SQL"),
                "needs": SQL_DATA.get(_one_line(meta.get("database") or meta.get("db"), 30).lower()),
                "engine": "postgres" if re.match(r"(?i)\s*(postgre|pg)", meta.get("engine") or "") else None}
    if lab == "mongo":
        return {"code": _need_text(sec.get("script") or first, "script"),
                "needs": MONGO_DATA.get(_one_line(meta.get("database") or meta.get("db"), 30).lower())}
    if lab == "spice":
        return {"netlist": _need_text(sec.get("netlist") or first, "netlist")}
    if lab == "netsim":
        net = check_network(_strict_json(_need_text(sec.get("network") or first, "network")), warnings)
        return {"note": _one_line(meta.get("try") or meta.get("about") or "", 400), "data": net}
    if lab == "cdtools":
        kind = _cd_tool(meta.get("tool"), tool)
        main = {"grammar": "grammar", "operator": "grammar", "regex": "regex", "code": "statements"}[kind]
        text = sec.get(main) or next((t for n, a, t in sections if n != "input" and t.strip()), "")
        return {"tool": kind, "text": _need_text(text, "input"), "input": _one_line(sec.get("input", ""), 300),
                "plus": bool(re.match(r"(?i)\s*(yes|true|on|1)\b", meta.get("plus") or ""))}
    if lab == "jupyter":
        cells = [{"type": "markdown" if n == "markdown" else "code", "source": t}
                 for n, a, t in sections if n in ("markdown", "code") and t.strip()]
        name = _slug(meta.get("file") or meta.get("name") or meta.get("title") or "notebook", 50)
        name = re.sub(r"-?ipynb$", "", name) or "notebook"
        return {"name": name + ".ipynb", "cells": cells, "language": _nb_language(meta.get("language"))}
    raise Problem("Choose a lab.")


def _cd_tool(value, default=None):
    v = re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()
    for words, kind in ((("operator", "op", "precedence", "leading"), "operator"),
                        (("regex", "regular", "automat", "nfa", "dfa", "re"), "regex"),
                        (("code", "icg", "intermediate", "tac", "three address", "quadruple", "dag"), "code"),
                        (("grammar", "ll", "lr", "first", "follow", "slr", "lalr", "clr", "parsing"), "grammar")):
        if any(v == w or v.startswith(w) for w in words):
            return kind
    return default if default in CD_TOOLS else "grammar"


def _os_name(name, code, title):
    name = str(name or "").strip().strip("`'\"").lower()
    m = re.fullmatch(r"([a-z0-9][a-z0-9_.-]{0,38}?)\.(c|cc|cpp|cxx|py|sh|bash)", re.sub(r"\s+", "-", name))
    if m:
        return m.group(0)
    if re.match(r"#!\s*/(usr/)?bin/(env\s+)?(ba)?sh", code) or not re.search(r"[;{}()]", code):
        ext = "sh"
    elif re.search(r"#\s*include\s*<(iostream|vector|string|thread|mutex)>|\bstd::", code):
        ext = "cpp"
    elif re.search(r"#\s*include\b", code):
        ext = "c"
    else:
        ext = "py"
    stem = re.sub(r"\.(c|cc|cpp|cxx|py|sh|bash)$", "", name) if name else ""
    return f"{_slug(stem or title or 'example', 30)}.{ext}"


def _ss_name(name, code, title):
    """A System Software Lab example's file name: its own, or one from what the file holds."""
    name = str(name or "").strip().strip("`'\"")
    if re.fullmatch(r"[A-Za-z0-9][\w.-]{0,38}\.(c|h|cpp|py|sh|asm|obj|l|y|txt)|[Mm]akefile", name):
        return name
    if re.search(r"(?m)^\s*(section|global|segment)\s|\bint\s+0x80\b", code):
        ext = "asm"
    elif re.search(r"(?m)^%%\s*$", code):
        ext = "y" if re.search(r"(?m)^%(token|left|right|union|start)\b", code) else "l"
    elif re.search(r"#\s*include\b", code):
        ext = "c"
    elif re.search(r"(?mi)^\s*\S*\s*(START|MACRO)\b", code):
        ext = "asm"
    elif re.search(r"(?m)^H\^?", code) and re.search(r"(?m)^T\^?[0-9A-Fa-f]{6}", code):
        ext = "obj"
    else:
        ext = "txt"
    stem = re.sub(r"\.\w+$", "", name.lower()) if name else ""
    return f"{_slug(stem or title or 'example', 30)}.{ext}"


ASM_SMALL = {"THE", "A", "AN", "OF", "IN", "TO", "AND", "WITH", "FROM", "ON", "FOR", "USING", "WRITE", "PROGRAM", "ALP",
             "ASSEMBLY", "LANGUAGE", "8086", "MASM", "TWO", "GIVEN", "FIND", "OUT"}


def _asm_name(name, title):
    """An 8086 Lab example's file name: a DOS name (8 letters at most) ending in .ASM, from the name the example
    gives or the first word of its title that says what it does ("Write an ALP to sort an array" -> SORT.ASM)."""
    name = re.sub(r"\.ASM$", "", str(name or "").strip().strip("`'\"").upper())
    if re.fullmatch(r"[A-Z0-9_]{1,8}", name):
        return f"{name}.ASM"
    words = [w for w in re.findall(r"[A-Z][A-Z0-9]*", (name or str(title or "")).upper()) if w not in ASM_SMALL]
    return f"{(words[0] if words else 'EXAMPLE')[:8]}.ASM"


# ---------------------------------------------------------------- IoT Lab examples: the board, the file and the circuit
def _iot_board(value, name, code):
    """uno, esp32, pi or pico: the board an answer names, else the one its file and program are for."""
    v = re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()
    if v:
        if "pico" in v or "rp2040" in v:
            return "pico"
        if "esp32" in v or "esp 32" in v:
            return "esp32"
        if re.search(r"\b(uno|nano|mega|atmega\w*)\b", v):      # "Arduino Uno with an ESP-01" is the Uno
            return "uno"
        if "esp" in v:
            return "esp32"
        if "pi" in v.split() or "raspberry" in v or v in ("rpi", "rpi4", "pi4", "raspi"):
            return "pi"
        if "arduino" in v:
            return "uno"
    py = str(name or "").lower().endswith(".py") or (not re.search(r"\bvoid\s+(setup|loop)\s*\(", code)
                                                     and re.search(r"^\s*(import|from)\s+\w+", code, re.M))
    if py:
        return "pico" if re.search(r"^\s*(?:import|from)\s+(machine|utime)\b", code, re.M) else "pi"
    return "esp32" if re.search(r"#\s*include\s*<(WiFi|HTTPClient|WebServer|PubSubClient|ThingSpeak|ESP32Servo)\.h>|\bESP32\b|\bledc\w*\(", code) else "uno"


def _iot_name(name, board, title, warnings=None):
    """The example's file name: its own (with the board's extension), or one made from its title."""
    ext = ".py" if board in ("pi", "pico") else ".ino"
    name = re.sub(r"\s+", "_", str(name or "").strip().strip("`'\""))
    stem, _, given_ext = name.rpartition(".") if "." in name else (name, "", "")
    if given_ext and "." + given_ext.lower() != ext and warnings is not None and given_ext.lower() in ("ino", "py", "cpp", "c"):
        warnings.append(f"Its file was {name}; a program for the {IOT_BOARDS[board]} is a {ext} file, so it is {stem}{ext}.")
    if not re.fullmatch(r"[A-Za-z][\w-]{0,39}", stem or ""):
        words = [w for w in re.findall(r"[A-Za-z0-9]+", str(title or "")) if w.lower() not in ("experiment", "the", "a", "an", "and", "with", "of", "on", "to", "using")]
        words = [w for w in words if not w.isdigit()] or ["Example"]
        stem = "".join(w[:1].upper() + w[1:] for w in words[:4]) if ext == ".ino" else "_".join(w.lower() for w in words[:4])
        stem = re.sub(r"^[^A-Za-z]+", "", stem)[:40] or "Example"
    return stem + ext


def _iot_pin(value, board):
    """A pin as the lab names it on this board (D8, A0, GPIO4, GP15, CH0), or None."""
    v = re.sub(r"\s+", "", str(value or "")).upper().strip("'\"`,;")
    if not v:
        return None
    if board == "uno":
        if re.fullmatch(r"\d{1,2}", v):
            n = int(v)
            v = f"D{n}" if n < 14 else f"A{n - 14}"
        v = re.sub(r"^(?:PIN|D)?(\d{1,2})$", r"D\1", v)
    elif board == "esp32":
        v = re.sub(r"^(?:GPIO|IO|D|G)?(\d{1,2})$", r"GPIO\1", v)
    elif board == "pico":
        v = re.sub(r"^(?:GP|GPIO)?(\d{1,2})$", r"GP\1", v)
    else:
        v = re.sub(r"^(?:GPIO|BCM|IO)?(\d{1,2})$", r"GPIO\1", v)
        v = re.sub(r"^(?:CH|CHANNEL|MCP3008CH|ADC)(\d)$", r"CH\1", v)
    return v if v in IOT_PINS[board] else None


def iot_circuit(text, board, warnings):
    """The parts of an IoT example's circuit, from lines like  led a=D8 color=green  (or a list already read):
    [{"type", "pins": {pin: board pin}, "props": {setting: value}}]. Parts the lab does not have are left out."""
    rows = text if isinstance(text, list) else []
    if isinstance(text, str):
        for line in text.splitlines():
            line = re.sub(r"(#|//).*$", "", line).strip().strip("-*•").strip()
            if not line or line.lower() in ("none", "nothing", "no parts", "-", "n/a"):
                continue
            m = re.match(r"([A-Za-z][\w-]*)\s*(.*)$", line)
            if not m:
                continue
            kind, rest = m.group(1), m.group(2)
            pairs = re.findall(r"([A-Za-z][\w]*)\s*[=:]\s*(\"[^\"]*\"|'[^']*'|[^\s,;]+)", rest)
            bare = [w for w in re.split(r"[\s,;]+", re.sub(r"([A-Za-z][\w]*)\s*[=:]\s*(\"[^\"]*\"|'[^']*'|[^\s,;]+)", " ", rest)) if w]
            rows.append({"type": kind, "pins": {}, "props": {}, "_pairs": pairs, "_bare": bare})
    out, used = [], {}
    for r in rows[:40]:
        if not isinstance(r, dict):
            continue
        kind = re.sub(r"[\s]+", "_", str(r.get("type") or "").strip().lower())
        kind = IOT_PART_NAMES.get(kind, IOT_PART_NAMES.get(kind.replace("_", ""), kind))
        if kind not in IOT_PARTS:
            warnings.append(f'Its circuit has a part "{r.get("type")}", which the lab does not have; it was left out.')
            continue
        pins_of = IOT_PARTS[kind][1]
        pins, props, bad = {}, {}, set()
        raw = r.get("_pairs")
        if raw is None:                       # a list already read (from this page, a file or another server)
            raw = [*((k, v) for k, v in (r.get("pins") or {}).items()), *((k, v) for k, v in (r.get("props") or {}).items())]
        if kind == "dht" and re.match(r"(?i)dht22", str(r.get("type"))):
            props["model"] = "DHT22"
        if kind == "rtc" and re.match(r"(?i)ds1307", str(r.get("type"))):
            props["chip"] = "DS1307"
        for k, v in raw:
            key, val = str(k).strip().lower(), str(v).strip().strip("'\"")
            if key in ("pin", "signal", "sig", "out", "data", "input", "io") and len(pins_of) == 1:
                key = pins_of[0]
            if key in pins_of:
                pin = _iot_pin(val, board)
                if pin:
                    pins[key] = pin
                else:
                    bad.add(key)
                    warnings.append(f"Its {kind}'s {key} is on {val}, which is not a pin of the {IOT_BOARDS[board]}: "
                                    "wire it in the lab (the ⚙ on the part).")
            elif re.fullmatch(r"[a-z]\w{0,15}", key) and len(val) <= 40:
                props[key] = float(val) if re.fullmatch(r"-?\d+(\.\d+)?", val) else val
        for w in r.get("_bare") or []:          # led D8: a pin without its name, for the next pin not wired yet
            free = [p for p in pins_of if p not in pins]
            pin = _iot_pin(w, board)
            if pin and free:
                pins[free[0]] = pin
        for key, pin in pins.items():
            if pin in used:
                warnings.append(f"Its {kind} and its {used[pin]} are both wired to {pin}.")
            used[pin] = kind
            analog = key in IOT_ANALOG.get(kind, ())
            if analog and pin not in IOT_ANALOG_PINS[board]:
                warnings.append(f"Its {kind}'s {key} is on {pin}, which has no analog input on the {IOT_BOARDS[board]}"
                                + (" (analog parts go to the MCP3008's CH0-CH7)." if board == "pi" else "."))
            elif not analog and pin.startswith("CH"):
                warnings.append(f"Its {kind}'s {key} is on {pin}, an analog channel of the MCP3008: a digital pin goes to a GPIO.")
        missing = [p for p in pins_of if p not in pins and p not in bad and p not in IOT_OPTIONAL.get(kind, ())]
        if missing or (kind == "gas" and not pins):
            warnings.append(f"Its {kind} has no board pin for {', '.join(missing or ['ao', 'do'])}: wire it in the lab (the ⚙ on the part).")
        out.append({"type": kind, "pins": pins, "props": props})
    if any(not IOT_PARTS[p["type"]][1] for p in out):         # a part on I2C: the board's SDA and SCL are taken
        for pin in IOT_I2C[board] & set(used):
            warnings.append(f"Its {used[pin]} is on {pin}, which is the {IOT_BOARDS[board]}'s I2C pin its I2C parts use.")
    return out


def clean_files(files, warnings=None, lab="lex"):
    out = {}
    for fname, text in list(files.items())[:6 if lab == "lex" else 20]:
        if not isinstance(fname, str) or not isinstance(text, str):
            continue
        if not re.fullmatch(rf"[\w-][\w.-]{{0,40}}\.({FILE_LABS[lab][0]})", fname, re.I) or len(text) > TEXT_MAX:
            continue
        out[fname] = text
    if lab != "lex":
        want = {"web": r"\.(html?|php)$", "verilog": r"\.s?v$", "chain": r"\.sol$"}[lab]
        if not any(re.search(want, f, re.I) for f in out):
            raise Problem({"web": "It has no page (.html or .php).", "verilog": "It has no Verilog (.v) file.", "chain": "It has no contract (.sol)."}[lab])
        return out
    if not any(re.search(r"\.(l|lex)$", f, re.I) for f in out):
        raise Problem("It has no lex (.l) file.")
    if warnings is not None:
        has_y = any(re.search(r"\.(y|yacc)$", f, re.I) for f in out)
        lexes = [t for f, t in out.items() if re.search(r"\.(l|lex)$", f, re.I)]
        if has_y and not any("tab.h" in t for t in lexes):
            warnings.append('Its .l file does not include "y.tab.h", which the parser\'s token names come from.')
    return out


def clean_data(lab, data):
    """An example's content (from this page, a file or another server), checked again; raises Problem."""
    if not isinstance(data, dict):
        raise Problem("It is empty.")

    def text(key, what, limit=TEXT_MAX):
        v = data.get(key)
        if not isinstance(v, str) or not v.strip():
            raise Problem(f"It has no {what}.")
        if len(v) > limit:
            raise Problem(f"Its {what} is too long.")
        return v
    if lab in ("c", "cpp", "java", "python", "r", "octave", "prolog", "asm", "quantum"):
        return {"code": text("code", "program")}
    if lab == "git":
        return {"code": text("code", "guide")}
    if lab in FILE_LABS and lab != "lex":
        return {"files": clean_files(data.get("files") if isinstance(data.get("files"), dict) else {}, None, lab)}
    if lab == "lex":
        return {"files": clean_files(data.get("files") if isinstance(data.get("files"), dict) else {})}
    if lab == "oslab":
        code = text("text", "program")
        return {"name": _os_name(data.get("name"), code, ""), "text": code}
    if lab == "linux":
        return {"text": text("text", "commands")}
    if lab == "syssoft":
        code = text("text", "file")
        return {"name": _ss_name(data.get("name"), code, ""), "text": code}
    if lab == "i8086":
        return {"name": _asm_name(data.get("name"), ""), "text": text("text", "program")}
    if lab == "iot":
        code = text("text", "program")
        board = data.get("board") if data.get("board") in IOT_BOARDS else _iot_board("", data.get("name"), code)
        parts = data.get("parts") if isinstance(data.get("parts"), list) else []
        return {"name": _iot_name(data.get("name"), board, ""), "text": code, "board": board,
                "parts": iot_circuit([p for p in parts if isinstance(p, dict)], board, [])}
    if lab == "sql":
        needs = data.get("needs") if data.get("needs") in ("company", "university", "library") else None
        return {"sql": text("sql", "SQL"), "needs": needs, "engine": "postgres" if data.get("engine") == "postgres" else None}
    if lab == "mongo":
        needs = data.get("needs") if data.get("needs") in MONGO_DATA else None
        return {"code": text("code", "script"), "needs": needs}
    if lab == "spice":
        return {"netlist": text("netlist", "netlist")}
    if lab == "netsim":
        return {"note": _one_line(data.get("note"), 400), "data": check_network(data.get("data"), [])}
    if lab == "cdtools":
        kind = data.get("tool") if data.get("tool") in CD_TOOLS else "grammar"
        return {"tool": kind, "text": text("text", "input", 20000), "input": _one_line(data.get("input"), 300),
                "plus": bool(data.get("plus")) and kind == "regex"}
    if lab == "jupyter":
        cells = []
        for c in (data.get("cells") or [])[:80]:
            if isinstance(c, dict) and c.get("type") in ("markdown", "code") and isinstance(c.get("source"), str) \
                    and c["source"].strip() and len(c["source"]) <= TEXT_MAX:
                cells.append({"type": c["type"], "source": c["source"]})
        if not any(c["type"] == "code" for c in cells):
            raise Problem("It has no code cell.")
        name = _slug(re.sub(r"\.ipynb$", "", str(data.get("name") or "notebook")), 50) + ".ipynb"
        return {"name": name, "cells": cells, "language": _nb_language(data.get("language"))}
    raise Problem("Choose a lab.")


def lab_checks(lab, data, warnings):
    """Warnings about an example that may not run as it is."""
    if lab == "spice":
        lines = [ln.strip() for ln in data["netlist"].splitlines() if ln.strip()]
        if not any(re.match(r"(?i)\.(tran|ac|dc|op|noise)\b", ln) for ln in lines):
            warnings.append("It has no analysis line (.tran, .ac, .dc or .op).")
        if lines and re.match(r"(?i)[rclvidqmefghbx]\w*\s+\S+\s+\S+", lines[0]):
            warnings.append("Its first line looks like a component, but SPICE always reads the first line as the title.")
        if not lines or not re.match(r"(?i)\.end\s*$", lines[-1]):
            data["netlist"] = data["netlist"].rstrip() + "\n.end\n"
    if lab == "jupyter":
        for c in data["cells"]:
            if c["type"] == "code":
                _code_uses("r" if data.get("language") == "r" else "jupyter", c["source"], warnings)
    if lab == "oslab" and data["name"].endswith((".c", ".cpp")) and not re.search(r"\bmain\s*\(", data["text"]):
        warnings.append("It has no main() function.")
    if lab == "verilog":
        t = "\n".join(data["files"].values())
        if not re.search(r"\$finish\b", t):
            warnings.append("Its test bench has no $finish: the simulation may not end by itself.")
        if not re.search(r"\$dumpvars\b", t):
            warnings.append("It has no $dumpfile and $dumpvars, so there will be no waveforms.")
        if not re.search(r"(?m)^\s*module\s+\w+\s*;", t):
            warnings.append("It seems to have no test bench (a module without ports).")
    if lab == "chain":
        t = "\n".join(data["files"].values())
        if not re.search(r"\bpragma\s+solidity\b", t):
            warnings.append("It has no pragma solidity line.")
        elif not re.search(r"\bpragma\s+solidity\s+(\^|>=)\s*0\.8|\bpragma\s+solidity\s+0\.8\.39", t):
            warnings.append("Its pragma does not allow Solidity 0.8.39, the lab's version: pragma solidity ^0.8.0; does.")
    if lab == "quantum" and not re.search(r"\b(qreg|qubit)\b", data["code"]):
        warnings.append("It has no qubits (qubit[2] q;).")
    if lab == "prolog" and not re.search(r"(?m)^\s*%.*\?-", data["code"]):
        warnings.append("It has no queries to try in its comments (%   ?- likes(X, tea).).")
    if lab == "git" and not re.search(r"(?m)^\$ ", data["code"]) and not re.search(r"(?m)^\? ", data["code"]):
        warnings.append("It has no commands (lines that start with $) and no checks (lines that start with ?).")
    if lab == "asm" and not re.search(r"(?mi)^\s*(main|_start)\s*:", data["code"]):
        warnings.append("It has no main: label.")
    if lab == "i8086":
        t = data["text"]
        if re.search(r"(?im)^\s*(\.model|\w+\s+segment)\b", t) and not re.search(r"(?im)^\s*end\b", t):
            warnings.append("It has no END line.")
        if re.search(r"(?im)\b(e[abcd]x|e[sd]i|e[sb]p|movzx|movsx|pusha|popa)\b", t):
            warnings.append("It uses 80386 registers or instructions: the 8086 has 16-bit registers only.")
    if lab == "netsim" and not data["data"]["links"]:
        warnings.append("Its network has no cables.")
    if lab == "iot":
        t, board = data["text"], data["board"]
        _code_uses("iot-" + board, t, warnings)
        if board in ("uno", "esp32"):
            if not (re.search(r"\bvoid\s+setup\s*\(", t) and re.search(r"\bvoid\s+loop\s*\(", t)):
                warnings.append("It has no setup() and loop(): an Arduino sketch needs both.")
        elif re.search(r"\bvoid\s+(setup|loop)\s*\(|#\s*include\s*<", t):
            warnings.append(f"It looks like an Arduino sketch, but the {IOT_BOARDS[board]} runs Python.")
        types = {p["type"] for p in data["parts"]}
        if "esp01" in types and board != "uno":
            warnings.append("Its circuit has an ESP-01, which is for the Uno: the other boards have their own network.")
        if board == "uno" and re.search(r"\bWiFi\.begin\b", t) and "esp01" not in types:
            warnings.append("It uses WiFi on the Uno, which has none: choose the ESP32 for the board.")


def read_reply(lab, reply, tool=None):
    """The examples in an AI's reply: [{"title", "about", "data", "warnings"} or {"title", "problem"}], and a
    problem with the reply as a whole (or "")."""
    if lab not in LABS:
        raise Problem("Choose a lab.")
    reply = str(reply or "")
    if not reply.strip():
        raise Problem("Paste the AI's reply first.")
    if len(reply) > REPLY_MAX:
        raise Problem("The reply is too long (more than 2 MB).")
    blocks = _blocks(reply, lab)
    if not blocks:
        raise Problem("No examples were found in the reply. Each one must start with a line  === EXAMPLE ===  "
                      "(paste the whole reply, or ask the AI to answer in the form the prompt gives).")
    out = []
    for n, (meta, sections) in enumerate(blocks[:PER_REPLY], 1):
        title = _one_line(meta.get("title") or meta.get("name"), 80)
        warnings = []
        if not title:
            title = f"Example {n}"
            warnings.append("It had no title.")
        try:
            data = clean_data(lab, make_data(lab, meta, sections, warnings, tool))
            lab_checks(lab, data, warnings)
            out.append({"title": title, "about": _one_line(meta.get("about") or meta.get("description"), 300),
                        "data": data, "warnings": warnings})
        except Problem as e:
            out.append({"title": title, "problem": str(e)})
    more = f"Only the first {PER_REPLY} examples were read." if len(blocks) > PER_REPLY else ""
    return out, more


def _nb_language(value):
    return "r" if re.match(r"(?i)\s*r\b", str(value or "")) else "python"


def notebook_json(entry):
    """A Jupyter example as an .ipynb file."""
    cells = []
    for k, c in enumerate(entry["data"]["cells"]):
        cell = {"cell_type": c["type"], "id": f"{entry['id']}-{k}", "metadata": {}, "source": c["source"].rstrip("\n")}
        if c["type"] == "code":
            cell.update(execution_count=None, outputs=[])
        cells.append(cell)
    kernel = {"name": "python", "display_name": "Python (Pyodide)", "language": "python"}
    if entry["data"].get("language") == "r":
        kernel = {"name": "ir", "display_name": "R", "language": "R"}
    nb = {"nbformat": 4, "nbformat_minor": 5, "cells": cells,
          "metadata": {"kernelspec": kernel, "language_info": {"name": kernel["language"]}}}
    return json.dumps(nb, indent=1, ensure_ascii=False).encode("utf-8")


def _iso(t):
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(t))


class GeminiError(Exception):
    pass


class Examples:
    def __init__(self, store, pkgs=None, web=None):
        self.store = Path(store)
        self.file = self.store / "examples.json"
        self.key_file = self.store / "gemini.json"
        self.pkgs = pkgs                           # packages.Packages: its list of the lab's other servers
        self.builtin = builtin.Builtin(str(web)) if web else None
        self.lock = threading.RLock()
        self.peer_status = {}
        self.jobs = {}                             # Gemini requests: id -> {"running", "result" | "error", ...}
        self._wake = threading.Event()
        self._last_ping = -PING_GAP
        self._ping_later = False
        self.db = self._read(self.file, {})
        if not isinstance(self.db.get("examples"), dict):
            self.db = {"examples": {}}
        self.db["policy"] = clean_policy(self.db.get("policy"))
        self.version = time.time()                 # changes with every change; open pages notice it (exam.js)
        self.gemini = self._read(self.key_file, {})
        threading.Thread(target=self._loop, name="examples-sync", daemon=True).start()

    # ------------------------------------------------------------ storage
    @staticmethod
    def _read(path, default):
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else default
        except (OSError, ValueError):
            return default

    def _write(self, path, data):
        self.store.mkdir(parents=True, exist_ok=True)
        tmp = Path(str(path) + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, path)

    def _save(self):
        self.version = max(time.time(), self.version + 0.001)
        self._write(self.file, self.db)

    def _live(self, lab=None):
        rows = [e for e in self.db["examples"].values() if not e.get("deleted") and (lab is None or e["lab"] == lab)]
        return sorted(rows, key=lambda e: (e["added"], e["title"].lower()))

    # ------------------------------------------------------------ what the labs read
    def for_lab(self, lab, students=True):
        """The examples a lab shows: none when the teacher has hidden the lab's examples (or all), and never a hidden one.
        students=False (the server PC itself) leaves the lab and global switches to the page (exam.js)."""
        with self.lock:
            if students and self.lab_off(lab):
                return []
            return [dict(e["data"], id=e["id"], title=e["title"], about=e.get("about", ""))
                    for e in self._live(lab) if not e.get("hidden")]

    def notebooks(self, students=True):
        with self.lock:
            if students and self.lab_off("jupyter"):
                return []
            return [dict(e) for e in self._live("jupyter") if not e.get("hidden")]

    # ------------------------------------------------------------ what students see (the teacher's switches)
    def lab_off(self, lab):
        p = self.db["policy"]
        return bool(p["off"] or lab in p["labs_off"])

    def policy_view(self):
        """The switches, as every page reads them with exam mode's state (exam.js hides what they hide, at once)."""
        with self.lock:
            p = self.db["policy"]
            hidden = {lab: ["b:" + k for k in keys] for lab, keys in p["hidden"].items() if keys}
            for e in self._live():
                if e.get("hidden"):
                    hidden.setdefault(e["lab"], []).append("t:" + e["id"])
            return {"v": round(self.version, 3), "off": p["off"], "labs_off": list(p["labs_off"]), "hidden": hidden}

    def file_policy(self):
        """(all off, labs off, {lab: hidden keys}) for builtin.serve, or None when students see every example."""
        with self.lock:
            p = self.db["policy"]
            if not (p["off"] or p["labs_off"] or any(p["hidden"].values())):
                return None
            return p["off"], set(p["labs_off"]), {lab: set(keys) for lab, keys in p["hidden"].items()}

    def set_visibility(self, ops):
        """Shows or hides examples: [{"what": "all" | "lab" | "builtin" | "mine", "lab", "key", "id", "show"}]."""
        if not isinstance(ops, list) or not ops:
            raise Problem("Nothing to change.")
        now, changed = time.time(), False
        with self.lock:
            p = self.db["policy"]
            for op in ops[:500]:
                if not isinstance(op, dict):
                    continue
                what, show = op.get("what"), bool(op.get("show"))
                lab = op.get("lab")
                if what == "all":
                    p["off"] = not show
                elif what in ("lab", "builtin") and lab not in POLICY_LABS:
                    raise Problem("Choose a lab.")
                elif what == "lab":
                    p["labs_off"] = sorted((set(p["labs_off"]) - {lab}) if show else (set(p["labs_off"]) | {lab}))
                elif what == "builtin":
                    key = str(op.get("key") or "")[:300]
                    keys = set(p["hidden"].get(lab, []))
                    keys = keys - {key} if show else keys | {key}
                    p["hidden"][lab] = sorted(keys)
                elif what == "mine":
                    e = self.db["examples"].get(str(op.get("id") or ""))
                    if not e or e.get("deleted"):
                        raise Problem("That example is no longer there.")
                    e["hidden"] = not show
                    e["at"] = now
                else:
                    raise Problem("Nothing to change.")
                changed = True
            if changed:
                p["hidden"] = {lab: keys for lab, keys in p["hidden"].items() if keys}
                p["at"] = now
                self._save()
        if changed:
            self.tell_peers()
        return self.view()

    def notebook(self, name, students=True):
        for e in self.notebooks(students):
            if e["data"]["name"] == name:
                return notebook_json(e), e["at"]
        return None, None

    def notebook_listing(self, students=True):
        """Jupyter's listing of the Examples folder (api/contents/Examples/all.json)."""
        rows = []
        mine = self.notebooks(students)
        for e in mine:
            body = notebook_json(e)
            rows.append({"name": e["data"]["name"], "path": f"{NOTEBOOK_DIR}/{e['data']['name']}", "type": "notebook",
                         "format": None, "mimetype": None, "content": None, "created": _iso(e["added"]),
                         "last_modified": _iso(e["at"]), "size": len(body), "writable": True, "hash": None,
                         "hash_algorithm": None})
        newest = max([e["at"] for e in mine] or [time.time()])
        return {"name": NOTEBOOK_DIR, "path": NOTEBOOK_DIR, "type": "directory", "format": "json", "mimetype": None,
                "content": rows, "created": _iso(newest), "last_modified": _iso(newest), "size": None,
                "writable": True, "hash": None, "hash_algorithm": None}

    def folder_entry(self, students=True):
        newest = max([e["at"] for e in self.notebooks(students)] or [time.time()])
        return {"name": NOTEBOOK_DIR, "path": NOTEBOOK_DIR, "type": "directory", "format": None, "mimetype": None,
                "content": None, "created": _iso(newest), "last_modified": _iso(newest), "size": None,
                "writable": True, "hash": None, "hash_algorithm": None}

    # ------------------------------------------------------------ the teacher's page
    def view(self):
        with self.lock:
            rows = [dict(e) for e in self._live()]
            counts = {lab: 0 for lab in LABS}
            for e in rows:
                counts[e["lab"]] = counts.get(e["lab"], 0) + 1
            servers = self.pkgs.others() if self.pkgs else []
            peers = {s: dict(v) for s, v in self.peer_status.items() if s in servers}
        return {"labs": {k: dict(v, count=counts.get(k, 0)) for k, v in LABS.items()}, "tools": CD_TOOLS,
                "cd_tabs": CD_TABS, "levels": {k: v.split(":")[0] for k, v in LEVELS.items()}, "per_prompt": PER_PROMPT,
                "examples": rows, "gemini": self.gemini_view(), "servers": servers, "peers": peers,
                "manuals": self.manuals(), "policy": self.policy_view(), "policy_labs": POLICY_LABS,
                "categories": CATEGORIES, "builtin": self.builtin.titles() if self.builtin else {}, "now": time.time()}

    def add(self, lab, items, source="chat"):
        """Adds examples the page checked with the teacher; one with the title of an earlier one replaces it."""
        if lab not in LABS:
            raise Problem("Choose a lab.")
        if not isinstance(items, list) or not items:
            raise Problem("Choose at least one example to add.")
        source = source if source in ("chat", "gemini", "file", "manual") else "chat"
        made = []
        for it in items[:PER_REPLY * 2]:
            if not isinstance(it, dict):
                continue
            title = _one_line(it.get("title"), 80)
            if not title:
                raise Problem("Every example needs a title.")
            data = clean_data(lab, it.get("data"))
            made.append((title, _one_line(it.get("about"), 300), data, bool(it.get("hidden"))))
        now = time.time()
        with self.lock:
            if len(self._live(lab)) + len(made) > PER_LAB:
                raise Problem(f"A lab can have at most {PER_LAB} added examples: remove some first.")
            ids = []
            for k, (title, about, data, hide) in enumerate(made):
                old = next((e for e in self._live(lab) if e["title"].lower() == title.lower()), None)
                if lab == "jupyter":                      # notebooks are files: one name, one notebook
                    old = old or next((e for e in self._live(lab) if e["data"]["name"] == data["name"]), None)
                    taken = {e["data"]["name"] for e in self._live(lab) if e is not old}
                    stem, n = data["name"][:-6], 2
                    while data["name"] in taken:
                        data["name"], n = f"{stem}-{n}.ipynb", n + 1
                eid = old["id"] if old else secrets.token_hex(6)
                self.db["examples"][eid] = {"id": eid, "lab": lab, "title": title, "about": about, "data": data,
                                            "added": old["added"] if old else now + k * 1e-3, "at": now,
                                            "source": source, "origin": "",
                                            "hidden": bool(old.get("hidden")) if old else hide}   # hidden stays hidden
                ids.append(eid)
            self._save()
        self.tell_peers()
        return ids

    def rename(self, eid, title, about=None):
        title = _one_line(title, 80)
        if not title:
            raise Problem("Type a title.")
        with self.lock:
            e = self.db["examples"].get(str(eid))
            if not e or e.get("deleted"):
                raise Problem("That example is no longer there.")
            e["title"] = title
            if about is not None:
                e["about"] = _one_line(about, 300)
            e["at"] = time.time()
            self._save()
        self.tell_peers()

    def remove(self, ids):
        ids = [str(i) for i in (ids if isinstance(ids, list) else [ids])]
        now, gone = time.time(), []
        with self.lock:
            for eid in ids:
                e = self.db["examples"].get(eid)
                if e and not e.get("deleted"):
                    self.db["examples"][eid] = {"id": eid, "lab": e["lab"], "title": e["title"], "deleted": True,
                                                "added": e["added"], "at": now}
                    gone.append(e["title"])
            if gone:
                self._save()
        if gone:
            self.tell_peers()
        return gone

    def export(self):
        with self.lock:
            rows = [dict({k: e[k] for k in ("lab", "title", "about", "data", "added")}, hidden=bool(e.get("hidden")))
                    for e in self._live()]
        return json.dumps({"app": "FoCT Virtual Labs examples", "version": 1, "exported": time.time(), "examples": rows},
                          ensure_ascii=False, indent=1)

    def import_file(self, data):
        """Adds the examples of a file this page exported (here or on another lab server)."""
        if not isinstance(data, dict) or data.get("app") != "FoCT Virtual Labs examples":
            raise Problem("That is not a file of FoCT Virtual Labs examples.")
        by_lab, bad = {}, 0
        for e in data.get("examples") or []:
            if not isinstance(e, dict) or e.get("lab") not in LABS:
                bad += 1
                continue
            try:
                clean_data(e["lab"], e.get("data"))
                by_lab.setdefault(e["lab"], []).append({"title": e.get("title"), "about": e.get("about"), "data": e.get("data"),
                                                        "hidden": bool(e.get("hidden"))})
            except Problem:
                bad += 1
        n = 0
        for lab, items in by_lab.items():
            n += len(self.add(lab, items, "file"))
        return n, bad

    # ------------------------------------------------------------ lab manuals (manual.py)
    def _manual_dir(self):
        return self.store / "manuals"

    def add_manual(self, name, data):
        """Reads an uploaded lab manual and keeps it (the newest few): its experiments, and a PDF for Gemini to read."""
        name = re.sub(r"[\\/:*?\"<>|\x00-\x1f]+", "_", str(name or "manual"))[-120:] or "manual"
        try:
            got = manual.read_manual(name, data)
        except manual.ManualProblem as e:
            raise Problem(str(e)) from None
        except (RecursionError, MemoryError, ValueError, TypeError, IndexError, KeyError) as e:
            raise Problem(f"This file could not be read ({type(e).__name__}).") from None
        summary = manual.summarize(got, name)
        mid = secrets.token_hex(6)
        summary.update(id=mid, uploaded=time.time(), size=len(data))
        d = self._manual_dir()
        with self.lock:
            d.mkdir(parents=True, exist_ok=True)
            for old in self.manuals():                     # a manual uploaded again (corrected, say) replaces the earlier copy
                m = self._read(d / f"{old['id']}.json", {})
                if str(m.get("name") or "").lower() == summary["name"].lower():
                    for ext in (".json", ".pdf"):
                        try:
                            (d / f"{old['id']}{ext}").unlink()
                        except OSError:
                            pass
            self._write(d / f"{mid}.json", summary)
            if summary["kind"] == "pdf":
                (d / f"{mid}.pdf").write_bytes(data)
            for old in sorted(d.glob("*.json"), key=lambda p: p.stat().st_mtime)[:-MANUALS_KEPT]:
                for f in (old, old.with_suffix(".pdf")):
                    try:
                        f.unlink()
                    except OSError:
                        pass
        return summary

    def manuals(self):
        out = []
        for f in self._manual_dir().glob("*.json") if self._manual_dir().is_dir() else []:
            m = self._read(f, None)
            if m and m.get("id"):
                out.append({"id": m["id"], "name": m.get("name"), "kind": m.get("kind"), "pages": m.get("pages"),
                            "scanned": m.get("scanned"), "uploaded": m.get("uploaded"),
                            "experiments": len(m.get("experiments") or []),
                            "programs": sum(1 for e in m.get("experiments") or [] if e.get("code"))})
        return sorted(out, key=lambda m: -(m["uploaded"] or 0))

    def manual(self, mid):
        mid = str(mid or "")
        m = self._read(self._manual_dir() / f"{mid}.json", None) if re.fullmatch(r"[0-9a-f]{12}", mid) else None
        if not m:
            raise Problem("That lab manual is no longer on this server PC: upload it again.")
        return m

    def manual_pdf(self, mid):
        self.manual(mid)
        path = self._manual_dir() / f"{mid}.pdf"
        if not path.is_file():
            raise Problem("Gemini can read PDF manuals itself; for a Word file, choose its experiments instead.")
        if path.stat().st_size > GEMINI_PDF_MAX:
            raise Problem(f"This PDF is too large for Gemini to read directly (more than {GEMINI_PDF_MAX >> 20} MB).")
        return path.read_bytes()

    def remove_manual(self, mid):
        self.manual(mid)
        for ext in (".json", ".pdf"):
            try:
                (self._manual_dir() / f"{mid}{ext}").unlink()
            except OSError:
                pass

    def manual_examples(self, mid, lab, numbers):
        """The programs printed in a manual, for the chosen experiments, as examples to check (like read_reply)."""
        if lab not in LABS:
            raise Problem("Choose a lab.")
        want = [str(n) for n in numbers or []]
        exps = [e for e in self.manual(mid)["experiments"] if e["n"] in want]
        if not exps:
            raise Problem("Tick the experiments of your manual first.")
        out = []
        for row in manual.as_examples(lab, exps):
            if "problem" in row:
                out.append(row)
                continue
            warnings = list(row.get("warnings") or [])
            try:
                if lab == "oslab":                         # a file name from the experiment's title
                    row["data"]["name"] = _os_name("", row["data"]["text"], re.sub(r"^\d+\.\s*", "", row["title"]))
                if lab == "syssoft":
                    row["data"]["name"] = _ss_name("", row["data"]["text"], re.sub(r"^\d+\.\s*", "", row["title"]))
                if lab == "i8086":
                    row["data"]["name"] = _asm_name("", re.sub(r"^\d+\.\s*", "", row["title"]))
                if lab == "iot":
                    board = _iot_board("", "", row["data"]["text"])
                    row["data"].update(board=board, name=_iot_name("", board, re.sub(r"^\d+\.\s*", "", row["title"])))
                data = clean_data(lab, row["data"])
                lab_checks(lab, data, warnings)
                if lab in ("c", "cpp", "java", "python", "r", "jupyter"):
                    texts = [data.get("code", "")] + [c["source"] for c in data.get("cells", []) if c["type"] == "code"]
                    for t in texts:
                        _code_uses(lab, t, warnings)
                if lab == "java":
                    data["code"] = _java_main(data["code"], warnings)
                out.append({"title": _one_line(row["title"], 80), "about": _one_line(row.get("about"), 300), "data": data,
                            "warnings": list(dict.fromkeys(warnings))})
            except Problem as e:
                out.append({"title": _one_line(row["title"], 80), "problem": str(e)})
        return out

    # ------------------------------------------------------------ Gemini
    def _key(self):
        key = str(self.gemini.get("key") or "").strip()
        if key:
            return key, "page"
        env = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
        return env, ("env" if env else "")

    def gemini_view(self):
        key, where = self._key()
        return {"has_key": bool(key), "hint": (key[:4] + "…" + key[-4:]) if len(key) > 12 else ("…" if key else ""),
                "from": where, "model": self.gemini.get("model") or GEMINI_MODEL, "default": GEMINI_MODEL}

    def set_gemini(self, key=None, model=None, forget=False):
        with self.lock:
            if forget:
                self.gemini.pop("key", None)
            elif key is not None:
                key = str(key).strip()
                if not re.fullmatch(r"[A-Za-z0-9_\-.]{20,200}", key):
                    raise Problem("That does not look like a Gemini API key (copy the whole key from Google AI Studio).")
                self.gemini["key"] = key
            if model is not None:
                model = str(model).strip()
                if model.startswith("models/"):
                    model = model[len("models/"):]
                if model and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{1,80}", model):
                    raise Problem("That is not a Gemini model name.")
                if model:
                    self.gemini["model"] = model
                else:
                    self.gemini.pop("model", None)
            self._write(self.key_file, self.gemini)
        return self.gemini_view()

    def _call(self, path, body=None, timeout=60, model=None):
        key, _ = self._key()
        if not key:
            raise GeminiError("Save a Gemini API key first (or use the copy-and-paste way with any AI chat).")
        req = urllib.request.Request(GEMINI_URL + path, data=None if body is None else json.dumps(body).encode("utf-8"),
                                     method="GET" if body is None else "POST",
                                     headers={"x-goog-api-key": key, "Content-Type": "application/json", "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            raise GeminiError(self._why(e, model)) from None
        except OSError as e:                              # URLError, timeouts, refused connections, TLS
            reason = getattr(e, "reason", e)
            if isinstance(reason, (socket.timeout, TimeoutError)) or "timed out" in str(reason):
                raise GeminiError("Gemini took too long to answer. Ask for fewer examples, or try again.") from None
            raise GeminiError("This server PC could not reach Gemini: is it connected to the internet? "
                              f"({reason}) The copy-and-paste way works from any PC with internet.") from None
        except ValueError:
            raise GeminiError("Gemini's answer could not be read.") from None

    @staticmethod
    def _why(e, model):
        try:
            err = json.loads(e.read().decode("utf-8", "replace")).get("error") or {}
        except (ValueError, OSError, AttributeError):
            err = {}
        msg = str(err.get("message") or "").strip()
        reasons = {str(d.get("reason")) for d in err.get("details") or [] if isinstance(d, dict)}
        if "API_KEY_INVALID" in reasons or "API key not valid" in msg or e.code == 401:
            return "Gemini did not accept the API key. Copy the whole key again from aistudio.google.com/apikey."
        if e.code == 403:
            return f"Gemini refused the request: {msg[:300] or 'permission denied'}"
        if e.code == 404:
            return f"Gemini has no model called {model or '?'} for this key. Choose another model."
        if e.code == 429:
            return ("Gemini's free limit is used up for now (requests per minute or per day). Wait a minute and try "
                    "again, choose a Flash-Lite model, or use the copy-and-paste way with any AI chat.")
        if e.code >= 500:
            return "Gemini is busy or unavailable at the moment. Try again in a minute."
        return f"Gemini answered {e.code}: {msg[:300] or e.reason}"

    def gemini_models(self):
        """The Gemini models this key can use to write text, newest first, with Google's -latest names on top."""
        data = self._call("/models?pageSize=1000", timeout=30)
        skip = ("embedding", "tts", "image", "aqa", "audio", "live", "veo", "imagen", "robotics", "computer-use",
                "native", "learnlm", "nano", "gemma")
        rows = []
        for m in data.get("models") or []:
            mid = str(m.get("name") or "")
            mid = mid[len("models/"):] if mid.startswith("models/") else mid
            if "gemini" not in mid or "generateContent" not in (m.get("supportedGenerationMethods") or []):
                continue
            if any(s in mid for s in skip):
                continue
            rows.append({"id": mid, "name": str(m.get("displayName") or mid)[:80],
                         "about": str(m.get("description") or "")[:200]})

        def rank(r):
            nums = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)", r["id"])[:1]] or [0]
            return (not r["id"].endswith("-latest"), "preview" in r["id"] or "exp" in r["id"], -nums[0],
                    "pro" in r["id"], "lite" in r["id"], r["id"])
        return sorted(rows, key=rank)

    def prompt_for(self, d):
        """The prompt for what the page asks, and the manual's PDF when Gemini is to read the manual itself."""
        lab, tool = d.get("lab"), d.get("tool")
        tasks, attached, pdf = None, None, None
        if d.get("manual"):
            man = self.manual(d["manual"])
            if d.get("attach"):
                attached = _one_line(d.get("range") or "all of them", 80)
                if d.get("with_pdf"):
                    pdf = self.manual_pdf(d["manual"])
            else:
                want = [str(n) for n in d.get("numbers") or []]
                tasks = [e for e in man["experiments"] if e["n"] in want]
                if not tasks:
                    raise Problem("Tick the experiments of your manual that the examples are for.")
                if len(tasks) > PER_PROMPT:
                    raise Problem(f"Choose at most {PER_PROMPT} experiments at a time (you chose {len(tasks)}).")
        prompt = build_prompt(lab, d.get("topics"), d.get("count"), d.get("level"), d.get("notes"), tool,
                              tasks=tasks, use_code=bool(d.get("use_code")), attached=attached)
        return prompt, pdf

    def generate(self, d):
        """Asks Gemini for examples: the reply, the examples read from it, and notes for the teacher."""
        lab, tool = d.get("lab"), d.get("tool")
        prompt, pdf = self.prompt_for(dict(d, with_pdf=True))
        model = self.gemini.get("model") or GEMINI_MODEL
        t0 = time.time()
        parts = [{"text": prompt}]
        if pdf:
            parts.insert(0, {"inlineData": {"mimeType": "application/pdf", "data": base64.b64encode(pdf).decode("ascii")}})
        data = self._call(f"/models/{urllib.parse.quote(model, safe='.-_')}:generateContent",
                          {"contents": [{"role": "user", "parts": parts}]}, GEMINI_TIMEOUT, model)
        cands = data.get("candidates") or []
        if not cands:
            why = (data.get("promptFeedback") or {}).get("blockReason")
            raise GeminiError(f"Gemini did not answer{f' (it blocked the request: {why})' if why else ''}.")
        c = cands[0]
        parts = (c.get("content") or {}).get("parts") or []
        text = "".join(str(p.get("text") or "") for p in parts if isinstance(p, dict) and not p.get("thought"))
        finish = str(c.get("finishReason") or "")
        if not text.strip():
            raise GeminiError({"SAFETY": "Gemini stopped for safety reasons. Try other wording.",
                               "RECITATION": "Gemini stopped because its answer copied a known text. Try other wording.",
                               "MAX_TOKENS": "Gemini ran out of room before it wrote anything. Ask for fewer examples."}
                              .get(finish, "Gemini sent an empty answer. Try again."))
        notes_out = []
        if finish == "MAX_TOKENS":
            notes_out.append("Gemini stopped early (the answer was too long): the last example may be cut off. "
                             "Ask for fewer examples.")
        try:
            examples, more = read_reply(lab, text, tool)
        except Problem as e:                           # the reply is shown anyway, so the teacher sees what came back
            examples, more = [], str(e)
        if more:
            notes_out.append(more)
        return {"reply": text, "examples": examples, "notes": notes_out, "model": data.get("modelVersion") or model,
                "seconds": round(time.time() - t0, 1)}

    def start_generate(self, d):
        """Asks Gemini in the background (it can take a minute or two); the page asks job() how it is going."""
        self.prompt_for(dict(d, with_pdf=bool(d.get("attach"))))      # a mistake in the request shows at once
        if not self._key()[0]:
            raise Problem("Save a Gemini API key first, or use the copy-and-paste way with any AI chat.")
        jid = secrets.token_hex(6)
        job = {"id": jid, "running": True, "started": time.time(), "lab": d.get("lab")}
        with self.lock:
            self.jobs[jid] = job
            for old in sorted(self.jobs.values(), key=lambda j: j["started"])[:-10]:
                self.jobs.pop(old["id"], None)

        def run():
            try:
                job["result"] = self.generate(d)
            except (GeminiError, Problem) as e:
                job["error"] = str(e)
            except Exception as e:  # noqa: BLE001 - shown to the teacher
                job["error"] = f"Something went wrong while asking Gemini: {e}"
            finally:
                job["seconds"] = round(time.time() - job["started"], 1)
                job["running"] = False
        threading.Thread(target=run, name="examples-gemini", daemon=True).start()
        return jid

    def job(self, jid):
        with self.lock:
            j = self.jobs.get(str(jid))
            return dict(j, now=time.time()) if j else None

    # ------------------------------------------------------------ several lab servers
    def peer_json(self, exam=False):
        """What the other servers copy. Nothing during an exam: the students' PCs could read it too."""
        if exam:
            return json.dumps({"app": "FoCT Virtual Labs", "exam": True, "examples": {}})
        with self.lock:
            return json.dumps({"app": "FoCT Virtual Labs", "examples": self.db["examples"], "policy": self.db["policy"]},
                              ensure_ascii=False)

    def wake(self):
        self._wake.set()

    def ping(self):
        """Another server says its examples changed: look soon (at most one look every few seconds)."""
        with self.lock:
            wait = self._last_ping + PING_GAP - time.monotonic()
            if wait <= 0:
                self._last_ping = time.monotonic()
                self._wake.set()
                return
            if self._ping_later:
                return
            self._ping_later = True

        def later():
            time.sleep(wait)
            with self.lock:
                self._ping_later = False
                self._last_ping = time.monotonic()
            self._wake.set()
        threading.Thread(target=later, name="examples-ping", daemon=True).start()

    def others(self):
        return self.pkgs.others() if self.pkgs else []

    def tell_peers(self):
        def tell():
            for s in self.others():
                try:
                    req = urllib.request.Request(packages.ipv4(s) + "/__examples/ping", data=b"", method="POST",
                                                 headers={"User-Agent": UA})
                    packages.DIRECT.open(req, timeout=5).close()
                except (OSError, ValueError):
                    pass
        threading.Thread(target=tell, name="examples-tell", daemon=True).start()

    @staticmethod
    def _clean_peer(eid, e):
        try:
            if not re.fullmatch(r"[0-9a-f]{6,32}", str(eid)) or not isinstance(e, dict) or e.get("lab") not in LABS:
                return None
            out = {"id": str(eid), "lab": e["lab"], "title": _one_line(e.get("title"), 80) or "Example",
                   "added": float(e["added"]), "at": float(e["at"])}
            if e.get("deleted"):
                out["deleted"] = True
                return out
            out.update(about=_one_line(e.get("about"), 300), data=clean_data(e["lab"], e.get("data")),
                       source=str(e.get("source") or "chat")[:10], origin=str(e.get("origin") or "")[:200],
                       hidden=bool(e.get("hidden")))
            return out
        except (KeyError, TypeError, ValueError, Problem):
            return None

    def sync(self):
        for s in self.others():
            try:
                with packages.DIRECT.open(urllib.request.Request(packages.ipv4(s) + "/__examples/peer.json",
                                                                 headers={"User-Agent": UA}), timeout=15) as r:
                    data = json.loads(r.read().decode("utf-8"))
                if not isinstance(data, dict) or data.get("app") != "FoCT Virtual Labs":
                    raise ValueError("not a FoCT Virtual Labs server")
                if data.get("exam"):
                    self.peer_status[s] = {"ok": True, "when": time.time(), "got": [], "exam": True}
                    continue
                got = []
                with self.lock:
                    for eid, theirs in (data.get("examples") or {}).items():
                        e = self._clean_peer(eid, theirs)
                        mine = self.db["examples"].get(str(eid))
                        if not e or (mine and mine["at"] >= e["at"]):
                            continue
                        if not e.get("deleted"):
                            e["origin"] = e["origin"] or s
                        self.db["examples"][e["id"]] = e
                        got.append(("removed " if e.get("deleted") else "") + e["title"])
                    theirs = clean_policy(data.get("policy"))
                    if theirs["at"] > self.db["policy"]["at"]:
                        self.db["policy"] = theirs
                        got.append("which examples students see")
                    if got:
                        self._save()
                self.peer_status[s] = {"ok": True, "when": time.time(), "got": got}
            except (OSError, ValueError) as ex:
                reason = getattr(ex, "reason", None) or ex
                self.peer_status[s] = {"ok": False, "when": time.time(), "error": str(reason)[:200]}

    def _loop(self):
        while True:
            self._wake.wait(SYNC_EVERY)
            self._wake.clear()
            try:
                if self.others():
                    self.sync()
            except Exception as e:  # noqa: BLE001 - keep going
                print(f"Examples: {e}", flush=True)
