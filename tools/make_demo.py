#!/usr/bin/env python3
"""Build the online demo of FoCT Virtual Labs: a copy of the labs that work without the lab
server, ready for a static web host such as GitHub Pages.

    python tools/make_demo.py --setup --base /foct-virtual-labs/ --out _site

--setup first runs tools/setup.py for the runtimes the demo needs (about 600 MB of downloads,
cached in ./.downloads). --base is the path the site is published at: the labs ask the server
for "/apps/...", "/runtimes/..." and so on, so the copy gets that prefix.

Left out: Jupyter, Office, draw.io, the circuit simulator, the OS, Linux and System Software Labs (to keep the site small), full
Java 21 (it needs a cross-origin isolated site, so Java runs in basic mode) and exam mode (it
needs the lab server). Links to them lead to a page that says so.

The lab itself (./web) is not changed. Only the standard library is needed.
"""
import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
REPO = "https://github.com/Priyoraj/foct-virtual-labs"
LIMIT = 1_000_000_000          # GitHub Pages publishes sites of up to 1 GB
MARKER = ".foct-demo"          # marks a demo build folder, so --out never deletes anything else

SETUP_STEPS = ["monaco", "clang", "teavm", "pyodide", "pywheels", "sql", "mongo", "lexyacc", "viz",
               "wiregasm", "spice", "iot"]
NEEDED = ["vendor/monaco", "runtimes/clang", "runtimes/teavm", "runtimes/pyodide", "runtimes/pywheels",
          "runtimes/sql", "runtimes/mongo", "runtimes/lexyacc", "runtimes/viz", "runtimes/wiregasm",
          "runtimes/spice", "runtimes/iot"]
LEFT_OUT = {"apps/notebook", "apps/drawio", "apps/office", "apps/circuit", "apps/oslab", "apps/linux", "apps/syssoft", "runtimes/javabox",
            "runtimes/oslab", "runtimes/linuxlab", "foct-lab-ca.crt"}
TEXT = {".html", ".js", ".mjs", ".css", ".json"}

# Links to apps the demo leaves out, and the server's own pages, inside FoCT's own files
LEFT_OUT_APP = re.compile(r"""(?<=["'`(])/apps/(?:notebook|drawio|office|circuit|oslab|linux|syssoft)\b[^"'`)\s]*""")
HREF = re.compile(r'href="(/[^"]*)"')
ROOTED = re.compile(r"""(?<=["'`(])/(?=(?:assets|apps|runtimes|vendor)/|(?:help|index)\.html\b)""")
LEFTOVER = re.compile(r"""["'`(]/(?:(?:assets|apps|runtimes|vendor)/|(?:help|index)\.html\b)|href=["']/["']""")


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
        rel = Path(folder).relative_to(WEB)
        return {n for n in names
                if n.startswith(".") or n.endswith((".gz", ".br")) or (rel / n).as_posix() in LEFT_OUT}
    shutil.copytree(WEB, out, ignore=ignore)
    (out / MARKER).write_text("FoCT Virtual Labs online demo build\n", encoding="utf-8")


def own_files(out):
    """FoCT's own pages and scripts; third-party runtimes live under runtimes/ and vendor/."""
    for p in sorted(out.rglob("*")):
        rel = p.relative_to(out).as_posix()
        if p.is_file() and p.suffix in TEXT and not rel.startswith(("runtimes/", "vendor/")):
            yield p


def rewrite(text, base, repo):
    pages = server_pages(repo)
    text = LEFT_OUT_APP.sub(base + "not-in-demo.html", text)

    def href(m):
        target = m.group(1)
        if target == "/":
            return f'href="{base}"'
        return f'href="{pages[target]}"' if target in pages else m.group(0)
    text = HREF.sub(href, text)
    return ROOTED.sub(base, text)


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
        " here in your browser. Jupyter, Office, draw.io, the circuit simulator, the OS, Linux and System Software Labs, full Java 21"
        " and exam mode are only in the full version, which runs on a lab server."
        f' <a href="{repo}">Source code and set-up guide</a></div></div>\n')
    sub("Over plain HTTP Java runs in basic mode. Use secure mode (HTTPS) for the full Java 21 runtime.",
        "The online demo runs Java in basic mode. The full version adds the complete Java 21 runtime.")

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
    if marked != 7:
        fail(f"index.html: expected 7 left-out labs (Jupyter, circuit, draw.io, Office, OS, Linux and System Software Labs), found {marked}")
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
  <h1>This lab is not in the online demo</h1>
  <p>Jupyter notebooks, the Office suite, draw.io diagrams, the circuit simulator, the OS, Linux and System Software
  Labs, full Java 21 and exam mode are part of FoCT Virtual Labs, but not of this online demo: some need the lab server,
  and the others would make the demo too large to host.</p>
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
    n = 0
    for p in own_files(out):
        text = p.read_bytes().decode("utf-8")
        new = rewrite(text, base, repo)
        if p.relative_to(out).as_posix() == "index.html":
            new = patch_home(new, base, repo)
        if new != text:
            p.write_bytes(new.encode("utf-8"))
            n += 1
    (out / "not-in-demo.html").write_text(not_in_demo_page(base, repo), encoding="utf-8")
    log(f"  {n} pages and scripts point to {base}")

    if base != "/":
        left = [f"{p.relative_to(out).as_posix()}:{i}" for p in own_files(out)
                for i, line in enumerate(p.read_bytes().decode("utf-8").split("\n"), 1) if LEFTOVER.search(line)]
        if left:
            fail("still pointing to the server root: " + ", ".join(left))
    size_report(out)
    log("Done.")


if __name__ == "__main__":
    main()
