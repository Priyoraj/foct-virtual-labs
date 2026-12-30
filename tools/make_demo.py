#!/usr/bin/env python3
"""Build the online demo of FoCT Virtual Labs: a copy of the labs that work without the lab
server, ready for a static web host such as GitHub Pages.

    python tools/make_demo.py --setup --base /foct-virtual-labs/ --out _site

--setup first runs tools/setup.py for the runtimes the demo needs (about 1.1 GB of downloads,
cached in ./.downloads). --base is the path the site is published at: the labs ask the server
for "/apps/...", "/runtimes/..." and so on, so the copy gets that prefix.

Left out: draw.io (to stay under GitHub Pages' 1 GB), full Java 21 (it needs a cross-origin
isolated site, so Java runs in basic mode) and exam mode (it needs the lab server). Links to
them lead to a page that says so. Two parts are made smaller:
- the files of the Linux machines (OS, System Software and Linux Labs) are stored as zstd, well
  under half their size; the emulator, v86, unpacks them itself;
- Python comes without its packages' test suites and without BIG_PACKAGES.

The lab itself (./web) is not changed. Besides Python this needs the zstd program (GitHub's
Ubuntu machines have it) or the tar that comes with Windows 11.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
REPO = "https://github.com/Priyoraj/foct-virtual-labs"
LIMIT = 1_000_000_000          # GitHub Pages publishes sites of up to 1 GB
MARKER = ".foct-demo"          # marks a demo build folder, so --out never deletes anything else

SETUP_STEPS = ["monaco", "clang", "teavm", "pyodide", "pywheels", "jupyterlite", "sql", "mongo", "lexyacc", "viz",
               "wiregasm", "oslab", "linuxlab", "dos8086", "iot", "spice", "circuit", "office"]
NEEDED = ["vendor/monaco", "runtimes/clang", "runtimes/teavm", "runtimes/pyodide", "runtimes/pywheels",
          "runtimes/sql", "runtimes/mongo", "runtimes/lexyacc", "runtimes/viz", "runtimes/wiregasm",
          "runtimes/oslab", "runtimes/linuxlab", "runtimes/dos", "runtimes/iot", "runtimes/spice",
          "apps/notebook", "apps/circuit", "apps/office"]
LEFT_OUT = {"apps/drawio", "runtimes/javabox", "foct-lab-ca.crt"}
LINUX = ["runtimes/oslab/linux", "runtimes/linuxlab/linux"]
KERNEL = "apps/notebook/extensions/@jupyterlite/pyodide-kernel-extension/static"
TEXT = {".html", ".js", ".mjs", ".css", ".json"}

# Big Python packages for other fields; the packages that need one of them are left out too
BIG_PACKAGES = {"rasterio", "fiona", "libgdal", "pyproj",                                       # maps
                "phispy", "pysam",                                                              # genetics
                "astropy", "astropy-iers-data", "yt", "sisl",                                   # astronomy, physics
                "coolprop", "traits", "casadi", "sparseqr", "libngspice",                       # engineering
                "pymupdf", "psycopg-c", "rateslib"}                                             # PDF, PostgreSQL, finance

# Links to apps the demo leaves out, and addresses from the server's root, inside FoCT's own files. In the
# third-party apps only the addresses setup.py put there count: their own "/index.html" is part of longer ones.
LEFT_OUT_APP = re.compile(r"""(?<=["'`(])/apps/drawio\b[^"'`)\s]*""")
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
    """Server-only links in the help page, and where they point in the demo."""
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
            fail(f"--out {out} exists and is not an earlier demo build; choose a new folder")
        shutil.rmtree(out)


def copy_site(out):
    def ignore(folder, names):
        rel, have = Path(folder).relative_to(WEB), set(names)
        return {n for n in names if n.startswith(".") or (rel / n).as_posix() in LEFT_OUT
                or n.endswith((".gz", ".br")) and n[:-3] in have}       # the server's compressed copies, not initramfs.gz
    shutil.copytree(WEB, out, ignore=ignore)
    (out / MARKER).write_text("FoCT Virtual Labs online demo build\n", encoding="utf-8")


def trim_python(out):
    """Pyodide without what the demo does not offer: files its package list does not name (no lab can load them), the
    packages' test suites, BIG_PACKAGES and what needs them. Returns how many packages are left."""
    folder = out / "runtimes" / "pyodide"
    lock_file = folder / "pyodide-lock.json"
    lock = json.loads(lock_file.read_text(encoding="utf-8"))

    def norm(name):
        return re.sub(r"[-_.]+", "-", name).lower()
    packages = {norm(p["name"]): p for p in lock["packages"].values()}
    gone = {n for n in packages if n in BIG_PACKAGES or re.search(r"(^|-)tests?$", n)}
    while True:
        more = {n for n, p in packages.items() if n not in gone and any(norm(d) in gone for d in p.get("depends", []))}
        if not more:
            break
        gone |= more
    lock["packages"] = {k: p for k, p in lock["packages"].items() if norm(p["name"]) not in gone}
    lock_file.write_text(json.dumps(lock), encoding="utf-8")
    keep = {p["file_name"] for p in lock["packages"].values()} | {"python_stdlib.zip"}
    dropped = [p for p in folder.iterdir() if p.suffix in (".whl", ".metadata", ".zip", ".exe") and p.name not in keep]
    size = sum(p.stat().st_size for p in dropped)
    for p in dropped:
        p.unlink()
    log(f"  Python: {len(lock['packages'])} of {len(packages)} packages, {size / 2**20:.0f} MB left out")
    return len(lock["packages"])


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


def own_files(out):
    """FoCT's own pages and scripts, and those of the third-party apps; runtimes live under runtimes/ and vendor/."""
    for p in sorted(out.rglob("*")):
        rel = p.relative_to(out).as_posix()
        if p.is_file() and p.suffix in TEXT and not rel.startswith(("runtimes/", "vendor/")):
            yield p


def rewrite(text, base, repo, third_party=False):
    pages = server_pages(repo)
    text = LEFT_OUT_APP.sub(base + "not-in-demo.html", text)

    def href(m):
        target = m.group(1)
        if target == "/":
            return f'href="{base}"'
        return f'href="{pages[target]}"' if target in pages else m.group(0)
    text = HREF.sub(href, text)
    return (THIRD_PARTY_ROOTED if third_party else ROOTED).sub(base, text)


def patch_notebook(out, base):
    """The hints setup.py adds to the notebook's kernel (KERNEL_HINTS) are base64 there, so rewrite() cannot see the
    address they use."""
    found = 0

    def recode(m):
        nonlocal found
        code, n = ROOTED.subn(base, base64.b64decode(m.group(1)).decode("utf-8"))
        found += n
        return "b64decode('" + base64.b64encode(code.encode("utf-8")).decode("ascii") + "')"
    for p in (out / KERNEL).glob("*.js"):
        text = p.read_bytes().decode("utf-8")
        p.write_bytes(re.sub(r"b64decode\('([A-Za-z0-9+/=]{200,})'\)", recode, text).encode("utf-8"))
    if not found:
        fail("the notebook kernel's hints were not found in " + KERNEL)


# Questions that only a lab server answers. In the demo each would be a "404" in the browser's error list, and then the
# labs go on as if there was no such server: they now do that at once.
SERVER_QUESTIONS = {
    "assets/js/foct.js": ("""export async function teacherExamples(lab) {
  if (examOn()) return [];
""", """export async function teacherExamples(lab) {
  return [];          // the online demo has no lab server
"""),
    "apps/iot/cloud.js": ("""          const r = await fetch(BASE + "/status", { cache: "no-store" });
          this.info = r.ok ? await r.json() : null;
          this.mode = r.ok && this.info && this.info.ok ? "server" : "local";
""", """          this.mode = "local";          // the online demo has no lab server
"""),
}


def patch_home(page, base, repo):
    """Demo notice, and the cards of left-out labs marked as such."""
    def sub(old, new):
        nonlocal page
        if page.count(old) != 1:
            fail(f"index.html: expected {old[:70]!r} once, found it {page.count(old)} times")
        page = page.replace(old, new)

    sub("<title>FoCT Virtual Labs</title>", "<title>FoCT Virtual Labs: online demo</title>")
    sub("</style>",
        "  .demo-note { background: var(--gold-100); border-bottom: 1px solid var(--gold-600); }\n"
        "  .demo-note .wrap { padding-top: 10px; padding-bottom: 10px; font-size: .95rem; }\n"
        "</style>")
    sub("</header>\n",
        "</header>\n\n"
        '<div class="demo-note"><div class="wrap"><strong>Online demo.</strong> The labs below run right'
        " here in your browser. draw.io, full Java 21 and exam mode are only in the full version, which runs on a"
        " lab server."
        f' <a href="{repo}">Source code and set-up guide</a></div></div>\n')
    sub("Over plain HTTP Java runs in basic mode. Use secure mode (HTTPS) for the full Java 21 runtime.",
        "The online demo runs Java in basic mode. The full version adds the complete Java 21 runtime.")
    page, n = re.subn(r"\n[^\n]*>Works without internet</span>", "", page)      # true of a lab server, not of a website
    if n != 1:
        fail(f"index.html: expected one 'Works without internet', found {n}")

    status = re.compile(r'fetch\("/__status"\).*?\}\)\.catch\(\(\) => \{\}\);\n', re.S)
    page, n = status.subn("", page)
    if n != 1:
        fail(f"index.html: expected one /__status check, found {n}")

    lines = page.split("\n")
    left_out_card, marked = False, 0
    for i, line in enumerate(lines):
        if '<div class="card">' in line:
            left_out_card = False
        if 'class="stretch"' in line and f'href="{base}not-in-demo.html"' in line:
            left_out_card = True
        if left_out_card and '<div class="foot">' in line:
            line = re.sub(r'<div class="links">.*?</div>', "", line)
            line, n = re.subn(r'<span class="chip" data-need="[a-z]+">Ready</span>',
                              '<span class="chip">Full version only</span>', line)
            if n != 1:
                fail(f"index.html line {i + 1}: no Ready chip in a left-out lab's card")
            lines[i] = line
            left_out_card = False
            marked += 1
    if marked != 1:
        fail(f"index.html: expected 1 left-out lab (draw.io), found {marked}")
    return "\n".join(lines)


def not_in_demo_page(base, repo):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Not in the online demo &middot; FoCT Virtual Labs</title>
<link rel="icon" type="image/png" sizes="32x32" href="{base}assets/brand/favicon-32.png">
<link rel="stylesheet" href="{base}assets/css/foct.css">
<script type="module" src="{base}assets/js/foct.js"></script>
<style>
  body {{ background: var(--bg); }}
  main {{ max-width: 720px; margin: 48px auto; padding: 0 20px; }}
  h1 {{ font-size: 1.7rem; margin: 0 0 12px; }}
  p {{ font-size: 1.05rem; }}
  .actions {{ display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }}
</style>
</head>
<body>
<header class="foct-bar">
  <a class="foct-home" href="{base}" title="Back to FoCT Virtual Labs">
    <img src="{base}assets/brand/adtu-seal.png" alt="ADtU seal">
    <span><span class="t1">FoCT Virtual Labs</span><span class="t2">Assam down town University</span></span>
  </a>
  <span class="foct-crumb">/</span>
  <span class="foct-app-title">Online demo</span>
</header>
<main>
  <h1>This is not in the online demo</h1>
  <p>draw.io, full Java 21 and exam mode are part of FoCT Virtual Labs, but not of this online demo: draw.io would make
  the demo too large to host, full Java 21 needs a secure mode that this host does not offer, and exam mode needs the
  lab server.</p>
  <p>The full version runs on one ordinary PC in a college lab. The set-up guide explains how.</p>
  <div class="actions">
    <a class="btn btn-primary" href="{base}">Back to the labs</a>
    <a class="btn" href="{repo}#install-and-start">Set-up guide</a>
  </div>
</main>
</body>
</html>
"""


def size_report(out):
    files = [p for p in out.rglob("*") if p.is_file()]
    total = sum(p.stat().st_size for p in files)
    big = max(files, key=lambda p: p.stat().st_size)
    log(f"  {len(files)} files, {total / 2**20:.0f} MB; largest {big.relative_to(out).as_posix()}"
        f" ({big.stat().st_size / 2**20:.0f} MB)")
    if total > LIMIT:
        fail(f"the demo is {total / 2**20:.0f} MB, over the 1 GB that GitHub Pages publishes")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="_site", help="folder to write the demo to (default: _site)")
    ap.add_argument("--base", default="/foct-virtual-labs/",
                    help="path the site is published at, such as /foct-virtual-labs/ or /")
    ap.add_argument("--repo", default=REPO, help="address of the source code, linked from the demo")
    ap.add_argument("--setup", action="store_true", help="first install the runtimes the demo needs")
    args = ap.parse_args()
    base = "/" + args.base.strip("/") + "/" if args.base.strip("/") else "/"
    repo = args.repo.rstrip("/")
    out = Path(args.out).resolve()

    if args.setup:
        subprocess.check_call([sys.executable, str(ROOT / "tools" / "setup.py"), "--only", ",".join(SETUP_STEPS)])
    missing = [d for d in NEEDED if not (WEB / d).is_dir()]
    if missing:
        fail("not installed: " + ", ".join(missing) + ". Run this again with --setup.")

    log(f"Building the online demo in {out} for {base}")
    fresh_out(out)
    copy_site(out)
    packages = trim_python(out)
    for linux in LINUX:
        pack_linux(out / linux)
    n = 0
    for p in own_files(out):
        rel = p.relative_to(out).as_posix()
        text = p.read_bytes().decode("utf-8")
        if not rel.startswith(THIRD_PARTY):
            text = text.replace("\r\n", "\n")            # a checkout on Windows
        new = rewrite(text, base, repo, rel.startswith(THIRD_PARTY))
        if rel == "index.html":
            new = patch_home(new, base, repo)
        if rel in SERVER_QUESTIONS:
            old, answer = SERVER_QUESTIONS[rel]
            if new.count(old) != 1:
                fail(f"{rel}: the question to the lab server was not found")
            new = new.replace(old, answer)
        if rel in ("index.html", "help.html"):
            if new.count("350+ packages") != 1:
                fail(f"{rel}: expected '350+ packages' once")
            new = new.replace("350+ packages", f"{packages // 10 * 10}+ packages")
        if new != text:
            p.write_bytes(new.encode("utf-8"))
            n += 1
    patch_notebook(out, base)
    (out / "not-in-demo.html").write_text(not_in_demo_page(base, repo), encoding="utf-8")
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
