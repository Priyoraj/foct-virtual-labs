// Pictures of the Blockchain lab, from its own chain: the blocks with their links, and who calls whom in a transaction.
import { el } from "/assets/js/lab.js";
import { hashOfTx, rootOf, hashOfBlock, ether, brief, pretty, ETHER } from "./ledger.js";
import { decode, show as text, reason, event, signature, selector } from "./abi.js";
import { concat, keccak, num, word, hex } from "./crypto.js";

const NS = "http://www.w3.org/2000/svg";
export const svg = (tag, props = {}, ...c) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined) e.setAttribute(k, v); e.append(...c.filter((x) => x !== null && x !== undefined)); return e; };
/** The same hash has the same colour everywhere: so the eye sees which block points to which. */
export const tint = (h) => (/^0+$/.test(h) ? "var(--faint)" : `hsl(${parseInt(h.slice(0, 4), 16) % 360} 62% 46%)`);
const chip = (h, title) => el("code", { class: "v-hash", style: `--tint:${tint(h)}`, title: `${title}\n0x${h}` }, `${h.slice(0, 6)}…${h.slice(-4)}`);

// ---------------------------------------------------------------- the chain
/** Draws the blocks. "Change" works on a copy: the true chain stays as it is. */
export class BlocksView {
  constructor(box, ledger, open) { Object.assign(this, { box, ledger, open, copy: null, seen: 0 }); }
  /** The copy that may be changed: blocks and their transactions */
  start() { this.copy = this.ledger.blocks.map((b) => ({ ...b, list: b.txs.map((h) => { const t = this.ledger.txs.find((x) => x.hash === h); return t ? { ...t } : { hash: h, gone: true }; }), touched: false })); }
  recount(b) { for (const t of b.list) if (!t.gone) t.hash = hashOfTx(t); b.txs = b.list.map((t) => t.hash); b.root = rootOf(b.txs); b.hash = hashOfBlock(b); }
  draw() {
    const { ledger, box } = this, blocks = this.copy || ledger.blocks, true_ = ledger.blocks, strip = el("div", { class: "v-chain" }), broken = this.copy ? this.copy.findIndex((b, i) => i && b.parent !== this.copy[i - 1].hash) : -1, last = blocks[blocks.length - 1];
    const from = Math.max(0, blocks.length - 60);
    if (from) strip.append(el("div", { class: "v-more" }, `… ${from} earlier blocks`));
    for (let i = from; i < blocks.length; i++) {
      const b = blocks[i], bad = broken >= 0 && i >= broken, link = i > 0 ? el("div", { class: `v-link${broken === i ? " broken" : ""}`, style: `--tint:${tint(b.parent)}`, title: broken === i ? "This block still has the old hash of the block before it: the chain is broken here" : "The hash of the block before is part of this block" }, broken === i ? "✖" : "") : null;
      const list = (this.copy ? b.list : b.txs.map((h) => ledger.txs.find((t) => t.hash === h) || { hash: h, gone: true }));
      const card = el("div", { class: `v-block${bad ? " bad" : ""}${b.touched ? " touched" : ""}${!this.copy && i >= this.seen && this.seen ? " fresh" : ""}` },
        el("div", { class: "v-top" }, el("b", {}, i ? `Block ${b.number}` : "Block 0, the first one"), el("button", { type: "button", class: "v-pen", title: "Change something in this block, and see what happens to the chain", onclick: () => this.edit(i) }, "change")),
        el("div", { class: "v-time" }, new Date(b.time * 1000).toLocaleString([], { dateStyle: "short", timeStyle: "medium" })),
        el("div", { class: "v-txs" }, ...(list.length ? list.map((t) => (t.gone ? el("span", {}, "an earlier transaction") : el("button", { type: "button", class: t.ok === false ? "no" : "", title: "Show who calls whom", onclick: () => { const real = ledger.txs.find((x) => x.number === b.number); if (real) this.open(real); } }, `${t.ok === false ? "✖ " : ""}${t.title || (t.to ? "transfer" : "new contract")}${t.value ? `, ${ether(t.value)} Ether` : ""}`))) : [el("span", {}, "no transactions")])),
        el("div", { class: "v-line" }, "parent ", chip(b.parent, "Hash of the block before")), el("div", { class: "v-line" }, "hash ", chip(b.hash, "Hash of this block")));
      if (this.editing === i) card.append(this.form(b, i));
      strip.append(...(link ? [link] : []), card);
    }
    const says = !this.copy ? "Every block carries the hash of the block before it: equal colours are equal hashes. Press “change” in an old block and see what happens."
      : broken >= 0 ? `Block ${broken} still carries the old hash of block ${broken - 1}: the link is broken, and everything after it is no longer valid. To hide the change, block ${broken} has to be made again. Then its own hash changes too…`
        : this.copy.some((b) => b.touched) ? (last.hash === true_[true_.length - 1].hash ? "Nothing has changed." : `Your copy fits together again, but its last hash is ${last.hash.slice(0, 6)}…, and all other computers have ${true_[true_.length - 1].hash.slice(0, 6)}…: they do not accept it. On a real chain each new block also has to be mined again (see Mining).`)
          : "This is a copy of the chain. Change a value or the time in the block that you opened.";
    const act = (label, fn, main) => el("button", { type: "button", class: `btn btn-sm${main ? " btn-primary" : ""}`, onclick: fn }, label);
    const buttons = !this.copy ? [] : [broken >= 0 ? act(`Make block ${broken} again`, () => { const b = this.copy[broken]; b.parent = this.copy[broken - 1].hash; b.touched = true; this.recount(b); this.draw(); }, true) : null, broken >= 0 && broken < blocks.length - 1 ? act("Make all later blocks again", () => { for (let i = broken; i < this.copy.length; i++) { this.copy[i].parent = this.copy[i - 1].hash; this.copy[i].touched = true; this.recount(this.copy[i]); } this.draw(); }) : null, act("Back to the true chain", () => { this.copy = null; this.editing = null; this.draw(); })];
    const old = box.querySelector(".v-chain"), at = old && this.copy ? old.scrollLeft : null;
    box.replaceChildren(el("div", { class: `v-say${broken >= 0 ? " bad" : ""}` }, el("span", {}, says), ...buttons), strip);
    strip.scrollLeft = at ?? strip.scrollWidth;
    if (!this.copy) this.seen = blocks.length;
  }
  edit(i) { if (!this.copy) this.start(); this.editing = this.editing === i ? null : i; this.draw(); }
  form(b, i) {
    const t = b.list.find((x) => !x.gone), change = (fn) => { fn(); b.touched = true; this.recount(b); this.draw(); }, box = el("div", { class: "v-form" });
    if (t) box.append(el("label", {}, "Ether in the transaction", el("input", { type: "text", value: ether(t.value, 18), onchange: (e) => { const m = /^\s*(\d+)(?:\.(\d{1,18}))?\s*$/.exec(e.target.value); if (m) change(() => { t.value = BigInt(m[1]) * ETHER + BigInt((m[2] || "").padEnd(18, "0") || 0); }); else e.target.value = ether(t.value, 18); } })));
    box.append(el("label", {}, "Time, seconds later", el("input", { type: "number", value: b.time - this.ledger.blocks[i].time, onchange: (e) => change(() => { b.time = this.ledger.blocks[i].time + Math.trunc(+e.target.value || 0); }) })));
    return box;
  }
}

// ---------------------------------------------------------------- one transaction: who calls whom
/** The names of storage slots, from the compiler's layout: simple variables, and mappings and lists for the keys that are known */
function slots(layout, keys, nameOf) {
  const out = new Map(), T = layout?.types || {}, say = (v, type) => { const t = T[type]; if (!t) return v < 100000n ? String(v) : `0x${v.toString(16)}`; if (/^t_address|^t_contract/.test(type)) return v ? nameOf(v.toString(16).padStart(40, "0")) : "nobody"; if (type === "t_bool") return v ? "true" : "false"; if (/^t_string|^t_bytes_/.test(type)) { const h = v.toString(16).padStart(64, "0"), n = parseInt(h.slice(62), 16); return n % 2 ? "a long text" : `"${new TextDecoder().decode(Uint8Array.from({ length: n / 2 }, (_, i) => parseInt(h.substr(i * 2, 2), 16)))}"`; } if (/^t_enum/.test(type)) return String(v); return /^t_uint256$/.test(type) && v >= ETHER / 1000n && v % (ETHER / 1000n) === 0n ? `${ether(v)}e18` : v > 10n ** 24n ? `0x${v.toString(16).slice(0, 10)}…` : String(v); };
  const put = (slot, name, type, offset = 0, depth = 0) => {
    const t = T[type];
    if (!t || depth > 3) return;
    if (t.encoding === "mapping") { for (const [k, label] of keys) put(num(keccak(concat(word(k), word(slot)))), `${name}[${label}]`, t.value, 0, depth + 1); return; }
    if (t.members) { for (const m of t.members) put(slot + BigInt(m.slot), `${name}.${m.label}`, m.type, m.offset, depth + 1); return; }
    if (t.encoding === "dynamic_array") { add(slot, `${name}.length`, "t_uint256", 0, 32); const at = num(keccak(word(slot))), size = BigInt(Math.ceil(+(T[t.base]?.numberOfBytes || 32) / 32)); for (let i = 0n; i < 12n; i++) put(at + i * size, `${name}[${i}]`, t.base, 0, depth + 1); return; }
    add(slot, name, type, offset, +t.numberOfBytes);
  };
  const add = (slot, name, type, offset, size) => { const k = slot.toString(16); if (!out.has(k)) out.set(k, []); out.get(k).push({ name, type, offset, size }); };
  for (const s of layout?.storage || []) put(BigInt(s.slot), s.label, s.type, s.offset);
  /** What a change of a slot means: [name, before, after] of the variables in it that changed */
  return (slot, was, now) => { const list = out.get(slot.toString(16)); if (!list) return null; const cut = (v, x) => (v >> BigInt(x.offset * 8)) & ((1n << BigInt(Math.min(32, x.size) * 8)) - 1n); return list.filter((x) => cut(was, x) !== cut(now, x)).map((x) => [x.name, say(cut(was, x), x.type), say(cut(now, x), x.type)]); };
}

/** Runs the transaction again and makes the list of what happens: calls, returns, events, changes of the storage, balances */
export function story(ledger, t, compiled) {
  const who = [], rows = [], open = [], balance = new Map(), nameOf = (a) => ledger.nameOf(a) || brief(a), infoOf = (a) => { const c = ledger.contracts.find((x) => x.address === a); return c && { ...c, layout: compiled.get(`${c.file}:${c.kind}`)?.layout }; };
  /** Addresses as names, and long numbers short: 5000000000000000000 -> 5e18 */
  const small = (s) => String(s).replace(/0x([\da-f]{40})\b/gi, (x, a) => ledger.nameOf(a.toLowerCase()) || brief(a.toLowerCase())).replace(/\b\d{16,78}\b/g, (n) => (BigInt(n) % (ETHER / 1000n) === 0n ? `${ether(BigInt(n))}e18` : `${n.slice(0, 6)}…(${n.length} digits)`));
  const errors = [...ledger.contracts.flatMap((c) => c.abi)].filter((x) => x.type === "error"), events = ledger.contracts.flatMap((c) => c.abi).filter((x) => x.type === "event");
  const keys = [...[...ledger.accounts, ...ledger.contracts].map((a) => [BigInt("0x" + a.address), a.name]), ...Array.from({ length: 200 }, (_, i) => [BigInt(i), String(i)])], readers = new Map();
  let world = null;
  const join = (a, code = false) => { if (!who.some((w) => w.address === a)) { who.push({ address: a, name: nameOf(a), person: ledger.accounts.some((x) => x.address === a), code }); if (!balance.has(a)) balance.set(a, world.get(a).balance); } };
  const push = (row) => { if (rows.length < 400) rows.push({ ...row, depth: open.length, balances: new Map(balance) }); };
  const tell = (e) => {
    if (e.type === "call") {
      join(e.from); join(e.to, e.kind === "delegatecall");
      const undo = new Map(balance);
      if (e.value) { balance.set(e.from, balance.get(e.from) - e.value); balance.set(e.to, balance.get(e.to) + e.value); }
      const info = infoOf(e.to), pick = e.data.length >= 4 ? hex(e.data.subarray(0, 4)) : "", f = e.kind === "create" ? null : (info?.abi || ledger.contracts.flatMap((c) => c.abi)).find((x) => x.type === "function" && selector(x) === pick);
      let label = e.kind === "create" ? "creates" : e.kind === "selfdestruct" ? "ends, and leaves its Ether" : f ? `${f.name}(${f.inputs.length ? decode(f.inputs, e.data.subarray(4)).map((v, i) => { const s = small(text(v, f.inputs[i])); return s.length > 26 ? s.slice(0, 24) + "…" : s; }).join(", ") : ""})` : !e.data.length ? "sends Ether" : info ? "fallback()" : /^0{38}0[1-9a]$/.test(e.to) ? ["", "ecrecover", "sha256", "ripemd160", "copies data", "modexp"][+("0x" + e.to)] || "a built-in contract" : `0x${pick}`;
      if (!e.data.length && info?.abi.some((x) => x.type === "receive")) label = "receive()";
      if (e.kind === "delegatecall") label += " (runs its code here)";
      push({ type: "call", from: e.from, to: e.to, label, value: e.value || 0n });
      open.push({ from: e.from, to: e.to, f, undo, at: rows.length });
    } else if (e.type === "end") {
      const c = open.pop();
      if (!e.ok) { balance.clear(); for (const [k, v] of c.undo) balance.set(k, v); for (const w of who) if (!balance.has(w.address)) balance.set(w.address, world.get(w.address).balance); }
      let back = "";
      if (!e.ok) back = e.error === "reverted" ? (e.out.length ? small(reason(e.out, errors)) : "gives up") : e.error; else if (c.f?.outputs.length && e.out.length) try { back = decode(c.f.outputs, e.out).map((v, i) => small(text(v, c.f.outputs[i]))).join(", "); } catch { back = ""; }
      const quiet = e.ok && !back && rows.length === c.at;                       // nothing happened inside: no arrow back
      if (!quiet) push({ type: "back", from: c.to, to: c.from, ok: e.ok, label: e.ok ? back : `✖ ${back}` });
    } else if (e.type === "log") { const x = event(e.log, events); push({ type: "note", at: e.log.address, kind: "event", label: x ? `event ${x.name}(${x.args.map(([k, v]) => `${k}: ${small(v)}`).join(", ")})` : "event" }); }
    else if (e.type === "store") {
      const info = infoOf(e.to);
      if (!readers.has(e.to)) readers.set(e.to, slots(info?.layout, keys, nameOf));
      const what = readers.get(e.to)(e.slot, e.was, e.value);
      for (const [n, a, b] of what?.length ? what : [[`slot ${e.slot < 100000n ? e.slot : "0x" + e.slot.toString(16).slice(0, 6) + "…"}`, e.was < 10n ** 15n ? String(e.was) : "…", e.value < 10n ** 15n ? String(e.value) : "…"]]) push({ type: "note", at: e.to, kind: "store", label: `${n}: ${a} → ${b}` });
    }
  };
  const first = new Map();
  ledger.replay(t, null, tell, (w) => { world = w; });
  for (const w of who) first.set(w.address, rows.length ? null : 0n);
  return { who, rows, start: startOf(rows, who), t };
}
/** The balances before the first call */
function startOf(rows, who) { const r = rows[0], b = new Map(); if (!r) return b; for (const w of who) b.set(w.address, rows.find((x) => x.balances.has(w.address))?.balances.get(w.address) ?? 0n); if (r.value) { b.set(r.from, b.get(r.from) + r.value); b.set(r.to, b.get(r.to) - r.value); } return b; }

export class CallsView {
  constructor(box, ledger, compiled) { Object.assign(this, { box, ledger, compiled, t: null, at: 0, timer: 0 }); }
  open(t, play = false) { this.t = t; this.data = story(this.ledger, t, this.compiled); this.at = this.data.rows.length; clearInterval(this.timer); this.timer = 0; this.draw(); if (play) this.play(); }
  play() {
    clearInterval(this.timer);
    if (this.timer) { this.timer = 0; this.draw(); return; }
    if (this.at >= this.data.rows.length) this.at = 0;
    this.timer = setInterval(() => { if (!this.box.isConnected || this.at >= this.data.rows.length) { clearInterval(this.timer); this.timer = 0; this.draw(); return; } this.at++; this.draw(true); }, 850);
    this.draw();
  }
  draw(moving = false) {
    const { box, ledger } = this, real = ledger.txs.filter((t) => t.steps !== undefined);
    if (!this.t || !ledger.txs.includes(this.t)) { const last = real[real.length - 1]; if (!last) { box.replaceChildren(el("p", { class: "placeholder" }, "Deploy a contract or call one of its functions: here you see which account calls which contract, what it changes, and where the Ether goes.")); return; } this.open(last); return; }
    const { who, rows, start } = this.data, room = box.clientWidth - 44, wide = Math.max(150, Math.min(260, room / Math.max(1, who.length))), W = Math.max(room, wide * who.length), side = (W - wide * who.length) / 2, X = new Map(who.map((w, i) => [w.address, side + wide * (i + 0.5)])), ROW = 34, TOP = 6, shown = rows.slice(0, this.at), now = shown.length ? shown[shown.length - 1].balances : start, height = TOP + 14 + rows.length * ROW;
    const pick = el("select", { "aria-label": "Transaction", onchange: (e) => this.open(real[+e.target.value]) }, ...real.map((t, i) => el("option", { value: i, selected: t === this.t }, `Block ${t.number}: ${t.ok ? "" : "✖ "}${(t.title || "transaction").slice(0, 60)}`))), b = (label, title, fn, off = false) => el("button", { type: "button", class: "btn btn-sm", title, disabled: off, onclick: fn }, label), go = (n) => { clearInterval(this.timer); this.timer = 0; this.at = n; this.draw(n > 0); };
    const s = svg("svg", { width: W, height, class: "v-seq", role: "img", "aria-label": `${rows.length} steps between ${who.map((w) => w.name).join(", ")}` }), top = svg("svg", { width: W, height: 66, class: "v-seq" });
    const most = who.reduce((m, w) => { const v = now.get(w.address) ?? 0n; return !w.person && v > m ? v : m; }, 1n);
    for (const w of who) {
      const x = X.get(w.address), v = now.get(w.address) ?? 0n, before = shown.length > 1 ? shown[shown.length - 2].balances.get(w.address) : start.get(w.address), diff = before !== undefined && v !== before ? (v > before ? " up" : " down") : "";
      s.append(svg("path", { d: `M${x} 0V${height - 4}`, class: "v-life" }));
      top.append(svg("rect", { x: x - wide / 2 + 6, y: 4, width: wide - 12, height: 56, rx: w.person ? 26 : 7, class: `v-who${w.person ? " person" : ""}` }), svg("text", { x, y: 27, class: "v-name" }, w.name.length > 24 ? w.name.slice(0, 22) + "…" : w.name), svg("text", { x, y: 46, class: `v-money${diff}` }, `${ether(v, 4)} Ether`), svg("title", {}, pretty(w.address)));
      if (!w.person && v > 0n) top.append(svg("rect", { x: x - wide / 2 + 14, y: 54, width: Math.max(3, Number((v * 1000n) / most) / 1000 * (wide - 28)), height: 3.5, rx: 1.7, class: "v-bar" }));
    }
    shown.forEach((r, i) => {
      const y = TOP + 12 + i * ROW, last = i === shown.length - 1 && moving;
      if (r.type === "note") { const x = X.get(r.at), fits = Math.floor((W - 22) / 6.95), w = Math.min(W - 8, 14 + r.label.length * 6.95), left = Math.max(4, Math.min(x - w / 2, W - w - 4)); s.append(svg("g", { class: `v-note ${r.kind}${last ? " fresh" : ""}` }, svg("rect", { x: left, y: y - 11, width: w, height: 22, rx: 5 }), svg("text", { x: left + 7, y: y + 4 }, r.label.length > fits ? r.label.slice(0, fits - 1) + "…" : r.label), svg("title", {}, r.label))); return; }
      const a = X.get(r.from), z = X.get(r.to), self = a === z, dir = z > a ? 1 : -1, back = r.type === "back", cls = `v-arrow${back ? " back" : ""}${r.ok === false ? " bad" : ""}${last ? " fresh" : ""}`, g = svg("g", { class: cls });
      g.append(svg("path", { d: self ? `M${a} ${y - 6}h34v12h-28` : `M${a} ${y}H${z - dir * 7}` }), svg("path", { class: "head", d: self ? `M${a + 2} ${y + 6}l8 -4.5v9z` : `M${z} ${y}l${-dir * 9} -5v10z` }));
      const label = r.label.length > 46 ? r.label.slice(0, 45) + "…" : r.label, tx = self ? a + 42 : (a + z) / 2;
      if (label) g.append(svg("text", { x: tx, y: self ? y + 4 : y - 6, "text-anchor": self ? "start" : "middle" }, label));
      g.append(svg("title", {}, r.label));
      if (r.value) { const cx = self ? a + 20 : a + dir * Math.abs(z - a) * 0.5, coin = svg("g", { class: "v-coin" }, svg("rect", { x: cx - 34, y: y + 2.5, width: 68, height: 16, rx: 8 }), svg("text", { x: cx, y: y + 14, "text-anchor": "middle" }, `${ether(r.value, 3)} Eth`)); g.append(coin); if (last && !self) { const ball = svg("circle", { cx: a, cy: y, r: 7, class: "v-ball" }); const mv = svg("animate", { attributeName: "cx", from: a, to: z, dur: "0.7s", fill: "freeze", begin: "indefinite" }); ball.append(mv); g.append(ball); requestAnimationFrame(() => { try { mv.beginElement(); } catch { /* not drawn any more */ } }); } }
      s.append(g);
    });
    box.replaceChildren(el("div", { class: "v-say" }, pick, b("⏮", "Before the first call", () => go(0), !this.at), b("◀", "One step back", () => go(this.at - 1), !this.at), b(this.timer ? "Pause" : "▶ Play", "Step by step", () => this.play()), b("▶|", "One step forward", () => go(this.at + 1), this.at >= rows.length), b("⏭", "All steps", () => go(rows.length), this.at >= rows.length), el("b", {}, `${this.at} of ${rows.length}`)), el("div", { class: "v-scroll" }, el("div", { class: "v-heads" }, top), s));
    if (moving || this.timer) { const sc = box.querySelector(".v-scroll"); sc.scrollTop = Math.max(0, TOP + this.at * ROW - sc.clientHeight + 130); }
  }
}
