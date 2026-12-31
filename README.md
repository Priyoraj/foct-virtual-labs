# FoCT Virtual Labs

Browser-based computer labs for the **Faculty of Computer Technology, Assam down town University**.

Designed and developed by **[Mr. Priya Raj Chanda](https://priyoraj.github.io/Portfolio/)**, Assistant Professor [CSE], Faculty of Computer Technology, Assam down town University.

Students open one address on the lab network and get these labs, which the home page groups as: Programming; Databases; Operating Systems and Linux; System Software and Compiler Design; Computer Networks; Electronics, Microprocessors and IoT; and Office and Diagrams.

| Lab | Status | How it works |
|---|---|---|
| **C** | ✅ Full | Clang 22 compiled to WebAssembly, runs in the student's browser. Live keyboard input, files, `math.h`, `time.h`. Turbo-C habits (`void main()`, `conio.h`, `getch`, `clrscr`, `gets`, `strrev`, `stricmp`, `itoa`, `system("cls")`, `dos.h`) are supported. |
| **Computer graphics (C and C++)** | ✅ Built for FoCT | `graphics.h`, the BGI library of Turbo C, with WinBGIm's mouse functions and `COLOR(r, g, b)`: every drawing function, the 12 fill patterns, line styles, flood fill, viewports, `getimage` / `putimage`, pages, palettes, text (8 × 8 VGA letters; the stroked fonts are drawn with fonts of the PC). The picture appears above the output; `getch()`, `kbhit()` and `int86(0x33)` get keys and the mouse from it, `delay()` and `sound()` work. 18 examples: DDA, Bresenham, midpoint circle and ellipse, filling, transformations, clipping, Bezier, animations. |
| **C++** | ✅ Full | Clang 22 + libc++ (C++11–C++23, STL, `bits/stdc++.h`), exceptions via WebAssembly exception handling (wasi-sdk 34 libraries); uncaught exceptions print the usual `terminate called after throwing …`. A precompiled-header cache makes repeat runs take about 1 s. No threads. |
| **Java** | ✅ Full in secure mode, basic over HTTP | Over HTTPS: the real **OpenJDK 21** compiled to WebAssembly ([JavaBox](https://github.com/bmarti44/javabox)), exact Java behaviour, except that a browser allows only about 1,000 calls inside each other (recursion). Over plain HTTP: javac + TeaVM (7 MB, offline); console programs with `Scanner`, `printf`, exceptions, collections and threads work, but not files or thread pools. No Swing/AWT either way. |
| **JDBC (databases in Java)** | ✅ In secure mode | `java.sql` programs in full Java, with [H2](https://h2database.com) running inside the browser's JVM. `jdbc:mysql:`, `jdbc:oracle:thin:`, `jdbc:postgresql:`, `jdbc:sqlserver:` and other addresses, the usual driver class names and any password work too: H2 answers in that database's mode (`web/runtimes/javabox/AnyDriver.java`). Prepared and callable statements, batches, transactions, metadata; tables stay from one run to the next. 7 examples. |
| **Python (plain IDE)** | ✅ Full | Pyodide 314 (Python 3.14.2) with 356 packages: NumPy, pandas, Matplotlib (plots shown inline), SciPy, scikit-learn, statsmodels, SymPy, NetworkX, OpenCV, Pillow, NLTK, polars, duckdb … Extra pure-Python packages (seaborn, openpyxl, plotly, tabulate, XlsxWriter, prettytable, ipywidgets) are bundled and install on first import, and teachers can [add more while the labs run](#adding-python-packages-while-the-labs-run). Not possible in a browser: TensorFlow, PyTorch, tkinter/turtle. There is no pip: a `pip install` line, a missing module or `os.system` gets a plain hint under the error (which packages are already here and their `import` names). |
| **Jupyter: Python and R** | ✅ Full | JupyterLite 0.8 (JupyterLab + classic Notebook). R notebooks use the R lab's own R and its 300 packages: data frames appear as tables, Tab completes names, cells read and write the files beside the notebook, `readline()` asks (all of it over plain HTTP too), and notebooks from Colab or Anaconda open as they are. Python notebooks have the same offline Pyodide as the Python IDE; the lab's extra packages install by themselves when a cell imports them, `%pip install seaborn …` works offline, `!pip install` (as in Colab) works the same, and other packages come from PyPI when the PC is online. Other `!` shell commands and missing modules get a hint. |
| **R** | ✅ Full | R 4.6 compiled to WebAssembly ([webR](https://docs.r-wasm.org/webr/latest/)) in the code IDE, with 300 packages on the lab server: the tidyverse, data.table, caret, randomForest, glmnet, arules, forecast, tm … They load by themselves when a program uses them. Plots of R and ggplot2 appear in the output, `readline()` and `scan()` ask there, an error names its line, `help(mean)` works, and programs read the CSV and Excel files a student opens. No windows (Shiny, plotly), no packages written in Java, and a function can call itself only about 500 times inside itself. |
| **Octave (MATLAB's language)** | ✅ Full, in two versions | GNU Octave 10 (about 14 MB compressed) or a small Octave 7 (6 MB), chosen above the program like the two Javas. Plots in 2D and 3D in a window of the lab, 19 packages (symbolic, control, signal, image, statistics, optim, communications, fuzzy logic, nnet, financial ...) from the lab server, a list of the variables, the `>>` prompt, errors at their line. Octave's own faults in the browser build (complex linear algebra, integrators, legends) are repaired by `tools/setup.py`. |
| **Prolog** | ✅ Full | SWI-Prolog 10 ([swipl-wasm](https://github.com/SWI-Prolog/npm-swipl-wasm)) in the code IDE: the `?-` prompt with `;`, queries from the program's comments as buttons, search tree, tracer, `clpfd`, DCG. |
| **Web programming** | ✅ Full | *Web Programming*: a site of several files with a live page, console and address bar; PHP 8.4 in WebAssembly with `mysqli`, PDO, sessions and uploads, a MySQL-compatible database with a viewer; jQuery and Bootstrap offline. The page runs in a frame of its own, apart from the lab. |
| **Git** | ✅ Built for FoCT | *Git Lab*: a terminal with real repositories ([just-git](https://github.com/blindmansion/just-git), [just-bash](https://github.com/vercel-labs/just-bash)), the history drawn as a graph, working folder / staging area / last commit side by side, the objects inside `.git`, a server for clone, push and pull in the browser, 14 guides and 6 exercises that check the work. `git fsck` of real Git accepts its repositories. |
| **SQL** | ✅ Full (light) | *SQL Lab*: SQLite 3.54 ([sql.js](https://github.com/sql-js/sql.js), 0.75 MB) and real PostgreSQL 18 ([PGlite](https://pglite.dev), about 5 MB compressed) in the browser. Joins, views, transactions, triggers, PL/pgSQL functions and procedures; MySQL-style `SHOW TABLES`/`DESC`/`USE`; sample company (EMP/DEPT), university and library databases; scripts saved as `.sql`, whole databases as `.sqlite`/`.pgdata.tar.gz`. |
| **MongoDB** | ✅ Light | *MongoDB Lab*: a mongosh-style shell over a MongoDB-compatible engine ([mingo](https://github.com/kofrasa/mingo); with the acorn parser about 0.1 MB compressed). CRUD, query/update operators, cursors and `it`, unique indexes and `explain()` (COLLSCAN vs IXSCAN), aggregation with `$lookup`, map-reduce, `$text` search, `$jsonSchema` validation, JSON/CSV import and export; sample college, shop and library databases. Data stays in the browser (IndexedDB) and can be saved to one file. No users, replication or sharding (there is no server). |
| **Operating systems** | ✅ Full | *OS Lab*: a real Linux (Alpine 3.24, 32-bit) running in the browser in the [v86](https://github.com/copy/v86) PC emulator (WebAssembly), with an editor beside the terminal. gcc 15, g++, tcc, Python 3.14 and bash, with flex, bison, nasm, binutils and gdb: `fork`/`exec`/`wait`, zombies and orphans, file system calls, pipes, System V shared memory and message queues, signals, pthreads with mutexes and semaphores, and Python threads and `multiprocessing`; `ps`, `top`, `htop`, `pstree`, `kill`, `ipcs`, `strace` and man pages. The editor's tabs are the files of Linux's home folder, both ways. The first start on a PC boots Linux (about 15 s) and keeps a snapshot in the browser; later starts take under a second. The emulated PC has one CPU (a race condition needs a little work between reading and writing to show), and gcc takes about 7 s per compile (tcc is instant). Linux fetches its files from the lab server as it first reads them: a first visit downloads about 35 MB. |
| **Linux administration** | ✅ Built for FoCT | *Linux Lab*: a Linux server of the student's own, `station1.example.com`, laid out like Red Hat Enterprise Linux 5/6 (Alpine 3.24 underneath: SysV `init` with runlevels, `/etc/rc.d`, `service`, `chkconfig`, `/etc/sysconfig/network-scripts`, and `rpm` with its database and a CD of packages to install), and a second machine, `client.example.com`, on the same network, both in v86 in the browser. Three terminals (root, a login prompt, the client). The 22 practicals of the Linux Administration course (23BCSI321R), each with a hint, a worked solution and **Check my work**, which looks at the machine itself: the users and their passwords, ACLs, the firewall seen from the client, an FTP upload, a DHCP lease, an autofs mount on the client, `dd` against the quota. Users and groups, password ageing, permissions and ACLs, cron and at, network aliases, iptables, vsftpd, NFS and autofs, DHCP, BIND, Apache, Samba, Postfix, ssh/scp/rsync, sudo, and partitions, RAID 1, LVM and quotas on a blank second disk, plus 13 more worked examples (filters, jobs, backups, kernel modules, inodes, system calls ...). The machine, disks included, is kept in the browser: it is as the student left it, and survives `reboot`. The first start on a PC takes about 35 s, later ones a few seconds (a kept machine or a reboot about 20 s). Not there: X, SELinux enforcement (its commands work on the setting), NIS, printing, `yum`. `tools/make_linuxlab.py` builds it. |
| **System software (system programming)** | ✅ Built for FoCT | *System Software Lab*: the system software / system programming lab on the OS Lab's Linux, with an editor, the terminal and 19 practicals, each with sample input, a hint, a worked solution and **Check my work**, which builds the student's program in the machine and runs it on inputs they have not seen, then compares what it prints with reference implementations (the layout of the tables is up to the student): a symbol table; Pass I and Pass II of a two-pass assembler for Dhamdhere's hypothetical machine (SYMTAB, LITTAB, POOLTAB, intermediate code, machine code); a two-pass macro processor (MNT, MDT, PNTAB, KPDTAB, APTAB); Beck's SIC assembler in two passes and in one; absolute, relocating and linking loaders; a lexical analyser; a lex and yacc calculator; x86 assembly with NASM; static and shared libraries; make; gdb; C preprocessor macros; a line editor. *Tools* work out the right answer for any input: both assemblers (SIC and SIC/XE with literals, BASE, EQU, ORG and control sections; Beck's COPY examples come out byte for byte as printed), the macro processor, the three loaders and a SIC/XE machine that runs a loaded program step by step with input and output devices. In an exam: tasks only, and files of the exam's own. Not there: device drivers (8086 and MASM: the 8086 Microprocessor Lab). |
| **Compiler design: lex & yacc** | ✅ Full | *Lex & Yacc* language in the code IDE: flex 2.5.4a (the last flex without a run-time m4) and Berkeley yacc, compiled from source to WebAssembly by each browser on first use (about 20 s, then cached), then Clang. Runs `yacc -d -v`, `lex`, `cc … -ll -ly` like Linux; old textbook code (implicit `int`, `int yyerror(char*)`, `#include "lex.yy.c"`) works; generated files and `y.output` are shown. |
| **Compiler design: tools** | ✅ Built for FoCT | *Compiler Design Tools*: FIRST/FOLLOW, LL(1) tables and traces, left recursion and left factoring; operator precedence (operator-grammar check and fix, LEADING/TRAILING, relations, precedence functions, traces); LR(0)/SLR/LALR/CLR item sets, GOTO graph, tables, conflicts and traces; regex → Thompson NFA → subset DFA → minimal DFA and the followpos method; three-address code, quadruples, triples, DAG. Results match the Dragon book's worked examples. Diagrams by Graphviz (viz.js, 0.5 MB compressed). |
| **Network simulation** | ✅ Built for FoCT | *FoCT NetSim*: PCs, laptops, servers, hubs, switches, routers; IPv4/masks/gateways/static routes; Ethernet MAC learning, ARP, ICMP `ping`/`tracert`, TTL, unreachable messages; animated packets, step mode and header inspector; example networks and a troubleshooting exercise; the packets saved as a `.pcap` file for the Packet Analyzer. (Packet Tracer and GNS3 cannot run in a browser.) |
| **Wireshark** | ✅ Analysis (no live capture) | *Packet Analyzer*: **Wireshark 4.6's own dissectors** compiled to WebAssembly ([Wiregasm](https://github.com/good-tools/wiregasm), 20 MB compressed, in a worker). Opens `.pcap`/`.pcapng` captures and shows them as Wireshark does: display filters checked and completed as you type, packet list with Wireshark's colours, protocol tree linked to the bytes, TCP reassembly and expert notes, *Follow stream* (TCP, UDP, HTTP), conversations, endpoints and HTTP objects, and *Save shown packets* as a new capture. Six example captures with questions (ARP and ping, DNS and HTTP, a TCP retransmission, DHCP, an FTP password in clear text, TLS 1.3), made by `tools/make_captures.py`. A browser cannot capture live traffic: that needs Wireshark on the PC. Captures come from files, the examples, or the Network Simulator (in an exam, the examples only when the teacher allows them). |
| **LTspice** | ❌ → SPICE substitute | LTspice is a Windows desktop program and cannot run in a browser. Instead, *SPICE Simulator*: **ngspice 45** compiled to WebAssembly ([EEcircuit-engine](https://github.com/eelab-dev/EEcircuit-engine)) with uPlot waveforms: `.tran`, `.ac` (Bode), `.dc`, `.op`. Netlists exported from LTspice (*View → SPICE Netlist*) are adjusted automatically (`SINE`, `Rser=`, one-value `.tran`, `.backanno`, library includes), and common parts (1N4148, 1N4007, Zeners, 2N2222, 2N3904, BC547, 2N7000, uA741, LM358, TL081, LTspice's 3-pin `opamp`) are built in. Not supported: `.asc` schematics and `.step`. |
| **Circuit simulator** | ✅ Full | [Falstad CircuitJS](https://www.falstad.com/circuit/) (3.4 MB): draw schematics and watch current flow live, analog and digital, ~380 example circuits; offline, its service worker and Dropbox import disabled. |
| **Digital design (Verilog)** | ✅ Full | Icarus Verilog 12 in WebAssembly in the code IDE, several files with a test bench, and a waveform viewer of its own. |
| **Computer organisation (MIPS, RISC-V)** | ✅ Built for FoCT | *Assembly lab*: the simulators MARS 4.5 and RARS compiled to JavaScript, stepping forwards and backwards, registers, memory, files, and views made for this lab: the datapath of each instruction and the five-stage pipeline with stalls and forwarding. |
| **8086 microprocessor** | ✅ Built for FoCT | *8086 Microprocessor Lab*: a simulated 8086 that shows what it does, for MASM / TASM programs (an assembler of its own: segments and `.MODEL`, macros, `PROC`, `DUP`, the listing with each line's address and machine code for the lab record, and messages that say what the 8086 cannot do and what to write instead). Run at any speed from one instruction a second to faster than a real 8086 (with the 8086's own clock counts), step, step over, **step back**, breakpoints. The registers and flags light up when they change, the next instruction is explained and the last one taken apart (effective and physical address, memory, ALU, flags), the stack, the variables (byte arrays as bars), a hex dump, the program's screen and keyboard (INT 21H, INT 10H text and mode 13H graphics, INT 16H), every I/O access, DEBUG's commands, and **Inside the 8086**: each instruction animated through the BIU and the EU. A **trainer kit** (hex keypad and display: EB, EW, ER, GO, SS, IB, OB) on the same machine, and the interfacing **boards**: two 8255s with LEDs and switches, a multiplexed 7-segment display, a stepper motor, traffic lights, a DAC with an oscilloscope, an ADC 0809 with knobs, a 4x4 keypad and a 16x2 LCD, plus the 8253 (OUT waveforms, a speaker), the 8259 (IR buttons), the 8279 and the 8251 (a terminal and the TxD waveform). A **DOS machine**: FreeDOS 1.3 in v86 with JWasm as MASM / TASM, LINK and ML, DEBUG, EDIT and EXE2BIN; the tabs are its C: drive, and its programs drive the same boards. 39 practicals (arithmetic, arrays and strings, code conversion, recursion, DOS and BIOS, interfacing), each with a start file, a hint, a worked solution and **Check my work**, which runs the program on data of its own and looks at memory, the screen or the boards. Not there: an 8087, single-stepping inside the DOS machine (v86 has no trap flag: the simulator steps the same program). |
| **IoT (Arduino, ESP32, Raspberry Pi)** | ✅ Built for FoCT | *IoT Lab*: programs run on emulated boards wired to parts that respond, all in the browser. An **Arduino Uno** (its ATmega328P cycle by cycle in [avr8js](https://github.com/wokwi/avr8js); sketches compiled by the real avr-gcc 7.3 in WebAssembly with the Arduino core and libraries, so the chip's registers and timers work, and the `.hex` can go to a real Uno), an **ESP32** (Arduino sketches compiled by the lab's Clang with an ESP32 core of the lab's own: Wi-Fi, HTTPClient, WebServer, PubSubClient, ThingSpeak, ESP32Servo, Preferences), a **Raspberry Pi 4** (Python in Pyodide with gpiozero, RPi.GPIO, smbus2, spidev, adafruit_dht, requests, paho-mqtt, Flask, RPLCD and threads) and a **Raspberry Pi Pico** (the real MicroPython 1.29 firmware on [rp2040js](https://github.com/wokwi/rp2040js)). 34 parts, wired by choosing pins: LEDs, RGB LED, buttons, switch, potentiometer, joystick, LDR, LM35, DHT11/DHT22, HC-SR04, PIR, MQ-2, soil, IR obstacle / flame / sound / tilt / touch sensors, buzzer, servo, DC and stepper motors, relay, 4x4 keypad, 7-segment and 4-digit displays, 74HC595, 16x2 LCDs (parallel and I2C), SSD1306 OLED, DS3231/DS1307 RTC, MPU6050, BMP180, RC522 RFID with MIFARE cards, an IR receiver with a remote, an ESP-01 with AT commands, an HC-05 and a second Uno to talk to; the chips answer at register level. Serial Monitor and Plotter, the pins and the I2C bus. **The lab cloud** stands in for the internet: ThingSpeak-style channels with charts, an MQTT broker and a dashboard, on the lab server for the whole lab (real devices on the LAN can use it too) or in the browser without one. 85 experiments and 47 practicals, each with a start file, a hint, a worked solution and **Check my work**, which runs the student's program on the practical's circuit faster than real time, presses its buttons, turns its knobs, taps its cards and reads the pins, the displays and what it prints. In an exam: tasks only, and files of the exam's own with their circuits. The ESP32 and the Pi need Edge or Chrome (WebAssembly JSPI). |
| **Blockchain (Solidity)** | ✅ Built for FoCT | *Blockchain Lab*: the Solidity compiler 0.8.39 and OpenZeppelin's contracts on an Ethereum chain written for this lab (Cancun rules; 44 test transactions give the same gas, results and events as @ethereumjs/vm). Deploy and call with forms, a debugger, and pictures: linked blocks that break when one is changed, the calls of a transaction, mining and the Merkle tree, a network with forks and a 51 % attack. |
| **Quantum circuits** | ✅ Built for FoCT | *Quantum Circuits*: a drawing and an OpenQASM 2/3 program that are always the same circuit; shots and exact chances, state, Bloch spheres, matrix, up to 20 qubits. Agrees with Qiskit 2.6 on 122 random circuits; exports Qiskit programs. |
| **Office suite** | ✅ (heavier) | ONLYOFFICE editors compiled for the browser ([ranuts/document](https://github.com/ranuts/document)): Word/Excel/PowerPoint `.docx/.xlsx/.pptx`; opens the older `.doc/.xls/.ppt` (without their macros), OpenDocument, CSV and text files, saves PDF, CSV and text files too, and prints. English UI, open fonts metric-compatible with Arial, Times New Roman, Courier New, Calibri and Cambria. Works in Edge, Chrome and Firefox. New files use Calibri, and new documents are A4 with 2.54 cm margins; the original build swapped Calibri for the Chinese font DengXian, which Windows outside China lacks. The original build reported every document opened to 360's servers (which editor, the file type, load times and a browser ID; not the contents or file names) and fetched missing fonts from there; setup switches both off, so Office talks only to the lab server. Equations, emoji and Indian scripts (Assamese, Bengali, Hindi ...) are drawn by the browser and come out in PDFs and printouts too, where they are shapes: they cannot be searched or copied there. The font list has the fonts that the PC has. On PCs set to Indian time, sheets read 05/08/2026 as 5 August, write 12,34,567 and offer the Rupee. Needs 4 GB+ RAM on the PC. |
| **Diagrams (draw.io)** | ✅ Full | Self-hosted draw.io 33.0, offline, with 154 ready-made templates (not in exams); cloud storage disabled; saves/exports to the student's PC. |

**Student files are never stored on the server.** Every app saves to and opens from the
student's own computer (download, or the browser's "Save as" picker in secure mode). The one exception
is an exam with sign-in (see [Exam mode](#exam-mode)): the students' exam work is then sent to the
server for the teacher.

Unsaved work is kept in the browser on that PC, so a reload, a crash or a power cut loses a few seconds
at most, and the home page has a *Clear my lab data* button for shared PCs:
* Code and the other labs' files are drafts that come back when the lab is opened, notebooks save
  themselves every 15 seconds.
* **Office** makes a copy of the open file, a finished `.docx`, `.xlsx` or `.pptx`, 5 to 15 seconds after a
  change (a file of 30 MB once a minute), and offers it on its start page (*Go on where you stopped*) for a
  week or until the file is saved.
* **draw.io** keeps a new diagram, or one from the PC, a second after each change, and opens it again.
* Where the browser only downloads files (Firefox, and all of them over plain HTTP), Office and draw.io keep a
  saved file for an hour as well, in case the browser held the download back.

## Online version

**[priyoraj.github.io/foct-virtual-labs](https://priyoraj.github.io/foct-virtual-labs/)** has all the
labs: C, C++, Java, Python, Jupyter, R, Octave (both versions), Prolog, Web Programming, Git, SQL, MongoDB,
the OS Lab, the Linux Lab, the System Software Lab, Lex & Yacc, the Compiler Design Tools, the Network
Simulator, the Packet Analyzer, the SPICE and circuit simulators, Verilog, the 8086 Microprocessor Lab,
MIPS and RISC-V, the IoT Lab (its cloud then lives in the browser), the Blockchain Lab, Quantum Circuits,
Office and draw.io. Exam mode and the teacher's pages (Python packages, examples, lab servers) are left
out: they need the lab server.

* **Full Java 21** needs a cross-origin isolated page, which GitHub Pages does not offer. In the online version a
  small service worker (`tools/demo/isolate.js`) sees to that. Phones, tablets and browsers without
  service workers run Java in basic mode.
* **Size:** GitHub Pages publishes at most 1 GB. Each build shows the size on its page on GitHub, under
  *Annotations*, with a warning when little room is left. A build that is too big is not published: the one
  that is online stays. To save room, the Linux machines' files and the biggest program files
  (of the C compiler, Java, R, Octave, PHP, Solidity, Office, the Packet Analyzer and others) are stored
  compressed, and the browser unpacks them; draw.io comes without its source code, and Python without its
  packages' test suites. The lab's Python packages are all there but psycopg, as a browser cannot connect to PostgreSQL. rateslib, whose licence does not allow
  others to publish it, comes from Pyodide's own server when a program imports it. R's packages come
  from the server of R for browsers ([repo.r-wasm.org](https://repo.r-wasm.org)), which has about 24,000.
* **Traffic:** GitHub Pages is meant for up to 100 GB a month, and the first start of full Java, for
  example, is a download of about 50 MB. For daily classes, set up a lab server.

The [Online version workflow](.github/workflows/demo.yml) builds it with `tools/make_demo.py` and
publishes it after every change to `main`. It needs GitHub Pages switched on once:
*Settings → Pages → Build and deployment → Source: **GitHub Actions***. To build it on your own PC:

```
python tools/make_demo.py --setup --base /foct-virtual-labs/ --out _site
```

`--setup` downloads the runtimes it needs, and `--base` is the path the site is published at.
`web/` itself is not changed. The build compresses with the `zstd` program (`sudo apt install zstd` on
Linux) or, on Windows 11, with Windows' own `tar`.

## Why it is light on the server

The server only **sends files**. Compiling and running happen inside each student's browser
(WebAssembly), so one ordinary PC can serve a whole lab: no per-student CPU or memory, no
sandboxing worries, no containers. The browser caches the runtimes after the first visit.

After the first visit, opening a lab asks the server only for its pages and FoCT's own small
files. Runtime files are fetched again only after `tools/setup.py` installs a new version.

For a 90-PC lab, put the server on a wired gigabit port of the lab's main switch, not Wi-Fi. On a
PC's first visit a lab downloads up to 50 MB (C 29 MB, C++ 39 MB, Python 21 MB, Jupyter 49 MB,
R 15 MB, Office 19 MB, draw.io 8 MB; R's packages come when a program first uses them, ggplot2 9 MB and
the whole tidyverse 56 MB). If 90 PCs open Jupyter for the first time together, this takes about 40 seconds on
gigabit. In a test, the server sent 90 simultaneous clients about 885 MB/s, so the network is the
limit, not the server.

### 500 PCs

Measured with `tools/loadtest.py` on an Intel i5 laptop. The server and the simulated PCs ran on the
same machine, so these numbers show what the server software can do, not the network:

| Test (500 PCs at the same moment) | Result |
|---|---|
| Open the C lab, empty caches (44 files, 14.4 GB in all) | all done in 38 s, no errors |
| Open the C lab, already cached (22,000 "not modified" replies) | 13 s, no errors |
| Open the home page, empty caches | 10 s, no errors |
| An exam for 3 minutes: 500 exam helpers checking in every 3 s, students polling every 8 s and sending work every minute (40,000 requests) | no errors; median reply 6 to 11 ms, 99% under 0.7 s; all 500 signed in |
| Similarity check of 500 students (C and Python) | 31 s; the report opens in under a second |

Office and draw.io, with the files that save themselves (December 2026, on a laptop with a Ryzen Z1):

| Test (500 PCs at the same moment) | Result |
|---|---|
| Open Office, empty caches (59 files, 9.5 GB in all) | all done in 13 s, no errors; already cached: 6 s |
| Open draw.io, empty caches (17 files, 3.8 GB in all) | 5 s, no errors |
| An exam in which every PC has an unsaved Word file (most 40 KB, some 500 KB, every tenth 3 MB) and a diagram and sends both every minute, while the teacher downloads the submissions again and again (28,000 requests) | no errors; median reply 2 to 3 ms, 99% under 50 ms; the server used 97 MB of memory and about one processor core |
| The teacher collects | all 1,000 newest files there after 8 s, each compared byte for byte |
| The power fails: all 500 students sign in again within 10 seconds | everybody has all files back, unchanged |
| The same exam on two linked servers | no errors; both servers have all files |
| Similarity check of 500 Word files (about 800 words each) | 6 s |

What made 500 work:
* Windows queues only about 200 incoming connections; the server now asks for 4096, so a lab
  opening together waits instead of being refused.
* Exam state is written to disk in the background at most twice a second, instead of on every
  check-in. Before, the same exam test took median replies of 9 to 20 seconds, too slow for the
  safeguards.
* Each PC's exam helper is found directly, file lookups are cached for 2 seconds, and the report shows pairs 300 at a time.

The network decides the rest. One gigabit link carries about 110 MB/s, so 500 PCs opening the C
lab with empty caches (29 MB each) need about 2 minutes, and Jupyter (49 MB) about 4. **In an exam
every PC fetches its lab's files from the server once at the start, cached or not**, because that
is how the server enforces the exam's rules. For 500 PCs:
* Best: one server per lab room (about 100 PCs each), each wired to that room's switch, joined into
  a [lab cluster](#several-lab-servers-a-lab-cluster): one exam then runs on all of them, every
  student's work is kept on two servers or more, PCs beyond a server's share go to the one with the
  most room, and when a server stops its students carry on with another one.
* Or one server with a 10 Gb/s link, on a switch whose uplinks are 10 Gb/s too.
* Let students sign in over a few minutes rather than all in the same second.

Test your own network before the first big exam:
`python tools/loadtest.py lab --pcs 500 --lab c --server http://<server>:8080` from a PC in the lab,
and `python tools/loadtest.py exam --pcs 500` on the server PC (it refuses to run during an exam). With
`--work office` the students have unsaved Office files and diagrams, the teacher collects them, and
after a power cut all sign in again.

## Requirements

* **Server:** any Windows/Linux/macOS PC on the lab network with **Python 3.8+**. The lab itself
  (`web/`) takes about 2.2 GB. Internet is needed **once** for `tools/setup.py` (about 1.6 GB of
  downloads, cached in `.downloads/` and `.build/`, about 1.7 GB; delete those two folders after
  setup if disk space is short). Afterwards the lab runs fully offline.
* **Student PCs:** a current **Chrome or Edge**, or **Firefox** (see [Firefox](#firefox)). 4 GB
  RAM minimum, 8 GB recommended for Office and Java.

## Install and start

```bat
git clone https://github.com/Priyoraj/foct-virtual-labs.git
cd foct-virtual-labs
start-server.bat
```

The repository holds only the FoCT Virtual Labs code. On first start, `start-server.bat` runs
`python tools/setup.py`, which downloads and unpacks every third-party runtime into `web/`. Then
the window prints the addresses for students, e.g.

```
 On the lab LAN   :  http://<this-PC's-IP>:8080/
```

Linux/macOS: `./start-server.sh`. Options: `python server/serve.py --port 80 --https --https-port 443`.

**Firewall:** allow Python when Windows asks, or run `server\allow-firewall.bat` as administrator
(opens TCP 8080/8443 on private/domain networks, and 1883 for the IoT Lab's MQTT broker, which real devices on the
LAN may use; `--mqtt-port 0` leaves the broker off). To try the labs on one PC only, start the server with
`--host 127.0.0.1`: the labs and the broker then answer on that PC alone.

**Updating:** run `git pull` in the project folder and start the server again. When an update brings a new
version of a runtime, or a new lab, the server window says so and shows the command to run once, with
internet, such as `python tools/setup.py --only webr,rpackages,compress`.

**Run at boot (Windows):** Task Scheduler → *Create task* → trigger *At startup* → action
`start-server.bat` (start in the project folder).

## Secure mode (recommended)

Plain `http://` works for everything above, but browsers only enable some features on secure
pages. Start the server with `--https`: it creates a **lab certificate authority** in
`server/certs/` and serves `https://<server>:8443/`. Install the public CA certificate
(`http://<server>:8080/foct-lab-ca.crt`) on each PC once, by hand, with
`certutil -addstore -f Root foct-lab-ca.crt`, or by Group Policy. Bake it into the lab image if
labs are re-imaged for exams. Secure mode adds the full Java 21 runtime, file access and `input()`
in Python notebooks, and direct save-back to files.

**Files saved over plain HTTP.** Current Chrome and Edge hold back every file a page saves from an
address without HTTPS, as an "insecure download", until the student opens the browser's download
list and chooses *Keep*. The labs say so when it happens, and exam work reaches the teacher all the
same. Secure mode ends this. So does a browser policy on the lab PCs that treats the lab server's
address as secure; it also brings everything else secure mode adds, without a certificate, but the
connection stays unencrypted, so use it for the lab server's address only. From an elevated command
prompt on each PC, with the server's own address and port:

```bat
reg add "HKLM\SOFTWARE\Policies\Google\Chrome\OverrideSecurityRestrictionsOnInsecureOrigin" /v 1 /t REG_SZ /d "http://192.168.1.10:8080" /f
reg add "HKLM\SOFTWARE\Policies\Microsoft\Edge\OverrideSecurityRestrictionsOnInsecureOrigin" /v 1 /t REG_SZ /d "http://192.168.1.10:8080" /f
```

Restart the browser; `chrome://policy` and `edge://policy` list it. More servers get `/v 2`, `/v 3`
and so on. Deleting the values undoes it.

The CA is **name-constrained** to private IP ranges and local host names, so a leaked key cannot
impersonate public websites. Keep `server/certs/foct-lab-ca.key` on the server only. If the
university has a real certificate (e.g. for `vlabs.adtu.in`), use
`--cert fullchain.pem --key privkey.pem` instead.

## Firefox

Every lab runs in Firefox too (tested with Firefox 157), Office included. The differences:

* **Saving** always goes to the Downloads folder. Firefox has no "Save as" picker for web pages.
* **Exam mode** works the same: copy, paste and dragging are blocked, the watermark shows, and
  sign-in, collecting work and all the server's safeguards apply. Collecting Jupyter notebooks
  needs Firefox 126 or newer.
* Firefox's own developer-tools keys are blocked too: Ctrl+Shift+K, E, M and Z, and Shift+F5, F7
  and F9. In text boxes and code editors, Ctrl+Shift+K and Ctrl+Shift+Z keep their editing
  meaning.
* Two things Firefox cannot do. Shift+right-click always opens Firefox's own menu, and there is no
  second-screen check.
* For exams that need every safeguard, tick **Only Microsoft Edge or Google Chrome can take the
  exam** on the control page. Firefox then shows "Use Microsoft Edge or Google Chrome", and the
  server refuses its sign-in and lab files. The server tells browsers apart by the name they
  send, which a determined student can change.
* With the exam helper, the exam runs in the helper's Edge window anyway.
* The IoT Lab's **ESP32 and Raspberry Pi** wait inside the program (for `delay()`, Wi-Fi or `time.sleep()`) with
  WebAssembly JSPI. A browser without it says so for those two boards; the Uno and the Pico need nothing special.

## Adding R packages

The packages are listed in `tools/r-packages.txt`, by subject. To add one, write its name on a line there
and run this on the server PC, with internet:

```
python tools/setup.py --only rpackages,compress
```

Setup fetches it with all the packages it needs, from the server of R for browsers
([repo.r-wasm.org](https://repo.r-wasm.org)). That server has about 24,000 packages; setup says so when
it does not have one. Students then write `library(...)`: there is nothing to install on their PCs, and
`install.packages("...")` in a program is answered with that advice.

## Adding Python packages while the labs run

When a class or an exam needs a package the lab does not have, add it on the server PC, and every
student can import it straight away.

1. On the server PC, open `http://localhost:8080/__packages` (or *Python packages →* on the exam
   control page).
2. Type the name used with `pip install` (`faker`, or `pip install faker pyjokes`) and press **Add**.
   The server downloads it from PyPI with the packages it needs, and shows what students write:
   `import faker`.
3. Students just import it. The Python IDE and Jupyter install it by themselves at the next run or
   cell, also in pages that were already open and during an exam: no reload, and no internet on the
   students' PCs. In Jupyter, `%pip install faker` works too, offline.

* **No internet on the server PC:** on another PC, download the package's file ending in
  `-none-any.whl` from its page on pypi.org (*Download files*), with the files of the packages it
  needs, and drop them on the page.
* **Only pure-Python packages** can be added. Packages with compiled code run in a browser only when
  Pyodide includes them, and all of those (NumPy, pandas, SciPy, scikit-learn, Matplotlib, OpenCV …)
  are in the lab already: the page says so and names the import (`sklearn`, `cv2`).
* **Removing** a package stops new installs. A page that has already imported it keeps it until it
  is reloaded.
* The packages are kept in `packages/` next to `web/`, so running setup again does not lose them:
  the server puts them back into the lab's lists when it starts, and every minute.

**Several lab servers:** on each server's *Lab servers* page (or its packages page: it is the same
list), list the other servers (`192.168.1.11:8080, 192.168.1.12:8080`). The list may include the server's own address, which is
skipped, so the same list can go on every server. A package added or removed on one server is copied
to the others within seconds (each server tells the others), and every minute anyway. So only one
server needs internet, and a server that was off catches up when it starts. The newest change to a
package wins, so keep the servers' clocks right. A server copies only from the servers in its list.

## Examples written with AI

Each lab has its own examples. A teacher can add more, written by an AI, without touching the code:
they appear in the lab's examples menu under **From your teacher**, on every PC.

1. On the server PC, open `http://localhost:8080/__examples` (or *Examples →* on the exam control
   page). Choose the lab, say what the examples should show (`stack and queue using arrays`), how
   many and for which level.
2. Get them written, one of two ways:
   * **Any AI chat, free:** press **Copy the prompt** and paste it into Gemini, ChatGPT, Copilot,
     Claude or any other AI chat, on any PC. The prompt says what the lab can run (for C: clang to
     WebAssembly, no `conio.h` or `fork`; for SQL: the sample databases' tables; for NetSim: its
     network format …) and exactly how to answer. Copy the whole reply and paste it on the page.
   * **Gemini from the server PC:** create a free API key at
     [aistudio.google.com/apikey](https://aistudio.google.com/apikey), save it on the page once, and
     press **Write them with Gemini**. The server PC needs internet; the key stays on it
     (`examples/gemini.json`, or the `GEMINI_API_KEY` environment variable) and never reaches the
     students' PCs. The model is Google's newest Flash by default; the page lists the models the key
     can use.
3. The page reads the examples and checks them for the lab: a Java class renamed to `Main`, a
   NetSim network with its ports checked and its devices laid out, a SPICE netlist ended with
   `.end`, warnings for things the lab does not have. **Try in the lab** opens an example on the
   server PC only; **Add** gives it to everyone (pages already open show it after a reload).

Examples can be added to all labs with programs, scripts or files: every language of the code IDE, the Web
Programming, Git, SQL, MongoDB, OS, Linux, System Software, SPICE, 8086, MIPS and RISC-V, IoT (each example
with its board and its circuit), Blockchain and Quantum labs, the network simulator, the compiler design
tools (grammars, operator grammars, regular expressions, intermediate code) and Jupyter (notebooks in
Python or R, in an **Examples** folder). The circuit simulator,
draw.io, the Packet Analyzer and Office keep only their own examples: an AI cannot reliably write
their files.

**From your lab manual.** Upload the manual (PDF or Word `.docx`) on the same page. The server reads
it, standard library only, and lists its experiments (*Experiment 3*, *Program 5*, *Aim:* …) with
the programs printed in them, their indentation kept. Tick experiments, then either:

* **Use the manual's programs as they are.** Turbo C habits that a modern compiler refuses
  (`conio.h`, `clrscr()`, `getch()`, `void main()`, `iostream.h`) are fixed and listed (programs with
  `graphics.h` stay as they are: the lab runs them); Oracle SQL is pointed out.
* **Have the AI write one example for each experiment** (at most 10 per prompt), with the manual's
  aims, and optionally its programs, to rewrite so that they run in the lab.

A scanned PDF has pictures of pages and no text. Gemini reads such a PDF itself (choose which
experiments); with another AI chat, attach the PDF to the chat together with the prompt. An old
`.doc` file must be saved as `.docx` or PDF first. The newest 8 manuals stay on the server PC.

* **AI makes mistakes.** The page checks the form of each example, not whether it is right: try
  each one before your students see it. Keep students' names and other personal details out of the
  topics, because they go to the AI service (Google may use what free keys send to improve its
  products).
* **Free Gemini keys** allow a limited number of requests a day; each request writes all the
  examples asked for. When the limit is reached the page says so: wait, choose a *Flash-Lite*
  model, or use the copy-and-paste way.
* **Several lab servers** share their examples like their Python packages, with the same list of
  other servers. **Download yours (.json)** and **Add from a file** copy them by hand.
* The examples, the manuals and the key are kept in `examples/` next to `web/`, so running setup
  again does not lose them.

### Hiding examples, in any class

The teacher decides which examples students see, at any time, not only in exams. On the examples
page:

* **Hide all examples now** (at the top) hides every example in every lab at once, the labs' own
  included. **Show the examples again** brings them back.
* **Examples in the labs** has a switch per lab: off hides all of that lab's examples, its own and
  yours. This includes the circuit simulator's ready-made circuits, draw.io's templates and the
  Packet Analyzer's sample captures.
* **Choose…** opens a lab's list. Untick any single example to hide it, one of the lab's own or one
  of yours; tick it to show it again. Yours can also be renamed or **deleted**; hiding keeps one for
  later.

A change reaches the students' PCs within about 10 seconds, pages that are already open included,
because every page reads the teacher's choices along with exam mode's state. A hidden example is
not only out of the menu: the server sends the students' PCs the lab's example files with it cut
out, and stops listing it, so it is not in the page source either. The server PC itself still gets
everything (its pages hide the same examples), for preparing a class. Several lab servers share
these choices too. Exam mode hides every example whatever is chosen here.

## Several lab servers (a lab cluster)

Two or more lab servers can work as one. Each runs FoCT Virtual Labs as usual (one per lab room is
best, wired to that room's switch). On each server PC, open **http://localhost:8080/__cluster**:

1. List the lab's other servers (`192.168.1.11:8080, 192.168.1.12:8080`). The same list shares the
   Python packages and the teachers' examples.
2. Press **Make a new key** on one server, **Copy** it, and **Use this key** on the others. Every
   message between servers is signed with it (HMAC-SHA256, with the time), so a student's PC cannot
   pose as a server. It is kept in `server/cluster.json`, which is not in git.
3. Allow the servers through each other's firewall (`server\allow-firewall.bat` on each), and keep
   their clocks right: the servers accept each other's messages only within 5 minutes, and the newest
   change wins.

The page then shows every server: up or not, whether it runs the same version of the labs (a hash of
FoCT's own files and the runtimes' versions), its PCs and traffic, its clock, and its exam.

**Exams.** Starting, changing or ending an exam, adding time, a message, *Collect work now*, or
locking a student, on any server, happens on all of them. Students sign in on any server, and all
of them know the student at once. Every file a student sends is kept on at least two servers before
the student's page hears "sent". Every 15 seconds each server compares the exam with each other one
and fetches what it misses, so a server that was off catches up within seconds of starting.
**Download submissions** on any server has everyone's work, and the control page lists every
student with the server their PC uses. Incident counts add up across servers.

**When a server stops** (a power cut, a cable), nothing needs doing. Its pages notice within about
20 seconds and move, with their work, to the server that has the most room:
* In an exam the page moves after a 5-second notice and carries on there, still signed in: the
  server it arrives at checks the sign-in's signature, which any server of the cluster can, and lets
  the PC in at once. The drafts in the browser go along, so work not yet sent is not lost. The exam
  helper follows the page to the same server within seconds and keeps the exam window (it opens it
  again there only if the page has not got there).
* In a class the page says so and moves after a 30-second countdown in the labs whose work all
  lives in the browser (the code labs, SQL, MongoDB, SPICE, NetSim, the compiler tools and IoT). The
  OS, Linux, System Software and 8086 Labs, Jupyter, draw.io and the Office suite ask first, because what
  runs in them starts again on the other server. Drafts and tabs, Jupyter notebooks, unsaved Office
  files and diagrams, MongoDB databases and the 8086 DOS drive go along; the Linux Lab's machine does not.
* A student who reloads a page whose server has stopped gets the browser's error page: they open
  another server's address, and in an exam the page offers *Continue as <name>*, with their work.

The page moves instead of sending its requests to another server because browsers do not allow
the second: a page of one lab server may not fetch from another one (Local Network Access in Chrome
and Edge), and each address has its own browser storage. Moving is a navigation, which they allow:
the work goes in a form to the other server, whose page puts it into that address's storage and
opens the same lab. The server stores nothing of it.

**Spreading PCs.** A server's real load is a PC opening a lab for the first time (up to 50 MB),
and every PC again at the start of an exam; after that a PC costs it almost nothing. So PCs are
spread when they arrive and then stay where their work is: when a server has as many PCs as it
takes (100 by default, set on the page), a browser that has not used it before goes to the server
with the most room, and keeps going there. Moving a PC that already works with a server would only
make the other server send the whole lab again.

**Switching a server off** during a class or an exam: press **Move PCs off this server** first. Its
pages move to the others (exam pages after a short notice, class pages after a countdown), exam
helpers follow, and new PCs go elsewhere. **Take PCs again** when it is back.

**The IoT Lab's cloud** is shared too: the first server that is up numbers the channels and their
entries and every server keeps them all, and MQTT messages published on any server, by a page or a
device on its broker, reach the subscribers of every server.

To try it on one PC: `python server\serve.py --port 8091 --data D:\try\a` and
`python server\serve.py --port 8092 --data D:\try\b` (`--data` keeps a server's exam, submissions,
cluster settings, IoT cloud and examples apart); open the student pages at the PC's network address,
not `localhost`.

## Exam mode

On the server PC, open **http://localhost:8080/__exam/control**. The server window prints this
address. The page works only on the server PC.

Type the exam title and press **Start exam mode**. Within about 10 seconds every open lab page,
including Jupyter, Office and draw.io:

* **turns off copy, cut and paste**: keyboard shortcuts, right-click and editor menus, and the
  browser's clipboard API;
* **blocks dragging** text or files into the page;
* **shows an exam watermark**: a red frame and a diagonal mark with the exam title, the PC's
  network address and the time. It also appears in screenshots and printouts.

**End exam mode** turns it off the same way. Exam mode stays on if the server restarts; the
state is kept in `server/exam-state.json`.

### Sign-in and collecting the students' work

Leave **Students sign in with their name and enrolment no.** ticked when you start the exam. Each
student then types their name and enrolment number once, on whichever lab page they open first.
The page shows a bar with their name and a **Submit files** button, and their work reaches the
server PC by itself:

* **Lab work changed during the exam**: the files of every lab with an editor, NetSim's network, the Git
  Lab's folders and a report of what was done there, the Blockchain Lab's list of transactions, and Jupyter
  notebooks (which save themselves every 15 seconds). It is sent at most once a minute, and at once when
  you collect. Drafts left on the PC from earlier classes are not taken.
* **The System Software Lab**: the student starts the exam with files of the exam's own (their practice files are put
  aside, and come back when the exam ends), without hints, checks, worked solutions or tools. Each file arrives as
  `System Software/<name>`.
* **The 8086 Lab**: the same: files of the exam's own (each tab arrives as `8086 Lab/<name>`), the tasks without
  hints, checks or worked solutions. Work done in the DOS machine's EDIT is in the tabs too.
* **The IoT Lab**: the same: files of the exam's own (each tab arrives as `IoT Lab/<name>`, and the circuits of those
  files as `IoT Lab/circuits.json`), the practicals' tasks without hints, checks, worked solutions or experiments. The
  lab cloud is open only to PCs taking an exam that has the IoT Lab.
* **The Linux Lab**: each student gets a new machine for the exam, without hints, checks or worked
  solutions. Their written answers (`Linux Lab/answers.txt`), a report of the machine
  (`machine-report.txt`: users and groups, password ageing, network, disks, RAID and LVM, services,
  firewall, cron, exports and the commands each user typed, refreshed every minute) and the text of
  the three terminals (`terminal-*.txt`) arrive like the other labs' work. The similarity check compares
  the answers only.
* **Files that are open in Office and draw.io and not saved yet**: the copies described at the top, as
  `Office/<name>.docx` (`.xlsx`, `.pptx`) and `Diagrams/<name>.drawio`, also at most once a minute and when you
  collect.
* **Every file the student saves or downloads** from a lab, including Office documents, draw.io
  diagrams and circuits.
* **Files the student hands in with Submit files**, for example from their Downloads folder.

**Several questions:** students write each answer in a tab of its own: **+** above the editor (or
Alt+N), named after the question, such as `q2.c`. This works in every lab with an editor. Each tab arrives as its own file (`C/q1.c`, `C/q2.c`, `SQL/q2.sql`,
`OS Lab/q3.c` ...), and the tabs come back as tabs when a student signs in again. **Run** runs the
open tab; in C, C++ and Java each tab can have its own `main`. In Jupyter: one notebook with a
heading cell per question. Putting the file names in the question paper ("save Q2 as q2.c") makes
marking easier.

**Download submissions (.zip)** on the control page first asks every PC for its latest work
(a few seconds). It then saves `<Exam title>.zip` to your Downloads folder:

```
<Exam title>/
  roster.csv                          name, enrolment no., PC, sign-in time, last work received
  <Name>_<Enrolment no.>/
    _student.txt
    C/q1.c, C/q2.c, SQL/q3.sql, Jupyter/<notebook>.ipynb ...   lab work, one file per tab
    Office/..., Diagrams/...          files that were open and not saved
    Saved files/...                   files the student saved or downloaded
    Submitted files/...               files handed in with Submit files
    Earlier work until 12.47/...      what was received before the student signed in again
```

* **Collect work and end exam** does a final collection and then ends exam mode.
* The last exam's submissions stay downloadable after the exam.
* On the server PC the same folders are kept in `submissions/<Exam title>/`.
* Only the latest version of each file is kept. While you have a student's file open in Word on the server PC,
  Windows does not let it be replaced: the newer version is then stored beside it, as `<name> (newer).docx`,
  and takes its place after you close it.
* If the same enrolment number signs in on a second PC, that PC gets its own folder, so nothing is overwritten, and the roster marks it "2 PCs".
* **Signing in again on the same PC** (after a restart or a power cut, say, when the exam browser
  starts without the student's drafts):
  * Everything received from that student so far first moves to `Earlier work until <time>/` in
    their folder, so nothing they sent is ever replaced. The control page notes it, under the
    student's details.
  * Their lab work goes back into the labs: every lab with an editor, NetSim, the Linux Lab and the Git Lab,
    each lab only if it has nothing in that browser, so newer work there is never
    replaced. The student sees "Welcome back ... Your earlier work is back in: C, Java". Unsaved files of
    Office (up to 10 MB each) and draw.io come back in the same way.
  * Jupyter notebooks and saved or handed-in files stay in that folder; the student does not get
    them back.
  * Anything typed in the last minute before the power went off had not reached the server yet.

Limits:

* Uploads are accepted only from signed-in students of the running exam, plus 2 minutes after it ends.
* Each student can send up to 50 MB per file and 300 MB in total.
* Program files (`.exe`, `.bat`, `.ps1`, `.msi`, ...) are refused.

How it works:

* The server adds `web/assets/js/exam.js` to every page it sends.
* The script checks `/__exam` every 8 seconds.
* Its listeners run before any editor sees the event.
* All labs share one browser storage, so whichever page is open can send every lab's drafts.
* The server code is in `server/exam_mode.py`.

Only the server PC can switch exam mode, see the roster or download submissions, and other web
sites cannot do it through the administrator's browser.

### Safeguards

Choose them on the control page before you start. The tick-boxes are under **Safeguards**; most
are on by default.

**Enforced by the server itself.** Developer tools on a student PC cannot change these:

* **Labs allowed in this exam.** Other labs show "This lab is not part of the exam", their files
  are refused, and the home page greys them out.
* **Sign-in gate.** With sign-in, the server gives the labs only to PCs that are signed in, not
  locked, and checking in every few seconds. A PC whose exam script is blocked or switched off
  gets no labs after about 45 seconds.
* **Exam PIN.** Students must type a 4-digit PIN that the control page shows for the board.
* **Only these PCs may sign in.** A list of addresses, ranges or subnets.
* **Time limit.** A countdown shows in each student's bar, with warnings at 10 minutes and
  1 minute. When it reaches zero, every PC sends its work and the labs lock. **+10 minutes**
  reopens them.
* **Only Microsoft Edge or Google Chrome** (optional). Other browsers, such as Firefox, are asked
  to use one of them and get no sign-in and no lab files. See [Firefox](#firefox).
* **Your actions.** Lock or let back in a single student, and send a message to every screen.

**In every exam page.** These are reported to you:

* No examples in any lab, always: neither the labs' own nor the ones you added. The server sends
  the labs' example files empty and leaves out the teacher's examples, Jupyter's welcome notebooks, the circuit
  simulator's ready-made circuits, draw.io's templates and the Packet Analyzer's sample captures (the option
  *Let the Packet Analyzer open its sample captures* keeps those for a Packet Analyzer exam); the
  pages hide their examples menus.
* No opening files from the PC or a pen drive (Open buttons, Office's "Open a file", Jupyter
  upload, file pickers). *Submit files* still works. What the browser itself keeps from before the exam
  stays closed too: Office's copies, and draw.io's diagrams, libraries, scratchpad and drafts.
* No browser right-click menu, developer-tools keys (F12, Ctrl+Shift+I/J/C), view source (Ctrl+U)
  or printing (Ctrl+P, and printouts come out blank).
* Leaving the exam window (another program, browser tab or window) is noted with its length.
  Moving between lab tabs is not counted. Optionally the student is warned, and the exam pauses
  after N times until you let them back in.
* Require full screen (optional): leaving it pauses the exam on that PC until the student
  returns.
* Text that appears 200+ characters at once in a code editor is noted. Paste is blocked, so
  such text was injected or typed by a tool.
* A second screen is noted, in secure (HTTPS) mode only; browsers offer this check only on
  secure pages, and Firefox not at all.

**Tamper detection and lock.**

* Every 3 seconds each page checks itself:
  * Are developer tools open? A `debugger` statement pauses only while they are, and the pause
    can be measured.
  * Do the copy, paste and drop guards still block a test event?
  * Are the clipboard, download and file-open guards still in place?
  * Is the watermark still on screen?
* If anything fails, the student's screen shows "Exam paused on this PC", the server stops giving
  that PC the labs, and you see it on the control page.
* The lock lifts by itself once everything is back to normal. If you choose "wait until I let
  them back in", it lifts only when you press **Let back in**.

Everything is recorded with times:

* The control page shows the alerts per student.
* The zip has `incidents.csv`, an alerts column in `roster.csv`, and the alerts in each
  `_student.txt`.

During an exam the browsers check every file with the server instead of using their 30-day copy,
so these rules apply to every file. The checks are cheap 304 replies, not new downloads.

### Exam helper for Windows PCs

For what a web page cannot do, tick **Students must run the exam helper** on the control page.
Students then run `exam-helper.vbs` (VBScript, built into Windows 10 and 11) on their PC before
they can start. It needs no administrator rights. While the exam runs, it:

* **Closes other programs and keeps them closed.** The list is editable on the control page. It
  covers editors and IDEs, Office, other browsers, chat, remote-desktop tools, screenshot and
  recording tools, terminals, Task Manager, regedit and calculators. Windows itself and the
  exam window are never touched.
* **Opens the exam in its own Edge window** in kiosk mode: full screen, no address bar, no tabs,
  and no internet (only the lab servers can be reached). If the student closes it, it opens again.
* **Moves to another lab server** when the lab has several and the PC's server stops answering
  for 30 seconds, or hands its PCs to the others. In a [lab cluster](#several-lab-servers-a-lab-cluster)
  it goes to the server its exam page moved to (any server tells it where the page is), within
  seconds of the page, and keeps the exam window; it opens the window again on the new server only
  if the page has not got there 45 seconds later (with the same key, so the student carries on). Without a cluster it opens the exam window on the next server that runs
  the exam, where the student signs in again (see
  [Similarity check, and several lab servers](#similarity-check-and-several-lab-servers)).
* **Turns off Task Manager and the clipboard history** (optional).
* **Watches and reports to the server:** USB drives (optionally pausing the exam on that PC until
  the drive is removed), a second screen, and the programs it had to close. It refuses to run in a
  remote-desktop session.
* **With administrator rights** (optional; only when the PC's account has them, after Windows'
  usual prompt): turns off developer tools in Edge and Chrome (`DeveloperToolsAvailability` = 2)
  and blocks USB drives.
* **Cuts the PC off from the internet** (optional, also with administrator rights) while the lab
  network keeps working. Made for labs with static IP addresses:
  * The helper takes the default routes (IPv4 and IPv6) out of the PC's *active* routing table
    only. The PC's network settings (IP address, mask, gateway, DNS) are never changed.
  * PCs on the lab's own subnet need no gateway, so the lab servers, and every other PC there,
    can still be reached. A lab server on another subnet first gets a route of its own through
    the gateway.
  * A default route that comes back (the cable plugged in again, a Wi-Fi network or phone hotspot
    joined) is taken out again within 3 seconds.
  * If the lab server cannot be reached without the internet, the helper leaves the internet on
    rather than lose the exam, and says so on the control page.

**Enforced by the server.**

* A PC can sign in and get lab files only while its helper checks in (every 3 seconds), and only
  from the helper's exam window. Other browsers see "Use the exam window", and signing in from
  them is refused.
* If the helper is stopped, the server stops serving that PC's labs within 20 seconds and the page
  asks for the helper again. Running it again resumes the exam.
* The control page shows each student's helper status: running, Task Manager off, developer tools
  off, USB blocked, internet off, USB drives, screens, and anything it could not do (for example
  "internet not cut off (no administrator rights)"; the badge then turns amber). It also lists the
  PCs where the helper runs but nobody has signed in yet.

**Back to normal.**

* When you end the exam, every helper puts back exactly what it changed and closes the exam
  window. The backups are in `%LOCALAPPDATA%\FoCTExam`, plus `%ProgramData%\FoCTExam` for
  administrator changes.
* If the PC restarts first, the helper finishes this at the next sign-in, from a one-time
  start-up entry, and administrator changes are undone at start-up by a one-time task.
* The internet comes back when you end the exam: the helper puts back exactly the routes it took
  out (listed in `%ProgramData%\FoCTExam\routes.txt`). If the PC restarts, the internet is back at
  once, because Windows rebuilds the active routing table from the PC's network settings at every
  start. Nothing can be left cut off for good.
* Running it with `/restore` does the same by hand.
* If no lab server can be reached for 30 minutes, the helper puts the PC back by itself.

**Getting it onto the PCs.**

* **Download exam-helper.vbs** on the control page. The server writes its own address into the
  file. Copy it to each PC's desktop or a shared folder.
* Students can also download it from the exam page, but browsers and Windows warn about `.vbs`
  files: "Keep", then "Run".
* `exam-helper.vbs /test` talks to the server but changes nothing on the PC, for trying it out.

Microsoft has announced that VBScript will be phased out in a future Windows version. In Windows 11
24H2 it is still installed by default as an optional feature.

**What this cannot do.** All the in-page checks run in the student's own browser:

* A student who can rewrite the exam script itself could get around them, though not around the
  server's part.
* To close that gap, turn off developer tools on the lab PCs with the Edge or Chrome policy
  `DeveloperToolsAvailability` = 2, through Group Policy or the lab image. The exam helper does
  this when the PC's account has administrator rights.
* The exam helper also runs on the student's PC. A student with administrator rights or
  scripting skills could stop it or imitate its reports. Stopping it cuts their labs off at once;
  imitating it takes real effort.
* Phones and cameras are outside any software's reach.

### Similarity check, and several lab servers

**Merge and check similarity** (on the exam control page, or `http://localhost:8080/__exam/merge`)
compares every student's work with everyone else's, lab by lab, and writes a report to mark from.
With several lab servers it first merges their zips.

**How it compares** (the method of MOSS and JPlag):

* Each program becomes tokens with names, numbers, texts, comments and spacing set aside, so
  renaming variables or changing messages does not hide copying.
* Greedy string tiling finds the longest stretches two students share, in any order, so moving
  functions around does not hide it either.
* Code from the files you gave the students (starter code, the question's notebook) never counts.
  Standard code that many students have (more than 15% of them by default: textbook functions, the
  usual loops, the question's data) counts only where it is part of a longer stretch that the two
  students alone share. A whole copied program still counts; a standard loop on its own does not.
* It covers C, C++, Java, Python, R, Jupyter notebooks (code cells, in Python or R), Lex & Yacc, SQL, MongoDB, SPICE,
  and Word, Excel and PowerPoint files and text (word by word). The very same file in two students'
  folders is listed as an identical file.

**The report** (`similarity-report.html`: one file that works offline):

* For each pair: how much of each student's own code is in the other's work, and a level: Very high
  (80%+), High (60–79%), Medium (40–59%), Low (25–39%).
* How it matches, in words: copied as it is (same names and texts), names changed (disguised),
  parts moved, identical comments (strong evidence), identical files, or a short program, where
  similar answers are common.
* The two pieces of work side by side, matching parts in the same colour and number, with each
  student's exam alerts next to them (a large insertion at 10:42, leaving the window ...).
* Groups of three or more students who share one solution, and the most widely shared standard code.
* A decision for each pair (not copied, ask the students, partly copied, copied) with a note, and
  CSV files for the marks sheet: one row per pair, and one per student.
* **Download PDF** (in the report, or on the merge page): an A4 document for the file, made in the
  browser, so it works offline too. It has the summary, how to read it, every student, the pairs,
  groups, identical files, and the matching code of every Very high and High pair (and of every pair
  you recorded a decision on), each part in its colour with line numbers, the exam alerts and your
  decision with its note.
* Similarity is evidence, not proof: the report says so, and it cannot tell who copied from whom.

Everything runs on the lab server. Nothing is sent anywhere; MOSS, by contrast, needs the students'
code sent to its server in the USA. On any PC with Python, the same check runs from the command
line:

```bat
python server\similarity.py "Server 1.zip" "Server 2.zip" --base starter.c --out D:\Exams
```

**With several lab servers that are not a [lab cluster](#several-lab-servers-a-lab-cluster)** (in a
cluster none of this is needed: the exam runs on every server, and each one's download has all the work):

* Start the exam on every server with the same title, options and Exam PIN.
* If a server stops, its students open another server's address and sign in again. What they had
  sent stays on the first server. Work they had not sent yet stays in their browser under the first
  address, because each address has its own browser storage.
* Afterwards, press **Download submissions** on each server, bring the zips to one server (a pen
  drive or a shared folder) and add them on its *Merge and check similarity* page. Each zip names
  its server (`exam.json`), so the students are merged by enrolment number: their newest copy of
  each file goes into their folder, the other copies into `Other copies/<server>/`, and `roster.csv`,
  `incidents.csv` and `servers.csv` cover every server.
* Keep the servers' clocks right: "newest" means newest by each server's clock.
* With the exam helper, type the lab's other servers on the control page (*The lab's other
  servers*) before you download the helper; each server also tells running helpers about the
  others. If a PC's server stops answering for 30 seconds, its helper moves the PC to the next
  server that runs the exam: the exam window opens there and the student signs in again, and that
  server notes "moved here from ...". A helper started while its server is down goes straight to
  another one. The PC goes back to normal when the exam ends on the server it is using.

## Project layout

```
start-server.bat / .sh     launchers
server/serve.py            LAN web server (standard library only): gzip, caching, isolation headers, /__status
server/make_cert.py        lab CA + HTTPS certificate
server/exam-control.html   exam mode switch, roster and zip download (/__exam/control, server PC only)
server/exam_mode.py        exam state, student sign-in, submissions, safeguards and the zip
server/exam-helper.vbs     exam helper for the student PCs (served at /exam-helper.vbs with this server's address)
server/similarity.py       merging several servers' zips, and the similarity check (also a command-line tool)
server/exam-merge.html     Merge and check similarity page (/__exam/merge, server PC only)
server/similarity-report.html  the report's page; the check fills in its data
server/packages.py         Python packages added while the labs run, and sharing them with the other servers
server/packages.html       Python packages page (/__packages, server PC only)
server/examples.py         examples written with AI: prompts, reading replies, Gemini, sharing with the other servers
server/examples.html       Examples page (/__examples, server PC only)
server/manual.py           reading lab manuals (PDF and .docx, standard library only): experiments and their programs
server/builtin.py          the labs' own examples: their titles, and their files without the ones a teacher hid
server/cloud.py            the IoT Lab's cloud: ThingSpeak-style channels at /__cloud, MQTT over HTTP and an MQTT broker
server/cluster.py          several lab servers as one: the key and signed messages, looking at each other, where PCs go
server/cluster.html        Lab servers page (/__cluster, server PC only)
server/cluster.json        the lab cluster's settings and key   (created on the Lab servers page; never share it)
cloud/                     the IoT Lab's channels, feeds and retained MQTT messages   (created when used)
submissions/               the students' exam work, one folder per exam   (created in exams)
packages/                  the added Python packages: registry.json and wheels/   (created when one is added)
tools/setup.py             downloads and patches all third-party runtimes into web/
tools/javasdk.py           repairs the TeaVM javac class library (TeaVM @Rename/@Remove)
tools/make_brand.py        cuts the ADtU logo into web assets
tools/make_captures.py     makes the Packet Analyzer's example captures
tools/make_oslab.py        builds the OS Lab's Linux (Alpine packages, checked; v86's 9p format; initramfs)
tools/make_linuxlab.py     builds the Linux Lab's machine (Red Hat style layout, rpm database and CD; tools/linuxlab/)
tools/loadtest.py          simulates many PCs opening a lab, or taking an exam, to test a server and its network
tools/check_exam.py        checks that every lab starts when it is the only one in an exam (GitHub runs it)
tools/make_demo.py         builds the online version (the labs without exam mode) for GitHub Pages
tools/demo/isolate.js      in the online version: what full Java 21 needs and GitHub Pages does not send
tools/demo/gunzip.js       in the online version: unpacks Octave's packages while Octave waits
.github/workflows/demo.yml builds and publishes the online version after every change to main
tools/jupyterlite/         JupyterLite's settings, the welcome notebooks, and r-extension.js, which brings in the R kernel
tools/drawio/              for draw.io: its settings (PreConfig.js), its templates, saving, drafts and exams
                           (PostConfig.js), and what removes its service worker from a PC (service-worker.js)
tools/office/              for the office suite: its start page (start.html, .css, .js), blank files, English texts,
                           opening, saving, PDFs and printing (foct.js), the copies of unsaved files
                           (copies.js), equations, emoji and Indian scripts (letters.js)
web/index.html, help.html  portal and help
web/assets/js/exam.js      exam mode in every page (clipboard block, watermark, sign-in, sending work)
web/assets/js/cluster.js   in every page: notices a stopped server and moves the page, with its work, to another one
web/assets/js/tabs.js      file tabs over one editor for the SQL, MongoDB and SPICE labs (one file per tab)
web/apps/code/             C / C++ / Java / Python / R IDE (Monaco editor, workers, WASI runtime)
web/apps/code/verilog.js, prolog.js, octave.js   these languages of the code IDE: panels, help, examples; their workers are in
                           runners/ (octave-lab.m and octave-packages.m: what the browser's Octave needs in Octave itself)
web/apps/code/graphics.js, figures.js, waves.js   windows for graphics.h, Octave's plots and Verilog's waves
web/apps/web/              Web Programming (site.js the web server of the site, php-worker.js, mysql.php and admin.php the database and
                           its viewer, boot.js in the page's frame)
web/apps/git/              Git Lab (shell.js the little computer with Git, terminal.js, graph.js, git.js, examples.js the guides)
web/apps/asm/              MIPS and RISC-V (machine.js the simulators, decode.js, datapath.js datapath and pipeline, asm.js the page)
web/apps/chain/            Blockchain Lab (evm.js the Ethereum machine, abi.js, crypto.js, ledger.js the chain, visual.js and
                           consensus.js the pictures, chain.js the page)
web/apps/quantum/          Quantum Circuits (qasm.js the language, simulator.js, drawing.js, edits.js, results.js, qiskit.js)
web/assets/js/lab.js, web/assets/css/lab.css   the frame of these five labs: editor, panels, splitter, menu, keys
web/apps/netsim/           FoCT NetSim network simulator
web/apps/packets/          Packet Analyzer (Wireshark's dissectors in a worker; samples/ made by tools/make_captures.py)
web/apps/oslab/            OS Lab (v86 with Linux, editor tabs synced with Linux's home folder, examples)
web/apps/linux/            Linux Lab (machine.js: the machine, its snapshots and disks in IndexedDB; practicals,
                           checks.txt with each practical's hint and check, examples.js with the solutions)
web/apps/syssoft/          System Software Lab (on the OS Lab's Linux; tools.js: the reference assemblers, macro processor,
                           loaders and SIC/XE machine; checks.js runs a student's program through /sbin/foct-agent)
web/apps/i8086/            8086 Microprocessor Lab (cpu.js the 8086, asm.js the MASM assembler, disasm.js, machine.js the
                           BIOS and DOS services, devices.js the chips and boards; views.js, inside.js, boards.js, debug.js
                           and kit.js on screen; dos.js the DOS machine: it builds the boot floppy and the C: drive itself)
web/apps/iot/              IoT Lab: boards.js the boards' pins and drawings, board.js / virtual.js the board model, uno.js
                           (avr8js), esp32.js and esp32build.js with esp32/ (the ESP32 core), pi.js with pi/ (gpiozero, RPi.GPIO
                           and the other modules), pico.js (rp2040js and MicroPython), build.js and libraries/ (the Uno's),
                           parts.js, modules.js, chips.js and partner.js (the parts), circuit.js, cloud.js, net.js,
                           cloudview.js and webview.js, practicals.js, checks.js and check.js (Check my work), examples.js
web/assets/js/tabs.js      file tabs over one editor (SQL, MongoDB, SPICE, OS Lab)
web/assets/js/pcap.js      writes pcap files (NetSim) and cuts packets out of pcap/pcapng files (Packet Analyzer)
web/apps/sql/              SQL Lab (SQLite and PostgreSQL workers, sample databases)
web/apps/spice/            SPICE simulator (ngspice worker, LTspice netlist adapter, model library)
web/apps/mongo/            MongoDB Lab (engine worker: shell, indexes, validation, text search; samples)
web/apps/cdtools/          Compiler Design Tools (grammar.js, oprec.js, lr.js, automata.js, icg.js)
web/apps/code/runners/lexyacc.js   builds and runs lex and yacc for the Lex & Yacc language
web/apps/code/runners/r-worker.js  starts R (webR) and joins it to the page: input, output, plots, packages (r-packages.js: which
                           there are); r-boot.R is its half in R: runs a program as Rscript does, names the line of an
                           error, gives each program a fresh session
web/apps/code/runners/r-kernel.js  the notebook's R kernel: cells, tables, suggestions and files, over r-worker.js
web/apps/*/examples.js     each lab's own examples, in a file of its own (sent empty during an exam)
web/apps/circuit/          Falstad CircuitJS        (generated)
web/apps/notebook/         JupyterLite build        (generated)
web/apps/drawio/           draw.io                  (generated)
web/apps/office/           office suite             (generated)
web/runtimes/              pyodide, webr, rpackages, clang, teavm, javabox, pywheels, sql, spice, mongo, lexyacc, viz, wiregasm, oslab, linuxlab, dos, iot (generated)
web/vendor/monaco/         code editor              (generated)
```

Folders marked *(generated)* are not in the repository (see `.gitignore`); setup creates them.
To move the lab to another server, copy the whole folder (after setup) — no internet needed there.

## Notes for maintainers

* `tools/setup.py --list` shows the steps; `--only clang,office` re-runs some. Finished steps are
  skipped; downloads are cached in `.downloads/`.
* Patches applied during setup (all in `tools/setup.py`): draw.io's settings (`tools/drawio/`), its
  templates without pictures from the internet, and no service worker (it showed an old copy of the
  page, without the exam mode); office suite moved to `/apps/office/`, English UI (official
  ONLYOFFICE 7.4.1 strings), FoCT branding, blank files in English, Microsoft fonts replaced by open
  ones, and the additions in `tools/office/`; Clang virtual-FS write speed-up and
  exception-enabled C++ libraries from wasi-sdk 34; TeaVM javac library renames; CircuitJS
  without its service worker (its cleanup deleted every Cache Storage entry of the site, including
  JupyterLite's) and without Dropbox import.
* lex and yacc are not shipped as binaries: setup downloads the flex 2.5.4a and byacc sources
  (pinned by SHA-256) into `web/runtimes/lexyacc/`, and each browser compiles them with the lab's
  Clang the first time someone uses Lex & Yacc, keeping the result in IndexedDB.
* The SPICE model library (`web/apps/spice/library.js`) is plain text: add a part by adding its
  `.model`/`.subckt` there and it becomes available by name in every netlist.
* The JavaBox prebuilt files come from the author's demo site (no versioned release). `setup.py`
  checks them against the SHA-256 of the tested build and warns if they change.
* `/__status` on the server shows active PCs, requests and data sent.
* Caching (`server/serve.py`):
  * Pages and FoCT's own files are revalidated on every visit, so edits show at once.
  * Files in the folders setup manages are kept by browsers for 30 days without asking: `runtimes/`, `vendor/` and `apps/notebook|office|drawio|circuit/`. Not the examples in them (draw.io's templates, the circuit simulator's circuits): an exam, or the teacher, can take those away while a page is open.
  * Every page sets a `foct_rt` cookie, a hash of the `.foct-version` markers. Those files are sent with `Vary: Cookie`, so when setup installs a new version, browsers fetch the new files instead of mixing versions.
  * If you hand-edit a file inside those folders, add it to `OWN_IN_MANAGED`.
* Added Python packages (`server/packages.py`): the server writes them, marked `added`, into
  `web/runtimes/pywheels/index.json` (the Python IDE installs from it) and, marked `foct_added`, into
  `web/apps/notebook/pypi/all.json` (Jupyter's offline pip index), and copies their wheels next to
  them. Both lists are in `OWN_IN_MANAGED`, so open labs see a new package at once. In the notebook
  kernel, `KERNEL_HINTS` (in `tools/setup.py`) installs imported packages from the first list, and
  makes piplite read its list again when a name is missing from it.

* R: the version of webR is pinned in `tools/setup.py`; the packages (step `rpackages`) are the newest ones
  built for its R, so a later run of the step may bring newer ones. They are stored without their help
  pages in HTML, their vignettes and their C headers (181 MB instead of 300), and
  `web/runtimes/rpackages/list.json` says what each of them needs. In the online version that file has the
  address of R's server for browsers instead, and pages read the server's own list (`r-packages.js`).
* The lab runs webR's worker script by itself, without webR's JavaScript library (`r-worker.js`): R can
  then wait for the keyboard with WebAssembly JSPI, which works over plain HTTP too. R's byte-code
  compiler is off, because compiled R code runs slower in a browser. And R's check of its stack, which
  webR leaves off, is on (`STACK`): endless recursion ends with R's own error, not with a broken R.
* `fixLoader()` there changes how R loads packages with compiled code: each finds its own functions first.
  In webR alone, two packages that use the same name inside, such as e1071 and kernlab, share one function,
  and R breaks down or counts wrong. After a new version of webR, run some programs with several packages.
* The notebook's R kernel is FoCT's own, as webR's kernel is for older versions of JupyterLite. It is a file of the
  lab (`r-kernel.js`), not of the notebook's build: setup only adds a small extension that loads it.

## Licences

FoCT Virtual Labs code (portal, IDE, NetSim, SQL and MongoDB labs, Web Programming, Git, MIPS and RISC-V, Blockchain and Quantum labs, Lex & Yacc integration, Compiler Design Tools, SPICE front end, Packet Analyzer and its example captures, OS Lab, Linux Lab, System Software Lab, 8086 Microprocessor Lab, IoT Lab, server, tools) was designed and developed by Mr. Priya Raj Chanda, Assistant Professor [CSE], for ADtU FoCT.
It is released under the [MIT License](LICENSE). The MIT License covers this code only.

Third-party components keep their licences: Pyodide (MPL-2.0) and its Python packages (each file contains
its licence; [PyMuPDF](https://github.com/pymupdf/pymupdf) is AGPL-3.0,
[InSpice](https://github.com/insim-ai/InSpice) GPL-3.0, [healpy](https://github.com/healpy/healpy)
GPL-2.0), R as compiled by webR (GPL-3.0) and its packages (each file contains its licence),
JupyterLite/JupyterLab (BSD-3-Clause), LLVM/Clang (Apache-2.0 with LLVM exception), YoWASP
packaging (ISC), JavaBox (MIT), OpenJDK (GPL-2.0 with Classpath Exception), H2 (MPL-2.0 / EPL-1.0), TeaVM (Apache-2.0), GNU Octave (GPL-3.0) and its packages (each with its licence),
SWI-Prolog (BSD-2-Clause), PHP (PHP License) as built by WordPress Playground (GPL-2.0-or-later), jQuery, Bootstrap, AngularJS, Vue and React (MIT), just-git (MIT),
just-bash (Apache-2.0), jsdiff and sprintf-js (BSD-3-Clause), Icarus Verilog (GPL-2.0-or-later), MARS and RARS (MIT), Solidity (GPL-3.0) with
solc-js (MIT), OpenZeppelin Contracts (MIT), Monaco (MIT), draw.io (Apache-2.0),
sql.js (MIT), SQLite (public domain), mingo (MIT), acorn (MIT), flex (BSD), Berkeley yacc (public domain),
Graphviz (EPL) via viz.js (MIT), PGlite (Apache-2.0 / PostgreSQL Licence), ngspice (BSD-3-Clause
and others), EEcircuit-engine (MIT), uPlot (MIT), CircuitJS (GPL-2.0), Wireshark compiled to
WebAssembly by Wiregasm (GPL-2.0-or-later; Wireshark is a registered trademark of the Wireshark Foundation),
v86 (BSD-2-Clause) with SeaBIOS (LGPL-3.0), Alpine Linux 3.24 and its packages (the Linux kernel, GCC,
BusyBox, bash, Python, Samba, BIND, Apache httpd, Postfix, vsftpd, ISC DHCP and others, each under its own licence,
mostly GPL; sources at Alpine's aports),
xterm.js (MIT), FreeDOS (GPL-2.0 and others) and JWasm (Sybase Open Watcom Public License), avr8js and rp2040js (MIT), GCC and GNU binutils
for AVR built by avr-gcc-wasm (GPL-3.0-or-later), avr-libc (BSD), the Arduino AVR core and libraries (LGPL-2.1 and
their own licences), MicroPython (MIT) with the Raspberry Pi Pico SDK and the RP2040 bootrom (BSD-3-Clause),
ranuts/document and ONLYOFFICE (AGPL-3.0; the modifications are the scripted patches in
`tools/setup.py`, and the upstream sources are linked from the Help page), Liberation/Carlito/
Caladea fonts (SIL OFL 1.1). These components are not stored in this repository: `tools/setup.py`
downloads them from their publishers.

The Assam down town University name, seal and logo belong to the university and are not covered
by the MIT License.
