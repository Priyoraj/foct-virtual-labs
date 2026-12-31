// The web site of the Web Programming lab: answers requests of the page (boot.js) from the project's files, runs PHP in its
// worker, and gets pages ready for the sandboxed frame: files that they name go into them as data: addresses.
import { boot } from "./boot.js";
import { PICTURES } from "./pictures.js";

export const HOST = "http://localhost";
const TYPES = {
  html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", xml: "application/xml", txt: "text/plain", csv: "text/csv",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", bmp: "image/bmp", avif: "image/avif",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", pdf: "application/pdf", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf",
};
export const extension = (name) => (/\.(\w+)$/.exec(name) || ["", ""])[1].toLowerCase();
export const typeOf = (name) => TYPES[extension(name)] || "application/octet-stream";
const isText = (type) => /^text\/|json|xml|javascript/.test(type);
const enc = new TextEncoder(), dec = new TextDecoder();
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };

// Libraries that pages load from the internet: the lab has them, so they work without it
const LIBRARIES = [
  [/jquery(?:[-.@\d]*)(?:\/dist)?(?:\/jquery)?(?:\.slim)?(?:\.min)?\.js/i, "jquery.min.js"],
  [/bootstrap(?:\.bundle)?(?:\.min)?\.js/i, "bootstrap.bundle.min.js"], [/bootstrap(?:\.min)?\.css/i, "bootstrap.min.css"],
  [/angular(?:\.min)?\.js/i, "angular.min.js"], [/vue(?:\.global)?(?:\.prod)?(?:\.min)?\.js/i, "vue.global.prod.js"],
  [/react(?:\.development|\.production)(?:\.min)?\.js/i, "react.production.min.js"], [/react-dom(?:\.development|\.production)(?:\.min)?\.js/i, "react-dom.production.min.js"],
];
const cached = new Map();
function library(address) {
  const name = /^(https?:)?\/\//i.test(address) && LIBRARIES.find(([re]) => re.test(address))?.[1];
  if (!name) return null;
  if (!cached.has(name)) cached.set(name, fetch("/runtimes/weblibs/" + name).then((r) => (r.ok ? r.text() : null)).catch(() => null));
  return cached.get(name);
}

let acorn = null;
const parser = () => (acorn ||= import("/runtimes/weblibs/acorn.mjs"));

/** Changes places of a text: [[from, to, new text]]. */
function change(text, edits) {
  let out = "", at = 0;
  for (const [a, b, t] of edits.sort((x, y) => x[0] - y[0] || x[1] - y[1])) { out += text.slice(at, a) + t; at = b; }
  return out + text.slice(at);
}

/** A script for the frame: location is played by boot.js, loops cannot run for ever, modules find their files. A script
 *  with a mistake stays as it is: the browser says what is wrong, with the right line. */
async function adaptJs(code, site, { module = false, handler = false, stack = [] } = {}) {
  const { parse } = await parser();
  let tree;
  try { tree = parse(code, { ecmaVersion: "latest", sourceType: module ? "module" : "script", allowReturnOutsideFunction: handler, allowHashBang: true }); } catch { return code; }
  const edits = [], imports = [];
  const mine = /\b(?:let|const|var|function|class)\s+location\b/.test(code);
  const walk = (n, parent, key) => {
    if (!n || typeof n.type !== "string") return;
    if (n.type === "MemberExpression" && !n.computed && n.property.name === "location" && n.object.type === "Identifier" && /^(window|document|self|top|parent|globalThis)$/.test(n.object.name)) {
      edits.push([n.start, n.end, "foctLocation"]);
      return;
    }
    if (n.type === "Identifier" && n.name === "location" && !mine) {
      if (parent.type === "Property" && parent.shorthand) { if (key === "value") edits.push([n.start, n.end, "location: foctLocation"]); }
      else if (!(key === "property" && !parent.computed) && !(key === "key" && !parent.computed) && key !== "label") edits.push([n.start, n.end, "foctLocation"]);
      return;
    }
    if (/^(For|While|DoWhile|ForIn|ForOf)Statement$/.test(n.type)) {
      if (n.body.type === "BlockStatement") edits.push([n.body.start + 1, n.body.start + 1, "foctLoop();"]);
      else edits.push([n.body.start, n.body.start, "{foctLoop();"], [n.body.end, n.body.end, "}"]);
    }
    if (/^(Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(n.type) && typeof n.source?.value === "string") imports.push(n.source);
    for (const k of Object.keys(n)) {
      const v = n[k];
      if (Array.isArray(v)) for (const x of v) walk(x, n, k); else if (v && typeof v === "object" && k !== "loc") walk(v, n, k);
    }
  };
  walk(tree, {}, "");
  for (const s of imports) {
    const file = site.find(s.value);
    if (!file || stack.includes(file.name)) continue;
    edits.push([s.start, s.end, JSON.stringify(await scriptAddress(file.name, String(file.data), site, { module: true, stack: [...stack, file.name] }))]);
  }
  return change(code, edits);
}

const address = (type, text) => `data:${type};charset=utf-8,${encodeURIComponent(text)}`;
async function scriptAddress(name, code, site, options = {}) {
  const a = address("text/javascript", `${await adaptJs(code, site, options)}\n//# sourceURL=${name}`);
  site.names[a] = name;
  return a;
}

function adaptCss(css, site, stack = []) {
  return css.replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (all, name, media) => {
    const f = site.find(name);
    return f && !stack.includes(f.name) ? `@import url("${address("text/css", adaptCss(String(f.data), site, [...stack, f.name]))}")${media};` : all;
  }).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q, name) => { const d = site.dataAddress(name.trim()); return d ? `url("${d}")` : all; });
}

const TAG = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|xmp)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(<\/\1\s*>|$)|<([a-zA-Z][^\s>/]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTR = /([^\s"'>/=]+)(\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const decode = (s) => (s.includes("&") ? s.replace(/&(amp|quot|lt|gt|apos|#39|nbsp);/g, (m, n) => ({ amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", "#39": "'", nbsp: "\u00a0" })[n]) : s);
const attributes = (text) => Object.fromEntries([...text.matchAll(ATTR)].map((m) => [m[1].toLowerCase(), decode(m[3] ?? m[4] ?? m[5] ?? "")]));

/** A page of HTML for the frame. Everything that is added stays on its line, so that errors show the right one. */
export async function adaptHtml(html, site, config, inner = 0) {
  const out = [];
  let at = 0;
  const attrs = async (tag, text) => {                          // the attributes that name files, and scripts in them
    const parts = [];
    let from = 0;
    for (const m of text.matchAll(ATTR)) {
      const name = m[1].toLowerCase(), value = decode(m[3] ?? m[4] ?? m[5] ?? "");
      let now = null;
      if (name === "http-equiv" && /^refresh$/i.test(value)) now = ["data-refresh", "1"];
      else if (/^on\w+$/.test(name) && value) { const js = await adaptJs(value, site, { handler: true }); if (js !== value) now = [name, js]; }
      else if (name === "style" && /url\(/i.test(value)) now = [name, adaptCss(value, site)];
      else if ((name === "src" && tag !== "iframe" && tag !== "script") || name === "poster" || (name === "data" && tag === "object") || (name === "background" && tag === "body") || (name === "href" && tag === "link")) {
        const d = site.dataAddress(value);
        if (d) now = [name, d];
      } else if (name === "srcset") {
        const s = value.split(",").map((x) => { const [u, ...r] = x.trim().split(/\s+/), d = site.dataAddress(u); return d ? [d.replace(/,/g, "%2C"), ...r].join(" ") : x; }).join(", ");
        if (s !== value) now = [name, s];
      }
      if (!now) continue;
      parts.push(text.slice(from, m.index), `${now[0]}="${escapeHtml(now[1])}"`);
      from = m.index + m[0].length;
    }
    return parts.join("") + text.slice(from);
  };
  let head = -1;
  for (const m of html.matchAll(TAG)) {
    if (m[0].startsWith("<!--")) continue;
    out.push(html.slice(at, m.index));
    at = m.index + m[0].length;
    const tag = (m[1] || m[5]).toLowerCase(), text = m[1] ? m[2] : m[6];
    if (tag === "base") continue;
    if (tag === "script") {
      const a = attributes(text), module = /^module$/i.test(a.type || "");
      if (a.src !== undefined) {
        const f = site.find(a.src), lib = f ? null : await library(a.src), rest = text.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, "").replace(/\b(integrity|crossorigin|referrerpolicy)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
        if (f) out.push(`<script${rest} src="${await scriptAddress(f.name, String(f.data), site, { module, stack: [f.name] })}">${m[3]}${m[4]}`);
        else if (lib) out.push(`<script${rest} src="${address("text/javascript", lib)}">${m[3]}${m[4]}`);
        else out.push(m[0]);
      } else if (!a.type || module || /javascript/i.test(a.type)) out.push(`<script${text}>${await adaptJs(m[3], site, { module })}${m[4]}`);
      else out.push(m[0]);
    } else if (tag === "style") out.push(`<style${text}>${adaptCss(m[3], site)}${m[4]}`);
    else if (m[1]) out.push(m[0]);
    else if (tag === "link" && /stylesheet/i.test(attributes(text).rel || "")) {
      const a = attributes(text), f = site.find(a.href || ""), lib = f ? null : await library(a.href || "");
      if (!f && !lib) { out.push(m[0]); continue; }
      const css = f ? adaptCss(String(f.data), site, [f.name]) : lib;
      out.push(`<link${text.replace(/\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, "").replace(/\b(integrity|crossorigin|referrerpolicy)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "").replace(/\/\s*$/, "")} href="${address("text/css", css)}">`);
    } else if (tag === "iframe" && inner < 3) {
      const a = attributes(text), u = a.src && !a.srcdoc ? site.url(a.src) : null;
      if (!u || u.origin !== HOST) { out.push(m[0]); continue; }
      const r = await site.answer({ url: u.href, method: "GET" });
      out.push(`<iframe${text.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, "")} srcdoc="${escapeHtml(await adaptHtml(site.asPage(r), site, { ...config, url: r.url, name: r.name || "page" }, inner + 1))}">`);
    } else out.push(`<${m[5]}${await attrs(tag, text)}>`);
    if ((tag === "html" || tag === "head") && head < out.length && !m[1]) head = out.length;
  }
  out.push(html.slice(at));
  const first = `<script src="${address("text/javascript", `(${boot})(${JSON.stringify({ ...config, names: site.names, files: site.pictures() })});\n//# sourceURL=foct-boot.js`)}"></script>`;
  // boot.js comes first, on the same line: after <head> or <html>, or after the doctype
  if (head > 0) out.splice(head, 0, first);
  else { const text = out.join(""), d = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(text), k = d ? d[0].length : 0; return text.slice(0, k) + first + text.slice(k); }
  return out.join("");
}

// ---------------------------------------------------------------- the server
const LIMIT = 20000;                                              // ms for one PHP request

class Php {
  constructor(site) { this.site = site; this.worker = null; this.n = 0; this.waiting = new Map(); this.ready = false; }

  start() {
    if (this.worker) return;
    this.worker = new Worker(new URL("./php-worker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (e) => { const w = this.waiting.get(e.data.id); this.waiting.delete(e.data.id); w?.(e.data); };
    this.worker.onerror = (e) => { for (const w of this.waiting.values()) w({ ok: false, error: e.message || "PHP could not start" }); this.waiting.clear(); this.stop(); };
    this.stored = [...this.site.written];
  }
  stop() { this.worker?.terminate(); this.worker = null; this.ready = false; }

  ask(m) {
    this.start();
    const id = ++this.n, stored = this.stored;
    this.stored = null;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.waiting.has(id)) return;
        this.stop();
        for (const w of this.waiting.values()) w({ ok: false, error: `Maximum execution time of ${LIMIT / 1000} seconds exceeded`, late: true });
        this.waiting.clear();
      }, this.ready ? LIMIT : LIMIT + 60000);
      this.waiting.set(id, (r) => { clearTimeout(timer); if (r.ok) this.ready = true; resolve(r); });
      this.worker.postMessage({ id, ...m, ...(stored ? { stored } : {}) });
    });
  }
}

export class Site {
  /** files(): Map name -> { name, data: text or bytes } of the project; on: { changed(list), log(entry), php(state) } */
  constructor({ files, on }) {
    Object.assign(this, { files, on });
    this.names = {};
    this.cookies = new Map();
    this.localStorage = {};
    this.sessionStorage = {};
    this.written = new Map();                                     // what PHP scripts made: path -> bytes
    this.php = new Php(this);
    this.base = HOST + "/";
  }

  url(to) { try { return new URL(to, this.base); } catch { return null; } }

  /** The file for an address or a name. Folders do not count: css/style.css is style.css. */
  find(to) {
    if (!to || /^(data|blob|javascript|mailto):/i.test(to)) return null;
    const u = this.url(to);
    if (!u || u.origin !== HOST) return null;
    const name = decodeURIComponent(u.pathname).split("/").pop(), all = this.all();
    return all.get(name) || [...all.values()].find((f) => f.name.toLowerCase() === name.toLowerCase()) || null;
  }

  all() {
    const all = new Map(Object.entries(PICTURES).map(([name, data]) => [name, { name, data, builtIn: true }]));
    for (const [path, data] of this.written) if (path.startsWith("/www/")) { const name = path.slice(5).split("/").pop(); all.set(name, { name, data }); }
    for (const [name, f] of this.files()) all.set(name, f);
    return all;
  }

  dataAddress(name) {
    const f = this.find(name);
    if (!f) return null;
    const type = typeOf(f.name);
    return typeof f.data === "string" ? address(type, f.data) : `data:${type};base64,${f.address64 ||= base64(f.data)}`;
  }

  /** For boot.js: the pictures and sounds that a script may name later. */
  pictures() {
    const out = {};
    let room = 6e6;
    for (const f of this.all().values()) if (/^(image|audio|video)\//.test(typeOf(f.name))) { const d = this.dataAddress(f.name); if ((room -= d.length) > 0) out[f.name.toLowerCase()] = d; }
    return out;
  }

  cookieText(all = false) { return [...this.cookies].filter(([, c]) => all || !c.http).map(([k, c]) => `${k}=${c.value}`).join("; "); }
  setCookie(text, fromServer = false) {
    const [first, ...rest] = text.split(";"), i = first.indexOf("="), k = first.slice(0, Math.max(0, i)).trim(), value = first.slice(i + 1).trim();
    const opt = Object.fromEntries(rest.map((r) => { const [a, ...b] = r.split("="); return [a.trim().toLowerCase(), b.join("=").trim()]; }));
    const gone = "max-age" in opt ? +opt["max-age"] <= 0 : opt.expires && Date.parse(opt.expires) < Date.now();
    if (gone) this.cookies.delete(k); else this.cookies.set(k, { value, http: fromServer && "httponly" in opt });
  }

  /** { url, method, type, body, headers } -> { status, text, headers, body, url, name }, after redirects. */
  async answer(q, hops = 0) {
    const u = new URL(q.url), t0 = performance.now(), method = q.method || "GET";
    let name = decodeURIComponent(u.pathname).split("/").pop();
    const all = this.all();
    if (!name) name = ["index.html", "index.htm", "index.php"].find((n) => all.has(n)) || "";
    const f = name ? all.get(name) || [...all.values()].find((x) => x.name.toLowerCase() === name.toLowerCase()) : null;
    const done = (r) => {
      const a = { url: u.href, name: f?.name || name, headers: [], text: { 200: "OK", 302: "Found", 404: "Not Found", 500: "Internal Server Error" }[r.status] || "", ...r };
      this.on.log({ method, url: u.pathname + u.search, status: a.status, ms: Math.round(performance.now() - t0), fields: q.fields });
      return a;
    };
    if (!f) return done({ status: 404, headers: [["Content-Type", "text/html"]], body: enc.encode(this.missing(name || "index.html", all)) });
    if (!/\.php\d?$/i.test(f.name)) return done({ status: 200, headers: [["Content-Type", typeOf(f.name) + (isText(typeOf(f.name)) ? "; charset=UTF-8" : "")]], body: typeof f.data === "string" ? enc.encode(f.data) : f.data });
    this.on.php("busy");
    const r = await this.php.ask({
      op: "run", files: this.phpFiles(),
      request: { uri: u.pathname + u.search, method, path: f.name, cookie: this.cookieText(true), type: q.type, body: q.body ? new Uint8Array(q.body) : null, agent: navigator.userAgent, referer: q.referer, headers: q.headers },
    });
    this.on.php(r.ok || r.late ? "ready" : "bad", r.error);
    if (!r.ok) return done({ status: 500, headers: [["Content-Type", "text/html"]], body: enc.encode(`<br />\n<b>Fatal error</b>:  ${escapeHtml(r.error)} in <b>${escapeHtml(f.name)}</b>${r.late ? "<br>Does a loop in it never end?" : ""}<br />`) });
    if (r.changes.length) this.keep(r.changes);
    for (const [k, v] of r.headers) if (/^set-cookie$/i.test(k)) this.setCookie(v, true);
    const to = r.headers.find(([k]) => /^location$/i.test(k))?.[1];
    if (to && hops < 10) {
      done({ status: r.status === 200 ? 302 : r.status, headers: r.headers, body: r.body });
      const next = new URL(to, u);
      if (next.origin !== HOST) return { status: 302, outside: next.href, url: u.href, name: f.name, headers: r.headers, body: r.body, text: "Found" };
      return this.answer({ url: next.href, method: /^30[78]$/.test(r.status) ? method : "GET", ...(/^30[78]$/.test(r.status) ? { type: q.type, body: q.body } : {}), referer: u.href }, hops + 1);
    }
    return done({ status: r.status, headers: r.headers, body: r.body, php: true });
  }

  /** The project for PHP. FoctPDO knows "mysql:"; a folder in include "inc/header.php" gets a copy. */
  phpFiles() {
    const list = [], all = this.files();
    for (const f of all.values()) list.push([f.name, /\.(php\d?|inc)$/i.test(f.name) && typeof f.data === "string" ? f.data.replace(/\bnew(\s+)\\?PDO(?=\s*\()/g, "new$1FoctPDO") : f.data]);
    const have = new Map(list);
    for (const [, text] of [...list]) {
      if (typeof text !== "string") continue;
      for (const m of text.matchAll(/\b(?:include|require)(?:_once)?\b[^;"']*["']\/?([\w./-]+\/)([\w.-]+)["']/g)) {
        const folder = m[1].replace(/^(\.\/)+/, "");
        if (folder && !folder.includes("..") && have.has(m[2]) && !have.has(folder + m[2])) { list.push([folder + m[2], have.get(m[2])]); have.set(folder + m[2], have.get(m[2])); }
      }
    }
    return list;
  }

  keep(changes) {
    const mine = this.files(), list = [];
    for (const [path, data] of changes) {
      const name = path.startsWith("/www/") ? path.slice(5) : null;
      if (name && mine.has(name)) { if (data) list.push([name, dec.decode(data)]); continue; }          // a script wrote into a tab's file
      if (data) this.written.set(path, data); else this.written.delete(path);
    }
    this.on.changed(list, changes);
  }

  async admin(op, fields = {}) {
    const body = enc.encode(new URLSearchParams(fields).toString());
    const r = await this.php.ask({ op: "admin", files: this.phpFiles(), request: { uri: `/admin.php?op=${op}`, method: op === "list" ? "GET" : "POST", type: "application/x-www-form-urlencoded", body } });
    if (!r.ok) throw new Error(r.error);
    if (r.changes.length) this.keep(r.changes);
    try { return JSON.parse(dec.decode(r.body)); } catch { throw new Error(dec.decode(r.body).replace(/<[^>]+>/g, "").trim() || "No answer"); }
  }

  missing(name, all) {
    const near = [...all.keys()].filter((n) => /\.(html?|php)$/i.test(n)).sort();
    return `<!doctype html><title>404 Not Found</title><body style="font-family:sans-serif;margin:2em"><h1>Not Found</h1><p>There is no <b>${escapeHtml(name)}</b> in this project.</p>`
      + (near.length ? `<p>These pages are there:</p><ul>${near.map((n) => `<li><a href="${escapeHtml(n)}">${escapeHtml(n)}</a></li>`).join("")}</ul>` : "<p>Make an <b>index.html</b> with +.</p>") + "<hr><i>FoCT Virtual Labs</i>";
  }

  /** What the frame shows for an answer: a page as it is, a picture, or the text of another file. */
  asPage(a) {
    const type = a.headers.find(([k]) => /^content-type$/i.test(k))?.[1] || "text/html", body = a.body || new Uint8Array();
    if (/text\/html/i.test(type)) return dec.decode(body);
    if (/^image\//.test(type)) return `<!doctype html><body style="margin:0;background:#222;display:grid;place-items:center;min-height:100vh"><img style="max-width:100%" src="data:${type.split(";")[0]};base64,${base64(body)}" alt="">`;
    return `<!doctype html><body style="margin:1em"><pre style="white-space:pre-wrap;font:14px/1.5 monospace">${escapeHtml(dec.decode(body))}</pre>`;
  }

  /** The frame's document for an answer. */
  async page(a, id, scroll = 0) {
    this.base = a.url;
    this.names = {};
    const html = this.asPage(a);
    return adaptHtml(html, this, { id, url: a.url, name: a.name, scroll, localStorage: this.localStorage, sessionStorage: this.sessionStorage, cookies: Object.fromEntries([...this.cookies].filter(([, c]) => !c.http).map(([k, c]) => [k, c.value])) });
  }
}
