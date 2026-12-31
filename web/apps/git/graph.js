// The history of a repository as a picture: every commit a dot, a line to its parents, branches and tags beside it.
import { api, refsOf } from "./shell.js";
import { el } from "/assets/js/lab.js";

const NS = "http://www.w3.org/2000/svg", ROW = 30, LANE = 20, LEFT = 16;
const svg = (tag, props, ...children) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...children); return e; };

/** Commits (newest first, children before parents) with what points to them; lost ones are only in the reflog */
export async function history(repo, limit = 400) {
  const refs = await refsOf(repo), head = await api.readHead(repo).catch(() => ({})), tips = new Map(), commits = new Map();
  const point = (hash, label) => { if (!tips.has(hash)) tips.set(hash, []); tips.get(hash).push(label); };
  const read = async (h) => { if (commits.has(h)) return commits.get(h); let c = null; try { c = await api.readCommit(repo, h); } catch { /* not a commit */ } if (c) { c = { hash: h, ...c }; commits.set(h, c); } return c; };
  const stash = refs.find(([n]) => n === "refs/stash");
  for (const [name, h] of refs) {
    if (name === "refs/stash") continue;
    const kind = name.startsWith("refs/heads/") ? "branch" : name.startsWith("refs/remotes/") ? "remote" : name.startsWith("refs/tags/") ? "tag" : "other", short = name.replace(/^refs\/(heads|remotes|tags)\//, "");
    if (kind === "other" || short.endsWith("/HEAD")) continue;
    let target = h;
    if (kind === "tag" && !await read(h)) target = await api.revParse(repo, `${short}^{commit}`).catch(() => null) || await api.revParse(repo, `${short}^{}`).catch(() => null);
    if (target && await read(target)) point(target, { kind, name: short, head: kind === "branch" && head.branch === short });
  }
  if (head.hash && !head.branch && await read(head.hash)) point(head.hash, { kind: "head", name: "HEAD" });
  if (stash && await read(stash[1])) point(stash[1], { kind: "stash", name: "stash" });
  // everything that can be reached
  const seen = new Set(), walk = async (start, lost) => {
    const todo = [...start];
    while (todo.length && seen.size < limit) {
      const h = todo.shift();
      if (seen.has(h)) continue;
      const c = await read(h);
      if (!c) continue;
      seen.add(h);
      c.lost = lost;
      if (stash && h === stash[1]) { c.stash = true; c.parents = c.parents.slice(0, 1); }              // its second parent is the staging area
      todo.push(...c.parents);
    }
  };
  await walk(tips.keys(), false);
  // what only the reflog knows: commits left behind by reset, rebase and --amend
  const old = [];
  try {
    const log = new TextDecoder().decode(await repo.fs.readFileBuffer(`${repo.gitDir}/logs/HEAD`));
    for (const line of log.split("\n")) { const h = line.split(" ")[1]; if (h && !seen.has(h) && !/^0+$/.test(h)) old.push(h); }
  } catch { /* no reflog */ }
  const lostTips = new Set(old);
  if (old.length) { await walk(old, true); for (const h of old) for (const p of commits.get(h)?.parents || []) lostTips.delete(p); }
  // children before parents, newest first
  const list = [...seen].map((h) => commits.get(h)), left = new Map(list.map((c) => [c.hash, 0])), out = [];
  for (const c of list) for (const p of c.parents) if (left.has(p)) left.set(p, left.get(p) + 1);
  const time = (c) => (c.stash ? 1e12 : 0) + c.committer.timestamp, order = new Map([...seen].map((h, i) => [h, i])), ready = list.filter((c) => !left.get(c.hash));
  while (ready.length) {
    ready.sort((a, b) => time(a) - time(b) || order.get(b.hash) - order.get(a.hash));
    const c = ready.pop();
    out.push(c);
    for (const p of c.parents) if (left.has(p)) { left.set(p, left.get(p) - 1); if (!left.get(p)) ready.push(commits.get(p)); }
  }
  for (const c of out) c.labels = (tips.get(c.hash) || []).sort((a, b) => (b.head ? 1 : 0) - (a.head ? 1 : 0));
  return { commits: out, head, lost: [...lostTips].filter((h) => seen.has(h)), more: seen.size >= limit };
}

/** Columns: the branch that is checked out goes straight down on the left */
function lanes({ commits, head }) {
  const at = new Map(commits.map((c, i) => [c.hash, i])), open = [], place = new Map();
  const main = new Set();
  for (let h = head.hash; h && at.has(h); h = commits[at.get(h)].parents[0]) main.add(h);
  const free = (from) => { let i = from; while (open[i] !== undefined && open[i] !== null) i++; return i; };
  for (const c of commits) {
    let mine = open.findIndex((h) => h === c.hash);
    if (mine < 0) mine = main.has(c.hash) && !open[0] ? 0 : free(1);
    if (main.has(c.hash) && mine !== 0 && !open[0]) { open[mine] = null; mine = 0; }
    for (let i = 0; i < open.length; i++) if (open[i] === c.hash) open[i] = null;
    place.set(c.hash, mine);
    c.parents.forEach((p, k) => {
      if (!at.has(p) || open.includes(p)) return;
      const lane = main.has(p) && !open[0] ? 0 : k === 0 && !(mine === 0 && !main.has(p)) ? mine : free(1);
      open[lane] = p;
    });
  }
  return place;
}

const COLORS = ["#4f46c8", "#1f9d55", "#c2410c", "#0e7fb8", "#a21caf", "#a16207", "#be123c", "#0f766e"];
let known = new Set(), last = "";
export function draw(box, data, { key, selected, pick }) {
  const { commits } = data, place = lanes(data), wide = Math.max(0, ...place.values()) + 1, x = (h) => LEFT + place.get(h) * LANE, row = new Map(commits.map((c, i) => [c.hash, i])), y = (h) => row.get(h) * ROW + ROW / 2;
  const width = LEFT + wide * LANE + 6, color = (n) => COLORS[n % COLORS.length], fresh = key === last ? commits.filter((c) => !known.has(c.hash)).map((c) => c.hash) : [];
  known = new Set(commits.map((c) => c.hash)); last = key;
  const picture = svg("svg", { width, height: commits.length * ROW, class: "g-lines", "aria-hidden": "true" });
  for (const c of commits) c.parents.forEach((p, k) => {
    if (!row.has(p)) return;
    const [x1, y1, x2, y2] = [x(c.hash), y(c.hash), x(p), y(p)], lane = Math.max(place.get(c.hash), place.get(p)), side = k === 0 && place.get(c.hash) === lane ? "first" : "", bend = ROW * 0.8;
    // leaves the lane beside it at once when it merges, and just above the parent when it branches off
    const d = x1 === x2 ? `M${x1} ${y1}V${y2}` : side ? `M${x1} ${y1}V${y2 - bend}C${x1} ${y2 - bend / 3} ${x2} ${y2 - bend / 1.6} ${x2} ${y2}` : `M${x1} ${y1}C${x1} ${y1 + bend / 1.6} ${x2} ${y1 + bend / 3} ${x2} ${y1 + bend}V${y2}`;
    picture.append(svg("path", { d, stroke: color(lane), class: c.lost ? "lost" : c.stash ? "stash" : "" }));
  });
  for (const c of commits) picture.append(svg("circle", { cx: x(c.hash), cy: y(c.hash), r: c.hash === data.head.hash ? 7 : 5.5, fill: c.lost || c.stash ? "var(--surface)" : color(place.get(c.hash)), stroke: color(place.get(c.hash)), class: `${c.hash === data.head.hash ? "head" : ""} ${fresh.includes(c.hash) ? "fresh" : ""}` }));
  const rows = commits.map((c) => el("button", { type: "button", class: `g-row${c.lost ? " lost" : ""}${c.hash === selected ? " on" : ""}${fresh.includes(c.hash) ? " fresh" : ""}`, style: `padding-left:${width}px`, onclick: () => pick(c.hash), title: `${c.hash}\n${c.author.name} <${c.author.email}>\n${new Date(c.author.timestamp * 1000).toLocaleString()}\n\n${c.message}${c.lost ? "\nNo branch leads to this commit any more. git reflog still knows it; git branch <name> " + c.hash.slice(0, 7) + " brings it back." : ""}` },
    el("code", {}, c.hash.slice(0, 7)),
    ...c.labels.map((l) => el("span", { class: `g-ref ${l.kind}${l.head ? " now" : ""}` }, l.head ? `HEAD → ${l.name}` : l.name)),
    el("span", { class: "g-msg" }, c.message.split("\n")[0]), el("span", { class: "g-who" }, c.author.name)));
  box.replaceChildren(el("div", { class: "g-box" }, picture, ...rows), data.more ? el("p", { class: "hint" }, "Only the newest commits are drawn.") : "");
}
