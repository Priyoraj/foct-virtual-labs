#!/usr/bin/env python3
"""Does every lab start when it is the only one in an exam?

    python tools/check_exam.py

An exam can allow single labs, and the server then refuses the files of all others (NEEDS in server/exam_mode.py).
A shared script that loads one file of another lab is enough to stop a page: once the C lab stayed at "Starting..."
in every exam without R, because the messages for all languages read the list of R's packages. This follows what each
lab's page loads when it starts (scripts, styles and what they import) and asks the server's rules about every file.
GitHub runs it with every change (.github/workflows/demo.yml). Standard library only.
"""
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
from exam_mode import CODE_LABS, LABS, labs_for  # noqa: E402

WEB = ROOT / "web"
IN_PAGE = re.compile(r"""<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"'#?]+\.(?:js|mjs|css))["'?]""")
IN_SCRIPT = re.compile(r"""^\s*(?:import|export)\b[^;"'()]*?(?:from\s*)?["']([./][^"']+)["']""", re.M)       # not import()


def loads(path):
    """The files that a page or a script loads by itself, as paths in web/."""
    text = (WEB / path).read_text(encoding="utf-8", errors="replace")
    for name in (IN_PAGE if path.endswith(".html") else IN_SCRIPT).findall(text):
        yield posixpath.normpath(name.lstrip("/") if name.startswith("/") else posixpath.join(posixpath.dirname(path), name))


def main():
    refused, checked = [], 0
    for lab in LABS:
        page = f"apps/{'code' if lab in CODE_LABS else lab}/index.html"
        if not (WEB / page).is_file():                       # made by tools/setup.py: Jupyter, Office ...
            continue
        todo, seen = [(page, "")], set()
        while todo:
            path, by = todo.pop()
            if path in seen or not (WEB / path).is_file() or path.startswith(("vendor/", "runtimes/")):
                continue
            seen.add(path)
            allowed = labs_for("/" + path, "", False)
            if allowed is not None and lab not in allowed:
                refused.append(f"{LABS[lab]}: {path}, loaded by {by}")
            todo += [(p, path) for p in loads(path)]
        checked += 1
        if len(seen) < 3:
            refused.append(f"{LABS[lab]}: only {len(seen)} files found from {page}; has the page changed?")
    if refused:
        sys.exit("These labs do not start when they are the only one in an exam (NEEDS in server/exam_mode.py):\n  "
                 + "\n  ".join(refused))
    print(f"Exam mode: each of {checked} labs can start alone.")


if __name__ == "__main__":
    main()
