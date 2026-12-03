// FoCT Virtual Labs - System Software Lab: hints and "Check my work". A check builds the student's program in the
// machine (tcc, or gcc, g++ or python3), runs it on the practical's sample input and on inputs the student has not
// seen, each in a folder of its own, and compares what it prints (and the files it writes) with what the reference
// tools (tools.js) produce. The comparisons ignore layout: separators, capitals, leading zeros and extra columns.
// During an exam the lab server sends this file without checks or hints (server/exam_mode.py).
import { assemblePseudo, macroProcess, assembleSic, loadObject, parseObject, hx } from "./tools.js";
import { PRACTICALS, inputsOf } from "./practicals.js";

// ---------------------------------------------------------------- running things in the machine
const b64 = (s) => { let bin = ""; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };
const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const HEAD = String.raw`D=/tmp/foct-check; rm -rf $D; mkdir -p $D/src $D/bin; cp -a /root/. $D/src/ 2>/dev/null; cd $D
export PATH=$D/bin:$PATH
B() {   # build NAME from NAME.c, NAME.cpp or NAME.py
    local n=$1
    if [ -f src/$n.c ]; then
        tcc -w -o bin/$n src/$n.c -lm >/dev/null 2>&1 || gcc -w -o bin/$n src/$n.c -lm >$D/build.txt 2>&1 || { echo "@@BUILD $n failed"; head -c 3000 $D/build.txt; echo; return 1; }
    elif [ -f src/$n.cpp ]; then
        g++ -w -o bin/$n src/$n.cpp >$D/build.txt 2>&1 || { echo "@@BUILD $n failed"; head -c 3000 $D/build.txt; echo; return 1; }
    elif [ -f src/$n.py ]; then printf '#!/bin/sh\nexec python3 %s "$@"\n' "$D/src/$n.py" > bin/$n; chmod +x bin/$n
    else echo "@@BUILD $n missing"; return 1; fi
    echo "@@BUILD $n ok"
}
put() { printf %s "$2" | base64 -d > "$1"; }
T() { mkdir -p $D/t$1; cd $D/t$1; }
show() {   # what the test's programs printed, and the files they made
    echo "@@T $1"
    for f in $(ls -A); do
        case " $(cat .inputs 2>/dev/null) " in *" $f "*) continue ;; esac
        [ -f "$f" ] || continue
        case "$f" in .inputs) continue ;; esac
        echo "@@F $f"; head -c 60000 "$f"; echo
    done
    cd $D
}
`;

/** Runs a check script in the machine -> { builds: {name: "ok"|"missing"|"failed"}, buildLog, tests: [{ files: {name: text} }] } */
async function execute(env, body) {
  const r = await env.run(HEAD + body, 170000);
  const out = { builds: {}, buildLog: "", tests: [], raw: r.out };
  let test = null, file = null, building = false;
  for (const line of r.out.split("\n")) {
    let m;
    if ((m = /^@@BUILD (\S+) (\S+)/.exec(line))) { out.builds[m[1]] = m[2]; building = m[2] === "failed"; continue; }
    if ((m = /^@@T (\d+)/.exec(line))) { test = { files: {} }; out.tests[Number(m[1])] = test; file = null; building = false; continue; }
    if ((m = /^@@F (.+)$/.exec(line)) && test) { file = m[1]; test.files[file] = ""; continue; }
    if (file && test) test.files[file] += line + "\n";
    else if (building) out.buildLog += line + "\n";
  }
  return out;
}

/** A test folder: the input files, then the commands. */
function testScript(k, files, commands) {
  const names = Object.keys(files);
  return `T ${k}\n` + names.map((n) => `put ${q(n)} ${q(b64(files[n]))}`).join("\n") +
    `\nls -A > .inputs\n${commands}\nshow ${k}\n`;
}
const run1 = (prog, args, stdin, out = ".out") => `timeout 10 ${prog} ${args} < ${stdin} > ${out} 2>&1; echo "exit $?" >> ${out}`;

// ---------------------------------------------------------------- reading what a program printed
const allText = (t) => Object.values(t?.files || {}).join("\n");
const textOf = (t, name) => (t?.files || {})[name] || "";
const rawTokens = (line) => (line.toUpperCase().match(/[A-Z_][A-Z0-9_]*|\d+/g) || []).map((x) => (/^\d+$/.test(x) ? String(Number(x)) : x));
const decTokens = (line) => rawTokens(line).filter((x) => !["RG", "R", "REG", "CC"].includes(x));   // (RG,01) is 1
const hexTokens = (line) => (line.toUpperCase().replace(/0X(?=[0-9A-F])/g, "").match(/[A-Z0-9_]+/g) || []);
function contiguous(tokens, want) {
  outer: for (let i = 0; i + want.length <= tokens.length; i++) {
    for (let j = 0; j < want.length; j++) if (tokens[i + j] !== want[j]) continue outer;
    return true;
  }
  return false;
}
/** Each wanted token list is found, in order, on lines of the text (one line each, later lines for later wants). */
function inOrder(text, wants, tokenize = decTokens) {
  const lines = text.split("\n").map(tokenize);
  let at = 0;
  const missing = [];
  for (const w of wants) {
    let k = at;
    while (k < lines.length && !contiguous(lines[k], w.tokens)) k++;
    if (k < lines.length) at = k + 1; else missing.push(w.label);
  }
  return missing;
}
/** A line holds the name and the number (hex or decimal), the number after the name. */
function pairOnLine(text, name, value, hexValues) {
  return text.split("\n").some((line) => {
    const t = hexTokens(line);
    const i = t.indexOf(name.toUpperCase());
    if (i < 0) return false;
    return t.slice(i + 1).some((x) => (hexValues ? /^[0-9A-F]+$/.test(x) && parseInt(x, 16) === value : /^\d+$/.test(x) && Number(x) === value));
  });
}
/** The memory a program printed: lines starting with an address, then bytes (in groups of any even length). */
function readDump(text) {
  const mem = new Map();
  for (const raw of text.split("\n")) {
    const t = raw.trim().replace(/^0x/i, "").split(/[\s:|^,=]+/).filter(Boolean);
    if (t.length < 2 || !/^[0-9A-Fa-f]{4,6}$/.test(t[0])) continue;
    let a = parseInt(t[0], 16);
    for (const g of t.slice(1)) {                    // bytes; xx, .. or -- for a byte that was not loaded
      const s = g.replace(/^0x/i, "");
      if (!/^[0-9A-Fa-fxX.\-]+$/.test(s) || s.length % 2) break;
      for (let k = 0; k < s.length; k += 2, a++) {
        const pair = s.slice(k, k + 2);
        if (/^[0-9A-Fa-f]{2}$/.test(pair)) mem.set(a, parseInt(pair, 16));
      }
    }
  }
  return mem;
}
function compareMemory(got, want) {
  let first = null, same = 0;
  for (const [a, v] of [...want].sort((x, y) => x[0] - y[0])) {
    if (got.get(a) === v) same++;
    else if (first == null) first = { a, want: v, got: got.get(a) };
  }
  return { ok: first == null && want.size > 0, same, total: want.size, first };
}
const objectLines = (text) => text.split("\n").filter((l) => /^\s*[HTEMDR](\^|\s|[0-9A-Z])/.test(l) && /^\s*H|\^|^\s*[TEMDR][0-9A-F]{6}|^\s*E\s*$/i.test(l.trim())).join("\n");

// result lines
const ok = (text) => ({ kind: "ok", text });
const no = (text) => ({ kind: "no", text });
const note = (text) => ({ kind: "note", text });
const buildResult = (r, names) => {
  const out = [];
  for (const n of names) {
    const b = r.builds[n];
    if (b === "missing") out.push(no(`There is no ${n}.c (or ${n}.cpp or ${n}.py) in your files`));
    else if (b === "failed") out.push(no(`${n} does not compile: ${(r.buildLog.split("\n").find((l) => /error/i.test(l)) || r.buildLog.split("\n")[0] || "").slice(0, 200)}`));
  }
  return out;
};
const pick = (r, a, b) => (r.builds[a] === "ok" ? a : r.builds[b] === "ok" ? b : null);

// ---------------------------------------------------------------- the hidden test inputs
const PSEUDO2 = `        START   100
        READ    X
        READ    Y
        MOVER   AREG, X
        ADD     AREG, Y
        ADD     AREG, ='10'
        MOVEM   AREG, RESULT
        COMP    AREG, ='100'
        BC      GT, BIG
        PRINT   RESULT
        STOP
BIG     MOVER   BREG, ='1'
        PRINT   RESULT
        STOP
        LTORG
X       DS      1
Y       DS      1
RESULT  DS      1
ONE     DC      '1'
        END
`;
const MACRO2 = `MACRO
SWAP    &P, &Q, &TMP=DREG
        MOVER   &TMP, &P
        MOVEM   &TMP, &Q
MEND
MACRO
CLEARM  &A, &REG=BREG
        MOVER   &REG, ='0'
        MOVEM   &REG, &A
MEND
        START   300
        SWAP    X, Y
        SWAP    Y, X, TMP=CREG
        CLEARM  X
        CLEARM  Y, REG=AREG
        STOP
X       DS      1
Y       DS      1
        END
`;
const SIC2 = `SUMUP   START   2000
FIRST   LDX     ZERO
        LDA     ZERO
LOOP    ADD     TABLE,X
        TIX     COUNT
        JLT     LOOP
        STA     TOTAL
        RSUB
TABLE   RESW    10
COUNT   WORD    10
ZERO    WORD    0
TOTAL   RESW    1
MSG     BYTE    C'SUM'
DEV     BYTE    X'05'
        END     FIRST
`;
const PROGS = `PROGA   START   0
        EXTDEF  LISTA,ENDA
        EXTREF  LISTB,ENDB,LISTC,ENDC
REF1    LDA     LISTA
REF2    +LDT    LISTB+4
REF3    LDX     #ENDA-LISTA
LISTA   EQU     *
        WORD    5
ENDA    EQU     *
REF4    WORD    ENDA-LISTA+LISTC
REF5    WORD    ENDC-LISTC-10
REF6    WORD    LISTB-LISTA
        END     REF1
PROGB   CSECT
        EXTDEF  LISTB,ENDB
        EXTREF  LISTA,ENDA,LISTC,ENDC
REF1    +LDA    LISTA
REF2    LDT     LISTB+4
REF3    +LDX    #ENDA-LISTA
LISTB   EQU     *
        WORD    7
ENDB    EQU     *
REF4    WORD    ENDA-LISTA+LISTC
REF5    WORD    ENDC-LISTC-10
PROGC   CSECT
        EXTDEF  LISTC,ENDC
        EXTREF  LISTA,ENDA,LISTB,ENDB
REF1    +LDA    LISTA
REF2    +LDT    LISTB+4
LISTC   EQU     *
        WORD    9
ENDC    EQU     *
REF4    WORD    ENDA-LISTA+LISTC
REF5    WORD    ENDB-LISTB-10
        END
`;
const LEX2 = `#include <stdio.h>
int square(int x) { return x * x; }
int main(void) {
    char c = 'a';
    double big = 3.75;
    while (c != 'z') c++;   /* to z */
    if (square(4) >= 16 && big < 4.0) printf("yes");
    return 0;
}
`;

// ---------------------------------------------------------------- the checks
const SAMPLE = (id) => inputsOf(PRACTICALS.find((p) => p.id === id));

function pseudoChecks(text, ref, label) {
  const out = [];
  const missSym = ref.symtab.filter((s) => !pairOnLine(text, s.name, s.address, false));
  out.push(missSym.length ? no(`${label}: SYMTAB, not found with the right address: ${missSym.map((s) => `${s.name} (${s.address})`).join(", ")}`)
                          : ok(`${label}: SYMTAB, all ${ref.symtab.length} symbols with their addresses`));
  const missLit = ref.littab.filter((l) => !text.split("\n").some((line) => contiguous(decTokens(line), [String(Number(l.value)), String(l.address)]) ||
    (decTokens(line).includes(String(Number(l.value))) && decTokens(line).includes(String(l.address)))));
  out.push(missLit.length ? no(`${label}: LITTAB, not found with the right address: ${missLit.map((l) => `${l.literal} (${l.address})`).join(", ")}`)
                          : ok(`${label}: LITTAB, all ${ref.littab.length} literals with their addresses`));
  const wants = ref.rows.filter((r) => r.ic && !r.literal).map((r) => {
    const t = decTokens(r.ic);
    return { tokens: t[0] === "AD" ? t.slice(0, 2) : t, label: `${r.source} → ${r.ic}` };
  });
  const miss = inOrder(text, wants);
  out.push(miss.length ? no(`${label}: intermediate code, not found (in order): ${miss.slice(0, 3).join("; ")}${miss.length > 3 ? ` and ${miss.length - 3} more` : ""}`)
                       : ok(`${label}: the intermediate code of all ${wants.length} statements`));
  return out;
}

function codeChecks(text, ref, label) {
  const lines = text.split("\n").map(decTokens);
  const used = new Set(), miss = [];
  for (const r of ref.rows.filter((x) => x.code)) {
    const [, op, reg, addr] = r.code.split(" ");
    const want = [String(Number(op)), String(Number(reg)), String(Number(addr))];
    const k = lines.findIndex((t, i) => !used.has(i) && contiguous(t, want));
    if (k < 0) miss.push(`${r.lc}: ${r.code}`); else used.add(k);
  }
  const n = ref.rows.filter((x) => x.code).length;
  return [miss.length ? no(`${label}: machine code, not found: ${miss.slice(0, 4).join("; ")}${miss.length > 4 ? ` and ${miss.length - 4} more` : ""}`)
                      : ok(`${label}: the machine code of all ${n} instructions and constants`)];
}

const MDT_FORM = (s) => s.toUpperCase().replace(/\(\s*P\s*,\s*(\d+)\s*\)|[#?&](\d+)|\bARG(\d+)\b|\bP\s*(\d+)\b/g, (a, b, c, d, e) => ` P${Number(b || c || d || e)} `);

function macroPass1Checks(text, ref, label) {
  const out = [];
  const missM = ref.mnt.filter((m) => !text.split("\n").some((line) => {
    const t = rawTokens(line), i = t.indexOf(m.name);
    return i >= 0 && t.slice(i + 1).includes(String(m.pp)) && t.slice(i + 1).includes(String(m.kp));
  }));
  out.push(missM.length ? no(`${label}: MNT, not found with their numbers of parameters: ${missM.map((m) => `${m.name} (#PP ${m.pp}, #KP ${m.kp})`).join(", ")}`)
                        : ok(`${label}: MNT, all ${ref.mnt.length} macros with their numbers of parameters`));
  const missD = inOrder(MDT_FORM(text), ref.mdt.map((m) => ({ tokens: rawTokens(MDT_FORM(m.text)), label: m.text })), rawTokens);
  out.push(missD.length ? no(`${label}: MDT, not found (in order): ${missD.slice(0, 3).join("; ")}`)
                        : ok(`${label}: MDT, all ${ref.mdt.length} model statements with (P,n) for the parameters`));
  const missK = ref.kpdtab.filter((k) => !text.split("\n").some((line) => contiguous(rawTokens(line), [k.name, ...rawTokens(k.default)])));
  out.push(missK.length ? no(`${label}: KPDTAB, not found: ${missK.map((k) => `${k.name}=${k.default}`).join(", ")}`)
                        : ok(`${label}: KPDTAB, the keyword parameters and their defaults`));
  const missI = inOrder(text, ref.ic.filter((l) => l.trim()).map((l) => ({ tokens: rawTokens(l), label: l.trim() })), rawTokens);
  out.push(missI.length ? no(`${label}: the intermediate code (the program without definitions), not found: ${missI.slice(0, 3).join("; ")}`)
                        : ok(`${label}: the intermediate code, the program without the definitions`));
  return out;
}

function expansionChecks(text, ref, label) {
  const wants = ref.expanded.filter((l) => l.startsWith("+")).map((l) => ({ tokens: rawTokens(l.replace(/^\+\s*/, "")), label: l }));
  const miss = inOrder(text, wants, rawTokens);
  return [miss.length ? no(`${label}: the expansion, not found (in order): ${miss.slice(0, 3).join("; ")}${miss.length > 3 ? ` and ${miss.length - 3} more` : ""}`)
                      : ok(`${label}: all ${wants.length} lines the macro calls expand to, with the right parameters`)];
}

function sicPass1Checks(text, ref, label) {
  const s = ref.sections[0], out = [];
  const miss = s.symtab.filter((x) => !pairOnLine(text, x.name, x.value, true));
  out.push(miss.length ? no(`${label}: SYMTAB, not found with the right address (hex): ${miss.slice(0, 6).map((x) => `${x.name} ${hx(x.value, 4)}`).join(", ")}${miss.length > 6 ? " ..." : ""}`)
                       : ok(`${label}: SYMTAB, all ${s.symtab.length} symbols with their addresses`));
  const len = hx(s.length, 4);
  out.push(hexTokens(text).some((t) => /^[0-9A-F]+$/.test(t) && parseInt(t, 16) === s.length && t.length >= 2)
    ? ok(`${label}: the program's length, ${len}`) : no(`${label}: the program's length (${len} in hex) is not printed`));
  return out;
}

function objectChecks(text, refObject, label) {
  const want = loadObject(refObject), mine = parseObject(objectLines(text));
  if (!mine.sections.length) return [no(`${label}: no object program (an H record, T records, an E record) was printed`)];
  const got = loadObject(objectLines(text)), out = [];
  const h = mine.sections[0], wh = parseObject(refObject).sections[0];
  out.push(h.name === wh.name && h.start === wh.start && h.length === wh.length
    ? ok(`${label}: the Header record: ${wh.name}, start ${hx(wh.start, 6)}, length ${hx(wh.length, 6)}`)
    : no(`${label}: the Header record should be name ${wh.name}, start ${hx(wh.start, 6)}, length ${hx(wh.length, 6)} (it is ${h.name || "?"}, ${hx(h.start, 6)}, ${hx(h.length, 6)})`));
  const c = compareMemory(got.memory, want.memory);
  out.push(c.ok ? ok(`${label}: the Text records fill memory as they should (${c.total} bytes)`)
    : no(`${label}: the Text records: ${c.same} of ${c.total} bytes right; the first difference is at ${hx(c.first.a, 6)} (${hx(c.first.want, 2)} expected, ${c.first.got == null ? "nothing" : hx(c.first.got, 2)} there)`));
  out.push(got.start === want.start ? ok(`${label}: the End record starts execution at ${hx(want.start, 6)}`)
                                    : no(`${label}: the End record should give ${hx(want.start, 6)}`));
  return out;
}

function memoryChecks(text, want, label) {
  const c = compareMemory(readDump(text), want);
  return [c.ok ? ok(`${label}: the memory it shows is right (${c.total} bytes)`)
    : no(`${label}: memory: ${c.same} of ${c.total} bytes right; the first difference is at ${hx(c.first.a, 6)} (${hx(c.first.want, 2)} expected, ${c.first.got == null ? "not shown" : hx(c.first.got, 2)})`)];
}

const LEX_CLASSES = {
  keyword: /keyword|reserved/i, identifier: /identifier|\bid\b|variable/i, constant: /constant|number|numeric|integer|float|literal|char/i,
  string: /string|literal/i, operator: /operator/i, special: /special|symbol|punctuat|separator|delimiter/i,
};
function lexChecks(text, source, label) {
  const want = [];
  const kw = new Set("auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while".split(" "));
  const src = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ").replace(/^#.*$/gm, " ");
  for (const m of src.matchAll(/"(?:\\.|[^"])*"|'(?:\\.|[^'])'|\d+\.\d+|\d+|[A-Za-z_]\w*|&&|\|\||[<>=!]=|\+\+|--|[-+*\/%=<>!&|]|[(){}\[\];,]/g)) {
    const t = m[0];
    const cls = t.startsWith('"') ? "string" : t.startsWith("'") || /^\d/.test(t) ? "constant" : /^[A-Za-z_]/.test(t) ? (kw.has(t) ? "keyword" : "identifier")
      : /^[(){}\[\];,]$/.test(t) ? "special" : "operator";
    if (!want.some((w) => w.t === t)) want.push({ t, cls });
  }
  const lines = text.split("\n");
  const found = want.filter((w) => lines.some((l) => l.includes(w.t) && LEX_CLASSES[w.cls].test(l.replace(w.t, ""))));
  const share = found.length / want.length;
  const missed = want.filter((w) => !found.includes(w)).slice(0, 6).map((w) => `${w.t} (${w.cls === "special" ? "special symbol" : w.cls})`);
  return [share >= 0.85 ? ok(`${label}: ${found.length} of the ${want.length} different tokens, each with its class`)
                        : no(`${label}: only ${found.length} of the ${want.length} different tokens were found with their class. Not: ${missed.join(", ")}`)];
}

const S = (prog, name) => `[ -x $D/bin/${prog} ] && ${run1(`$D/bin/${prog}`, name, name)}`;

export const CHECKS = {
  "1": {
    hint: `Keep the symbols in an array of structures (name, address), or a hash table. Read a line with
      <code>fgets</code> and split it with <code>sscanf(line, "%s %s %d", cmd, name, &amp;addr)</code>; compare the command with
      <code>strcmp</code>. Searching is a loop over the table (or the hash of the name).`,
    async run(env) {
      const cmds = "insert ALPHA 1000\ninsert BETA 1003\ninsert GAMMA 1006\nsearch BETA\nmodify BETA 2000\nsearch BETA\ndelete ALPHA\nsearch ALPHA\ninsert BETA 4000\ndisplay\nquit\n";
      const cmds2 = "insert X1 500\ninsert Y2 504\nsearch Y2\ninsert Z3 508\nmodify X1 700\ndelete Y2\nsearch Y2\nsearch X1\ndisplay\nquit\n";
      const r = await execute(env, "B symtab\n" + testScript(1, { "commands.txt": cmds }, run1("$D/bin/symtab", "commands.txt", "commands.txt")) +
        testScript(2, { "commands.txt": cmds2 }, run1("$D/bin/symtab", "commands.txt", "commands.txt")));
      const out = buildResult(r, ["symtab"]);
      if (out.length) return { results: out, raw: r };
      const t1 = textOf(r.tests[1], ".out"), t2 = textOf(r.tests[2], ".out");
      const lines1 = t1.split("\n"), lines2 = t2.split("\n");
      const has = (lines, a, b) => lines.some((l) => { const t = rawTokens(l); return t.includes(a) && (b == null || t.includes(b)); });
      out.push(has(lines1, "BETA", "1003") && has(lines1, "BETA", "2000") ? ok("search finds a symbol, and modify changes its address") : no("search BETA should print 1003, and 2000 after modify"));
      out.push(/not\s*found|no such|absent|does not exist/i.test(t1) ? ok("search says when a symbol is not there") : no("search ALPHA, after delete ALPHA, should say not found"));
      out.push(/already|duplicate|exists|twice/i.test(t1) ? ok("inserting a name that is there already is refused") : no("insert BETA a second time should be refused (already there)"));
      const disp2 = lines2.slice(lines2.findIndex((l) => /display/i.test(l)) + 1);
      out.push(has(lines2, "X1", "700") && has(lines2, "Z3", "508") && !lines2.slice(lines2.length - 6).some((l) => rawTokens(l).includes("Y2") && rawTokens(l).includes("504") && !/not/i.test(l))
        ? ok("another set of commands works too (display shows the table as it is)") : no("with other commands: display should show X1 700 and Z3 508, and Y2 should be gone"));
      return { results: out, raw: r, disp2 };
    },
  },
  "2": {
    hint: `Keep LC (the location counter), SYMTAB, LITTAB and POOLTAB as arrays of structures. For each line, split it
      into label, mnemonic and operands; look the mnemonic up in a table with its class (IS, AD or DL) and code. A label gets
      the current LC; <code>='5'</code> goes into LITTAB, and LTORG and END give the literals of the pool their addresses.
      Print each statement's intermediate code as you go, and write the tables to files for Pass II.`,
    async run(env) {
      const tests = [SAMPLE("2")["input.asm"], PSEUDO2];
      const body = "B pass1\n" + tests.map((src, k) => testScript(k + 1, { "input.asm": src }, run1("$D/bin/pass1", "input.asm", "input.asm"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["pass1"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((src, k) => out.push(...pseudoChecks(allText(r.tests[k + 1]), assemblePseudo(src), k ? "A program you have not seen" : "input.asm")));
      return { results: out, raw: r };
    },
  },
  "3": {
    hint: `Read back what Pass I wrote: the intermediate code line by line, and SYMTAB and LITTAB. For
      <code>(IS,04) (1) (S,02)</code>, the code is the opcode 04, the register 1 and the address of symbol 2. A
      <code>(DL,01) (C,5)</code> is the constant 5; DS gives no code but moves LC.`,
    async run(env) {
      const tests = [SAMPLE("3")["input.asm"], PSEUDO2];
      const body = "B pass1; B pass2; B assembler\n" + tests.map((src, k) => testScript(k + 1, { "input.asm": src },
        `if [ -x $D/bin/pass1 ] && [ -x $D/bin/pass2 ]; then ${run1("$D/bin/pass1", "input.asm", "input.asm", ".out1")}; ${run1("$D/bin/pass2", "input.asm", "/dev/null")}; else ${run1("$D/bin/assembler", "input.asm", "input.asm")}; fi`)).join("");
      const r = await execute(env, body);
      const two = r.builds.pass1 === "ok" && r.builds.pass2 === "ok";
      if (!two && r.builds.assembler !== "ok") {
        return { results: r.builds.pass2 === "failed" || r.builds.pass1 === "failed" ? buildResult(r, ["pass1", "pass2"]) : [no("There is no pass2.c (with your pass1.c), nor an assembler.c with both passes")], raw: r };
      }
      const out = [];
      tests.forEach((src, k) => out.push(...codeChecks(two ? textOf(r.tests[k + 1], ".out") + "\n" + Object.entries(r.tests[k + 1].files).filter(([n]) => n !== ".out1" && n !== ".out").map(([, t]) => t).join("\n") : allText(r.tests[k + 1]),
        assemblePseudo(src), k ? "A program you have not seen" : "input.asm")));
      return { results: out, raw: r };
    },
  },
  "4": {
    hint: `Read the program line by line. After MACRO, the next line is the prototype: its name goes into MNT, its
      parameters into PNTAB (keyword ones, with <code>=</code>, also into KPDTAB with their defaults). Each following line until
      MEND goes into MDT with every <code>&amp;NAME</code> replaced by <code>(P,n)</code>, n being its place in PNTAB.
      Everything outside definitions is the intermediate code.`,
    async run(env) {
      const tests = [SAMPLE("4")["macro.asm"], MACRO2];
      const body = "B macro1\n" + tests.map((src, k) => testScript(k + 1, { "macro.asm": src }, run1("$D/bin/macro1", "macro.asm", "macro.asm"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["macro1"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((src, k) => out.push(...macroPass1Checks(allText(r.tests[k + 1]), macroProcess(src), k ? "A program you have not seen" : "macro.asm")));
      return { results: out, raw: r };
    },
  },
  "5": {
    hint: `For each line of the intermediate code, look its mnemonic up in MNT. For a call, fill APTAB: the positional
      arguments in order, <code>NAME=value</code> into the keyword parameter's place, and the defaults from KPDTAB for those
      not given. Then copy the model statements from MDTP until MEND, replacing each <code>(P,n)</code> with APTAB's n-th
      entry.`,
    async run(env) {
      const tests = [SAMPLE("5")["macro.asm"], MACRO2];
      const body = "B macro1; B macro2; B macro\n" + tests.map((src, k) => testScript(k + 1, { "macro.asm": src },
        `if [ -x $D/bin/macro1 ] && [ -x $D/bin/macro2 ]; then ${run1("$D/bin/macro1", "macro.asm", "macro.asm", ".out1")}; ${run1("$D/bin/macro2", "macro.asm", "/dev/null")}; else ${run1("$D/bin/macro", "macro.asm", "macro.asm")}; fi`)).join("");
      const r = await execute(env, body);
      const two = r.builds.macro1 === "ok" && r.builds.macro2 === "ok";
      if (!two && r.builds.macro !== "ok") return { results: [no("There is no macro2.c (with your macro1.c), nor a macro.c with both passes")], raw: r };
      const out = [];
      tests.forEach((src, k) => out.push(...expansionChecks(two ? Object.entries(r.tests[k + 1].files).filter(([n]) => n !== ".out1").map(([, t]) => t).join("\n") : allText(r.tests[k + 1]),
        macroProcess(src), k ? "A program you have not seen" : "macro.asm")));
      return { results: out, raw: r };
    },
  },
  "6": {
    hint: `LOCCTR starts at START's address (hex). For each line: a label goes into SYMTAB with LOCCTR (an error if it is
      there already); then LOCCTR grows by 3 for an instruction (look it up in OPTAB, from <code>optab.txt</code>) or WORD,
      3 &times; n for RESW n, n for RESB n, and the constant's length for BYTE. Write each line with its address to the
      intermediate file; at END, the length is LOCCTR minus the start.`,
    async run(env) {
      const smp = SAMPLE("6"), tests = [smp["copy.asm"], SIC2];
      const body = "B sicpass1\n" + tests.map((src, k) => testScript(k + 1, { "copy.asm": src, "optab.txt": smp["optab.txt"] }, run1("$D/bin/sicpass1", "copy.asm", "copy.asm"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["sicpass1"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((src, k) => out.push(...sicPass1Checks(allText(r.tests[k + 1]), assembleSic(src, { xe: false }), k ? "A program you have not seen" : "copy.asm")));
      return { results: out, raw: r };
    },
  },
  "7": {
    hint: `Read the intermediate file and SYMTAB. For an instruction, the object code is the opcode (2 hex digits)
      followed by the address of the operand (4 hex digits), with 8000 added for <code>,X</code>. BYTE and WORD give their
      constant. Collect object codes into a Text record until it holds 30 bytes (1E) or a RESW/RESB breaks the run;
      then start a new one. H first, E (with the first instruction's address) last.`,
    async run(env) {
      const smp = SAMPLE("7"), tests = [smp["copy.asm"], SIC2];
      const body = "B sicpass1; B sicpass2; B sicasm\n" + tests.map((src, k) => testScript(k + 1, { "copy.asm": src, "optab.txt": smp["optab.txt"] },
        `if [ -x $D/bin/sicpass1 ] && [ -x $D/bin/sicpass2 ]; then ${run1("$D/bin/sicpass1", "copy.asm", "copy.asm", ".out1")}; ${run1("$D/bin/sicpass2", "copy.asm", "/dev/null")}; else ${run1("$D/bin/sicasm", "copy.asm", "copy.asm")}; fi`)).join("");
      const r = await execute(env, body);
      const two = r.builds.sicpass1 === "ok" && r.builds.sicpass2 === "ok";
      if (!two && r.builds.sicasm !== "ok") return { results: [no("There is no sicpass2.c (with your sicpass1.c), nor a sicasm.c with both passes")], raw: r };
      const out = [];
      tests.forEach((src, k) => {
        const files = r.tests[k + 1]?.files || {};
        const text = two ? Object.entries(files).filter(([n]) => n !== ".out1").map(([, t]) => t).join("\n") : allText(r.tests[k + 1]);
        out.push(...objectChecks(text, assembleSic(src, { xe: false }).object, k ? "A program you have not seen" : "copy.asm"));
      });
      return { results: out, raw: r };
    },
  },
  "8": {
    hint: `When an instruction uses a symbol that is not defined yet, put the address of its operand field on that
      symbol's list (in SYMTAB) and write 0000 for now. When the symbol is defined, end the current Text record and write a
      small Text record for each address on the list, holding the symbol's address. A loader then fills memory as if the
      program had been assembled in two passes.`,
    async run(env) {
      const smp = SAMPLE("8"), tests = [smp["copy.asm"], SIC2];
      const body = "B onepass\n" + tests.map((src, k) => testScript(k + 1, { "copy.asm": src, "optab.txt": smp["optab.txt"] }, run1("$D/bin/onepass", "copy.asm", "copy.asm"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["onepass"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((src, k) => out.push(...objectChecks(allText(r.tests[k + 1]), assembleSic(src, { xe: false }).object, k ? "A program you have not seen" : "copy.asm")));
      return { results: out, raw: r };
    },
  },
  "9": {
    hint: `Read the object program line by line. H: the program's name, start and length. Each T record: the start
      address (6 hex digits), the length (2), then pairs of hex digits, each a byte: store byte k at start + k. E: where
      execution begins. Print the memory from the first to the last address loaded.`,
    async run(env) {
      const tests = [SAMPLE("9")["abs.obj"], assembleSic(SIC2, { xe: false }).object];
      const body = "B absloader\n" + tests.map((obj, k) => testScript(k + 1, { "abs.obj": obj }, run1("$D/bin/absloader", "abs.obj", "abs.obj"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["absloader"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((obj, k) => out.push(...memoryChecks(allText(r.tests[k + 1]), loadObject(obj).memory, k ? "An object program you have not seen" : "abs.obj")));
      return { results: out, raw: r };
    },
  },
  "10": {
    hint: `The difference between the load address (from the command line, <code>strtol(argv[2], NULL, 16)</code>) and
      the Header record's start moves every Text record. For a Modification record <code>M^000007^05</code>, the 5 half-bytes
      at address 7 (moved too) are a field: add the load address to it, keeping the rest of the byte.`,
    async run(env) {
      const fig = SAMPLE("10")["reloc.obj"];
      const tests = [[fig, 0x4000], [fig, 0x7C30]];
      const body = "B relocloader\n" + tests.map(([obj, at], k) => testScript(k + 1, { "reloc.obj": obj }, `echo ${hx(at, 4)} > .addr; timeout 10 $D/bin/relocloader reloc.obj ${hx(at, 4)} < .addr > .out 2>&1`)).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["relocloader"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach(([obj, at], k) => out.push(...memoryChecks(allText(r.tests[k + 1]).replace(/^\d+\s*$/m, ""), loadObject(obj, { kind: "relocating", address: at }).memory, `Loaded at ${hx(at, 4)}`)));
      return { results: out, raw: r };
    },
  },
  "11": {
    hint: `Pass 1: CSADDR starts at the load address; each H record's section goes into ESTAB at CSADDR, and each symbol
      of its D record at CSADDR plus its address; then CSADDR grows by the section's length. Pass 2: load each section's
      T records at its CSADDR, then for each M record add (or subtract) the ESTAB address of the symbol it names to the
      field.`,
    async run(env) {
      const progs = assembleSic(PROGS).object;
      const tests = [[SAMPLE("11")["link.obj"], 0x4000], [progs, 0x5000]];
      const body = "B linkloader\n" + tests.map(([obj, at], k) => testScript(k + 1, { "link.obj": obj }, `echo ${hx(at, 4)} > .addr; timeout 10 $D/bin/linkloader link.obj ${hx(at, 4)} < .addr > .out 2>&1`)).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["linkloader"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach(([obj, at], k) => {
        const want = loadObject(obj, { kind: "linking", address: at }), text = allText(r.tests[k + 1]);
        const miss = want.estab.filter((e) => !pairOnLine(text, e.name, e.address, true));
        const label = k ? `Other control sections, at ${hx(at, 4)}` : `link.obj at ${hx(at, 4)}`;
        out.push(miss.length ? no(`${label}: ESTAB, not found with the right address: ${miss.map((e) => `${e.name} ${hx(e.address, 4)}`).join(", ")}`)
                             : ok(`${label}: ESTAB, all ${want.estab.length} sections and symbols with their addresses`));
        out.push(...memoryChecks(text.replace(/^\d+\s*$/m, ""), want.memory, label));
      });
      return { results: out, raw: r };
    },
  },
  "12": {
    hint: `Read the file a character at a time (<code>fgetc</code>). A letter or _ starts a word: collect letters, digits
      and _, then look the word up in a list of C keywords. A digit starts a number (a . inside makes it a float). A
      <code>"</code> starts a string up to the next <code>"</code>. Two-character operators (<code>== != &lt;= &gt;= &amp;&amp; ++</code>)
      need a look at the next character (<code>ungetc</code> puts it back). Skip <code>/* ... */</code> and <code>//</code> comments.`,
    async run(env) {
      const tests = [SAMPLE("12")["test.c"], LEX2];
      const body = "B lexer\n" + tests.map((src, k) => testScript(k + 1, { "test.c": src }, run1("$D/bin/lexer", "test.c", "test.c"))).join("");
      const r = await execute(env, body);
      const out = buildResult(r, ["lexer"]);
      if (out.length) return { results: out, raw: r };
      tests.forEach((src, k) => out.push(...lexChecks(allText(r.tests[k + 1]), src, k ? "A program you have not seen" : "test.c")));
      return { results: out, raw: r };
    },
  },
  "13": {
    hint: `In <code>calc.y</code>: <code>%token NUMBER</code>, <code>%left '+' '-'</code> and <code>%left '*' '/'</code> for the
      precedence, and rules such as <code>expr: expr '+' expr { $$ = $1 + $3; }</code>; a line is <code>expr '\\n'</code>,
      which prints <code>$1</code>. In <code>calc.l</code>: <code>[0-9]+ { yylval = atoi(yytext); return NUMBER; }</code>, and
      return the operators and the newline as themselves (<code>return yytext[0];</code>). Add
      <code>%option noyywrap</code>, and <code>int main(void) { return yyparse(); }</code>.`,
    async run(env) {
      const r = await execute(env, String.raw`cd $D/src
if [ ! -f calc.l ] || [ ! -f calc.y ]; then echo "@@BUILD calc missing"; else
  { bison -d -o calc.tab.c calc.y && cp calc.tab.h y.tab.h; } > $D/build.txt 2>&1 || { yacc -d calc.y && mv y.tab.c calc.tab.c && cp y.tab.h calc.tab.h; } >> $D/build.txt 2>&1
  flex -o lex.yy.c calc.l >> $D/build.txt 2>&1
  if tcc -w -o $D/bin/calc calc.tab.c lex.yy.c -lm >> $D/build.txt 2>&1 || gcc -w -o $D/bin/calc calc.tab.c lex.yy.c -lm >> $D/build.txt 2>&1; then echo "@@BUILD calc ok"; else echo "@@BUILD calc failed"; head -c 3000 $D/build.txt; echo; fi
fi
cd $D
` + testScript(1, { "in.txt": "2+3*4\n(2+3)*4\n100/5-6\n7-2-1\n" }, run1("$D/bin/calc", "", "in.txt")));
      if (r.builds.calc === "missing") return { results: [no("calc.l and calc.y are not both in your files")], raw: r };
      if (r.builds.calc !== "ok") return { results: [no(`calc does not build: ${(r.buildLog.split("\n").find((l) => /error/i.test(l)) || r.buildLog.slice(0, 200))}`)], raw: r };
      const t = textOf(r.tests[1], ".out"), nums = (t.match(/-?\d+(\.\d+)?/g) || []).map(Number);
      const want = [14, 20, 14, 4];
      let at = 0;
      const got = want.filter((w) => { const k = nums.indexOf(w, at); if (k < 0) return false; at = k + 1; return true; });
      return { results: [got.length === want.length ? ok("calc builds, and gives 14, 20, 14 and 4 for 2+3*4, (2+3)*4, 100/5-6 and 7-2-1")
        : no(`calc builds, but for 2+3*4, (2+3)*4, 100/5-6 and 7-2-1 it should print 14, 20, 14 and 4 (it printed: ${t.replace(/exit \d+\s*$/, "").trim().slice(0, 120) || "nothing"})`)], raw: r };
    },
  },
  "14": {
    hint: `<code>section .data</code> holds the message (<code>msg db "Hello from NASM", 10</code>) and its length
      (<code>len equ $ - msg</code>). In <code>_start</code>: write is system call 4 (<code>mov eax, 4</code>, ebx = 1 for
      standard output, ecx = msg, edx = len, <code>int 0x80</code>), and exit is 1 (ebx = the exit status). For the sum,
      count down in ecx with <code>loop</code>, adding into ebx.`,
    async run(env) {
      const r = await execute(env, String.raw`cd $D/src
for p in hello sum; do
  if [ -f $p.asm ]; then
    if nasm -f elf32 $p.asm -o $D/$p.o > $D/build-$p.txt 2>&1 && ld -m elf_i386 $D/$p.o -o $D/bin/$p >> $D/build-$p.txt 2>&1; then echo "@@BUILD $p ok"; else echo "@@BUILD $p failed"; head -c 2000 $D/build-$p.txt; echo; fi
  else echo "@@BUILD $p missing"; fi
done
cd $D
` + testScript(1, {}, `[ -x $D/bin/hello ] && timeout 5 $D/bin/hello > hello.txt 2>&1; [ -x $D/bin/sum ] && { timeout 5 $D/bin/sum > sum.txt 2>&1; echo "status $?" >> sum.txt; }; [ -f $D/hello.o ] && readelf -h $D/hello.o > elf.txt 2>&1`));
      const out = [];
      for (const [p, what] of [["hello", "hello.asm"], ["sum", "sum.asm"]]) {
        if (r.builds[p] === "missing") out.push(no(`There is no ${what} in your files`));
        else if (r.builds[p] === "failed") out.push(no(`${what} does not assemble and link: ${r.buildLog.split("\n").find((l) => /error/i.test(l)) || ""}`));
      }
      const t = r.tests[1]?.files || {};
      if (r.builds.hello === "ok") out.push(/Hello from NASM/i.test(t["hello.txt"] || "") ? ok("hello prints Hello from NASM") : no(`hello should print Hello from NASM (it printed: ${(t["hello.txt"] || "nothing").trim().slice(0, 80)})`));
      if (r.builds.sum === "ok") out.push(/status 55\b/.test(t["sum.txt"] || "") || /\b55\b/.test((t["sum.txt"] || "").replace(/status \d+/, "")) ? ok("sum ends with 55 (the sum of 1 to 10)") : no(`sum should exit with 55 (${(t["sum.txt"] || "").trim().replace(/\n/g, " ") || "it gave nothing"})`));
      if (/ELF32/.test(t["elf.txt"] || "") && /REL/.test(t["elf.txt"] || "")) out.push(note("hello.o is a 32-bit ELF relocatable object file: ld turned it into an executable"));
      return { results: out, raw: r };
    },
  },
  "15": {
    hint: `<pre>gcc -c mymath.c -o mymath.o
ar rcs libmymath.a mymath.o
gcc main.c -L. -lmymath -o prog_static          (with only the .a there, or: gcc main.c libmymath.a -o prog_static)
gcc -fPIC -shared mymath.c -o libmymath.so
gcc main.c -L. -lmymath -o prog_shared
LD_LIBRARY_PATH=. ./prog_shared</pre>`,
    async run(env) {
      const r = await execute(env, String.raw`cd $D/src
echo "@@BUILD x ok"
` + testScript(1, {}, String.raw`S=$D/src
{ [ -f $S/libmymath.a ] && ar t $S/libmymath.a; } > ar.txt 2>&1
{ [ -f $S/libmymath.so ] && readelf -h $S/libmymath.so | grep Type; [ -f $S/libmymath.so ] && nm -D --defined-only $S/libmymath.so; } > so.txt 2>&1
mkdir alone; [ -f $S/prog_static ] && cp $S/prog_static alone/ && (cd alone && timeout 5 ./prog_static > ../static.txt 2>&1; echo "status $?" >> ../static.txt)
{ [ -f $S/prog_shared ] && readelf -d $S/prog_shared | grep NEEDED; } > needed.txt 2>&1
[ -f $S/prog_shared ] && (cd $S && LD_LIBRARY_PATH=$S timeout 5 ./prog_shared > $D/t1/shared.txt 2>&1)
rm -rf alone`));
      const t = r.tests[1]?.files || {}, out = [];
      out.push(/mymath\.o/.test(t["ar.txt"] || "") ? ok("libmymath.a is an archive with mymath.o in it") : no("libmymath.a, an archive (ar) of mymath.o, is not in your files"));
      out.push(/DYN/.test(t["so.txt"] || "") && /\badd\b/.test(t["so.txt"] || "") && /\bmultiply\b/.test(t["so.txt"] || "")
        ? ok("libmymath.so is a shared object that exports add and multiply") : no("libmymath.so, a shared object with add and multiply, is not in your files"));
      out.push(/\b5\b/.test(t["static.txt"] || "") && /\b20\b/.test(t["static.txt"] || "") ? ok("prog_static runs on its own (the library is inside it) and prints 5 and 20")
        : no(`prog_static, linked with libmymath.a, should run without the library and print 5 and 20${t["static.txt"] ? ` (it printed: ${t["static.txt"].trim().slice(0, 80)})` : ""}`));
      out.push(/libmymath\.so/.test(t["needed.txt"] || "") && /\b5\b/.test(t["shared.txt"] || "") && /\b20\b/.test(t["shared.txt"] || "")
        ? ok("prog_shared needs libmymath.so (readelf -d), and runs with LD_LIBRARY_PATH=.") : no("prog_shared, linked with libmymath.so, should need it and print 5 and 20"));
      return { results: out, raw: r };
    },
  },
  "16": {
    hint: `Watch <code>i</code> and <code>sum</code> through the loop (<code>display i</code>, <code>display sum</code>, then
      <code>next</code> again and again): which elements are added, and what is <code>numbers[6]</code>? Then
      <code>print sum / n</code> and <code>print (float) sum / n</code>: what does integer division do?`,
    async run(env) {
      const r = await execute(env, "B average\n" + testScript(1, {}, run1("$D/bin/average", "", "/dev/null")));
      const out = buildResult(r, ["average"]);
      if (out.length) return { results: out, raw: r };
      const t = textOf(r.tests[1], ".out");
      return { results: [/Average = 5\.50/.test(t) ? ok("average.c prints Average = 5.50: both mistakes are fixed")
        : no(`average.c should print Average = 5.50 (it prints: ${t.replace(/exit \d+\s*$/, "").trim().slice(0, 80) || "nothing"})`)], raw: r };
    },
  },
  "17": {
    hint: `A rule is <i>target: what it is made from</i>, then the command on the next line, after a <b>tab</b>:
      <pre>app: main.o util.o
	gcc main.o util.o -o app
main.o: main.c util.h
	gcc -c main.c
util.o: util.c util.h
	gcc -c util.c
clean:
	rm -f app *.o</pre>`,
    async run(env) {
      const r = await execute(env, String.raw`echo "@@BUILD x ok"
` + testScript(1, {}, String.raw`for f in Makefile makefile main.c util.c util.h; do [ -f $D/src/$f ] && cp $D/src/$f .; done
rm -f app *.o
{ timeout 60 make > make1.txt 2>&1; echo "status $?" >> make1.txt; }
[ -x app ] && ./app > run.txt 2>&1
timeout 30 make > make2.txt 2>&1
sleep 1; touch util.c
timeout 60 make > make3.txt 2>&1
timeout 30 make clean > clean.txt 2>&1; ls > after.txt
rm -f Makefile makefile main.c util.c util.h`));
      const t = r.tests[1]?.files || {}, out = [];
      if (!/status 0/.test(t["make1.txt"] || "")) return { results: [no(`make does not build app: ${(t["make1.txt"] || "no Makefile").trim().split("\n").slice(-3).join(" ").slice(0, 200)}`)], raw: r };
      out.push(/\b49\b/.test(t["run.txt"] || "") ? ok("make builds app, which prints 49 (square(7))") : no("make builds app, but it should print 49"));
      out.push(!/gcc|cc |tcc/.test(t["make2.txt"] || "") ? ok("a second make does nothing: everything is up to date") : no("a second make should do nothing (everything is up to date)"));
      const m3 = t["make3.txt"] || "";
      out.push(/util\.c/.test(m3) && !/main\.c/.test(m3) && /-o app|\bapp\b/.test(m3) ? ok("after util.c changes, only util.o and app are made again")
        : no("after a change to util.c, make should compile util.c and link app, but not compile main.c again"));
      out.push(!/^(app|main\.o|util\.o)$/m.test(t["after.txt"] || "x") ? ok("make clean removes app and the .o files") : no("make clean should remove app, main.o and util.o"));
      return { results: out, raw: r };
    },
  },
  "18": {
    hint: `Put parentheses around every use of an argument and around the whole macro:
      <code>#define SQUARE(x) ((x) * (x))</code>. <code>#x</code> makes a string of the argument, <code>a##b</code> joins
      two names. For DEBUG_PRINT: <code>#ifdef DEBUG</code> ... <code>#else</code> an empty definition <code>#endif</code>.`,
    async run(env) {
      const test = `#include <stdio.h>
#include "mymacros.h"
int main(void) {
    int i = 2, a = 3, b = 7;
    printf("%d\\n", SQUARE(i + 1));
    printf("%d\\n", 100 / SQUARE(2));
    printf("%d\\n", MAX(a, b));
    printf("%d\\n", MAX(b - 1, a) * 2);
    printf("%s\\n", STR(hello world));
    int CONCAT(var, 1) = 5;
    printf("%d\\n", var1);
    DEBUG_PRINT("checking");
    printf("end\\n");
    return 0;
}
`;
      const r = await execute(env, (String.raw`if [ -f $D/src/mymacros.h ]; then echo "@@BUILD x ok"; else echo "@@BUILD mymacros missing"; fi
`) + testScript(1, { "t.c": test }, String.raw`cp $D/src/mymacros.h . 2>/dev/null
tcc -w -o t t.c > build1.txt 2>&1 && ./t > plain.txt 2>&1
tcc -w -DDEBUG -o td t.c > build2.txt 2>&1 && ./td > debug.txt 2>&1
rm -f mymacros.h t td`));
      if (r.builds.mymacros === "missing") return { results: [no("There is no mymacros.h in your files")], raw: r };
      const t = r.tests[1]?.files || {}, plain = (t["plain.txt"] || "").trim().split("\n"), dbg = t["debug.txt"] || "";
      if (!t["plain.txt"]) return { results: [no(`A program using your macros does not compile: ${(t["build1.txt"] || "").split("\n").find((l) => /error/i.test(l)) || ""}`)], raw: r };
      const out = [];
      out.push(plain[0] === "9" && plain[1] === "25" ? ok("SQUARE(i + 1) is 9 and 100 / SQUARE(2) is 25: the parentheses are right")
        : no(`SQUARE: SQUARE(i + 1) with i = 2 should be 9, and 100 / SQUARE(2) 25 (they are ${plain[0]} and ${plain[1]})`));
      out.push(plain[2] === "7" && plain[3] === "12" ? ok("MAX(a, b) is 7, and MAX(b - 1, a) * 2 is 12") : no(`MAX: MAX(3, 7) should be 7 and MAX(b - 1, a) * 2 should be 12 (they are ${plain[2]} and ${plain[3]})`));
      out.push(plain[4] === "hello world" ? ok("STR(hello world) is the string \"hello world\"") : no(`STR(hello world) should be "hello world" (it is ${plain[4]})`));
      out.push(plain[5] === "5" ? ok("CONCAT(var, 1) is the name var1") : no("CONCAT(var, 1) should make the name var1"));
      out.push(!/DEBUG/.test(t["plain.txt"]) && /DEBUG:.*checking/.test(dbg) ? ok("DEBUG_PRINT prints only with -DDEBUG") : no("DEBUG_PRINT(\"checking\") should print DEBUG: checking with -DDEBUG, and nothing without it"));
      return { results: out, raw: r };
    },
  },
};
