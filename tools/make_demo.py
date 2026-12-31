#!/usr/bin/env python3
"""Build the online version of FoCT Virtual Labs: a copy of the labs that work without the lab
server, ready for a static web host such as GitHub Pages.

    python tools/make_demo.py --setup --base /foct-virtual-labs/ --out _site

--setup first runs tools/setup.py for the runtimes the online version needs (about 1.4 GB of downloads,
cached in ./.downloads). --base is the path the site is published at: the labs ask the server
for "/apps/...", "/runtimes/..." and so on, so the copy gets that prefix.

Exam mode is left out: it needs the lab server. Full Java 21 needs a cross-origin isolated page,
which tools/demo/isolate.js sees to. Four parts are made smaller, to stay under GitHub Pages' 1 GB:
- the files of the Linux machines (OS, System Software and Linux Labs) are stored as zstd, well
  under half their size; the emulator, v86, unpacks them itself;
- the biggest program files (of the C compiler, Java, R, Octave, PHP, Solidity, Office, the Packet Analyzer and others)
  are stored as gzip (PACKED), and the browser unpacks them;
- Python comes without its packages' test suites and without SKIPPED_PACKAGES;
- draw.io comes without its source code, which it does not use.
R comes without packages: when a program needs one, the browser gets it from R's public server for browsers.

The lab itself (./web) is not changed. Besides Python this needs the zstd program (GitHub's
Ubuntu machines have it) or the tar that comes with Windows 11.
"""
import argparse
import base64
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from setup import PYODIDE_VERSION, R_PACKAGES_URL

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
REPO = "https://github.com/Priyoraj/foct-virtual-labs"
LIMIT = 1024 * 2**20           # GitHub Pages publishes sites of up to 1 GB: 1,024 MB, as GitHub's own tools count
LITTLE = 40 * 2**20            # with less room than this left, the build warns
MARKER = ".foct-demo"          # marks a build folder of the online version, so --out never deletes anything else

SETUP_STEPS = ["monaco", "clang", "teavm", "javabox", "pyodide", "pywheels", "jupyterlite", "webr", "sql", "mongo",
               "lexyacc", "viz", "wiregasm", "oslab", "linuxlab", "dos8086", "iot", "spice", "circuit", "office",
               "drawio", "h2", "php", "weblibs", "iverilog", "swipl", "octave", "octavepkg", "octavelite", "git", "solidity", "asm"]
# Folders, and for Java a file: its folder is there without the runtime too, with FoCT's own part
NEEDED = ["vendor/monaco", "runtimes/clang", "runtimes/teavm", "runtimes/javabox/javabox-direct.wasm",
          "runtimes/pyodide", "runtimes/pywheels", "runtimes/webr", "runtimes/sql", "runtimes/mongo",
          "runtimes/lexyacc", "runtimes/viz", "runtimes/wiregasm", "runtimes/oslab", "runtimes/linuxlab",
          "runtimes/dos", "runtimes/iot", "runtimes/spice", "runtimes/h2", "runtimes/php", "runtimes/weblibs",
          "runtimes/iverilog", "runtimes/swipl", "runtimes/octave", "runtimes/octavepkg", "runtimes/octavelite",
          "runtimes/git", "runtimes/solidity", "runtimes/asm", "apps/notebook", "apps/circuit", "apps/office", "apps/drawio"]
DRAWIO = "apps/drawio/"
LEFT_OUT = {"foct-lab-ca.crt",
            # draw.io's source code: the app has it all in app.min.js and asks for these only with ?dev=1 ...
            DRAWIO + "js/diagramly", DRAWIO + "js/grapheditor", DRAWIO + "mxgraph/src", DRAWIO + "mxgraph/mxClient.js",
            # ... and what shows diagrams in other programs. viewer-static.min.js stays: diagrams saved as web pages use it
            DRAWIO + "js/integrate.min.js", DRAWIO + "js/viewer.min.js",
            # R's packages (see r_packages), and its messages in other languages: the lab's R speaks English
            "runtimes/rpackages", "runtimes/webr/vfs/usr/lib/R/library/translations.data.gz"}
LINUX = ["runtimes/oslab/linux", "runtimes/linuxlab/linux"]
KERNEL = "apps/notebook/extensions/@jupyterlite/pyodide-kernel-extension/static"
TEXT = {".html", ".js", ".mjs", ".css", ".json"}

# Python packages that stay out of the online version, and those that need one of them: a browser cannot connect to a PostgreSQL
# server, and no package needs libgdal
SKIPPED_PACKAGES = {"psycopg-c", "libgdal"}
# The licence of rateslib does not allow others to publish it. So the online version has no copy: when a program imports it, the
# browser gets it from Pyodide's own server, where the author of rateslib looks after it
FROM_PYODIDE = {"rateslib"}

# Big files stored as gzip: what loads each of them, and the changes there. Visitors download no more than before, for
# GitHub Pages packs what it sends anyway.
CLANG, JAVA = "runtimes/clang/", "runtimes/javabox/"
OFFICE, PACKETS, R = "apps/office/wasm/x2t/", "runtimes/wiregasm/", "runtimes/webr/"
PHP, SOLIDITY, ASM, OCTAVE, RUNNERS = "runtimes/php/", "runtimes/solidity/", "runtimes/asm/", "runtimes/octave", "apps/code/runners/"
PACKED = [(CLANG + "llvm.core.wasm", CLANG + "bundle.js", {
               'new URL("./llvm.core.wasm", import.meta.url))':
               'new URL("./llvm.core.wasm.gz", import.meta.url)).then(unpacked)'}),
          (CLANG + "llvm-resources.tar", CLANG + "bundle.js", {
               'new URL("./llvm-resources.tar", import.meta.url))':
               'new URL("./llvm-resources.tar.gz", import.meta.url)).then(unpacked)'}),
          (JAVA + "javabox-direct.data", JAVA + "javabox-direct.mjs", {
               "await fetch(packageName)": 'await fetch(packageName+".gz").then(unpacked)'}),
          # These two have a second place: when the download breaks off, they try once more
          (OFFICE + "x2t.wasm", OFFICE + "x2t.js", {
               "fetch(binaryFile, fetchOptions).then((response) => {\n      //":
               "fetch(binaryFile + '.gz', fetchOptions).then(unpacked).then((response) => {\n      //",
               "fetch(binaryFile, fetchOptions).then((response) => {\n        if":
               "fetch(binaryFile + '.gz', fetchOptions).then(unpacked).then((response) => {\n        if"}),
          (PACKETS + "wiregasm.wasm", PACKETS + "wiregasm.mjs", {
               "fetch(binaryFile, { credentials: 'same-origin' })": "fetch(binaryFile + '.gz').then(unpacked)",
               "await readAsync(binaryFile)":
               "await fetch(binaryFile + '.gz').then(unpacked).then((r) => r.arrayBuffer())"}),
          (R + "R.wasm", R + "R.js", {
               'fetch(binaryFile,{credentials:"same-origin"})': 'fetch(binaryFile+".gz").then(unpacked)',
               "await readAsync(binaryFile)":
               'await fetch(binaryFile+".gz").then(unpacked).then((r)=>r.arrayBuffer())'}),
          (PHP + "8_4_29/php_8_4.wasm", PHP + "php.js", {
               "var response = fetch(binaryFile, {\n\t\t\t\t\tcredentials: 'same-origin',\n\t\t\t\t});":
               "var response = fetch(binaryFile + '.gz').then(unpacked);",
               "await readAsync(binaryFile)": "await fetch(binaryFile + '.gz').then(unpacked).then((r) => r.arrayBuffer())"}),
          (SOLIDITY + "soljson.js", "apps/chain/solc-worker.js", {
               'await fetch(new URL("/runtimes/solidity/soljson.js", self.location.href));':
               'await fetch(new URL("/runtimes/solidity/soljson.js.gz", self.location.href)).then(unpacked);'}),
          (SOLIDITY + "openzeppelin.json", "apps/chain/chain.js", {
               'fetch("/runtimes/solidity/openzeppelin.json")': 'fetch("/runtimes/solidity/openzeppelin.json.gz").then(unpacked)'}),
          (ASM + "mips.mjs", "apps/asm/machine.js", {
               "import(ARCHS[arch].file)":
               'fetch(ARCHS[arch].file + ".gz").then(unpacked).then((r) => r.text())'
               '.then((t) => import(URL.createObjectURL(new Blob([t], { type: "text/javascript" }))))'}),
          (ASM + "riscv.mjs", "apps/asm/machine.js", {}),
          ("runtimes/swipl/swipl-web.wasm", RUNNERS + "prolog-worker.js", {
               "const read = async (name) => { const r = await fetch(AT + name);":
               "const read = async (name) => { const r = await (/\\.(wasm|data)$/.test(name) ? fetch(`${AT}${name}.gz`).then(unpacked) : fetch(AT + name));"}),
          ("runtimes/swipl/swipl-web.data", RUNNERS + "prolog-worker.js", {}),
          *((f"runtimes/iverilog/wasm/{n}.wasm", RUNNERS + "verilog-worker.js", {
               "const r = await fetch(at(f));": 'const r = await (f.endsWith(".wasm") ? fetch(at(f) + ".gz").then(unpacked) : fetch(at(f)));'}
             if n == "ivl" else {}) for n in ("ivl", "vvp", "ivlpp")),
          # Octave, both versions; and its packages, which it needs at once: see tools/demo/gunzip.js
          (OCTAVE + "/octave.wasm", RUNNERS + "octave-worker.js", {
               "const get = async (url, as) => { const r = await fetch(url);":
               "const get = async (url, as) => { const r = await (/\\.(wasm|data|oct)$/.test(url) ? fetch(`${url}.gz`).then(unpacked) : fetch(url));",
               'read(`${name}.data`, "arraybuffer")': 'gunzip(new Uint8Array(read(`${name}.data.gz`, "arraybuffer")))'}),
          *((OCTAVE + n, RUNNERS + "octave-worker.js", {}) for n in ("/octave.data", "/toolkit.oct", "lite/octave.wasm", "lite/octave.data", "lite/more.data"))]
UNPACKED = """
// FoCT Virtual Labs online version: this file is stored as gzip
function unpacked(r) {
  return !r.ok ? r : new Response(r.body.pipeThrough(new DecompressionStream("gzip")),
    { headers: { "Content-Type": "application/wasm" } });
}
"""

# Addresses from the server's root, inside FoCT's own files. In the third-party apps only the addresses setup.py put
# there count: their own "/index.html" is part of longer ones.
HREF = re.compile(r'href="(/[^"]*)"')
ROOTED = re.compile(r"""(?<=["'`(])/(?=(?:assets|apps|runtimes|vendor)(?:/|["'`])|(?:help|index)\.html\b)""")
LEFTOVER = re.compile(r"""["'`(]/(?:(?:assets|apps|runtimes|vendor)(?:/|["'`])|(?:help|index)\.html\b)|href=["']/["']""")
THIRD_PARTY = ("apps/notebook/", "apps/circuit/", "apps/office/")
THIRD_PARTY_ROOTED = re.compile(r"""(?<=["'`(])/(?=(?:assets|apps|runtimes|vendor)/)""")
THIRD_PARTY_LEFTOVER = re.compile(r"""["'`(]/(?:assets|apps|runtimes|vendor)/|href=["']/["']""")


def log(msg):
    print(msg, flush=True)


def fail(msg):
    sys.exit("make_demo: " + msg)


def server_pages(repo):
    """Server-only links in the help page, and where they point in the online version."""
    return {
        "/source/setup.py": repo + "/blob/main/tools/setup.py",
        "/foct-lab-ca.crt": repo + "#secure-mode-recommended",
        "/__status": repo + "#install-and-start",
        "/exam-helper.vbs": repo + "#exam-helper-for-windows-pcs",
    }


def fresh_out(out):
    if out == ROOT or out == WEB or out in ROOT.parents or out in WEB.parents or WEB in out.parents:
        fail(f"--out {out} would overwrite the lab; choose a new folder such as _site")
    if out.exists():
        if not out.is_dir() or (any(out.iterdir()) and not (out / MARKER).is_file()):
            fail(f"--out {out} exists and is not an earlier build of the online version; choose a new folder")
        shutil.rmtree(out)


def copy_site(out):
    def ignore(folder, names):
        rel, have = Path(folder).relative_to(WEB), set(names)
        return {n for n in names if n.startswith(".") or (rel / n).as_posix() in LEFT_OUT
                or n.endswith((".gz", ".br")) and n[:-3] in have}       # the server's compressed copies, not initramfs.gz
    shutil.copytree(WEB, out, ignore=ignore)
    (out / MARKER).write_text("FoCT Virtual Labs online version build\n", encoding="utf-8")


def trim_python(out):
    """Pyodide without what the online version does not offer: files its package list does not name (no lab can load them), the
    packages' test suites, SKIPPED_PACKAGES and what needs them, and the files of FROM_PYODIDE. Returns how many
    packages are left."""
    folder = out / "runtimes" / "pyodide"
    lock_file = folder / "pyodide-lock.json"
    lock = json.loads(lock_file.read_text(encoding="utf-8"))

    def norm(name):
        return re.sub(r"[-_.]+", "-", name).lower()
    packages = {norm(p["name"]): p for p in lock["packages"].values()}
    gone = {n for n in packages if n in SKIPPED_PACKAGES or re.search(r"(^|-)tests?$", n)}
    while True:
        more = {n for n, p in packages.items() if n not in gone and any(norm(d) in gone for d in p.get("depends", []))}
        if not more:
            break
        gone |= more
    lock["packages"] = {k: p for k, p in lock["packages"].items() if norm(p["name"]) not in gone}
    for p in lock["packages"].values():
        if norm(p["name"]) in FROM_PYODIDE:
            p["file_name"] = f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/{p['file_name']}"
    lock_file.write_text(json.dumps(lock), encoding="utf-8")
    keep = {p["file_name"] for p in lock["packages"].values()} | {"python_stdlib.zip"}
    dropped = [p for p in folder.iterdir() if p.suffix in (".whl", ".metadata", ".zip", ".exe") and p.name not in keep]
    size = sum(p.stat().st_size for p in dropped)
    for p in dropped:
        p.unlink()
    log(f"  Python: {len(lock['packages'])} of {len(packages)} packages, {size / 2**20:.0f} MB left out")
    return len(lock["packages"])


def r_packages(out):
    """R's packages stay on R's public server for browsers. Their list here says no more than that: see r-packages.js."""
    folder = out / "runtimes" / "rpackages"
    folder.mkdir()
    (folder / "list.json").write_text(json.dumps({"from": R_PACKAGES_URL}), encoding="utf-8")


def zstd(files):
    """Writes each file as zstd beside it, as name.zst."""
    windows_tar = Path(os.environ.get("SystemRoot", "C:/Windows")) / "System32" / "tar.exe"
    if shutil.which("zstd"):
        def pack(some):
            subprocess.run(["zstd", "-19", "-q", "-f", *map(str, some)], check=True)
    elif windows_tar.is_file():
        def pack(some):
            for p in some:
                subprocess.run([str(windows_tar), "-c", "-f", p.name + ".zst", "--format", "raw", "--zstd",
                                "--options", "zstd:compression-level=19", p.name], cwd=p.parent, check=True)
    else:
        fail("the Linux machines' files are stored as zstd: install the zstd program first")
    files = sorted(files, key=lambda p: -p.stat().st_size)
    n = 8 * (os.cpu_count() or 1)
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        list(pool.map(pack, [files[i::n] for i in range(n) if files[i::n]]))


def pack_linux(linux):
    """A Linux machine's files as zstd. Its list, fs.json, names each file in flat/, and v86 unpacks a .zst by itself."""
    flat, listing, version = linux / "flat", linux / "fs.json", linux / "version.txt"
    before = sum(p.stat().st_size for p in flat.iterdir())
    zstd([p for p in flat.iterdir() if p.stat().st_size > 512])
    packed = set()
    for small in list(flat.glob("*.zst")):
        plain = small.with_suffix("")
        if small.stat().st_size < plain.stat().st_size:
            packed.add(plain.name)
            plain.unlink()
        else:
            small.unlink()

    def rename(nodes):                       # a node: name, size, time, mode, user, group, then what it holds
        for node in nodes:
            if isinstance(node[6], list):
                rename(node[6])
            elif node[3] & 0o170000 == 0o100000 and node[6] in packed:
                node[6] += ".zst"
    fs = json.loads(listing.read_text(encoding="utf-8"))
    if fs["version"] != 3:
        fail(f"{linux.relative_to(linux.parents[2])}: v86's file list has a new format")
    rename(fs["fsroot"])
    text = json.dumps(fs, separators=(",", ":"))
    listing.write_text(text, encoding="utf-8")
    # The labs keep a started Linux in the browser, by version, and it remembers its files' names: a version of its own
    stamp = version.read_text(encoding="utf-8").strip() + text
    version.write_text(hashlib.sha256(stamp.encode("utf-8")).hexdigest()[:16], encoding="utf-8")
    after = sum(p.stat().st_size for p in flat.iterdir())
    log(f"  {linux.parent.name}: {len(packed)} files packed, {before / 2**20:.0f} MB -> {after / 2**20:.0f} MB")


def pack_big(out):
    """The files of PACKED as gzip, and their loaders changed to match."""
    def pack(name):
        plain = out / name
        data = plain.read_bytes()
        small = gzip.compress(data, 9, mtime=0)
        plain.with_name(plain.name + ".gz").write_bytes(small)
        plain.unlink()
        return len(data), len(small)
    bundles = [(p.relative_to(out).as_posix(), RUNNERS + "octave-worker.js", {}) for p in sorted((out / (OCTAVE + "pkg")).glob("*.data"))]
    everything = PACKED + bundles
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        sizes = list(pool.map(pack, [name for name, *_ in everything]))
    for loader in dict.fromkeys(by for _, by, _ in everything):
        text, saved = (out / loader).read_bytes().decode("utf-8").replace("\r\n", "\n"), 0
        for (name, by, changes), (before, after) in zip(everything, sizes):
            if by != loader:
                continue
            for old, new in changes.items():
                if text.count(old) != 1:
                    fail(f"{loader}: did not find once what loads {name}")
                text = text.replace(old, new)
            saved += before - after
        if loader.startswith(CLANG):                    # it counts the bytes that arrive, to show its progress
            text, n = re.subn(r"\bvar totalSize = (\d+);", lambda m: f"var totalSize = {int(m[1]) - saved};", text)
            if n != 1:
                fail(f"{loader}: did not find the size of all its files once")
        if "gunzip(" in text:
            text += (ROOT / "tools" / "demo" / "gunzip.js").read_text(encoding="utf-8")
        (out / loader).write_bytes((text + UNPACKED).encode("utf-8"))
    before, after = (sum(s) / 2**20 for s in zip(*sizes))
    log(f"  biggest program files: {len(everything)} files packed, {before:.0f} MB -> {after:.0f} MB")


def own_files(out):
    """FoCT's own pages and scripts, and those of the third-party apps. Not the runtimes, under runtimes/ and vendor/,
    and not draw.io, which has relative addresses only."""
    for p in sorted(out.rglob("*")):
        rel = p.relative_to(out).as_posix()
        if p.is_file() and p.suffix in TEXT and not rel.startswith(("runtimes/", "vendor/", DRAWIO)):
            yield p


def rewrite(text, base, repo, third_party=False):
    pages = server_pages(repo)

    def href(m):
        target = m.group(1)
        if target == "/":
            return f'href="{base}"'
        return f'href="{pages[target]}"' if target in pages else m.group(0)
    text = HREF.sub(href, text)
    return (THIRD_PARTY_ROOTED if third_party else ROOTED).sub(base, text)


def patch_notebook(out, base):
    """The hints setup.py adds to the notebook's kernel (KERNEL_HINTS) are base64 there, so rewrite() cannot see the
    address they use. And Jupyter clears away old service workers, all that the site has: now only those of its own
    pages, not isolate.js."""
    found = cleared = 0

    def recode(m):
        nonlocal found
        code, n = ROOTED.subn(base, base64.b64decode(m.group(1)).decode("utf-8"))
        found += n
        return "b64decode('" + base64.b64encode(code.encode("utf-8")).decode("ascii") + "')"
    for p in [*(out / KERNEL).glob("*.js"), *(out / "apps" / "notebook" / "build").glob("*.js")]:
        text = p.read_bytes().decode("utf-8")
        new = re.sub(r"b64decode\('([A-Za-z0-9+/=]{200,})'\)", recode, text)
        new, n = re.subn(r"\b(\w+)\.map\((\w+)=>\2\.unregister\(\)\)",
                         r"\1.filter(\2=>location.href.startsWith(\2.scope)).map(\2=>\2.unregister())", new)
        cleared += n
        if new != text:
            p.write_bytes(new.encode("utf-8"))
    if not found:
        fail("the notebook kernel's hints were not found in " + KERNEL)
    if not cleared:
        fail("apps/notebook: did not find where Jupyter clears away service workers")


# What is different in the online version, by file: what is there once, and what takes its place.
CHANGES = {
    # Questions that only a lab server answers. In the online version each would be a "404" in the browser's error list, and then
    # the labs go on as if there was no such server: they now do that at once.
    "assets/js/foct.js": [("""export async function teacherExamples(lab) {
  if (examOn()) return [];
""", """export async function teacherExamples(lab) {
  return [];          // the online version has no lab server
"""),
                         # "Clear lab data" keeps isolate.js: it has no data, and open code labs need it
                         ("    for (const r of regs || []) await r.unregister();\n",
                          "    for (const r of regs || []) {\n"
                          "      if (!r.active?.scriptURL.endsWith('/isolate.js')) await r.unregister();\n"
                          "    }\n")],
    "apps/iot/cloud.js": [("""          const r = await fetch(BASE + "/status", { cache: "no-store" });
          this.info = r.ok ? await r.json() : null;
          this.mode = r.ok && this.info && this.info.ok ? "server" : "local";
""", """          this.mode = "local";          // the online version has no lab server
""")],
    "help.html": [("its setup script</a>, served by this lab server.", "its setup script</a>.")],
    # Full Java 21 (isolate.js)
    "apps/code/index.html": [('<meta charset="utf-8">\n',
                              '<meta charset="utf-8">\n<script src="../../isolate.js"></script>\n')],
    "apps/code/ide.js": [("<b>Basic Java mode</b> (plain HTTP): ", "<b>Basic Java mode</b>: "),
                         ("Open the lab in secure mode (HTTPS) for full Java 21.",
                          "Full Java 21 needs a computer with an up-to-date browser.")],
    "apps/code/runners/java-run-worker.js": [("Open the lab over HTTPS (secure mode) to use the full Java 21 runtime.",
                                              "Full Java 21, on a computer with an up-to-date browser, can.")],
    "apps/code/runners/java-worker.js": [("open the lab over HTTPS (Help > Secure mode).",
                                          "it needs a computer with an up-to-date browser.")],
}


def patch_home(page, base, repo):
    """The start page: says that this is the online version, and which Java it runs."""
    def sub(old, new):
        nonlocal page
        if page.count(old) != 1:
            fail(f"index.html: expected {old[:70]!r} once, found it {page.count(old)} times")
        page = page.replace(old, new)

    sub("<title>FoCT Virtual Labs</title>", "<title>FoCT Virtual Labs: online version</title>")
    sub("</style>",
        "  .demo-note { background: var(--gold-100); border-bottom: 1px solid var(--gold-600); }\n"
        "  .demo-note .wrap { padding-top: 10px; padding-bottom: 10px; font-size: .95rem; }\n"
        "</style>")
    sub("</header>\n",
        "</header>\n\n"
        '<div class="demo-note"><div class="wrap"><strong>Online version.</strong> All the labs below run right'
        " here in your browser. Exam mode and the teacher's pages (packages, examples) need the lab server"
        " version."
        f' <a href="{repo}">Source code and set-up guide</a></div></div>\n')
    sub('<meta charset="utf-8">\n', '<meta charset="utf-8">\n<script src="isolate.js"></script>\n')
    sub("if (cap.isolated) { text =", "if (cap.isolated || window.foctFullJava) { text =")
    sub("Over plain HTTP Java runs in basic mode. Use secure mode (HTTPS) for the full Java 21 runtime.",
        "Full Java 21 needs a computer with an up-to-date browser. Here Java runs in basic mode.")
    page, n = re.subn(r"\n[^\n]*>Works without internet</span>", "", page)      # true of a lab server, not of a website
    if n != 1:
        fail(f"index.html: expected one 'Works without internet', found {n}")

    status = re.compile(r'fetch\("/__status"\).*?\}\)\.catch\(\(\) => \{\}\);\n', re.S)
    page, n = status.subn("", page)
    if n != 1:
        fail(f"index.html: expected one /__status check, found {n}")

    return page


def size_report(out):
    """The size of the site, in the log, and on GitHub also on the page of the run, under "Annotations"."""
    sizes = {p: p.stat().st_size for p in out.rglob("*") if p.is_file()}
    big = max(sizes, key=sizes.get)
    sent = sum(512 + n + -n % 512 for n in sizes.values())       # the site goes to GitHub in a tar file
    size, packed, limit = (f"{n / 2**20:,.0f} MB" for n in (sum(sizes.values()), sent, LIMIT))
    log(f"  {len(sizes)} files, {size} of {limit}; largest {big.relative_to(out).as_posix()} ({sizes[big] / 2**20:.0f} MB)")
    kind, text = "notice", f"{size} of {limit} used"
    if sent > LIMIT:
        kind, text = "error", (f"the online version is too big: {size}, and {packed} as it is sent to GitHub, which publishes up to"
                               f" {limit}. Nothing new is published, and the one that is online stays")
    elif sent > LIMIT - LITTLE:
        kind, text = "warning", f"{text}: only {(LIMIT - sent) / 2**20:.0f} MB are left for more"
    if os.environ.get("GITHUB_ACTIONS"):
        log(f"::{kind} title=Size of the online version::{text}")
    if kind == "error":
        fail(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="_site", help="folder to write it to (default: _site)")
    ap.add_argument("--base", default="/foct-virtual-labs/",
                    help="path the site is published at, such as /foct-virtual-labs/ or /")
    ap.add_argument("--repo", default=REPO, help="address of the source code, linked from the online version")
    ap.add_argument("--setup", action="store_true", help="first install the runtimes the online version needs")
    args = ap.parse_args()
    base = "/" + args.base.strip("/") + "/" if args.base.strip("/") else "/"
    repo = args.repo.rstrip("/")
    out = Path(args.out).resolve()

    if args.setup:
        subprocess.check_call([sys.executable, str(ROOT / "tools" / "setup.py"), "--only", ",".join(SETUP_STEPS)])
    missing = [d for d in NEEDED if not (WEB / d).exists()]
    if missing:
        fail("not installed: " + ", ".join(missing) + ". Run this again with --setup.")

    log(f"Building the online version in {out} for {base}")
    fresh_out(out)
    copy_site(out)
    packages = trim_python(out)
    r_packages(out)
    for linux in LINUX:
        pack_linux(out / linux)
    pack_big(out)
    n = 0
    for p in own_files(out):
        rel = p.relative_to(out).as_posix()
        text = p.read_bytes().decode("utf-8")
        if not rel.startswith(THIRD_PARTY):
            text = text.replace("\r\n", "\n")            # a checkout on Windows
        new = rewrite(text, base, repo, rel.startswith(THIRD_PARTY))
        if rel == "index.html":
            new = patch_home(new, base, repo)
        for old, other in CHANGES.get(rel, []):
            if new.count(old) != 1:
                fail(f"{rel}: expected {old[:70]!r} once, found it {new.count(old)} times")
            new = new.replace(old, other)
        if rel in ("index.html", "help.html"):
            if new.count("350+ packages") != 1:
                fail(f"{rel}: expected '350+ packages' once")
            new = new.replace("350+ packages", f"{packages // 10 * 10}+ packages")
        if new != text:
            p.write_bytes(new.encode("utf-8"))
            n += 1
    patch_notebook(out, base)
    shutil.copy2(ROOT / "tools" / "demo" / "isolate.js", out)
    log(f"  {n} pages and scripts point to {base}")

    if base != "/":
        left = []
        for p in own_files(out):
            rel = p.relative_to(out).as_posix()
            pattern = THIRD_PARTY_LEFTOVER if rel.startswith(THIRD_PARTY) else LEFTOVER
            left += [f"{rel}:{i}" for i, line in enumerate(p.read_bytes().decode("utf-8").split("\n"), 1) if pattern.search(line)]
        if left:
            fail("still pointing to the server root: " + ", ".join(left))
    size_report(out)
    log("Done.")


if __name__ == "__main__":
    main()
