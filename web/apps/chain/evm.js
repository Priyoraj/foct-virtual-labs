// The Ethereum Virtual Machine: runs the bytecode of contracts and counts gas by the rules of the "Cancun" upgrade.
// World: the accounts. transact(): a whole transaction. With a tracer, every step can be watched.
import { keccak, sha256, ripemd160, recover, power, word, num, hex, concat } from "./crypto.js";

const M = (1n << 256n) - 1n, TOP = 1n << 255n, ADDRESS = (1n << 160n) - 1n, NONE = new Uint8Array(0);
const signed = (v) => (v & TOP ? v - M - 1n : v);
export const addr = (v) => (v & ADDRESS).toString(16).padStart(40, "0");
const isZero = (b) => !b || !b.length;

/** Accounts, with a way back: whatever fails is undone. */
export class World {
  constructor() { this.accounts = new Map(); this.undo = []; }
  get(a) { return this.accounts.get(a) || { nonce: 0n, balance: 0n, code: NONE, storage: new Map() }; }
  own(a) { let x = this.accounts.get(a); if (!x) { x = { nonce: 0n, balance: 0n, code: NONE, storage: new Map() }; this.accounts.set(a, x); this.undo.push(() => this.accounts.delete(a)); } return x; }
  set(a, key, v) { const x = this.own(a), old = x[key]; x[key] = v; this.undo.push(() => { x[key] = old; }); }
  load(a, k) { return this.get(a).storage.get(k) || 0n; }
  store(a, k, v) { const s = this.own(a).storage, old = s.get(k); if (v) s.set(k, v); else s.delete(k); this.undo.push(() => { if (old) s.set(k, old); else s.delete(k); }); }
  isEmpty(a) { const x = this.accounts.get(a); return !x || (!x.nonce && !x.balance && !x.code.length); }
  mark() { return this.undo.length; }
  back(n) { while (this.undo.length > n) this.undo.pop()(); }
}

class Fault extends Error {}
const fail = (text) => { throw new Fault(text); };

export const NAMES = {};
const op = (from, ...names) => names.forEach((n, i) => { NAMES[from + i] = n; });
op(0x00, "STOP", "ADD", "MUL", "SUB", "DIV", "SDIV", "MOD", "SMOD", "ADDMOD", "MULMOD", "EXP", "SIGNEXTEND");
op(0x10, "LT", "GT", "SLT", "SGT", "EQ", "ISZERO", "AND", "OR", "XOR", "NOT", "BYTE", "SHL", "SHR", "SAR");
op(0x20, "KECCAK256");
op(0x30, "ADDRESS", "BALANCE", "ORIGIN", "CALLER", "CALLVALUE", "CALLDATALOAD", "CALLDATASIZE", "CALLDATACOPY", "CODESIZE", "CODECOPY", "GASPRICE", "EXTCODESIZE", "EXTCODECOPY", "RETURNDATASIZE", "RETURNDATACOPY", "EXTCODEHASH");
op(0x40, "BLOCKHASH", "COINBASE", "TIMESTAMP", "NUMBER", "PREVRANDAO", "GASLIMIT", "CHAINID", "SELFBALANCE", "BASEFEE", "BLOBHASH", "BLOBBASEFEE");
op(0x50, "POP", "MLOAD", "MSTORE", "MSTORE8", "SLOAD", "SSTORE", "JUMP", "JUMPI", "PC", "MSIZE", "GAS", "JUMPDEST", "TLOAD", "TSTORE", "MCOPY", "PUSH0");
for (let i = 1; i <= 32; i++) NAMES[0x5f + i] = `PUSH${i}`;
for (let i = 1; i <= 16; i++) { NAMES[0x7f + i] = `DUP${i}`; NAMES[0x8f + i] = `SWAP${i}`; }
op(0xa0, "LOG0", "LOG1", "LOG2", "LOG3", "LOG4");
op(0xf0, "CREATE", "CALL", "CALLCODE", "RETURN", "DELEGATECALL", "CREATE2");
NAMES[0xfa] = "STATICCALL"; NAMES[0xfd] = "REVERT"; NAMES[0xfe] = "INVALID"; NAMES[0xff] = "SELFDESTRUCT";

const GAS = new Int32Array(256).fill(-1), gas = (n, ...codes) => { for (const c of codes) GAS[c] = n; };
for (let c = 0x60; c <= 0x9f; c++) GAS[c] = 3;
gas(0, 0x00, 0xf3, 0xfd); gas(2, 0x30, 0x32, 0x33, 0x34, 0x36, 0x38, 0x3a, 0x3d, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x48, 0x4a, 0x50, 0x58, 0x59, 0x5a, 0x5f);
gas(3, 0x01, 0x03, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x35, 0x37, 0x39, 0x3e, 0x49, 0x51, 0x52, 0x53, 0x5e);
gas(5, 0x02, 0x04, 0x05, 0x06, 0x07, 0x0b, 0x47); gas(8, 0x08, 0x09, 0x56); gas(10, 0x0a, 0x57); gas(1, 0x5b); gas(20, 0x40); gas(30, 0x20); gas(100, 0x5c, 0x5d);
gas(0, 0x31, 0x3b, 0x3c, 0x3f, 0x54, 0x55, 0xf0, 0xf1, 0xf2, 0xf4, 0xf5, 0xfa); gas(375, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4); gas(5000, 0xff);
const NEEDS = new Uint8Array(256), needs = (n, ...codes) => { for (const c of codes) NEEDS[c] = n; };
needs(1, 0x15, 0x19, 0x31, 0x35, 0x3b, 0x3f, 0x40, 0x49, 0x50, 0x51, 0x54, 0x56, 0x5c, 0xff); needs(2, 1, 2, 3, 4, 5, 6, 7, 0x0a, 0x0b, 0x10, 0x11, 0x12, 0x13, 0x14, 0x16, 0x17, 0x18, 0x1a, 0x1b, 0x1c, 0x1d, 0x20, 0x52, 0x53, 0x55, 0x57, 0x5d, 0xa0, 0xf3, 0xfd);
needs(3, 8, 9, 0x37, 0x39, 0x3e, 0x5e, 0xa1, 0xf0); needs(4, 0x3c, 0xa2, 0xf5); needs(5, 0xa3); needs(6, 0xa4, 0xf4, 0xfa); needs(7, 0xf1, 0xf2);
for (let i = 1; i <= 16; i++) { NEEDS[0x7f + i] = i; NEEDS[0x8f + i] = i + 1; }

const words = (n) => Math.ceil(n / 32);
const jumps = new WeakMap();
/** Places that a jump may go to: JUMPDEST that is not part of a number. */
function targets(code) { let t = jumps.get(code); if (!t) { t = new Uint8Array(code.length); for (let i = 0; i < code.length; i++) { const c = code[i]; if (c === 0x5b) t[i] = 1; else if (c >= 0x60 && c <= 0x7f) i += c - 0x5f; } jumps.set(code, t); } return t; }

export class Machine {
  /** world; block: { number, timestamp, coinbase, gasLimit, basefee, chainId, hashOf(number) }; tx: { origin, gasPrice }; watch(step): optional */
  constructor(world, block, tx, watch = null, tell = null) {
    Object.assign(this, { world, block, tx, watch, tell, logs: [], refund: 0, warm: new Set(), slots: new Set(), transient: new Map(), original: new Map(), created: new Set(), dead: new Set(), steps: 0 });
  }
  // what an undone call has "warmed", written or refunded is undone too
  mark() { return { w: this.world.mark(), logs: this.logs.length, refund: this.refund, warm: this.warm, slots: this.slots, transient: this.transient, dead: this.dead }; }
  keep() { this.warm = new Set(this.warm); this.slots = new Set(this.slots); this.transient = new Map(this.transient); this.dead = new Set(this.dead); }
  back(m) { this.world.back(m.w); this.logs.length = m.logs; Object.assign(this, { refund: m.refund, warm: m.warm, slots: m.slots, transient: m.transient, dead: m.dead }); }

  move(from, to, value) { if (value && from !== to) { this.world.set(from, "balance", this.world.get(from).balance - value); this.world.set(to, "balance", this.world.get(to).balance + value); } else if (value) this.world.own(to); }

  /** m: { caller, to, codeAt, value, data, gas, still, depth, moves } -> { ok, out, left, error } */
  call(m) {
    const at = this.mark();
    this.keep();
    this.tell?.({ type: "call", kind: m.moves === false ? "delegatecall" : m.still ? "staticcall" : "call", from: m.moves !== false ? m.caller : m.to, to: m.moves !== false ? m.to : m.codeAt, value: m.moves !== false ? m.value : 0n, data: m.data, depth: m.depth });
    if (m.moves !== false) this.move(m.caller, m.to, m.value);
    const n = BigInt("0x" + m.codeAt), pre = n > 0n && n < 11n ? PRECOMPILED[Number(n)] : null;
    let r;
    if (!pre && n > 5n && n < 11n) r = { ok: false, out: NONE, left: 0, error: "the built-in contracts for pairings and blobs (addresses 6 to 10) are not in this lab" }; else if (pre) {
      const p = pre(m.data);
      r = !p || p.gas > m.gas ? { ok: false, out: NONE, left: 0, error: "out of gas in a built-in contract" } : { ok: true, out: p.out, left: m.gas - p.gas };
    } else { const code = this.world.get(m.codeAt).code; r = code.length ? this.run({ ...m, code }) : { ok: true, out: NONE, left: m.gas }; }
    if (!r.ok) this.back(at);
    this.tell?.({ type: "end", ok: r.ok, out: r.out, error: r.error, depth: m.depth });
    return r;
  }

  /** m: { caller, value, init, gas, depth, address } */
  create(m) {
    const w = this.world, here = w.get(m.address);
    this.warm.add(m.address);
    if (here.nonce || here.code.length) return { ok: false, out: NONE, left: 0, error: "there is a contract at this address already" };
    const at = this.mark();
    this.keep();
    this.tell?.({ type: "call", kind: "create", from: m.caller, to: m.address, value: m.value, data: m.init, depth: m.depth });
    w.own(m.address);
    w.set(m.address, "nonce", 1n);
    if (here.storage.size) w.set(m.address, "storage", new Map());
    this.created.add(m.address);
    this.move(m.caller, m.address, m.value);
    const r = this.run({ caller: m.caller, to: m.address, value: m.value, data: NONE, code: m.init, gas: m.gas, still: false, depth: m.depth });
    if (r.ok) {
      const cost = 200 * r.out.length;
      if (r.out[0] === 0xef || r.out.length > 24576) Object.assign(r, { ok: false, left: 0, error: r.out.length > 24576 ? "the contract is larger than 24 KB" : "invalid code" });
      else if (cost > r.left) Object.assign(r, { ok: false, left: 0, error: "out of gas while the contract was stored" });
      else { r.left -= cost; w.set(m.address, "code", r.out); r.address = m.address; }
    }
    if (!r.ok) this.back(at);
    this.tell?.({ type: "end", ok: r.ok, out: r.ok ? NONE : r.out, error: r.error, depth: m.depth });
    return r;
  }

  run(m) {
    const f = { ...m, pc: 0, stack: [], mem: new Uint8Array(1024), size: 0, ret: NONE };
    try { const out = this.loop(f); return { ok: !f.reverted, out, left: f.gas, error: f.reverted ? "reverted" : null, pc: f.pc }; } catch (e) {
      if (!(e instanceof Fault)) { if (e instanceof RangeError) return { ok: false, out: NONE, left: 0, error: "too many calls inside each other" }; throw e; }
      return { ok: false, out: NONE, left: 0, error: e.message, pc: f.pc };
    }
  }

  loop(f) {
    const { code, stack: S, data } = f, world = this.world, ok = targets(code), self = f.to, watch = this.watch;
    const use = (n) => { if (n > f.gas) fail("out of gas"); f.gas -= n; };
    /** makes sure that memory reaches offset + size, and pays for it */
    const room = (at, n) => {
      if (n === 0n) return 0;
      const end = at + n;
      if (end > 0x1ffffffffn) fail("out of gas (memory)");
      const w = words(Number(end)), old = f.size / 32;
      if (w > old) {
        use(3 * w + Math.floor(w * w / 512) - (3 * old + Math.floor(old * old / 512)));
        f.size = w * 32;
        if (f.size > f.mem.length) { const b = new Uint8Array(Math.max(f.size, f.mem.length * 2)); b.set(f.mem); f.mem = b; }
      }
      return Number(at);
    };
    const near = (a) => { if (this.warm.has(a)) use(100); else { this.warm.add(a); use(2600); } };
    const copy = (src, to, from, n) => { const t = room(to, n), k = Number(n); use(3 * words(k)); if (!k) return; const a = from > BigInt(src.length) ? src.length : Number(from), part = src.subarray(a, a + k); f.mem.fill(0, t, t + k); f.mem.set(part, t); };
    const change = () => { if (f.still) fail("a view function (static call) tried to change something"); };
    const give = (v) => { S.push(v); };
    for (;;) {
      const c = f.pc < code.length ? code[f.pc] : 0, cost = GAS[c];
      if (watch) watch({ pc: f.pc, op: c, gas: f.gas, depth: f.depth, stack: S, mem: f.mem, size: f.size, to: self, code, codeAt: f.codeAt, caller: f.caller, value: f.value, data });
      this.steps++;
      if (cost < 0) fail(c === 0xfe ? "invalid opcode (0xfe)" : `invalid opcode 0x${c.toString(16)}`);
      if (S.length < NEEDS[c]) fail("stack underflow");
      use(cost);
      if (c >= 0x60 && c <= 0x7f) { const n = c - 0x5f; let v = 0n; for (let i = 1; i <= n; i++) v = v << 8n | BigInt(code[f.pc + i] || 0); if (S.length >= 1024) fail("stack overflow"); S.push(v); f.pc += n + 1; continue; }
      if (c >= 0x80 && c <= 0x8f) { if (S.length >= 1024) fail("stack overflow"); S.push(S[S.length - (c - 0x7f)]); f.pc++; continue; }
      if (c >= 0x90 && c <= 0x9f) { const a = S.length - 1, b = a - (c - 0x8f), t = S[a]; S[a] = S[b]; S[b] = t; f.pc++; continue; }
      switch (c) {
        case 0x00: return NONE;
        case 0x01: give((S.pop() + S.pop()) & M); break;
        case 0x02: give((S.pop() * S.pop()) & M); break;
        case 0x03: give((S.pop() - S.pop()) & M); break;
        case 0x04: { const a = S.pop(), b = S.pop(); give(b ? a / b : 0n); break; }
        case 0x05: { const a = signed(S.pop()), b = signed(S.pop()); give(b ? (a / b) & M : 0n); break; }
        case 0x06: { const a = S.pop(), b = S.pop(); give(b ? a % b : 0n); break; }
        case 0x07: { const a = signed(S.pop()), b = signed(S.pop()); give(b ? (a % b) & M : 0n); break; }
        case 0x08: { const a = S.pop(), b = S.pop(), n = S.pop(); give(n ? (a + b) % n : 0n); break; }
        case 0x09: { const a = S.pop(), b = S.pop(), n = S.pop(); give(n ? a * b % n : 0n); break; }
        case 0x0a: { const a = S.pop(), e = S.pop(); use(50 * (e ? Math.ceil(e.toString(16).length / 2) : 0)); give(power(a, e, M + 1n)); break; }
        case 0x0b: { const k = S.pop(), v = S.pop(); if (k < 31n) { const bit = k * 8n + 7n, mask = (1n << (bit + 1n)) - 1n; give(v >> bit & 1n ? v | (M ^ mask) : v & mask); } else give(v); break; }
        case 0x10: give(S.pop() < S.pop() ? 1n : 0n); break;
        case 0x11: give(S.pop() > S.pop() ? 1n : 0n); break;
        case 0x12: give(signed(S.pop()) < signed(S.pop()) ? 1n : 0n); break;
        case 0x13: give(signed(S.pop()) > signed(S.pop()) ? 1n : 0n); break;
        case 0x14: give(S.pop() === S.pop() ? 1n : 0n); break;
        case 0x15: give(S.pop() ? 0n : 1n); break;
        case 0x16: give(S.pop() & S.pop()); break;
        case 0x17: give(S.pop() | S.pop()); break;
        case 0x18: give(S.pop() ^ S.pop()); break;
        case 0x19: give(S.pop() ^ M); break;
        case 0x1a: { const i = S.pop(), v = S.pop(); give(i < 32n ? v >> (248n - i * 8n) & 255n : 0n); break; }
        case 0x1b: { const n = S.pop(), v = S.pop(); give(n < 256n ? v << n & M : 0n); break; }
        case 0x1c: { const n = S.pop(), v = S.pop(); give(n < 256n ? v >> n : 0n); break; }
        case 0x1d: { const n = S.pop(), v = signed(S.pop()); give(n < 256n ? v >> n & M : v < 0n ? M : 0n); break; }
        case 0x20: { const at = S.pop(), n = S.pop(), t = room(at, n), k = Number(n); use(6 * words(k)); give(num(keccak(f.mem.subarray(t, t + k)))); break; }
        case 0x30: give(BigInt("0x" + self)); break;
        case 0x31: { const a = addr(S.pop()); near(a); give(world.get(a).balance); break; }
        case 0x32: give(BigInt("0x" + this.tx.origin)); break;
        case 0x33: give(BigInt("0x" + f.caller)); break;
        case 0x34: give(f.value); break;
        case 0x35: { const i = S.pop(); if (i >= BigInt(data.length)) give(0n); else { const b = new Uint8Array(32); b.set(data.subarray(Number(i), Number(i) + 32)); give(num(b)); } break; }
        case 0x36: give(BigInt(data.length)); break;
        case 0x37: copy(data, S.pop(), S.pop(), S.pop()); break;
        case 0x38: give(BigInt(code.length)); break;
        case 0x39: copy(code, S.pop(), S.pop(), S.pop()); break;
        case 0x3a: give(this.tx.gasPrice); break;
        case 0x3b: { const a = addr(S.pop()); near(a); give(BigInt(world.get(a).code.length)); break; }
        case 0x3c: { const a = addr(S.pop()); near(a); copy(world.get(a).code, S.pop(), S.pop(), S.pop()); break; }
        case 0x3d: give(BigInt(f.ret.length)); break;
        case 0x3e: { const to = S.pop(), from = S.pop(), n = S.pop(); if (from + n > BigInt(f.ret.length)) fail("RETURNDATACOPY beyond the returned data"); copy(f.ret, to, from, n); break; }
        case 0x3f: { const a = addr(S.pop()); near(a); give(world.isEmpty(a) ? 0n : num(keccak(world.get(a).code))); break; }
        case 0x40: { const n = S.pop(), now = this.block.number; give(n < now && n + 256n >= now ? this.block.hashOf(n) : 0n); break; }
        case 0x41: give(BigInt("0x" + this.block.coinbase)); break;
        case 0x42: give(this.block.timestamp); break;
        case 0x43: give(this.block.number); break;
        case 0x44: give(this.block.random); break;
        case 0x45: give(this.block.gasLimit); break;
        case 0x46: give(this.block.chainId); break;
        case 0x47: give(world.get(self).balance); break;
        case 0x48: give(this.block.basefee); break;
        case 0x49: S.pop(); give(0n); break;
        case 0x4a: give(1n); break;
        case 0x50: S.pop(); break;
        case 0x51: { const t = room(S.pop(), 32n); give(num(f.mem.subarray(t, t + 32))); break; }
        case 0x52: { const t = room(S.pop(), 32n); f.mem.set(word(S.pop()), t); break; }
        case 0x53: { const t = room(S.pop(), 1n); f.mem[t] = Number(S.pop() & 255n); break; }
        case 0x54: { const k = S.pop(), s = self + k.toString(16); if (this.slots.has(s)) use(100); else { this.slots.add(s); use(2100); } give(world.load(self, k)); break; }
        case 0x55: {
          change();
          if (f.gas <= 2300) fail("out of gas");
          const k = S.pop(), v = S.pop(), s = self + k.toString(16), now = world.load(self, k);
          if (!this.original.has(s)) this.original.set(s, now);
          const was = this.original.get(s);
          if (!this.slots.has(s)) { this.slots.add(s); use(2100); }
          if (v === now) use(100); else if (now === was) { use(was ? 2900 : 20000); if (was && !v) this.refund += 4800; } else {
            use(100);
            if (was) { if (!now) this.refund -= 4800; else if (!v) this.refund += 4800; }
            if (v === was) this.refund += was ? 2800 : 19900;
          }
          if (v !== now) this.tell?.({ type: "store", to: self, slot: k, value: v, was: now });
          world.store(self, k, v);
          break;
        }
        case 0x56: { const t = S.pop(); if (t >= BigInt(code.length) || !ok[Number(t)]) fail("invalid jump"); f.pc = Number(t); continue; }
        case 0x57: { const t = S.pop(), yes = S.pop(); if (yes) { if (t >= BigInt(code.length) || !ok[Number(t)]) fail("invalid jump"); f.pc = Number(t); continue; } break; }
        case 0x58: give(BigInt(f.pc)); break;
        case 0x59: give(BigInt(f.size)); break;
        case 0x5a: give(BigInt(f.gas)); break;
        case 0x5b: break;
        case 0x5c: give(this.transient.get(self + S.pop().toString(16)) || 0n); break;
        case 0x5d: change(); this.transient.set(self + S.pop().toString(16), S.pop()); break;
        case 0x5e: { const to = S.pop(), from = S.pop(), n = S.pop(); room(to > from ? to : from, n); const a = Number(to), b = Number(from), k = Number(n); use(3 * words(k)); if (k) f.mem.copyWithin(a, b, b + k); break; }
        case 0x5f: give(0n); break;
        case 0xa0: case 0xa1: case 0xa2: case 0xa3: case 0xa4: {
          change();
          const at = S.pop(), n = S.pop(), topics = [];
          for (let i = 0xa0; i < c; i++) topics.push(S.pop());
          use(375 * topics.length);
          const t = room(at, n);
          use(8 * Number(n));
          this.logs.push({ address: self, topics, data: f.mem.slice(t, t + Number(n)) });
          this.tell?.({ type: "log", log: this.logs[this.logs.length - 1] });
          break;
        }
        case 0xf0: case 0xf5: {
          change();
          const value = S.pop(), at = S.pop(), n = S.pop(), salt = c === 0xf5 ? S.pop() : null, t = room(at, n), k = Number(n);
          if (k > 49152) fail("the code for the new contract is too long");
          use(32000 + (salt === null ? 2 : 8) * words(k));
          f.ret = NONE;
          const me = world.get(self);
          if (me.balance < value || f.depth >= 1024) { give(0n); break; }
          const init = f.mem.slice(t, t + k), nonce = me.nonce, address = salt === null ? createAddress(self, nonce) : hex(keccak(concat(Uint8Array.of(0xff), bytes20(self), word(salt), keccak(init))).subarray(12)), g = f.gas - Math.floor(f.gas / 64);
          f.gas -= g;
          world.set(self, "nonce", nonce + 1n);
          const r = this.create({ caller: self, value, init, gas: g, depth: f.depth + 1, address });
          f.gas += r.left;
          f.ret = r.ok ? NONE : r.out;
          give(r.ok ? BigInt("0x" + address) : 0n);
          break;
        }
        case 0xf1: case 0xf2: case 0xf4: case 0xfa: {
          const wish = S.pop(), a = addr(S.pop()), value = c === 0xf1 || c === 0xf2 ? S.pop() : 0n, inAt = S.pop(), inN = S.pop(), outAt = S.pop(), outN = S.pop();
          if (c === 0xf1 && value) change();
          const t = room(inAt, inN), o = room(outAt, outN);
          near(a);
          if (value) { use(9000); if (c === 0xf1 && world.isEmpty(a)) use(25000); }
          const most = f.gas - Math.floor(f.gas / 64), g = wish < BigInt(most) ? Number(wish) : most;
          f.gas -= g;
          const more = value ? 2300 : 0;
          if ((value && world.get(self).balance < value) || f.depth >= 1024) { f.gas += g + more; f.ret = NONE; give(0n); break; }
          const input = f.mem.slice(t, t + Number(inN)), base = { data: input, gas: g + more, depth: f.depth + 1, codeAt: a };
          const r = this.call(c === 0xf1 ? { ...base, caller: self, to: a, value, still: f.still } : c === 0xfa ? { ...base, caller: self, to: a, value: 0n, still: true }
            : c === 0xf2 ? { ...base, caller: self, to: self, value, still: f.still, moves: false } : { ...base, caller: f.caller, to: self, value: f.value, still: f.still, moves: false });
          f.gas += r.left;
          f.ret = r.out;
          if (!r.ok) this.lastError = r.error;
          f.mem.set(r.out.subarray(0, Number(outN)), o);
          give(r.ok ? 1n : 0n);
          break;
        }
        case 0xf3: case 0xfd: { const at = S.pop(), n = S.pop(), t = room(at, n); if (c === 0xfd) f.reverted = true; return f.mem.slice(t, t + Number(n)); }
        case 0xff: {
          change();
          const a = addr(S.pop()), all = world.get(self).balance;
          if (!this.warm.has(a)) { this.warm.add(a); use(2600); }
          if (all && world.isEmpty(a)) use(25000);
          this.move(self, a, all);
          if (this.tell) { this.tell({ type: "call", kind: "selfdestruct", from: self, to: a, value: all, data: NONE, depth: f.depth + 1 }); this.tell({ type: "end", ok: true, out: NONE, depth: f.depth + 1 }); }
          if (this.created.has(self)) { if (a === self) world.set(self, "balance", 0n); this.dead.add(self); }
          return NONE;
        }
      }
      if (S.length > 1024) fail("stack overflow");
      f.pc++;
    }
  }
}

const bytes20 = (a) => word(BigInt("0x" + a)).subarray(12);
/** The address of a contract that an account creates: from the account and its number of transactions (RLP). */
export function createAddress(from, nonce) {
  const n = nonce === 0n ? Uint8Array.of(0x80) : nonce < 128n ? Uint8Array.of(Number(nonce)) : (() => { const b = word(nonce), k = b.findIndex((x) => x); return concat(Uint8Array.of(0x80 + 32 - k), b.subarray(k)); })();
  const body = concat(Uint8Array.of(0x94), bytes20(from), n);
  return hex(keccak(concat(Uint8Array.of(0xc0 + body.length), body)).subarray(12));
}

const part = (d, at, n) => { const b = new Uint8Array(n); b.set(d.subarray(at, at + n)); return b; };
const PRECOMPILED = {
  1: (d) => { const a = recover(part(d, 0, 32), num(part(d, 32, 32)), num(part(d, 64, 32)), num(part(d, 96, 32))); return { gas: 3000, out: a ? word(BigInt("0x" + a)) : NONE }; },
  2: (d) => ({ gas: 60 + 12 * words(d.length), out: sha256(d) }),
  3: (d) => ({ gas: 600 + 120 * words(d.length), out: concat(new Uint8Array(12), ripemd160(d)) }),
  4: (d) => ({ gas: 15 + 3 * words(d.length), out: d.slice() }),
  5: (d) => {
    const [b, e, m] = [0, 32, 64].map((k) => Number(num(part(d, k, 32)))), exp = part(d, 96 + b, e), first = num(exp.subarray(0, 32)), bits = first ? first.toString(2).length - 1 : 0;
    const turns = Math.max(1, e <= 32 ? bits : 8 * (e - 32) + bits), w = Math.ceil(Math.max(b, m) / 8), r = power(num(part(d, 96, b)), num(exp), num(part(d, 96 + b + e, m))), h = m ? r.toString(16).padStart(2 * m, "0") : "";
    return { gas: Math.max(200, Math.floor(w * w * turns / 3)), out: Uint8Array.from({ length: m }, (_, i) => parseInt(h.substr(2 * i, 2), 16)) };
  },
};

/** What a transaction costs before anything runs. */
export function baseGas(data, creates) { let g = 21000; for (const b of data) g += b ? 16 : 4; return creates ? g + 32000 + 2 * words(data.length) : g; }

/** A whole transaction: { from, to (null creates a contract), value, data, gasLimit, gasPrice } -> receipt. dry: a call, nothing stays. */
export function transact(world, block, tx, { dry = false, watch = null, tell = null } = {}) {
  const from = world.get(tx.from), base = baseGas(tx.data, !tx.to), limit = tx.gasLimit, price = dry ? 0n : tx.gasPrice, creates = !tx.to;
  const refuse = (error) => ({ refused: true, ok: false, error });
  if (base > limit) return refuse(`the gas limit is too low: this transaction needs at least ${base} gas`);
  if (from.balance < tx.value + BigInt(limit) * price) return refuse("the account has not enough Ether for the value and the gas");
  if (creates && tx.data.length > 49152) return refuse("the contract is too large to be created (49 KB with its constructor)");
  const start = world.mark(), nonce = from.nonce, m = new Machine(world, block, { origin: tx.from, gasPrice: tx.gasPrice }, watch, tell), address = creates ? createAddress(tx.from, nonce) : null;
  world.set(tx.from, "balance", from.balance - BigInt(limit) * price);
  world.set(tx.from, "nonce", nonce + 1n);
  for (const a of [tx.from, creates ? address : tx.to, block.coinbase]) m.warm.add(a);
  for (let i = 1; i <= 10; i++) m.warm.add(addr(BigInt(i)));
  const r = creates ? m.create({ caller: tx.from, value: tx.value, init: tx.data, gas: limit - base, depth: 0, address }) : m.call({ caller: tx.from, to: tx.to, codeAt: tx.to, value: tx.value, data: tx.data, gas: limit - base, still: false, depth: 0 });
  let used = limit - r.left;
  if (r.ok) used -= Math.min(m.refund, Math.floor(used / 5));
  const receipt = { ok: r.ok, error: r.error, out: r.out, gasUsed: used, logs: r.ok ? m.logs : [], address: r.ok ? address : null, steps: m.steps, inner: m.lastError };
  if (dry) { world.back(start); world.undo.length = start; return receipt; }
  world.set(tx.from, "balance", world.get(tx.from).balance + BigInt(limit - used) * price);
  if (r.ok) for (const a of m.dead) world.accounts.delete(a);
  world.undo.length = 0;                                                            // it is final now
  return receipt;
}
