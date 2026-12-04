// FoCT Virtual Labs - 8086 Microprocessor Lab: the DOS machine. Real DOS (FreeDOS 1.3's 8086 kernel and FreeCOM) in
// the v86 emulator, with JWasm (a MASM-compatible assembler; MASM, TASM, LINK, TLINK and ML run it), DEBUG, EDIT and
// EXE2BIN.
//
// - A: is a 1.44 MB floppy this page builds: a boot sector of our own (BOOT below, assembled by asm.js) that loads
//   KERNEL.SYS, then the files setup.py fetched into /runtimes/dos/, and the small tools below (TOOL, assembled by
//   asm.js for each name). C: is a 16 MB hard disk holding the student's files: the editor's tabs, and the files DOS
//   programs made, kept in this browser (IndexedDB "foct-i8086") between visits.
// - Tabs and DOS: at start the tabs are written to C:; MASM / LINK / ML first ask the page for the newest copy of the
//   source (the "host link" on ports E0H-E1H); the page reads C: every two seconds and copies changed .ASM, .INC and
//   .TXT files back into the tabs (so exam mode collects work done in DOS's EDIT too).
// - The bench's chips answer at their ports here too, so DOS programs drive the same boards (on real time).
import { assemble } from "./asm.js";
import { escapeHtml, toast, modal, downloadBlob } from "/assets/js/foct.js";

const esc = escapeHtml;
const R = "/runtimes";
const FILES = ["KERNEL.SYS", "COMMAND.COM", "JWASMR.EXE", "DEBUG.COM", "EDIT.EXE", "EDIT.HLP", "EXE2BIN.COM"];
const TEXT = /\.(ASM|INC|TXT|MAC)$/i;
const NAME83 = /^[A-Z0-9_\-$~!#%&{}()@'^]{1,8}(\.[A-Z0-9_\-$~!#%&{}()@'^]{1,3})?$/;
const HD_SECTORS = 32768, HD_START = 63;

// ------------------------------------------------------------------------------------------------ 8086 sources
// The boot sector: loads KERNEL.SYS (laid out in one piece by this page) to 0060:0000, as FreeDOS's own does.
const BOOT = `
        ORG     7C00H
        JMP     SHORT START
        NOP
        DB      'FOCT8086'
BPS     DW      512
SPC     DB      1
RESV    DW      1
NFATS   DB      2
ROOTS   DW      224
TOTAL   DW      2880
MEDIA   DB      0F0H
SPF     DW      9
SPT     DW      18
HEADS   DW      2
HIDDEN  DD      0
TOTAL32 DD      0
DRIVE   DB      0
        DB      0
        DB      29H
        DD      19861208H
        DB      'FOCT 8086  '
        DB      'FAT12   '
START:  CLI
        XOR     AX, AX
        MOV     SS, AX
        MOV     SP, 7C00H
        MOV     DS, AX
        MOV     AX, 1FE0H
        MOV     ES, AX
        MOV     SI, 7C00H
        MOV     DI, SI
        MOV     CX, 256
        CLD
        REP     MOVSW
        DB      0EAH
        DW      MOVED, 1FE0H
MOVED:  MOV     DS, AX
        MOV     SS, AX
        MOV     SP, 7C00H
        STI
        MOV     DRIVE, DL
        MOV     AX, 0060H
        MOV     ES, AX
        MOV     AX, KSTART
        MOV     CX, KCOUNT
NEXT:   PUSH    AX
        PUSH    CX
        XOR     DX, DX
        DIV     SPT
        MOV     CL, DL
        INC     CL
        XOR     DX, DX
        DIV     HEADS
        MOV     CH, AL
        MOV     DH, DL
        MOV     DL, DRIVE
        XOR     BX, BX
        MOV     DI, 3
TRY:    MOV     AX, 0201H
        INT     13H
        JNC     GOOD
        XOR     AX, AX
        INT     13H
        DEC     DI
        JNZ     TRY
        JMP     FAIL
GOOD:   POP     CX
        POP     AX
        INC     AX
        MOV     BX, ES
        ADD     BX, 20H
        MOV     ES, BX
        LOOP    NEXT
        MOV     BL, DRIVE
        MOV     DL, BL
        MOV     BP, 7C00H
        DB      0EAH
        DW      0000H, 0060H
FAIL:   MOV     SI, OFFSET MSG
PRINT:  LODSB
        OR      AL, AL
        JZ      $
        MOV     AH, 0EH
        MOV     BX, 7
        INT     10H
        JMP     PRINT
MSG     DB      'FoCT 8086 Lab: the boot disk could not be read', 0
KSTART  DW      33
KCOUNT  DW      91
        ORG     7DFEH
        DW      0AA55H
`;

// MASM, TASM, LINK, TLINK, ML and GET: one small .COM program, assembled with MODE set for each name.
// 1 = assemble (.OBJ and .LST), 2 = make the program (.EXE or .COM), 3 = both, 4 = copy a tab into DOS
const TOOL = `
        ORG     100H
START:  MOV     SP, OFFSET STACKTOP
        MOV     BX, (OFFSET STACKTOP + 15) / 16
        MOV     AH, 4AH
        INT     21H
        MOV     SI, 81H
SKIP:   LODSB
        CMP     AL, ' '
        JE      SKIP
        CMP     AL, 9
        JE      SKIP
        CMP     AL, 0DH
        JNE     HAVE
        JMP     USAGE
HAVE:   MOV     DI, OFFSET FNAME
        MOV     BX, 0
COPY:   CMP     AL, ' '
        JBE     NAMED
        CMP     AL, ';'
        JE      NAMED
        CMP     AL, ','
        JE      NAMED
        CMP     AL, 'a'
        JB      UPPER
        CMP     AL, 'z'
        JA      UPPER
        SUB     AL, 20H
UPPER:  CMP     AL, '.'
        JNE     NOTDOT
        MOV     BX, DI
NOTDOT: STOSB
        LODSB
        JMP     COPY
NAMED:  MOV     BYTE PTR [DI], 0
IF MODE NE 4
        OR      BX, BX
        JZ      NOEXT
        MOV     DI, BX
NOEXT:  MOV     SI, OFFSET DOTASM
        MOV     CX, 5
        REP     MOVSB
ENDIF
        CALL    FETCH
IF MODE EQ 4
        MOV     AX, 4C00H
        INT     21H
ELSE
        MOV     DI, OFFSET TAIL + 1
IF MODE EQ 1
        MOV     SI, OFFSET OPTASM
ELSE
        MOV     AL, 3
        OUT     0E1H, AL
        IN      AL, 0E1H
        MOV     SI, OFFSET OPTEXE
        CMP     AL, 'C'
        JNE     KINDOK
        MOV     SI, OFFSET OPTCOM
KINDOK:
ENDIF
        CALL    APPEND
IF MODE EQ 2
ELSE
IF MODE EQ 3
        MOV     SI, OFFSET OPTLST
        CALL    APPEND
ENDIF
ENDIF
IF MODE NE 1
        CMP     BYTE PTR [CMODE], 'C'
        JNE     NOCOMNAME
        MOV     SI, OFFSET OPTFO
        CALL    APPEND
        MOV     SI, OFFSET FNAME
        CALL    APPENDBASE
        MOV     SI, OFFSET DOTCOM
        CALL    APPEND
        MOV     AL, ' '
        STOSB
NOCOMNAME:
ENDIF
        MOV     SI, OFFSET FNAME
        CALL    APPEND
        MOV     AL, 0DH
        STOSB
        MOV     AX, DI
        SUB     AX, OFFSET TAIL + 2
        MOV     TAIL, AL
        MOV     PSEG1, CS
        MOV     PSEG2, CS
        MOV     PSEG3, CS
        MOV     SAVESP, SP
        MOV     DX, OFFSET PROG
        MOV     BX, OFFSET PBLOCK
        MOV     AX, 4B00H
        INT     21H
        CLI
        MOV     SP, CS:SAVESP
        MOV     AX, CS
        MOV     SS, AX
        STI
        PUSH    CS
        POP     DS
        PUSH    CS
        POP     ES
        JNC     RAN
        MOV     DX, OFFSET NOJW
        MOV     AH, 9
        INT     21H
        MOV     AX, 4C01H
        INT     21H
RAN:    MOV     AH, 4DH
        INT     21H
        MOV     AH, 4CH
        INT     21H
ENDIF

; ask the page (the host link, ports E0H and E1H) for the newest copy of FNAME and write it here
FETCH:  MOV     AL, 1
        OUT     0E1H, AL
        MOV     SI, OFFSET FNAME
SEND:   LODSB
        OUT     0E0H, AL
        OR      AL, AL
        JNZ     SEND
        MOV     AL, 2
        OUT     0E1H, AL
        IN      AL, 0E1H
        MOV     CMODE, AL
        IN      AL, 0E1H
        CMP     AL, 1
        JE      GOTIT
IF MODE EQ 4
        MOV     DX, OFFSET NOTAB
        MOV     AH, 9
        INT     21H
ENDIF
        RET
GOTIT:  IN      AL, 0E0H
        MOV     BYTE PTR LEFT, AL
        IN      AL, 0E0H
        MOV     BYTE PTR LEFT + 1, AL
        IN      AL, 0E0H
        IN      AL, 0E0H
        MOV     DX, OFFSET FNAME
        XOR     CX, CX
        MOV     AH, 3CH
        INT     21H
        JC      CANT
        MOV     HANDLE, AX
CHUNK:  MOV     CX, LEFT
        JCXZ    CLOSE
        CMP     CX, 512
        JBE     SMALL
        MOV     CX, 512
SMALL:  SUB     LEFT, CX
        MOV     DI, OFFSET BUF
        PUSH    CX
FILL:   IN      AL, 0E0H
        STOSB
        LOOP    FILL
        POP     CX
        MOV     DX, OFFSET BUF
        MOV     BX, HANDLE
        MOV     AH, 40H
        INT     21H
        JMP     CHUNK
CLOSE:  MOV     BX, HANDLE
        MOV     AH, 3EH
        INT     21H
        MOV     DX, OFFSET COPIED
        MOV     AH, 9
        INT     21H
        RET
CANT:   MOV     DX, OFFSET NOWRITE
        MOV     AH, 9
        INT     21H
        RET

; append the 0-ended string at SI to DI (without the 0)
APPEND: LODSB
        OR      AL, AL
        JZ      APPENDED
        STOSB
        JMP     APPEND
APPENDED:
        RET
; append FNAME up to its dot
APPENDBASE:
        LODSB
        OR      AL, AL
        JZ      APPENDED
        CMP     AL, '.'
        JE      APPENDED
        STOSB
        JMP     APPENDBASE

USAGE:  MOV     DX, OFFSET HELP
        MOV     AH, 9
        INT     21H
        MOV     AX, 4C01H
        INT     21H

PROG    DB      'A:\\JWASMR.EXE', 0
DOTASM  DB      '.ASM', 0
DOTCOM  DB      '.COM', 0
OPTASM  DB      ' -nologo -Fl ', 0
OPTEXE  DB      ' -nologo -mz ', 0
OPTCOM  DB      ' -nologo -bin ', 0
OPTLST  DB      '-Fl ', 0
OPTFO   DB      '-Fo=', 0
NOJW    DB      'Could not start A:\\JWASMR.EXE', 0DH, 0AH, '$'
NOTAB   DB      'There is no tab with that name in the editor.', 0DH, 0AH, '$'
COPIED  DB      '(the newest copy from the editor)', 0DH, 0AH, '$'
NOWRITE DB      'Could not write the file.', 0DH, 0AH, '$'
IF MODE EQ 1
HELP    DB      'MASM name    assembles name.ASM into name.OBJ and name.LST (JWasm)', 0DH, 0AH, '$'
ENDIF
IF MODE EQ 2
HELP    DB      'LINK name    makes name.EXE (or name.COM) from name.ASM (JWasm)', 0DH, 0AH, '$'
ENDIF
IF MODE EQ 3
HELP    DB      'ML name      makes name.EXE (or .COM) and name.LST from name.ASM', 0DH, 0AH, '$'
ENDIF
IF MODE EQ 4
HELP    DB      'GET name.ext copies that tab of the editor into DOS', 0DH, 0AH, '$'
ENDIF
CMODE   DB      'E'
HANDLE  DW      0
LEFT    DW      0
SAVESP  DW      0
PBLOCK  DW      0
        DW      OFFSET TAIL
PSEG1   DW      0
        DW      5CH
PSEG2   DW      0
        DW      6CH
PSEG3   DW      0
FNAME   DB      80 DUP (0)
TAIL    DB      130 DUP (0)
BUF     DB      512 DUP (0)
        DB      256 DUP (0)
STACKTOP LABEL WORD
`;

const AUTOEXEC = `@ECHO OFF\r
PATH A:\\\r
PROMPT $P$G\r
C:\r
CLS\r
ECHO FoCT 8086 Lab: FreeDOS with MASM (JWasm), LINK, DEBUG and EDIT\r
ECHO.\r
ECHO   MASM PROG       assembles PROG.ASM (makes PROG.OBJ and PROG.LST)\r
ECHO   LINK PROG       makes PROG.EXE (or PROG.COM)      ML PROG: both at once\r
ECHO   PROG            runs it                EDIT PROG.ASM   edits it here\r
ECHO   DEBUG PROG.EXE  D U R E A G work here; to step (T), use the Simulator\r
ECHO   GET NAME.EXT    copies a tab into DOS. Your tabs are the files of C:\r
ECHO.\r
`;
const CONFIG = "FILES=30\r\nBUFFERS=20\r\nLASTDRIVE=Z\r\nSHELL=A:\\COMMAND.COM A:\\ /E:1024 /P=A:\\AUTOEXEC.BAT\r\n";

// ------------------------------------------------------------------------------------------------ FAT disks
const enc = new TextEncoder();
function dosDate(d = new Date()) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
function entry83(name) {
  const [base, ext = ""] = name.toUpperCase().split(".");
  return (base.padEnd(8, " ") + ext.padEnd(3, " ")).slice(0, 11);
}

/** A FAT12 1.44 MB floppy, or a FAT16 volume. files: [{ name, data }] written in that order, each in one piece. */
function buildFat({ fat16, sectors, spc, rootEntries, spf, hidden, boot, files, label }) {
  const img = new Uint8Array(sectors * 512);
  if (boot) img.set(boot.subarray(0, 512), 0);
  const v = new DataView(img.buffer);
  img.set(enc.encode("FOCT8086"), 3);
  v.setUint16(11, 512, true); img[13] = spc; v.setUint16(14, 1, true); img[16] = 2; v.setUint16(17, rootEntries, true);
  if (sectors < 65536) v.setUint16(19, sectors, true); else v.setUint32(32, sectors, true);
  img[21] = fat16 ? 0xF8 : 0xF0; v.setUint16(22, spf, true); v.setUint16(24, fat16 ? 63 : 18, true); v.setUint16(26, fat16 ? 16 : 2, true);
  v.setUint32(28, hidden, true); img[36] = fat16 ? 0x80 : 0; img[38] = 0x29; v.setUint32(39, 0x19861208, true);
  img.set(enc.encode((label || "FOCT 8086").padEnd(11, " ").slice(0, 11)), 43);
  img.set(enc.encode(fat16 ? "FAT16   " : "FAT12   "), 54);
  img[510] = 0x55; img[511] = 0xAA;
  const fatStart = 1, rootStart = fatStart + 2 * spf, rootSecs = (rootEntries * 32) / 512, dataStart = rootStart + rootSecs;
  const clusters = Math.floor((sectors - dataStart) / spc);
  const fat = fat16 ? new Uint16Array(clusters + 2) : new Uint16Array(clusters + 2);
  fat[0] = fat16 ? 0xFFF8 : 0xFF0; fat[1] = fat16 ? 0xFFFF : 0xFFF;
  let next = 2, dirIndex = 0;
  const placed = {};
  const { time, date } = dosDate();
  const dir = (name, attr, cluster, size) => {
    const off = rootStart * 512 + dirIndex * 32;
    img.set(enc.encode(name), off); img[off + 11] = attr;
    v.setUint16(off + 22, time, true); v.setUint16(off + 24, date, true); v.setUint16(off + 26, cluster, true); v.setUint32(off + 28, size, true);
    dirIndex++;
  };
  if (label) dir((label.padEnd(11, " ")).slice(0, 11), 0x08, 0, 0);
  for (const f of files) {
    if (dirIndex >= rootEntries) break;
    const n = Math.max(1, Math.ceil(f.data.length / (spc * 512)));
    if (next + n > clusters + 2) break;
    const first = f.data.length ? next : 0;
    for (let k = 0; k < n && f.data.length; k++) fat[next + k] = k === n - 1 ? (fat16 ? 0xFFFF : 0xFFF) : next + k + 1;
    if (f.data.length) img.set(f.data, (dataStart + (first - 2) * spc) * 512);
    placed[f.name] = { cluster: first, sector: dataStart + (first - 2) * spc, sectors: Math.ceil(f.data.length / 512) };
    dir(entry83(f.name), f.attr ?? 0x20, first, f.data.length);
    if (f.data.length) next += n;
  }
  for (let copy = 0; copy < 2; copy++) {
    const base = (fatStart + copy * spf) * 512;
    if (fat16) for (let k = 0; k < fat.length; k++) v.setUint16(base + k * 2, fat[k], true);
    else for (let k = 0; k < fat.length; k += 2) {
      const a = fat[k] & 0xFFF, b = (fat[k + 1] ?? 0) & 0xFFF, o = base + (k * 3) / 2;
      img[o] = a & 0xFF; img[o + 1] = (a >> 8) | ((b & 0xF) << 4); img[o + 2] = b >> 4;
    }
  }
  return { img, placed };
}

/** The 16 MB hard disk: a partition table and one FAT16 partition with the files. */
function buildDisk(files) {
  const part = HD_SECTORS - HD_START;
  const { img } = buildFat({ fat16: true, sectors: part, spc: 4, rootEntries: 512, spf: 32, hidden: HD_START, files, label: "FOCT LAB" });
  const disk = new Uint8Array(HD_SECTORS * 512);
  disk.set(img, HD_START * 512);
  const v = new DataView(disk.buffer), p = 446;
  disk[p] = 0x80; disk[p + 1] = 1; disk[p + 2] = 1; disk[p + 3] = 0;               // active, CHS 0/1/1
  disk[p + 4] = 0x04;                                                                   // FAT16 below 32 MB
  const last = HD_SECTORS - 1, c = Math.floor(last / (16 * 63)), h = Math.floor(last / 63) % 16, s = (last % 63) + 1;
  disk[p + 5] = h; disk[p + 6] = s | ((c >> 2) & 0xC0); disk[p + 7] = c & 0xFF;
  v.setUint32(p + 8, HD_START, true); v.setUint32(p + 12, part, true);
  disk[510] = 0x55; disk[511] = 0xAA;
  return disk;
}

/** The files in C:'s root directory: Map name -> Uint8Array */
function readDisk(disk) {
  const out = new Map();
  try {
    const base = HD_START * 512, v = new DataView(disk.buffer, disk.byteOffset);
    const spc = disk[base + 13], res = v.getUint16(base + 14, true), nf = disk[base + 16], roots = v.getUint16(base + 17, true), spf = v.getUint16(base + 22, true);
    const fat = base + res * 512, root = fat + nf * spf * 512, data = root + roots * 32;
    for (let k = 0; k < roots; k++) {
      const e = root + k * 32, first = disk[e];
      if (first === 0) break;
      if (first === 0xE5 || disk[e + 11] & 0x18 || disk[e + 11] === 0x0F) continue;
      const base8 = String.fromCharCode(...disk.subarray(e, e + 8)).trimEnd(), ext = String.fromCharCode(...disk.subarray(e + 8, e + 11)).trimEnd();
      const name = ext ? `${base8}.${ext}` : base8, size = v.getUint32(e + 28, true);
      let cl = v.getUint16(e + 26, true);
      const bytes = new Uint8Array(size);
      let at = 0, guard = 0;
      while (at < size && cl >= 2 && cl < 0xFFF0 && guard++ < 20000) {
        const off = data + (cl - 2) * spc * 512, n = Math.min(spc * 512, size - at);
        bytes.set(disk.subarray(off, off + n), at);
        at += n;
        cl = v.getUint16(fat + cl * 2, true);
      }
      out.set(name, bytes);
    }
  } catch (e) { console.warn("8086 Lab: could not read C:", e); }
  return out;
}

// ------------------------------------------------------------------------------------------------ saved files
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("foct-i8086", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("dos");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function loadSaved(key) {
  try {
    const d = await db();
    return await new Promise((resolve) => { const q = d.transaction("dos").objectStore("dos").get(key); q.onsuccess = () => resolve(q.result || null); q.onerror = () => resolve(null); });
  } catch { return null; }
}
async function saveFiles(key, files) {
  try {
    const d = await db(), tx = d.transaction("dos", "readwrite");
    tx.objectStore("dos").put(files, key);
    await new Promise((r) => { tx.oncomplete = tx.onerror = tx.onabort = r; });
  } catch { /* private window or no space */ }
}

// ------------------------------------------------------------------------------------------------ the view
export class DosView {
  constructor(el, lab) {
    this.el = el; this.lab = lab; this.emu = null; this.synced = new Map(); this.link = null; this.lastSave = "";
    el.innerHTML = `<div class="doswrap">
      <div class="dosleft" id="dosLeft"></div>
      <div class="dosright">
        <div class="dosbar">
          <button class="btn btn-sm btn-run" id="dosMasm" title="Type ML for the open file: assemble and make the program">ML (assemble + link)</button>
          <button class="btn btn-sm" id="dosRunProg" title="Type the program's name">Run it</button>
          <button class="btn btn-sm" id="dosDebug" title="Type DEBUG for the program">DEBUG it</button>
          <button class="btn btn-sm" id="dosTrace" title="Step through the open program in the simulator (this emulator cannot single-step DOS programs)">Trace it in the simulator</button>
          <span class="spacer"></span>
          <button class="btn btn-sm" id="dosFiles" title="The files on C:">Files on C:</button>
          <button class="btn btn-sm" id="dosBoards" title="Show or hide the boards">Boards</button>
          <button class="btn btn-sm" id="dosRestart" title="Start DOS again (C: keeps your files)">Restart DOS</button>
        </div>
        <div class="dosscreen"><div id="dosScreen" tabindex="0" title="Click here to type into DOS"><div></div><canvas></canvas></div></div>
        <div class="doshelp" id="dosHelp">Starting DOS&hellip;</div>
        <div class="dosboards" id="dosBench" hidden></div>
      </div>
    </div>`;
    this.screen = el.querySelector("#dosScreen");
    // the 80-column screen shrinks to fit its pane (it never grows past its own size)
    const fit = () => {
      const box = this.screen.parentElement, w = this.screen.offsetWidth, h = this.screen.offsetHeight;
      if (!w || !box.clientWidth) return;
      const k = Math.min(1, (box.clientWidth - 24) / w);
      this.screen.style.transform = k < 1 ? `scale(${k})` : "";
      this.screen.style.marginLeft = `${Math.max(0, (box.clientWidth - w * k) / 2)}px`;
      box.style.height = `${Math.ceil(h * k) + 24}px`;
    };
    new ResizeObserver(fit).observe(this.screen);
    new ResizeObserver(fit).observe(el.querySelector(".dosscreen"));
    this.screen.addEventListener("focus", () => this.emu && this.emu.keyboard_set_status(true));
    this.screen.addEventListener("blur", () => this.emu && this.emu.keyboard_set_status(false));
    this.screen.addEventListener("mousedown", () => setTimeout(() => this.screen.focus(), 0));
    el.querySelector("#dosRestart").onclick = () => this.start();
    el.querySelector("#dosBoards").onclick = () => { const b = el.querySelector("#dosBench"); b.hidden = !b.hidden; if (!b.hidden) this.lab.views.bench.update(true); };
    el.querySelector("#dosFiles").onclick = () => this.files();
    el.querySelector("#dosMasm").onclick = () => this.type(`ML ${this.base()}\r`);
    el.querySelector("#dosRunProg").onclick = () => this.type(`${this.base()}\r`);
    el.querySelector("#dosTrace").onclick = async () => {
      await this.lab.setMode("sim");
      if (this.lab.load()) { this.lab.showView("inside"); toast("The same program, in the simulator: Step (F8) runs one instruction."); }
    };
    el.querySelector("#dosDebug").onclick = () => this.type(`DEBUG ${this.base()}.${this.kindOf() === "C" ? "COM" : "EXE"}\r`);
  }

  base() { const t = this.lab.tabs.active; return t ? t.name.replace(/\.[^.]*$/, "").toUpperCase() : "PROG"; }
  kindOf(name) {
    const t = name ? this.lab.tabs.find(name) || this.lab.tabs.tabs.find((x) => x.name.toUpperCase() === name.toUpperCase()) : this.lab.tabs.active;
    if (!t) return "E";
    try { return assemble(t.model.getValue()).kind === "com" ? "C" : "E"; } catch { return "E"; }
  }
  /** Types text into DOS: a few keys at a time, as the BIOS keeps only 15 that DOS has not read yet. */
  type(text) {
    if (!this.emu) return;
    this.screen.focus();
    this.emu.keyboard_set_status(true);          // v86 drops keys while its keyboard is off (the screen not focused)
    this.typing = (this.typing || Promise.resolve()).then(async () => {
      for (let k = 0; k < text.length; k += 8) {
        if (!this.emu) return;
        this.emu.keyboard_set_status(true);
        this.emu.keyboard_send_text(text.slice(k, k + 8));
        await new Promise((r) => setTimeout(r, 120));
      }
    });
    return this.typing;
  }
  key() {
    const s = window.__foctExam;
    return s && s.on && s.id ? `exam-${s.id}` : "home";
  }

  enter() {
    this.el.querySelector("#dosLeft").appendChild(document.getElementById("editPane"));
    this.lab.views.bench.moveTo(this.el.querySelector("#dosBench"));
    if (!this.emu) this.start();
    this.timer = setInterval(() => this.tick(), 2000);
    this.devTimer = setInterval(() => { const now = performance.now() * 1000; this.lab.bench.tick(now); if (!this.el.querySelector("#dosBench").hidden) this.lab.views.bench.update(); }, 60);
  }
  leave() {
    clearInterval(this.timer); clearInterval(this.devTimer);
    this.tick(true);
    if (this.emu) this.emu.keyboard_set_status(false);
  }

  async start() {
    const help = this.el.querySelector("#dosHelp");
    help.textContent = "Starting DOS…";
    if (this.emu) { try { await this.save(); this.emu.destroy(); } catch { /* gone */ } this.emu = null; }
    // the files of A:
    const got = {};
    try {
      for (const f of FILES) {
        const r = await fetch(`${R}/dos/${f}`);
        if (!r.ok) throw new Error(f);
        got[f] = new Uint8Array(await r.arrayBuffer());
      }
    } catch (e) {
      help.innerHTML = `The DOS machine's files are not on this server (${esc(e.message)} is missing). On a lab server, the administrator runs <code>python tools/setup.py --only dos8086</code> once. (The online demo has the simulator and the trainer kit; the DOS machine is in the full version.)`;
      return;
    }
    const kernel = got["KERNEL.SYS"].slice();
    const cfg = findBytes(kernel, enc.encode("CONFIG"));
    if (cfg >= 0) { kernel[cfg + 9] = 0; kernel[cfg + 10] = 0; }            // no drive list, no F5/F8 wait
    const boot = assemble(BOOT);
    if (!boot.ok) { help.textContent = "The boot sector did not assemble: " + boot.errors[0].message; return; }
    const tools = [];
    for (const [name, mode] of [["MASM.COM", 1], ["TASM.COM", 1], ["LINK.COM", 2], ["TLINK.COM", 2], ["ML.COM", 3], ["GET.COM", 4]]) {
      const r = assemble(`MODE EQU ${mode}\n` + TOOL);
      if (!r.ok) { help.textContent = `${name} did not assemble: line ${r.errors[0].line}: ${r.errors[0].message}`; return; }
      tools.push({ name, data: r.image.slice(0x100) });
    }
    const files = [
      { name: "KERNEL.SYS", data: kernel, attr: 0x27 }, { name: "COMMAND.COM", data: got["COMMAND.COM"] },
      { name: "FDCONFIG.SYS", data: enc.encode(CONFIG) }, { name: "AUTOEXEC.BAT", data: enc.encode(AUTOEXEC) },
      { name: "JWASMR.EXE", data: got["JWASMR.EXE"] }, { name: "DEBUG.COM", data: got["DEBUG.COM"] }, { name: "EDIT.EXE", data: got["EDIT.EXE"] },
      { name: "EDIT.HLP", data: got["EDIT.HLP"] }, { name: "EXE2BIN.COM", data: got["EXE2BIN.COM"] }, ...tools,
    ];
    const bootSector = boot.image.slice(0x7C00, 0x7E00);
    const floppy = buildFat({ fat16: false, sectors: 2880, spc: 1, rootEntries: 224, spf: 9, hidden: 0, boot: bootSector, files, label: "FOCT 8086" });
    const k = floppy.placed["KERNEL.SYS"];
    const ks = boot.symbols.find((s) => s.name === "KSTART").off - 0x7C00, kc = boot.symbols.find((s) => s.name === "KCOUNT").off - 0x7C00;
    floppy.img[ks] = k.sector & 0xFF; floppy.img[ks + 1] = k.sector >> 8; floppy.img[kc] = k.sectors & 0xFF; floppy.img[kc + 1] = k.sectors >> 8;
    // the files of C: what was saved, then the tabs on top
    const saved = (await loadSaved(this.key())) || {};
    const c = new Map(Object.entries(saved).map(([n, d]) => [n, d instanceof Uint8Array ? d : new Uint8Array(d)]));
    this.synced = new Map();
    const skipped = [];
    for (const t of this.lab.tabs.tabs) {
      const n = t.name.toUpperCase();
      if (!NAME83.test(n)) { skipped.push(t.name); continue; }
      const text = t.model.getValue().replace(/\r?\n/g, "\r\n");
      c.set(n, enc.encode(text));
      this.synced.set(n, t.model.getValue());
    }
    this.disk = buildDisk([...c].map(([name, data]) => ({ name, data })));
    this.lastSave = "";
    const { V86 } = await import(`${R}/oslab/v86/libv86.mjs`);
    this.emu = new V86({
      wasm_path: `${R}/oslab/v86/v86.wasm`, memory_size: 16 * 1024 * 1024, vga_memory_size: 2 * 1024 * 1024,
      bios: { url: `${R}/oslab/v86/seabios.bin` }, vga_bios: { url: `${R}/oslab/v86/vgabios.bin` },
      fda: { buffer: floppy.img.buffer }, hda: { buffer: this.disk.buffer },
      screen_container: this.screen, autostart: true, acpi: false, disable_mouse: true, disable_speaker: true,
    });
    this.emu.add_listener("emulator-started", () => this.ports());
    help.innerHTML = `DOS: <code>MASM PROG</code>, <code>LINK PROG</code> (or <code>ML PROG</code> for both), then <code>PROG</code> runs it and <code>DEBUG PROG.EXE</code> traces it. Your tabs are the files of C:${skipped.length ? ` (not ${esc(skipped.join(", "))}: DOS names are at most 8 letters, a dot and 3)` : ""}. Click the screen to type. The boards are on <i>Boards</i>, on real time.`;
    setTimeout(() => this.screen.focus(), 400);
  }

  /** the bench's chips on the emulator's I/O ports. The BIOS's PCI probing at start-up clears handlers near FFFFH
   *  (it tries the devices' ports there), so they are put back after it, and checked again every two seconds. */
  benchPorts() {
    if (!this.emu || !this.emu.v86) return;
    const io = this.emu.v86.cpu.io, bench = this.lab.bench, now = () => performance.now() * 1000;
    for (const port of bench.ports.keys()) {
      if (io.ports[port] && io.ports[port].device === this) continue;
      io.register_read(port, this, () => { const v = bench.read(port, now()); return v === undefined ? 0xFF : v; }, () => (bench.read(port, now()) ?? 0xFF) | ((bench.read((port + 1) & 0xFFFF, now()) ?? 0xFF) << 8));
      io.register_write(port, this, (v) => bench.write(port, v & 0xFF, now()), (v) => { bench.write(port, v & 0xFF, now()); bench.write((port + 1) & 0xFFFF, (v >> 8) & 0xFF, now()); });
    }
  }

  /** the host link (and the bench) on the emulator's I/O ports */
  ports() {
    const io = this.emu.v86.cpu.io;
    this.benchPorts();
    for (const ms of [1000, 2500, 5000]) setTimeout(() => this.benchPorts(), ms);
    // host link: E1H commands (1 name follows on E0H, 2 get it, 3 kind of program), E0H data
    let name = [], out = [], status = [];
    io.register_write(0xE1, this, (v) => {
      if (v === 1) { name = []; out = []; status = []; }
      else if (v === 2) {
        const n = String.fromCharCode(...name).replace(/\0+$/, "").toUpperCase();
        const t = this.lab.tabs.tabs.find((x) => x.name.toUpperCase() === n);
        status = [this.kindOf(n).charCodeAt(0)];
        // DOS has the newest copy unless the tab changed since it was last written to (or read from) DOS
        const fromDisk = readDisk(this.disk).get(n);
        const diskText = fromDisk ? new TextDecoder("latin1").decode(fromDisk).replace(/\r\n/g, "\n") : null;
        if (diskText != null && diskText !== this.synced.get(n) && t && t.model.getValue() === this.synced.get(n)) {
          this.synced.set(n, diskText);
          if (TEXT.test(n)) t.model.setValue(diskText);
        }
        if (t && t.model.getValue() !== diskText) {
          const bytes = enc.encode(t.model.getValue().replace(/\r?\n/g, "\r\n"));
          status.push(1);
          out = [bytes.length & 0xFF, (bytes.length >> 8) & 0xFF, (bytes.length >> 16) & 0xFF, 0, ...bytes];
          this.synced.set(n, t.model.getValue());
        } else status.push(0);
      } else if (v === 3) status = [this.kindOf(String.fromCharCode(...name).replace(/\0+$/, "")).charCodeAt(0)];
    });
    io.register_write(0xE0, this, (v) => { if (name.length < 80) name.push(v); });
    io.register_read(0xE1, this, () => (status.length ? status.shift() : 0));
    io.register_read(0xE0, this, () => (out.length ? out.shift() : 0));
  }

  /** copy changed text files from C: into the tabs, and keep C:'s files in this browser */
  tick(force = false) {
    if (!this.emu || !this.disk) return;
    this.benchPorts();
    const files = readDisk(this.disk);
    for (const [n, data] of files) {
      if (!TEXT.test(n) || data.length > 300 * 1024 || data.subarray(0, 4096).includes(0)) continue;
      const text = new TextDecoder("latin1").decode(data).replace(/\r\n/g, "\n").replace(/\x1A$/, "");
      if (text === this.synced.get(n)) continue;
      const t = this.lab.tabs.tabs.find((x) => x.name.toUpperCase() === n);
      if (t && this.synced.has(n) && t.model.getValue() !== this.synced.get(n)) continue;   // both changed: the tab wins at the next MASM / LINK
      this.synced.set(n, text);
      if (!t) this.lab.tabs.add(n, text, { activate: false });
      else if (t.model.getValue() !== text) t.model.setValue(text);
      this.lab.tabs.saveNow();
    }
    this.save(files, force);
  }
  async save(files = null, force = false) {
    if (!this.disk) return;
    files = files || readDisk(this.disk);
    let sig = "";
    for (const [n, d] of files) sig += `${n}:${d.length}:${d[0] ?? 0}:${d[d.length >> 1] ?? 0}:${d[d.length - 1] ?? 0};`;
    if (sig === this.lastSave && !force) return;
    this.lastSave = sig;
    await saveFiles(this.key(), Object.fromEntries(files));
  }

  async files() {
    if (!this.disk) return;
    const files = readDisk(this.disk);
    const list = [...files].sort((a, b) => a[0].localeCompare(b[0]));
    const v = await modal({
      title: "Files on C:",
      html: `<p class="intro">Click a file to download it. .ASM, .INC and .TXT files are also your tabs.</p><div style="display:flex;flex-wrap:wrap;gap:6px">${list.map(([n, d]) => `<button class="btn btn-sm" data-dl="${esc(n)}">${esc(n)} (${d.length} bytes)</button>`).join("") || "No files yet."}</div>`,
      actions: [{ label: "Close", value: null }],
      body: null,
    });
    void v;
  }
}

function findBytes(hay, needle) {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    return i;
  }
  return -1;
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-dl]");
  if (!b || !window.i8086 || !window.i8086.views.dos || !window.i8086.views.dos.disk) return;
  const files = readDisk(window.i8086.views.dos.disk), d = files.get(b.dataset.dl);
  if (d) downloadBlob(b.dataset.dl, new Blob([d]));
});
