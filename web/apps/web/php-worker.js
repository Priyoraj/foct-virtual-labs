// PHP 8.4 (WebAssembly build of the WordPress Playground project) as the web server of the Web Programming lab: the page
// sends the project's files and requests, and gets answers as from Apache with PHP. Sessions, cookies, uploads, files that a
// script writes, and databases work: SQLite, and MySQL's functions on top of it (mysql.php).
import { init } from "/runtimes/php/php.js";

const ROOT = "/www", DATABASES = "/var/lib/mysql", INI = "/internal/shared/php.ini", FIRST = "/internal/shared/mysql.php", ADMIN = "/internal/shared/admin.php";
const dec = new TextDecoder();
let php = null, started = null, out = [], err = [], heads = [];
let own = new Map();                                   // the project's files as they were written: path -> text or bytes
let known = new Map();                                 // files that scripts made: path -> size and time

function start() {
  return started ||= Promise.all(["mysql.php", "admin.php"].map((f) => fetch(new URL(f, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.text(); })))
    .then(([mysql, admin]) => new Promise((resolve, reject) => {
      const module = init("WORKER", {
        ENV: {}, noInitialRun: true, locateFile: (path) => path,
        onAbort: (e) => reject(new Error("PHP stopped: " + e)),
        onStdout: (b) => out.push(b.slice()), onStderr: (b) => err.push(b.slice()), onHeaders: (b) => heads.push(b.slice()),
        onRuntimeInitialized() {
          php = module;
          (async () => {
            const { FS } = php;
            for (const d of [ROOT, DATABASES, "/tmp/sessions", "/internal/shared"]) FS.mkdirTree(d);
            FS.writeFile(FIRST, mysql);
            FS.writeFile(ADMIN, admin);
            FS.writeFile(INI, [`auto_prepend_file=${FIRST}`, "memory_limit=256M", "error_reporting=E_ALL", "display_errors=1", "html_errors=1", "log_errors=0",
              "upload_max_filesize=32M", "post_max_size=33M", "session.save_path=/tmp/sessions", "date.timezone=Asia/Kolkata", "output_buffering=4096", "default_charset=UTF-8",
              "SMTP=localhost", "sendmail_path=/bin/true"].join("\n"));
            php.ccall("wasm_set_phpini_path", null, ["string"], [INI]);
            await php.ccall("php_wasm_init", null, [], [], { async: true });
            resolve();
          })().catch(reject);
        },
      });
    }));
}

const join = (parts) => { const all = new Uint8Array(parts.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of parts) { all.set(b, at); at += b.length; } return all; };
const same = (a, b) => a === b || (typeof a !== "string" && typeof b !== "string" && a && b && a.length === b.length && a.every((v, i) => v === b[i]));

/** Files into PHP's disk: Map path -> text or bytes. Those of the project that are gone are deleted. */
function put(files) {
  const { FS } = php;
  for (const [path, data] of files) {
    if (same(own.get(path), data)) continue;
    FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
    FS.writeFile(path, data);
  }
  for (const path of own.keys()) if (!files.has(path)) try { FS.unlink(path); } catch { /* a script did that */ }
  own = files;
}

function walk(folder, each) {
  const { FS } = php;
  for (const name of FS.readdir(folder)) {
    if (name === "." || name === "..") continue;
    const path = `${folder}/${name}`, stat = FS.stat(path);
    if (FS.isDir(stat.mode)) walk(path, each); else if (FS.isFile(stat.mode)) each(path, stat);
  }
}

/** What scripts made, changed or deleted since the last look: [[path, bytes or null]]. */
function changes() {
  const { FS } = php, now = new Map(), list = [];
  for (const folder of [ROOT, DATABASES]) {
    walk(folder, (path, stat) => {
      if (/-(journal|wal|shm)$/.test(path)) return;
      const mark = `${stat.size} ${+stat.mtime}`;
      if (own.has(path)) {                              // a script wrote into a file of the project: its tab gets the new text
        if (!same(own.get(path), typeof own.get(path) === "string" ? dec.decode(FS.readFile(path)) : FS.readFile(path))) { const data = FS.readFile(path); own.set(path, dec.decode(data)); list.push([path, data]); }
        return;
      }
      now.set(path, mark);
      if (known.get(path) !== mark && stat.size < 32 * 1024 * 1024) list.push([path, FS.readFile(path)]);
    });
  }
  for (const path of known.keys()) if (!now.has(path)) list.push([path, null]);
  known = now;
  return list;
}

const string = (name, value) => php.ccall(name, null, ["string"], [value]);

async function request({ uri, method, path, cookie, type, body, agent, referer, headers = {} }) {
  const file = path === ADMIN ? path : `${ROOT}/${path}`, name = path === ADMIN ? "/admin.php" : "/" + path;
  let memory = 0;
  out = []; err = []; heads = [];
  try { php.FS.chdir(file.slice(0, file.lastIndexOf("/"))); } catch { php.FS.chdir(ROOT); }
  string("wasm_set_request_uri", uri);
  string("wasm_set_query_string", uri.split("?").slice(1).join("?"));
  string("wasm_set_request_method", method);
  string("wasm_set_request_host", "localhost");
  php.ccall("wasm_set_request_port", null, ["number"], [80]);
  if (cookie) string("wasm_set_cookies", cookie);
  if (body && body.length) {
    if (type) string("wasm_set_content_type", type);
    memory = php.malloc(body.length + 1);
    php.HEAPU8.set(body, memory);
    php.HEAPU8[memory + body.length] = 0;
    php.ccall("wasm_set_request_body", null, ["number"], [memory]);
    php.ccall("wasm_set_content_length", null, ["number"], [body.length]);
  }
  const server = {
    DOCUMENT_ROOT: ROOT, SCRIPT_FILENAME: file, SCRIPT_NAME: name, PHP_SELF: name, SERVER_NAME: "localhost", SERVER_ADDR: "127.0.0.1", REMOTE_ADDR: "127.0.0.1", REMOTE_PORT: "50000",
    SERVER_SOFTWARE: "Apache/2.4 (FoCT Virtual Labs) PHP/8.4", SERVER_PROTOCOL: "HTTP/1.1", GATEWAY_INTERFACE: "CGI/1.1", REQUEST_SCHEME: "http", HTTPS: "", HTTP_HOST: "localhost", HTTP_USER_AGENT: agent || "",
    HTTP_ACCEPT_LANGUAGE: "en", ...(referer ? { HTTP_REFERER: referer } : {}), ...(type ? { CONTENT_TYPE: type } : {}),
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => ["HTTP_" + k.toUpperCase().replace(/-/g, "_"), v])),
  };
  for (const [k, v] of Object.entries(server)) php.ccall("wasm_add_SERVER_entry", null, ["string", "string"], [k, v]);
  string("wasm_set_path_translated", file);
  await php.ccall("wasm_sapi_handle_request", "number", [], [], { async: true });
  if (memory) php.free(memory);
  let head = { status: 200, headers: [] };
  try { head = JSON.parse(dec.decode(join(heads))); } catch { /* none sent */ }
  return {
    status: head.status || 200, body: join(out), errors: dec.decode(join(err)),
    headers: head.headers.filter((h) => h.includes(":")).map((h) => [h.slice(0, h.indexOf(":")).trim(), h.slice(h.indexOf(":") + 1).trim()]),
  };
}

let queue = Promise.resolve();
onmessage = (e) => { queue = queue.then(() => answer(e.data)); };

async function answer(m) {
  try {
    await start();
    if (m.stored) for (const [path, data] of m.stored) {                    // databases and files of the last visit
      php.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
      php.FS.writeFile(path, data);
    }
    if (m.stored) changes();
    if (m.op === "start") return postMessage({ id: m.id, ok: true });
    if (m.files) put(new Map(m.files.map(([name, data]) => [`${ROOT}/${name}`, data])));
    const r = await request({ ...m.request, path: m.op === "admin" ? ADMIN : m.request.path });
    postMessage({ id: m.id, ok: true, ...r, changes: changes() });
  } catch (x) {
    postMessage({ id: m.id, ok: false, error: String((x && x.message) || x) });
  }
}
