#!/usr/bin/env python3
"""
FoCT Virtual Labs - one-time setup.

Downloads the third-party runtimes (Python, R, C/C++, Java compilers, draw.io,
office suite, editor) and unpacks them into ./web so the lab can run with no
internet access afterwards.

    python tools/setup.py            # everything
    python tools/setup.py --only clang,teavm
    python tools/setup.py --list

Needs internet once (about 1.6 GB of downloads). Re-running is safe: finished
components are skipped, and downloads are cached in ./.downloads.
"""
import argparse
import base64
import gzip
import hashlib
import inspect
import http.client
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
CACHE = ROOT / ".downloads"
BUILD = ROOT / ".build"

PYODIDE_VERSION = "314.0.6"          # must match jupyterlite-pyodide-kernel
H2_VERSION = "2.6.260"               # the database for JDBC programs of the Java lab
PHP_VERSION = "3.1.73"               # @php-wasm/web-8-4: PHP 8.4 for browsers (WordPress Playground), Web Programming lab
IVERILOG_VERSION = "12.0.0-rc.1"      # iverilog-wasm: Icarus Verilog 12 for the Digital Design lab
SWIPL_VERSION = "8.3.1"              # swipl-wasm (its own number): SWI-Prolog 10 for the Prolog lab
OCTAVE_FILE = "octave-10.3.0-pl5321h996e327_3.tar.bz2"      # GNU Octave 10.3 of the emscripten-forge project (GPL-3)
OCTAVE_SHA256 = "51226adc11c3216878a3e3dd34cafaa5ae50844fe5707ad06ce30fd1739ee1bb"
OCTAVE_SMALL = "0.0.1"               # @liudonghua123/octave-wasm: GNU Octave 7.2, smaller, without the plot functions
OCTAVE_FORGE = "https://downloads.sourceforge.net/project/octave/Octave%20Forge%20Packages/Individual%20Package%20Releases/"
OCTAVE_PACKAGES = [   # MATLAB calls them toolboxes: name, version, address (SF = OCTAVE_FORGE), SHA-256. All GPL, some parts BSD or public domain
    ("signal", "1.4.9", "https://github.com/gnu-octave/octave-signal/releases/download/1.4.9/signal-1.4.9.tar.gz",
     "6a88ceddf8b4161c5c555119019dbaa02f9aeb5754f8e99f480616ca6f106e9e"),
    ("control", "4.3.0", "https://github.com/gnu-octave/pkg-control/releases/download/control-4.3.0/control-4.3.0.tar.gz",
     "556b162909fe7d070cdb9a9f971207bde0680a0a40b37d0f82518741e0dae035"),
    ("image", "2.20.2", "SF/image-2.20.2.tar.gz",
     "d77b3526cb79f247ca53e3a7f7cafb9ed83b6d5958b3883315249bdaf87b5951"),
    ("statistics", "1.7.0", "https://github.com/gnu-octave/statistics/archive/refs/tags/release-1.7.0.tar.gz",
     "1b074d671e7bb0fce41273b999dda1270596272cb5a168d4039462c7830d2d67"),
    ("symbolic", "3.2.2", "SF/symbolic-3.2.2.tar.gz",
     "8eb492408ec5aafe4e196ec5bdbd2298e0ac068d2b754948f34b9082b9126b37"),
    ("communications", "1.2.8", "SF/communications-1.2.8.tar.gz",
     "918277fbf15c4d103fc5eddd9ba4676590eaabbdef038f9bec24f8e32bab6a5e"),
    ("fuzzy-logic-toolkit", "0.6.2", "https://github.com/lmarkowsky/fuzzy-logic-toolkit/archive/refs/tags/0.6.2.tar.gz",
     "804aa3501105d6a6391307ace4e4d1f4dd91d0a248cb53ce3b2365377e900132"),
    ("nnet", "0.1.13", "SF/nnet-0.1.13.tar.gz",
     "e1388ea8f56bad0c609e879f2e19432d117111487cc6980ae78bb69cef48e41d"),
    ("optim", "1.6.3", "https://octave.sourceforge.io/download.php?package=optim-1.6.3.tar.gz",
     "59fb3771a2d2a2313447532c59a2e000a6a7bb7a677f3ef8183fbaaab5493a14"),
    ("struct", "1.0.18", "SF/struct-1.0.18.tar.gz",
     "fccea7dd84c1104ed3babb47a28f05e0012a89c284f39ab094090450915294ce"),
    ("ga", "0.10.4", "SF/ga-0.10.4.tar.gz",
     "86cae3876ad91613fa580faa68a8e219f2640ed4f69d395794aaf78c0279638e"),
    ("linear-algebra", "2.2.4", "SF/linear-algebra-2.2.4.tar.gz",
     "49cd85a4d67128aa36c5148eb217143f14e0ebd560350bd0b6d24f906308b28a"),
    ("splines", "1.3.5", "SF/splines-1.3.5.tar.gz",
     "af886877797c3a9c8a36ce7d94613c1059f79fab4883429e7b32a3b01e03d7a6"),
    ("data-smoothing", "1.3.0", "SF/data-smoothing-1.3.0.tar.gz",
     "012bd7a9681619ed33d8643f3785ba9b17a82febab9b242674fe79746bc31b60"),
    ("financial", "0.5.4", "SF/financial-0.5.4.tar.gz",
     "0b906886b4c754c683ad5f464dba797743af5d1faccd032357986f38d16d3fbb"),
    ("queueing", "1.2.8", "https://github.com/mmarzolla/queueing/releases/download/1.2.8/queueing-1.2.8.tar.gz",
     "90919445362283e6889a78d7bbc95dcaa140243a95f9fa54cd1fa1e8e76fc333"),
    ("geometry", "4.1.0", "SF/geometry-4.1.0.tar.gz",
     "dbc1658845c97d2d6687c1490a61b43d359913d33420e475b659f335f7a34360"),
    ("matgeom", "1.2.4", "SF/matgeom-1.2.4.tar.gz",
     "6b344f870315bf2742ca88c0feb5c3da8835b4f4cbd2f8a2d793af798405f920"),
    ("miscellaneous", "1.3.3", "https://github.com/gnu-octave/octave-miscellaneous/releases/download/release-1.3.3/miscellaneous-1.3.3.tar.gz",
     "da4671ee3661278330c02a59171f78e4df8a3a159a178c7c0727f3c7787118bb"),
]
JUST_GIT_VERSION = "1.10.0"          # Git in JavaScript (MIT), for the Git lab
JUST_BASH_VERSION = "3.6.5"          # the shell of its terminal (Apache-2.0), with the two packages that it imports (BSD)
JSDIFF_VERSION = "8.0.4"
SPRINTF_VERSION = "1.1.3"
SOLC_VERSION = "0.8.39"              # Solidity compiler (GPL-3; its wrapper MIT). Not 0.9: books say "pragma solidity ^0.8.0"
ZEPPELIN_VERSION = "5.6.1"           # @openzeppelin/contracts (MIT)
MARS_VERSION = "4.3.0"               # @specy/mips and @specy/risc-v: the MARS and RARS simulators, Assembly lab
WEBLIBS = {   # npm package -> version, files for web/runtimes/weblibs: libraries that web pages load, and the lab's parser
    "acorn": ("8.19.0", ["dist/acorn.mjs"]), "jquery": ("3.7.1", ["dist/jquery.min.js"]),
    "bootstrap": ("5.3.8", ["dist/css/bootstrap.min.css", "dist/js/bootstrap.bundle.min.js"]), "angular": ("1.8.3", ["angular.min.js"]),
    "vue": ("3.5.25", ["dist/vue.global.prod.js"]), "react": ("18.3.1", ["umd/react.production.min.js"]),
    "react-dom": ("18.3.1", ["umd/react-dom.production.min.js"])}
JUPYTERLITE_VERSION = "0.8.7"
WEBR_VERSION = "0.6.1"               # R 4.6 for browsers; its packages have a server of their own:
R_PACKAGES_URL = "https://repo.r-wasm.org/bin/emscripten/contrib/4.6/"
CLANG_VERSION = "22.0.0-git20542-10"
CLANG_PATCH = "fastwrite1+eh34"
WASI_SDK = "34"
MONACO_VERSION = "0.57.0"
DRAWIO_VERSION = "33.0.9"
TEAVM_BASE = "https://teavm.org/playground/4/"
OFFICE_ZIP = "https://codeload.github.com/ranuts/document/zip/refs/heads/gh-pages"
SQLJS_VERSION = "1.16.0"
PGLITE_VERSION = "0.5.16"
NGSPICE_ENGINE_VERSION = "1.9.0"      # eecircuit-engine (ngspice compiled to WebAssembly)
UPLOT_VERSION = "1.6.32"
CIRCUITJS_VERSION = "5.0.6ts"
MINGO_VERSION = "7.2.7"
ACORN_VERSION = "8.19.0"
VIZ_VERSION = "3.31.0"
# Wireshark 4.6's packet dissection compiled to WebAssembly (Wiregasm, GPL-2.0-or-later) for the
# Packet Analyzer lab, pinned by the npm registry's SHA-512.
WIREGASM_VERSION = "2.0.0"
WIREGASM_SHA512 = "pAt6nckRGu8A1EDO0c0n6sXDtIZGLAWDdeeKiQDwtFxOP1RvKmyNE3okFKJkC9ex0/x2afuvYYMGWJCxepku/w=="
# lex and yacc for the Lex & Yacc lab: their C sources, compiled in each browser on first use.
# flex 2.5.4a is the last flex that does not run m4 as a separate program (a browser cannot start
# programs); Berkeley yacc (byacc) is POSIX yacc. Archives are pinned by SHA-256.
FLEX_ARCHIVE = ("https://snapshot.debian.org/archive/debian/20100101T000000Z/pool/main/f/flex-old/flex-old_2.5.4a.orig.tar.gz",
                "flex-2.5.4a.tar.gz", "791e8e26d35faed05654b17fe3a9e64eea0874d623c5aaaaf532e164378e8407")
BYACC_VERSION = "20260126"
BYACC_ARCHIVE = (f"https://invisible-island.net/archives/byacc/byacc-{BYACC_VERSION}.tgz",
                 f"byacc-{BYACC_VERSION}.tgz", "b618c5fb44c2f5f048843db90f7d1b24f78f47b07913c8c7ba8c942d3eb24b00")

UA = "FoCT-Virtual-Labs-setup/1.0"


# ----------------------------------------------------------------- helpers
def log(msg):
    print(msg, flush=True)


def download(url, name=None, tries=8, quiet=False):
    """Download url into the cache (resumable) and return the local path.

    A dropped connection is retried and continues where it stopped. The file moves into the
    cache only once all of it has arrived, so a cut-off download is never used as a whole one."""
    name = name or url.rstrip("/").split("/")[-1]
    dest = CACHE / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    part = dest.with_suffix(dest.suffix + ".part")
    for attempt in range(1, tries + 1):
        try:
            download_part(url, name, part, quiet)
            break
        except urllib.error.HTTPError as e:
            if not (e.code in (416, 429) or e.code >= 500) or attempt == tries:
                raise
            if e.code == 416:          # the partial file does not fit the server's copy: start again
                part.unlink(missing_ok=True)
            err = f"HTTP {e.code}"
        except (OSError, http.client.HTTPException) as e:
            if attempt == tries:
                raise
            err = str(e) or type(e).__name__
        log(f"    {name}: {err}; retrying ({attempt}/{tries - 1}) ...")
        time.sleep(min(30, 3 * attempt))
    part.replace(dest)
    if not quiet:
        log(f"  saved {name} ({dest.stat().st_size >> 20} MB)")
    return dest


def download_part(url, name, part, quiet=False):
    """One download attempt into the .part file, continuing it if the server allows."""
    have = part.stat().st_size if part.exists() else 0
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    if have:
        req.add_header("Range", f"bytes={have}-")
        log(f"  resuming {name} at {have >> 20} MB ...")
    elif not quiet:
        log(f"  downloading {name} ...")
    with urllib.request.urlopen(req, timeout=60) as r:
        mode = "ab" if have and r.status == 206 else "wb"
        total = r.headers.get("Content-Length")
        total = int(total) + (have if mode == "ab" else 0) if total else None
        done = have if mode == "ab" else 0
        last = time.time()
        with open(part, mode) as f:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)
                done += len(chunk)
                if time.time() - last > 2 and not quiet:
                    last = time.time()
                    pct = f"{done * 100 // total}%" if total else f"{done >> 20} MB"
                    log(f"    {name}: {pct}")
    # urllib reports a dropped connection as a normal end of data, so check that all of it came.
    if total is not None and done < total:
        raise ConnectionError(f"connection closed at {done >> 20} of {total >> 20} MB")


def fresh_dir(path):
    if path.exists():
        shutil.rmtree(path)
    path.mkdir(parents=True)
    return path


def marker(path, version):
    return path / ".foct-version", version


class Checked(Exception):
    """Ends a step at its version check (--outdated): what is installed is "missing", "old" or "current"."""


ONLY_CHECK = False


def is_done(path, version):
    m = path / ".foct-version"
    have = m.read_text().strip() if m.exists() else None
    if ONLY_CHECK:
        raise Checked("missing" if have is None else "current" if have == version else "old")
    return have == version


def outdated():
    """After a "git pull": the steps whose installed files are from another version of the labs, and those that were never
    run, for a new lab, say. No internet needed; the server asks at every start."""
    global ONLY_CHECK
    ONLY_CHECK, old, missing = True, [], []
    for name, (_, step) in STEPS.items():
        if name == "compress":
            continue
        try:
            step()
        except Checked as c:
            if c.args[0] != "current":
                (old if c.args[0] == "old" else missing).append(name)
    ONLY_CHECK = False
    return old, missing


def mark_done(path, version):
    (path / ".foct-version").write_text(version)


def safe_extract_tar(tf, dest, strip=None, only=None):
    dest = dest.resolve()
    for m in tf.getmembers():
        name = m.name
        if strip:
            if not name.startswith(strip):
                continue
            name = name[len(strip):]
        if not name or (only and not any(name.startswith(o) for o in only)):
            continue
        target = (dest / name).resolve()
        if not str(target).startswith(str(dest)):
            raise RuntimeError(f"unsafe path in archive: {m.name}")
        if m.isdir():
            target.mkdir(parents=True, exist_ok=True)
        elif m.isfile():
            target.parent.mkdir(parents=True, exist_ok=True)
            with tf.extractfile(m) as src, open(target, "wb") as out:
                shutil.copyfileobj(src, out, 1 << 20)


def safe_extract_zip(zf, dest, strip="", skip=()):
    dest = dest.resolve()
    for info in zf.infolist():
        name = info.filename
        if not name.startswith(strip):
            continue
        name = name[len(strip):]
        if not name or any(name.startswith(s) for s in skip):
            continue
        target = (dest / name).resolve()
        if not str(target).startswith(str(dest)):
            raise RuntimeError(f"unsafe path in archive: {info.filename}")
        if info.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(target, "wb") as out:
                shutil.copyfileobj(src, out, 1 << 20)


# -------------------------------------------------------------- components
def setup_pyodide():
    dest = WEB / "runtimes" / "pyodide"
    if is_done(dest, PYODIDE_VERSION):
        return log("  already installed")
    arc = download(f"https://github.com/pyodide/pyodide/releases/download/{PYODIDE_VERSION}/"
                   f"pyodide-{PYODIDE_VERSION}.tar.bz2")
    fresh_dir(dest)
    log("  unpacking (takes a minute) ...")
    with tarfile.open(arc, "r:bz2") as tf:
        safe_extract_tar(tf, dest, strip="pyodide/")
    licence_texts(dest, web=[(f"Pyodide {PYODIDE_VERSION}", f"https://raw.githubusercontent.com/pyodide/pyodide/{PYODIDE_VERSION}/LICENSE")])
    mark_done(dest, PYODIDE_VERSION)


def setup_clang():
    dest = WEB / "runtimes" / "clang"
    if is_done(dest, CLANG_VERSION + CLANG_PATCH):
        return log("  already installed")
    arc = download(f"https://registry.npmjs.org/@yowasp/clang/-/clang-{CLANG_VERSION}.tgz",
                   f"yowasp-clang-{CLANG_VERSION}.tgz")
    fresh_dir(dest)
    with tarfile.open(arc, "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/gen/")
        safe_extract_tar(tf, dest, strip="package/", only=["README.md", "package.json"])
    # The virtual file system copies the whole file on every write (quadratic); writing a
    # precompiled C++ header took ~30 s. Grow the buffer geometrically instead.
    bundle = dest / "bundle.js"
    s = bundle.read_text(encoding="utf-8")
    old = """  write(contents) {
    const offset = Number(this.offset);
    const newData = new Uint8Array(Math.max(this.file.data.length, offset + contents.length));
    newData.set(this.file.data);
    newData.subarray(offset).set(contents);
    this.file.data = newData;
    this.offset += BigInt(contents.length);
  }"""
    new = """  write(contents) {
    const offset = Number(this.offset);
    const file = this.file;
    const size = Math.max(file.data.length, offset + contents.length);
    let buf = file._foctBuf;
    if (!buf || buf.buffer !== file.data.buffer || buf.length < size) {
      const grown = new Uint8Array(Math.max(size, 65536, buf && buf.buffer === file.data.buffer ? buf.length * 2 : file.data.length * 2));
      grown.set(file.data);
      buf = grown;
    }
    buf.set(contents, offset);
    file._foctBuf = buf;
    file.data = buf.subarray(0, size);
    this.offset += BigInt(contents.length);
  }"""
    if old in s:
        bundle.write_text(s.replace(old, new), encoding="utf-8")
    else:
        log("  note: clang bundle layout changed; write-speed patch not applied")
    # C++ exceptions: the libc++/libc++abi/libunwind that wasi-sdk builds with WebAssembly
    # exception handling (used with -fwasm-exceptions; the default sysroot has them disabled).
    sysroot = download(f"https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-{WASI_SDK}/"
                       f"wasi-sysroot-{WASI_SDK}.0.tar.gz", f"wasi-sysroot-{WASI_SDK}.0.tar.gz")
    (dest / "eh").mkdir(exist_ok=True)
    prefix = f"wasi-sysroot-{WASI_SDK}.0/lib/wasm32-wasip1/eh/"
    with tarfile.open(sysroot, "r:gz") as tf:
        for m in tf.getmembers():
            if m.isfile() and m.name.startswith(prefix) and m.name.endswith(".a") and "llvm-lto" not in m.name:
                (dest / "eh" / m.name[len(prefix):]).write_bytes(tf.extractfile(m).read())
    licence_texts(dest, web=[("YoWASP Clang and LLD", "https://raw.githubusercontent.com/YoWASP/clang/develop/LICENSE.txt"),
                             ("LLVM (source code: https://github.com/llvm/llvm-project)", "https://raw.githubusercontent.com/llvm/llvm-project/main/LICENSE.TXT")])
    mark_done(dest, CLANG_VERSION + CLANG_PATCH)


def setup_monaco():
    dest = WEB / "vendor" / "monaco"
    if is_done(dest, MONACO_VERSION):
        return log("  already installed")
    arc = download(f"https://registry.npmjs.org/monaco-editor/-/monaco-editor-{MONACO_VERSION}.tgz")
    fresh_dir(dest)
    with tarfile.open(arc, "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/min/")
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE", "ThirdPartyNotices.txt"])
    mark_done(dest, MONACO_VERSION)


def setup_teavm():
    dest = WEB / "runtimes" / "teavm"
    version = "playground-4+fixed"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    for f in ["compiler.wasm", "compiler.wasm-runtime.js", "compile-classlib-teavm.bin", "runtime-classlib-teavm.bin"]:
        shutil.copy2(download(TEAVM_BASE + f, "teavm4-" + f), dest / f)
    # names and lines for stack traces: one file for all programs, kept with TeaVM's own page
    shutil.copy2(download(TEAVM_BASE + "wasm-gc/ui.wasm-deobfuscator.wasm", "teavm4-deobfuscator.wasm"), dest / "compiler.wasm-deobfuscator.wasm")
    sys.path.insert(0, str(ROOT / "tools"))
    import javasdk
    javasdk.fix_archive(dest / "compile-classlib-teavm.bin")     # what javac still does not see (getMessage() ... in older builds)
    javasdk.fix_runtime(dest / "runtime-classlib-teavm.bin")     # threads, and messages of errors
    log("  repaired the Java library: threads, error messages")
    licence_texts(dest, web=[("TeaVM and teavm-javac (source code: https://github.com/konsoletyan)", "https://www.apache.org/licenses/LICENSE-2.0.txt")])
    mark_done(dest, version)


JAVABOX_BASE = "https://javabox-demo.brian-fec.workers.dev/"
JAVABOX_FILES = {  # build tested with FoCT Virtual Labs (Nov 2026)
    "javabox-direct.mjs": "f8043bfdd5b6be95a2dd71394ea10d3a036b4c98456fa138abd44dfa25ba4b7c",
    "javabox-direct.wasm": "a6adde60e065bd9f82632556c5450fc1f39c1fd6e585fcb5e9fca8ba825c9236",
    "javabox-direct.data": "837c057b64e361f482d9bdc05961be23d1dc5afd77578c9d0bae4aed34ee9831",
}


def fix_javabox_threads(path):
    """In this build of OpenJDK a new thread does not wait until the thread that starts it has finished setting it up
    (OpenJDK does, in thread_native_entry of os_linux.cpp). If the new one was faster, it died at once: "Exception in
    thread "Thread-0" java.lang.NullPointerException". This puts the wait back: the new thread says INITIALIZED instead
    of RUNNABLE, and goes on when the other one has set RUNNABLE. Returns False if the build is another one."""
    def leb(n):
        out = b""
        while True:
            c, n = n & 127, n >> 7
            out += bytes([c | (128 if n else 0)])
            if not n:
                return out

    def read_leb(p):
        n = shift = 0
        while True:
            c = b[p]
            p, n, shift = p + 1, n | (c & 127) << shift, shift + 7
            if not c & 128:
                return n, p
    b = path.read_bytes()
    # lock; thread->osthread()->set_state(RUNNABLE); notify; unlock
    old = bytes.fromhex("20011082012002" "4102" "360200200110ac012001106f0b")
    new = bytes.fromhex("20011082012002" "4101" "360200200110ac012001106f0b"
                        "03402002fe10020041014604402002410142c0843dfe010200"      # while (state == INITIALIZED) wait, for
                        "1a0c010b0b")                                             # at most a millisecond at a time
    if b.count(old) != 1:
        return False
    at, p = b.index(old), 8
    while True:                                 # the sections of the module, up to the code
        size, body = read_leb(p + 1)
        if b[p] == 10:
            break
        p = body + size
    _, q = read_leb(body)
    while True:                                 # its functions, up to the one with the pattern
        n, start = read_leb(q)
        if start <= at < start + n:
            break
        q = start + n
    func = b[start:at] + new + b[at + len(old):start + n]
    code = b[body:q] + leb(len(func)) + func + b[start + n:body + size]
    path.write_bytes(b[:p] + b"\x0a" + leb(len(code)) + code + b[body + size:])
    return True


def setup_javabox():
    """Full OpenJDK 21 in WebAssembly (JavaBox, MIT). Used for Java in secure (HTTPS) mode."""
    dest = WEB / "runtimes" / "javabox"   # also holds our host.html, host.js, FoctServer.java
    version = "javabox-" + JAVABOX_FILES["javabox-direct.data"][:12] + "+threads2"
    if is_done(dest, version):
        return log("  already installed")
    for name, sha in JAVABOX_FILES.items():
        src = download(JAVABOX_BASE + name, "javabox-" + name)
        got = hashlib.sha256(src.read_bytes()).hexdigest()
        if got != sha:
            log(f"  WARNING: {name} differs from the tested build (the upstream demo was updated).")
        shutil.copy2(src, dest / name)
    wasm = dest / "javabox-direct.wasm"
    if not fix_javabox_threads(wasm):
        log("  WARNING: threads were not repaired in this build: Thread.start() may fail in full Java.")
    # 7L / 0 is "/ by zero" on every PC, but "/ by long zero" in the interpreter that this build uses
    wasm.write_bytes(wasm.read_bytes().replace(b"/ by long zero\0", b"/ by zero\0\0\0\0\0\0"))
    lic = download("https://raw.githubusercontent.com/bmarti44/javabox/main/LICENSE", "javabox-LICENSE")
    shutil.copy2(lic, dest / "LICENSE")
    mark_done(dest, version)


def setup_h2():
    """H2, a database written in Java. JDBC programs use it in full Java (web/runtimes/javabox/host.js, AnyDriver.java)."""
    dest = WEB / "runtimes" / "h2"
    if is_done(dest, f"h2-{H2_VERSION}"):
        return log("  already installed")
    fresh_dir(dest)
    jar = f"h2-{H2_VERSION}.jar"
    shutil.copy2(download(f"https://repo1.maven.org/maven2/com/h2database/h2/{H2_VERSION}/{jar}", jar), dest / "h2.jar")
    (dest / "LICENSE.txt").write_text("H2 Database Engine, https://h2database.com\n"
                                      "Dual licensed: MPL 2.0 or EPL 1.0, https://h2database.com/html/license.html\n", encoding="utf-8")
    mark_done(dest, f"h2-{H2_VERSION}")


def setup_php():
    """PHP 8.4 for the Web Programming lab. The asyncify build runs in every browser, also over plain HTTP."""
    dest = WEB / "runtimes" / "php"
    if is_done(dest, f"php-{PHP_VERSION}"):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("@php-wasm/web-8-4", PHP_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/asyncify/", only=["php_8_4.js", "8_"])       # not extensions/
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE"])
    (dest / "php_8_4.js").rename(dest / "php.js")
    mark_done(dest, f"php-{PHP_VERSION}")


def setup_iverilog():
    """Icarus Verilog 12 compiled to WebAssembly (GPL-2.0-or-later), for Verilog in the code IDE."""
    dest = WEB / "runtimes" / "iverilog"
    if is_done(dest, f"iverilog-{IVERILOG_VERSION}"):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("iverilog-wasm", IVERILOG_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/", only=["wasm/", "COPYING", "NOTICE"])
        safe_extract_tar(tf, dest, strip="package/dist/", only=["driver.js"])
    mark_done(dest, f"iverilog-{IVERILOG_VERSION}")


def setup_swipl():
    """SWI-Prolog compiled to WebAssembly (BSD-2-Clause), for Prolog in the code IDE."""
    dest = WEB / "runtimes" / "swipl"
    if is_done(dest, f"swipl-wasm-{SWIPL_VERSION}"):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("swipl-wasm", SWIPL_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/swipl/", only=["swipl-web.js", "swipl-web.wasm", "swipl-web.data"])
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE.txt"])
    mark_done(dest, f"swipl-wasm-{SWIPL_VERSION}")


def pack_files(dest, name, files):
    """files: [(path, bytes)] -> name.data (all of them one after another) and name.json ([[path, length] ...])."""
    (dest / f"{name}.data").write_bytes(b"".join(b for _, b in files))
    (dest / f"{name}.json").write_text(json.dumps([[p, len(b)] for p, b in files], separators=(",", ":")), encoding="utf-8")


# Functions of that very octave.wasm (place, size, new body in WebAssembly) that its build got wrong:
# - Octave built without threads believes that it never runs on its own thread, and so it puts off every property listener until
#   the next redraw: a legend was told of its end when it was already gone, which crashed. This is the body of
#   gh_manager::execute_listener as it is with threads: { octave_value none; execute_callback (h, l, none); }
# - LAPACK's sums and maxima of absolute values of complex numbers lost their argument in the Fortran compiler: every complex
#   system of equations was reported as singular. The same loops, right.
OCTAVE_PATCHES = [
    (0x127DF95, 854, "01047f230041106b22032400200310e57522043602002004200428020441016a3602042000200120022003109d9101200310b61e1a200341106a2400"),
    (0xACDC4D, 189, "02027f017c200028020021032002280200410474210402400340200341004c0d012005200110dffc02a02105200120046a2101200341016b21030c000b0b2005"),        # dzsum1
    (0x977821, 169, "02027f017d200028020021032002280200410374210402400340200341004c0d012005200110e0fc02922105200120046a2101200341016b21030c000b0b2005"),        # scsum1
    (0xACDACF, 380, "02047f027c2000280200210320022802004104742104200341004a210644000000000000f0bf210702400340200520034e0d01200110dffc022208200764044020082107200541016a21060b200120046a2101200541016a21050c000b0b2006"),        # izmax1
    (0x9776E8, 311, "02047f027d2000280200210320022802004103742104200341004a210643000080bf210702400340200520034e0d01200110e0fc02220820075e044020082107200541016a21060b200120046a2101200541016a21050c000b0b2006"),        # icmax1
]

# What the Fortran integrators call back (quad, lsode, dassl, dasrt, daspk): the C++ functions return a 0 that Fortran does not
# expect, which stopped Octave. (place of the function's type, its type without a result, its end, where "return 0" stands)
OCTAVE_CALLBACKS = [(0xBAA6, 2, 0x1BE7799), (0xBAAB, 2, 0x1BE7D55),
                    (0xBA9B, 0, 0x1BE610E), (0xBA9C, 15, 0x1BE6410),
                    (0xBA88, 15, 0x1BDDA22), (0xBA89, 15, 0x1BDDDF0), (0xBA7E, 15, 0x1BDAB90),
                    (0xBA7C, 15, 0x1BD9D7A), (0xBA7F, 15, 0x1BDADCB),
                    (0xBA70, 19, 0x1BD7F62), (0xBA71, 15, 0x1BD8330)]

OCTAVE_LSODE = (0x1BE5F01, 0x1BE610E)


def octave_patched(wasm):
    wasm = bytearray(wasm)
    for at, kind, end in OCTAVE_CALLBACKS:
        assert wasm[end - 3:end] == b"\x41\x00\x0b"                                           # i32.const 0, end
        wasm[at] = kind
        wasm[end - 3:end - 1] = b"\x01\x01"
    # lsode_f moreover has a fifth argument that Fortran does not pass: it becomes a variable of the function's own (one more
    # group of locals in front, in place of the two bytes that became free at the end)
    at, end = OCTAVE_LSODE
    wasm[at:end] = bytes([wasm[at] + 1, 1, 0x7F]) + wasm[at + 1:end - 3] + b"\x0b"
    for at, size, body in OCTAVE_PATCHES:
        body = bytes.fromhex(body)
        wasm = wasm[:at] + body + b"\x01" * (size - len(body) - 1) + b"\x0b" + wasm[at + size:]        # filled up with nop, then end
    return wasm


def octave_function(path, data):
    """A function file of Octave as the lab wants it: without the self-tests at its end, and without the special ways
    that Octave has for its toolkit "gnuplot" (the lab's figures have that name, but can do what the others can)."""
    if not path.endswith(".m"):
        return data
    if path.endswith("/__add_default_menu__.m"):                # the figures have no menu bar
        return b"function __add_default_menu__ (varargin)\nend\n"
    data = re.sub(rb"(?m)^%!.*\n?", b"", data).rstrip() + b"\n"
    if ("/plot/" in path or "/image/" in path) and "gnuplot_" not in path:
        data = data.replace(b'"gnuplot"', b'"-"')
    return data


def setup_octave():
    """GNU Octave 10.3 compiled to WebAssembly, for MATLAB-style programs in the code IDE."""
    dest = WEB / "runtimes" / "octave"
    if is_done(dest, f"{OCTAVE_FILE}-4"):
        return log("  already installed")
    archive = download("https://repo.prefix.dev/emscripten-forge-4x/emscripten-wasm32/" + OCTAVE_FILE)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != OCTAVE_SHA256:
        archive.unlink()
        raise RuntimeError(f"{OCTAVE_FILE}: the download is damaged; run the setup again")
    fresh_dir(dest)
    share, files = "share/octave/10.3.0/", []
    with tarfile.open(archive, "r:bz2") as tf:
        for m in tf:
            if not m.isfile():
                continue
            if m.name == "bin/octave-cli-10.3.0":
                (dest / "octave.js").write_bytes(tf.extractfile(m).read())
            elif m.name == "bin/octave-cli.wasm":
                (dest / "octave.wasm").write_bytes(octave_patched(tf.extractfile(m).read()))
            elif m.name.endswith("/__init_gnuplot__.oct"):
                (dest / "toolkit.oct").write_bytes(tf.extractfile(m).read())
            elif m.name == "info/licenses/COPYING":
                (dest / "COPYING").write_bytes(tf.extractfile(m).read())
            elif m.name.startswith((share + "m/", share + "data/")) or m.name in (share + "etc/built-in-docstrings", share + "fonts/FreeSans.otf"):
                path = m.name[len(share):]
                files.append((path, octave_function("/" + path, tf.extractfile(m).read())))
    pack_files(dest, "octave", sorted(files))
    mark_done(dest, f"{OCTAVE_FILE}-4")


def setup_octave_packages():
    """Packages for GNU Octave (signal, control, image ...): their function files, one bundle each, and index.json. The few functions
    that need a compiler have replacements in web/apps/code/runners/octave-packages.m."""
    dest = WEB / "runtimes" / "octavepkg"
    version = hashlib.sha256((repr(OCTAVE_PACKAGES) + "2").encode()).hexdigest()[:16]
    if is_done(dest, version):
        return log("  already installed")
    if not (WEB / "runtimes" / "octave" / "octave.data").exists():
        setup_octave()
    core, at = set(), 0                                                          # what Octave itself has
    data = (WEB / "runtimes" / "octave" / "octave.data").read_bytes()
    for path, size in json.loads((WEB / "runtimes" / "octave" / "octave.json").read_text(encoding="utf-8")):
        if path.endswith("built-in-docstrings"):
            core.update(re.findall(r"\x1d(\w+)\n", data[at:at + size].decode("utf-8", "replace")))
        elif path.endswith(".m"):
            core.add(path.rpartition("/")[2][:-2])
        at += size
    fresh_dir(dest)
    index, credits, licences = [], [], {}
    for name, number, url, sha in OCTAVE_PACKAGES:
        archive = download(url.replace("SF/", OCTAVE_FORGE), name=f"octave-{name}-{number}.tar.gz")
        if hashlib.sha256(archive.read_bytes()).hexdigest() != sha:
            archive.unlink()
            raise RuntimeError(f"Octave package {name}: the download is damaged; run the setup again")
        files, about, at_start, names = {}, "", {}, set()
        with tarfile.open(archive, "r:gz") as tf:
            for m in tf:
                path = m.name.partition("/")[2]
                if m.isfile() and path == "DESCRIPTION":
                    about = tf.extractfile(m).read().decode("utf-8", "replace")
                elif m.isfile() and path in ("COPYING", "LICENSE"):
                    text = tf.extractfile(m).read().decode("utf-8", "replace").strip()
                    licences.setdefault(re.sub(r"\s+", " ", text), (text, []))[1].append(name)      # most have the same text
                elif m.isfile() and path == "PKG_ADD":
                    at_start.setdefault("", []).insert(0, tf.extractfile(m).read())
                elif m.isfile() and path.startswith("inst/") and not re.search(r"/(tests?|demos?|doc)/", path) and not path.endswith((".tst", ".dox")):
                    path, text = path[5:], tf.extractfile(m).read()
                    if name == "nnet" and path.endswith(".m"):                    # from 2010: "\\" at the end of a line, now "..."
                        text = re.sub(rb"(?m)\\[ \t]*\r?$", b"...", text)
                    files[path] = octave_function("", text) if path.endswith(".m") else text
                    folder, _, file = path.rpartition("/")
                    if file.endswith(".m"):
                        for line in re.findall(rb"(?m)^(?:##|%%?)\s*PKG_ADD:\s*(.*)$", text):
                            at_start.setdefault("", []).append(line)
                        if not re.search(r"(^|/)(private|\+\w+|@\w+|deprecated|shadow\d+)(/|$)", folder) or folder.rpartition("/")[2] == "@" + file[:-2]:
                            names.add(file[:-2])
        if at_start:
            files["PKG_ADD"] = b"\n".join(b"\n".join(v) for v in at_start.values()) + b"\n"
        field = lambda k: next(iter(re.findall(rf"(?mi)^{k}:[ \t]*(.*)$", about)), "")
        needs = [d for d in re.findall(r"([\w-]+)\s*(?:\([^)]*\))?", field("Depends")) if d in {p[0] for p in OCTAVE_PACKAGES}]
        pack_files(dest, name, sorted(files.items()))
        index.append({"name": name, "version": number, "depends": needs, "title": re.sub(r"\s+", " ", field("Description")).strip()[:200],
                      "functions": sorted(n for n in names - core if not n.startswith("__"))})
        credits.append(f"{name} {number}\n  Authors: {re.sub(r' *<[^>]*>', '', field('Author'))}\n  Licence: {field('License')}\n"
                       f"  Source code: {url.replace('SF/', OCTAVE_FORGE)}\n")
        log(f"  {name} {number}: {len(files)} files")
    (dest / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    (dest / "LICENSES.txt").write_text("The packages of GNU Octave in this lab\n\n" + "\n".join(credits) + "".join(
        f"\n==== {', '.join(dict.fromkeys(names))}\n{text}\n" for text, names in licences.values()), encoding="utf-8")
    mark_done(dest, version)


def setup_octave_small():
    """GNU Octave 7.2 compiled to WebAssembly: a third of the download, for older PCs."""
    dest = WEB / "runtimes" / "octavelite"
    if is_done(dest, f"octave-wasm-{OCTAVE_SMALL}"):
        return log("  already installed")
    source = download("https://ftp.gnu.org/gnu/octave/octave-7.2.0.tar.gz")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("@liudonghua123/octave-wasm", OCTAVE_SMALL), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["octave.js", "octave.wasm", "octave.data"])
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE"])
    # the function files that it comes without (plots, images, signals, differential equations ...), from Octave's own source
    has = set(re.findall(r'"filename":"/usr/src/octave/m/([^"]+)"', (dest / "octave.js").read_text(encoding="utf-8")))
    files, at_start = {}, {}
    with tarfile.open(source, "r:gz") as tf:
        for m in tf:
            path = m.name.partition("/scripts/")[2]
            if not m.isfile() or not path.endswith(".m") or path.endswith(".in.m") or path in has or path != "testfun/assert.m" and path.startswith(("java/", "testfun/", "profiler/", "@ftp/", "prefs/", "web/", "deprecated/", "pkg/")):
                continue
            text = tf.extractfile(m).read()
            files[path] = octave_function("/" + path, text)
            for line in re.findall(rb"(?m)^## PKG_ADD: (.*)$", text):                            # what a folder runs when it joins the path
                at_start.setdefault(path.rpartition("/")[0], []).append(line)
    for folder, lines in at_start.items():
        files[f"{folder}/PKG_ADD"] = b"\n".join(lines) + b"\n"
    pack_files(dest, "more", sorted(files.items()))
    mark_done(dest, f"octave-wasm-{OCTAVE_SMALL}")


def setup_git():
    """Git and a shell in JavaScript for the Git lab: real repositories in the browser."""
    dest = WEB / "runtimes" / "git"
    version = f"git-{JUST_GIT_VERSION}-bash-{JUST_BASH_VERSION}-2"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)

    def member(package, number, name):
        with tarfile.open(npm_tarball(package, number), "r:gz") as tf:
            return tf.extractfile("package/" + name).read().decode("utf-8")

    def write(name, text):
        (dest / name).write_text(text, encoding="utf-8", newline="\n")

    # addresses such as https://github.com/foct/notes.git lead to the lab's own server, not to the network
    git, n = re.subn(r"if\((\w+)\((\w+)\)\)\{let (\w+)=(\w+)\(\2,e\.networkPolicy\)", r"if(\1(\2)&&!e.resolveRemote){let \3=\4(\2,e.networkPolicy)", member("just-git", JUST_GIT_VERSION, "dist/index.js"))
    if n != 2:
        raise RuntimeError("just-git finds its remotes in another way now")
    write("git.js", git)
    write("repo.js", member("just-git", JUST_GIT_VERSION, "dist/repo/index.js"))
    bash = member("just-bash", JUST_BASH_VERSION, "dist/bundle/browser.js")
    for name, file in {"sprintf-js": "sprintf.js", "diff": "diff.js", "turndown": "absent.js", "node:zlib": "absent.js"}.items():
        bash, n = re.subn(r'(\bfrom)"%s"' % re.escape(name), r'\1"./%s"' % file, bash)
        if not n:
            raise RuntimeError(f"just-bash does not import {name} any more")
    write("bash.js", bash)
    # packages without modules: their exports as names (the page's AMD loader must not see them)
    for package, number, name, file in (("diff", JSDIFF_VERSION, "dist/diff.min.js", "diff.js"), ("sprintf-js", SPRINTF_VERSION, "src/sprintf.js", "sprintf.js")):
        text = member(package, number, name)
        names = sorted(set(re.findall(r"\bexports(?:\.|\[')(\w+)(?:'\])?\s*=(?!=)", text)))
        write(file, "const it = {};\n(function (exports, module, define, window) {\n%s\n}).call({}, it, {});\n%s\n" % (text, "\n".join(f"export const {n} = it.{n};" for n in names)))
    write("absent.js", "// What the shell's gzip, tar and html-to-markdown would need\nconst no = () => { throw new Error(\"not available in the browser\"); };\nexport default class { constructor() { no(); } }\nexport const gzipSync = no, gunzipSync = no, constants = {};\n")
    licence_texts(dest, npm=[("just-git", JUST_GIT_VERSION), ("just-bash", JUST_BASH_VERSION), ("diff", JSDIFF_VERSION), ("sprintf-js", SPRINTF_VERSION)])
    mark_done(dest, version)


def setup_solidity():
    """The Solidity compiler as WebAssembly, and OpenZeppelin's contracts for imports, for the Blockchain lab."""
    dest = WEB / "runtimes" / "solidity"
    version = f"solc-{SOLC_VERSION}-oz-{ZEPPELIN_VERSION}"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("solc", SOLC_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/", only=["soljson.js"])
    with tarfile.open(npm_tarball("@openzeppelin/contracts", ZEPPELIN_VERSION), "r:gz") as tf:
        files = {m.name[len("package/"):]: tf.extractfile(m).read().decode("utf-8") for m in tf if m.isfile() and m.name.endswith(".sol")}
    (dest / "openzeppelin.json").write_text(json.dumps(files, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    licence_texts(dest, npm=[("solc", SOLC_VERSION)], web=[
        (f"Solidity {SOLC_VERSION} (source code: https://github.com/argotorg/solidity)", f"https://raw.githubusercontent.com/argotorg/solidity/v{SOLC_VERSION}/LICENSE.txt"),
        (f"OpenZeppelin Contracts {ZEPPELIN_VERSION}", f"https://raw.githubusercontent.com/OpenZeppelin/openzeppelin-contracts/v{ZEPPELIN_VERSION}/LICENSE")])
    mark_done(dest, version)


def setup_asm():
    """MARS (MIPS) and RARS (RISC-V) compiled to JavaScript with TeaVM, for the Assembly lab."""
    dest = WEB / "runtimes" / "asm"
    if is_done(dest, f"mars-rars-{MARS_VERSION}"):
        return log("  already installed")
    fresh_dir(dest)
    for package, name in (("@specy/mips", "mips.mjs"), ("@specy/risc-v", "riscv.mjs")):
        with tarfile.open(npm_tarball(package, MARS_VERSION), "r:gz") as tf:
            (dest / name).write_bytes(tf.extractfile("package/dist/index.mjs").read())
    (dest / "LICENSE.txt").write_text("MIT License\n\nMARS, MIPS Assembler and Runtime Simulator: Copyright (c) 2003-2013 Pete Sanderson and Kenneth Vollmar\n"
                                      "RARS, RISC-V Assembler and Runtime Simulator: Copyright (c) 2017-2024 Benjamin Landers and contributors\n"
                                      "@specy/mips and @specy/risc-v: https://github.com/Specy/mars, https://github.com/Specy/rars\n", encoding="utf-8")
    mark_done(dest, f"mars-rars-{MARS_VERSION}")


def setup_weblibs():
    """jQuery, Bootstrap, AngularJS, Vue and React for pages of the Web Programming lab: they work without the internet."""
    dest = WEB / "runtimes" / "weblibs"
    version = "+".join(f"{n}-{v}" for n, (v, _) in WEBLIBS.items())
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    for name, (v, files) in WEBLIBS.items():
        with tarfile.open(npm_tarball(name, v), "r:gz") as tf:
            for f in files:
                (dest / f.split("/")[-1]).write_bytes(tf.extractfile("package/" + f).read())
    licence_texts(dest, npm=[(name, v) for name, (v, _) in WEBLIBS.items()])
    mark_done(dest, version)


def licence_texts(dest, npm=(), web=()):
    """LICENSES.txt: the licence texts of a part whose download comes without them. From npm packages (name, version) and from
    the web (name, address). The labs work without this file, so a text that cannot be had now is only named."""
    texts = []
    for name, version in npm:
        with tarfile.open(npm_tarball(name, version), "r:gz") as tf:
            text = next((m for m in tf.getmembers() if re.fullmatch(r"package/LICEN[CS]E(\.\w+)?", m.name)), None)
            texts.append(f"==== {name} {version}\n" + (tf.extractfile(text).read().decode("utf-8", "replace") if text else "MIT License\n"))
    for name, address in web:
        try:
            file = download(address, "licence-" + re.sub(r"\W+", "-", name) + ".txt", tries=2, quiet=True)
            texts.append(f"==== {name}\n" + file.read_text(encoding="utf-8", errors="replace"))
        except (OSError, http.client.HTTPException):
            texts.append(f"==== {name}\n{address}\n")
    (dest / "LICENSES.txt").write_text("\n".join(texts), encoding="utf-8")


def npm_tarball(name, version):
    base = name.split("/")[-1]
    return download(f"https://registry.npmjs.org/{name}/-/{base}-{version}.tgz", f"npm-{base}-{version}.tgz")


def setup_sql():
    """SQLite (sql.js) and PostgreSQL (PGlite) for the SQL lab."""
    dest = WEB / "runtimes" / "sql"
    version = f"sqljs-{SQLJS_VERSION}+pglite-{PGLITE_VERSION}"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("sql.js", SQLJS_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest / "sqljs", strip="package/dist/", only=["sql-wasm.js", "sql-wasm.wasm"])
        safe_extract_tar(tf, dest / "sqljs", strip="package/", only=["LICENSE"])
    with tarfile.open(npm_tarball("@electric-sql/pglite", PGLITE_VERSION), "r:gz") as tf:
        keep = []
        for m in tf.getmembers():
            n = m.name[len("package/dist/"):] if m.name.startswith("package/dist/") else None
            # the browser ESM build: index.js + its chunks, the wasm and the data file
            if n and "/" not in n and (n.endswith(".js") or n in ("pglite.wasm", "pglite.data", "initdb.wasm")):
                keep.append(n)
        safe_extract_tar(tf, dest / "pglite", strip="package/dist/", only=keep)
        safe_extract_tar(tf, dest / "pglite", strip="package/", only=["LICENSE"])
    for m in (dest / "pglite").glob("*.map"):
        m.unlink()
    mark_done(dest, version)


def setup_spice():
    """ngspice compiled to WebAssembly (eecircuit-engine) and uPlot for waveforms."""
    dest = WEB / "runtimes" / "spice"
    version = f"eecircuit-{NGSPICE_ENGINE_VERSION}+uplot-{UPLOT_VERSION}"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("eecircuit-engine", NGSPICE_ENGINE_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["eecircuit-engine.mjs"])
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE", "README.md"])
    with tarfile.open(npm_tarball("uplot", UPLOT_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest / "uplot", strip="package/dist/", only=["uPlot.esm.js", "uPlot.min.css"])
        safe_extract_tar(tf, dest / "uplot", strip="package/", only=["LICENSE"])
    mark_done(dest, version)


def setup_mongo():
    """MongoDB lab: mingo (MongoDB query language in JavaScript) and acorn (JavaScript parser)."""
    dest = WEB / "runtimes" / "mongo"
    version = f"mingo-{MINGO_VERSION}+acorn-{ACORN_VERSION}"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("mingo", MINGO_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["mingo.min.js"])
        safe_extract_tar(tf, dest / "mingo", strip="package/", only=["LICENSE"])
    with tarfile.open(npm_tarball("acorn", ACORN_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["acorn.js"])
        safe_extract_tar(tf, dest / "acorn", strip="package/", only=["LICENSE"])
    mark_done(dest, version)


FLEX_SOURCES = ["ccl.c", "dfa.c", "ecs.c", "gen.c", "main.c", "misc.c", "nfa.c", "parse.c", "scan.c",
                "skel.c", "sym.c", "tblcmp.c", "yylex.c"]
BYACC_SOURCES = ["closure.c", "error.c", "graph.c", "lalr.c", "lr0.c", "main.c", "mkpar.c", "mstring.c",
                 "output.c", "reader.c", "symtab.c", "verbose.c", "warshall.c", "yaccpar.c"]
FLEX_CONFIG_H = """/* config.h for flex 2.5.4a, written by FoCT Virtual Labs tools/setup.py */
#define STDC_HEADERS 1
#define HAVE_STRING_H 1
#define HAVE_SYS_TYPES_H 1
"""
BYACC_CONFIG_H = """/* config.h for byacc, written by FoCT Virtual Labs tools/setup.py */
#define HAVE_STDLIB_H 1
#define HAVE_STRING_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_UNISTD_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_STDINT_H 1
#define HAVE_VSNPRINTF 1
#define STDC_HEADERS 1
#define MIXEDCASE_FILENAMES 1
#define MAXTABLE 32500
#define SYSTEM_NAME "wasm32-wasi"
#define GCC_NORETURN __attribute__((noreturn))
#define GCC_UNUSED __attribute__((unused))
#define GCC_PRINTFLIKE(fmt, var) __attribute__((format(printf, fmt, var)))
#define GCC_SCANFLIKE(fmt, var) __attribute__((format(scanf, fmt, var)))
#define GCC_PRINTF 1
#define GCC_SCANF 1
"""
# WebAssembly has no tmpfile(): byacc's scratch files go to /tmp, and each name is removed at
# once so the file disappears when byacc closes it.
BYACC_COMPAT_H = """/* WASI support for byacc, FoCT Virtual Labs */
#include <stdio.h>
FILE *foct_tmpfile(void);
#define tmpfile foct_tmpfile
"""
BYACC_COMPAT_C = """#include <errno.h>
#include <stdio.h>
#include <sys/stat.h>
FILE *foct_tmpfile(void)
{
    static unsigned n = 0;
    char name[64];
    int tries;
    mkdir("/tmp", 0777);
    for (tries = 0; tries < 1000; tries++) {
        FILE *f;
        snprintf(name, sizeof name, "/tmp/yacc%u.tmp", n++);
        f = fopen(name, "wx+");
        if (f) { remove(name); return f; }
        if (errno != EEXIST) return NULL;
    }
    return NULL;
}
"""


def setup_lexyacc():
    """lex (flex 2.5.4a) and yacc (byacc) sources, built into WebAssembly by each browser on first use."""
    dest = WEB / "runtimes" / "lexyacc"
    version = f"flex-2.5.4a+byacc-{BYACC_VERSION}+cfg1"
    if is_done(dest, version):
        return log("  already installed")
    archives = []
    for url, name, digest in (FLEX_ARCHIVE, BYACC_ARCHIVE):
        path = download(url, name)
        got = hashlib.sha256(path.read_bytes()).hexdigest()
        if got != digest:
            path.unlink()
            raise RuntimeError(f"{name}: checksum mismatch (expected {digest}, got {got}); run setup again")
        archives.append(path)
    fresh_dir(dest)
    with tarfile.open(archives[0], "r:gz") as tf:
        safe_extract_tar(tf, dest / "flex", strip="flex-2.5.4/",
                         only=[f for f in FLEX_SOURCES if f not in ("parse.c", "scan.c")] + ["flexdef.h", "version.h", "parse.y", "initscan.c", "COPYING"])
    with tarfile.open(archives[1], "r:gz") as tf:
        safe_extract_tar(tf, dest / "byacc", strip=f"byacc-{BYACC_VERSION}/", only=BYACC_SOURCES + ["defs.h", "LICENSE"])
    (dest / "flex" / "config.h").write_text(FLEX_CONFIG_H, encoding="utf-8")
    (dest / "byacc" / "config.h").write_text(BYACC_CONFIG_H, encoding="utf-8")
    (dest / "byacc" / "foct_compat.h").write_text(BYACC_COMPAT_H, encoding="utf-8")
    (dest / "byacc" / "foct_compat.c").write_text(BYACC_COMPAT_C, encoding="utf-8")
    manifest = {
        "version": version,
        "flex": {"files": sorted(p.name for p in (dest / "flex").iterdir()), "sources": FLEX_SOURCES},
        "byacc": {"files": sorted(p.name for p in (dest / "byacc").iterdir()), "sources": BYACC_SOURCES + ["foct_compat.c"]},
    }
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    mark_done(dest, version)


def setup_viz():
    """Graphviz compiled to WebAssembly (viz.js, MIT) for the automata and tree diagrams."""
    dest = WEB / "runtimes" / "viz"
    if is_done(dest, VIZ_VERSION):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("@viz-js/viz", VIZ_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["viz.js"])
        safe_extract_tar(tf, dest, strip="package/", only=["README.md"])
    licence_texts(dest, web=[(f"viz.js {VIZ_VERSION}", "https://raw.githubusercontent.com/mdaines/viz-js/v3/LICENSE"),
                             ("Graphviz (source code: https://gitlab.com/graphviz/graphviz)", "https://gitlab.com/graphviz/graphviz/-/raw/main/LICENSE")])
    mark_done(dest, VIZ_VERSION)


def setup_wiregasm():
    """Wireshark's dissectors compiled to WebAssembly (Wiregasm) for the Packet Analyzer lab."""
    dest = WEB / "runtimes" / "wiregasm"
    version = f"wiregasm-{WIREGASM_VERSION}+esm2"
    if is_done(dest, version):
        return log("  already installed")
    arc = npm_tarball("@goodtools/wiregasm", WIREGASM_VERSION)
    got = base64.b64encode(hashlib.sha512(arc.read_bytes()).digest()).decode()
    if got != WIREGASM_SHA512:
        arc.unlink()
        raise RuntimeError(f"{arc.name}: checksum mismatch; run setup again")
    fresh_dir(dest)
    with tarfile.open(arc, "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/", only=["module.js", "wiregasm.js", "wiregasm.wasm", "wiregasm.data"])
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE", "README.md"])
    for m in dest.glob("*.map"):
        m.unlink()
    # The Emscripten loader is a classic script; the lab runs it in a module worker, so add an ES export.
    loader = (dest / "wiregasm.js").read_bytes()
    (dest / "wiregasm.mjs").write_bytes(loader + b"\nexport default loadWiregasm;\n")
    (dest / "wiregasm.js").unlink()
    (dest / "manifest.json").write_text(json.dumps({
        "version": WIREGASM_VERSION, "wireshark": "4.6",
        "sizes": {p.name: p.stat().st_size for p in dest.iterdir() if p.suffix in (".wasm", ".data")},
    }, indent=1), encoding="utf-8")
    mark_done(dest, version)


CIRCUIT_SW_KILL = """// FoCT Virtual Labs: CircuitJS is served by the lab server, so its offline service worker is
// not used. Its original worker deleted every Cache Storage entry of the site (including
// JupyterLite's), so this replacement removes its own cache and unregisters itself.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("circuitjs-cache")) await caches.delete(key);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
})()));
"""


# The app's folder, one name for all versions (CircuitJS puts a number of its own in it): exam mode and the examples
# page hide the ready-made circuits by this name (server/exam_mode.py, server/builtin.py).
CIRCUIT_DIR = "circuitjs116"


def circuit_archive():
    """The offline desktop build. Its site keeps only the newest version: when ours is gone, the one there now is used."""
    site, name = "https://www.falstad.com/circuit/offline/", f"circuitjs1-{CIRCUITJS_VERSION}-linux64.tgz"
    try:
        return download(site + name, name)
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    with urllib.request.urlopen(urllib.request.Request(site, headers={"User-Agent": UA}), timeout=60) as r:
        there = re.findall(r"circuitjs1-[\w.]+-linux64\.tgz", r.read().decode("utf-8", "replace"))
    if not there:
        raise RuntimeError(f"CircuitJS {CIRCUITJS_VERSION} is no longer at {site}, and no other version was found there")
    log(f"  version {CIRCUITJS_VERSION} is no longer offered; using {there[-1]}")
    return download(site + there[-1], there[-1])


def patch_circuit(dest):
    """The folder's name (see CIRCUIT_DIR), no service worker (see CIRCUIT_SW_KILL) and no Dropbox import (the lab may
    be offline)."""
    folder = next((p for p in dest.glob("circuitjs*") if p.is_dir()), None)
    if not folder or not (folder / "setuplist.txt").is_file() or not (folder / "circuits").is_dir():
        raise RuntimeError("CircuitJS changed: its list of ready-made circuits has moved, so exam mode would not hide it")
    old = folder.name
    if old != CIRCUIT_DIR:
        folder.rename(dest / CIRCUIT_DIR)
        if (dest / f"{old}.html").is_file():
            (dest / f"{old}.html").rename(dest / f"{CIRCUIT_DIR}.html")
    n1 = n2 = n3 = 0
    for p in [*dest.glob("*.html"), *(dest / CIRCUIT_DIR).glob("*.js")]:
        text = p.read_text(encoding="utf-8")
        s = text.replace(old, CIRCUIT_DIR)
        s, n = re.subn(r"`serviceWorker`in navigator&&location\.protocol===`file:`", "false", s)
        n1 += n
        s, n = re.subn(r"else if\(`serviceWorker`in navigator\)\{let registerServiceWorker",
                       "else if(false){let registerServiceWorker", s)
        n2 += n
        s, n = re.subn(r"s\.addMenuItem\(this\.importFromDropboxItem,iconHtml\([^)]*\),`file`,`importfromdropbox`\)",
                       "void 0", s)
        n3 += n
        if s != text:
            p.write_text(s, encoding="utf-8")
    if (n1, n2) != (1, 1):
        raise RuntimeError("CircuitJS changed: could not disable its service worker")
    if n3 != 1:
        log("  note: Dropbox menu item not found (CircuitJS changed?)")
    (dest / "service-worker.js").write_text(CIRCUIT_SW_KILL, encoding="utf-8")


def setup_circuit():
    """Falstad CircuitJS (GPL-2.0): the web app inside the offline desktop build."""
    dest = WEB / "apps" / "circuit"
    if is_done(dest, CIRCUITJS_VERSION + "+nosw1"):
        return log("  already installed")
    arc = circuit_archive()
    fresh_dir(dest)
    prefix = "circuitjs1/resources/app/war/"
    with tarfile.open(arc, "r:gz") as tf:
        for m in tf.getmembers():
            if not m.isfile() or not m.name.startswith(prefix):
                continue
            rel = m.name[len(prefix):]
            if any(p.startswith("._") for p in rel.split("/")):
                continue   # macOS metadata files
            out = dest / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(tf.extractfile(m).read())
    # Our entry page: same app without the Dropbox script and web manifest (offline lab).
    page = (dest / "circuitjs.html").read_text(encoding="utf-8")
    page = re.sub(r'\s*<link rel="manifest"[^>]*>', "", page)
    page = re.sub(r'\s*<!--[^>]*dropbox[^>]*-->', "", page, flags=re.I)
    page = re.sub(r'\s*<script[^>]*dropbox[^>]*></script>', "", page, flags=re.I)
    page = page.replace("<title>CircuitJS</title>",
                        "<title>Circuit Simulator · FoCT Virtual Labs</title>\n"
                        '  <link rel="icon" type="image/png" href="/assets/brand/favicon-32.png">')
    (dest / "index.html").write_text(page, encoding="utf-8")
    patch_circuit(dest)
    mark_done(dest, CIRCUITJS_VERSION + "+nosw1")


# Pictures that some templates take from draw.io's server on the internet, and what they get in place of them: shapes and
# pictures that come with draw.io (pieces of a cell's style).
PEOPLE = "image=img/lib/clip_art/people/"
DRAWIO_PICTURES = {
    "Lightbulb-1448.svg": "shape=mxgraph.ios7.icons.lightbulb;fillColor=#F2A900;strokeColor=none;",
    "Racing_Flag-767.svg": "shape=mxgraph.ios7.icons.flag;fillColor=#333333;strokeColor=none;",
    "checkmark-689.png": "shape=mxgraph.basic.tick;fillColor=#009900;strokeColor=none;",
    "people-512.png": "shape=mxgraph.gmdl.users;fillColor=#000099;strokeColor=none;",
    "Essentials_Flash-596.svg": "shape=mxgraph.basic.flash;fillColor=#FFCC00;strokeColor=#CC9900;",
    "Tree-888.svg": "shape=mxgraph.floorplan.plant;fillColor=#66AA44;strokeColor=#336622;",
    "linkedin-1195.svg": "shape=mxgraph.webicons.linkedin;fillColor=#0077B5;strokeColor=none;",
    "facebook-1237.svg": "shape=mxgraph.webicons.facebook;fillColor=#4467AD;strokeColor=none;",
    "twitter-1126.svg": "shape=mxgraph.webicons.twitter;fillColor=#2AA3DF;strokeColor=none;",
    "price-571.svg": "image=img/lib/mscae/Tag.svg;",
    "female1-521.svg": PEOPLE + "Suit_Woman_128x128.png;",
    "matureman1-782.svg": PEOPLE + "Suit_Man_128x128.png;",
    "malecostume-520.svg": PEOPLE + "Suit_Man_Blue_128x128.png;",
    "maturewoman-3-795.svg": PEOPLE + "Suit_Woman_Blue_128x128.png;",
}


def drawio_templates(folder):
    """Leaves nothing in draw.io's templates that a lab without internet lacks: further shape libraries, the pictures
    above, a web font. The one of Arista goes: it consists of the maker's product photos. Returns what is left."""
    index = folder / "index.xml"
    text = re.sub(r'\sclibs="[^"]*"|\s*<clibs\b.*?</clibs>|\s*<template [^>]*"network/arista\.xml"[^>]*/>', "",
                  index.read_text(encoding="utf-8"), flags=re.S)
    index.write_text(text, encoding="utf-8")

    def unpack(m):
        return m[1] + urllib.parse.unquote(zlib.decompress(base64.b64decode(m[2]), -15).decode("utf-8")) + m[3]

    def local(m):
        new = DRAWIO_PICTURES.get(m[1])
        if not new:
            return m[0]
        gone = {"image"} | {part.split("=")[0] for part in new.split(";") if part}
        return 'style="' + "".join(part + ";" for part in m[0][7:-1].split(";")
                                   if part and part.split("=")[0] not in gone) + new + '"'
    left = []
    for name in re.findall(r'<template [^>]*?\burl="([^"]+)"', text):
        old = (folder / name).read_text(encoding="utf-8")
        new = re.sub(r"(<diagram[^>]*>)([^<\s][^<]*)(</diagram>)", unpack, old)
        if not re.search(r"icons\.diagrams\.net|fonts\.googleapis\.com", new):
            continue
        new = re.sub(r'style="[^"]*image=https://icons\.diagrams\.net/icon-cache1/[^/;"]+/([^;"]+)[^"]*"', local, new)
        new = re.sub(r'\sextFonts="[^"]*fonts\.googleapis\.com[^"]*"', "", new)
        (folder / name).write_text(new, encoding="utf-8")
        if re.search(r"icons\.diagrams\.net|fonts\.googleapis\.com", new):
            left.append(name)
    return left


def setup_drawio():
    dest = WEB / "apps" / "drawio"
    own = hashlib.sha1((inspect.getsource(drawio_templates) + repr(DRAWIO_PICTURES)).encode())
    settings = sorted((ROOT / "tools" / "drawio").iterdir())
    for p in settings:
        own.update(p.name.encode() + p.read_bytes().replace(b"\r\n", b"\n"))
    version = DRAWIO_VERSION + "+" + own.hexdigest()[:8]
    if is_done(dest, version):
        return log("  already installed")
    # The source archive has the finished web app too; draw.war, the ready-made package, is not published for every
    # version.
    arc = download(f"https://github.com/jgraph/drawio/archive/refs/tags/v{DRAWIO_VERSION}.zip",
                   f"drawio-v{DRAWIO_VERSION}.zip")
    fresh_dir(dest)
    top = f"drawio-{DRAWIO_VERSION}/"
    with zipfile.ZipFile(arc) as zf:
        safe_extract_zip(zf, dest, top + "src/main/webapp/", skip=("WEB-INF/", "META-INF/"))
        (dest / "LICENSE").write_bytes(zf.read(top + "LICENSE"))
    for p in settings:                            # PreConfig.js: offline; PostConfig.js: templates, saving, exams
        shutil.copy2(p, dest / ("" if p.name == "service-worker.js" else "js") / p.name)
    online = drawio_templates(dest / "templates")
    if online:
        log("  WARNING: these templates still have pictures from the internet: " + ", ".join(online))
    mark_done(dest, version)


OFFICE_FONTS = {
    # MS font file name in AllFonts.js -> open-licence, metric-compatible replacement
    "arial.ttf": "LiberationSans-Regular.ttf", "arialbd.ttf": "LiberationSans-Bold.ttf",
    "ariali.ttf": "LiberationSans-Italic.ttf", "arialbi.ttf": "LiberationSans-BoldItalic.ttf",
    "times.ttf": "LiberationSerif-Regular.ttf", "timesbd.ttf": "LiberationSerif-Bold.ttf",
    "timesi.ttf": "LiberationSerif-Italic.ttf", "timesbi.ttf": "LiberationSerif-BoldItalic.ttf",
    "cour.ttf": "LiberationMono-Regular.ttf", "courbd.ttf": "LiberationMono-Bold.ttf",
    "couri.ttf": "LiberationMono-Italic.ttf", "courbi.ttf": "LiberationMono-BoldItalic.ttf",
    "calibri.ttf": "Carlito-Regular.ttf", "calibrib.ttf": "Carlito-Bold.ttf",
    "calibrii.ttf": "Carlito-Italic.ttf", "calibriz.ttf": "Carlito-BoldItalic.ttf",
    "cambria.ttc": "Caladea-Regular.ttf", "cambriab.ttf": "Caladea-Bold.ttf",
    "cambriai.ttf": "Caladea-Italic.ttf", "cambriaz.ttf": "Caladea-BoldItalic.ttf",
}


# The editors write with the fonts of the PC, but list the 219 of the PC they were built on. The list now has the fonts
# that this PC has, and those that the lab has itself, for PDFs. Chinese fonts are not in __fonts_sort by these names.
FONT_LIST_JS = r"""window.FOCT_FONTS = (list) => {
  const c = document.createElement("canvas").getContext("2d");
  const width = (font) => { c.font = "40px " + font; return c.measureText("mmmmmmmmlli WQ&@ 0123").width; };
  const here = (name) => ["monospace", "serif"].some((other) => width(`"${name}", ${other}`) !== width(other));
  return list.filter(({ name }) => window.__fonts_sort.includes(name)
    && (/^(Arial|Calibri|Cambria|Courier New|Times New Roman)$/.test(name) || here(name)));
};
"""


SMARTART_SHA256 = "5561c661c80d2a996d4fd3fb49c056f23cb434d1d81632c22aa6372b22561c9f"


def office_fonts():
    """Fetch SIL-OFL fonts that stand in for Arial, Times, Courier, Calibri, Cambria."""
    out = {}
    arc = download("https://github.com/liberationfonts/liberation-fonts/files/7261482/"
                   "liberation-fonts-ttf-2.1.5.tar.gz", "liberation-fonts-ttf-2.1.5.tar.gz")
    with tarfile.open(arc, "r:gz") as tf:
        for m in tf.getmembers():
            base = m.name.split("/")[-1]
            if base.endswith(".ttf") and base.startswith("Liberation"):
                out[base] = tf.extractfile(m).read()
    for fam in ("Carlito", "Caladea"):
        for style in ("Regular", "Bold", "Italic", "BoldItalic"):
            f = f"{fam}-{style}.ttf"
            p = download(f"https://raw.githubusercontent.com/google/fonts/main/ofl/{fam.lower()}/{f}", f)
            out[f] = p.read_bytes()
    return out


def patch_office(dest):
    """English UI, FoCT branding, and new documents created from plain English templates."""
    def sub(path, pairs, required=True):
        s = path.read_text(encoding="utf-8")
        for old, new in pairs:
            if old not in s:
                if required:
                    raise RuntimeError(f"office patch: pattern not found in {path.name}: {old[:60]}")
                continue
            s = s.replace(old, new)
        path.write_text(s, encoding="utf-8")

    # 1. The editors were built with Chinese as the default language and its strings bundled in.
    #    An empty translation table keeps the English text that is built into the code.
    #    The official English table of the same release (7.4.1) is merged over it at start-up. The build
    #    also has texts that this release did not know yet (Trace Precedents, date filters, Morph ...);
    #    en-extra.json has those, without the editor's name where two or three editors share one.
    extra = json.loads((ROOT / "tools" / "office" / "en-extra.json").read_text(encoding="utf-8"))
    for app, short in (("documenteditor", "DE"), ("spreadsheeteditor", "SSE"), ("presentationeditor", "PE")):
        main = dest / "web-apps" / "apps" / app / "main"
        en = download(f"https://raw.githubusercontent.com/ONLYOFFICE/web-apps/v7.4.1.36/apps/{app}/main/locale/en.json",
                      f"onlyoffice-7.4.1-{app}-en.json")
        table = json.loads(en.read_text(encoding="utf-8"))
        own = dict(re.findall(r'"((?:Common|DE|SSE|PE)\.[\w.]+)":"((?:[^"\\]|\\.)*)"', (main / "app.js").read_text(encoding="utf-8")))
        table.update({k: v for k, v in extra.items() if k.startswith((short + ".", "Common."))})
        table.update({k: extra[k.partition(".")[2]] for k in own if k not in table and k.partition(".")[2] in extra})
        left = [k for k, v in own.items() if k not in table and re.search("[\u3400-\u9fff]", v)]
        if left:
            log(f"  {app}: {len(left)} texts have no English yet (tools/office/en-extra.json), such as {left[0]}")
        (main / "locale-en.js").write_text("window.FOCT_L10N=" + json.dumps(table, ensure_ascii=False) + ";\n" + FONT_LIST_JS,
                                           encoding="utf-8")
        sub(main / "app.js", [
            ('defLang="zh"', 'defLang="en"'),
            ("if(t&&(loadcallback=t),e){for(var i in l10n=e)",
             "if(t&&(loadcallback=t),e){e=Object.assign({},e,window.FOCT_L10N||{});for(var i in l10n=e)"),
            ("\u6e05\u9664\u5217\u8868</button>", "Clear list</button>"),
            # File > Feedback only sends a message that no page here receives
            ("caption:this.btnFeedbackCaption,", "caption:this.btnFeedbackCaption,visible:!1,"),
            # The list of fonts did not open: the picture with their names is in this build for Chinese only (it has
            # the English names too, drawn in the fonts themselves). See FONT_LIST_JS for what is in the list.
            ('(/^(zh|ja|ko)$/i.test(Common.Locale.getCurrentLanguage())?"_ea":"")', '"_ea"'),
            ("=window.__fonts_sort;i.sort(", "=window.__fonts_sort;i=window.FOCT_FONTS(i),i.sort("),
        ])
        # Insert > Date & Time and the footer of slides offered Chinese dates only. British English writes them as India does.
        if short != "SSE":
            sub(main / "app.js", [("this.lang=2052,", "this.lang=2057,"), ("this.cmbLang.setValue(2052)", "this.cmbLang.setValue(2057)"),
                                  ('?t.get("value"):2052,', '?t.get("value"):2057,')])
        # index_internal.html: the sheet inside other documents (Insert Spreadsheet, the data of a chart)
        for page in main.glob("index*.html"):
            if "reporter" not in page.name:
                sub(page, [("</head>", '<script src="locale-en.js"></script>\n</head>')])
        # Firefox has no window.chrome: a check for the "360" browser crashed the editors there.
        sub(main / "app.js", [("(chrome.account360?", "(window.chrome&&chrome.account360?")], required=False)
        # This build reports every opened document to 360's server (the editor, file type, load times,
        # memory use and a random browser ID kept in localStorage; not the contents or file names).
        # Students' documents must not be reported anywhere: the beacon is switched off, and the two
        # values it needs no longer break the page (no crypto.subtle on plain-HTTP pages, no
        # performance.memory in Firefox).
        sub(main / "app.js", [
            ('basePath:"https://dd.browser.360.cn/static/a/"', 'basePath:""'),
            ('e=this.basePath+t+"?"+jQuery.param(i);(new Image).src=e}', 'e=this.basePath+t+"?"+jQuery.param(i);void e}'),
            ('t=await crypto.subtle.digest("SHA-1",t)', 't=crypto.subtle?await crypto.subtle.digest("SHA-1",t):t'),
            ("performance.memory.usedJSHeapSize", "(performance.memory||{usedJSHeapSize:0}).usedJSHeapSize"),
        ], required=False)
    # Download as: this converter was built without RTF and EPUB, and text files are always UTF-8 (tools/office/foct.js),
    # so no list of encodings, with a Chinese one on top, is needed.
    sub(dest / "web-apps" / "apps" / "documenteditor" / "main" / "app.js", [
        ('{name:"RTF",imgCls:"rtf",type:Asc.c_oAscFileType.RTF},', ""),
        ('{name:"EPUB",imgCls:"epub",type:Asc.c_oAscFileType.EPUB},', ""),
        ('e==Asc.c_oAscFileType.TXT?Common.NotificationCenter.trigger("download:advanced",'
         'Asc.c_oAscAdvancedOptionsID.TXT,this.api.asc_getAdvancedOptions(),2,o):this.api.asc_DownloadAs(o)',
         "this.api.asc_DownloadAs(o)"),
    ])
    sub(dest / "web-apps" / "apps" / "presentationeditor" / "main" / "app.js",
        [('textDownloadAs:"\u53e6\u5b58\u4e3a"', 'textDownloadAs:"Download as"')])
    # While a formula is typed, the list of functions opens a moment later: by then the next letter may have closed
    # it already. It came up all the same, "ABS" on top, and Enter put "ABS(" into a finished =SUM(A1:A2).
    sheet = dest / "web-apps" / "apps" / "spreadsheeteditor" / "main"
    sub(sheet / "app.js", [
        ("Common.UI.Menu.Manager.hideAll(),_.delay(function(){c.isVisible()||c.show(),c.scroller&&(c.scroller.update({alwaysVisibleY:!0}),c.scroller.scrollTop(0)),n&&r.cellEditor.focus(),",
         "Common.UI.Menu.Manager.hideAll(),clearTimeout(r.funcTimer),r.funcTimer=_.delay(function(){c.isVisible()||c.show(),c.scroller&&(c.scroller.update({alwaysVisibleY:!0}),c.scroller.scrollTop(0)),n&&r.cellEditor.focus(),"),
        ("else this.documentHolder.funcMenu.hide()},onFormulaInfo:",
         "else clearTimeout(this.funcTimer),this.documentHolder.funcMenu.hide()},onFormulaInfo:"),
    ])
    # The currencies to choose from: the Rupee in place of the Yuan.
    sub(sheet / "app.js", [("{caption:e.txtYuan,value:2052}", '{caption:"\u20b9 Rupee",value:16393}')])
    # The help of the functions is there in Chinese only. The arguments are the same in every language.
    lang = sheet / "resources" / "formula-lang"
    about = json.loads((ROOT / "tools" / "office" / "functions-en.json").read_text(encoding="utf-8"))
    funcs = json.loads((lang / "zh_desc.json").read_text(encoding="utf-8"))
    (lang / "en_desc.json").write_text(json.dumps({
        k: {"a": v["a"] if v["a"].isascii() else "([rows]; [columns]; [min]; [max]; [integer])", "d": about.get(k, "")}
        for k, v in funcs.items()}), encoding="utf-8")
    sub(dest / "web-apps" / "apps" / "presentationeditor" / "main" / "app.reporter.js",
        [(";chrome.runtime&&chrome.runtime.onMessage?", ";window.chrome&&chrome.runtime&&chrome.runtime.onMessage?")],
        required=False)
    # Fonts missing locally (DengXian, Symbol, Wingdings: not redistributable) were fetched from
    # 360's server, and the extension build loads SmartArt from there too: both now stay on the lab
    # server. The font loader tells its second try by the address, so the second address must be
    # recognisable; it does not exist, and after three tries the editor uses a substitute font, as
    # it always did on an offline lab network.
    for js in (dest / "sdkjs").rglob("sdk-all*.js"):
        sub(js, [('"https://bangong.360.cn/office/fonts/"', '"/apps/office/fonts-fallback/"'),
                 ('.includes("bangong.360.cn")', '.includes("/fonts-fallback/")'),
                 ('"https://bangong.360.cn/office/SmartArts/"', '"/apps/office/sdkjs/common/SmartArts/"')], required=False)
    # SmartArt: the build has the code for it, but not the drawings. ONLYOFFICE's file for 7.4.1 is also that of the first 7.5.0.
    art = download("https://raw.githubusercontent.com/ONLYOFFICE/sdkjs/v7.4.1.36/common/SmartArts/SmartArts.bin",
                   "onlyoffice-7.4.1-SmartArts.bin")
    if hashlib.sha256(art.read_bytes()).hexdigest() != SMARTART_SHA256:
        art.unlink()
        raise RuntimeError("the SmartArt drawings that arrived are not the tested file: run setup again")
    (dest / "sdkjs" / "common" / "SmartArts").mkdir(exist_ok=True)
    shutil.copy2(art, dest / "sdkjs" / "common" / "SmartArts" / "SmartArts.bin")
    # Letters of equations, emoji, and Indian scripts: see tools/office/letters.js.
    one = re.compile(r"\bString\.fromCharCode\((?=[^(),]*\)|[^(),]*\([^(),]*\)[^(),]*\))")      # calls with one character only
    letters = (ROOT / "tools" / "office" / "letters.js").read_text(encoding="utf-8")
    for js in (dest / "sdkjs").glob("*/sdk-all*.js"):
        s = one.sub("foctChar(", js.read_text(encoding="utf-8"))
        first = js.name == "sdk-all-min.js"
        for old, new, times in (
                [(r"(\w+(?:\.\w+)? ?= ?function ?\((?:\w+, ?){5}(\w+))(\) ?\{\s*\w+(?:\.\w+)?\(\w+, ?\w+\)[;,]\s*\w+(?:\.\w+)?\(\2 ?- ?29(?:, ?0){4}\)[;,]"
                  r"\s*\w+\.\w+\(\w+\.\w+\(\w+\), ?\w+, ?)1,", r"\1, foct\3foct || 1,", 1)] if first else
                # words are measured piece by piece, and the first character of a piece draws it
                [(r"for\(let (\w+)=0;\1<(this\.\$?\w+)\.length;\1\+\+\)\{const (\w+)=\2\[\1\]\.(\w+),(\w+)=foctChar\(\3\),(.{0,140}?),\3\)\}",
                  r"const foct=foctPieces(\2.map(o=>o.\4));for(let \1=0,foctN;\1<\2.length;\1+=foctN){for(foctN=1;foct[\1+foctN]==='';foctN++);"
                  r"const \3=\2[\1].\4,\5=foct[\1];(foctN>1||\2[\1].foct)&&(\2[\1].foct=foctN>1?\5:'');const \6,foctN>1?foctCode(\5):\3,foctN)}", 1),
                 (r"(const \w+=)(foctChar\(this\.\w+\);\s*\w+\.\w+\()", r"\1this.foct||\2", 2),
                 (r"if\(65535>=(\w+)\)\s*(return this\.\w+\(foctChar\(\1\),)", r"\2", js.parent.name != "cell")]):
            s, found = re.subn(old, new, s, flags=re.S)
            if found != times:
                raise RuntimeError(f"office patch: {found} places instead of {int(times)} in {js.parent.name}/{js.name}: {old[:70]}")
        js.write_text((letters if first else "") + s, encoding="utf-8")
    for js in (dest / "sdkjs").glob("*/sdk-all.js"):
        s = js.read_text(encoding="utf-8")
        # The editors measure each character with the browser's canvas at a 3686.4 px font size.
        # Firefox measures canvas text at no more than 2000 px, so there every word came out about
        # half as wide and text was drawn squeezed together. Measuring at half the size and
        # doubling gives exactly the same numbers in Edge and Chrome, and the right ones in Firefox.
        s, n = re.subn(r"\$\{3686\.4\}px(.{0,600}?)Math\.round\(10\*", r"${1843.2}px\1Math.round(20*", s, flags=re.S)
        # The boxes of single letters, for equations, drop caps and charts: see foctBox in tools/office/letters.js.
        at = re.search(r"function\(f,g,h\)\{var (\w+)=this\.([\w$]+);if\(\1\.([\w$]+)!=f\|\|\s*\1\.([\w$]+)!=g\|\|\s*\1\.([\w$]+)!=h\)", s)
        now = ",".join(f"this.{at[2]}.{at[k]}" for k in (3, 4, 5)) if at else ""       # the font, its size and style
        s, boxes = re.subn(r"var g=(?=this\.[\w$]+\.[\w$]+\(f,!0\);\s*f=25\.4\*g\.[\w$]+/\s*72;\s*return null==g\.[\w$]+\.[\w$]+\?"
                           r"\{([\w$]+):f,\s*([\w$]+):[^,]+,\s*([\w$]+):[^,]+,\s*([\w$]+):[^,]+,\s*([\w$]+):0,\s*([\w$]+):0\})",
                           lambda m: f"return foctBox(f,{now},{json.dumps(m.groups())});var g=", s)
        s, more = re.subn(r"(\w)=this\.[\w$]+\(foctChar\(\1\)\);\s*return\{([\w$]+):25\.4\*\1\.width/\s*72,\s*([\w$]+):25\.4\*\(\1\.actualBoundingBoxAscent-\1\.actual"
                          r"BoundingBoxDescent\)/72,\s*([\w$]+):25\.4\*\1\.actualBoundingBoxAscent/72\}",
                          lambda m: f"return foctBox({m[1]},{now},{json.dumps([m[2], m[4], m[3]])})", s)
        if (boxes, more) != (2, 1) or not at:
            raise RuntimeError(f"office patch: letter boxes in {js.parent.name}: {boxes} and {more} places instead of 2 and 1")
        # A font that this PC does not have: one of its kind in its place (foctFont in tools/office/letters.js).
        s, fonts = re.subn(r"\$\{(\w+(?:\.[\w$]+(?:\(\))?)+)\}, SimSun", r"${foctFont(\1)}", s)
        if fonts != (6 if js.parent.name == "cell" else 5):
            raise RuntimeError(f"office patch: {fonts} places in {js.parent.name} where the canvas gets a font")
        s, listed = re.subn(r"(this\.[\w$]+=function\(t\)\{if\(b!==this\.([\w$]+)\[t\]\)return this\.\2\[t\];var (\w)=new \w+;\3\.[\w$]+=)t;", r"\1foctListed(t);", s)
        if listed != 1:
            raise RuntimeError(f"office patch: {listed} places in {js.parent.name} where a font is looked up")
        # What an editor does not show it must not drop from the file. These two are kept as they are and given back:
        # - where a gradient starts and ends (gradients from a corner came back as gradients from the middle)
        # - the 3-D settings of pictures and shapes: perspective, bevel, depth
        way = re.search(r"this\.[\w$]+=function\(\)\{var (\w)=new AscFormat\.[\w$]+,\s*(\w)=this\.stream,(\w)=\2\.([\w$]+)\+\2\.[\w$]+\(\)\+4;for\(\2\.[\w$]+\(1?\);;\)"
                        r"\{var (\w)=\2\.([\w$]+)\(\);if\(\5==\w\)break;switch\(\5\)\{case 0:\1\.[\w$]+\(\2\.\6\(\)\)\}\}(?=\2\.([\w$]+)\(\3\);\s*return \1\})", s)
        out = re.search(r"\w\.path&&\(\w\.[\w$]+\(2\),\w\.([\w$]+)\(\w\),", s)
        if not way or not out:
            raise RuntimeError(f"office patch: gradients were not found in {js.parent.name}")
        path, stream, end, place, _, byte, seek = way.groups()
        s = s.replace(way[0], f"{way[0]}for({path}.foct=[];{stream}.{place}<{end};){path}.foct.push({stream}.{byte}());")

        def keep(stream, skip, kind):                # foctKeep: tools/office/letters.js
            return f'foctKeep({stream},"{place}","{byte}","{seek}",()=>{skip},{kind})'

        def give(stream, what):
            return f"({what}||[]).forEach(o=>{stream}.{out[1]}(o))"
        for old, new, times in (
                (r"(case 2:(\w)\.fill\.[\w$]+\(this\.[\w$]+\(\)\);break;case 3:)((\w)\.[\w$]+\(\));break;",
                 lambda m: f"{m[1]}{{const o={keep(m[4], m[3], 3)};{m[2]}.fill.path&&({m[2]}.fill.path.foctEnd=o);break}}", 1),
                (r"(\w)\.path&&\(((\w)\.[\w$]+\(2\),\3\.[\w$]+\(\w\),\3\.[\w$]+\(0,\1\.path\.path\),\3\.[\w$]+\(\w\)),(\3\.[\w$]+\(\))\)",
                 lambda m: f"{m[1]}.path&&({m[2]},{give(m[3], m[1] + '.path.foct')},{m[4]},{give(m[3], m[1] + '.path.foctEnd')})", 1),
                (r"([\w$]+\.prototype\.[\w$]+=function\(\)\{var (\w)=new [\w$]+;\2\.path=this\.path;)(return \2\})", r"\1\2.foct=this.foct;\2.foctEnd=this.foctEnd;\3", 1),
                (r"(this\.[\w$]+=function\((\w)\)\{var (\w)=this\.stream,(?:(?!=function).){1,900}?)case 5:(\w)=(\3\.[\w$]+\(\));(\3\.[\w$]+)\(\4\);\s*break;case 6:\4=\5;\6\(\4\);break;",
                 lambda m: f"{m[1]}case 5:case 6:({m[2]}.foct||=[]).push(...{keep(m[3], f'{m[6]}({m[5]})', m[4])});break;", 2),
                (r"((\w)\.[\w$]+\(3,\s*(\w)\.[\w$]+,\s*\2\.[\w$]+\);)(\s*\(\3=\3\.[\w$]+\)&&\(\3\.([\w$]+)\?\s*\2\.[\w$]+\(4,\s*\3\.\5,\s*\2\.[\w$]+\):\s*\3\.([\w$]+)&&\s*\2\.[\w$]+\(4,\s*\3\.\6,\s*\2\.[\w$]+\)\))\}",
                 lambda m: f"{m[1]}const foct={m[3]}.foct;{m[4]};{give(m[2], 'foct')}}}", 1),
                (r"(\w+\.prototype\.[\w$]+=function\(\)\{var (\w)=new \w+;\2\.[\w$]+\(this\.[\w$]+\);)(this\.([\w$]+)&&\(\2\.[\w$]+\(this\.\4\.[\w$]+\(\)\),\s*\2\.\4\.[\w$]+\(\2\)\);)",
                 r"\1\2.foct=this.foct;\3", 1)):
            s, found = re.subn(old, new, s, flags=re.S)
            if found != times:
                raise RuntimeError(f"office patch: {found} places instead of {times} in {js.parent.name} for what it does not show: {old[:60]}")
        if js.parent.name == "word":
            s, dates = re.subn(r"('TIME \\\\@ \"'\+)(\w+\.[\w$]+\(\))(\+'\"')", r"\1foctPicture(\2)\3", s)
            if dates != 1:
                raise RuntimeError(f"office patch: {dates} places instead of 1 where dates are put in")
        # This build turns the theme font Calibri into 等线 (DengXian, the Chinese Office default)
        # and gives its built-in heading styles 等线 too. Windows outside China has no DengXian, so
        # new spreadsheets and slides showed SimSun. Calibri now stays Calibri.
        deng = s.count('"\\u7b49\\u7ebf')
        s = s.replace('"\\u7b49\\u7ebf Light"', '"Calibri Light"').replace('"\\u7b49\\u7ebf"', '"Calibri"')
        js.write_text(s, encoding="utf-8")
        log(f"  {js.parent.name}: text measuring fixed for Firefox in {n} places, {deng} DengXian defaults made Calibri")
    sub(dest / "sdkjs" / "slide" / "sdk-all.js", [
        # PowerPoint has some 40 transitions, this editor ten: slides with the others came back with a plain fade. They now
        # keep theirs, unless somebody picks another one here. (foct.js mends how the converter writes the newest ones.)
        ("A&&(t.ix=1,t.qo=0);", "A&&(t.ix=1,t.qo=0);t.foct={name:A,keys:z,values:v,kind:t.ix,option:t.qo};"),
        ("if(v=U){r.sg(0,v);", "const foct=v.foct;foct&&foct.kind===v.ix&&foct.option===v.qo&&(U=foct.name,A=foct.keys,Y=foct.values);if(v=U){r.sg(0,v);"),
        ("x.rwc=function(a){void 0!==a.ix&&null!==a.ix&&(this.ix=a.ix);", "x.rwc=function(a){void 0!==a.ix&&null!==a.ix&&(this.ix=a.ix,this.foct=a.foct);"),
        ("x.Ma=function(){var a=new Asc.CAscSlideTransition;", "x.Ma=function(){var a=new Asc.CAscSlideTransition;a.foct=this.foct;"),
        # The space between paragraphs in percent of a line, as every presentation of PowerPoint 2007 and 2010 has it (20 %
        # before each point): it was read, but neither shown nor saved, so the points moved together here and in the file.
        ("p.bc.dh=.00352777778*t}}break;", "p.bc.dh=.00352777778*t,p.bc.iZ=0}}break;"),
        ("p.bc.Vj=.00352777778*t}}break;", "p.bc.Vj=.00352777778*t,p.bc.nZ=0}}break;"),
        ("K=D.dh/.00352777778>>0,0>K&&(K=0),158400<K&&(K=158400),r.En(1,K)", "D.iZ&&!D.dh?r.En(0,D.iZ):(K=D.dh/.00352777778>>0,0>K&&(K=0),158400<K&&(K=158400),r.En(1,K))"),
        ("K=D.Vj/.00352777778>>0,0>K&&(K=0),158400<K&&(K=158400),r.En(1,K)", "D.nZ&&!D.Vj?r.En(0,D.nZ):(K=D.Vj/.00352777778>>0,0>K&&(K=0),158400<K&&(K=158400),r.En(1,K))"),
        ("function zP(a,b){", "function foctSpace(a,d){const o=d.tb.bc,own=a.ga.bc||{},before=o.nZ&&!o.Vj&&(void 0===own.Vj||own.nZ),after=o.iZ&&!o.dh&&(void 0===own.dh||own.iZ);"
         "if(!before&&!after)return;const letters=a.aa.flatMap(x=>x.ga?[x]:x.aa||[]).filter(x=>x.ga&&x.aa&&x.aa.length).map(x=>x.ga.Ab||d.cb.Ab),"
         "line=1.2*Math.max(...letters.length?letters:[d.cb.Ab])*25.4/72;before&&(o.Vj=line*o.nZ/1E5);after&&(o.dh=line*o.iZ/1E5)}function zP(a,b){"),
        ("else d=DP(a);e.ga=d;a.Jm||(", "else d=DP(a);e.ga=d;a.Jm||(foctSpace(a,d),"),
    ])
    # Once its fonts are in, the spreadsheet measures characters with its own font engine, which cannot read them here:
    # every width was 0, and numbers, being right-aligned, slid out of their cells. It draws them with the browser's
    # canvas, so it now measures with the canvas too. (Fonts that the engine can read are no way out: documents and
    # slides then draw the wrong letters.)
    # The same for equations in sheets, which it drew with that engine only. Cells: Indian scripts in pieces, as above.
    sub(dest / "sdkjs" / "cell" / "sdk-all.js", [
        ("da=a.Asc.editor?.sCd;", "da=!1;"),
        ("D4:function(k,r,q){if(!this.zSa){", "D4:function(k,r,q){if(!this.zSa){var c=this.ona?this.mIb:this.gla;this.mWc({hg:{Da:c.dga},"
         "Qd:1==(c.rja&1),He:2==(c.rja&2),Xb:c.G7});return this.lWc(foctChar(q),k,r);"),
        ("this.Gk.fillText(foctChar(u),B,E)", "this.Gk.fillText(u,B,E)"),
        ("for(var P=u.length,C=0;C<P;++C)B=u.charCodeAt?u.charCodeAt(C):u[C],B=160===B?32:B,a.IS_NATIVE_EDITOR?"
         "(a[\"native\"].PD_FillText(U,E,B),U+=r(this.Cce(b,3,B).width*this.Gla*96/25.4)):(this.zka(B,U,E),U+=this.bDb(foctChar(B)).width);",
         "for(B of foctPieces(Array.from(u,x=>x===160||x===\"\\xa0\"?32:x.charCodeAt?x.codePointAt(0):x)))B&&(this.zka(B,U,E),U+=this.bDb(B).width);"),
        ("const K=a.NATIVE_EDITOR_ENJINE!==b,da=!1;var wa=this.Rx.length;", "const K=a.NATIVE_EDITOR_ENJINE!==b,da=!1,foct=foctPieces(aa);var wa=this.Rx.length;"),
        ("ia=K||da?q.Cce(null,0,Oa):q.bDb(foctChar(Oa));", "ia=K||da?q.Cce(null,0,Oa):q.bDb(foct[va]);"),
        ("for(var k=0;k<d.length;k++)this.Dj.D4(f,g,d[k]),", "const foct=foctPieces(d);for(var k=0;k<d.length;k++)foct[k]&&this.Dj.D4(f,g,"
         "foct[k+1]===''?foctCode(foct[k]):d[k]),"),
        # In PDFs of sheets that are shrunk to fit the page, headers and footers stood too far to the right.
        ("Wa=x.Dj;Wa.Cr();Wa.x_(new AscCommon.YC)}", "Wa=x.Dj;Wa.Cr();const o=new AscCommon.YC;o.Nf=o.ag=Ra;Wa.x_(o)}"),
    ])
    # Asked for a PDF, the sheet sent its workbook, which this converter cannot lay out. Like documents and slides, it now
    # sends its pages as drawings; it has the code for that and used it in the desktop version only.
    sub(dest / "sdkjs" / "cell" / "sdk-all-min.js", [
        ("this.Ea.yih((function(){i.data=l.bH(n.nobase64)}))",
         "(513===r||521===r?(h=this,this.Ea.tRc((function(){i.data=h.Ea.Xee(h.Ea.amb(o.sO),null,o.sO).Dj.Memory.vGa()})))"
         ":this.Ea.yih((function(){i.data=l.bH(n.nobase64)})))")])
    # The lab's fonts cannot be read here (see above), so the drawings for a PDF asked for Arial in place of most fonts.
    # The converter can read them: it now gets the fonts by their own names.
    for ed, picker in (("word", "this.hHb.RVc(AscCommon.lA.EG),"), ("slide", "this.EMb.v3c(AscCommon.rA.Sx),"),
                       ("cell", "a.IS_NATIVE_EDITOR||this.Dj.u4f(d);")):
        sub(dest / "sdkjs" / ed / "sdk-all.js", [(picker, "")])
    # A file that comes back from its copy (tools/office/copies.js) is not saved yet, but the editors only save what was
    # changed since it was opened. Their history has a mark that says so in any case, until the next save: foctUnsaved()
    # sets it, and lets the editor look again. Such a save has no changes to send, and then the editor sends another message
    # than usual. What stands in for its server here did not know that one, and the editor waited for an answer for good.
    for ed, look in (("word", r"(\w+\.prototype)\.([\w$]+) = function \(\) \{\s*if \(\w+\.HAVE\(\) === true\) \{\s*this\.([\w$]+)\(true\);"
                              r"\s*\} else \{\s*this\.\3\(false\);\s*\}\s*this\.[\w$]+\(\);\s*\}(?=;)"),
                     ("slide", r"(\w+\.prototype)\.([\w$]+)=function\(\)\{!0===\w+\.HAVE\(\)\?this\.([\w$]+)\(!0\):this\.\3\(!1\),this\.[\w$]+\(\)\}"),
                     ("cell", r"(\w+\.prototype)\.([\w$]+)=function\(\)\{this\.[\w$]+\(AscCommon\.History\.HAVE\(\)\)\}")):
        history = (dest / "sdkjs" / ed / "sdk-all.js").read_text(encoding="utf-8")
        found = re.findall(r"([\w$]+)(?::|=)function\((\w)\)\{[^{}]{0,120}?return-1===this\.[\w$]+&&null===\2&&!1===this\.([\w$]+)\?", history)
        js = dest / "sdkjs" / ed / "sdk-all-min.js"
        s = js.read_text(encoding="utf-8")
        s, n = re.subn(look.replace("HAVE", re.escape(found[0][0]) if found else "none"),
                       lambda m: f"{m[0]},{m[1]}.foctUnsaved=function(){{AscCommon.History.{found[0][2]}=!0;this.{m[2]}()}}", s)
        message = re.search(r'case ?"clientLog":\s*\w+\.sdkLog\?\.verbose\("clientLog", ?(\w+)\.level', s)
        s, k = re.subn(r'case ?"saveChanges":(?=\s*\(\w+ ?= ?new )', lambda m: f'case"unLockDocument":if(!{message[1]}.isSave)break;{m[0]}', s)
        if len(found) != 1 or n != 1 or k != 1:
            raise RuntimeError(f"office patch: the mark for unsaved files was not found in {ed}")
        js.write_text(s, encoding="utf-8")
    for js in (dest / "assets").glob("index-*.js"):
        # The page was blank but for four buttons, and it kept them above an open file, cut in half, with a second scroll
        # bar. Its start page and its bar are now tools/office/start.html, .css and .js.
        s = js.read_text(encoding="utf-8")
        s, n = re.subn(r'const Z=document\.createElement\("input"\);.*?;u3\(\);i1&&',
                       lambda m: "window.onOpenFile=async i=>{const{removeLoading:t}=$A(),was=sA();try{lA({fileName:i.name,file:i,"
                       "url:window.URL.createObjectURL(i)}),await WA();const{fileName:a,file:o}=sA();await XA({file:o,fileName:a,"
                       "isNew:!o})}catch(e){lA(was);throw e}finally{t()}};i1&&", s, flags=re.S)      # was: what stays open keeps its name
        if n != 1:
            raise RuntimeError("office patch: the page's own start page was not found in " + js.name)
        # Opening goes through tools/office/foct.js as well: .doc, .ppt and .csv, old files with macros, clear messages.
        s, n = re.subn(r"(async convertDocument\(e\)\{).*?\}(?=async convertBinToDocumentAndDownload)",
                       r'\1return(await import("/apps/office/foct.js")).open(this,e)}', s, flags=re.S)
        if n != 1:
            raise RuntimeError("office patch: the opening of files was not found in " + js.name)
        js.write_text(s, encoding="utf-8")
        sub(js, [
            ('r=o1((t==null?void 0:t.type)||"")[0]||i.split(".").pop()||"",a=A3(r);', 'r=i.split(".").pop().toLowerCase();'),
            ('e.setAttribute("class","w-full h-full fixed top-0 left-0 bg-black/30 flex items-center justify-center z-[5]"),'
             'e.style.cssText=`\n    backdrop-filter: blur(2px);\n  `,', 'e.setAttribute("class","foct-opening"),'),
            # "Loading" stayed for good after a file that could not be opened.
            ('const{removeLoading:e}=$A();lA({fileName:"New_Document"+A,file:void 0}),await V2(),await q2(),await WA();'
             'const{fileName:i,file:t}=sA();await XA({file:t,fileName:i,isNew:!t}),e()};',
             'const{removeLoading:e}=$A();try{lA({fileName:"New_Document"+A,file:void 0}),await V2(),await q2(),await WA();'
             'const{fileName:i,file:t}=sA();await XA({file:t,fileName:i,isNew:!t})}finally{e()}};'),
            ("events:{onAppReady:", "events:{onDocumentStateChange:e=>window.foctOfficeState(e),onAppReady:"),
            ("onDocumentReady:()=>{", "onDocumentReady:()=>{window.foctOfficeReady(),"),      # for the copies of the open file
            # Sheets on a PC in India read 05/08/2026 as 5 August, write 12,34,567 and use the Rupee. Before, all were American.
            ("lang:window.navigator.language", 'lang:"en",region:/^Asia\\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat()'
             '.resolvedOptions().timeZone)?"en-IN":window.navigator.language'),
            ("`文件保存成功：${i}`", "`Saved ${i} on this computer`"),
            ("`文档操作失败：${e.message}`", "`Could not open the document: ${e.message}`"),
            ('"文档操作失败："', '"Could not open the document: "'),
            ('"无效的文件对象"', '"Invalid file"'),
            ('"无法加载编辑器组件。请确保已正确安装 OnlyOffice API。"',
             '"The office editor could not be loaded. Please refresh the page."'),
            ('"文档加载完成："', '"Document loaded: "'),
            # Saving goes through tools/office/foct.js: PDFs with text in them, CSV files that work, printing, a message
            # when it fails.
            ("await J2(i.data,r,W2[t.outputformat])}(e=window.editor)==null||e.sendCommand({command:\"asc_onSaveCallback\",data:{err_code:0}})",
             'A.reply=await(await import("/apps/office/foct.js")).save(cA,i.data,r,W2[t.outputformat],t)}'
             '(e=window.editor)==null||e.sendCommand({command:"asc_onSaveCallback",data:A.reply||{err_code:0}})'),
            # Pictures other than PNG were shown, but not there when the file was saved: the converter did not get them.
            ("qA[`media/${o}`]=m,", "qA[`media/${o}`]=m,cA.initialize().then(x=>x.FS.writeFile(`/working/media/${o}`,a)),"),
            # 2. New files: open our blank templates (Calibri; A4 documents, 16:9 slides) instead of the built-in Chinese ones.
            ("if(e){const n=Z2[`.${r}`];if(!n)throw new Error(`不支持的文件类型：${r}`);o={bin:n}}",
             'if(e){const n=await(await fetch("/apps/office/templates/blank."+r)).blob();o=await K2(new File([n],i))}'),
        ])
    sub(dest / "index.html", [
        ("<title></title>", "<title>Office &middot; FoCT Virtual Labs</title>"),
        ('<link href="/apps/office/img/64.png" rel="shortcut icon" />',      # Microsoft's old Office logo
         '<link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon-32.png">\n'
         '    <script type="module" src="/apps/office/start.js"></script>'),
        ("  </head>", '    <link rel="stylesheet" href="/assets/css/foct.css">\n    <style>\n'
         + (ROOT / "tools" / "office" / "start.css").read_text(encoding="utf-8") + "    </style>\n  </head>"),
        ("  <body>\n", "  <body>\n" + (ROOT / "tools" / "office" / "start.html").read_text(encoding="utf-8")),
    ])
    (dest / "img" / "64.png").unlink()
    for name in ("foct.js", "start.js", "copies.js"):
        shutil.copy2(ROOT / "tools" / "office" / name, dest / name)
    (dest / "templates").mkdir(exist_ok=True)
    for f in (ROOT / "tools" / "office").glob("blank.*"):
        shutil.copy2(f, dest / "templates" / f.name)


def setup_office():
    dest = WEB / "apps" / "office"
    own = hashlib.sha1(inspect.getsource(patch_office).encode())      # the patches and what tools/office adds are part of the build
    for p in sorted((ROOT / "tools" / "office").iterdir()):
        own.update(p.name.encode() + p.read_bytes().replace(b"\r\n", b"\n"))
    version = "ranuts-document-gh-pages-2025-10-23+openfonts+en4+ff2+notrack2+calibri+a4+cellwidths+fnlist+save+fontlist+india+letters+media+smartart+start+boxes+keep+" + own.hexdigest()[:8]
    if is_done(dest, version):
        return log("  already installed")
    arc = download(OFFICE_ZIP, "ranuts-document-gh-pages.zip")
    fresh_dir(dest)
    with zipfile.ZipFile(arc) as zf:
        safe_extract_zip(zf, dest, strip="document-gh-pages/", skip=("fonts/",))
    # The build expects to live at /document/ - move it to /apps/office/.
    for p in [dest / "index.html", *(dest / "assets").glob("index-*.js")]:
        s = p.read_text(encoding="utf-8")
        p.write_text(s.replace("/document/", "/apps/office/"), encoding="utf-8")
    patch_office(dest)
    # Replace bundled Microsoft fonts with open, metric-compatible ones.
    allfonts = (dest / "sdkjs" / "common" / "AllFonts.js").read_text(encoding="utf-8")
    files = re.search(r"__fonts_files=\[(.*?)\]", allfonts, re.S).group(1)
    files = [f.strip().strip('"').split("\\")[-1].lower() for f in files.split('",')]
    fonts = office_fonts()
    (dest / "fonts").mkdir(exist_ok=True)
    placed = {}
    for idx, fname in enumerate(files):
        repl = OFFICE_FONTS.get(fname)
        if repl and repl in fonts:
            (dest / "fonts" / f"{idx:03d}").write_bytes(fonts[repl])
            placed[f"{idx:03d}"] = repl
    (dest / "fonts" / "list.json").write_text(json.dumps(placed), encoding="utf-8")  # for foct.js
    for f in ("symbol.ttf",):
        pass  # symbol/wingdings are not redistributable; editors fall back gracefully
    log(f"  placed {len(placed)} open fonts")
    mark_done(dest, version)


# Pure-Python packages that Pyodide does not ship but labs often use. They are stored on the
# lab server and installed on demand (Python IDE: on import; notebooks: %pip install ...).
#   import name: (PyPI project, [PyPI dependencies to bundle], [Pyodide packages it needs])
PY_EXTRAS = {
    "seaborn": ("seaborn", [], ["numpy", "pandas", "matplotlib"]),
    "openpyxl": ("openpyxl", ["et_xmlfile"], []),
    "plotly": ("plotly", [], ["narwhals", "packaging"]),
    "tabulate": ("tabulate", [], []),
    "xlsxwriter": ("XlsxWriter", [], []),
    "prettytable": ("prettytable", [], ["wcwidth"]),
    "ipywidgets": ("ipywidgets", ["comm", "widgetsnbextension", "jupyterlab_widgets"], ["traitlets", "ipython"]),
}


def pypi_wheel(project):
    """Download the newest pure-Python wheel of a PyPI project into the cache."""
    req = urllib.request.Request(f"https://pypi.org/pypi/{project}/json", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        meta = json.load(r)
    for u in meta["urls"]:
        if u["packagetype"] == "bdist_wheel" and u["filename"].endswith("-none-any.whl") and "py3" in u["filename"]:
            return download(u["url"], u["filename"])
    raise RuntimeError(f"no pure-Python wheel for {project}")


def setup_pywheels():
    dest = WEB / "runtimes" / "pywheels"
    version = "1:" + ",".join(sorted(PY_EXTRAS))
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    index = {}
    for name, (project, deps, pyo) in PY_EXTRAS.items():
        wheels = []
        for proj in [project, *deps]:
            w = pypi_wheel(proj)
            shutil.copy2(w, dest / w.name)
            wheels.append(w.name)
        index[name] = {"name": project, "wheels": wheels, "pyodide": pyo}
    (dest / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    mark_done(dest, version)


# R comes with these packages itself
R_BASE = {"R", "base", "compiler", "datasets", "graphics", "grDevices", "grid", "methods", "parallel", "splines", "stats",
          "stats4", "tcltk", "tools", "utils"}


def r_packages(names, listing):
    """The packages of these names and all that they need: {name: (version, needs)}, as R's server for browsers lists them.
    A package that lacks something there is left out, with a warning."""
    listed = {}
    for m in re.finditer(r"^Package: *(\S+)\n((?:.+\n)*)", listing, re.M):
        f = dict(re.findall(r"^(\w+): *((?:.*\n(?:[ \t].*\n)*))", m[2], re.M))
        needs = {n for k in ("Depends", "Imports")
                 for n in re.findall(r"([A-Za-z][\w.]*) *(?:\([^)]*\))? *(?:,|$)", " ".join(f.get(k, "").split()))}
        listed[m[1]] = f["Version"].strip(), sorted(needs - R_BASE)
    chosen = {}

    def add(name, path=()):                       # -> what is missing, or None
        if name in chosen or name in path:
            return None
        if name not in listed:
            return name
        for need in listed[name][1]:
            missing = add(need, (*path, name))
            if missing:
                return missing
        chosen[name] = listed[name]
        return None
    for name in names:
        missing = add(name)
        if missing:
            log(f"  WARNING: {name} is left out: R's server for browsers does not have {missing}")
    return dict(sorted(chosen.items()))


def trim_r_package(data):
    """An R package for browsers, a .tgz with a list of its files at the end, without what a lab does not use: long
    documentation, pictures, and headers for C++ compilers. The help for each function stays."""
    out = io.BytesIO()
    files = []

    def add(new, name, body):                     # -> where its content starts
        info = tarfile.TarInfo(name)
        info.size = len(body)
        new.addfile(info, io.BytesIO(body))
        return out.tell() - (len(body) + 511) // 512 * 512
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as old, tarfile.open(fileobj=out, mode="w") as new:
        for m in old.getmembers():
            name = m.name.split("/", 1)[-1]
            if m.isfile() and not re.match(r"\.vfs-index\.json$|(doc|html|include|demo|tests|po)/|help/figures/|logo\.", name):
                body = old.extractfile(m).read()
                start = add(new, m.name, body)
                files.append({"filename": "/" + name, "start": start, "end": start + len(body)})
        index = json.dumps({"files": files, "gzip": True, "remote_package_size": out.tell()}).encode("utf-8")
        start = add(new, ".vfs-index.json", index)
    # The last 16 bytes say where the list is
    return gzip.compress(out.getvalue() + struct.pack(">4i", 2003133010, 0, start // 512, len(index)), 9, mtime=0)


def setup_webr():
    """R for browsers (webR), for the R lab."""
    dest = WEB / "runtimes" / "webr"
    if is_done(dest, WEBR_VERSION):
        return log("  already installed")
    fresh_dir(dest)
    with tarfile.open(npm_tarball("webr", WEBR_VERSION), "r:gz") as tf:
        safe_extract_tar(tf, dest, strip="package/dist/",
                         only=["R.js", "R.wasm", "libRblas.so", "libRlapack.so", "webr-worker.js", "vfs/"])
        safe_extract_tar(tf, dest, strip="package/", only=["LICENSE.md"])
    for p in dest.rglob("*.map"):
        p.unlink()
    mark_done(dest, WEBR_VERSION)


def setup_rpackages():
    """The packages of tools/r-packages.txt, and all that they need, in the versions that R's server for browsers has now."""
    dest = WEB / "runtimes" / "rpackages"
    names = re.sub(r"#.*", "", (ROOT / "tools" / "r-packages.txt").read_text(encoding="utf-8")).split()
    own = hashlib.sha1((" ".join(names) + inspect.getsource(trim_r_package)).encode()).hexdigest()[:8]
    if is_done(dest, f"{WEBR_VERSION}+{own}"):
        return log("  already installed")
    fresh_dir(dest)
    with urllib.request.urlopen(urllib.request.Request(R_PACKAGES_URL + "PACKAGES", headers={"User-Agent": UA}), timeout=60) as r:
        packages = r_packages(names, r.read().decode("utf-8", "replace"))
    log(f"  downloading {len(packages)} R packages ...")

    def fetch(item):
        name, (version, needs) = item
        file = f"{name}_{version}.tgz"
        data = trim_r_package(download(R_PACKAGES_URL + file, "r/" + file, quiet=True).read_bytes())
        (dest / file).write_bytes(data)
        return name, [version, needs, len(data)]
    with ThreadPoolExecutor(8) as pool:
        listed = dict(pool.map(fetch, packages.items()))
    (dest / "list.json").write_text(json.dumps({"packages": listed}, separators=(",", ":")), encoding="utf-8")
    log(f"  R packages: {sum(p[2] for p in listed.values()) >> 20} MB")
    mark_done(dest, f"{WEBR_VERSION}+{own}")


# Run in the notebook kernel when it starts (see patch_kernel). Students know "!pip install" from Colab:
# here it works like "%pip install". Other shell commands, and modules the lab does not have, get a
# plain explanation instead of "OSError: Not available" or a bare ModuleNotFoundError.
KERNEL_HINTS = r'''
def _foct_kernel_hints():
    import re, sys
    import pyodide_kernel
    from IPython.utils.text import SList

    shell = pyodide_kernel.ipython_shell
    bang_pip = re.compile(r"^(\s*)!\s*(?:pip3?|python3?\s+-m\s+pip|py\s+-m\s+pip)\s+install\b")

    async def bang_pip_as_magic(lines):
        return [bang_pip.sub(r"\1%pip install", line) for line in lines]

    pyodide_kernel.kernel_instance.lite_transform_manager.line_transforms.insert(0, bang_pip_as_magic)

    note = ("Hint: shell commands (!...) cannot run here: this lab runs inside the browser and has no terminal.\n"
            "To install a package, use %pip install <name>. Most packages need no install: just import them.")

    def system(cmd, *args, **kwargs):
        print(note, file=sys.stderr)

    def getoutput(cmd, *args, **kwargs):
        print(note, file=sys.stderr)
        return SList()

    shell.system = system
    shell.getoutput = getoutput

    def in_lab(name):
        import json
        import pyodide_js
        from pyodide.http import open_url
        try:
            if name in json.loads(open_url("/runtimes/pywheels/index.json").read()):
                return True
            return any(name in p.get("imports", []) for p in pyodide_js.lockfile.packages.to_py().values())
        except Exception:
            return False

    def missing_module(self, etype, value, tb, tb_offset=None):
        name = (getattr(value, "name", None) or "").split(".")[0] or "This module"
        if name in ("tkinter", "_tkinter", "turtle"):
            hint = f"{name} needs a desktop window, which a lab in the browser cannot open. For charts, use matplotlib."
        elif name in ("tensorflow", "torch", "torchvision", "keras"):
            hint = f"{name} is too big to run in a browser. For machine learning, use scikit-learn (import sklearn)."
        elif in_lab(name):
            hint = f"{name} is part of this lab. A package loads when a cell imports it: add   import {name}   to this cell and run it again."
        else:
            hint = (f"{name} is not part of this lab. Your teacher can add it on the lab server (pure-Python "
                    f"packages); then it loads by itself when imported. When this PC is online, "
                    f"%pip install {name} also looks on PyPI.")
        try:                                     # the hint goes under the traceback, in the same error output
            stb = self.InteractiveTB.structured_traceback(etype, value, tb, tb_offset=tb_offset)
            self._showtraceback(etype, value, stb + ["", "Hint: " + hint])
        except Exception:
            self.showtraceback((etype, value, tb), tb_offset=tb_offset)
            print("\nHint: " + hint, file=sys.stderr)

    shell.set_custom_exc((ModuleNotFoundError,), missing_module)

    # The lab's extra packages (seaborn, openpyxl ... and the ones a teacher adds on the lab server while the
    # notebook is open) install by themselves when a cell imports them, as in the Python IDE. piplite keeps the
    # package list it read first, so a name missing from it is looked up again in a fresh copy (%pip install too).
    import importlib.util
    import piplite
    import piplite.piplite as lite
    from pyodide.http import pyfetch

    lookup = lite._get_pypi_json_from_index
    canon = lambda n: re.sub(r"[-_.]+", "-", n).lower()

    async def fresh_lookup(name, piplite_url, fetch_kwargs, compat_layer):
        args = dict(piplite_url=piplite_url, fetch_kwargs=fetch_kwargs, compat_layer=compat_layer)
        info = await lookup(name=name, **args)
        if info is None and canon(name) != name:
            info = await lookup(name=canon(name), **args)
        if info is None and lite._PIPLITE_INDICES.pop(piplite_url, None) is not None:
            info = await lookup(name=canon(name), **args)
        return info

    lite._get_pypi_json_from_index = fresh_lookup

    import_line = re.compile(r"^\s*(?:from\s+([A-Za-z_]\w*)|import\s+([^#;\n]+))")

    def imported(lines):
        names = []
        for line in lines:
            m = import_line.match(line)
            if not m:
                continue
            for part in [m.group(1)] if m.group(1) else [p.split()[0] for p in m.group(2).split(",") if p.split()]:
                top = part.split(".")[0]
                if re.fullmatch(r"[A-Za-z_]\w*", top) and top not in names:
                    names.append(top)
        return names

    # Packages that pandas imports by itself when one of these is used: the cell does not name them.
    pandas_needs = [
        (r"\b(?:read_excel|to_excel|ExcelWriter|ExcelFile)\b", "openpyxl"),
        (r"\.xls\b", "xlrd"),
        (r"\b(?:read_html|read_xml|to_xml)\b", "lxml"),
        (r"\bto_markdown\b", "tabulate"),
        (r"\bto_latex\b|\.style\b", "jinja2"),
        (r"\b(?:read|to)_(?:parquet|feather)\b", "pyarrow"),
        (r"\.(?:plot|hist|boxplot)\b", "matplotlib"),
        (r"[\"'](?:kendall|spearman|cubic|quadratic|spline|polynomial|pchip|akima|kde|density)[\"']|\.(?:kde|density)\(", "scipy"),
    ]

    async def auto_install(lines):
        try:
            names = imported(lines)
            if "pandas" in sys.modules or "pandas" in names:
                text = "".join(lines)
                extra = [n for pattern, n in pandas_needs if n not in sys.modules and n not in names and re.search(pattern, text)]
                if extra:
                    import pyodide_js
                    await pyodide_js.loadPackagesFromImports("\n".join("import " + n for n in extra))
                    names += extra
            missing = [n for n in names if n not in sys.modules and importlib.util.find_spec(n) is None]
            if missing:
                index = await (await pyfetch("/runtimes/pywheels/index.json", cache="no-cache")).json()
                projects = []
                for n in missing:
                    e = index.get(n)
                    if isinstance(e, dict) and e.get("name") and e["name"] not in projects:
                        projects.append(e["name"])
                if projects:
                    print("Installing " + ", ".join(projects) + " ...")
                    await piplite.install(projects, keep_going=True)
        except Exception as err:
            print(f"Could not install a package: {err}", file=sys.stderr)
        return lines

    pyodide_kernel.kernel_instance.lite_transform_manager.line_transforms.append(auto_install)

try:
    _foct_kernel_hints()
except Exception as _foct_error:
    print("FoCT Virtual Labs: notebook hints not loaded:", _foct_error)
del _foct_kernel_hints
'''


def patch_kernel(dest):
    """Run KERNEL_HINTS right after the kernel imports pyodide_kernel (in each worker bundle)."""
    anchor = '.push("import pyodide_kernel")'
    code = base64.b64encode(KERNEL_HINTS.encode("utf-8")).decode("ascii")
    line = f'.push("import pyodide_kernel","exec(__import__(\'base64\').b64decode(\'{code}\').decode(\'utf-8\'))")'
    patched = 0
    for js in (dest / "extensions" / "@jupyterlite" / "pyodide-kernel-extension" / "static").glob("*.js"):
        s = js.read_text(encoding="utf-8")
        if anchor in s:
            js.write_text(s.replace(anchor, line), encoding="utf-8")
            patched += 1
    if not patched:
        raise RuntimeError("JupyterLite changed: could not add the FoCT notebook hints to the kernel")
    log(f"  notebook hints added to {patched} kernel files")


def patch_launcher(dest):
    """A notebook page opened in a background tab (Ctrl+click) came up without Python: when the kernel is added, the page
    asks for its list of kernels through a timer that stands still while the page is hidden. Now it asks at once."""
    n = 0
    for js in (dest / "build").glob("*.js"):
        b = js.read_bytes()
        new = re.sub(rb"(\.changed\.connect\(\(\)=>\{\w+\.)refreshSpecs\(\)", rb"\1requestSpecs()", b)
        if new != b:
            js.write_bytes(new)
            n += 1
    if not n:
        raise RuntimeError("JupyterLite changed: could not find where it asks for the list of kernels")


def add_r_kernel(dest):
    """R beside Python in the notebook: an extension that loads FoCT's own kernel, web/apps/code/runners/r-kernel.js."""
    name = "foct-r-kernel"
    folder = dest / "extensions" / name / "static"
    folder.mkdir(parents=True)
    shutil.copy2(ROOT / "tools" / "jupyterlite" / "r-extension.js", folder / "extension.js")
    config = dest / "jupyter-lite.json"
    lite = json.loads(config.read_text(encoding="utf-8"))
    lite["jupyter-config-data"]["federated_extensions"].append(
        {"name": name, "extension": "./extension", "load": "static/extension.js"})
    config.write_text(json.dumps(lite, indent=2), encoding="utf-8")


def setup_jupyterlite():
    dest = WEB / "apps" / "notebook"
    src = ROOT / "tools" / "jupyterlite"
    stamp = hashlib.sha1()
    for p in sorted(src.rglob("*")):
        if p.is_file():
            stamp.update(p.name.encode())
            stamp.update(p.read_bytes())
    stamp.update(KERNEL_HINTS.encode())              # the notebook hints are part of the build too
    stamp.update(b"patch_launcher" + inspect.getsource(add_r_kernel).encode())
    version = f"{JUPYTERLITE_VERSION}-{stamp.hexdigest()[:10]}"
    if is_done(dest, version):
        return log("  already built")
    venv = BUILD / "jlvenv"
    py = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not py.exists():
        log("  creating build environment ...")
        subprocess.check_call([sys.executable, "-m", "venv", str(venv)])
    subprocess.check_call([str(py), "-m", "pip", "install", "-q", "--disable-pip-version-check",
                           f"jupyterlite-core=={JUPYTERLITE_VERSION}",
                           f"jupyterlite-pyodide-kernel=={JUPYTERLITE_VERSION}",
                           "jupyterlab-widgets", "jupyter-server"])
    work = fresh_dir(BUILD / "jupyterlite")
    shutil.copytree(src, work, dirs_exist_ok=True)
    # Offline %pip install: wheels in pypi/ are indexed by the build (piplite). Only setup's own packages: the
    # lab server adds the ones teachers add there (server/packages.py), and takes them out again when removed.
    wheels = WEB / "runtimes" / "pywheels"
    if wheels.is_dir():
        (work / "pypi").mkdir(exist_ok=True)
        try:
            index = json.loads((wheels / "index.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            index = {}
        own = {w for e in index.values() if not e.get("added") for w in e.get("wheels", [])}
        for w in wheels.glob("*.whl"):
            if w.name in own:
                shutil.copy2(w, work / "pypi" / w.name)
    if dest.exists():
        shutil.rmtree(dest)
    env = dict(os.environ, PYTHONUTF8="1")
    subprocess.check_call([str(py), "-m", "jupyter", "lite", "build",
                           "--output-dir", str(dest)], cwd=work, env=env)
    patch_kernel(dest)
    patch_launcher(dest)
    add_r_kernel(dest)
    mark_done(dest, version)


COMPRESSIBLE = {".js", ".mjs", ".css", ".html", ".json", ".wasm", ".svg", ".tar", ".txt",
                ".map", ".xml", ".bin", ".data", ".ttf", ".otf", ".py", ".md", ".ipynb",
                ".oct",          # Octave's plot toolkit
                ".a", ".o",      # the IoT Lab's C library and Arduino core for the linker
                ".uf2",          # and its Pico's MicroPython firmware
                ".so"}           # parts of R


def precompress():
    """Write .gz next to big text/wasm files so the server can send them compressed."""
    n = saved = 0
    for p in WEB.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in COMPRESSIBLE:
            if not (p.is_file() and p.parent.name == "fonts" and p.suffix == ""):
                continue
        if p.stat().st_size < 4096:
            continue
        gz = p.with_name(p.name + ".gz")
        if gz.exists() and gz.stat().st_mtime >= p.stat().st_mtime:
            continue
        data = p.read_bytes()
        comp = gzip.compress(data, compresslevel=9 if len(data) < (8 << 20) else 6, mtime=0)
        if len(comp) < len(data) * 0.9:
            gz.write_bytes(comp)
            n += 1
            saved += len(data) - len(comp)
        elif gz.exists():
            gz.unlink()
    log(f"  compressed {n} files, saving {saved >> 20} MB per full download")


def setup_oslab():
    """The OS Lab's Linux (Alpine 3.24 for 32-bit x86) and the v86 emulator that runs it in the browser:
    tools/make_oslab.py, which also works on its own."""
    sys.path.insert(0, str(ROOT / "tools"))
    import make_oslab
    dest = WEB / "runtimes" / "oslab"
    if is_done(dest, make_oslab.version()):
        return log("  already built")
    make_oslab.main(out=dest, downloads=CACHE / "oslab", say=log)


def setup_linuxlab():
    """The Linux Lab's machine: Alpine 3.24 laid out like Red Hat Enterprise Linux 5/6, with the packages the Linux
    administration course uses, for the OS Lab's v86 (tools/make_linuxlab.py, which also works on its own)."""
    sys.path.insert(0, str(ROOT / "tools"))
    import make_linuxlab
    dest = WEB / "runtimes" / "linuxlab"
    if is_done(dest, make_linuxlab.version()):
        return log("  already built")
    make_linuxlab.main(out=dest, downloads=CACHE / "oslab", say=log)



# The 8086 Lab's DOS machine: FreeDOS 1.3 packages (GPL and other free licences), pinned by SHA-256. The page builds
# the boot floppy from these files itself (web/apps/i8086/dos.js); this step only fetches and unpacks them.
FREEDOS_REPO = "https://www.ibiblio.org/pub/micro/pc-stuff/freedos/files/repositories/1.3"
DOS_PACKAGES = {   # package: (sha256, {file in the zip: name in web/runtimes/dos})
    "base/kernel.zip": ("1efdba830a473891bf4c5c81e1858d86c247a0c2a03f00d69b5f40969c442905",
                        {"BIN/KERNL86.SYS": "KERNEL.SYS", "DOC/KERNEL/COPYING": "LICENSE-KERNEL.TXT"}),
    "base/freecom.zip": ("25fef0309e94e87b88b634452b780bd2821fb6d94b0d0e149ad97633ea7d6be7",
                         {"BIN/COMMAND.COM": "COMMAND.COM", "BIN/FREECOM/LICENSE.TXT": "LICENSE-FREECOM.TXT"}),
    "base/debug.zip": ("ea5f187e25fdc1b21c9fb51c793b2d4e698ef92493eb269fbefb68e3af026a80",
                       {"BIN/DEBUG.COM": "DEBUG.COM", "DOC/DEBUG/README.TXT": "README-DEBUG.TXT", "APPINFO/DEBUG.LSM": "DEBUG.LSM"}),
    "base/edit.zip": ("582729981a967493f59f38b7d4464c1b1a6caa25f71c0a2fbf6dd9e3b782037b",
                      {"BIN/EDIT.EXE": "EDIT.EXE", "BIN/EDIT.HLP": "EDIT.HLP", "DOC/EDIT/COPYING": "LICENSE-EDIT.TXT"}),
    "base/exe2bin.zip": ("ad2acd4e59ffd12ec7ddabb1013ecbd5f1344c2b1bb233b972e7aed174e0c405",
                         {"BIN/EXE2BIN.COM": "EXE2BIN.COM", "DOC/EXE2BIN/LICENSE.TXT": "LICENSE-EXE2BIN.TXT"}),
    "devel/jwasm.zip": ("f5dc3a994a0757230e49f564c0a3377257a63de8234c916d00d45f5b043c572e",
                        {"DEVEL/JWASM/JWASMR.EXE": "JWASMR.EXE", "DEVEL/JWASM/LICENSE.TXT": "LICENSE-JWASM.TXT", "DEVEL/JWASM/README.TXT": "README-JWASM.TXT"}),
}


def setup_dos8086():
    """FreeDOS's 8086 kernel and shell, JWasm (a MASM-compatible assembler), DEBUG, EDIT and EXE2BIN for the
    8086 Lab's DOS machine. It runs in the OS Lab's v86 emulator (step oslab)."""
    dest = WEB / "runtimes" / "dos"
    version = "freedos-1.3+jwasm-2.18"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    sources = []
    for pkg, (sha, files) in DOS_PACKAGES.items():
        arc = download(f"{FREEDOS_REPO}/{pkg}", "freedos-" + pkg.replace("/", "-"))
        got = hashlib.sha256(arc.read_bytes()).hexdigest()
        if got != sha:
            arc.unlink()
            raise RuntimeError(f"{arc.name}: checksum mismatch; run setup again")
        with zipfile.ZipFile(arc) as zf:
            for inner, name in files.items():
                (dest / name).write_bytes(zf.read(inner))
        sources.append(f"  {FREEDOS_REPO}/{pkg} (the package holds its source code too)")
    (dest / "SOURCES.TXT").write_text(
        "These programs come unchanged from the FreeDOS 1.3 package repository; each package's licence is in the\n"
        "LICENSE-*.TXT files here. The packages, with their source code, are at:\n" + "\n".join(sources) + "\n", encoding="utf-8")
    mark_done(dest, version)

# The IoT Lab: avr8js (MIT), an ATmega328P emulator, runs the Arduino Uno in the browser, and avr-gcc 7.3 with GNU
# binutils compiled to WebAssembly (GPL-3.0-or-later; @horang-corp/avr-gcc-wasm, with the Arduino AVR core and its
# libraries precompiled) builds the sketches there. Both are pinned by the npm registry's SHA-512.
AVR8JS_VERSION = "0.21.1"
AVR8JS_SHA512 = "lS1vPaB0gB2GXoPrHFQOUG/5CRORjvnmjbs8SiPZdJpt4HkV0+v6HnNeXxo/X9lPqumqphls2Qyql8zsw9rBaw=="
AVRGCC_WASM_VERSION = "0.2.0"
AVRGCC_WASM_SHA512 = "N7evT4c8E/9sIKVk0VbC8V+i9UTubHgY5Frxh6LB+OR8BytXmU1cE20poIY0ndj7FwqUPzy1SQfBOAWUDNyU4A=="
# Its Raspberry Pi Pico: rp2040js (MIT) emulates the RP2040, which runs MicroPython's own firmware (MIT) with the chip's
# B1 bootrom (Raspberry Pi, BSD-3-Clause; rp2040js keeps it as demo/bootrom.ts). Each is pinned by its checksum.
RP2040JS_VERSION = "1.4.3"
RP2040JS_SHA512 = "XCRBHPuwO45o+iJHsGToxqMucDgKVXKIJSjB4dGpeZHgz3oG5H5m+EFsWyq1AHyFjRSq/aREgQROZoM12dH9yA=="
PICO_BOOTROM_URL = f"https://raw.githubusercontent.com/wokwi/rp2040js/v{RP2040JS_VERSION}/demo/bootrom.ts"
PICO_BOOTROM_SHA256 = "99f8a1f813ce3aa9415884de3fb6c5b962d3c6fa0394b05413ad3c7b3c39ec62"
MICROPYTHON_VERSION = "1.29.0"
MICROPYTHON_URL = "https://micropython.org/resources/firmware/RPI_PICO-20260824-v1.29.0.uf2"
MICROPYTHON_SHA256 = "e1160e602e277d85920adb5fe741435edccba9ba6ecadc85fdab75252eeff4e9"


def sha256_checked(path, sha):
    """A downloaded file, checked against its SHA-256 (removed if it does not match)."""
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        path.unlink()
        raise RuntimeError(f"{path.name}: checksum mismatch; run setup again")
    return path


def npm_checked(name, version, sha512):
    """An npm package's tarball, checked against the registry's SHA-512."""
    arc = npm_tarball(name, version)
    got = base64.b64encode(hashlib.sha512(arc.read_bytes()).digest()).decode()
    if got != sha512:
        arc.unlink()
        raise RuntimeError(f"{arc.name}: checksum mismatch; run setup again")
    return arc


def elf_symbols(data):
    """Names of the global and weak symbols an ELF32 (little-endian) object file defines."""
    import struct
    if data[:6] != b"\x7fELF\x01\x01":
        raise RuntimeError("not a 32-bit little-endian ELF object")
    shoff, = struct.unpack_from("<I", data, 32)
    shentsize, shnum = struct.unpack_from("<HH", data, 46)
    secs = [struct.unpack_from("<10I", data, shoff + i * shentsize) for i in range(shnum)]
    names = []
    for _, typ, _, _, offset, size, link, _, _, _ in secs:
        if typ != 2:                                    # SHT_SYMTAB
            continue
        strtab = secs[link][4]
        for k in range(size // 16):
            st_name, _, _, info, _, shndx = struct.unpack_from("<IIIBBH", data, offset + k * 16)
            if info >> 4 in (1, 2) and shndx != 0:      # global or weak, and defined (common too)
                names.append(data[strtab + st_name:data.index(b"\0", strtab + st_name)].decode())
    return names


def write_archive(members, out):
    """A GNU ar archive with a symbol index, like ar + ranlib make: the linker takes from it only the objects a
    sketch needs (as the Arduino IDE links core.a), so an unused library brings in no interrupt handlers of its own."""
    def header(name, size):
        return f"{name:<16}{0:<12}{0:<6}{0:<6}{644:<8}{size:<10}`\n".encode()
    def pad(b):
        return b + (b"\n" if len(b) % 2 else b"")
    longnames, refs = b"", []
    for name, _ in members:
        refs.append(f"/{len(longnames)}")
        longnames += name.encode() + b"/\n"
    symbols = [(i, s) for i, (_, data) in enumerate(members) for s in elf_symbols(data)]
    index_size = 4 + 4 * len(symbols) + sum(len(s) + 1 for _, s in symbols)
    pos = 8 + 60 + len(pad(b"\0" * index_size)) + 60 + len(pad(longnames))
    offsets = []
    for _, data in members:
        offsets.append(pos)
        pos += 60 + len(pad(data))
    index = len(symbols).to_bytes(4, "big") + b"".join(offsets[i].to_bytes(4, "big") for i, _ in symbols)
    index += b"".join(s.encode() + b"\0" for _, s in symbols)
    blob = b"!<arch>\n" + header("/", len(index)) + pad(index) + header("//", len(longnames)) + pad(longnames)
    for ref, (_, data) in zip(refs, members):
        blob += header(ref, len(data)) + pad(data)
    out.write_bytes(blob)
    return len(symbols)


def setup_iot():
    """The IoT Lab's Arduino Uno: avr8js runs it, and avr-gcc (WebAssembly) compiles the sketches in the browser.
    Its Raspberry Pi Pico: rp2040js runs MicroPython's firmware on an emulated RP2040."""
    dest = WEB / "runtimes" / "iot"
    version = f"avr8js-{AVR8JS_VERSION}+avr-gcc-wasm-{AVRGCC_WASM_VERSION}+rp2040js-{RP2040JS_VERSION}+micropython-{MICROPYTHON_VERSION}+2"
    if is_done(dest, version):
        return log("  already installed")
    fresh_dir(dest)
    # avr8js: its ES modules, with ".js" added to their imports so that a browser can load them as they are
    with tarfile.open(npm_checked("avr8js", AVR8JS_VERSION, AVR8JS_SHA512), "r:gz") as tf:
        safe_extract_tar(tf, dest / "avr8js", strip="package/dist/esm/", only=["index.js", "types.js", "cpu/", "peripherals/"])
        safe_extract_tar(tf, dest / "avr8js", strip="package/", only=["LICENSE", "README.md"])
    for js in (dest / "avr8js").rglob("*.js"):
        text = js.read_text(encoding="utf-8")
        js.write_text(re.sub(r"""(\bfrom\s+['"])(\.{1,2}/[^'"]+?)(?<!\.js)(['"])""", r"\1\2.js\3", text), encoding="utf-8")
    for d in (dest / "avr8js").rglob("*.d.ts"):
        d.unlink()
    # avr-gcc: the four programs, the C library and the precompiled Arduino core and libraries
    gcc = dest / "avrgcc"
    arc = npm_checked("@horang-corp/avr-gcc-wasm", AVRGCC_WASM_VERSION, AVRGCC_WASM_SHA512)
    with tarfile.open(arc, "r:gz") as tf:
        safe_extract_tar(tf, gcc / "tools", strip="package/tools/",
                         only=[f"{t}.{x}" for t in ("cc1plus", "avr-as", "avr-ld", "avr-objcopy") for x in ("mjs", "wasm")])
        safe_extract_tar(tf, gcc / "lib", strip="package/assets/libs/")
        safe_extract_tar(tf, gcc / "lib", strip="package/assets/ldscripts/", only=["avr5.xn"])
        safe_extract_tar(tf, gcc, strip="package/", only=["THIRD_PARTY_NOTICES.md", "README.md"])
        # The headers, in one file. avr-libc's headers for the other 311 AVR chips (27 MB) are left out.
        files, blob = [], bytearray()
        objects = []
        for m in sorted(tf.getmembers(), key=lambda m: m.name):
            if not m.isfile():
                continue
            if m.name.startswith("package/assets/fs/"):
                path = m.name[len("package/assets/fs"):]
                base = path.rsplit("/", 1)[-1]
                if path.startswith("/sysroot/avr/include/avr/io") and base not in ("io.h", "iom328p.h"):
                    continue
                data = tf.extractfile(m).read()
                files.append([path, len(blob), len(data)])
                blob += data
            elif m.name.startswith("package/assets/objects/") and m.name.endswith(".o"):
                objects.append((m.name.rsplit("/", 1)[-1], tf.extractfile(m).read()))
    (gcc / "headers.bin").write_bytes(bytes(blob))
    (gcc / "headers.json").write_text(json.dumps({"files": files}, separators=(",", ":")), encoding="utf-8")
    nsym = write_archive(objects, gcc / "lib" / "libarduino.a")
    log(f"  {len(files)} headers ({len(blob) >> 10} KB), {len(objects)} objects in libarduino.a ({nsym} symbols)")
    (gcc / "SOURCES.txt").write_text(
        "The compiler here is GCC 7.3.0 (cc1plus) and GNU binutils 2.42 (as, ld, objcopy) built for WebAssembly by the\n"
        f"npm package @horang-corp/avr-gcc-wasm {AVRGCC_WASM_VERSION}, under the GNU GPL version 3 or later. Their source code:\n"
        "  https://ftp.gnu.org/gnu/gcc/gcc-7.3.0/\n"
        "  https://ftp.gnu.org/gnu/binutils/binutils-2.42.tar.xz\n"
        "  the build scripts and patches: https://github.com/horang-corp/avr-gcc-wasm\n"
        "lib/ holds avr-libc's C library (BSD-style licence, https://github.com/avrdudes/avr-libc) and libgcc (GPL with\n"
        "the GCC Runtime Library Exception). lib/libarduino.a holds the package's objects of the Arduino AVR core and of\n"
        "the libraries listed in THIRD_PARTY_NOTICES.md, unchanged (setup put them in one archive with a symbol index);\n"
        "their source is at https://github.com/arduino/ArduinoCore-avr and at each library's own project.\n", encoding="utf-8")
    (gcc / "manifest.json").write_text(json.dumps({
        "version": AVRGCC_WASM_VERSION, "gcc": "7.3.0", "binutils": "2.42", "mcu": "atmega328p",
        "sizes": {f"tools/{p.name}": p.stat().st_size for p in (gcc / "tools").iterdir() if p.suffix == ".wasm"},
    }, indent=1), encoding="utf-8")
    # The Pico: rp2040js's ES modules (not its GDB server), the bootrom as a binary, MicroPython's UF2 as it comes
    rp = dest / "rp2040js"
    with tarfile.open(npm_checked("rp2040js", RP2040JS_VERSION, RP2040JS_SHA512), "r:gz") as tf:
        safe_extract_tar(tf, rp, strip="package/dist/esm/")
        safe_extract_tar(tf, rp, strip="package/", only=["LICENSE", "README.md"])
    for f in sorted(rp.rglob("*"), reverse=True):
        rel = f.relative_to(rp)
        if f.is_file() and (f.name.endswith((".d.ts", ".map")) or f.name == "index.js" or rel.parts[0] == "gdb"):
            f.unlink()
        elif f.is_dir() and not any(f.iterdir()):
            f.rmdir()
    pico = dest / "pico"
    pico.mkdir(parents=True, exist_ok=True)
    ts = sha256_checked(download(PICO_BOOTROM_URL, f"rp2040js-{RP2040JS_VERSION}-bootrom.ts"), PICO_BOOTROM_SHA256)
    text = ts.read_text(encoding="utf-8")
    body = text[text.index("new Uint32Array([") + len("new Uint32Array(["):text.rindex("]);")]
    words = [int(w, 16) for w in re.findall(r"0x[0-9a-fA-F]+", body)]
    if len(words) != 4096:
        raise RuntimeError(f"{ts.name}: {len(words)} words, not the 16 KB bootrom")
    (pico / "bootrom.bin").write_bytes(b"".join(w.to_bytes(4, "little") for w in words))
    shutil.copyfile(sha256_checked(download(MICROPYTHON_URL), MICROPYTHON_SHA256), pico / "micropython.uf2")
    (pico / "SOURCES.txt").write_text(
        f"micropython.uf2 is MicroPython v{MICROPYTHON_VERSION} for the Raspberry Pi Pico, unchanged, from\n"
        "https://micropython.org/download/RPI_PICO/ (MIT licence; its source: https://github.com/micropython/micropython,\n"
        f"tag v{MICROPYTHON_VERSION}, with the Raspberry Pi Pico SDK, BSD-3-Clause, and TinyUSB, MIT).\n"
        "bootrom.bin is the RP2040's B1 bootrom (Raspberry Pi Ltd, BSD-3-Clause; source: https://github.com/raspberrypi/pico-bootrom,\n"
        f"revision 00a4a19114195e20fb817bdfbca1165e157eef37), converted to binary from rp2040js {RP2040JS_VERSION}'s demo/bootrom.ts.\n"
        f"../rp2040js is rp2040js {RP2040JS_VERSION} (MIT, https://github.com/wokwi/rp2040js), its ES modules unchanged.\n", encoding="utf-8")
    log(f"  rp2040js {RP2040JS_VERSION}, the RP2040 bootrom, MicroPython {MICROPYTHON_VERSION} ({(pico / 'micropython.uf2').stat().st_size >> 10} KB)")
    mark_done(dest, version)


STEPS = {
    "monaco": ("Code editor (Monaco)", setup_monaco),
    "clang": ("C / C++ compiler (Clang -> WebAssembly)", setup_clang),
    "teavm": ("Java, basic mode (javac + TeaVM -> WebAssembly)", setup_teavm),
    "javabox": ("Java, full OpenJDK 21 for secure mode (JavaBox)", setup_javabox),
    "h2": ("Database for JDBC in the Java lab (H2)", setup_h2),
    "pyodide": ("Python (Pyodide, with scientific packages)", setup_pyodide),
    "pywheels": ("Extra pure-Python packages (seaborn, openpyxl, plotly ...)", setup_pywheels),
    "jupyterlite": ("Jupyter notebooks (JupyterLite)", setup_jupyterlite),
    "webr": ("R (webR)", setup_webr),
    "rpackages": ("R packages (tidyverse, caret, forecast ...)", setup_rpackages),
    "sql": ("SQL lab engines (SQLite, PostgreSQL)", setup_sql),
    "php": ("PHP 8.4 for the Web Programming lab", setup_php),
    "weblibs": ("jQuery, Bootstrap, Vue ... for the Web Programming lab", setup_weblibs),
    "mongo": ("MongoDB lab engine (mingo)", setup_mongo),
    "iverilog": ("Verilog compiler and simulator (Icarus Verilog)", setup_iverilog),
    "swipl": ("Prolog (SWI-Prolog)", setup_swipl),
    "octave": ("GNU Octave 10 for MATLAB-style programs, full version", setup_octave),
    "octavepkg": ("Octave packages: signal, control, image, statistics ...", setup_octave_packages),
    "octavelite": ("GNU Octave 7, small version", setup_octave_small),
    "git": ("Git and a shell for the Git lab", setup_git),
    "solidity": ("Solidity compiler and OpenZeppelin contracts for the Blockchain lab", setup_solidity),
    "asm": ("MIPS and RISC-V simulators (MARS, RARS)", setup_asm),
    "lexyacc": ("lex and yacc sources for the Lex & Yacc lab", setup_lexyacc),
    "viz": ("Graphviz for diagrams in the compiler design tools", setup_viz),
    "wiregasm": ("Wireshark packet dissection for the Packet Analyzer (Wiregasm)", setup_wiregasm),
    "oslab": ("OS Lab: Linux (Alpine) in the browser with the v86 emulator", setup_oslab),
    "linuxlab": ("Linux Lab: a Red Hat style Linux server in the browser (needs oslab)", setup_linuxlab),
    "dos8086": ("8086 Lab's DOS machine: FreeDOS, JWasm (MASM), DEBUG and EDIT (needs oslab)", setup_dos8086),
    "iot": ("IoT Lab: the Arduino Uno (avr8js, avr-gcc in WebAssembly) and the Pico (rp2040js, MicroPython)", setup_iot),
    "spice": ("SPICE circuit simulator (ngspice)", setup_spice),
    "circuit": ("Circuit simulator (Falstad CircuitJS)", setup_circuit),
    "drawio": ("Diagrams (draw.io)", setup_drawio),
    "office": ("Office suite (OnlyOffice in the browser)", setup_office),
    "compress": ("Pre-compress files for faster loading", precompress),
}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", help="comma-separated steps: " + ",".join(STEPS))
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--outdated", action="store_true", help="only say which steps were run for another version of the labs, and which never")
    args = ap.parse_args()
    if args.outdated:
        return print(*map(",".join, outdated()), sep="\n")
    if args.list:
        for k, (desc, _) in STEPS.items():
            print(f"  {k:12} {desc}")
        return
    steps = args.only.split(",") if args.only else list(STEPS)
    for k in steps:
        if k not in STEPS:
            sys.exit(f"unknown step {k!r}; choose from {', '.join(STEPS)}")
    for k in steps:
        desc, fn = STEPS[k]
        log(f"[{k}] {desc}")
        fn()
    log("Setup complete. Start the lab server with start-server.bat (Windows) or ./start-server.sh")


if __name__ == "__main__":
    main()
