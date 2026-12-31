// The ABI of Ethereum contracts: values as people write them <-> bytes, for calls, results, events and errors.
import { keccak, hex, bytes, concat, utf8, word, num } from "./crypto.js";

export const typeOf = (p) => (p.type.startsWith("tuple") ? `(${p.components.map(typeOf).join(",")})${p.type.slice(5)}` : p.type);
export const signature = (f) => `${f.name}(${(f.inputs || []).map(typeOf).join(",")})`;
export const selector = (f) => hex(keccak(utf8(signature(f)))).slice(0, 8);
export const topic = (f) => num(keccak(utf8(signature(f))));
const M = 1n << 256n, arrayOf = (type) => { const m = /^(.*)\[(\d*)\]$/.exec(type); return m && { inner: m[1], n: m[2] === "" ? null : +m[2] }; };
const isDynamic = (p) => { const a = arrayOf(p.type); if (a) return a.n === null || isDynamic({ ...p, type: a.inner }); return p.type === "string" || p.type === "bytes" || (p.type === "tuple" && p.components.some(isDynamic)); };

/** A number as typed: 12, 0x1f, 1_000, 2e18, "1.5 ether", -3 */
export function number(text) {
  const t = String(text).trim().replace(/_/g, "").replace(/^"(.*)"$/, "$1"), m = /^(-?)(\d+)(?:\.(\d+))?(?:e(\d+))?\s*(wei|gwei|ether)?$/i.exec(t);
  if (/^-?0x[\da-f]+$/i.test(t)) return t[0] === "-" ? -BigInt(t.slice(1)) : BigInt(t);
  if (!m) throw new Error(`"${text}" is not a number`);
  const zeros = +(m[4] || 0) + ({ gwei: 9, ether: 18 }[(m[5] || "").toLowerCase()] || 0), part = m[3] || "";
  if (part.length > zeros) throw new Error(`${text}: Solidity has no fractions`);
  const v = BigInt(m[2] + part) * 10n ** BigInt(zeros - part.length);
  return m[1] ? -v : v;
}

/** [ ... ] with names, addresses and numbers that need no quotes -> nested arrays of texts */
function listOf(text) {
  const t = String(text).trim();
  if (!/^\[[^]*\]$/.test(t) && !/^\([^]*\)$/.test(t)) throw new Error(`write a list as [1, 2, 3], not ${t || "nothing"}`);
  const out = []; let depth = 0, quote = "", part = "";
  for (const c of t.slice(1, -1)) {
    if (quote) { part += c; if (c === quote && !part.endsWith("\\" + quote)) quote = ""; continue; }
    if (c === '"' || c === "'") quote = c; else if ("[(".includes(c)) depth++; else if ("])".includes(c)) depth--;
    if (c === "," && !depth) { out.push(part); part = ""; } else part += c;
  }
  if (part.trim() || out.length) out.push(part);
  return out;
}
const unquote = (s) => { const t = String(s).trim(); try { return /^"[^]*"$/.test(t) ? JSON.parse(t) : /^'[^]*'$/.test(t) ? t.slice(1, -1) : String(s); } catch { return t.slice(1, -1); } };

export function encodeOne(p, value) {
  const { type } = p, a = arrayOf(type);
  if (a) {
    const items = Array.isArray(value) ? value : listOf(value), inner = { ...p, type: a.inner };
    if (a.n !== null && items.length !== a.n) throw new Error(`${type} needs ${a.n} values, not ${items.length}`);
    const body = encode(items.map(() => inner), items);
    return a.n === null ? concat(word(BigInt(items.length)), body) : body;
  }
  if (type === "tuple") { const items = Array.isArray(value) ? value : listOf(value); if (items.length !== p.components.length) throw new Error(`a struct with ${p.components.length} values is needed: [${p.components.map((c) => c.name).join(", ")}]`); return encode(p.components, items); }
  if (type === "string") { const b = utf8(unquote(value)); return concat(word(BigInt(b.length)), pad(b)); }
  if (type === "bytes") { const b = raw(value); return concat(word(BigInt(b.length)), pad(b)); }
  const fixed = /^bytes(\d+)$/.exec(type);
  if (fixed) { const b = raw(value); if (b.length > +fixed[1]) throw new Error(`${type} holds ${fixed[1]} bytes, not ${b.length}`); return pad(b.length ? b : new Uint8Array(1)); }
  if (type === "bool") { const t = unquote(value).trim().toLowerCase(); if (!/^(true|false|1|0)$/.test(t)) throw new Error(`write true or false, not ${t || "nothing"}`); return word(t === "true" || t === "1" ? 1n : 0n); }
  if (type === "address" || type.startsWith("contract")) { const t = unquote(value).trim(); if (!/^0x[\da-f]{40}$/i.test(t)) throw new Error(`"${t}" is not an address (0x and 40 digits)`); return word(BigInt(t)); }
  const n = number(unquote(value)), bits = BigInt(/\d+$/.exec(type)?.[0] || 256), low = type.startsWith("int") ? -(1n << (bits - 1n)) : 0n, high = type.startsWith("int") ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
  if (n < low || n > high) throw new Error(`${n} does not fit into ${type} (${type.startsWith("uint") ? `0 to 2^${bits} - 1` : `-2^${bits - 1n} to 2^${bits - 1n} - 1`})`);
  return word(n < 0n ? n + M : n);
}
const pad = (b) => { const r = new Uint8Array(Math.ceil(b.length / 32) * 32); r.set(b); return r; };
/** bytes: 0x..., or a text */
const raw = (v) => { const t = unquote(v); if (/^\s*0x/i.test(t)) { if (!/^\s*0x([\da-f]{2})*\s*$/i.test(t)) throw new Error(`${t.trim()} is not a row of bytes (0x and an even number of digits)`); return t.trim().length > 2 ? bytes(t.trim()) : new Uint8Array(0); } return utf8(t); };

export function encode(params, values) {
  const parts = params.map((p, i) => ({ dynamic: isDynamic(p), body: encodeOne(p, values[i]) })), head = parts.reduce((n, x) => n + (x.dynamic ? 32 : x.body.length), 0);
  let at = head;
  const heads = parts.map((x) => { if (!x.dynamic) return x.body; const w = word(BigInt(at)); at += x.body.length; return w; });
  return concat(...heads, ...parts.filter((x) => x.dynamic).map((x) => x.body));
}
/** inputs: what stands in the fields of a function's form */
export function encodeCall(f, values) {
  const all = f.inputs || [];
  return concat(f.type === "constructor" ? new Uint8Array(0) : bytes(selector(f)), encode(all, all.map((p, i) => { try { encodeOne(p, values[i] ?? ""); return values[i] ?? ""; } catch (e) { throw new Error(`${p.name || `value ${i + 1}`}: ${e.message}`); } })));
}

const headSize = (p) => { if (isDynamic(p)) return 32; const a = arrayOf(p.type); if (a) return a.n * headSize({ ...p, type: a.inner }); return p.type === "tuple" ? p.components.reduce((n, c) => n + headSize(c), 0) : 32; };
function decodeOne(p, d, at) {
  const { type } = p, a = arrayOf(type), at32 = (k) => { if (k + 32 > d.length) throw new Error("the data is too short"); return num(d.subarray(k, k + 32)); };
  if (a) { let n = a.n, from = at; if (n === null) { n = Number(at32(at)); from = at + 32; } if (n > 1e5) throw new Error("the data is not what the ABI says"); return decode(Array.from({ length: n }, () => ({ ...p, type: a.inner })), d, from); }
  if (type === "tuple") return decode(p.components, d, at);
  if (type === "string" || type === "bytes") { const n = Number(at32(at)); if (at + 32 + n > d.length) throw new Error("the data is too short"); const b = d.subarray(at + 32, at + 32 + n); return type === "string" ? new TextDecoder().decode(b) : "0x" + hex(b); }
  const v = at32(at), fixed = /^bytes(\d+)$/.exec(type);
  if (fixed) return "0x" + hex(d.subarray(at, at + +fixed[1]));
  if (type === "bool") return v !== 0n;
  if (type === "address") return "0x" + v.toString(16).padStart(40, "0").slice(-40);
  return type.startsWith("int") && v >> 255n ? v - M : v;
}
export function decode(params, d, base = 0) {
  let at = base;
  return params.map((p) => { const here = at; at += headSize(p); return decodeOne(p, d, isDynamic(p) ? base + Number(num(d.subarray(here, here + 32))) : here); });
}

/** A decoded value as text */
export function show(v, p) {
  if (Array.isArray(v)) return p && p.type === "tuple" ? `{ ${v.map((x, i) => `${p.components[i].name || i}: ${show(x, p.components[i])}`).join(", ")} }` : `[${v.map((x) => show(x, p && { ...p, type: arrayOf(p.type)?.inner || "" })).join(", ")}]`;
  return typeof v === "string" && p && p.type === "string" ? JSON.stringify(v) : String(v);
}

const PANIC = { 0x01: "assert(false)", 0x11: "a calculation went over the largest or under the smallest number (overflow)", 0x12: "a division by zero", 0x21: "a number that is no value of the enum", 0x22: "damaged storage", 0x31: "pop() of an empty array", 0x32: "an index outside the array", 0x41: "too much memory", 0x51: "a function variable without a function" };
/** Why a call failed: from the returned bytes and the errors of all known contracts */
export function reason(out, errors) {
  if (!out.length) return "";
  const id = hex(out.subarray(0, 4)), d = out.subarray(4);
  try {
    if (id === "08c379a0") return decode([{ type: "string" }], d)[0];
    if (id === "4e487b71") { const n = Number(decode([{ type: "uint256" }], d)[0]); return PANIC[n] || `panic ${n}`; }
    const e = errors.find((x) => selector(x) === id);
    if (e) return `${e.name}(${decode(e.inputs, d).map((v, i) => `${e.inputs[i].name ? e.inputs[i].name + ": " : ""}${show(v, e.inputs[i])}`).join(", ")})`;
  } catch { /* not what it seemed */ }
  return `unknown error 0x${hex(out.subarray(0, 36))}`;
}

/** An event: { name, args: [[name, text] ...] } or null */
export function event(log, events) {
  const e = events.find((x) => !x.anonymous && topic(x) === log.topics[0] && x.inputs.filter((p) => p.indexed).length === log.topics.length - 1);
  if (!e) return null;
  try {
    const plain = decode(e.inputs.filter((p) => !p.indexed), log.data); let t = 1, k = 0;
    return { name: e.name, args: e.inputs.map((p) => { if (!p.indexed) return [p.name, show(plain[k++], p)]; const w = word(log.topics[t++]); return [p.name, isDynamic(p) || arrayOf(p.type) || p.type === "tuple" ? `keccak256 0x${hex(w)}` : show(decode([p], w)[0], p)]; }) };
  } catch { return null; }
}
