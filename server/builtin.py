"""The labs' own examples as the lab server sees them: their titles (for the examples page), and copies of the example
files without the examples a teacher has hidden. serve.py sends those copies to the students' PCs instead of the
files, so a hidden example is out of the lab altogether, page source included, not only out of its menu.

The example files are FoCT's own (web/apps/*/examples.js and friends). They are JavaScript, and this reads just
enough of it (strings, template literals, comments and brackets) to find each example, an entry of an object or an
element of an array, and its title. The ready-made circuits, draw.io templates and sample captures of the
third-party labs are switched as a whole (the captures one by one as well).
Only the Python standard library is used.
"""
import json
import os
import re
import threading

from exam_mode import EXAMPLE_STUBS, NO_EXAMPLES

# file (relative to web/, lower case) -> [(lab, variable, nested keys, how its examples are named, key prefix)]
#   "key": the entries of an object, named by their keys; "title": the elements of an array, by their title;
#   "first": the elements of an array of arrays, by their first string
FILES = {
    "apps/code/examples.js": [("c", "EXAMPLES", ["c"], "key", ""), ("cpp", "EXAMPLES", ["cpp"], "key", ""),
                              ("java", "EXAMPLES", ["java"], "key", ""), ("python", "EXAMPLES", ["python"], "key", ""),
                              ("r", "EXAMPLES", ["r"], "key", "")],
    "apps/code/lexyacc-examples.js": [("lex", "EXAMPLES", [], "key", "")],
    "apps/code/verilog-examples.js": [("verilog", "EXAMPLES", [], "key", "")],
    "apps/code/prolog-examples.js": [("prolog", "EXAMPLES", [], "key", "")],
    "apps/code/octave-examples.js": [("octave", "EXAMPLES", [], "key", "")],
    "apps/web/examples.js": [("web", "EXAMPLES", [], "key", "")],
    "apps/asm/examples.js": [("asm", "EXAMPLES", [], "key", "")],
    "apps/chain/examples.js": [("chain", "EXAMPLES", [], "title", "")],
    "apps/git/examples.js": [("git", "EXAMPLES", [], "title", "")],
    "apps/quantum/examples.js": [("quantum", "EXAMPLES", [], "key", "")],
    "apps/oslab/examples.js": [("oslab", "EXAMPLES", [], "title", "")],
    "apps/linux/examples.js": [("linux", "EXAMPLES", [], "title", "")],
    "apps/syssoft/examples.js": [("syssoft", "EXAMPLES", [], "title", "")],
    "apps/i8086/examples.js": [("i8086", "EXAMPLES", [], "title", "")],
    "apps/iot/examples.js": [("iot", "LIST", [], "title", "")],
    "apps/sql/examples.js": [("sql", "EXAMPLES", [], "key", "")],
    "apps/mongo/examples.js": [("mongo", "FOCT_MONGO_EXAMPLES", [], "title", "")],
    "apps/spice/examples.js": [("spice", "EXAMPLES", [], "key", "")],
    "apps/netsim/examples.js": [("netsim", "EXAMPLES", [], "key", "")],
    "apps/cdtools/examples.js": [("cdtools", n, [], "first", n + "/") for n in ("GRAMMARS", "OP_GRAMMARS", "REGEXES", "PROGRAMS")],
}
CAPTURES = "apps/packets/samples/"
WHOLE = {   # third-party labs whose examples are switched as a whole: their list file and their folder
    "circuit": ("apps/circuit/circuitjs116/setuplist.txt", "apps/circuit/circuitjs116/circuits/"),
    "drawio": ("apps/drawio/templates/index.xml", "apps/drawio/templates/"),
}
CD_NAMES = {"GRAMMARS": "Grammar", "OP_GRAMMARS": "Operator grammar", "REGEXES": "Regular expression", "PROGRAMS": "Intermediate code"}


# ---------------------------------------------------------------- just enough JavaScript
def _string_end(s, i):
    q, i = s[i], i + 1
    while i < len(s) and s[i] != q:
        if s[i] == "\\":
            i += 1
        elif s[i] == "\n":
            break
        i += 1
    return i + 1


def _template_end(s, i):
    i += 1
    while i < len(s):
        c = s[i]
        if c == "\\":
            i += 2
            continue
        if c == "`":
            return i + 1
        if c == "$" and s.startswith("${", i):
            i = _code_end(s, i + 2, "}")
            continue
        i += 1
    return i


def _code_end(s, i, close):
    """The index after the bracket `close` that ends the code starting at i."""
    depth = 0
    while i < len(s):
        c = s[i]
        if c in "\"'":
            i = _string_end(s, i)
            continue
        if c == "`":
            i = _template_end(s, i)
            continue
        if s.startswith("//", i):
            j = s.find("\n", i)
            i = len(s) if j < 0 else j
            continue
        if s.startswith("/*", i):
            j = s.find("*/", i + 2)
            i = len(s) if j < 0 else j + 2
            continue
        if c in "([{":
            depth += 1
        elif c in ")]}":
            if depth == 0 and c == close:
                return i + 1
            depth -= 1
        i += 1
    return i


def _entries(s, start):
    """The entries of the object or array literal whose bracket is at s[start]: [(begin, end)] without their commas,
    and the index of the closing bracket."""
    out, i, depth, a = [], start + 1, 0, start + 1
    while i < len(s):
        c = s[i]
        if c in "\"'":
            i = _string_end(s, i)
            continue
        if c == "`":
            i = _template_end(s, i)
            continue
        if s.startswith("//", i):
            j = s.find("\n", i)
            i = len(s) if j < 0 else j
            continue
        if s.startswith("/*", i):
            j = s.find("*/", i + 2)
            i = len(s) if j < 0 else j + 2
            continue
        if c in "([{":
            depth += 1
        elif c in ")]}":
            if depth == 0:
                if _code(s[a:i]):
                    out.append((a, i))
                return out, i
            depth -= 1
        elif c == "," and depth == 0:
            out.append((a, i))
            a = i + 1
        i += 1
    raise ValueError("unbalanced brackets")


def _code(text):
    """The text without comments and blanks (empty for an entry that is only a comment)."""
    return re.sub(r"//[^\n]*|/\*.*?\*/|\s+", "", text, flags=re.S)


STR = r"\"(?:[^\"\\\n]|\\.)*\"|'(?:[^'\\\n]|\\.)*'"


def _unquote(lit):
    try:
        return json.loads(lit if lit[0] == '"' else '"' + lit[1:-1].replace('"', '\\"').replace("\\'", "'") + '"')
    except ValueError:
        return lit[1:-1]


def _name(text, how):
    text = re.sub(r"^(\s|//[^\n]*\n|/\*.*?\*/)*", "", text, flags=re.S)
    if how == "key":
        m = re.match(rf"({STR}|[A-Za-z_$][\w$]*)\s*:", text)
        return (_unquote(m.group(1)) if m.group(1)[0] in "\"'" else m.group(1)) if m else None
    if how == "title":
        m = re.search(rf"\btitle\s*:\s*({STR})", text)
        return _unquote(m.group(1)) if m else None
    m = re.match(rf"\[\s*({STR})", text)
    return _unquote(m.group(1)) if m else None


def _container(s, var, keys):
    m = re.search(rf"(?<![\w$.]){re.escape(var)}\s*=\s*([\[{{])", s) or re.search(rf"\b{re.escape(var)}\s*=\s*([\[{{])", s)
    if not m:
        raise ValueError(f"{var} not found")
    start = m.start(1)
    for key in keys:
        found = None
        for a, b in _entries(s, start)[0]:
            if _name(s[a:b], "key") == key:
                m2 = re.search(r":\s*([\[{])", s[a:b])
                found = a + m2.start(1) if m2 else None
                break
        if found is None:
            raise ValueError(f"{var}.{key} not found")
        start = found
    return start


def examples_in(text, rel):
    """[(lab, key, title)] of a built-in example file, in order."""
    out = []
    for lab, var, keys, how, prefix in FILES.get(rel, []):
        start = _container(text, var, keys)
        for a, b in _entries(text, start)[0]:
            title = _name(text[a:b], how)
            if title is not None:
                out.append((lab, prefix + title, title))
    return out


def without(text, rel, off_labs, hidden):
    """The file's text without the examples of the labs in off_labs and those in hidden[lab]; None if nothing changes."""
    cuts = []
    for lab, var, keys, how, prefix in FILES.get(rel, []):
        gone = hidden.get(lab, set())
        if lab not in off_labs and not gone:
            continue
        start = _container(text, var, keys)
        for a, b in _entries(text, start)[0]:
            title = _name(text[a:b], how)
            if lab in off_labs or (title is not None and prefix + title in gone):
                cuts.append((a, b + 1 if b < len(text) and text[b] == "," else b))
    if not cuts:
        return None
    for a, b in sorted(cuts, reverse=True):
        text = text[:a] + text[b:]
    return text


# ---------------------------------------------------------------- the lab server's side
class Builtin:
    def __init__(self, web):
        self.web = web
        self.lock = threading.Lock()
        self.cache = {}

    def _read(self, rel):
        path = os.path.join(self.web, *rel.split("/"))
        try:
            st = os.stat(path)
        except OSError:
            return None, None
        key = (rel, st.st_mtime_ns, st.st_size)
        with self.lock:
            if key in self.cache:
                return self.cache[key], key
        try:
            with open(path, encoding="utf-8") as f:
                text = f.read()
        except (OSError, UnicodeDecodeError):
            return None, None
        with self.lock:
            self.cache = {k: v for k, v in self.cache.items() if k[0] != rel and not (isinstance(k[0], tuple) and k[0][0] == rel)}
            self.cache[key] = text
        return text, key

    def titles(self):
        """{lab: [{"key", "title"}]} of every lab's own examples, for the examples page."""
        out = {}
        for rel in FILES:
            text, _ = self._read(rel)
            if text is None:
                continue
            try:
                for lab, key, title in examples_in(text, rel):
                    shown = f"{CD_NAMES[key.split('/')[0]]}: {title}" if lab == "cdtools" else title
                    out.setdefault(lab, []).append({"key": key, "title": shown})
            except ValueError:
                continue
        text, _ = self._read(CAPTURES + "samples.json")
        try:
            out["packets"] = [{"key": s["file"], "title": s.get("title") or s["file"]} for s in json.loads(text or "[]")]
        except (ValueError, KeyError, TypeError):
            pass
        for lab, (listing, _) in WHOLE.items():
            text, _ = self._read(listing)
            if text:
                n = (len(re.findall(r"^>?[\w.-]+\.txt\s", text, re.M)) if lab == "circuit" else text.count("<template "))
                out[lab] = {"count": n}
        return out

    def serve(self, rel, off_all, off_labs, hidden):
        """What a student's PC gets instead of the file at rel (its real path inside web/) under the teacher's choices:
        None for the file as it is, (200, text), or (403, message)."""
        rel = rel.replace("\\", "/").lower()
        if rel.endswith((".gz", ".br")):
            rel = rel[:-3]
        if off_all:
            if rel in EXAMPLE_STUBS:
                return 200, EXAMPLE_STUBS[rel]
            if rel.startswith((CAPTURES,) + tuple(d for _, d in WHOLE.values())):
                return 403, NO_EXAMPLES
            return None
        for lab, (listing, folder) in WHOLE.items():
            if lab in off_labs and (rel == listing or rel.startswith(folder)):
                return (200, EXAMPLE_STUBS[listing]) if rel == listing else (403, NO_EXAMPLES)
        if rel.startswith(CAPTURES):
            gone = hidden.get("packets", set())
            if rel == CAPTURES + "samples.json":
                if "packets" in off_labs:
                    return 200, EXAMPLE_STUBS[rel]
                if not gone:
                    return None
                text, _ = self._read(rel)
                try:
                    keep = [s for s in json.loads(text or "[]") if s.get("file") not in gone]
                except (ValueError, AttributeError):
                    return None
                return 200, json.dumps(keep, indent=1)
            name = rel[len(CAPTURES):]
            if "packets" in off_labs or any(name == g.lower() for g in gone):
                return 403, NO_EXAMPLES
            return None
        if rel not in FILES:
            return None
        labs = {g[0] for g in FILES[rel]}
        if not (labs & set(off_labs)) and not any(hidden.get(lab) for lab in labs):
            return None
        if labs <= set(off_labs) and rel in EXAMPLE_STUBS:
            return 200, EXAMPLE_STUBS[rel]
        text, key = self._read(rel)
        if text is None:
            return None
        ck = (key, tuple(sorted(off_labs & labs)), tuple(sorted((lab, tuple(sorted(hidden.get(lab, ())))) for lab in labs)))
        with self.lock:
            if ck in self.cache:
                out = self.cache[ck]
                return None if out is None else (200, out)
        try:
            out = without(text, rel, set(off_labs) & labs, {lab: set(hidden.get(lab, ())) for lab in labs})
        except ValueError:
            out = EXAMPLE_STUBS.get(rel)                       # a file this cannot read: no examples rather than all
        with self.lock:
            self.cache[ck] = out
        return None if out is None else (200, out)
