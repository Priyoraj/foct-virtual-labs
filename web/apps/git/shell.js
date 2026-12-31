// The Git lab's computer: a home folder and a "server" in memory, a shell (just-bash) and Git (just-git), with what real Git
// has around them: settings for all repositories, an editor for messages, rebase -i, aliases and the commands for objects.
import "./subtle.js";
import { createGit, findRepo } from "/runtimes/git/git.js";
import { Bash, InMemoryFs } from "/runtimes/git/bash.js";
import * as api from "/runtimes/git/repo.js";

export const HOME = "/home/student", SERVER = "/srv/git";
const CONFIG = `${HOME}/.gitconfig`, dec = new TextDecoder(), enc = new TextEncoder();
const reply = (stdout = "", stderr = "", exitCode = 0) => ({ stdout, stderr, exitCode }), fail = (text, code = 128) => reply("", text.endsWith("\n") ? text : text + "\n", code);
const zone = () => { const m = -new Date().getTimezoneOffset(), a = Math.abs(m); return `${m < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}${String(a % 60).padStart(2, "0")}`; };
export const quote = (s) => (/^[\w@%+=:,./^~-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

export class Shell {
  /** host: edit(path) opens a file in the editor; message(title, text) lets the student write a text, null when it is left */
  constructor(host) {
    this.host = host;
    this.fs = new InMemoryFs();
    this.cwd = HOME;
    this.env = { HOME, USER: "student", LANG: "en_US.UTF-8", TZ: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", TERM: "xterm", PWD: HOME };
    this.defaults = {};
    this.make();
    this.bash = new Bash({ fs: this.fs, cwd: HOME, env: this.env, executionLimits: { maxLoopIterations: 200000, maxCommandCount: 200000 }, customCommands: this.commands() });
  }
  make() { this.git = createGit({ network: false, config: { defaults: { ...this.defaults } }, resolveRemote: (url) => this.remote(url) }); }
  async exists(path) { return this.fs.exists(path); }
  async text(path) { return dec.decode(await this.fs.readFileBuffer(path)); }
  resolve(path, cwd = this.cwd) { return this.fs.resolvePath(cwd, path.replace(/^~(?=\/|$)/, HOME)); }
  short(path) { return path === HOME ? "~" : path.startsWith(HOME + "/") ? "~" + path.slice(HOME.length) : path; }

  // ---------------------------------------------------------------- running a line
  /** Runs what was typed. Git writes to the terminal as real Git does there: with decorations, its two outputs in order. */
  async run(line, signal) {
    this.terminal = !line.replace(/'[^']*'|"[^"$`]*"/g, "''").split(/;|&&|\|\||\n/).some((part) => /\bgit\b/.test(part) && /[|>]|\$\(|`/.test(part));
    try {
      const r = await this.bash.exec(line, { cwd: this.cwd, env: this.env, replaceEnv: true, rawScript: true, signal });
      if (r.env) {
        const { PWD, OLDPWD, ...env } = r.env;
        if (PWD && await this.fs.exists(PWD)) this.cwd = PWD;
        this.env = { ...env, PWD: this.cwd, OLDPWD };
      }
      while (!await this.fs.exists(this.cwd)) this.cwd = this.cwd.replace(/\/[^/]*$/, "") || "/";       // the folder was deleted
      return r;
    } finally { this.terminal = false; }
  }
  commands() {
    const open = async (args, ctx) => {
      const names = args.filter((a) => !a.startsWith("-"));
      if (!names.length) return fail("Which file? For example: nano notes.txt", 1);
      for (const n of names) {
        const path = this.resolve(n, ctx.cwd);
        if (await this.exists(path) && (await this.fs.stat(path)).isDirectory) { this.host.files?.(); continue; }
        if (!await this.exists(path)) { if (!await this.exists(path.replace(/\/[^/]*$/, "") || "/")) return fail(`${n}: there is no such folder`, 1); await this.fs.writeFile(path, ""); }
        this.host.edit(path);
      }
      return reply();
    };
    const other = (text) => async () => fail(text, 127);
    return [
      { name: "git", execute: (args, ctx) => this.command(args, ctx) },
      ...["nano", "vi", "vim", "edit", "notepad", "code", "gedit", "open", "start"].map((name) => ({ name, execute: open })),
      ...["gh", "ssh", "ssh-keygen", "scp"].map((name) => ({ name, execute: other(`${name}: this lab has no network. Its own server answers to addresses such as https://github.com/foct/notes.git`) })),
      ...["python", "python3", "node", "npm", "gcc", "g++", "java", "javac", "make", "sudo", "apt"].map((name) => ({ name, execute: other(`${name}: not in this lab, which has Git, files and the usual commands of the shell`) })),
    ];
  }

  // ---------------------------------------------------------------- git, with what the engine does not have
  async command(args, ctx) {
    ctx = { ...ctx, env: new Map(ctx.env) };
    for (; args[0] === "-C" || args[0] === "-c" || args[0] === "--no-pager"; args = args.slice(args[0] === "--no-pager" ? 1 : 2)) if (args[0] === "-C") ctx.cwd = this.resolve(args[1] || ".", ctx.cwd);
    if (args[0] === "--version" || args[0] === "-v") return reply("git version 2.55.0 (just-git, in the browser)\n");
    const now = `${Math.floor(Date.now() / 1000)} ${zone()}`;
    for (const k of ["GIT_AUTHOR_DATE", "GIT_COMMITTER_DATE"]) if (!ctx.env.get(k)) ctx.env.set(k, now);
    await this.settings();
    const [name, ...rest] = args, own = OWN[name];
    let r;
    if (own) r = await own.call(this, rest, ctx);
    if (!r) {
      const alias = this.defaults[`alias.${name}`] ?? await this.setting(ctx, `alias.${name}`);
      if (alias && !KNOWN.has(name)) {
        if (alias.startsWith("!")) return ctx.exec(`${alias.slice(1)} ${rest.map(quote).join(" ")}`, { cwd: ctx.cwd });
        return this.command([...words(alias), ...rest], ctx);
      }
      if (ABSENT[name]) return fail(`git ${name}: not in this lab. ${ABSENT[name]}`, 1);
      r = await this.engine(args, ctx);
    }
    if (this.terminal && r.stderr) return reply(/^(push|pull|fetch|clone)$/.test(name) ? r.stderr + r.stdout : r.stdout + (r.stdout && !r.stdout.endsWith("\n") ? "\n" : "") + r.stderr, "", r.exitCode);
    return r;
  }
  async engine(args, ctx) {
    const r = await this.git.execute(args, ctx);
    let err = r.stderr;
    if (/Please tell me who you are/.test(err)) err = "Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n  git config --global user.email \"you@example.com\"\n  git config --global user.name \"Your Name\"\n\nto set your account's default identity.\nOmit --global to set the identity only in this repository.\n\nfatal: unable to auto-detect email address (got 'student@foct.(none)')\n";
    if (/Unknown option/.test(err)) err = err.replace(/Not all git options[^\n]*\n?/, `This lab's Git does not have this option.  git ${args[0]} --help  lists what it has.\n`);
    if (err && !err.endsWith("\n")) err += "\n";
    return { ...r, stderr: err };
  }
  repo(ctx) { return findRepo(ctx.fs || this.fs, ctx.cwd); }
  async setting(ctx, key) { const r = await this.git.execute(["config", "--get", key], ctx).catch(() => null); return r && !r.exitCode ? r.stdout.trimEnd() : undefined; }

  /** ~/.gitconfig: the settings of git config --global */
  async settings() {
    const text = await this.exists(CONFIG) ? await this.text(CONFIG) : "";
    if (text === this.read) return;
    this.read = text;
    for (const k of Object.keys(this.defaults)) delete this.defaults[k];
    for (const [k, v] of parseConfig(text)) this.defaults[k] = v;
    this.make();
  }
  /** The lab's server: https://github.com/foct/notes.git, git@github.com:foct/notes.git and /srv/git/notes.git are one folder */
  serverPath(url) {
    const m = /^(?:https?:\/\/|ssh:\/\/|git@|git:\/\/)[^\s]*?([\w.-]+?)(?:\.git)?\/?$/.exec(url);
    return m ? `${SERVER}/${m[1]}.git` : null;
  }
  async remote(url) {
    const path = this.serverPath(url);
    if (path === null) return null;                                                // a folder: the engine looks itself
    if (!await this.exists(path)) {
      if (!this.pushing) throw new Error(`repository '${url}' not found.\nThe lab's server has: ${(await this.onServer()).join(", ") || "no repositories yet; the first push makes one"}`);
      await this.fs.mkdir(path, { recursive: true });
      await this.git.execute(["init", "--bare", "-q", path], { fs: this.fs, cwd: "/", env: new Map(), stdin: "" });
      this.made = path;
    }
    return findRepo(this.fs, path);
  }
  async onServer() { return await this.exists(SERVER) ? (await this.fs.readdir(SERVER)).filter((n) => n.endsWith(".git")) : []; }

  // ---------------------------------------------------------------- the state of the computer
  async save() {
    const files = {}, b64 = (a) => { let s = ""; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
    for (const p of this.fs.getAllPaths()) {
      if (!p.startsWith("/home/") && !p.startsWith("/srv")) continue;
      const s = await this.fs.lstat(p), t = Math.floor(+s.mtime / 1000);
      if (s.isSymbolicLink) files[p] = { l: await this.fs.readlink(p) };
      else if (s.isDirectory) files[p] = 0;
      else {
        const data = await this.fs.readFileBuffer(p);
        let text = null;
        if (!data.includes(0)) try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data); } catch { /* not a text */ }
        files[p] = text !== null ? [t, s.mode & 0o777, text] : [t, s.mode & 0o777, b64(data), 1];
      }
    }
    const { PWD, OLDPWD, ...env } = this.env;
    return { files, cwd: this.cwd, env };
  }
  async load(state) {
    await this.reset();
    for (const [p, f] of Object.entries(state.files || {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (f === 0) { await this.fs.mkdir(p, { recursive: true }); continue; }
      const dir = p.replace(/\/[^/]*$/, "");
      if (dir && !await this.exists(dir)) await this.fs.mkdir(dir, { recursive: true });
      if (f.l !== undefined) { await this.fs.symlink(f.l, p); continue; }
      await this.fs.writeFile(p, f[3] ? Uint8Array.from(atob(f[2]), (c) => c.charCodeAt(0)) : enc.encode(f[2]));
      await this.fs.chmod(p, f[1]);
      await this.fs.utimes(p, new Date(f[0] * 1000), new Date(f[0] * 1000));
    }
    if (state.cwd && await this.exists(state.cwd)) this.cwd = state.cwd;
    this.env = { ...this.env, ...state.env, PWD: this.cwd };
    this.read = undefined;
  }
  async reset() {
    for (const p of [HOME, "/srv"]) if (await this.exists(p)) await this.fs.rm(p, { recursive: true, force: true });
    await this.fs.mkdir(HOME, { recursive: true });
    await this.fs.mkdir(SERVER, { recursive: true });
    this.cwd = HOME;
    this.read = undefined;
  }

  // ---------------------------------------------------------------- for the panels
  /** All repositories: folders with .git, and those of the server */
  async repositories() {
    const list = [];
    for (const p of this.fs.getAllPaths()) {
      if (p.endsWith("/.git") && p.startsWith(HOME)) list.push(p.slice(0, -5));
      else if (p.startsWith(SERVER + "/") && !p.slice(SERVER.length + 1).includes("/")) list.push(p);
    }
    return list;
  }
  open(path) { return findRepo(this.fs, path); }
  async query(args, cwd = this.cwd) { return this.git.execute(args, { fs: this.fs, cwd, env: new Map(Object.entries(this.env)), stdin: "" }); }
}

// ---------------------------------------------------------------- helpers
export function words(line) { return [...line.matchAll(/'([^']*)'|"((?:\\.|[^"])*)"|((?:\\.|[^\s'"])+)/g)].map((m) => m[1] ?? (m[2] ?? m[3]).replace(/\\(.)/g, "$1")); }
export function parseConfig(text) {
  const out = [];
  let section = "";
  for (const line of text.split("\n")) {
    const s = /^\s*\[\s*([^\]\s"]+)(?:\s+"([^"]*)")?\s*\]/.exec(line), v = /^\s*([\w-]+)\s*(?:=\s*(.*?))?\s*$/.exec(line);
    if (s) section = s[1].toLowerCase() + (s[2] !== undefined ? "." + s[2] : "");
    else if (v && section) out.push([`${section}.${v[1].toLowerCase()}`, (v[2] ?? "true").replace(/^"(.*)"$/, "$1").replace(/\\(.)/g, (_, c) => ({ n: "\n", t: "\t" })[c] || c)]);
  }
  return out;
}
function writeConfig(entries) {
  const sections = new Map();
  for (const [k, v] of entries) { const i = k.lastIndexOf("."), s = k.slice(0, i); if (!sections.has(s)) sections.set(s, []); sections.get(s).push(`\t${k.slice(i + 1)} = ${/[#;"\\]|^\s|\s$/.test(v) ? `"${v.replace(/["\\]/g, "\\$&")}"` : v}\n`); }
  return [...sections].map(([s, lines]) => { const dot = s.indexOf("."); return `[${dot < 0 ? s : `${s.slice(0, dot)} "${s.slice(dot + 1)}"`}]\n${lines.join("")}`; }).join("");
}
const clean = (text) => text.split("\n").filter((l) => !l.startsWith("#")).join("\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
const has = (args, ...names) => args.some((a) => names.some((n) => a === n || (n.startsWith("--") && a.startsWith(n + "=")) || (/^-\w$/.test(n) && /^-[a-zA-Z]+$/.test(a) && a.includes(n[1]))));
/** Whole hash of a revision, or null */
async function rev(repo, name) { return api.revParse(repo, name).catch(() => null); }
const TYPES = { 1: "commit", 2: "tree", 3: "blob", 4: "tag" };
export async function object(repo, hash) {
  const o = await repo.objectStore.read(hash), type = typeof o.type === "number" ? TYPES[o.type] : o.type;
  return { hash, type, data: o.content || o.data };
}
export async function pretty(repo, o) {
  if (o.type !== "tree") return dec.decode(o.data);
  return (await api.readTree(repo, o.hash)).map((e) => `${e.mode.padStart(6, "0")} ${e.mode === "040000" || e.mode === "40000" ? "tree" : e.mode === "160000" ? "commit" : "blob"} ${e.hash}\t${e.name}\n`).join("");
}

const KNOWN = new Set("init clone describe fetch pull push add blame commit status log branch tag checkout diff reset merge cherry-pick revert rebase mv rm remote config shortlog show stash rev-parse ls-files ls-tree clean switch restore reflog repack gc bisect grep worktree help cat-file hash-object merge-base rev-list show-ref symbolic-ref ls-remote count-objects fsck write-tree commit-tree update-ref".split(" "));
const ABSENT = {
  submodule: "Use one repository for the exercises.", notes: "Write it into the commit's message.", "filter-branch": "Use git rebase -i.", archive: "Use “Download the folder” in the menu.", apply: "Use git cherry-pick or git stash.", am: "Use git cherry-pick.", "format-patch": "git show prints a commit as a patch.", difftool: "Use git diff.", mergetool: "Open the file with nano and take the marked lines apart.", gui: "The panels on the right show the same.", citool: "Use git commit.", instaweb: "There is no web server.", daemon: "There is no network.", lfs: "It keeps large files elsewhere.", "sparse-checkout": "It is meant for very large repositories.",
};

// ---------------------------------------------------------------- commands of its own; undefined: the engine does the work
const OWN = {
  async config(args, ctx) {
    if (!has(args, "--global", "--system")) {
      if (has(args, "--list", "-l")) {
        const local = await this.engine(args.filter((a) => !/^--(local|show-origin)$/.test(a)), ctx);
        return reply([...Object.entries(this.defaults)].map(([k, v]) => `${k}=${v}\n`).join("") + (local.exitCode ? "" : local.stdout));
      }
      if (args.includes("--local")) return this.engine(["config", ...args.filter((a) => a !== "--local")], ctx);
      const [key, value] = args.filter((a) => !a.startsWith("-"));
      if (key && value === undefined && !has(args, "--unset", "--add") && !await this.repo(ctx)) { const v = this.defaults[key.toLowerCase()]; return v === undefined ? reply("", "", 1) : reply(v + "\n"); }
      return undefined;
    }
    const rest = args.filter((a) => a !== "--global" && a !== "--system"), all = parseConfig(this.read || ""), put = async (entries) => { await this.fs.writeFile(CONFIG, writeConfig(entries)); return reply(); };
    if (has(rest, "--list", "-l")) return reply(all.map(([k, v]) => `${k}=${v}\n`).join(""));
    if (has(rest, "--edit", "-e")) { if (!await this.exists(CONFIG)) await this.fs.writeFile(CONFIG, ""); this.host.edit(CONFIG); return reply(); }
    let [key, ...value] = rest.filter((a) => !/^--?(get|unset|add|replace-all)/.test(a) && a !== "set" && a !== "get");
    if (!key) return fail("usage: git config --global <name> <value>, for example: git config --global user.name \"Asha Das\"", 129);
    if (!key.includes(".")) return fail(`error: key does not contain a section: ${key}`, 2);
    key = key.replace(/^[^.]+|[^.]+$/g, (x) => x.toLowerCase());
    if (rest.includes("--unset")) { const left = all.filter(([k]) => k !== key); return left.length === all.length ? reply("", "", 5) : put(left); }
    if (!value.length) { const v = all.filter(([k]) => k === key).pop(); return v ? reply(v[1] + "\n") : reply("", "", 1); }
    const i = all.findIndex(([k]) => k === key);
    if (i >= 0) all[i][1] = value[0]; else all.push([key, value[0]]);
    return put(all);
  },
  async init(args, ctx) { return has(args, "-b", "--initial-branch") || !this.defaults["init.defaultbranch"] ? undefined : this.engine(["init", "-b", this.defaults["init.defaultbranch"], ...args], ctx); },
  async log(args, ctx) { return this.terminal && !has(args, "--decorate", "--no-decorate", "--format", "--pretty") ? this.engine(["log", "--decorate", ...args], ctx) : args.includes("--no-decorate") ? this.engine(["log", ...args.filter((a) => a !== "--no-decorate")], ctx) : undefined; },

  // Without -m Git opens an editor
  async commit(args, ctx) {
    const repo = await this.repo(ctx);
    if (!repo || has(args, "-m", "--message", "-F", "--file", "--no-edit", "--help", "-h", "--dry-run")) return undefined;
    if (has(args, "-C", "-c", "--reuse-message")) return undefined;
    const amend = args.includes("--amend"), status = await this.query(["status"], ctx.cwd);
    if (!amend && !args.includes("--allow-empty") && !await this.exists(`${repo.gitDir}/MERGE_HEAD`)) {
      const staged = (await this.query(["diff", "--cached", "--name-only"], ctx.cwd)).stdout.trim(), changed = (await this.query(["diff", "--name-only"], ctx.cwd)).stdout.trim();
      if (!staged && !(has(args, "-a", "--all") && changed)) return reply(status.stdout, "", 1);
    }
    let text = "";
    if (amend) { const h = await rev(repo, "HEAD"); if (h) text = (await api.readCommit(repo, h)).message; } else for (const f of ["SQUASH_MSG", "MERGE_MSG"]) if (await this.exists(`${repo.gitDir}/${f}`)) { text = await this.text(`${repo.gitDir}/${f}`); break; }
    const message = await this.write(ctx, "Commit message", text, status.stdout);
    if (message === null) return fail("Aborting commit due to empty commit message.", 1);
    return this.engine(["commit", ...args.filter((a) => a !== "-e" && a !== "--edit"), "-F", message], ctx);
  },
  async tag(args, ctx) {
    if (!has(args, "-a", "--annotate") || has(args, "-m", "--message", "-d", "-l")) return undefined;
    const message = await this.write(ctx, "Message of the tag", "", "Write a message for the tag");
    return message === null ? fail("fatal: no tag message?") : this.engine(["tag", ...args, "-m", (await this.text(message)).trim()], ctx);
  },
  async merge(args, ctx) {
    args = args.filter((a) => a !== "--no-edit");
    if (!args.includes("--edit") && !args.includes("-e")) return this.engine(["merge", ...args], ctx);
    const target = args.find((a) => !a.startsWith("-")), message = await this.write(ctx, "Message of the merge", `Merge branch '${target}'`, "Please enter a message that says why this merge is needed");
    return message === null ? fail("Not committing merge; use 'git commit' to complete the merge.", 1) : this.engine(["merge", ...args.filter((a) => a !== "--edit" && a !== "-e"), "-m", (await this.text(message)).trim()], ctx);
  },
  /** While a rebase -i waits, Git speaks of the rebase, not of the cherry-pick that does the work here. */
  async status(args, ctx) {
    const repo = await this.repo(ctx), file = repo && `${repo.gitDir}/foct-rebase`;
    if (!repo || !await this.exists(file) || has(args, "-s", "--short", "--porcelain")) return undefined;
    const r = await this.engine(["status", ...args], ctx), { onto, branch } = JSON.parse(await this.text(file)), to = (onto || "0000000").slice(0, 7), unmerged = /Unmerged paths:/.test(r.stdout);
    const about = `interactive rebase in progress; onto ${to}\nYou are currently ${unmerged ? "rebasing" : "editing a commit while rebasing"}${branch ? ` branch '${branch}'` : ""} on '${to}'.\n${unmerged ? "  (fix conflicts and then run \"git rebase --continue\")\n  (use \"git rebase --skip\" to skip this patch)\n  (use \"git rebase --abort\" to check out the original branch)" : "  (use \"git commit --amend\" to amend the current commit)\n  (use \"git rebase --continue\" once you are satisfied with your changes)"}\n`;
    return { ...r, stdout: r.stdout.replace(/^(HEAD detached[^\n]*|Not currently[^\n]*)\n(You are currently cherry-picking[^\n]*\n(  \([^\n]*\n)*)?/, about) };
  },
  async branch(args, ctx) {
    const names = args.filter((a) => !a.startsWith("-")), force = args.indexOf("-f") >= 0 ? "-f" : args.includes("--force") ? "--force" : null;
    if (has(args, "-d", "-D", "--delete") && names.length > 1) {                                           // several at once
      const all = reply();
      for (const n of names) { const r = await this.engine(["branch", ...args.filter((a) => a.startsWith("-")), n], ctx); all.stdout += r.stdout; all.stderr += r.stderr; all.exitCode ||= r.exitCode; }
      return all;
    }
    if (force && names.length) {                                                                          // git branch -f name [commit]
      const repo = await this.repo(ctx), h = repo && await rev(repo, names[1] || "HEAD"), head = repo && await api.readHead(repo);
      if (!h) return fail(`fatal: not a valid object name: '${names[1] || "HEAD"}'`);
      if (head.branch === names[0]) return fail(`fatal: cannot force update the branch '${names[0]}' used by worktree at '${repo.workTree}'`);
      await repo.refStore.writeRef(`refs/heads/${names[0]}`, { type: "direct", hash: h });
      return reply();
    }
    return undefined;
  },
  async add(args) { return has(args, "-p", "--patch", "-i", "--interactive") ? fail("git add -p: not in this lab. Stage whole files with git add, or take a line out of the file for a moment.", 1) : undefined; },

  async push(args, ctx) {
    this.pushing = true; this.made = null;
    try {
      const repo = await this.repo(ctx), names = args.filter((a) => !a.startsWith("-")), up = has(args, "-u", "--set-upstream"), branch = names[1] && !names[1].includes(":") ? names[1] : null, head = repo && await api.readHead(repo).catch(() => null);
      const here = head?.branch || "", other = up && branch && branch !== here && branch !== "HEAD";
      if (repo && !names.length && !has(args, "--all", "--tags") && here && !await this.setting(ctx, `branch.${here}.merge`)) {
        const remotes = (await this.query(["remote"], ctx.cwd)).stdout.split("\n").filter(Boolean);
        if (!remotes.length) return fail("fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n");
        return fail(`fatal: The current branch ${here} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ${remotes.includes("origin") ? "origin" : remotes[0]} ${here}\n`);
      }
      const r = await this.engine(["push", ...(other ? args.filter((a) => a !== "-u" && a !== "--set-upstream") : args).map((a) => (/^--force-with-lease/.test(a) ? "--force" : a))], ctx);
      if (other && !r.exitCode) { await this.engine(["config", `branch.${branch}.remote`, names[0]], ctx); await this.engine(["config", `branch.${branch}.merge`, `refs/heads/${branch}`], ctx); r.stdout += `branch '${branch}' set up to track '${names[0]}/${branch}'.\n`; }
      if (this.made && !r.exitCode) r.stderr = `remote: The lab's server made the repository ${this.short(this.made)} for you.\n${r.stderr}`;
      return r;
    } finally { this.pushing = false; }
  },
  async "ls-remote"(args, ctx) {
    const repo = await this.repo(ctx), name = args.find((a) => !a.startsWith("-")) || "origin", url = (repo && await this.setting(ctx, `remote.${name}.url`)) || name;
    const there = await this.remote(url) || await findRepo(this.fs, this.resolve(url, ctx.cwd));
    if (!there) return fail(`fatal: '${url}' does not appear to be a git repository`);
    const refs = await refsOf(there), head = await rev(there, "HEAD");
    return reply((args.includes("--heads") ? "" : head ? `${head}\tHEAD\n` : "") + refs.map(([n, h]) => `${h}\t${n}\n`).join(""));
  },

  // ---------------- the commands for objects and references ("plumbing")
  async "cat-file"(args, ctx) {
    const repo = await this.repo(ctx), what = args.find((a) => /^-[pts]$/.test(a)), names = args.filter((a) => !a.startsWith("-")), name = names.pop();
    if (!repo) return fail("fatal: not a git repository (or any of the parent directories): .git");
    if (!name || (!what && !names.length)) return fail("usage: git cat-file (-p | -t | -s) <object>", 129);
    const hash = await rev(repo, name) || await whole(repo, name);
    if (!hash) return fail(`fatal: Not a valid object name ${name}`);
    const o = await object(repo, hash);
    return reply(what === "-t" ? o.type + "\n" : what === "-s" ? o.data.length + "\n" : await pretty(repo, o));
  },
  async "hash-object"(args, ctx) {
    const files = args.filter((a) => !a.startsWith("-")), out = [];
    const repo = args.includes("-w") ? await this.repo(ctx) : null;
    if (args.includes("-w") && !repo) return fail("fatal: not a git repository (or any of the parent directories): .git");
    const input = args.includes("--stdin") ? [typeof ctx.stdin === "string" ? bytesOf(ctx.stdin) : ctx.stdin] : [];
    for (const f of files) { const p = this.resolve(f, ctx.cwd); if (!await this.exists(p)) return fail(`fatal: could not open '${f}' for reading: No such file or directory`); input.push(await this.fs.readFileBuffer(p)); }
    for (const data of input) {
      const head = enc.encode(`blob ${data.length}\0`), all = new Uint8Array(head.length + data.length);
      all.set(head); all.set(data, head.length);
      if (repo) await repo.objectStore.write("blob", data);
      out.push([...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((b) => b.toString(16).padStart(2, "0")).join(""));
    }
    return out.length ? reply(out.join("\n") + "\n") : fail("usage: git hash-object [-w] (--stdin | <file>...)", 129);
  },
  async "merge-base"(args, ctx) {
    const repo = await this.repo(ctx), [a, b] = await Promise.all(args.filter((x) => !x.startsWith("-")).map((x) => rev(repo, x)));
    if (!a || !b) return fail("usage: git merge-base <commit> <commit>", 129);
    if (args.includes("--is-ancestor")) return reply("", "", await api.isAncestor(repo, a, b) ? 0 : 1);
    const list = await api.findMergeBases(repo, a, b);
    return list.length ? reply((args.includes("--all") ? list : list.slice(0, 1)).join("\n") + "\n") : reply("", "", 1);
  },
  async "rev-list"(args, ctx) {
    const count = args.includes("--count"), r = await this.engine(["log", "--format=%H", ...args.filter((a) => a !== "--count")], ctx);
    if (r.exitCode) return r;
    const list = r.stdout.split("\n").filter(Boolean);
    return reply(count ? `${list.length}\n` : list.map((h) => h + "\n").join(""));
  },
  async "show-ref"(args, ctx) { const repo = await this.repo(ctx), list = await refsOf(repo); return list.length ? reply(list.map(([n, h]) => `${h} ${n}\n`).join("")) : reply("", "", 1); },
  async "symbolic-ref"(args, ctx) {
    const repo = await this.repo(ctx), names = args.filter((a) => !a.startsWith("-"));
    if (names[1]) { await this.fs.writeFile(`${repo.gitDir}/${names[0]}`, `ref: ${names[1]}\n`); return reply(); }
    const t = (await this.text(`${repo.gitDir}/${names[0] || "HEAD"}`)).trim(), m = /^ref: (.*)$/.exec(t);
    return m ? reply((has(args, "--short") ? m[1].replace(/^refs\/(heads|tags|remotes)\//, "") : m[1]) + "\n") : fail(`fatal: ref ${names[0] || "HEAD"} is not a symbolic ref`);
  },
  async "update-ref"(args, ctx) {
    const repo = await this.repo(ctx), names = args.filter((a) => !a.startsWith("-"));
    if (args.includes("-d")) { await repo.refStore.deleteRef(names[0]); return reply(); }
    const h = await rev(repo, names[1] || "");
    if (!h) return fail(`fatal: ${names[1]}: not a valid SHA1`);
    let ref = names[0];
    if (ref === "HEAD") { const m = /^ref: (.*)$/.exec((await this.text(`${repo.gitDir}/HEAD`)).trim()); if (m) ref = m[1]; }
    await repo.refStore.writeRef(ref, { type: "direct", hash: h });
    return reply();
  },
  async "write-tree"(args, ctx) {
    const repo = await this.repo(ctx), r = await this.query(["ls-files", "-s"], (await this.query(["rev-parse", "--show-toplevel"], ctx.cwd)).stdout.trim());
    const root = {};
    for (const line of r.stdout.split("\n").filter(Boolean)) { const m = /^(\d+) ([\da-f]+) \d+\t(.*)$/.exec(line), parts = m[3].split("/"); let d = root; for (const p of parts.slice(0, -1)) d = d[p] ||= {}; d[parts.at(-1)] = [m[1], m[2]]; }
    const put = async (d) => api.writeTree(repo, await Promise.all(Object.entries(d).map(async ([name, e]) => (Array.isArray(e) ? { mode: e[0], name, hash: e[1] } : { mode: "040000", name, hash: await put(e) }))));
    return reply(await put(root) + "\n");
  },
  async "commit-tree"(args, ctx) {
    const repo = await this.repo(ctx), parents = [], text = [];
    let tree = null;
    for (let i = 0; i < args.length; i++) if (args[i] === "-p") parents.push(await rev(repo, args[++i])); else if (args[i] === "-m") text.push(args[++i]); else tree = await rev(repo, args[i]) || args[i];
    const who = { name: await this.setting(ctx, "user.name"), email: await this.setting(ctx, "user.email"), timestamp: Math.floor(Date.now() / 1000), timezone: zone() };
    if (!who.name || !who.email) return fail("Author identity unknown\n\n*** Please tell me who you are.");
    return reply(await api.createCommit(repo, { tree, parents: parents.filter(Boolean), author: who, committer: who, message: (text.length ? text.join("\n\n") : dec.decode(bytesOf(String(ctx.stdin || "")))).trimEnd() + "\n" }) + "\n");
  },
  async "count-objects"(args, ctx) {
    const repo = await this.repo(ctx), paths = this.fs.getAllPaths().filter((p) => p.startsWith(`${repo.gitDir}/objects/`) && /\/[\da-f]{2}\/[\da-f]{38}$/.test(p));
    let size = 0;
    for (const p of paths) size += (await this.fs.stat(p)).size;
    return reply(`${paths.length} objects, ${Math.ceil(size / 1024)} kilobytes\n`);
  },

  /** Objects that nothing leads to: dangling commits and blobs */
  async fsck(args, ctx) {
    const repo = await this.repo(ctx), reached = new Set(), todo = [];
    if (!repo) return fail("fatal: not a git repository (or any of the parent directories): .git");
    for (const [, h] of await refsOf(repo)) todo.push(h);
    const head = await rev(repo, "HEAD");
    if (head) todo.push(head);
    if (repo.workTree) for (const m of (await this.query(["ls-files", "-s"], repo.workTree)).stdout.matchAll(/^\d+ ([\da-f]{40})/gm)) todo.push(m[1]);
    if (!args.includes("--no-reflogs")) for (const p of this.fs.getAllPaths()) if (p.startsWith(`${repo.gitDir}/logs/`) && !(await this.fs.stat(p)).isDirectory) for (const line of (await this.text(p)).split("\n")) todo.push(...line.split(" ").slice(0, 2).filter((h) => /^[\da-f]{40}$/.test(h) && !/^0+$/.test(h)));
    const inner = async (o) => (o.type === "tree" ? (await api.readTree(repo, o.hash)).map((e) => e.hash) : o.type === "blob" ? [] : [...dec.decode(o.data).split("\n\n")[0].matchAll(/^(?:tree|parent|object) ([\da-f]{40})/gm)].map((m) => m[1]));
    for (let h; (h = todo.pop());) { if (reached.has(h)) continue; reached.add(h); const o = await object(repo, h).catch(() => null); if (!o) return fail(`missing object ${h}`, 2); todo.push(...await inner(o)); }
    const rest = [];
    for (const p of this.fs.getAllPaths()) if (p.startsWith(`${repo.gitDir}/objects/`) && /\/[\da-f]{2}\/[\da-f]{38}$/.test(p)) { const h = p.slice(-41).replace("/", ""); if (!reached.has(h)) rest.push(await object(repo, h)); }
    const used = new Set((await Promise.all(rest.map(inner))).flat());
    return reply(rest.filter((o) => !used.has(o.hash)).map((o) => `dangling ${o.type} ${o.hash}\n`).join(""));
  },

  // ---------------- rebase -i: the list of commits in an editor, then one after the other
  async rebase(args, ctx) {
    const repo = await this.repo(ctx), file = repo && `${repo.gitDir}/foct-rebase`;
    if (repo && await this.exists(file)) {
      const state = JSON.parse(await this.text(file));
      if (args.includes("--abort")) { await this.fs.rm(file); await this.quiet(ctx, ["cherry-pick", "--abort"]); await this.quiet(ctx, ["reset", "--hard", state.from]); if (state.branch) await this.quiet(ctx, ["checkout", state.branch]); await this.quiet(ctx, ["reset", "--hard", state.from]); return reply(); }
      if (args.includes("--skip")) { await this.quiet(ctx, ["reset", "--hard"]); await this.fs.rm(`${repo.gitDir}/CHERRY_PICK_HEAD`, { force: true }); state.stopped = null; return todo(this, ctx, repo, file, state); }
      if (args.includes("--continue")) {
        const unmerged = (await this.query(["ls-files", "-u"], ctx.cwd)).stdout.trim();
        if (unmerged) return fail("error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add <file>'\nhint: as appropriate to mark resolution and make a commit.");
        if (state.stopped && await this.exists(`${repo.gitDir}/CHERRY_PICK_HEAD`)) { const r = await this.engine(["commit", "-m", state.message], ctx); if (r.exitCode && !/nothing to commit/.test(r.stdout)) return r; }
        const again = await finish(this, ctx, repo, state);
        if (again) return again;
        return todo(this, ctx, repo, file, state);
      }
      return fail("fatal: It seems that there is already a rebase in progress.\nUse \"git rebase (--continue | --abort | --skip)\"");
    }
    if (!has(args, "-i", "--interactive")) return undefined;
    if (!repo) return undefined;
    if ((await this.query(["status", "--porcelain", "-uno"], ctx.cwd)).stdout.trim()) return fail("error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.", 1);
    const names = args.filter((a) => !a.startsWith("-")), root = args.includes("--root"), from = await rev(repo, "HEAD"), base = root ? null : await rev(repo, names[0] || "@{upstream}");
    if (!base && !root) return fail(`fatal: invalid upstream '${names[0] || ""}'`);
    const list = [];
    for (let h = from; h;) {
      const c = await api.readCommit(repo, h);
      if (base && await api.isAncestor(repo, h, base)) break;
      if (c.parents.length < 2) list.unshift([h, c.message.split("\n")[0]]);
      h = c.parents[0];
    }
    const onto = base || null, short = (h) => h.slice(0, 7);
    const text = await this.host.message("git rebase -i: what to do with each commit", `${list.map(([h, s]) => `pick ${short(h)} ${s}`).join("\n")}\n\n# Rebase ${onto ? `${short(onto)}..` : ""}${short(from)} (${list.length} command${list.length === 1 ? "" : "s"})\n#\n# Commands:\n# p, pick = use commit\n# r, reword = use commit, but edit the commit message\n# e, edit = use commit, but stop for amending\n# s, squash = use commit, but meld into previous commit\n# f, fixup = like "squash", but discard this commit's message\n# d, drop = remove commit\n#\n# These lines can be re-ordered; they are executed from top to bottom.\n# If you remove a line here THAT COMMIT WILL BE LOST.`);
    if (text === null) return reply("", "Nothing was changed.\n", 1);
    const steps = [];
    for (const line of clean(text).split("\n").filter((l) => l.trim())) {
      const m = /^\s*(\w+)\s+([\da-f]+)/.exec(line), does = m && { p: "pick", r: "reword", e: "edit", s: "squash", f: "fixup", d: "drop" }[m[1][0]], hit = m && list.find(([h]) => h.startsWith(m[2]));
      if (!does || !hit) return fail(`error: invalid line: ${line}\nYou can fix this by starting again: git rebase -i`, 1);
      if (/squash|fixup/.test(does) && !steps.length) return fail(`error: cannot '${does}' without a previous commit`, 1);
      if (does !== "drop") steps.push([does, hit[0]]);
    }
    if (!steps.length) return fail("error: nothing to do", 1);
    const head = await api.readHead(repo), journal = `${repo.gitDir}/logs/HEAD`, state = { branch: head?.branch || null, from, onto, steps, done: 0, total: steps.length, journal: await this.exists(journal) ? await this.text(journal) : "" };
    if (onto) await this.quiet(ctx, ["checkout", "--detach", onto]); else { await this.quiet(ctx, ["checkout", "--detach", list[0][0]]); if (steps[0][1] === list[0][0] && steps[0][0] === "pick") { steps.shift(); state.done = 1; } }
    return todo(this, ctx, repo, file, state);
  },
};
async function todo(shell, ctx, repo, file, state) {
  let out = "";
  while (state.steps.length) {
    const [does, hash] = state.steps.shift(), c = await api.readCommit(repo, hash);
    state.done++;
    out += `Rebasing (${state.done}/${state.total})\r`;
    const melt = does === "squash" || does === "fixup", r = await shell.engine(["cherry-pick", ...(melt ? ["-n"] : []), hash], { ...ctx, env: new Map([...ctx.env].filter(([k]) => k !== "GIT_AUTHOR_DATE")) });
    state.does = does; state.hash = hash; state.message = c.message;
    if (r.exitCode && !/now empty/.test(r.stdout + r.stderr)) {
      state.stopped = hash;
      await shell.fs.writeFile(file, JSON.stringify(state));
      const conflicts = (r.stdout + r.stderr).split("\n").filter((l) => /^(Auto-merging|CONFLICT)/.test(l)).join("\n");
      return reply(out + conflicts + `\nerror: could not apply ${hash.slice(0, 7)}... ${c.message.split("\n")[0]}\nhint: Resolve all conflicts manually, mark them as resolved with\nhint: "git add/rm <conflicted_files>", then run "git rebase --continue".\nhint: You can instead skip this commit: run "git rebase --skip".\nhint: To abort and get back to the state before "git rebase", run "git rebase --abort".\nCould not apply ${hash.slice(0, 7)}... ${c.message.split("\n")[0]}\n`, "", 1);
    }
    const stop = await finish(shell, ctx, repo, state);
    if (stop) return stop;
    if (does === "edit") {
      state.stopped = null;
      await shell.fs.writeFile(file, JSON.stringify(state));
      return reply(out + `Stopped at ${hash.slice(0, 7)}...  ${c.message.split("\n")[0]}\nYou can amend the commit now, with\n\n  git commit --amend\n\nOnce you are satisfied with your changes, run\n\n  git rebase --continue\n`);
    }
  }
  if (await shell.exists(file)) await shell.fs.rm(file);
  if (state.branch) await shell.quiet(ctx, ["checkout", "-B", state.branch]);
  // the reflog gets two entries, not one for every step in between
  const journal = `${repo.gitDir}/logs/HEAD`, now = await rev(repo, "HEAD"), who = `${await shell.setting(ctx, "user.name")} <${await shell.setting(ctx, "user.email")}> ${ctx.env.get("GIT_COMMITTER_DATE")}`, onto = state.onto || "0".repeat(40);
  await shell.fs.writeFile(journal, `${state.journal}${state.from} ${onto} ${who}\trebase (start): checkout ${onto.slice(0, 7)}\n${onto} ${now} ${who}\trebase (finish): returning to ${state.branch ? `refs/heads/${state.branch}` : "detached HEAD"}\n`);
  return reply(out + `Successfully rebased and updated ${state.branch ? `refs/heads/${state.branch}` : "detached HEAD"}.\n`);
}
/** What is left of a step when its changes are there: a new message, or melting it into the commit before */
async function finish(shell, ctx, repo, state) {
  const { does, message } = state;
  state.stopped = null;
  if (does === "reword") { const f = await shell.write(ctx, "New message of this commit", message, ""); if (f) await shell.quiet(ctx, ["commit", "--amend", "-F", f]); }
  if (does === "squash" || does === "fixup") {
    const before = (await api.readCommit(repo, await rev(repo, "HEAD"))).message.trimEnd();
    if (does === "fixup") await shell.quiet(ctx, ["commit", "--amend", "-m", before]);
    else {
      const last = !state.steps.length || state.steps[0][0] !== "squash", joined = `${before}\n\n${message.trimEnd()}`;
      const f = last ? await shell.write(ctx, "One message for the commits that become one", joined, "This is a combination of commits") : null;
      await shell.quiet(ctx, ["commit", "--amend", ...(f ? ["-F", f] : ["-m", joined])]);
    }
  }
  state.does = "pick";
  return null;
}
Object.assign(Shell.prototype, {
  quiet(ctx, args) { return this.git.execute(args, ctx).catch(() => null); },
  /** Lets the student write a message; its file, or null */
  async write(ctx, title, text, comment) {
    const repo = await this.repo(ctx), notes = comment ? `\n\n# Please enter the message for your changes. Lines starting\n# with '#' will be ignored, and an empty message aborts.\n#\n${comment.trimEnd().split("\n").map((l) => `# ${l}`.trimEnd()).join("\n")}\n` : "\n";
    const out = await this.host.message(title, text.trimEnd() + notes);
    if (out === null || !clean(out)) return null;
    const file = `${repo.gitDir}/COMMIT_EDITMSG`;
    await this.fs.writeFile(file, clean(out) + "\n");
    return file;
  },
});
const bytesOf = (s) => { const a = new Uint8Array(s.length); let wide = false; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 255) wide = true; a[i] = c; } return wide ? enc.encode(s) : a; };
/** An object by the first digits of its hash */
async function whole(repo, start) {
  if (!/^[\da-f]{4,40}$/.test(start)) return null;
  const found = await repo.objectStore.findByPrefix(start);
  return found.length === 1 ? found[0] : null;
}
/** [full name, hash] of branches, remote branches and tags */
export async function refsOf(repo) {
  const list = await repo.refStore.listRefs("refs"), out = [];
  for (const r of list) { const name = r.name || r.ref || r, h = r.hash || await api.resolveRef(repo, name); if (h) out.push([name, h]); }
  return out.sort(([a], [b]) => (a < b ? -1 : 1));
}
export { api };
