// FoCT Virtual Labs - 8086 Microprocessor Lab: hints and "Check my work" for each practical. A check runs the student's
// assembled program in a fresh simulated 8086 (and bench), with data of its own written into the program's variables,
// and compares what the program leaves in memory, on the screen or on the boards with the right answers. During an
// exam the lab server sends this file empty.

const h2 = (v) => (v & 0xFF).toString(16).toUpperCase().padStart(2, "0") + "H";
const h4 = (v) => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, "0") + "H";
const rnd = (n) => Math.floor(Math.random() * n);
const ok = (text) => ({ kind: "ok", text }), no = (text) => ({ kind: "no", text }), note = (text) => ({ kind: "note", text });

/** a fresh machine with the program loaded, the boards plugged in */
function machine(env, boards = []) {
  const bench = new env.Bench();
  bench.setPreset(env.preset || "kit");
  boards.forEach((b, j) => { if (b) bench.plug(j, b); });
  const m = new env.Machine({ bench });
  m.load(env.asm);
  return { m, bench };
}
function sym(env, name) { return env.asm.symbols.find((s) => s.kind === "var" && s.name === name.toUpperCase()); }
function addr(env, m, s) {
  const seg = env.asm.segments.find((x) => x.name === s.seg);
  return env.asm.kind === "kit" ? s.off : m.addr(seg ? seg.frame : 0, s.off);
}
/** the variables the task names: missing ones become failures */
function need(env, names) {
  const missing = names.filter((n) => !sym(env, n));
  return missing.length ? [no(`The program has no variable ${missing.join(", ")}: the task names ${missing.length > 1 ? "them" : "it"} (DB or DW in the data).`)] : null;
}
function put(env, m, name, bytes) {
  const s = sym(env, name), a = addr(env, m, s), n = Math.min(bytes.length, Math.max(s.sizeof || 1, 1));
  for (let k = 0; k < n; k++) m.mem[(a + k) & 0xFFFFF] = bytes[k] & 0xFF;
}
function putW(env, m, name, words) { put(env, m, name, words.flatMap((w) => [w & 0xFF, (w >> 8) & 0xFF])); }
function get(env, m, name, n) { const s = sym(env, name), a = addr(env, m, s); return Array.from(m.mem.subarray(a, a + n)); }
function getW(env, m, name, k = 0) { const b = get(env, m, name, 2 * k + 2); return b[2 * k] | (b[2 * k + 1] << 8); }
/** runs to the end of the program: null, or a failure */
function finish(m, budget = 40e6) {
  const s = m.run(budget);
  if (s.reason === "end" || s.reason === "halt") return null;
  if (s.reason === "budget") return no("The program did not end (an endless loop?). It must end with MOV AH, 4CH / INT 21H.");
  if (s.reason === "input") return no("The program waited for a key, but this practical has no input.");
  return no(`The program stopped: ${s.text || s.reason}`);
}
/** test cases: each returns [results]; stops at the first failing case */
function cases(list) {
  const out = [];
  for (const c of list) {
    const r = c();
    out.push(...r);
    if (r.some((x) => x.kind === "no")) break;
  }
  return { results: out };
}
const arrLen = (env, name, min = 3) => { const s = sym(env, name); return Math.max(min, Math.min(s.lengthof || s.sizeof || min, 40)); };

// ------------------------------------------------------------------------------------------------ the checks
export const CHECKS = {
  "1": {
    hint: "<code>ADD AX, NUM2</code> sets CF when the sum needs 17 bits. Then <code>MOV CARRY, 0</code> (MOV keeps the flags) and <code>ADC CARRY, 0</code> adds CF to it.",
    run(env) {
      const miss = need(env, ["NUM1", "NUM2", "SUM", "CARRY"]); if (miss) return { results: miss };
      return cases([[0xFFFF, 0x0001], [0x1234, 0x5678], [rnd(65536), rnd(65536)], [0x8000 + rnd(32768), 0x8000 + rnd(32768)]].map(([a, b]) => () => {
        const { m } = machine(env); putW(env, m, "NUM1", [a]); putW(env, m, "NUM2", [b]);
        const f = finish(m); if (f) return [f];
        const sum = getW(env, m, "SUM"), c = get(env, m, "CARRY", 1)[0], want = (a + b) & 0xFFFF, wc = a + b > 0xFFFF ? 1 : 0;
        return sum === want && c === wc ? [ok(`${h4(a)} + ${h4(b)}: SUM = ${h4(sum)}, CARRY = ${c}`)] : [no(`${h4(a)} + ${h4(b)}: SUM = ${h4(sum)}, CARRY = ${c}; it should be ${h4(want)} and ${wc}`)];
      }));
    },
  },
  "2": {
    hint: "<code>SUB</code> sets CF when it has to borrow (the first number is smaller). Catch CF with <code>ADC BORROW, 0</code> after <code>MOV BORROW, 0</code>.",
    run(env) {
      const miss = need(env, ["NUM1", "NUM2", "DIFF", "BORROW"]); if (miss) return { results: miss };
      return cases([[0x1234, 0x5678], [0x9000, 0x1234], [rnd(65536), rnd(65536)]].map(([a, b]) => () => {
        const { m } = machine(env); putW(env, m, "NUM1", [a]); putW(env, m, "NUM2", [b]);
        const f = finish(m); if (f) return [f];
        const d = getW(env, m, "DIFF"), c = get(env, m, "BORROW", 1)[0], want = (a - b) & 0xFFFF, wc = a < b ? 1 : 0;
        return d === want && c === wc ? [ok(`${h4(a)} - ${h4(b)}: DIFF = ${h4(d)}, BORROW = ${c}`)] : [no(`${h4(a)} - ${h4(b)}: DIFF = ${h4(d)}, BORROW = ${c}; it should be ${h4(want)} and ${wc}`)];
      }));
    },
  },
  "3": {
    hint: "<code>MUL</code> with a word operand multiplies by AX and leaves the 32-bit product in DX:AX. Store AX at <code>PROD</code> and DX at <code>PROD+2</code>.",
    run(env) {
      const miss = need(env, ["NUM1", "NUM2", "PROD"]); if (miss) return { results: miss };
      return cases([[0x1234, 0x5678], [0xFFFF, 0xFFFF], [rnd(65536), rnd(65536)]].map(([a, b]) => () => {
        const { m } = machine(env); putW(env, m, "NUM1", [a]); putW(env, m, "NUM2", [b]);
        const f = finish(m); if (f) return [f];
        const lo = getW(env, m, "PROD", 0), hi = getW(env, m, "PROD", 1), p = a * b;
        return lo === (p & 0xFFFF) && hi === Math.floor(p / 65536) ? [ok(`${h4(a)} x ${h4(b)} = ${h4(hi)}:${h4(lo)}`)] : [no(`${h4(a)} x ${h4(b)}: PROD has ${h4(hi)}:${h4(lo)} (high:low); it should be ${h4(Math.floor(p / 65536))}:${h4(p)}`)];
      }));
    },
  },
  "4": {
    hint: "Load the low word into AX and the high word into DX, then <code>DIV DIVISOR</code>: AX = quotient, DX = remainder.",
    run(env) {
      const miss = need(env, ["DIVIDEND", "DIVISOR", "QUOT", "REM"]); if (miss) return { results: miss };
      return cases([[0x125678, 0x1234], [999999, 1000], [rnd(0x10000) * 50 + rnd(50), 50 + rnd(5000)]].map(([n, d]) => () => {
        const { m } = machine(env); putW(env, m, "DIVIDEND", [n & 0xFFFF, n >>> 16]); putW(env, m, "DIVISOR", [d]);
        const f = finish(m); if (f) return [f];
        const q = getW(env, m, "QUOT"), r = getW(env, m, "REM"), wq = Math.floor(n / d), wr = n % d;
        return q === wq && r === wr ? [ok(`${n} / ${d}: QUOT = ${q}, REM = ${r}`)] : [no(`${n} / ${d}: QUOT = ${q}, REM = ${r}; it should be ${wq} and ${wr}`)];
      }));
    },
  },
  "5": {
    hint: "Add the two bytes in AL, then <code>DAA</code> turns the binary sum into two BCD digits and sets CF when it passed 99.",
    run(env) {
      const miss = need(env, ["BCD1", "BCD2", "RESULT", "CARRY"]); if (miss) return { results: miss };
      const bcd = (n) => ((Math.floor(n / 10) << 4) | (n % 10));
      return cases([[47, 35], [99, 1], [rnd(100), rnd(100)], [58, 69]].map(([a, b]) => () => {
        const { m } = machine(env); put(env, m, "BCD1", [bcd(a)]); put(env, m, "BCD2", [bcd(b)]);
        const f = finish(m); if (f) return [f];
        const r = get(env, m, "RESULT", 1)[0], c = get(env, m, "CARRY", 1)[0], wr = bcd((a + b) % 100), wc = a + b > 99 ? 1 : 0;
        return r === wr && c === wc ? [ok(`${h2(bcd(a))} + ${h2(bcd(b))} = ${c ? "1 " : ""}${h2(r)}`)] : [no(`${a} + ${b}: RESULT = ${h2(r)}, CARRY = ${c}; it should be ${h2(wr)} and ${wc}`)];
      }));
    },
  },
  "6": {
    hint: "Point SI at ARR, put COUNT in CX, and in a loop <code>ADD AL, [SI]</code> / <code>ADC AH, 0</code> / <code>INC SI</code> / <code>LOOP</code>.",
    run(env) {
      const miss = need(env, ["ARR", "COUNT", "SUM"]); if (miss) return { results: miss };
      const n = arrLen(env, "ARR");
      return cases([n, n - 1].map((count) => () => {
        const arr = Array.from({ length: n }, () => rnd(256));
        const { m } = machine(env); put(env, m, "ARR", arr); put(env, m, "COUNT", [count]);
        const f = finish(m); if (f) return [f];
        const s = getW(env, m, "SUM"), want = arr.slice(0, count).reduce((a, b) => a + b, 0);
        return s === want ? [ok(`${count} bytes: SUM = ${h4(s)}`)] : [no(`${count} bytes (${arr.slice(0, count).map(h2).join(" ")}): SUM = ${h4(s)}; it should be ${h4(want)}${s === arr.reduce((a, b) => a + b, 0) ? " (it added all of ARR: use COUNT)" : ""}`)];
      }));
    },
  },
  "7": {
    hint: "Keep the largest so far in AL. Compare each next byte with <code>CMP AL, [SI]</code>; if AL is below it (<code>JAE</code> skips otherwise), take it. Unsigned: JA/JAE/JB/JBE.",
    run(env) { return minmax(env, "LARGEST", Math.max); },
  },
  "8": {
    hint: "Keep the smallest so far in AL; take the next byte when it is below AL (<code>JBE</code> skips otherwise).",
    run(env) { return minmax(env, "SMALLEST", Math.min); },
  },
  "9": { hint: "Bubble sort: COUNT - 1 passes; in each, compare every byte with the next (<code>CMP AL, [SI+1]</code>) and swap when they are out of order (<code>XCHG AL, [SI+1]</code> / <code>MOV [SI], AL</code>). PUSH CX keeps the outer count.", run(env) { return sorted(env, (a, b) => a - b); } },
  "10": { hint: "As for ascending, but swap when a byte is below the next (<code>JAE</code> skips the swap).", run(env) { return sorted(env, (a, b) => b - a); } },
  "11": {
    hint: "Bit 0 tells: <code>TEST AL, 1</code> then <code>JNZ</code> for odd (or SHR AL, 1 and look at CF).",
    run(env) {
      const miss = need(env, ["ARR", "COUNT", "EVENS", "ODDS"]); if (miss) return { results: miss };
      const n = arrLen(env, "ARR");
      return cases([n, n - 1].map((count) => () => {
        const arr = Array.from({ length: n }, () => rnd(256));
        const { m } = machine(env); put(env, m, "ARR", arr); put(env, m, "COUNT", [count]);
        const f = finish(m); if (f) return [f];
        const e = get(env, m, "EVENS", 1)[0], o = get(env, m, "ODDS", 1)[0], we = arr.slice(0, count).filter((x) => !(x & 1)).length;
        return e === we && o === count - we ? [ok(`${arr.slice(0, count).map(h2).join(" ")}: ${e} even, ${o} odd`)] : [no(`${arr.slice(0, count).map(h2).join(" ")}: EVENS = ${e}, ODDS = ${o}; it should be ${we} and ${count - we}`)];
      }));
    },
  },
  "12": {
    hint: "<code>PUSH DS</code> / <code>POP ES</code> (MOVSB writes to ES:DI), SI = SRC, DI = DST, CX = COUNT, <code>CLD</code>, <code>REP MOVSB</code>.",
    run(env) {
      const miss = need(env, ["SRC", "DST", "COUNT"]); if (miss) return { results: miss };
      const n = Math.min(arrLen(env, "SRC"), arrLen(env, "DST"));
      return cases([n, n - 2].map((count) => () => {
        const src = Array.from({ length: n }, () => rnd(256)), dst = Array.from({ length: n }, () => 0xEE);
        const { m } = machine(env); put(env, m, "SRC", src); put(env, m, "DST", dst); put(env, m, "COUNT", [count]);
        const f = finish(m); if (f) return [f];
        const got = get(env, m, "DST", n), want = [...src.slice(0, count), ...dst.slice(count)];
        return got.every((b, k) => b === want[k]) ? [ok(`${count} bytes copied: ${got.slice(0, count).map(h2).join(" ")}`)] : [no(`COUNT = ${count}: DST = ${got.map(h2).join(" ")}; it should be ${want.map(h2).join(" ")}`)];
      }));
    },
  },
  "13": {
    hint: "<code>REPNE SCASB</code> compares AL with ES:[DI] until they are equal or CX runs out; ZF = 1 means found, and DI is one past it, so DI - OFFSET ARR is the position from 1.",
    run(env) {
      const miss = need(env, ["ARR", "COUNT", "KEY", "FOUND", "POS"]); if (miss) return { results: miss };
      const n = arrLen(env, "ARR");
      const arr = Array.from({ length: n }, (_, k) => (k * 37 + 11 + rnd(5)) & 0xFF);
      const uniq = [...new Set(arr)];
      return cases([[uniq[Math.floor(uniq.length / 2)], n], [arr[n - 1], n], [arr[n - 1], n - 1], [0x100 - 1, n]].map(([key, count]) => () => {
        const a = arr.slice();
        if (key === 0xFF) for (let k = 0; k < n; k++) if (a[k] === 0xFF) a[k] = 0xFE;
        const { m } = machine(env); put(env, m, "ARR", a); put(env, m, "COUNT", [count]); put(env, m, "KEY", [key]);
        const f = finish(m); if (f) return [f];
        const idx = a.slice(0, count).indexOf(key), wf = idx >= 0 ? 1 : 0, wp = idx + 1;
        const fd = get(env, m, "FOUND", 1)[0], ps = get(env, m, "POS", 1)[0];
        return fd === wf && ps === wp ? [ok(`${h2(key)} in ${count} bytes: FOUND = ${fd}, POS = ${ps}`)] : [no(`${h2(key)} in ${a.slice(0, count).map(h2).join(" ")}: FOUND = ${fd}, POS = ${ps}; it should be ${wf} and ${wp}`)];
      }));
    },
  },
  "14": {
    hint: "SI at the last character (TXT + LEN - 1), DI at REV; copy a byte, <code>DEC SI</code>, <code>INC DI</code>, LEN times; then <code>MOV BYTE PTR [DI], '$'</code> and INT 21H function 09H.",
    run(env) {
      const miss = need(env, ["TXT", "LEN", "REV"]); if (miss) return { results: miss };
      const max = Math.min(arrLen(env, "TXT", 4), arrLen(env, "REV", 4) - 1);
      const words = ["ASSEMBLER", "INTERRUPT", "REGISTER", "SEGMENT", "OPCODE", "STACK", "8086LAB"].filter((w) => w.length <= max);
      if (!words.length) return { results: [no("TXT or REV is too short for the check (make them at least 6 characters).")] };
      return cases([words[rnd(words.length)], words[words.length - 1]].map((w) => () => {
        const { m } = machine(env); put(env, m, "TXT", [...w].map((c) => c.charCodeAt(0))); put(env, m, "LEN", [w.length]);
        const f = finish(m); if (f) return [f];
        const got = String.fromCharCode(...get(env, m, "REV", w.length)), want = [...w].reverse().join("");
        const shown = m.transcript.includes(want);
        if (got !== want) return [no(`TXT = ${w}: REV holds "${got}"; it should be "${want}"`)];
        return [ok(`TXT = ${w}: REV = ${got}`), shown ? ok(`It is displayed: ${want}`) : no("REV is right, but it is not displayed (INT 21H function 09H)")];
      }));
    },
  },
  "15": {
    hint: "Compare the first and last characters, move inwards (<code>INC SI</code>, <code>DEC DI</code>) LEN / 2 times; any difference: not a palindrome.",
    run(env) {
      const miss = need(env, ["TXT", "LEN", "PAL"]); if (miss) return { results: miss };
      const max = arrLen(env, "TXT", 4);
      const tests = [["LEVEL", 1], ["MADAM", 1], ["NOON", 1], ["8086", 0], ["STACK", 0], ["ABBA", 1], ["ABCA", 0]].filter(([w]) => w.length <= max);
      return cases(tests.slice(0, 5).map(([w, wp]) => () => {
        const { m } = machine(env); put(env, m, "TXT", [...w].map((c) => c.charCodeAt(0))); put(env, m, "LEN", [w.length]);
        const f = finish(m); if (f) return [f];
        const p = get(env, m, "PAL", 1)[0], said = /not/i.test(m.transcript) ? 0 : /palindrome/i.test(m.transcript) ? 1 : -1;
        if (p !== wp) return [no(`${w}: PAL = ${p}; it should be ${wp}`)];
        return [ok(`${w}: PAL = ${p}`), said === wp ? ok(`It says: ${m.transcript.trim()}`) : no(`PAL is right but the message is "${m.transcript.trim()}"`)];
      }));
    },
  },
  "16": {
    hint: "Divide by 100 (<code>DIV BL</code> with BL = 100: AL = hundreds, AH = the rest), then the rest by 10 (tens, ones); pack tens and ones with SHL by 4 and OR.",
    run(env) {
      const miss = need(env, ["BIN", "BCD"]); if (miss) return { results: miss };
      const bcd = (n) => (Math.floor(n / 100) << 8) | ((Math.floor(n / 10) % 10) << 4) | (n % 10);
      return cases([255, 0, 100, rnd(256), rnd(256)].map((n) => () => {
        const { m } = machine(env); put(env, m, "BIN", [n]);
        const f = finish(m); if (f) return [f];
        const got = getW(env, m, "BCD");
        return got === bcd(n) ? [ok(`${h2(n)} (${n}) -> ${h4(got)}`)] : [no(`${h2(n)} (${n}): BCD = ${h4(got)}; it should be ${h4(bcd(n))}`)];
      }));
    },
  },
  "17": {
    hint: "Ones = BCD AND 0FH; tens = BCD shifted right 4 times; binary = tens x 10 + ones (MUL with BL = 10, or shifts and adds).",
    run(env) {
      const miss = need(env, ["BCD", "BIN"]); if (miss) return { results: miss };
      return cases([99, 0, 10, rnd(100), rnd(100)].map((n) => () => {
        const { m } = machine(env); put(env, m, "BCD", [((Math.floor(n / 10)) << 4) | (n % 10)]);
        const f = finish(m); if (f) return [f];
        const got = get(env, m, "BIN", 1)[0];
        return got === n ? [ok(`${Math.floor(n / 10)}${n % 10}H -> ${h2(got)}`)] : [no(`BCD ${Math.floor(n / 10)}${n % 10}H: BIN = ${h2(got)}; it should be ${h2(n)} (${n})`)];
      }));
    },
  },
  "18": {
    hint: "In the procedure: if n &le; 1 return 1; else PUSH n, call it with n - 1, POP n into BX, and <code>MUL BX</code>. The stack keeps each call's n.",
    run(env) {
      const miss = need(env, ["N", "FACT"]); if (miss) return { results: miss };
      if (!/\bCALL\b/i.test(env.source) || !/\bPROC\b/i.test(env.source)) return { results: [no("The task asks for a procedure (PROC ... ENDP) that calls itself.")] };
      const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
      return cases([5, 0, 1, 8, 3 + rnd(4)].map((n) => () => {
        const { m } = machine(env); put(env, m, "N", [n]);
        let calls = 0;
        const step = m.cpu.step.bind(m.cpu);
        m.cpu.step = () => { const op = m.mem[m.cpu.lin(m.cpu.s[1], m.cpu.ip)]; if (op === 0xE8 || op === 0x9A) calls++; step(); };
        const f = finish(m); if (f) return [f];
        const got = getW(env, m, "FACT");
        if (got !== fact(n)) return [no(`N = ${n}: FACT = ${got}; it should be ${fact(n)}`)];
        return [ok(`${n}! = ${got}`), ...(n >= 5 && calls < n - 1 ? [no(`It is right, but the procedure was called only ${calls} time(s) for ${n}!: it should call itself.`)] : [])];
      }));
    },
  },
  "19": {
    hint: "Keep the last two terms in AL and BL; store AL, then the next term is AL + BL: shift them along (AL = BL, BL = the sum).",
    run(env) {
      const miss = need(env, ["N", "FIB"]); if (miss) return { results: miss };
      const fib = [0, 1]; while (fib.length < 20) fib.push(fib[fib.length - 1] + fib[fib.length - 2]);
      const room = arrLen(env, "FIB", 5);
      return cases([Math.min(13, room), Math.min(7, room), Math.min(2, room)].map((n) => () => {
        const { m } = machine(env); put(env, m, "N", [n]);
        const f = finish(m); if (f) return [f];
        const got = get(env, m, "FIB", n), want = fib.slice(0, n);
        return got.every((v, k) => v === want[k]) ? [ok(`N = ${n}: ${got.join(" ")}`)] : [no(`N = ${n}: FIB = ${got.join(" ")}; it should be ${want.join(" ")}`)];
      }));
    },
  },
  "20": {
    hint: "Euclid: while the second number is not 0, (a, b) = (b, a mod b) — DIV gives the remainder in DX. Then LCM = NUM1 / GCD x NUM2.",
    run(env) {
      const miss = need(env, ["NUM1", "NUM2", "GCD", "LCM"]); if (miss) return { results: miss };
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const pairs = [[84, 36], [17, 5], [120, 45], [100, 100]];
      for (let k = 0; k < 2; k++) { const g = 1 + rnd(20), a = g * (1 + rnd(30)), b = g * (1 + rnd(30)); if ((a / gcd(a, b)) * b < 65536) pairs.push([a, b]); }
      return cases(pairs.map(([a, b]) => () => {
        const { m } = machine(env); putW(env, m, "NUM1", [a]); putW(env, m, "NUM2", [b]);
        const f = finish(m); if (f) return [f];
        const g = getW(env, m, "GCD"), l = getW(env, m, "LCM"), wg = gcd(a, b), wl = (a / wg) * b;
        return g === wg && l === wl ? [ok(`${a} and ${b}: GCD ${g}, LCM ${l}`)] : [no(`${a} and ${b}: GCD = ${g}, LCM = ${l}; it should be ${wg} and ${wl}`)];
      }));
    },
  },
  "21": {
    hint: "<code>LEA DX, MSG</code>, <code>MOV AH, 09H</code>, <code>INT 21H</code>. The string ends with '$'.",
    run(env) {
      const { m } = machine(env);
      const f = finish(m); if (f) return { results: [f] };
      return { results: [/HELLO 8086/.test(m.transcript) ? ok(`It displays: ${m.transcript.trim()}`) : no(`It displays "${m.transcript.trim()}", not HELLO 8086`)] };
    },
  },
  "22": {
    hint: "The buffer for function 0AH: its size, then the count DOS fills in (BUF+1), then the characters (BUF+2). Print from the last one back with function 02H.",
    run(env) {
      return cases(["8086LAB", "MICRO PROCESSOR", "A"].map((w) => () => {
        const { m } = machine(env);
        m.typeText(w + "\r");
        const f = finish(m); if (f) return [f];
        const rev = [...w].reverse().join(""), after = m.transcript.slice(m.transcript.indexOf("\r") + 1);
        return after.includes(rev) ? [ok(`Typed "${w}", it shows "${rev}"`)] : [no(`Typed "${w}"; the screen shows "${m.transcript.replace(/\r?\n|\r/g, " / ")}" but not "${rev}"`)];
      }));
    },
  },
  "23": {
    hint: "Divide by 10 again and again (DX:AX / 10 with <code>DIV BX</code>), push each remainder; then pop them, add '0' and print. CX counts the digits.",
    run(env) {
      const miss = need(env, ["NUM"]); if (miss) return { results: miss };
      return cases([65535, 0, 7, 1000, rnd(65536)].map((n) => () => {
        const { m } = machine(env); putW(env, m, "NUM", [n]);
        const f = finish(m); if (f) return [f];
        const shown = m.transcript.trim();
        return shown === String(n) ? [ok(`${n}: shows ${shown}`)] : [no(`NUM = ${n}: the screen shows "${shown}"`)];
      }));
    },
  },
  "24": {
    hint: "After function 2CH, CH = hours, CL = minutes, DH = seconds. <code>AAM</code> splits AL into AH = tens and AL = ones; add 30H to each for ASCII.",
    run(env) {
      return cases([[9, 5, 7], [23, 59, 58], [0, 0, 1]].map(([hh, mm, ss]) => () => {
        const { m } = machine(env);
        m.started = new Date(2026, 0, 1, hh, mm, ss, 0).getTime();
        const f = finish(m); if (f) return [f];
        const want = [hh, mm, ss].map((v) => String(v).padStart(2, "0")).join(":");
        return m.transcript.includes(want) ? [ok(`At ${want} it shows ${m.transcript.trim()}`)] : [no(`At ${want} it shows "${m.transcript.trim()}"`)];
      }));
    },
  },
  "25": {
    hint: "Mode 13H: <code>MOV AX, 0013H</code> / <code>INT 10H</code>. A pixel: AH = 0CH, AL = colour, CX = column, DX = row, INT 10H. Two loops: one along the top and bottom rows, one down the sides.",
    run(env) {
      const { m } = machine(env);
      const s = m.run(40e6);
      if (s.reason !== "input") return { results: [s.reason === "end" ? no("The program ended without waiting for a key (INT 16H function 00H).") : no(`The program did not wait for a key: ${s.text || s.reason}`)] };
      const px = (x, y) => m.mem[0xA0000 + y * 320 + x];
      const out = [];
      out.push(m.vmode === 0x13 ? ok("Mode 13H is on") : no(`The screen is in mode ${h2(m.vmode)}, not 13H`));
      const edge = [[100, 50], [219, 50], [100, 149], [219, 149], [160, 50], [160, 149], [100, 100], [219, 100]];
      const bad = edge.filter(([x, y]) => px(x, y) !== 4);
      out.push(bad.length ? no(`The outline is missing at ${bad.map(([x, y]) => `(${x}, ${y})`).join(", ")}`) : ok("The outline is red, on every side"));
      const inside = [[160, 100], [120, 70], [200, 130]].filter(([x, y]) => px(x, y) !== 0), outside = [[99, 50], [220, 149], [160, 49], [160, 150]].filter(([x, y]) => px(x, y) !== 0);
      out.push(inside.length || outside.length ? no("There are pixels where there should be none (only the outline from (100, 50) to (219, 149)).") : ok("Nothing drawn inside or outside it"));
      m.key(13);
      const e = m.run(5e6);
      out.push(e.reason === "end" && m.vmode === 3 ? ok("After a key: back to text mode, and the program ends") : no("After the key the program should set mode 3 and end"));
      return { results: out };
    },
  },
  "26": {
    hint: "Control word 82H (A out, B in). In the loop: <code>MOV DX, PB</code> / <code>IN AL, DX</code> / <code>NOT AL</code> / <code>MOV DX, PA</code> / <code>OUT DX, AL</code> / JMP back.",
    run(env) {
      const { m, bench } = machine(env, ["leds", null]);
      const out = [];
      for (const sw of [0x00, 0xFF, 0xA5, 0x3C, rnd(256)]) {
        bench.boards[0].switches = sw;
        const s = m.run(200000);
        if (s.reason !== "budget") { out.push(no(`The program stopped: ${s.text || s.reason}`)); break; }
        const leds = bench.boards[0].leds();
        if (leds == null) { out.push(no("Port A is not an output: the control word should be 82H")); break; }
        const want = ~sw & 0xFF;
        out.push(leds === want ? ok(`Switches ${h2(sw)}: LEDs ${h2(leds)}`) : no(`Switches ${h2(sw)}: the LEDs show ${h2(leds)}; they should show ${h2(want)}`));
        if (leds !== want) break;
      }
      return { results: out };
    },
  },
  "27": {
    hint: "Keep the count in AL: OUT it, call a delay, then <code>ADD AL, 1</code> and <code>DAA</code> (so 09 + 1 = 10). The delay must keep AL (PUSH it, or use CX only).",
    run(env) {
      const { m, bench } = machine(env, ["leds", null]);
      m.run(15e6);
      const log = bench.boards[0].log.map((e) => e.leds).filter((v) => v != null);
      const seq = log.filter((v, k) => k === 0 || v !== log[k - 1]);
      const want = Array.from({ length: 30 }, (_, k) => ((Math.floor(k / 10) % 10) << 4) | (k % 10));
      const n = Math.min(seq.length, 25);
      if (n < 8) return { results: [no(`The LEDs changed only ${seq.length} times in 3 s: about 10 counts a second are wanted (or port A is not an output: control word 80H).`)] };
      const firstBad = want.slice(0, n).findIndex((v, k) => seq[k] !== v);
      const times = bench.boards[0].log.filter((e, k, a) => k > 0 && e.leds !== a[k - 1].leds).map((e) => e.t);
      const gaps = times.slice(1).map((t, k) => t - times[k]), avg = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
      return { results: [
        firstBad < 0 ? ok(`It counts in BCD: ${seq.slice(0, 12).map(h2).join(" ")} ...`) : no(`Count ${firstBad}: the LEDs show ${h2(seq[firstBad])}, it should be ${h2(want[firstBad])} (${seq.slice(0, 12).map(h2).join(" ")})`),
        avg >= 50000 && avg <= 300000 ? ok(`About ${(1e6 / avg).toFixed(1)} counts a second`) : no(`${(1e6 / avg).toFixed(1)} counts a second: make the delay about 0.1 s`),
      ] };
    },
  },
  "28": {
    hint: "Codes 7FH 3FH 7FH 7DH for 8 0 8 6. For each digit: segments to port A, then 1 on its PC line (01H, 02H, 04H, 08H), wait about 1 ms; turn the digits off before changing the segments.",
    run(env) {
      const { m, bench } = machine(env, ["seg7", null]);
      const s = m.run(5e6);
      if (s.reason !== "budget") return { results: [no(`The program stopped: ${s.text || s.reason} (it should refresh the display forever)`)] };
      const seen = bench.boards[0].seen, want = [0x7F, 0x3F, 0x7F, 0x7D], out = [];
      for (let d = 0; d < 4; d++) {
        const pats = seen.filter((e) => e.d === 1 << d).map((e) => e.a);
        const counts = {}; for (const p of pats) counts[p] = (counts[p] || 0) + 1;
        const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (!best) { out.push(no(`Digit ${d + 1} (PC${d}) is never on by itself`)); continue; }
        const pat = Number(best[0]);
        out.push(pat === want[d] ? ok(`Digit ${d + 1}: ${h2(pat)} ("${"8086"[d]}")`) : no(`Digit ${d + 1} shows ${h2(pat)}; "${"8086"[d]}" is ${h2(want[d])}`));
      }
      const refresh = seen.filter((e) => e.d === 1).length / (m.now() / 1e6);
      out.push(refresh >= 25 ? ok(`Each digit is refreshed about ${Math.round(refresh)} times a second: steady`) : no(`Each digit is refreshed ${refresh.toFixed(0)} times a second: under about 25 it flickers (shorter delays)`));
      return { results: out };
    },
  },
  "29": {
    hint: "Coil patterns 1, 2, 4, 8 in turn on port A (or 11H rotated left each time: 11H 22H 44H 88H). 200 steps need 201 patterns, the first one only holds the rotor; about 2 ms between them.",
    run(env) {
      const { m, bench } = machine(env, ["stepper", null]);
      const s = m.run(40e6);
      const b = bench.boards[0];
      const steps = b.log.filter((e) => !e.miss), net = steps.reduce((a, e) => a + e.d, 0) / 2, missed = b.log.filter((e) => e.miss);
      const out = [];
      if (s.reason !== "end" && s.reason !== "halt") out.push(no(s.reason === "budget" ? "The program did not stop after the revolution (8 s)." : `The program stopped: ${s.text || s.reason}`));
      out.push(missed.length ? no(`${missed.length} step(s) missed: ${missed[0].why === "too fast" ? "too fast (wait about 2 ms between steps)" : "a pattern jumped to the opposite coil"}`) : ok("No steps missed"));
      out.push(net > 0 ? ok(`Clockwise (${Math.round(net)} full steps)`) : no(net < 0 ? "It turned anticlockwise: energize A, B, C, D in that order" : "The motor did not turn"));
      out.push(Math.abs(Math.abs(net) - 200) <= 1 ? ok(`One revolution: ${(Math.abs(net) * 1.8).toFixed(0)} degrees`) : no(`${Math.abs(net)} steps = ${(Math.abs(net) * 1.8).toFixed(0)} degrees; one revolution is 200 steps`));
      return { results: out };
    },
  },
  "30": {
    hint: "OUT FFH, wait about 0.5 ms, OUT 00H, wait again, forever. At 5 MHz, 0.5 ms is 2500 clocks: about 140 LOOPs.",
    run(env) {
      const { m, bench } = machine(env, ["dac", null]);
      const s = m.run(1e6);
      if (s.reason !== "budget") return { results: [no(`The program stopped: ${s.text || s.reason}`)] };
      const smp = bench.boards[0].samples[0].filter((e) => e.t > 50000);
      const levels = [...new Set(smp.map((e) => e.v))];
      const out = [];
      if (smp.length < 10) return { results: [no("Port A hardly changes: is the control word 80H, and does the program loop?")] };
      const lo = Math.min(...levels), hi = Math.max(...levels);
      out.push(levels.length <= 2 && hi - lo >= 200 ? ok(`Two levels: ${h2(lo)} and ${h2(hi)}`) : no(`Port A takes ${levels.length} levels (${levels.slice(0, 6).map(h2).join(" ")}): a square wave has two, like 00H and FFH`));
      const ups = smp.filter((e, k) => k > 0 && e.v > smp[k - 1].v).map((e) => e.t);
      const per = (ups[ups.length - 1] - ups[0]) / Math.max(1, ups.length - 1), f = 1e6 / per;
      out.push(f >= 850 && f <= 1150 ? ok(`${f.toFixed(0)} Hz`) : no(`${f.toFixed(0)} Hz: about 1000 Hz is wanted (each half about 0.5 ms)`));
      return { results: out };
    },
  },
  "31": {
    hint: "<code>UP: OUT DX, AL / INC AL / CMP AL, 0FFH / JNE UP</code>, then <code>DOWN: OUT DX, AL / DEC AL / JNZ DOWN</code>, and back to UP.",
    run(env) {
      const { m, bench } = machine(env, ["dac", null]);
      const s = m.run(3e6);
      if (s.reason !== "budget") return { results: [no(`The program stopped: ${s.text || s.reason}`)] };
      const v = bench.boards[0].samples[0].map((e) => e.v);
      let up = 0, down = 0, run = 0, dir = 0, bestUp = 0, bestDown = 0;
      for (let k = 1; k < v.length; k++) {
        const d = v[k] - v[k - 1];
        if (d === 1 && dir >= 0) { run = dir > 0 ? run + 1 : 1; dir = 1; bestUp = Math.max(bestUp, run); up++; }
        else if (d === -1 && dir <= 0) { run = dir < 0 ? run + 1 : 1; dir = -1; bestDown = Math.max(bestDown, run); down++; }
        else if (d === -1) { dir = -1; run = 1; down++; } else if (d === 1) { dir = 1; run = 1; up++; }
        else { dir = 0; run = 0; }
      }
      return { results: [
        bestUp >= 200 ? ok(`It rises a step at a time (${bestUp} steps in a row)`) : no(`The longest rise is ${bestUp} steps of 1: it should go from 00H to FFH`),
        bestDown >= 200 ? ok(`It falls a step at a time (${bestDown} steps)`) : no(`The longest fall is ${bestDown} steps of 1: it should come back down to 00H`),
      ] };
    },
  },
  "32": {
    hint: "Control word 98H for J1 (A in, C upper in, C lower out). Each time: 00H (channel 0), 08H (PC3 up: the channel is latched), 00H (PC3 down: the conversion starts) to port C, wait until PC7 (EOC) is 1, IN from port A, OUT to J2's port A.",
    run(env) {
      const { m, bench } = machine(env, ["adc", "leds"]);
      const out = [];
      for (const volts of [1.0, 3.7, 4.95, 0.2]) {
        bench.boards[0].knobs[0] = volts;
        const s = m.run(500000);
        if (s.reason !== "budget") { out.push(no(`The program stopped: ${s.text || s.reason}`)); break; }
        const want = Math.round((volts / 5) * 255), leds = bench.boards[1].leds();
        if (leds == null) { out.push(no("J2's port A is not an output (its control word, at 0FFF6H, should be 80H)")); break; }
        out.push(Math.abs(leds - want) <= 1 ? ok(`IN0 = ${volts.toFixed(2)} V: the LEDs show ${h2(leds)}`) : no(`IN0 = ${volts.toFixed(2)} V: the LEDs show ${h2(leds)}; it should be about ${h2(want)}`));
        if (Math.abs(leds - want) > 1) break;
      }
      if (!bench.boards[0].conversions.some((c) => c.ch === 0)) out.unshift(no("No conversion of channel 0 was started (a pulse on PC3: 1, then 0)."));
      return { results: out };
    },
  },
  "33": {
    hint: "A table of the four states (PA, PB, time) and a loop over it, forever; a delay procedure of 0.1 s units (29000 LOOPs each) called 50 or 10 times.",
    run(env) {
      const { m, bench } = machine(env, ["traffic", null]);
      const s = m.run(130e6);
      if (s.reason !== "budget") return { results: [no(`The program stopped: ${s.text || s.reason} (it should run forever)`)] };
      const log = bench.boards[0].log;
      const name = (l) => {
        const ns = l.N.g && l.S.g ? "G" : l.N.y && l.S.y ? "Y" : l.N.r && l.S.r ? "R" : "?";
        const ew = l.E.g && l.W.g ? "G" : l.E.y && l.W.y ? "Y" : l.E.r && l.W.r ? "R" : "?";
        return ns + ew;
      };
      // the states that lasted (a program writes PA, then PB: what shows in between does not count)
      const states = log.map((e) => ({ t: e.t, n: name(e.l), conflict: (e.l.N.g || e.l.S.g) && (e.l.E.g || e.l.W.g) }))
        .filter((x, k, a) => (a[k + 1] ? a[k + 1].t : m.now()) - x.t >= 5000);
      const out = [];
      out.push(states.some((x) => x.conflict) ? no("North-south and east-west were green together!") : ok("Never green both ways"));
      const seq = states.filter((x, k) => k === 0 || x.n !== states[k - 1].n);
      const want = ["GR", "YR", "RG", "RY"];
      const start = seq.findIndex((x) => x.n === "GR");
      const order = start < 0 ? [] : seq.slice(start, start + 9).map((x) => x.n);
      const goodOrder = order.length >= 5 && order.every((x, k) => x === want[k % 4]);
      out.push(goodOrder ? ok(`The order: ${order.slice(0, 5).join(" -> ")} (NS/EW: G green, Y amber, R red)`) : no(`The lights went ${seq.slice(0, 8).map((x) => x.n).join(" -> ")}; wanted GR -> YR -> RG -> RY -> GR (NS/EW)`));
      if (goodOrder) {
        const dur = (st) => { const k = seq.findIndex((x, i) => i >= start && x.n === st); return k >= 0 && seq[k + 1] ? (seq[k + 1].t - seq[k].t) / 1e6 : null; };
        const g = dur("GR"), y = dur("YR");
        out.push(g != null && g >= 4 && g <= 6.5 ? ok(`Green for ${g.toFixed(1)} s`) : no(`Green for ${g == null ? "?" : g.toFixed(1)} s: about 5 s is wanted`));
        out.push(y != null && y >= 0.6 && y <= 1.6 ? ok(`Amber for ${y.toFixed(1)} s`) : no(`Amber for ${y == null ? "?" : y.toFixed(1)} s: about 1 s is wanted`));
      }
      return { results: out };
    },
  },
  "34": {
    hint: "Control word 81H. Rows: put 0EFH, 0DFH, 0BFH, 07FH on port C in turn (one row line low), read port C, keep the low 4 bits: a 0 bit is the column of the key that is down.",
    run(env) {
      const { m, bench } = machine(env, ["keypad", null]);
      const kp = bench.boards[0], out = [];
      for (const k of [5, 0, 15, 10, rnd(16)]) {
        kp.press(k, true, m.now());
        const s = m.run(300000);
        kp.press(k, false, m.now());
        if (s.reason !== "budget") { out.push(no(`The program stopped: ${s.text || s.reason}`)); break; }
        const leds = kp.leds();
        out.push(leds === k ? ok(`Key ${k.toString(16).toUpperCase()}: the LEDs show ${h2(leds)}`) : no(`Key ${k.toString(16).toUpperCase()} (row ${k >> 2}, column ${k & 3}): the LEDs show ${leds == null ? "nothing (port A is an input)" : h2(leds)}`));
        if (leds !== k) break;
        m.run(100000);
      }
      return { results: out };
    },
  },
  "35": {
    hint: "Each byte: put it on port A, then PB = 04H (E = 1) and 00H (E = 0) for a command, 05H and 01H for a character (RS = 1); wait about 2 ms after each.",
    run(env) {
      const { m, bench } = machine(env, ["lcd", null]);
      const s = m.run(20e6);
      if (s.reason === "fault") return { results: [no(s.text)] };
      const lcd = bench.boards[0], [l1] = lcd.text(), out = [];
      out.push(lcd.displayOn ? ok("The display is on") : no("The display is off: send 0CH (display on)"));
      out.push(l1.startsWith("HELLO 8086") ? ok(`Line 1: "${l1.trimEnd()}"`) : no(`Line 1 shows "${l1.trimEnd()}"; it should start with HELLO 8086`));
      return { results: out };
    },
  },
  "36": {
    hint: "Control word 36H: counter 0 (00), LSB then MSB (11), mode 3 (011), binary (0). Count = 1.5 MHz / 1 kHz = 1500: OUT the low byte, then the high byte, to counter 0.",
    run(env) {
      const { m, bench } = machine(env);
      const s = m.run(2e6);
      if (s.reason === "fault") return { results: [no(s.text)] };
      const c = bench.pit.c[0], f = bench.pit.frequency(0), out = [];
      out.push(c.programmed && (c.mode === 3 || c.mode === 7) ? ok("Counter 0 is in mode 3 (square wave)") : no(c.programmed ? `Counter 0 is in mode ${c.mode}; a square wave is mode 3` : "Counter 0 was not programmed (control word to 0FFC6H)"));
      out.push(f > 0 && Math.abs(f - 1000) <= 20 ? ok(`OUT0: ${f.toFixed(1)} Hz (count ${c.n()})`) : no(f > 0 ? `OUT0 is ${f.toFixed(1)} Hz (count ${c.n()}); 1 kHz needs a count of 1500` : "OUT0 has no frequency yet: load the count (LSB, then MSB)"));
      return { results: out };
    },
  },
  "37": {
    hint: "The vector of INT 40H is at 0000:0100H (offset) and 0000:0102H (segment): <code>MOV WORD PTR ES:[100H], OFFSET ISR</code> with ES = 0. End the ISR with <code>MOV AL, 20H / OUT PIC0, AL</code> (EOI), then IRET; STI in the main program.",
    run(env) {
      const miss = need(env, ["COUNT"]); if (miss) return { results: miss };
      const { m, bench } = machine(env, ["leds", null]);
      const out = [];
      let s = m.run(300000);
      if (s.reason !== "budget") return { results: [no(`The program stopped before any interrupt: ${s.text || s.reason}`)] };
      if (!bench.pic.initialized) return { results: [no("The 8259 was not initialized (ICW1, ICW2, ICW4).")] };
      const presses = 3 + rnd(4);
      for (let k = 0; k < presses; k++) {
        bench.pic.setLine(0, true, m.now());
        s = m.run(200000);
        bench.pic.setLine(0, false, m.now());
        if (s.reason !== "budget") { out.push(no(`The program stopped: ${s.text || s.reason}`)); return { results: out }; }
      }
      const count = get(env, m, "COUNT", 1)[0];
      out.push(count === presses ? ok(`${presses} interrupts on IR0: COUNT = ${count}`) : no(`${presses} interrupts on IR0: COUNT = ${count}${count === 1 ? " (only the first one: is there an EOI at the end of the ISR?)" : count === 0 ? " (is the vector of INT 40H set, IR0 unmasked, and STI done?)" : ""}`));
      const leds = bench.boards[0].leds();
      out.push(leds === count ? ok(`The LEDs show ${h2(leds)}`) : no(`The LEDs show ${leds == null ? "nothing" : h2(leds)}; they should show COUNT`));
      out.push(bench.pic.isr === 0 ? ok("Every interrupt was ended with an EOI") : no("The 8259 still has an interrupt in service: the ISR must send an EOI (20H to 0FFC8H)"));
      return { results: out };
    },
  },
  "38": {
    hint: "Commands to 0FFD2H: 00H (mode), 0D0H (clear), 90H (write display RAM from 0, auto-increment); then the four codes to 0FFD0H.",
    run(env) {
      const { m, bench } = machine(env);
      const f = finish(m, 5e6); if (f) return { results: [f] };
      const ram = Array.from(bench.kdc.ram.slice(0, 4)), want = [0x06, 0x5B, 0x4F, 0x66];
      return { results: [ram.every((v, k) => v === want[k]) ? ok(`Digits 0-3: ${ram.map(h2).join(" ")} (1 2 3 4)`) : no(`Display RAM 0-3 holds ${ram.map(h2).join(" ")}; 1 2 3 4 are ${want.map(h2).join(" ")}`)] };
    },
  },
  "39": {
    hint: "After the reset (00H three times, then 40H) send the mode 4EH and the command 37H to 0FFDAH. Before each character, wait until status bit 0 (TxRDY) is 1; then OUT the character to 0FFD8H.",
    run(env) {
      const { m, bench } = machine(env);
      const f = finish(m, 20e6); if (f) return { results: [f] };
      bench.usart.tick(m.now() + 50000);
      const got = bench.usart.received;
      return { results: [got.includes("HELLO 8086") ? ok(`The terminal got "${got.trim()}"`) : no(`The terminal got "${got}"${got ? "" : " (is TxEN on: command 37H?)"}`)] };
    },
  },
};

function minmax(env, name, fn) {
  const miss = need(env, ["ARR", "COUNT", name]); if (miss) return { results: miss };
  const n = arrLen(env, "ARR");
  return cases([n, n - 1, n].map((count, i) => () => {
    const arr = Array.from({ length: n }, () => rnd(256));
    if (i === 1) arr[n - 1] = fn === Math.max ? 0xFF : 0x00;   // the extreme beyond COUNT must not count
    const { m } = machine(env); put(env, m, "ARR", arr); put(env, m, "COUNT", [count]);
    const f = finish(m); if (f) return [f];
    const got = get(env, m, name, 1)[0], want = fn(...arr.slice(0, count));
    return got === want ? [ok(`${arr.slice(0, count).map(h2).join(" ")}: ${name} = ${h2(got)}`)] : [no(`${arr.slice(0, count).map(h2).join(" ")}: ${name} = ${h2(got)}; it should be ${h2(want)}${count < n && got === fn(...arr) ? " (it looked past COUNT)" : ""}`)];
  }));
}

function sorted(env, cmp) {
  const miss = need(env, ["ARR", "COUNT"]); if (miss) return { results: miss };
  const n = arrLen(env, "ARR");
  return cases([n, n - 1, n].map((count, i) => () => {
    const arr = Array.from({ length: n }, () => rnd(256));
    if (i === 2) { arr[0] = 0x80; arr[1] = 0x7F; }                // unsigned: 80H is above 7FH
    const { m } = machine(env); put(env, m, "ARR", arr); put(env, m, "COUNT", [count]);
    const f = finish(m); if (f) return [f];
    const got = get(env, m, "ARR", n), want = [...arr.slice(0, count).sort(cmp), ...arr.slice(count)];
    return got.every((v, k) => v === want[k]) ? [ok(`${count} bytes: ${got.slice(0, count).map(h2).join(" ")}`)] : [no(`COUNT = ${count}, ARR was ${arr.map(h2).join(" ")}: it became ${got.map(h2).join(" ")}; it should be ${want.map(h2).join(" ")}`)];
  }));
}
