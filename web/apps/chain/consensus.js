// Pictures of how a block chain works in general: mining with a nonce, the Merkle tree of a block, and a network of computers
// that agree on the longest chain. These are models to play with; the lab's own chain needs no mining.
import { el } from "/assets/js/lab.js";
import { sha256, hex, utf8 } from "./crypto.js";
import { svg, tint } from "./visual.js";

const sha = (s) => hex(sha256(utf8(s))), short = (h) => `${h.slice(0, 8)}…${h.slice(-4)}`;
const zeros = (h) => /^0*/.exec(h)[0].length;
const button = (label, title, fn, main = false) => el("button", { type: "button", class: `btn btn-sm${main ? " btn-primary" : ""}`, title, onclick: fn }, label);

// ---------------------------------------------------------------- mining
export class MiningView {
  constructor(box) {
    this.box = box; this.hard = 4; this.busy = -1; this.tries = [];
    this.data = ["Asha pays Ravi 5", "Ravi pays Meena 2", "Meena pays Asha 1"]; this.nonce = [0, 0, 0];
    this.leaves = ["Asha pays Ravi 5", "Ravi pays Meena 2", "Meena pays Asha 1", "Ravi pays the shop 3"]; this.leaf = 2;
  }
  hash(i, nonce = this.nonce[i]) { return sha(`${i + 1}|${this.prev(i)}|${this.data[i]}|${nonce}`); }
  prev(i) { return i ? this.hash(i - 1) : "0".repeat(64); }
  good(i) { for (let k = 0; k <= i; k++) if (zeros(this.hash(k)) < this.hard) return false; return true; }
  draw() {
    const cards = this.data.map((d, i) => {
      const h = this.hash(i), z = zeros(h), ok = this.good(i), own = z >= this.hard;
      return el("div", { class: `v-block mine${ok ? " ok" : " bad"}` }, el("div", { class: "v-top" }, el("b", {}, `Block ${i + 1}`), el("span", {}, ok ? "✔ valid" : own ? "✖ an earlier block is not valid" : "✖ not mined")),
        el("label", {}, "Data", el("textarea", { rows: 2, spellcheck: false, value: d, oninput: (e) => { this.data[i] = e.target.value; this.refresh(); } })),
        el("label", {}, "Nonce", el("input", { type: "number", min: 0, value: this.nonce[i], oninput: (e) => { this.nonce[i] = Math.max(0, Math.trunc(+e.target.value || 0)); this.refresh(); } })),
        el("div", { class: "v-line" }, "previous ", el("code", { class: "v-hash", style: `--tint:${tint(this.prev(i))}` }, short(this.prev(i)))),
        el("div", { class: "v-line v-sha", title: `SHA-256 of number, previous hash, data and nonce\n${h}` }, "hash ", el("b", {}, h.slice(0, z)), h.slice(z, 26) + "…"),
        el("div", { class: "v-row" }, this.busy === i ? button("Stop", "", () => { this.stop = true; }) : button("Mine", "Tries nonce after nonce until the hash begins with enough zeros", () => this.mine(i), !own), el("span", { class: "v-tries" }, this.tries[i] || "")));
    });
    const strip = el("div", { class: "v-chain" });
    cards.forEach((c, i) => { if (i) strip.append(el("div", { class: "v-link", style: `--tint:${tint(this.prev(i))}` })); strip.append(c); });
    const old = this.box.querySelector(".v-scroll"), at = old?.scrollTop || 0;
    this.box.replaceChildren(
      el("div", { class: "v-say" }, el("label", {}, "Zeros at the beginning ", el("input", { type: "range", min: 1, max: 5, value: this.hard, oninput: (e) => { this.hard = +e.target.value; this.draw(); } }), ` ${this.hard}`), button("Mine all", "One after the other", async () => { for (let i = 0; i < 3; i++) if (!this.good(i) && !await this.mine(i)) break; }), el("span", {}, `A miner may choose the nonce freely. The hash must begin with ${this.hard} zero${this.hard > 1 ? "s" : ""}: on average ${(16 ** this.hard).toLocaleString("en")} tries. Change the data of block 1 and see what has to be done again.`)),
      el("div", { class: "v-scroll" }, strip, this.merkle()));
    this.box.querySelector(".v-scroll").scrollTop = at;
  }
  /** After typing: the fields keep the cursor, everything else is new. */
  refresh() { const f = document.activeElement, all = [...this.box.querySelectorAll("textarea,input")], k = all.indexOf(f), a = f.selectionStart; this.draw(); const n = this.box.querySelectorAll("textarea,input")[k]; n?.focus(); try { n?.setSelectionRange(a, a); } catch { /* a number field */ } }
  async mine(i) {
    if (this.busy >= 0) return false;
    this.busy = i; this.stop = false;
    const head = `${i + 1}|${this.prev(i)}|${this.data[i]}|`, start = performance.now();
    let n = 0, found = false;
    this.nonce[i] = 0; this.draw();
    while (!this.stop && !found && this.box.isConnected && this.box.offsetParent) {
      const until = performance.now() + 24;
      while (performance.now() < until) { if (zeros(sha(head + n)) >= this.hard) { found = true; break; } n++; }
      this.nonce[i] = n;
      this.tries[i] = `${(n + 1).toLocaleString("en")} tries${found ? ` in ${((performance.now() - start) / 1000).toFixed(1)} s` : "…"}`;
      this.draw();
      await new Promise((r) => requestAnimationFrame(r));
    }
    this.busy = -1; this.draw();
    return found;
  }

  /** The tree over the transactions of a block: the root stands for all of them */
  merkle() {
    const levels = [this.leaves.map((l) => sha(l))], W = Math.max(560, this.leaves.length * 128), ROW = 58;
    while (levels[levels.length - 1].length > 1) { const l = levels[levels.length - 1], up = []; for (let i = 0; i < l.length; i += 2) up.push(sha(l[i] + (l[i + 1] ?? l[i]))); levels.push(up); }
    const H = levels.length * ROW, x = (lv, i) => { const n = levels[0].length, span = 2 ** lv, a = i * span, b = Math.min(n - 1, a + span - 1); return ((a + b + 1) / 2) * (W / n); }, y = (lv) => H - lv * ROW - 28, s = svg("svg", { width: W, height: H + 6, class: "v-tree" });
    const path = new Set(), proof = new Set();
    for (let lv = 0, i = this.leaf; lv < levels.length; lv++, i >>= 1) { path.add(`${lv}.${i}`); if (lv < levels.length - 1) proof.add(`${lv}.${Math.min(i ^ 1, levels[lv].length - 1)}`); }
    levels.forEach((l, lv) => l.forEach((h, i) => { if (lv) for (const k of [2 * i, 2 * i + 1]) if (levels[lv - 1][k]) s.append(svg("path", { d: `M${x(lv, i)} ${y(lv) + 13}L${x(lv - 1, k)} ${y(lv - 1) - 13}`, class: path.has(`${lv - 1}.${k}`) ? "on" : "" })); }));
    levels.forEach((l, lv) => l.forEach((h, i) => { const k = `${lv}.${i}`, cls = path.has(k) ? "on" : proof.has(k) ? "proof" : ""; s.append(svg("g", { class: `v-node ${cls}`, "data-leaf": lv ? null : i }, svg("rect", { x: x(lv, i) - 52, y: y(lv) - 13, width: 104, height: 26, rx: 6 }), svg("circle", { cx: x(lv, i) - 40, cy: y(lv), r: 5, fill: tint(h) }), svg("text", { x: x(lv, i) + 7, y: y(lv) + 4, "text-anchor": "middle" }, h.slice(0, 9)), svg("title", {}, `${lv === levels.length - 1 ? "The Merkle root, which stands in the block" : lv ? "Hash of the two below" : "Hash of the transaction"}\n${h}`))); }));
    s.addEventListener("click", (e) => { const g = e.target.closest("[data-leaf]"); if (g) { this.leaf = +g.dataset.leaf; this.draw(); } });
    const count = levels.length - 1;
    return el("div", { class: "v-merkle" }, el("div", { class: "v-sub" }, el("b", {}, "Merkle tree: "), `one hash for all transactions of a block. Change a text: only the way up to the root changes. To prove that transaction ${this.leaf + 1} is in the block, the ${count} framed hash${count === 1 ? " is" : "es are"} enough; for a million transactions, 20.`), el("div", { class: "v-treebox" }, s),
      el("div", { class: "v-leaves", style: `width:${W}px` }, ...this.leaves.map((l, i) => el("input", { type: "text", value: l, spellcheck: false, "aria-label": `Transaction ${i + 1}`, onfocus: () => { if (this.leaf !== i) { this.leaf = i; this.refresh(); } }, oninput: (e) => { this.leaves[i] = e.target.value; this.refresh(); } }))),
      el("div", { class: "v-row" }, button("+ transaction", "Up to 8", () => { if (this.leaves.length < 8) this.leaves.push(`Payment ${this.leaves.length + 1}`); this.draw(); }), button("− transaction", "", () => { if (this.leaves.length > 2) this.leaves.pop(); this.leaf = Math.min(this.leaf, this.leaves.length - 1); this.draw(); })));
  }
}

// ---------------------------------------------------------------- the network
const PLACES = [[120, 40], [270, 26], [420, 48], [500, 132], [410, 214], [262, 232], [112, 212], [40, 126]], LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [0, 5], [2, 5], [1, 6]];
export class NetworkView {
  constructor(box) { this.box = box; this.delay = 1.2; this.every = 4; this.share = 0; this.running = false; this.reset(); }
  reset() {
    this.blocks = [{ id: 0, parent: -1, height: 0, by: -1, color: "var(--muted)" }]; this.nodes = PLACES.map(([x, y], i) => ({ i, x, y, tip: 0, known: new Set([0]) })); this.mail = []; this.time = 0; this.secret = false; this.undone = 0; this.note = "Press Play: eight computers look for the next block. Whoever finds one sends it to its neighbours.";
  }
  get best() { return this.blocks.filter((b) => !b.hidden).reduce((m, b) => (b.height > m.height ? b : m), this.blocks[0]); }
  line(id) { const out = []; for (let b = this.blocks[id]; b; b = this.blocks[b.parent]) out.push(b.id); return out; }
  toggle() { this.running = !this.running; if (this.running) { let last = performance.now(); const loop = (t) => { if (!this.running || !this.box.isConnected || !this.box.offsetParent) { this.running = false; if (this.box.isConnected) this.draw(); return; } this.tick(Math.min(0.1, (t - last) / 1000)); last = t; this.draw(true); requestAnimationFrame(loop); }; requestAnimationFrame(loop); } this.draw(); }
  tick(dt) {
    this.time += dt;
    const honest = this.share ? (1 - this.share) / 7 : 1 / 8;
    for (const n of this.nodes) if (Math.random() < (dt / this.every) * (n.i === 0 && this.share ? this.share : honest)) this.found(n);
    for (const m of this.mail.filter((x) => x.until <= this.time)) this.receive(this.nodes[m.to], m.id, m.from);
    this.mail = this.mail.filter((x) => x.until > this.time);
    if (this.secret) {
      const mine = this.blocks[this.nodes[0].tip];
      if (mine.hidden && mine.height > this.best.height) {                       // longer than the public chain: out with it
        const old = this.best, line = this.line(mine.id), gone = this.line(old.id).filter((id) => !line.includes(id)).length;
        for (const id of line) this.blocks[id].hidden = false;
        this.undone += gone; this.secret = false;
        this.note = `The attacker's secret chain was longer: all computers change over to it. ${gone} block${gone === 1 ? " was" : "s were"} undone, with every payment in ${gone === 1 ? "it" : "them"}.`;
        this.send(this.nodes[0], mine.id);
      }
    }
  }
  found(n) {
    const b = { id: this.blocks.length, parent: n.tip, height: this.blocks[n.tip].height + 1, by: n.i, hidden: this.secret && n.i === 0 };
    b.color = this.share && n.i === 0 ? "var(--bad)" : `hsl(${(b.id * 67 + 200) % 360} 55% 48%)`;
    const twin = this.blocks.some((x) => x.height === b.height && !x.hidden && !b.hidden);
    this.blocks.push(b); n.known.add(b.id); n.tip = b.id; n.flash = this.time;
    if (b.hidden) return;
    this.note = twin ? `Two computers found block ${b.height} at almost the same time: a fork. Each part of the network goes on with the one that it heard of first; the next block decides.` : `PC ${n.i + 1} found block ${b.height}.`;
    this.send(n, b.id);
  }
  send(n, id, except = -1) { for (const [a, b] of LINES) { const to = a === n.i ? b : b === n.i ? a : -1; if (to >= 0 && to !== except) this.mail.push({ from: n.i, to, id, since: this.time, until: this.time + this.delay * (0.6 + Math.random() * 0.8) }); } }
  receive(n, id, from) {
    if (n.known.has(id)) return;
    for (const k of this.line(id)) n.known.add(k);
    const secret = this.secret && n.i === 0;
    if (!secret && this.blocks[id].height > this.blocks[n.tip].height) { if (!this.line(id).includes(n.tip) && this.blocks[n.tip].by === n.i) this.note = `PC ${n.i + 1} throws its own block ${this.blocks[n.tip].height} away: the other chain is longer.`; n.tip = id; }
    this.send(n, id, from);
  }
  draw(live = false) {
    const s = svg("svg", { viewBox: "0 0 540 262", class: "v-net" }), at = this.nodes, best = this.best, main = new Set(this.line(best.id));
    for (const [a, b] of LINES) s.append(svg("path", { d: `M${at[a].x} ${at[a].y}L${at[b].x} ${at[b].y}` }));
    for (const m of this.mail) { const p = Math.min(1, (this.time - m.since) / (m.until - m.since)), a = at[m.from], b = at[m.to]; s.append(svg("rect", { x: a.x + (b.x - a.x) * p - 5, y: a.y + (b.y - a.y) * p - 5, width: 10, height: 10, rx: 2, fill: this.blocks[m.id].color })); }
    for (const n of at) { const t = this.blocks[n.tip], evil = this.share && n.i === 0; s.append(svg("g", { class: `v-pc${evil ? " evil" : ""}${this.time - (n.flash ?? -9) < 0.6 ? " flash" : ""}` }, svg("rect", { x: n.x - 25, y: n.y - 17, width: 50, height: 30, rx: 5, fill: t.color }), svg("text", { x: n.x, y: n.y + 3 }, String(t.height)), svg("text", { x: n.x, y: n.y + 26, class: "name" }, evil ? "Attacker" : `PC ${n.i + 1}`), svg("title", {}, `The newest block of this computer's chain is block ${t.height}${t.hidden ? " (secret)" : ""}`))); }
    // the tree of all blocks: the longest chain is the straight line
    const top = Math.max(best.height, this.blocks[at[0].tip].height), first = Math.max(0, top - 13), rows = new Map(), used = new Map(), tree = svg("svg", { viewBox: "0 0 700 118", class: "v-forks" });
    for (const b of this.blocks) if (b.height >= first) { let r = 0; if (!main.has(b.id)) { r = rows.get(b.parent) > 0 ? rows.get(b.parent) : 1; while (used.get(`${b.height}.${r}`)) r++; } used.set(`${b.height}.${r}`, true); rows.set(b.id, r); }
    const X = (h) => 28 + (h - first) * 48, Y = (r) => 26 + Math.min(r, 3) * 27;
    for (const [id, r] of rows) { const b = this.blocks[id]; if (rows.has(b.parent)) tree.append(svg("path", { d: `M${X(b.height) - 15} ${Y(r)}L${X(b.height - 1) + 15} ${Y(rows.get(b.parent))}`, class: main.has(id) ? "main" : "" })); }
    for (const [id, r] of rows) { const b = this.blocks[id]; tree.append(svg("g", { class: `v-fb${main.has(id) ? "" : b.hidden ? " secret" : " lost"}` }, svg("rect", { x: X(b.height) - 15, y: Y(r) - 11, width: 30, height: 22, rx: 4, fill: b.color }), svg("text", { x: X(b.height), y: Y(r) + 4 }, String(b.height)), svg("title", {}, b.by < 0 ? "The first block" : `Block ${b.height}, found by ${this.share && b.by === 0 ? "the attacker" : `PC ${b.by + 1}`}${main.has(id) ? "" : b.hidden ? ", still secret" : ", not part of the longest chain"}`))); }
    const lost = this.blocks.filter((b) => !main.has(b.id) && !b.hidden).length, made = this.blocks.length - 1, facts = `${best.height} block${best.height === 1 ? "" : "s"} in the longest chain, ${lost} thrown away${made ? ` (${Math.round((lost / made) * 100)} %)` : ""}${this.undone ? `, ${this.undone} undone by the attack` : ""}`;
    if (live && this.box.querySelector(".v-net")) { this.box.querySelector(".v-net").replaceWith(s); this.box.querySelector(".v-forks").replaceWith(tree); this.box.querySelector(".v-note-text").textContent = this.note; this.box.querySelector(".v-facts").textContent = facts; return; }
    const slider = (label, key, min, max, stepBy, unit) => el("label", {}, `${label} `, el("input", { type: "range", min, max, step: stepBy, value: this[key], oninput: (e) => { this[key] = +e.target.value; e.target.nextSibling.textContent = ` ${this[key]} ${unit}`; } }), el("span", {}, ` ${this[key]} ${unit}`));
    this.box.replaceChildren(el("div", { class: "v-say" }, button(this.running ? "Pause" : "▶ Play", "", () => this.toggle(), !this.running), button("Start again", "", () => { this.reset(); this.draw(); }), slider("Sending takes", "delay", 0.2, 6, 0.2, "s"), slider("A block every", "every", 1, 12, 0.5, "s"),
      el("label", {}, "Attacker ", el("select", { onchange: (e) => { this.share = +e.target.value; this.secret = false; this.draw(); } }, ...[[0, "none"], [0.2, "20 % of the power"], [0.4, "40 % of the power"], [0.51, "51 % of the power"], [0.7, "70 % of the power"]].map(([v, t]) => el("option", { value: v, selected: v === this.share }, t)))),
      this.share ? button("Start a secret chain", "The attacker mines blocks without showing them, to undo payments of the others later", () => { const n = this.nodes[0], tip = this.best, back = this.blocks[tip.parent] || tip; n.tip = back.id; this.secret = true; this.note = `The attacker starts a secret chain after block ${back.height}. As soon as it is longer than the public one, it is shown to all.`; if (!this.running) this.toggle(); else this.draw(); }) : null),
      el("div", { class: "v-scroll v-netbox" }, s, el("p", { class: "v-note-text" }, this.note), tree, el("p", { class: "v-facts" }, facts)));
  }
}
