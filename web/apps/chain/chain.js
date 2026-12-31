// The Blockchain lab: Solidity contracts are compiled (solc-worker.js), deployed on the lab's own chain (ledger.js, evm.js) and
// called with forms. Everything runs and stays in this browser.
import { toast, modal, prompt, examOn, saveToDisk, pickFiles, tryExample, escapeHtml as esc } from "/assets/js/foct.js";
import { EditorTabs } from "/assets/js/tabs.js";
import { $, store, el, loadMonaco, makeEditor, panes, splitter, examplesMenu, keys, mayReplace, replaceTabs, setChip, status } from "/assets/js/lab.js";
import { Ledger, pretty, brief, ether, ETHER } from "./ledger.js";
import { NAMES } from "./evm.js";
import { encode, encodeCall, decode, show as text, reason, event, signature, selector, typeOf, number } from "./abi.js";
import { bytes, hex, keccak, concat, utf8, word, sign, num } from "./crypto.js";
import { BlocksView, CallsView } from "./visual.js";
import { MiningView, NetworkView } from "./consensus.js";
import { EXAMPLES, START } from "./examples.js";

const TABS = "foct.chain.tabs", SPLIT = "foct.chain.split";
const ledger = new Ledger(), known = new Map();                                       // contract "name (file)" -> what the compiler said about it
let monaco, editor, tabs, show, solc = null, version = "", jobs = new Map(), job = 0, marks = null, lineMark = null, zeppelin = null;

// ---------------------------------------------------------------- the compiler
function startSolc() {
  solc = new Worker(new URL("solc-worker.js", import.meta.url));
  solc.onmessage = ({ data: m }) => {
    if (m.type === "ready") { version = /^\d+\.\d+\.\d+/.exec(m.version)[0]; setChip("ok", `Solidity ${version} ready`); } else if (m.type === "done") { jobs.get(m.id)?.(m.output); jobs.delete(m.id); } else { setChip("bad", "The compiler did not start"); jobs.forEach((f) => f({ errors: [{ severity: "error", formattedMessage: m.message, message: m.message }] })); jobs.clear(); }
  };
  solc.onerror = (e) => setChip("bad", e.message || "The compiler did not start");
  solc.postMessage({ type: "init" });
}
const ask = (input) => new Promise((resolve) => { jobs.set(++job, resolve); solc.postMessage({ id: job, input }); });

// Files that contracts import: other tabs, and OpenZeppelin's library, which the lab brings along (also by its GitHub address)
const GITHUB = /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/OpenZeppelin\/openzeppelin-contracts\/(?:(?:blob|tree)\/)?[^/]+\/contracts\//i, MOVED = { "security/ReentrancyGuard.sol": "utils/ReentrancyGuard.sol", "security/Pausable.sol": "utils/Pausable.sol" };
async function library(name) {
  const inside = name.startsWith("@openzeppelin/contracts/") ? name.slice(24) : GITHUB.test(name) ? name.replace(GITHUB, "") : null;
  if (inside === null) return null;
  zeppelin ||= fetch("/runtimes/solidity/openzeppelin.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const all = await zeppelin;
  if (all[inside] === undefined && MOVED[inside]) return `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\nimport "../${MOVED[inside]}";\n`;       // where older versions had it
  return all[inside] ?? OLD[inside] ?? null;
}
const OLD = {
  "utils/math/SafeMath.sol": "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\n// Not needed since Solidity 0.8: + - * / check for overflow by themselves.\nlibrary SafeMath {\n  function add(uint256 a, uint256 b) internal pure returns (uint256) { return a + b; }\n  function sub(uint256 a, uint256 b) internal pure returns (uint256) { return a - b; }\n  function mul(uint256 a, uint256 b) internal pure returns (uint256) { return a * b; }\n  function div(uint256 a, uint256 b) internal pure returns (uint256) { return a / b; }\n  function mod(uint256 a, uint256 b) internal pure returns (uint256) { return a % b; }\n  function sub(uint256 a, uint256 b, string memory m) internal pure returns (uint256) { require(b <= a, m); return a - b; }\n  function div(uint256 a, uint256 b, string memory m) internal pure returns (uint256) { require(b > 0, m); return a / b; }\n}\n",
  "utils/Counters.sol": "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\nlibrary Counters {\n  struct Counter { uint256 _value; }\n  function current(Counter storage c) internal view returns (uint256) { return c._value; }\n  function increment(Counter storage c) internal { unchecked { c._value += 1; } }\n  function decrement(Counter storage c) internal { require(c._value > 0, \"Counter: decrement overflow\"); c._value -= 1; }\n  function reset(Counter storage c) internal { c._value = 0; }\n}\n",
};
const strip = (s) => s.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, (x) => x.replace(/[^\n]/g, " "));
function resolvePath(from, path) {
  if (!/^\.\.?\//.test(path)) return path;
  const scheme = /^https:\/\/[^/]+\//.exec(from)?.[0] || "", parts = from.slice(scheme.length).split("/").slice(0, -1);
  for (const p of path.split("/")) if (p === "..") parts.pop(); else if (p !== ".") parts.push(p);
  return scheme + parts.join("/");
}
async function sourcesFor(name) {
  const all = {}, missing = [], todo = [name];
  while (todo.length) {
    const n = todo.pop();
    if (all[n]) continue;
    const body = tabs.find(n)?.model.getValue() ?? await library(n);
    if (body === null || body === undefined) { missing.push(n); continue; }
    all[n] = { content: body };
    for (const m of strip(body.replace(/import/g, "import")).matchAll(/\bimport\b[^;"']*["']/g)) { const at = m.index + m[0].length, q = body[at - 1], path = body.slice(at, body.indexOf(q, at)); todo.push(resolvePath(n, path)); }
  }
  return { all, missing };
}

let turn = 0, timer = 0;
async function compile() {
  clearTimeout(timer);
  const tab = tabs.active, mine = ++turn;
  if (!tab || !/\.sol$/i.test(tab.name)) return;
  if (!tab.model.getValue().trim()) { problems([]); return; }
  status(version ? "Compiling…" : "Waiting for the compiler…");
  const { all } = await sourcesFor(tab.name), t0 = performance.now();
  const out = await ask({ language: "Solidity", sources: all, settings: { evmVersion: "cancun", optimizer: { enabled: false, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.bytecode.linkReferences", "evm.bytecode.sourceMap", "evm.deployedBytecode.object", "evm.deployedBytecode.sourceMap", "evm.gasEstimates", "storageLayout"] } } } });
  if (mine !== turn) return;
  const errors = (out.errors || []).map((e) => ({ ...e, file: e.sourceLocation?.file, ...place(e.sourceLocation, all) }));
  problems(errors);
  if (errors.some((e) => e.severity === "error")) { status(`${errors.filter((e) => e.severity === "error").length} error(s): click one to go to its line`); return false; }
  for (const [k, c] of known) if (c.file === tab.name) known.delete(k);
  const files = Object.fromEntries(Object.entries(out.sources || {}).map(([n, s]) => [s.id, n])), order = strip(tab.model.getValue());
  for (const [file, list] of Object.entries(out.contracts || {})) for (const [name, c] of Object.entries(list)) {
    if (!c.evm) continue;
    known.set(`${file}:${name}`, { name, file, main: file === tab.name, at: file === tab.name ? order.search(new RegExp(`\\b(contract|library|interface)\\s+${name}\\b`)) : 1e9, abi: c.abi, code: c.evm.bytecode.object, links: c.evm.bytecode.linkReferences, map: c.evm.bytecode.sourceMap, run: c.evm.deployedBytecode.object, runMap: c.evm.deployedBytecode.sourceMap, gas: c.evm.gasEstimates, layout: c.storageLayout, files, texts: Object.fromEntries(Object.keys(all).map((n) => [n, all[n].content])) });
  }
  chooser();
  status(`Compiled in ${((performance.now() - t0) / 1000).toFixed(1)} s${errors.length ? `, ${errors.length} warning(s)` : ""}`);
  return true;
}
const soon = () => { clearTimeout(timer); timer = setTimeout(compile, 700); };

/** solc counts bytes; the editor counts characters. */
function place(loc, all) {
  const src = loc && all[loc.file]?.content;
  if (src === undefined || loc.start < 0) return {};
  const b = utf8(src), at = (n) => { const t = new TextDecoder().decode(b.subarray(0, n)), l = t.split("\n"); return { line: l.length, col: l[l.length - 1].length + 1 }; }, s = at(loc.start), e = at(loc.end);
  return { line: s.line, col: s.col, endLine: e.line, endCol: e.col };
}
function problems(list) {
  const box = $("problems");
  box.textContent = "";
  box.hidden = !list.length;
  for (const e of list) {
    let say = e.message || e.formattedMessage;
    if (/different compiler version/.test(say)) say = `This lab has Solidity ${version}. Write  pragma solidity ^0.8.0;  (older programs may need small changes).`;
    if (/File not found|not found: File/i.test(say)) say = `${say.split("\n")[0]}\nOpen the imported file in a tab of its own. The library @openzeppelin/contracts is in the lab.`;
    box.append(el("button", { type: "button", class: e.severity, title: "Go to this line", onclick: () => { const t = tabs.find(e.file); if (t && e.line) { tabs.activate(t); editor.revealLineInCenter(e.line); editor.setPosition({ lineNumber: e.line, column: e.col }); editor.focus(); } } }, `${e.file ? `${e.file}${e.line ? `:${e.line}:${e.col}` : ""}: ` : ""}${e.severity}: ${say}`));
  }
  for (const t of tabs.tabs) monaco.editor.setModelMarkers(t.model, "foct", list.filter((e) => e.file === t.name && e.line).map((e) => ({ severity: e.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning, message: e.message, startLineNumber: e.line, startColumn: e.col, endLineNumber: e.endLine, endColumn: e.endCol })));
}

// ---------------------------------------------------------------- deploying
const canDeploy = (c) => c.code && c.code.length > 0;
function chooser() {
  const sel = $("contract"), before = sel.value, list = [...known].filter(([, c]) => c.main && tabs.find(c.file)).sort((a, b) => a[1].file.localeCompare(b[1].file) || a[1].at - b[1].at), now = list.filter(([, c]) => c.file === tabs.active?.name), rest = list.filter(([, c]) => c.file !== tabs.active?.name);
  sel.textContent = "";
  for (const [k, c] of [...now, ...rest]) sel.append(el("option", { value: k, disabled: !canDeploy(c) }, `${c.name}${canDeploy(c) ? "" : " (abstract or interface)"}  –  ${c.file}`));
  const good = [...now].reverse().find(([, c]) => canDeploy(c));                     // like Remix: the last contract of the open file, which uses the others
  sel.value = known.has(before) && [...sel.options].some((o) => o.value === before && !o.disabled) && known.get(before).file === tabs.active?.name ? before : good ? good[0] : sel.value;
  maker();
  compiled();
}
const fieldFor = (p, i) => el("input", { type: "text", spellcheck: false, autocomplete: "off", placeholder: `${typeOf(p)}${p.name ? " " + p.name : ""}`, title: `${p.name || `value ${i + 1}`}: ${typeOf(p)}${p.type.includes("[") ? ", as [1, 2, 3]" : p.type.startsWith("tuple") ? `, as [${p.components.map((c) => c.name).join(", ")}]` : p.type === "address" ? ", 0x…" : ""}`, "aria-label": p.name || typeOf(p) });
function maker() {
  const box = $("maker"), c = known.get($("contract").value);
  box.textContent = "";
  if (!c) { box.append(el("div", { class: "none" }, "Write a contract on the left, or open one from Examples. When it compiles, it can be deployed here.")); return; }
  const make = c.abi.find((x) => x.type === "constructor") || { type: "constructor", inputs: [], stateMutability: "nonpayable" }, inputs = make.inputs.map(fieldFor);
  if (inputs.length) box.append(el("div", { class: "fields" }, ...make.inputs.flatMap((p, i) => [el("label", {}, p.name || `value ${i + 1}`), inputs[i]])));
  const old = el("input", { type: "text", placeholder: "0x… address of one that exists", spellcheck: false, "aria-label": "Address" }), go = () => deploy(c, make, inputs.map((x) => x.value));
  for (const i of inputs) i.onkeydown = (e) => { if (e.key === "Enter") go(); };
  box.append(el("div", { class: "row" }, el("button", { type: "button", class: "btn btn-primary", id: "btnDeploy", onclick: go }, `Deploy ${c.name}`), make.stateMutability === "payable" ? el("span", { class: "hint" }, "takes Ether") : null, old, el("button", { type: "button", class: "btn", onclick: () => attach(c, old.value) }, "At address")));
}
function amount() { const u = +$("unit").value, t = $("value").value.trim() || "0"; const v = number(u ? `${t}e${u}` : t); if (v < 0n) throw new Error("the value cannot be negative"); return v; }
function gasLimit() { const n = Number(number($("gas").value)); if (!(n >= 21000 && n <= 30000000)) throw new Error("the gas limit must be between 21000 and 30000000"); return n; }
const me = () => ledger.accounts[+$("account").value];
const allAbi = (type) => [...new Map([...ledger.contracts.flatMap((c) => c.abi), ...[...known.values()].flatMap((c) => c.abi)].filter((x) => x.type === type).map((x) => [signature(x), x])).values()];

/** Libraries with public functions are contracts of their own: they are deployed first, and their addresses put into the code. */
function linked(c) {
  let code = c.code;
  for (const [file, libs] of Object.entries(c.links || {})) for (const [name, spots] of Object.entries(libs)) {
    const lib = known.get(`${file}:${name}`), r = ledger.send({ from: me().address, to: null, value: 0n, data: bytes(linked(lib)), gasLimit: gasLimit() });
    if (!r.ok) throw new Error(`the library ${name} could not be deployed: ${r.error}`);
    record(r, { title: `new ${name}()  (library)` });
    for (const s of spots) code = code.slice(0, s.start * 2) + r.address + code.slice((s.start + s.length) * 2);
  }
  return code;
}
function deploy(c, make, values) {
  attempt(() => {
    const data = concat(bytes(linked(c)), encodeCall(make, values)), r = ledger.send({ from: me().address, to: null, value: amount(), data, gasLimit: gasLimit() });
    if (r.ok) add(c, r.address);
    record(r, { title: `new ${c.name}(${values.join(", ")})`, make, values, c });
    if (r.ok) $("deployed").querySelector("details")?.scrollIntoView({ block: "nearest" });
  });
}
function add(c, address) {
  const same = ledger.contracts.filter((x) => x.name.replace(/ #\d+$/, "") === c.name).length;
  ledger.contracts.unshift({ address, name: same ? `${c.name} #${same + 1}` : c.name, abi: c.abi, file: c.file, kind: c.name });
}
function attach(c, address) {
  attempt(() => {
    const a = address.trim().replace(/^0x/i, "").toLowerCase();
    if (!/^[\da-f]{40}$/.test(a)) throw new Error("an address has 0x and 40 digits");
    if (!ledger.world.get(a).code.length) throw new Error("there is no contract at this address");
    ledger.contracts = ledger.contracts.filter((x) => x.address !== a);
    add(c, a); changed();
  });
}
/** What goes wrong before the chain sees anything goes into the list too. */
function attempt(fn) { try { fn(); } catch (e) { say(e.message, true); } }

// ---------------------------------------------------------------- calling
const isView = (f) => f.stateMutability === "view" || f.stateMutability === "pure";
const result = (f, out) => { const v = decode(f.outputs, out); return v.length === 1 ? text(v[0], f.outputs[0]) : v.map((x, i) => `${f.outputs[i].name || i}: ${text(x, f.outputs[i])}`).join("\n"); };
function why(r) {
  const said = r.out?.length ? reason(r.out, allAbi("error")) : "";
  return r.error === "reverted" ? (said ? `reverted: ${friendly(said)}` : "reverted without a message (a require without text, or a function that is not there)") : r.error;
}
function view(c, f, values) {
  const r = ledger.call({ from: me().address, to: c.address, data: encodeCall(f, values) });
  if (!r.ok) throw new Error(why(r));
  if (f.outputs.length && !r.out.length) throw new Error("no answer: there is no such function at this address");
  return result(f, r.out);
}
function deployed() {
  const box = $("deployed"), open = new Map([...box.querySelectorAll("details")].map((d) => [d.dataset.address, d.open]));
  box.textContent = "";
  if (!ledger.contracts.length) { box.append(el("div", { class: "none" }, "No contracts on the chain yet. After Deploy, their functions appear here.")); return; }
  for (const c of ledger.contracts) {
    const list = c.abi.filter((x) => x.type === "function").sort((a, b) => isView(a) - isView(b)), fns = el("div", { class: "fns" }, ...list.map((f) => fn(c, f)));
    if (c.abi.some((x) => x.type === "receive" || x.type === "fallback")) fns.append(raw(c));
    if (!fns.children.length) fns.append(el("div", { class: "hint" }, "This contract has no public functions."));
    const gone = !ledger.world.get(c.address).code.length;
    box.append(el("details", { class: "card", "data-address": c.address, open: open.get(c.address) ?? c === ledger.contracts[0] },
      el("summary", {}, el("b", {}, c.name), adr(c.address), gone ? el("span", { class: "hint" }, "destroyed") : null, el("span", { class: "spacer" }), el("span", { class: "money" }, `${ether(ledger.world.get(c.address).balance)} Ether`), el("button", { type: "button", class: "btn btn-ghost btn-sm", title: "Take it off this list (it stays on the chain)", "aria-label": "Take it off this list", onclick: (e) => { e.preventDefault(); ledger.contracts = ledger.contracts.filter((x) => x !== c); changed(); } }, "×")), fns));
  }
}
function fn(c, f) {
  const inputs = f.inputs.map(fieldFor), out = el("div", { class: "result", hidden: true }), live = isView(f) && !f.inputs.length ? el("div", { class: "live" }) : null;
  const go = () => {
    out.hidden = true; out.classList.remove("bad");
    if (isView(f)) { try { out.textContent = `→ ${view(c, f, inputs.map((i) => i.value))}`; } catch (e) { out.textContent = e.message; out.classList.add("bad"); } if (!live || out.classList.contains("bad")) out.hidden = false; else live.textContent = out.textContent.slice(2); return; }
    attempt(() => {
      const values = inputs.map((i) => i.value), r = ledger.send({ from: me().address, to: c.address, value: amount(), data: encodeCall(f, values), gasLimit: gasLimit() });
      record(r, { title: `${c.name}.${f.name}(${values.join(", ")})`, f, values, c });
    });
  };
  if (live) { try { live.textContent = view(c, f, []); } catch (e) { live.textContent = e.message; live.classList.add("bad"); } }
  for (const i of inputs) i.onkeydown = (e) => { if (e.key === "Enter") go(); };
  return el("div", { class: "fn" }, el("button", { type: "button", class: `btn btn-sm ${isView(f) ? "" : f.stateMutability === "payable" ? "pay" : "send"}`, title: `${signature(f)}: ${isView(f) ? "only reads, costs nothing" : f.stateMutability === "payable" ? "a transaction that can take Ether (Value above)" : "a transaction"}`, onclick: go }, f.name), live || el("div", { class: "args" }, ...inputs), out);
}
function raw(c) {
  const data = el("input", { type: "text", placeholder: "data 0x… (optional)", spellcheck: false, "aria-label": "Data" });
  return el("div", { class: "fn" }, el("button", { type: "button", class: "btn btn-sm pay", title: "A transfer without a function: calls receive() or fallback(). The amount is Value above.", onclick: () => attempt(() => { const r = ledger.send({ from: me().address, to: c.address, value: amount(), data: data.value.trim() ? bytes(data.value.trim()) : new Uint8Array(0), gasLimit: gasLimit() }); record(r, { title: `${ether(amount())} Ether to ${c.name}`, c }); }) }, "Send Ether"), el("div", { class: "args" }, data));
}
function adr(a) { return el("button", { type: "button", class: "adr", title: `${pretty(a)}\nClick to copy`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); copy(pretty(a)); } }, brief(a)); }
function copy(t) {
  const done = () => toast(`Copied ${t.length > 60 ? t.slice(0, 57) + "…" : t}`), old = () => { const x = el("textarea", { value: t }); document.body.append(x); x.select(); document.execCommand("copy"); x.remove(); done(); };       // (plain HTTP has no clipboard object)
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, old); else old();
}

// ---------------------------------------------------------------- the list of transactions
function say(t, bad = false) { $("log").append(el("div", { class: `say${bad ? " bad" : ""}` }, t)); $("log").scrollTop = 1e9; }
function named(a) { const n = ledger.nameOf(a); return n ? `${n}  ${pretty(a)}` : pretty(a); }
/** Addresses in results and events with the names of accounts and contracts */
const friendly = (t) => String(t).replace(/\b0x[\da-f]{40}\b/gi, (a) => { const n = ledger.nameOf(a.slice(2).toLowerCase()); return n ? `${brief(a.slice(2).toLowerCase())} (${n})` : /^0x0{40}$/.test(a) ? "0x0" : pretty(a.slice(2).toLowerCase()); });
function record(r, { title, f, make, values, c }) {
  title = friendly(title);
  if (r.refused) { say(`${title}: ${r.error}`, true); changed(); return; }
  const rows = [], row = (k, ...v) => rows.push(el("tr", {}, el("td", {}, k), el("td", {}, ...v))), error = r.ok ? "" : why(r);
  Object.assign(r, { title, error: r.ok ? null : error });
  if (!r.ok) row("Failed", el("b", {}, error), el("br"), "Everything that it had changed was undone; the gas is paid all the same.");
  row("From", named(r.from)); row(r.to ? "To" : "New contract", r.to ? named(r.to) : r.address ? pretty(r.address) : "none");
  if (r.value) row("Value", `${ether(r.value, 18)} Ether`);
  const g = f || make;
  if (g && g.inputs.length) row("Inputs", ...g.inputs.flatMap((p, i) => [`${p.name || i}: ${values[i]}`, el("br")]));
  if (f && r.ok && f.outputs.length && r.out.length) { let t; try { t = friendly(result(f, r.out)); } catch { t = hex(r.out); } row("Returned", t, el("span", { class: "hint" }, "  (only visible here: a transaction's result does not go back to the caller)")); }
  for (const l of r.logs) { const e = event(l, allAbi("event")); row("Event", el("b", {}, e ? e.name : "unknown"), ` (${e ? e.args.map(([k, v]) => `${k}: ${friendly(v)}`).join(", ") : "0x" + hex(l.data)})`, l.address !== r.to ? `  from ${ledger.nameOf(l.address) || pretty(l.address)}` : ""); }
  row("Gas", `${r.gasUsed.toLocaleString("en")} of ${r.gasLimit.toLocaleString("en")}, which costs ${ether(r.fee, 9)} Ether at 1 gwei`); row("Block", `${r.number}, ${new Date(r.time * 1000).toLocaleString()}`); row("Hash", `0x${r.hash}`);
  row("Data", r.data.length ? `0x${hex(r.data.subarray(0, 200))}${r.data.length > 200 ? `… (${r.data.length} bytes)` : ""}` : "none");
  const runs = r.steps > 0, card = el("details", { class: r.ok ? "good" : "bad" }, el("summary", {}, `${r.ok ? "✔" : "✖"} ${title}${r.value ? `  with ${ether(r.value)} Ether` : ""}  ·  ${ledger.nameOf(r.from)}  ·  ${r.ok ? `${r.gasUsed.toLocaleString("en")} gas` : error}`), el("table", {}, ...rows), el("div", { class: "log-do" }, el("button", { type: "button", class: "btn btn-sm", onclick: () => picture(r) }, "Show it as a picture"), runs ? el("button", { type: "button", class: "btn btn-sm", onclick: () => debug(r) }, `Go through its ${r.steps.toLocaleString("en")} steps`) : null));
  $("log").append(card);
  $("log").scrollTop = 1e9;
  changed();
}
/** After anything on the chain */
function changed() { ledger.save(); if (examOn()) report(); accounts(); deployed(); if (show.now === "chain") chain(); if (views.calls) views.calls.t = null; if (show.now === "visual") draw(); }

/** During an exam the teacher gets the list of the transactions with the files. */
function report() {
  const lines = ledger.txs.map((t) => `Block ${t.number}, ${new Date(t.time * 1000).toLocaleString()}: ${t.title || "transaction"}\n  from ${ledger.nameOf(t.from)}${t.value ? `, with ${ether(t.value, 18)} Ether` : ""}, ${t.ok ? `done, ${t.gasUsed} gas` : `FAILED: ${t.error}`}${t.logs.map((l) => { const e = event(l, allAbi("event")); return e ? `\n  event ${e.name}(${e.args.map(([k, v]) => `${k}: ${friendly(v)}`).join(", ")})` : ""; }).join("")}`);
  try { localStorage.setItem("foct.chain.report", `${lines.join("\n")}\n`); } catch { /* full */ }
}

// ---------------------------------------------------------------- pictures
const views = {};
/** The list of transactions folds away while a picture is shown; a click on its title opens and closes it. */
const fold = (yes) => { document.querySelector(".log").classList.toggle("small", yes); };
let shown = "blocks";
function draw() {
  const box = $("visualBody");
  for (const b of document.querySelectorAll("[data-view]")) b.classList.toggle("on", b.dataset.view === shown);
  if (box.dataset.view !== shown) { box.dataset.view = shown; box.textContent = ""; }
  views[shown] ||= shown === "blocks" ? new BlocksView(box, ledger, (t) => picture(t)) : shown === "calls" ? new CallsView(box, ledger, known) : shown === "mining" ? new MiningView(box) : new NetworkView(box);
  views[shown].draw();
}
function picture(t) { shown = "calls"; show("visual"); if (ledger.txs.includes(t)) views.calls.open(t, true); else toast("This transaction belongs to an earlier chain."); }

// ---------------------------------------------------------------- accounts and blocks
function accounts() {
  const sel = $("account"), now = sel.value || "0";
  sel.textContent = "";
  ledger.accounts.forEach((a, i) => sel.append(el("option", { value: i }, `${a.name}  (${ether(ledger.world.get(a.address).balance, 4)} Ether)`)));
  sel.value = now;
  $("mine").replaceChildren(adr(me().address));
}
function chain() {
  $("accounts").innerHTML = "";
  $("accounts").append(el("table", {}, ...ledger.accounts.map((a) => el("tr", {}, el("td", {}, a.name), el("td", {}, adr(a.address)), el("td", {}, el("button", { type: "button", class: "btn btn-ghost btn-sm", title: "Sign a message with this account's key, for contracts that use ecrecover", onclick: () => signing(a) }, "Sign…")), el("td", {}, `${ether(ledger.world.get(a.address).balance)} Ether`)))));
  $("blocks").textContent = "";
  for (const b of [...ledger.blocks].reverse().slice(0, 200)) {
    const prev = ledger.blocks[b.number - 1];
    $("blocks").append(el("div", { class: "block" }, el("b", {}, `Block ${b.number}`), `  ${new Date(b.time * 1000).toLocaleString()}  ·  ${b.gas.toLocaleString("en")} gas`, el("div", { class: "hash" }, `hash    0x${b.hash}`), el("div", { class: `hash${prev ? " same" : ""}`, title: prev ? `The same as the hash of block ${b.number - 1}: that chains the blocks` : "The first block has no parent" }, `parent  0x${b.parent}`), ...b.txs.map((h) => { const t = ledger.txs.find((x) => x.hash === h); return el("div", {}, t ? `${t.ok ? "✔" : "✖"} ${t.title || (t.to ? "transfer" : "new contract")}  ·  ${ledger.nameOf(t.from)}` : `transaction 0x${h.slice(0, 16)}…`); })));
  }
}
const clock = () => { $("clock").textContent = new Date(ledger.now * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); };
async function signing(a) {
  const t = await prompt(`A message signed by ${a.name}`, "Pay 1 Ether to Asha", "Message");
  if (t === null || t === undefined) return;
  const h = keccak(utf8(t)), full = keccak(concat(utf8("\x19Ethereum Signed Message:\n32"), h)), s = sign(full, a.key), all = `0x${hex(word(s.r))}${hex(word(s.s))}${s.v.toString(16)}`;
  modal({ title: "Signature", html: `<p>In a contract: <code>ecrecover(hash, v, r, s)</code> gives <code>${pretty(a.address)}</code></p><table style="font:13px var(--mono);overflow-wrap:anywhere" cellpadding="4">${[["keccak256(message)", "0x" + hex(h)], ["hash (with Ethereum's prefix)", "0x" + hex(full)], ["v", s.v], ["r", "0x" + hex(word(s.r))], ["s", "0x" + hex(word(s.s))], ["all together (bytes)", all]].map(([k, v]) => `<tr><td>${k}</td><td style="user-select:all">${v}</td></tr>`).join("")}</table>` });
}

// ---------------------------------------------------------------- what the compiler made
function compiled() {
  const c = known.get($("contract").value), box = $("compiled");
  box.textContent = "";
  if (!c) { box.append(el("div", { class: "none" }, "Nothing compiled yet.")); return; }
  const head = (t, ...more) => el("div", { class: "head" }, t, ...more), pre = (t) => el("pre", {}, t), json = JSON.stringify(c.abi, null, 2);
  box.append(head(`${c.name}: functions`), el("table", { class: "plain" }, el("tr", {}, ...["Selector", "Function", "Kind", "Gas (estimate)"].map((x) => el("th", {}, x))), ...c.abi.filter((x) => x.type === "function").map((f) => el("tr", {}, el("td", {}, `0x${selector(f)}`), el("td", {}, `${signature(f)}${f.outputs.length ? ` → ${f.outputs.map(typeOf).join(", ")}` : ""}`), el("td", {}, f.stateMutability), el("td", {}, c.gas?.external?.[signature(f)] ?? "")))));
  if (c.layout?.storage?.length) box.append(head("Where its variables are stored"), el("table", { class: "plain" }, el("tr", {}, ...["Slot", "Offset", "Variable", "Type"].map((x) => el("th", {}, x))), ...c.layout.storage.map((s) => el("tr", {}, el("td", {}, s.slot), el("td", {}, String(s.offset)), el("td", {}, s.label), el("td", {}, c.layout.types[s.type]?.label || s.type)))));
  if (c.run) box.append(head(`Bytecode: ${c.run.length / 2} bytes on the chain, ${c.code.length / 2} with the constructor`), pre(disassemble(c.run)));
  box.append(head("ABI (JSON)", el("button", { type: "button", class: "btn btn-ghost btn-sm", style: "float:right", onclick: () => copy(JSON.stringify(c.abi)) }, "Copy")), pre(json));
}
function instructions(code) { const out = []; for (let i = 0; i < code.length; i++) { const c = code[i], n = c >= 0x60 && c <= 0x7f ? c - 0x5f : 0; out.push({ pc: i, op: c, arg: n ? hex(code.subarray(i + 1, i + 1 + n)) : "" }); i += n; } return out; }
function disassemble(h) { const list = instructions(bytes(h.replace(/__\$[^$]*\$__/g, "0".repeat(40)))); return list.slice(0, 3000).map((x) => `${String(x.pc).padStart(5)}  ${NAMES[x.op] || `0x${x.op.toString(16).padStart(2, "0")}`}${x.arg ? " 0x" + x.arg : ""}`).join("\n") + (list.length > 3000 ? "\n…" : ""); }

// ---------------------------------------------------------------- the debugger: every step of a transaction, with its line in the program
let trace = null;
function debug(t) {
  const steps = [], LIMIT = 60000;
  let storage = null;
  ledger.replay(t, (s) => {
    if (steps.length >= LIMIT) return;
    if (s.op === 0x55 && s.stack.length > 1) storage = [s.stack[s.stack.length - 1], s.stack[s.stack.length - 2], s.to];
    steps.push({ pc: s.pc, op: s.op, gas: s.gas, depth: s.depth, stack: s.stack.slice(-16).reverse(), size: s.size, to: s.to, code: s.code, wrote: s.op === 0x55 ? storage : null });
  });
  if (!steps.length) { toast("This transaction ran no code: it only moved Ether."); return; }
  trace = { t, steps, at: 0, maps: new Map() };
  show("steps");
  // to the first line of the program itself
  const first = steps.findIndex((s) => { const l = lineOf(s); return l && l.jump !== "contract"; });
  go(first > 0 ? first : 0);
}
/** Which part of which file an instruction comes from (solc's source maps) */
function lineOf(s) {
  let m = trace.maps.get(s.code);
  if (m === undefined) {
    m = null;
    const h = hex(s.code), same = (a) => a && a.length <= h.length && sameCode(a, h), c = [...known.values()].find((x) => same(x.run)), d = c ? null : [...known.values()].find((x) => same(x.code)), k = c || d;
    if (k) {
      const places = new Map(), list = (c ? k.runMap : k.map).split(";"), now = ["", "", "", "", ""], src = {};
      instructions(s.code).forEach((x, i) => { if (list[i] === undefined) return; list[i].split(":").forEach((v, j) => { if (v !== "") now[j] = v; }); places.set(x.pc, [+now[0], +now[1], +now[2]]); });
      m = { k, places, src };
    }
    trace.maps.set(s.code, m);
  }
  const p = m && m.places.get(s.pc), file = p && m.k.files[p[2]];
  if (!file) return null;
  const all = (m.src[file] ||= utf8(m.k.texts[file] || "")), dec = new TextDecoder(), before = dec.decode(all.subarray(0, p[0])), piece = dec.decode(all.subarray(p[0], p[0] + p[1])), line = before.split("\n").length;
  return { file, line, end: line + piece.split("\n").length - 1, piece, jump: /^\s*(abstract\s+)?(contract|library)\b/.test(piece) ? "contract" : "" };
}
/** The code of a deployed contract differs from the compiler's where addresses of libraries and immutable values stand (zeros or __$...$__). */
function sameCode(a, h) { if (a.length !== h.length && !h.startsWith(a.slice(0, 200))) return false; let other = 0; for (let i = 0; i < a.length; i++) if (a[i] !== h[i] && a[i] !== "0" && !/[_$]/.test(a[i]) && ++other > 40 * (a.match(/__\$/g) || []).length) return false; return true; }
function go(n) { trace.at = Math.max(0, Math.min(trace.steps.length - 1, n)); drawStep(); }
function nextLine(by) {
  const here = lineOf(trace.steps[trace.at]);
  let i = trace.at + by;
  for (; i > 0 && i < trace.steps.length; i += by) { const l = lineOf(trace.steps[i]); if (l && l.jump !== "contract" && l.end - l.line < 12 && (!here || l.line !== here.line || l.file !== here.file)) break; }
  go(i);
}
function drawStep() {
  const box = $("steps");
  if (!trace) { box.textContent = ""; box.append(el("div", { class: "none" }, "Open a transaction in the list below and press “Go through its steps”: you see every instruction of the machine, the stack, the gas and the line of the program.")); return; }
  const { steps, at, t } = trace, s = steps[at], l = lineOf(s), b = (label, title, fn) => el("button", { type: "button", class: "btn btn-sm", title, onclick: fn }, label);
  box.textContent = "";
  const slide = el("input", { type: "range", min: 0, max: steps.length - 1, value: at, "aria-label": "Step", oninput: () => { trace.at = +slide.value; drawStep(); $("steps").querySelector("input[type=range]").focus(); } });
  box.append(el("div", { class: "steps-bar" }, b("⏮", "First step", () => go(0)), b("◀ Line", "Back to another line of the program", () => nextLine(-1)), b("◀", "One instruction back", () => go(at - 1)), b("▶", "One instruction", () => go(at + 1)), b("Line ▶", "To the next line of the program", () => nextLine(1)), b("⏭", "Last step", () => go(1e9)), slide));
  const top = { 0x54: "reads the storage", 0x55: "writes to the storage", 0xf1: "calls another account", 0xfa: "calls a view function", 0xf4: "runs code of another contract as its own", 0xfd: "gives up: everything is undone", 0xa1: "an event", 0xa2: "an event", 0xa3: "an event", 0xa4: "an event", 0x20: "a hash" }[s.op];
  box.append(el("div", { class: "steps-now" }, el("b", {}, NAMES[s.op] || `0x${s.op.toString(16)}`), top ? `  (${top})` : "", el("br"), `Step ${at + 1} of ${steps.length.toLocaleString("en")}${steps.length >= 60000 ? "+" : ""}  ·  ${s.gas.toLocaleString("en")} gas left  ·  ${ledger.nameOf(s.to) || pretty(s.to)}${s.depth ? `, call depth ${s.depth}` : ""}`, el("br"), l ? `${l.file}, line ${l.line}: ${l.piece.split("\n")[0].trim().slice(0, 90)}` : "", !t.ok && at === steps.length - 1 ? el("div", { style: "color:var(--bad)" }, t.error) : ""));
  const was = at ? steps[at - 1].stack : [], show_ = (v) => (v < 100000n ? String(v) : "0x" + v.toString(16)), slots = new Map();
  for (let i = 0; i < at; i++) if (steps[i].wrote) slots.set(`${steps[i].wrote[2]} ${steps[i].wrote[0]}`, steps[i].wrote);
  box.append(el("div", { class: "steps-cols" }, el("div", {}, el("h3", {}, `Stack (${s.stack.length === 16 ? "the top 16" : s.stack.length})`), el("ol", {}, ...(s.stack.length ? s.stack.map((v, i) => el("li", { class: i < s.stack.length - was.length + 1 && v !== was[i] && i === 0 ? "new" : "" }, el("span", {}, String(i)), show_(v))) : [el("li", {}, "empty")]))),
    el("div", {}, el("h3", {}, "Storage written so far"), el("ul", {}, ...(slots.size ? [...slots.values()].map(([k, v]) => el("li", {}, el("span", {}, `slot ${show_(k).slice(0, 18)}${show_(k).length > 18 ? "…" : ""}`), show_(v))) : [el("li", {}, "nothing")])), el("h3", {}, "Memory"), el("ul", {}, el("li", {}, `${s.size} bytes`)))));
  const tab = l && tabs.find(l.file);
  lineMark?.clear();
  if (tab) { if (tabs.active !== tab) tabs.activate(tab); lineMark = editor.createDecorationsCollection([{ range: new monaco.Range(l.line, 1, l.end - l.line > 8 ? l.line : l.end, 1), options: { isWholeLine: true, className: "mark-line" } }]); editor.revealLineInCenterIfOutsideViewport(l.line); }
}

// ---------------------------------------------------------------- files, examples, start
async function save(saveAs = false) {
  const t = tabs.active, r = await saveToDisk(t.name, t.model.getValue(), { handle: t.handle, saveAs, mime: "text/plain", description: "Solidity source" });
  if (!r) return;
  tabs.saved(t, r);
  toast(r.method === "file" ? `Saved ${t.name}.` : `${t.name} downloaded to your Downloads folder.`);
}
async function open() { for (const f of await pickFiles({ accept: ".sol,.txt,.json", multiple: true })) tabs.add(f.name, await f.file.text(), { handle: f.handle }); }
async function loadExample(ex) {
  const files = ex.files || { "contract.sol": ex.code };
  if (!(await mayReplace(tabs, ex.title, files))) return;
  replaceTabs(tabs, files);
  show("deploy");
  await compile();
  if (ex.try) say(ex.try);
}
const HELP = `<ul style="padding-left:18px;line-height:1.7;margin:0">
  <li>A file is compiled while you type; <kbd>F5</kbd> does it at once. Errors appear below the editor, a click leads to the line. The compiler is solc for <code>pragma solidity ^0.8.0;</code></li>
  <li><b>Deploy and call:</b> choose the account that pays, a contract and its inputs, then <b>Deploy</b>. The functions of the contract appear as buttons: plain ones only read (free), blue ones are transactions, orange ones can take the Ether of <b>Value</b>. Public variables show their values by themselves.</li>
  <li>Inputs: numbers as <code>12</code>, <code>2e18</code> or <code>1.5 ether</code>, texts with or without quotes, lists as <code>[1, 2, 3]</code>, structs as lists of their values.</li>
  <li>The list below has every <b>transaction</b>: gas, events, the reason of a failure. <b>Go through its steps</b> opens the debugger with the stack, the storage and the line of the program.</li>
  <li><b>Visualize</b> draws it: the blocks with their links (change an old one and see the chain break), the calls of a transaction with the way of the Ether, mining with a nonce and the Merkle tree, and a network of computers with forks and a 51 % attack.</li>
  <li>The <b>chain</b> is your own: ten accounts with 100 Ether each, one block for each transaction. It stays in this browser. For auctions and deadlines put the clock forward in <b>Chain</b>.</li>
  <li><code>import "./Token.sol"</code> takes another tab; <code>import "@openzeppelin/contracts/token/ERC20/ERC20.sol"</code> takes the library, which the lab has with it.</li></ul>`;

async function boot() {
  monaco = await loadMonaco();
  editor = makeEditor(monaco, $("editor"), { tabSize: 4, glyphMargin: false });
  show = panes((name) => { fold(name === "visual"); if (name === "chain") chain(); if (name === "visual") draw(); if (name === "steps") drawStep(); else lineMark?.clear(); });
  tabs = new EditorTabs({ monaco, editor, bar: $("tabs"), key: TABS, language: (n) => (/\.sol$/i.test(n) ? "sol" : /\.json$/i.test(n) ? "json" : "plaintext"), ext: ".sol", exts: /\.(sol|txt|json|md)$/i, base: "contract", tabSize: 4,
    template: (n) => { const c = n.replace(/\.\w+$/, "").replace(/\W+/g, "_").replace(/^\d+/, ""); return `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\n\ncontract ${c ? c[0].toUpperCase() + c.slice(1) : "Contract"} {\n\n}\n`; }, onChange: () => { if (tabs) { lineMark?.clear(); chooser(); soon(); } } });
  tabs.restore(START);
  editor.onDidChangeModelContent(() => { lineMark?.clear(); soon(); });
  keys({ monaco, editor, run: compile, save, open });
  $("btnCompile").onclick = compile; $("btnNew").onclick = () => tabs.newTab(); $("btnOpen").onclick = open; $("btnSave").onclick = () => save();
  $("btnClear").onclick = () => { $("log").textContent = ""; };
  $("logTitle").onclick = () => { fold(!document.querySelector(".log").classList.contains("small")); if (show.now === "visual") draw(); };
  for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => { shown = b.dataset.view; draw(); };
  $("btnFull").hidden = examOn() || !document.fullscreenEnabled;
  $("btnFull").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $("visual").requestFullscreen());
  document.addEventListener("fullscreenchange", () => { $("btnFull").textContent = document.fullscreenElement ? "Back" : "Full screen"; if (show.now === "visual") setTimeout(draw, 60); });
  $("contract").onchange = () => { maker(); compiled(); };
  $("account").onchange = () => { accounts(); deployed(); };
  $("btnReset").onclick = async () => { if (await modal({ title: "Start a new chain?", html: "<p>All contracts, blocks and balances are deleted. Your files stay.</p>", actions: [{ label: "Cancel", value: false }, { label: "Start a new chain", value: true, danger: true }] })) { ledger.reset(); trace = null; for (const k of ["blocks", "calls"]) delete views[k]; $("log").textContent = ""; say("A new chain: ten accounts with 100 Ether each."); changed(); } };
  for (const b of document.querySelectorAll("[data-later]")) b.onclick = () => { const s = +b.dataset.later; ledger.ahead += s; const k = ledger.seal([]); say(s ? `The clock is ${b.textContent} later now: block ${k.number}, ${new Date(k.time * 1000).toLocaleString()}` : `Block ${k.number} without transactions`); clock(); changed(); };
  examplesMenu({ lab: "chain", groups: [["", EXAMPLES]], load: loadExample, commands: { help: () => modal({ title: "Blockchain lab: quick help", html: HELP }) } });
  splitter(SPLIT);
  accounts(); chooser(); deployed(); clock(); setInterval(clock, 10000);
  for (const t of ledger.txs.slice(-30)) if (t.title) say(`${t.ok ? "✔" : "✖"} ${t.title}  ·  ${ledger.nameOf(t.from)}  ·  block ${t.number}${t.ok ? "" : "  ·  " + t.error}`);
  startSolc();
  await compile();
  editor.focus();
  const tried = tryExample("chain");
  if (tried) loadExample(tried);
}
boot().catch((e) => { console.error(e); status("Could not start: " + (e.message || e)); });
