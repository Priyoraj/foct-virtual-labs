// The first script of every page that the Web Programming lab shows. site.js puts its text into the page, so it must not
// use anything from outside this function. The page runs in a sandboxed frame without an address of its own: links, forms,
// fetch() and location go to the lab (parent), which answers like a web server; storage, cookies and the console are
// played here.
export function boot(config) {
  const lab = window.parent, tell = (op, data, move) => lab.postMessage({ foct: config.id, op, ...data }, "*", move || []);
  document.currentScript?.remove();
  const { url, files, names } = config, here = new URL(url);
  const resolve = (u) => { try { return new URL(u, here); } catch { return null; } };
  const ours = (u) => u && u.origin === here.origin;
  const asset = (value) => {                                      // photo.png -> its data: address
    const u = value == null || /^(data|blob|https?|about|javascript):/i.test(value) ? null : resolve(value);
    return ours(u) ? files[decodeURIComponent(u.pathname).split("/").pop().toLowerCase()] || null : null;
  };

  // ---- what the program prints
  const show = (v, deep = 0, seen = []) => {
    if (typeof v === "string") return deep ? JSON.stringify(v) : v;
    if (typeof v === "function") return `ƒ ${v.name || "()"}`;
    if (typeof v === "bigint") return `${v}n`;
    if (typeof v !== "object" || v === null) return String(v);
    if (v instanceof Error) return v.stack && !deep ? clean(v.stack.includes(v.message) ? v.stack : `${v}\n${v.stack}`) : String(v);
    if (v instanceof Element) return `<${v.tagName.toLowerCase()}${v.id ? "#" + v.id : ""}${v.classList.length ? "." + [...v.classList].join(".") : ""}>`;
    if (v instanceof Node) return v.nodeName;
    if (v instanceof Date) return isNaN(v) ? "Invalid Date" : v.toString();
    if (v instanceof RegExp || v instanceof Boolean || v instanceof Number || v instanceof String) return String(v);
    if (seen.includes(v)) return "[Circular]";
    if (deep > 3) return Array.isArray(v) ? `Array(${v.length})` : "{…}";
    const next = [...seen, v], some = (list) => list.slice(0, 100).join(", ") + (list.length > 100 ? ", …" : "");
    if (v instanceof Map) return `Map(${v.size}) {${some([...v].map(([a, b]) => `${show(a, deep + 1, next)} => ${show(b, deep + 1, next)}`))}}`;
    if (v instanceof Set) return `Set(${v.size}) {${some([...v].map((a) => show(a, deep + 1, next)))}}`;
    if (Array.isArray(v) || ArrayBuffer.isView(v) || v instanceof NodeList || v instanceof HTMLCollection) {
      return `${Array.isArray(v) ? "" : v.constructor.name + " "}[${some(Array.from(v, (a) => show(a, deep + 1, next)))}]`;
    }
    const type = v.constructor && v.constructor !== Object ? v.constructor.name + " " : "";
    let keys = [];
    try { keys = Object.keys(v); } catch { /* another origin */ }
    return `${type}{${some(keys.map((k) => { let x; try { x = v[k]; } catch (e) { x = e; } return `${/^[\w$]+$/.test(k) ? k : JSON.stringify(k)}: ${show(x, deep + 1, next)}`; }))}}`;
  };
  const place = (file) => (!file || /^(about:srcdoc|null)/.test(file) ? config.name : names[file] || (file.startsWith("data:") ? "script" : file));
  const clean = (stack) => String(stack).split("\n").filter((l) => !/foct-boot\.js/.test(l)).map((l) => l.replace(/data:text\/javascript[^\s)]*?(?=:\d+:\d+)/g, place).replace(/about:srcdoc/g, config.name)).join("\n");
  const say = (kind, args) => {
    let text = "";
    if (typeof args[0] === "string" && /%[sdifoOc]/.test(args[0]) && args.length > 1) {
      const rest = args.slice(1);
      text = args[0].replace(/%([sdifoOc%])/g, (m, c) => (c === "%" ? "%" : !rest.length ? m : c === "c" ? (rest.shift(), "") : c === "d" || c === "i" ? parseInt(rest.shift(), 10) : c === "f" ? parseFloat(rest.shift()) : show(rest.shift())));
      args = rest;
    }
    tell("log", { kind, text: [text, ...args.map((a) => show(a))].filter((t, i) => i || t).join(" ") });
  };
  const timers = new Map(), counts = new Map();
  let indent = 0;
  const real = window.console, own = {
    log: (...a) => say("log", a), info: (...a) => say("info", a), debug: (...a) => say("log", a), warn: (...a) => say("warn", a), error: (...a) => say("error", a),
    dir: (a) => say("log", [show(a, 1)]), dirxml: (...a) => say("log", a), clear: () => tell("clear"), trace: (...a) => say("log", ["Trace:", ...a, "\n" + clean(new Error().stack)]),
    assert: (ok, ...a) => { if (!ok) say("error", ["Assertion failed:", ...a]); },
    count: (n = "default") => { counts.set(n, (counts.get(n) || 0) + 1); say("log", [`${n}: ${counts.get(n)}`]); }, countReset: (n = "default") => counts.delete(n),
    time: (n = "default") => timers.set(n, performance.now()), timeLog: (n = "default") => say("log", [`${n}: ${(performance.now() - timers.get(n)).toFixed(1)} ms`]),
    timeEnd: (n = "default") => { say("log", [`${n}: ${(performance.now() - timers.get(n)).toFixed(1)} ms`]); timers.delete(n); },
    group: (...a) => { say("log", ["▾", ...a]); indent++; }, groupCollapsed: (...a) => own.group(...a), groupEnd: () => { indent = Math.max(0, indent - 1); },
    table: (data) => {
      if (!data || typeof data !== "object") return say("log", [data]);
      const rows = Object.entries(data).map(([k, v]) => [k, v]), keys = [...new Set(rows.flatMap(([, v]) => (v && typeof v === "object" ? Object.keys(v) : ["Value"])))];
      tell("table", { head: ["(index)", ...keys], rows: rows.slice(0, 200).map(([k, v]) => [k, ...keys.map((c) => { const x = v && typeof v === "object" ? v[c] : c === "Value" ? v : undefined; return x === undefined ? "" : show(x, 1); })]) });
    },
  };
  for (const [name, fn] of Object.entries(own)) real[name] = fn;

  window.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t !== window) {
      const name = t.getAttribute?.("src") || t.getAttribute?.("href") || "";
      if (name && !name.startsWith("data:")) tell("log", { kind: "error", text: `Not found: ${name} (in <${t.tagName.toLowerCase()}>)` });
      return;
    }
    let [file, line, col] = [place(e.filename), e.lineno, e.colno];
    if (file === "foct-boot.js") {                                // thrown for the program (an endless loop): the line in it
      const f = [...String(e.error?.stack || "").matchAll(/([^\s(@]+):(\d+):(\d+)\)?$/gm)].find((m) => !m[1].endsWith("foct-boot.js"));
      [file, line, col] = f ? [place(f[1]), +f[2], +f[3]] : [config.name, 0, 0];
    }
    tell("error", { message: e.message || "Script error", file, line, col });
  }, true);
  window.addEventListener("unhandledrejection", (e) => tell("log", { kind: "error", text: "Uncaught (in promise) " + show(e.reason) }));

  // A loop without an end would freeze the browser: site.js puts foctLoop() into every loop
  let since = 0, turns = 0;
  window.foctLoop = () => {
    if (++turns & 1023) return;
    const now = Date.now();
    if (!since) { since = now; setTimeout(() => { since = 0; }, 0); } else if (now - since > 4000) {
      since = 0;
      throw new Error("Stopped: a loop ran for 4 seconds. Does it ever end?");
    }
  };

  // ---- localStorage, sessionStorage and cookies
  const storage = (kind) => {
    const data = new Map(Object.entries(config[kind] || {})), changed = () => tell("storage", { kind, data: Object.fromEntries(data) });
    const api = {
      getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null), setItem: (k, v) => { data.set(String(k), String(v)); changed(); },
      removeItem: (k) => { if (data.delete(String(k))) changed(); }, clear: () => { data.clear(); changed(); }, key: (n) => [...data.keys()][n] ?? null,
    };
    return new Proxy(Object.create(Storage.prototype), {
      get: (t, k) => (k === "length" ? data.size : k in api ? api[k] : typeof k === "string" && data.has(k) ? data.get(k) : k === Symbol.toStringTag ? "Storage" : undefined),
      set: (t, k, v) => { api.setItem(k, v); return true; }, deleteProperty: (t, k) => { api.removeItem(k); return true; }, has: (t, k) => data.has(k) || k in api,
      ownKeys: () => [...data.keys()], getOwnPropertyDescriptor: (t, k) => (data.has(k) ? { value: data.get(k), writable: true, enumerable: true, configurable: true } : undefined),
    });
  };
  for (const kind of ["localStorage", "sessionStorage"]) { const s = storage(kind); Object.defineProperty(window, kind, { configurable: true, get: () => s }); }
  const cookies = new Map(Object.entries(config.cookies || {}));
  Object.defineProperty(document, "cookie", {
    configurable: true, get: () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    set: (text) => {
      const [first, ...rest] = String(text).split(";"), i = first.indexOf("="), k = (i < 0 ? "" : first.slice(0, i)).trim(), v = first.slice(i + 1).trim();
      const opt = Object.fromEntries(rest.map((r) => { const [a, ...b] = r.split("="); return [a.trim().toLowerCase(), b.join("=").trim()]; }));
      if ("max-age" in opt ? +opt["max-age"] <= 0 : opt.expires && Date.parse(opt.expires) < Date.now()) cookies.delete(k); else cookies.set(k, v);
      tell("cookie", { text: String(text) });
    },
  });

  // ---- going to another page
  const go = (to, options = {}) => {
    const u = resolve(to);
    if (!u) return;
    if (/^(mailto|tel):$/.test(u.protocol)) return tell("log", { kind: "info", text: `(${u.href} would open the mail or phone program)` });
    if (u.protocol === "javascript:") return void (0, eval)(decodeURIComponent(u.href.slice(11)));
    if (ours(u) && u.pathname === here.pathname && u.search === here.search && u.hash && !options.method && !options.reload) return jump(u.hash);
    tell("go", { url: u.href, outside: !ours(u), ...options });
  };
  const jump = (hash) => {
    const id = decodeURIComponent(hash.slice(1)), el = id && (document.getElementById(id) || document.getElementsByName(id)[0]);
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
    if (here.hash !== hash) { here.hash = hash; window.dispatchEvent(new HashChangeEvent("hashchange")); tell("hash", { hash }); }
  };
  const loc = {
    assign: (u) => go(u, { reload: true }), replace: (u) => go(u, { replace: true, reload: true }), reload: () => tell("go", { url: here.href, reload: true, replace: true }), toString: () => here.href,
  };
  for (const part of ["href", "protocol", "host", "hostname", "port", "pathname", "search", "hash", "origin"]) {
    Object.defineProperty(loc, part, { enumerable: true, get: () => here[part], set: (v) => {
      if (part === "origin") return;
      if (part === "href") return go(v);
      if (part === "hash") return jump(String(v).startsWith("#") ? String(v) : "#" + v);
      const u = new URL(here.href);
      u[part] = v;
      go(u.href, { reload: true });
    } });
  }
  Object.defineProperty(window, "foctLocation", { get: () => loc, set: (v) => go(v) });          // site.js: location -> foctLocation
  for (const [name, by] of [["back", -1], ["forward", 1]]) History.prototype[name] = () => tell("history", { by });
  History.prototype.go = (by = 0) => (by ? tell("history", { by }) : loc.reload());
  window.open = (to) => { if (to) go(to, { fresh: true }); return null; };

  window.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href], area[href]");
    if (!a || e.defaultPrevented || e.button) return;
    const to = a.getAttribute("href").trim();
    if (/^javascript:/i.test(to)) return;
    e.preventDefault();
    go(to);
  });
  const formData = (form, by) => { try { return new FormData(form, by); } catch { return new FormData(form); } };
  const send = async (form, by) => {
    const attr = (n) => by?.getAttribute?.("form" + n) || form.getAttribute(n);
    const method = (attr("method") || "get").toUpperCase(), data = formData(form, by), u = resolve(attr("action") || here.pathname + (method === "POST" ? here.search : ""));
    if (!u) return;
    if (method === "DIALOG") return form.closest("dialog")?.close(by?.value);
    if (method !== "POST") {
      u.search = new URLSearchParams([...data].map(([k, v]) => [k, typeof v === "string" ? v : v.name])).toString();
      return go(u.href, { reload: true });
    }
    const multi = /multipart/i.test(attr("enctype") || "");
    const r = new Response(multi ? data : new URLSearchParams([...data].map(([k, v]) => [k, typeof v === "string" ? v : v.name])));
    const type = r.headers.get("content-type"), body = await r.arrayBuffer();
    tell("go", { url: u.href, outside: !ours(u), method, type, body, fields: [...data].map(([k, v]) => [k, typeof v === "string" ? v : `(file) ${v.name}, ${v.size} bytes`]) }, [body]);
  };
  window.addEventListener("submit", (e) => { if (e.defaultPrevented) return; e.preventDefault(); send(e.target, e.submitter); });
  HTMLFormElement.prototype.submit = function () { send(this); };

  // ---- fetch and XMLHttpRequest
  let asked = 0;
  const waiting = new Map();
  const request = (q, move) => new Promise((ok) => { waiting.set(++asked, ok); tell("request", { n: asked, ...q }, move); });
  const realFetch = window.fetch.bind(window), RealXhr = window.XMLHttpRequest;
  window.fetch = async (input, init) => {
    const u = resolve(input instanceof Request ? input.url : input);
    if (!ours(u) && !(input instanceof Request)) return realFetch(input, init);
    const r = input instanceof Request ? new Request(input, init) : new Request("http://localhost/", { ...init, mode: "cors" });
    const body = /^(GET|HEAD)$/.test(r.method) ? null : await r.arrayBuffer();
    const a = await request({ url: u.href, method: r.method, type: r.headers.get("content-type"), body }, body ? [body] : []);
    const res = new Response(/^(204|304)$/.test(a.status) ? null : a.body, { status: a.status, statusText: a.text, headers: a.headers });
    Object.defineProperty(res, "url", { value: a.url || u.href });
    return res;
  };
  class Xhr extends EventTarget {
    constructor() { super(); Object.assign(this, { readyState: 0, status: 0, statusText: "", responseText: "", response: "", responseType: "", responseURL: "", timeout: 0, withCredentials: false, upload: new EventTarget(), head: {}, answer: null }); }
    open(method, to, async = true) { this.q = { method: String(method).toUpperCase(), url: resolve(to) }; if (!async) say("warn", ["XMLHttpRequest: open(…, false) waits for the answer; browsers advise against it, and it runs asynchronously here."]); this.state(1); }
    setRequestHeader(k, v) { this.head[k.toLowerCase()] = v; }
    getResponseHeader(k) { return this.answer ? new Headers(this.answer.headers).get(k) : null; }
    getAllResponseHeaders() { return this.answer ? [...new Headers(this.answer.headers)].map(([k, v]) => `${k}: ${v}\r\n`).join("") : ""; }
    overrideMimeType() {}
    abort() { this.gone = true; this.fire("abort"); }
    state(n) { this.readyState = n; this.fire("readystatechange"); }
    fire(type) { const e = new ProgressEvent(type); this["on" + type]?.(e); this.dispatchEvent(e); }
    async send(data) {
      try {
        const body = data == null || this.q.method === "GET" ? null : new Response(data instanceof Document ? new XMLSerializer().serializeToString(data) : data);
        const type = this.head["content-type"] || body?.headers.get("content-type"), bytes = body ? await body.arrayBuffer() : null;
        const a = ours(this.q.url) ? await request({ url: this.q.url.href, method: this.q.method, type, body: bytes }, bytes ? [bytes] : [])
          : await realFetch(this.q.url.href, { method: this.q.method, headers: this.head, body: bytes }).then(async (r) => ({ status: r.status, text: r.statusText, headers: [...r.headers], body: await r.arrayBuffer(), url: r.url }));
        if (this.gone) return;
        this.answer = a;
        Object.assign(this, { status: a.status, statusText: a.text, responseURL: a.url || this.q.url.href });
        this.state(2);
        const text = new TextDecoder().decode(a.body), t = this.responseType;
        if (!t || t === "text") this.responseText = text;
        try {
          this.response = t === "json" ? JSON.parse(text) : t === "arraybuffer" ? a.body : t === "blob" ? new Blob([a.body]) : t === "document" ? new DOMParser().parseFromString(text, "text/html") : text;
        } catch { this.response = null; }
        const kind = new Headers(a.headers).get("content-type") || "";
        this.responseXML = /xml/.test(kind) ? new DOMParser().parseFromString(text, "text/xml") : null;
        this.state(3);
        this.state(4);
        this.fire("load");
      } catch (e) {
        this.state(4);
        this.fire("error");
        say("error", ["XMLHttpRequest failed: " + e.message]);
      }
      this.fire("loadend");
    }
  }
  Object.assign(Xhr, { UNSENT: 0, OPENED: 1, HEADERS_RECEIVED: 2, LOADING: 3, DONE: 4 });
  Object.assign(Xhr.prototype, { UNSENT: 0, OPENED: 1, HEADERS_RECEIVED: 2, LOADING: 3, DONE: 4 });
  window.XMLHttpRequest = Xhr;
  void RealXhr;

  // ---- pictures and other files that a script names: img.src = "photo2.png"
  for (const [type, attr] of [[HTMLImageElement, "src"], [HTMLSourceElement, "src"], [HTMLMediaElement, "src"], [HTMLVideoElement, "poster"], [HTMLScriptElement, "src"], [HTMLLinkElement, "href"], [HTMLInputElement, "src"], [HTMLEmbedElement, "src"]]) {
    const d = Object.getOwnPropertyDescriptor(type.prototype, attr);
    if (!d) continue;
    Object.defineProperty(type.prototype, attr, { ...d, get() { return this["foct-" + attr] || d.get.call(this); }, set(v) {
      const data = asset(v);
      this["foct-" + attr] = data ? resolve(v).href : "";
      d.set.call(this, data || v);
    } });
  }
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    return setAttribute.call(this, name, (/^(src|poster)$/i.test(name) || (name === "href" && this instanceof HTMLLinkElement)) && asset(value) || value);
  };
  const inCss = (text) => text.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, name) => { const d = asset(name.trim()); return d ? `url("${d}")` : all; });
  new MutationObserver((list) => {
    for (const m of list) for (const el of m.type === "attributes" ? [m.target] : [...m.addedNodes].flatMap((n) => (n.querySelectorAll ? [n, ...n.querySelectorAll("[src], [style], link[href]")] : []))) {
      for (const attr of ["src", "poster"]) { const d = el.getAttribute(attr) && asset(el.getAttribute(attr)); if (d) setAttribute.call(el, attr, d); }
      const css = el.getAttribute("style");
      if (css && css.includes("url(") && inCss(css) !== css) setAttribute.call(el, "style", inCss(css));
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "poster", "style"] });

  // ---- with the lab
  window.addEventListener("message", (e) => {
    if (e.source !== lab || !e.data || e.data.foct !== config.id) return;
    const m = e.data;
    e.stopImmediatePropagation();
    if (m.op === "answer") { waiting.get(m.n)?.(m); waiting.delete(m.n); }
    if (m.op === "eval") {
      try { tell("log", { kind: "result", text: show((0, eval)(m.code), 1) }); } catch (x) { tell("log", { kind: "error", text: `Uncaught ${x}` }); }
    }
  });
  window.addEventListener("DOMContentLoaded", () => {
    tell("title", { title: document.title });
    if (document.head) new MutationObserver(() => tell("title", { title: document.title })).observe(document.head, { subtree: true, childList: true, characterData: true });
    for (const m of document.querySelectorAll("meta[data-refresh]")) {
      const r = /^\s*(\d*\.?\d*)\s*[;,]?\s*(?:url\s*=\s*)?["']?([^"']*)/i.exec(m.getAttribute("content") || "");
      if (r) setTimeout(() => (r[2] ? go(r[2], { reload: true }) : loc.reload()), 1000 * (+r[1] || 0));
    }
  });
  window.addEventListener("load", () => { tell("load"); if (here.hash) jump(here.hash); else if (config.scroll) window.scrollTo(0, config.scroll); });
  let told = 0;
  window.addEventListener("scroll", () => { clearTimeout(told); told = setTimeout(() => tell("scroll", { y: window.scrollY }), 150); }, { passive: true });
  window.addEventListener("keydown", (e) => {                     // the lab's own keys work in the page as well
    if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) { e.preventDefault(); tell("run"); }
  });
}
