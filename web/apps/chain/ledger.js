// The lab's own Ethereum chain, in this browser: ten accounts with 100 Ether each, a block for every transaction, and a clock
// that can be put forward. It is kept from visit to visit.
import { World, transact } from "./evm.js";
import { addressOfKey, keccak, hex, bytes, concat, utf8, word } from "./crypto.js";

export const ETHER = 10n ** 18n, GWEI = 10n ** 9n;
const KEY = "foct.chain.state", VERSION = 1;
/** An address as people see it: capital letters are a checksum (EIP-55). */
export function pretty(a) { const h = hex(keccak(utf8(a))); return "0x" + [...a].map((c, i) => (parseInt(h[i], 16) > 7 ? c.toUpperCase() : c)).join(""); }
export const brief = (a) => { const p = pretty(a); return `${p.slice(0, 6)}…${p.slice(-4)}`; };
export function ether(v, digits = 6) { const neg = v < 0n, a = neg ? -v : v, whole = a / ETHER, rest = (a % ETHER).toString().padStart(18, "0").slice(0, digits).replace(/0+$/, ""); return `${neg ? "-" : ""}${whole}${rest ? "." + rest : ""}`; }

// What makes the hashes: a transaction's from its content, a block's from its number, the hash before it, its time and its transactions
export const hashOfTx = (t) => hex(keccak(concat(bytes(t.from), word(BigInt(t.nonce)), t.to ? bytes(t.to) : new Uint8Array(0), word(t.value), t.data)));
export const rootOf = (hashes) => hex(keccak(concat(new Uint8Array(0), ...hashes.map((h) => bytes(h)))));
export const hashOfBlock = (b) => hex(keccak(concat(word(BigInt(b.number)), bytes(b.parent), word(BigInt(b.time)), bytes(b.root))));

const text = (k, v) => (typeof v === "bigint" ? { $n: v.toString(16) } : v instanceof Uint8Array ? { $b: hex(v) } : v instanceof Map ? { $m: [...v] } : v);
const value = (k, v) => (v && typeof v === "object" ? (v.$n !== undefined ? BigInt("0x" + v.$n) : v.$b !== undefined ? bytes(v.$b) : v.$m !== undefined ? new Map(v.$m) : v) : v);

export class Ledger {
  constructor() {
    this.accounts = Array.from({ length: 10 }, (_, i) => ({ name: `Account ${i + 1}`, key: BigInt(i + 1), address: addressOfKey(BigInt(i + 1)) }));
    this.reset();
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null", value); if (s && s.version === VERSION) { this.world.accounts = s.accounts; Object.assign(this, { blocks: s.blocks, txs: s.txs, ahead: s.ahead, contracts: s.contracts }); } } catch { /* a new chain */ }
  }
  reset() {
    this.world = new World();
    for (const a of this.accounts) this.world.own(a.address).balance = 100n * ETHER;
    this.world.undo.length = 0;
    this.blocks = []; this.txs = []; this.ahead = 0; this.contracts = [];
    this.seal([]);
  }
  save() {
    const all = () => JSON.stringify({ version: VERSION, accounts: this.world.accounts, blocks: this.blocks, txs: this.txs, ahead: this.ahead, contracts: this.contracts }, text);
    for (const keep of [Infinity, 60, 10]) try { if (keep < this.txs.length) this.txs = this.txs.slice(-keep); localStorage.setItem(KEY, all()); return true; } catch { /* full: older transactions go */ }
    return false;
  }

  get last() { return this.blocks[this.blocks.length - 1]; }
  get now() { return Math.max(Math.floor(Date.now() / 1000) + this.ahead, this.last ? this.last.time + 1 : 0); }
  nameOf(address) { return this.accounts.find((a) => a.address === address)?.name || this.contracts.find((c) => c.address === address)?.name || null; }

  /** What a transaction sees of the block that it will be in */
  context(number = this.blocks.length, time = this.now) {
    return { number: BigInt(number), timestamp: BigInt(time), coinbase: "00000000000000000000000000000000000f0c70", gasLimit: 30000000n, basefee: GWEI, chainId: 1337n, random: BigInt("0x" + (this.blocks[number - 1]?.hash || "1")), hashOf: (n) => { const b = this.blocks[Number(n)]; return b ? BigInt("0x" + b.hash) : 0n; } };
  }
  /** A new block. Its hash covers its number, the hash of the block before, its time and its transactions. */
  seal(txs, time = this.now) {
    const number = this.blocks.length, parent = this.last?.hash || "0".repeat(64), root = rootOf(txs.map((t) => t.hash));
    const block = { number, parent, time, root, txs: txs.map((t) => t.hash), gas: txs.reduce((n, t) => n + t.gasUsed, 0) };
    block.hash = hashOfBlock(block);
    this.blocks.push(block);
    return block;
  }

  /** { from, to, value, data, gasLimit } -> the transaction with its receipt. It goes into a block of its own. */
  send(tx) {
    const time = this.now, number = this.blocks.length, nonce = this.world.get(tx.from).nonce, before = this.world.get(tx.from).balance;
    const r = transact(this.world, this.context(number, time), { ...tx, gasPrice: GWEI });
    if (r.refused) return r;
    const t = { ...tx, ...r, nonce, time, number, fee: BigInt(r.gasUsed) * GWEI, before };
    t.hash = hashOfTx(t);
    this.txs.push(t);
    this.seal([t], time);
    return t;
  }
  /** A call that changes nothing: views, and trying out */
  call(tx) { return transact(this.world, this.context(), { value: 0n, gasLimit: 30000000, ...tx, gasPrice: GWEI }, { dry: true }); }

  /** Runs a transaction of the past again, on the chain as it was then, and watches every step (watch), or its calls, events
   *  and changes of the storage (tell). before(world): the chain just before it */
  replay(t, watch, tell = null, before = null) {
    const world = new World();
    for (const a of this.accounts) world.own(a.address).balance = 100n * ETHER;
    for (const x of this.txs) { if (x === t) before?.(world); transact(world, this.context(x.number, x.time), { ...x, gasPrice: GWEI }, x === t ? { watch, tell } : {}); if (x === t) return world; }
    return world;
  }
}
