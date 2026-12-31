"""Reading a teacher's lab manual (PDF or Word .docx) for the examples page (examples.py): its text, split into
experiments, with the programs printed in it.

Only the Python standard library is used. The PDF reader gets the text of PDFs made by Word, LibreOffice, browsers
and LaTeX: compressed streams and object streams, fonts with ToUnicode maps or simple encodings, and the layout of
code (its indentation, from where each line starts). A scanned manual is only pictures of its pages, without text;
the page says so, and Gemini can still read such a PDF itself.
"""
import io
import math
import re
import zipfile
import zlib
import xml.etree.ElementTree as ET

MANUAL_MAX = 40 << 20                      # bytes in an uploaded manual
PAGES_MAX = 600
TEXT_KEEP = 3000                           # characters of an experiment's description that are kept
CODE_KEEP = 20000                          # characters of one program


class ManualProblem(Exception):
    """The manual cannot be read; the message says why."""


# ================================================================ PDF: objects
WS = frozenset(b" \t\r\n\f\x00")
DELIMS = frozenset(b"()<>[]{}/%")
NUM_RE = re.compile(rb"[+-]?(\d+\.?\d*|\.\d+)")
OBJ_RE = re.compile(rb"(?<![0-9])(\d{1,7})\s+(\d{1,5})\s+obj\b")
SIMPLE_STR = re.compile(rb"\(([^()\\]*)\)")


class Ref(tuple):
    pass


class Name(str):
    pass


class Kw(str):
    pass


class Stream:
    def __init__(self, d, raw):
        self.d, self.raw = d, raw


class Lexer:
    def __init__(self, data, pos=0):
        self.d, self.i, self.n = data, pos, len(data)

    def ws(self):
        d, n, i = self.d, self.n, self.i
        while i < n:
            c = d[i]
            if c in WS:
                i += 1
            elif c == 37:                      # % comment
                while i < n and d[i] not in (10, 13):
                    i += 1
            else:
                break
        self.i = i

    def token(self):
        self.ws()
        d, i, n = self.d, self.i, self.n
        if i >= n:
            return None
        c = d[i]
        if c == 40:
            m = SIMPLE_STR.match(d, i)
            if m:
                self.i = m.end()
                return m.group(1)
            return self.string()
        if c == 60:
            if i + 1 < n and d[i + 1] == 60:
                self.i = i + 2
                return "<<"
            j = d.find(b">", i)
            j = n if j < 0 else j
            h = re.sub(rb"[^0-9A-Fa-f]", b"", d[i + 1:j])
            self.i = j + 1
            if len(h) % 2:
                h += b"0"
            return bytes.fromhex(h.decode())
        if c == 62:
            self.i = i + (2 if i + 1 < n and d[i + 1] == 62 else 1)
            return ">>"
        if c in (91, 93, 123, 125):
            self.i = i + 1
            return chr(c)
        if c == 47:
            j = i + 1
            while j < n and d[j] not in WS and d[j] not in DELIMS:
                j += 1
            raw = d[i + 1:j]
            if b"#" in raw:
                raw = re.sub(rb"#([0-9A-Fa-f]{2})", lambda m: bytes([int(m.group(1), 16)]), raw)
            self.i = j
            return Name(raw.decode("latin-1"))
        j = i
        while j < n and d[j] not in WS and d[j] not in DELIMS:
            j += 1
        if j == i:
            self.i = i + 1
            return Kw(chr(c))
        tok = d[i:j]
        self.i = j
        if NUM_RE.fullmatch(tok):
            try:
                return float(tok) if b"." in tok else int(tok)
            except ValueError:
                return 0
        return Kw(tok.decode("latin-1"))

    def string(self):
        d, n = self.d, self.n
        i, depth, out = self.i + 1, 1, bytearray()
        while i < n:
            c = d[i]
            if c == 92:
                i += 1
                if i >= n:
                    break
                c = d[i]
                if c in b"nrtbf":
                    out.append({110: 10, 114: 13, 116: 9, 98: 8, 102: 12}[c])
                    i += 1
                elif 48 <= c <= 55:
                    j, v = i, 0
                    while j < n and j < i + 3 and 48 <= d[j] <= 55:
                        v = v * 8 + d[j] - 48
                        j += 1
                    out.append(v & 255)
                    i = j
                elif c == 13:
                    i += 2 if i + 1 < n and d[i + 1] == 10 else 1
                elif c == 10:
                    i += 1
                else:
                    out.append(c)
                    i += 1
                continue
            if c == 40:
                depth += 1
            elif c == 41:
                depth -= 1
                if depth == 0:
                    i += 1
                    break
            out.append(c)
            i += 1
        self.i = i
        return bytes(out)

    def value(self, tok=None, first=True):
        """One PDF value; tok is its first token when already read."""
        if first:
            tok = self.token()
        if type(tok) is str:
            if tok == "<<":
                out = {}
                while True:
                    k = self.token()
                    if k is None or k == ">>":
                        return out
                    if isinstance(k, Name):
                        out[str(k)] = self.value()
            if tok == "[":
                out = []
                while True:
                    t = self.token()
                    if t is None or t == "]":
                        return out
                    out.append(self.value(t, False))
        if isinstance(tok, int) and not isinstance(tok, bool):
            save = self.i
            t2 = self.token()
            if isinstance(t2, int):
                t3 = self.token()
                if isinstance(t3, Kw) and t3 == "R":
                    return Ref((tok, t2))
            self.i = save
        return tok


def ascii85(data):
    data = re.sub(rb"\s", b"", data)
    if data.startswith(b"<~"):
        data = data[2:]
    end = data.find(b"~>")
    if end >= 0:
        data = data[:end]
    out, group = bytearray(), []
    for c in data:
        if c == 122 and not group:            # z
            out += b"\0\0\0\0"
            continue
        if not 33 <= c <= 117:
            continue
        group.append(c - 33)
        if len(group) == 5:
            v = 0
            for g in group:
                v = v * 85 + g
            out += (v & 0xFFFFFFFF).to_bytes(4, "big")
            group = []
    if group:
        n = len(group)
        group += [84] * (5 - n)
        v = 0
        for g in group:
            v = v * 85 + g
        out += (v & 0xFFFFFFFF).to_bytes(4, "big")[:n - 1]
    return bytes(out)


def lzw(data):
    out, table, bits, prev = bytearray(), [bytes([i]) for i in range(256)] + [b"", b""], 9, None
    buf = nbits = 0
    for byte in data:
        buf = (buf << 8) | byte
        nbits += 8
        while nbits >= bits:
            nbits -= bits
            code = (buf >> nbits) & ((1 << bits) - 1)
            if code == 256:
                table, bits, prev = table[:258], 9, None
                continue
            if code == 257:
                return bytes(out)
            if prev is None:
                entry = table[code] if code < len(table) else b""
            elif code < len(table):
                entry = table[code]
                table.append(prev + entry[:1])
            else:
                entry = prev + prev[:1]
                table.append(entry)
            out += entry
            prev = entry
            if len(table) >= (1 << bits) - 1 and bits < 12:
                bits += 1
    return bytes(out)


def png_unpredict(data, columns, colors=1, bpc=8):
    bpp = max(1, colors * bpc // 8)
    row = (columns * colors * bpc + 7) // 8
    out, prev, i = bytearray(), bytearray(row), 0
    while i + 1 + row <= len(data):
        kind, cur = data[i], bytearray(data[i + 1:i + 1 + row])
        for x in range(row):
            a = cur[x - bpp] if x >= bpp else 0
            b, c = prev[x], (prev[x - bpp] if x >= bpp else 0)
            if kind == 1:
                cur[x] = (cur[x] + a) & 255
            elif kind == 2:
                cur[x] = (cur[x] + b) & 255
            elif kind == 3:
                cur[x] = (cur[x] + (a + b) // 2) & 255
            elif kind == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                cur[x] = (cur[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += cur
        prev = cur
        i += 1 + row
    return bytes(out)


class PDF:
    def __init__(self, data):
        self.d = data
        self.offsets = {}
        for m in OBJ_RE.finditer(data):
            self.offsets[int(m.group(1))] = m.end()          # a later copy (an incremental update) wins
        self.cache = {}
        self.in_streams = None                                # object number -> (object stream number, index)
        self.fonts = {}

    def get(self, num):
        if num in self.cache:
            return self.cache[num]
        self.cache[num] = None                                # a reference to itself ends here
        val = None
        if num in self.offsets:
            val = self._at(self.offsets[num])
        else:
            val = self._from_stream(num)
        self.cache[num] = val
        return val

    def _at(self, pos):
        lx = Lexer(self.d, pos)
        val = lx.value()
        save = lx.i
        t = lx.token()
        if isinstance(t, Kw) and t == "stream" and isinstance(val, dict):
            i = lx.i
            if self.d[i:i + 2] == b"\r\n":
                i += 2
            elif self.d[i:i + 1] in (b"\n", b"\r"):
                i += 1
            length = self.resolve(val.get("Length"))
            end = -1
            if isinstance(length, int) and 0 <= length <= len(self.d) - i:
                if self.d.find(b"endstream", i + length, i + length + 40) >= 0:
                    end = i + length
            if end < 0:
                end = self.d.find(b"endstream", i)
                end = len(self.d) if end < 0 else end
                while end > i and self.d[end - 1] in (10, 13):
                    end -= 1
            return Stream(val, self.d[i:end])
        lx.i = save
        return val

    def _from_stream(self, num):
        if self.in_streams is None:
            self.in_streams = {}
            starts = sorted(self.offsets.items(), key=lambda kv: kv[1])
            for m in re.finditer(rb"/Type\s*/ObjStm", self.d):
                owner = None
                for n, off in starts:
                    if off > m.start():
                        break
                    owner = n
                if owner is None:
                    continue
                st = self.get(owner)
                if not isinstance(st, Stream):
                    continue
                body = self.data(st)
                first = self.resolve(st.d.get("First"))
                if not isinstance(first, int) or body is None:
                    continue
                head = Lexer(body[:first])
                nums = []
                while True:
                    a, b = head.token(), head.token()
                    if not isinstance(a, int) or not isinstance(b, int):
                        break
                    nums.append((a, first + b))
                for a, off in nums:
                    self.in_streams.setdefault(a, (body, off))
        hit = self.in_streams.get(num)
        if not hit:
            return None
        return Lexer(hit[0], hit[1]).value()

    def resolve(self, x, depth=0):
        while isinstance(x, Ref) and depth < 20:
            x = self.get(x[0])
            depth += 1
        return x

    def data(self, st):
        """A stream's bytes, decoded (None for images and filters this reader does not need)."""
        if not isinstance(st, Stream):
            return None
        filters = self.resolve(st.d.get("Filter"))
        parms = self.resolve(st.d.get("DecodeParms"))
        filters = filters if isinstance(filters, list) else ([filters] if filters else [])
        parms = parms if isinstance(parms, list) else [parms] * max(1, len(filters))
        out = st.raw
        for k, f in enumerate(filters):
            f = str(self.resolve(f))
            p = self.resolve(parms[k]) if k < len(parms) else None
            try:
                if f in ("FlateDecode", "Fl"):
                    try:
                        out = zlib.decompress(out)
                    except zlib.error:
                        out = zlib.decompressobj().decompress(out)
                elif f in ("ASCIIHexDecode", "AHx"):
                    h = re.sub(rb"[^0-9A-Fa-f]", b"", out.split(b">")[0])
                    out = bytes.fromhex((h + b"0" * (len(h) % 2)).decode())
                elif f in ("ASCII85Decode", "A85"):
                    out = ascii85(out)
                elif f in ("LZWDecode", "LZW"):
                    out = lzw(out)
                elif f in ("RunLengthDecode", "RL"):
                    res, i = bytearray(), 0
                    while i < len(out) and out[i] != 128:
                        n = out[i]
                        if n < 128:
                            res += out[i + 1:i + 2 + n]
                            i += n + 2
                        else:
                            res += out[i + 1:i + 2] * (257 - n)
                            i += 2
                    out = bytes(res)
                else:
                    return None                               # images (DCT, JPX, CCITT, JBIG2)
            except (ValueError, zlib.error):
                return None
            if isinstance(p, dict) and (self.resolve(p.get("Predictor")) or 1) >= 10:
                out = png_unpredict(out, int(self.resolve(p.get("Columns")) or 1), int(self.resolve(p.get("Colors")) or 1),
                                    int(self.resolve(p.get("BitsPerComponent")) or 8))
        return out

    def root(self):
        refs = re.findall(rb"/Root\s+(\d+)\s+\d+\s+R", self.d)
        for num in reversed(refs):
            r = self.get(int(num))
            if isinstance(r, dict) and "Pages" in r:
                return r
        for num in self.offsets:
            o = self.get(num)
            if isinstance(o, dict) and o.get("Type") == "Catalog":
                return o
        return None

    def pages(self):
        root = self.root()
        out, seen = [], set()

        def walk(node, inherited, depth):
            key = node if isinstance(node, Ref) else None
            if key in seen or depth > 40 or len(out) >= PAGES_MAX:
                return
            if key:
                seen.add(key)
            node = self.resolve(node)
            if not isinstance(node, dict):
                return
            inh = dict(inherited)
            if "Resources" in node:
                inh["Resources"] = node["Resources"]
            kids = self.resolve(node.get("Kids"))
            if isinstance(kids, list):
                for kid in kids:
                    walk(kid, inh, depth + 1)
            elif node.get("Type") != "Pages":
                out.append((node, inh))
        if root:
            walk(root.get("Pages"), {}, 0)
        if not out:                                         # no usable page tree: every /Type /Page object, in order
            for num in sorted(self.offsets, key=lambda n: self.offsets[n]):
                o = self.get(num)
                if isinstance(o, dict) and o.get("Type") == "Page":
                    out.append((o, {"Resources": o.get("Resources")}))
        return out

    def font(self, ref_or_dict):
        key = ref_or_dict if isinstance(ref_or_dict, Ref) else id(ref_or_dict)
        if key not in self.fonts:
            self.fonts[key] = Font(self, self.resolve(ref_or_dict))
        return self.fonts[key]


# ================================================================ PDF: fonts
GLYPHS = {
    "space": " ", "exclam": "!", "quotedbl": '"', "numbersign": "#", "dollar": "$", "percent": "%", "ampersand": "&",
    "quotesingle": "'", "quoteright": "’", "parenleft": "(", "parenright": ")", "asterisk": "*", "plus": "+",
    "comma": ",", "hyphen": "-", "period": ".", "slash": "/", "zero": "0", "one": "1", "two": "2", "three": "3",
    "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9", "colon": ":", "semicolon": ";",
    "less": "<", "equal": "=", "greater": ">", "question": "?", "at": "@", "bracketleft": "[", "backslash": "\\",
    "bracketright": "]", "asciicircum": "^", "underscore": "_", "grave": "`", "quoteleft": "‘", "braceleft": "{",
    "bar": "|", "braceright": "}", "asciitilde": "~", "bullet": "•", "endash": "–", "emdash": "—",
    "quotedblleft": "“", "quotedblright": "”", "quotesinglbase": "‚", "quotedblbase": "„",
    "ellipsis": "…", "fi": "fi", "fl": "fl", "ff": "ff", "ffi": "ffi", "ffl": "ffl", "dagger": "†",
    "daggerdbl": "‡", "trademark": "™", "copyright": "©", "registered": "®", "degree": "°",
    "plusminus": "±", "multiply": "×", "divide": "÷", "minus": "−", "periodcentered": "·",
    "section": "§", "paragraph": "¶", "Euro": "€", "nbspace": " ", "nonbreakingspace": " ",
    "dotlessi": "ı", "germandbls": "ß", "ae": "æ", "AE": "Æ", "oe": "œ", "OE": "Œ",
    "oslash": "ø", "Oslash": "Ø", "lessequal": "≤", "greaterequal": "≥", "notequal": "≠",
    "arrowright": "→", "arrowleft": "←", "infinity": "∞", "summation": "∑", "epsilon": "ε",
    "lambda": "λ", "alpha": "α", "beta": "β", "pi": "π", "mu": "μ", "Omega": "Ω",
    "visiblespace": " ", "circumflex": "^", "tilde": "~", "logicalnot": "¬", "rupee": "₹",
}
STANDARD = {0x27: "’", 0x60: "‘"}               # where Adobe's StandardEncoding differs from ASCII


def glyph(name):
    name = str(name)
    if name in GLYPHS:
        return GLYPHS[name]
    if len(name) == 1:
        return name
    m = re.fullmatch(r"uni([0-9A-Fa-f]{4})+", name)
    if m:
        return "".join(chr(int(name[i:i + 4], 16)) for i in range(3, len(name), 4))
    m = re.fullmatch(r"u([0-9A-Fa-f]{4,6})", name)
    if m:
        try:
            return chr(int(m.group(1), 16))
        except ValueError:
            return ""
    base = name.split(".")[0].split("_")[0]
    return GLYPHS.get(base, base if len(base) == 1 else "")


def parse_cmap(data):
    """A ToUnicode CMap: ({code bytes: text}, [(lo, hi, length, start text or [texts])], code lengths)."""
    single, ranges, lens = {}, [], set()
    hexes = re.compile(rb"<([0-9A-Fa-f\s]*)>|\[|\]|/([^\s<>\[\]/]+)")

    def tokens(block):
        for m in hexes.finditer(block):
            if m.group(0) in (b"[", b"]"):
                yield m.group(0)
            elif m.group(2) is not None:
                yield ("name", m.group(2).decode("latin-1"))
            else:
                h = re.sub(rb"\s", b"", m.group(1))
                yield bytes.fromhex((h + b"0" * (len(h) % 2)).decode())

    def text(b):
        if isinstance(b, tuple):
            return glyph(b[1])
        if len(b) % 2:
            return b.decode("latin-1")
        return b.decode("utf-16-be", "replace")
    for blk in re.finditer(rb"begincodespacerange(.*?)endcodespacerange", data, re.S):
        for t in tokens(blk.group(1)):
            if isinstance(t, bytes) and t not in (b"[", b"]"):
                lens.add(len(t))
    for blk in re.finditer(rb"beginbfchar(.*?)endbfchar", data, re.S):
        ts = [t for t in tokens(blk.group(1)) if t not in (b"[", b"]")]
        for src, dst in zip(ts[0::2], ts[1::2]):
            if isinstance(src, bytes):
                single[src] = text(dst)
                lens.add(len(src))
    for blk in re.finditer(rb"beginbfrange(.*?)endbfrange", data, re.S):
        ts, i = list(tokens(blk.group(1))), 0
        while i + 2 < len(ts):
            lo, hi, dst = ts[i], ts[i + 1], ts[i + 2]
            if not (isinstance(lo, bytes) and isinstance(hi, bytes)) or lo in (b"[", b"]"):
                i += 1
                continue
            if dst == b"[":
                arr, j = [], i + 3
                while j < len(ts) and ts[j] != b"]":
                    arr.append(text(ts[j]))
                    j += 1
                ranges.append((int.from_bytes(lo, "big"), int.from_bytes(hi, "big"), len(lo), arr))
                i = j + 1
            else:
                ranges.append((int.from_bytes(lo, "big"), int.from_bytes(hi, "big"), len(lo), dst))
                i += 3
            lens.add(len(lo))
    return single, ranges, lens


class Font:
    def __init__(self, pdf, fd):
        fd = fd if isinstance(fd, dict) else {}
        self.two = fd.get("Subtype") == "Type0"
        self.single, self.ranges, self.lens = {}, [], set()
        self.table = None                                     # simple fonts: 256 entries
        self.widths, self.default_w = {}, (1000 if self.two else 500)
        self.memo = {}
        base = str(pdf.resolve(fd.get("BaseFont")) or "")
        desc = fd
        if self.two:
            kids = pdf.resolve(fd.get("DescendantFonts"))
            desc = pdf.resolve(kids[0]) if isinstance(kids, list) and kids else {}
            desc = desc if isinstance(desc, dict) else {}
            dw = pdf.resolve(desc.get("DW"))
            self.default_w = dw if isinstance(dw, (int, float)) else 1000
            w = pdf.resolve(desc.get("W"))
            if isinstance(w, list):
                i = 0
                while i < len(w):
                    a = pdf.resolve(w[i])
                    b = pdf.resolve(w[i + 1]) if i + 1 < len(w) else None
                    if isinstance(b, list):
                        for k, v in enumerate(b):
                            v = pdf.resolve(v)
                            if isinstance(v, (int, float)) and isinstance(a, int):
                                self.widths[a + k] = v
                        i += 2
                    elif i + 2 < len(w):
                        c = pdf.resolve(w[i + 2])
                        if isinstance(a, int) and isinstance(b, int) and isinstance(c, (int, float)) and b - a < 70000:
                            for k in range(a, b + 1):
                                self.widths[k] = c
                        i += 3
                    else:
                        break
        else:
            first = pdf.resolve(fd.get("FirstChar"))
            ws = pdf.resolve(fd.get("Widths"))
            if isinstance(first, int) and isinstance(ws, list):
                for k, v in enumerate(ws):
                    v = pdf.resolve(v)
                    if isinstance(v, (int, float)):
                        self.widths[first + k] = v
            self.table = self._simple_table(pdf, fd)
        fdesc = pdf.resolve(desc.get("FontDescriptor") or fd.get("FontDescriptor"))
        flags = pdf.resolve(fdesc.get("Flags")) if isinstance(fdesc, dict) else 0
        self.mono = bool(isinstance(flags, int) and flags & 1) or bool(
            re.search(r"(?i)courier|mono|consol|typewriter|code|fixed|cmtt|lmtt|inconsolata|menlo|lucidaconsole", base))
        tu = pdf.data(pdf.resolve(fd.get("ToUnicode")))
        if tu:
            self.single, self.ranges, self.lens = parse_cmap(tu)
        if not self.lens:
            self.lens = {2} if self.two else {1}
        known = [v for v in self.widths.values() if v > 0]
        self.char_w = (self.widths.get(32) or (sorted(known)[len(known) // 2] if known else 600)) / 1000.0

    @staticmethod
    def _simple_table(pdf, fd):
        enc = pdf.resolve(fd.get("Encoding"))
        base, diffs = None, None
        if isinstance(enc, dict):
            base = pdf.resolve(enc.get("BaseEncoding"))
            diffs = pdf.resolve(enc.get("Differences"))
        elif enc is not None:
            base = enc
        base = str(base or "")
        codec = {"MacRomanEncoding": "mac_roman"}.get(base, "cp1252")
        table = []
        for c in range(256):
            if base not in ("WinAnsiEncoding", "MacRomanEncoding", "PDFDocEncoding") and c in STANDARD:
                table.append(STANDARD[c])
                continue
            try:
                table.append(bytes([c]).decode(codec))
            except UnicodeDecodeError:
                table.append(bytes([c]).decode("latin-1"))
        if isinstance(diffs, list):
            code = 0
            for item in diffs:
                item = pdf.resolve(item)
                if isinstance(item, (int, float)):
                    code = int(item)
                elif isinstance(item, Name):
                    if 0 <= code < 256:
                        table[code] = glyph(item)
                    code += 1
        return table

    def codes(self, s):
        """(code, text) for each character code in a shown string."""
        out, i, n = [], 0, len(s)
        lens = sorted(self.lens)
        while i < n:
            if lens == [1] or (not self.two and 1 in lens and not self.ranges and not self.single):
                c = s[i:i + 1]
                i += 1
            elif lens == [2]:
                c = s[i:i + 2]
                i += 2
            else:
                c = None
                for k in lens:
                    cand = s[i:i + k]
                    if cand in self.single or any(r[2] == k and r[0] <= int.from_bytes(cand, "big") <= r[1] for r in self.ranges):
                        c = cand
                        break
                c = c or s[i:i + lens[0]]
                i += len(c)
            out.append((int.from_bytes(c, "big"), self._text(c)))
        return out

    def _text(self, c):
        if c in self.memo:
            return self.memo[c]
        t = self.single.get(c)
        if t is None and self.ranges:
            v = int.from_bytes(c, "big")
            for lo, hi, k, dst in self.ranges:
                if k == len(c) and lo <= v <= hi:
                    if isinstance(dst, list):
                        t = dst[v - lo] if v - lo < len(dst) else ""
                    elif isinstance(dst, bytes) and len(dst) >= 2:
                        num = int.from_bytes(dst, "big") + (v - lo)
                        try:
                            t = num.to_bytes(len(dst), "big").decode("utf-16-be", "replace")
                        except OverflowError:
                            t = ""
                    elif isinstance(dst, tuple):
                        t = glyph(dst[1])
                    break
        if t is None:
            if self.table is not None and len(c) == 1:
                t = self.table[c[0]]
            elif self.two:
                t = ""                                        # glyph ids without a ToUnicode map cannot be read
            else:
                t = c.decode("latin-1")
        t = t.replace("\x00", "")
        self.memo[c] = t
        return t

    def width(self, code):
        return self.widths.get(code, self.default_w)


# ================================================================ PDF: page text
def mul(a, b):
    return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2],
            a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]


IDENT = [1, 0, 0, 1, 0, 0]


def num(x, d=0.0):
    return float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else d


def page_spans(pdf, page, inh):
    """The text drawn on a page: [(x, y, x_end, size, text, mono)] in page space."""
    spans = []

    def contents(obj):
        obj = pdf.resolve(obj)
        if isinstance(obj, list):
            return b"\n".join(pdf.data(pdf.resolve(o)) or b"" for o in obj)
        return pdf.data(obj) or b""

    def run(data, resources, ctm, depth):
        res = pdf.resolve(resources)
        res = res if isinstance(res, dict) else {}
        fonts = pdf.resolve(res.get("Font"))
        fonts = fonts if isinstance(fonts, dict) else {}
        xobjs = pdf.resolve(res.get("XObject"))
        xobjs = xobjs if isinstance(xobjs, dict) else {}
        lx = Lexer(data)
        ops, saved = [], []
        tm = tlm = IDENT
        font, size, tc, tw, th, tl, rise = None, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0
        gap = False

        def show(s):
            nonlocal tm, gap
            if font is None or not isinstance(s, bytes):
                return
            trm = mul([size * th, 0, 0, size, 0, rise], mul(tm, ctm))
            x0, y0 = trm[4], trm[5]
            fs = math.hypot(trm[2], trm[3]) or abs(size)
            text, adv = [], 0.0
            for code, t in font.codes(s):
                text.append(t)
                w = font.width(code) / 1000.0 * size + tc + (tw if t == " " and not font.two else 0)
                adv += w * th
            tm = mul([1, 0, 0, 1, adv, 0], tm)
            end = mul([size * th, 0, 0, size, 0, rise], mul(tm, ctm))[4]
            t = "".join(text)
            if t:
                spans.append((x0, y0, end, fs, (" " if gap else "") + t, font.mono))
            gap = False

        while True:
            tok = lx.token()
            if tok is None:
                break
            if type(tok) is str:
                if tok in ("[", "<<"):
                    ops.append(lx.value(tok, False))
                continue
            if not isinstance(tok, Kw):
                ops.append(tok)
                continue
            op = str(tok)
            try:
                if op == "BT":
                    tm = tlm = IDENT
                elif op == "Tf" and len(ops) >= 2:
                    ref = fonts.get(str(ops[-2])) if isinstance(ops[-2], Name) else None
                    font = pdf.font(ref) if ref is not None else None
                    size = num(ops[-1], 10)
                elif op == "Td" and len(ops) >= 2:
                    tlm = mul([1, 0, 0, 1, num(ops[-2]), num(ops[-1])], tlm)
                    tm = tlm
                elif op == "TD" and len(ops) >= 2:
                    tl = -num(ops[-1])
                    tlm = mul([1, 0, 0, 1, num(ops[-2]), num(ops[-1])], tlm)
                    tm = tlm
                elif op == "Tm" and len(ops) >= 6:
                    tm = tlm = [num(v) for v in ops[-6:]]
                elif op == "T*":
                    tlm = mul([1, 0, 0, 1, 0, -tl], tlm)
                    tm = tlm
                elif op == "Tj" and ops:
                    show(ops[-1])
                elif op == "'" and ops:
                    tlm = mul([1, 0, 0, 1, 0, -tl], tlm)
                    tm = tlm
                    show(ops[-1])
                elif op == '"' and len(ops) >= 3:
                    tw, tc = num(ops[-3]), num(ops[-2])
                    tlm = mul([1, 0, 0, 1, 0, -tl], tlm)
                    tm = tlm
                    show(ops[-1])
                elif op == "TJ" and ops and isinstance(ops[-1], list):
                    for item in ops[-1]:
                        if isinstance(item, bytes):
                            show(item)
                        elif isinstance(item, (int, float)):
                            tm = mul([1, 0, 0, 1, -item / 1000.0 * size * th, 0], tm)
                            if item < -180:
                                gap = True
                    gap = False
                elif op == "Tc" and ops:
                    tc = num(ops[-1])
                elif op == "Tw" and ops:
                    tw = num(ops[-1])
                elif op == "Tz" and ops:
                    th = num(ops[-1], 100) / 100.0
                elif op == "TL" and ops:
                    tl = num(ops[-1])
                elif op == "Ts" and ops:
                    rise = num(ops[-1])
                elif op == "q":
                    saved.append(ctm)
                elif op == "Q":
                    ctm = saved.pop() if saved else ctm
                elif op == "cm" and len(ops) >= 6:
                    ctm = mul([num(v) for v in ops[-6:]], ctm)
                elif op == "Do" and ops and depth < 4:
                    xo = pdf.resolve(xobjs.get(str(ops[-1])))
                    if isinstance(xo, Stream) and xo.d.get("Subtype") == "Form":
                        m = pdf.resolve(xo.d.get("Matrix"))
                        m = [num(v) for v in m] if isinstance(m, list) and len(m) == 6 else IDENT
                        body = pdf.data(xo)
                        if body:
                            run(body, xo.d.get("Resources") or res, mul(m, ctm), depth + 1)
                elif op == "ID":                             # an inline image: skip its bytes
                    m = re.compile(rb"\sEI(?=[\s/]|$)").search(lx.d, lx.i)
                    lx.i = m.end() if m else lx.n
            except (TypeError, ValueError, IndexError, ZeroDivisionError, OverflowError):
                pass
            ops = []

    run(contents(page.get("Contents")), inh.get("Resources"), IDENT, 0)
    return spans


def page_lines(spans):
    """The spans of a page as lines, top to bottom: [(x, size, mono, text)]."""
    if not spans:
        return []
    spans = sorted(spans, key=lambda s: (-round(s[1], 1), s[0]))
    lines, cur = [], []
    for s in spans:
        if cur and abs(s[1] - cur[0][1]) > 0.45 * max(s[3], cur[0][3], 1):
            lines.append(cur)
            cur = []
        cur.append(s)
    if cur:
        lines.append(cur)
    out = []
    for ln in lines:
        ln.sort(key=lambda s: s[0])
        text, last_end, last = "", None, None
        for s in ln:
            t = s[4]
            if last and abs(s[0] - last[0]) < 0.5 and t == last[4]:
                continue                                       # the same text drawn twice (fake bold)
            if last_end is not None and t and not t[0].isspace() and text and not text[-1].isspace():
                if s[0] - last_end > 0.2 * max(s[3], 1):
                    text += " "
            text += t
            last_end, last = s[2], s
        mono = sum(len(s[4]) for s in ln if s[5]) > 0.6 * max(1, sum(len(s[4]) for s in ln))
        # Where the first visible character is drawn: leading blanks may be glyphs, a gap, or a tab drawn as one space.
        first = next((s for s in ln if s[4].strip()), ln[0])
        per = [(s[2] - s[0]) / len(s[4]) for s in ln if len(s[4]) >= 4 and s[2] > s[0]]
        em = sorted(per)[len(per) // 2] if per and mono else (0.6 if mono else 0.5) * max(first[3], 1)
        lead = len(first[4]) - len(first[4].lstrip())
        x_first = first[0] + lead * ((first[2] - first[0]) / len(first[4]) if first[4] and first[2] > first[0] else em)
        out.append((x_first, max(s[3] for s in ln), mono, text.strip(), max(em, 0.5)))
    return out


def read_pdf(data):
    try:
        pdf = PDF(data)
        pages = pdf.pages()
    except (ValueError, TypeError, RecursionError) as e:
        raise ManualProblem(f"This PDF could not be read ({e}).") from None
    if not pages:
        raise ManualProblem("This PDF has no pages that could be read (is it encrypted or damaged?).")
    if b"/Encrypt" in data[-4096:] or re.search(rb"/Encrypt\s+\d+\s+\d+\s+R", data):
        raise ManualProblem("This PDF is protected (encrypted). Save it again without a password, or upload the Word file.")
    out = []
    for p, (page, inh) in enumerate(pages):
        try:
            lines = page_lines(page_spans(pdf, page, inh))
        except RecursionError:
            lines = []
        if not lines:
            out.append([])
            continue
        sizes = sorted(s for _, s, m, t, _ in lines if t and not m)
        sizes = sizes or sorted(s for _, s, _, t, _ in lines if t)
        body = sizes[len(sizes) // 2] if sizes else 10
        left = min((x for x, _, _, t, _ in lines if t), default=0)
        page_out = []
        for x, size, mono, text, em in lines:
            indent = max(0, min(60, round((x - left) / em))) if text else 0
            page_out.append({"text": " " * indent + text, "mono": mono, "heading": size > body * 1.18 and len(text) < 120})
        out.append(page_out)
    return out


# ================================================================ Word (.docx)
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MC = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"
MONO_FONT = re.compile(r"(?i)courier|mono|consol|code|fixed|lucida console|typewriter|terminal")


def read_docx(data):
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        root = ET.fromstring(z.read("word/document.xml"))
    except (zipfile.BadZipFile, KeyError, ET.ParseError) as e:
        raise ManualProblem(f"This Word file could not be read ({e}). Save it again as .docx (Word 2007 or later).") from None
    styles, numbering = {}, {}
    try:
        for st in ET.fromstring(z.read("word/styles.xml")).iter(W + "style"):
            sid = st.get(W + "styleId") or ""
            name = (st.find(W + "name").get(W + "val") if st.find(W + "name") is not None else "") or ""
            fonts = st.find(f"{W}rPr/{W}rFonts")
            mono = bool(MONO_FONT.search(" ".join(fonts.attrib.values()))) if fonts is not None else False
            styles[sid] = {"heading": bool(re.match(r"(?i)heading|title", name) or re.match(r"(?i)heading", sid)),
                           "mono": mono or bool(re.search(r"(?i)code|preformatted|plain text|source|program", name))}
    except (KeyError, ET.ParseError):
        pass
    try:
        nroot = ET.fromstring(z.read("word/numbering.xml"))
        abstract = {}
        for a in nroot.iter(W + "abstractNum"):
            fmts = {}
            for lvl in a.iter(W + "lvl"):
                f = lvl.find(W + "numFmt")
                fmts[lvl.get(W + "ilvl")] = f.get(W + "val") if f is not None else "decimal"
            abstract[a.get(W + "abstractNumId")] = fmts
        for nm in nroot.iter(W + "num"):
            a = nm.find(W + "abstractNumId")
            if a is not None:
                numbering[nm.get(W + "numId")] = abstract.get(a.get(W + "val"), {})
    except (KeyError, ET.ParseError):
        pass
    counters = {}
    lines = []

    def runs_text(el):
        for ch in el:
            tag = ch.tag
            if tag == W + "p" or tag == MC + "Fallback" or tag in (W + "delText", W + "instrText"):
                continue
            if tag == W + "t":
                yield ch.text or ""
            elif tag == W + "tab":
                yield "\t"
            elif tag in (W + "br", W + "cr"):
                yield "\n"
            elif tag == W + "noBreakHyphen":
                yield "-"
            elif tag == W + "sym":
                try:
                    c = int(ch.get(W + "char") or "0", 16)
                    yield chr(c) if c < 0xF000 else ""
                except ValueError:
                    pass
            else:
                yield from runs_text(ch)

    def para(p):
        ppr = p.find(W + "pPr")
        sid = ""
        prefix = ""
        if ppr is not None:
            ps = ppr.find(W + "pStyle")
            sid = ps.get(W + "val") if ps is not None else ""
            npr = ppr.find(W + "numPr")
            if npr is not None:
                nid = npr.find(W + "numId")
                lvl = npr.find(W + "ilvl")
                nid = nid.get(W + "val") if nid is not None else None
                lvl = lvl.get(W + "val") if lvl is not None else "0"
                fmt = numbering.get(nid, {}).get(lvl, "bullet")
                if nid and nid != "0":
                    key = (nid, lvl)
                    counters[key] = counters.get(key, 0) + 1
                    for k in list(counters):
                        if k[0] == nid and int(k[1]) > int(lvl):
                            del counters[k]
                    n = counters[key]
                    if fmt == "decimal":
                        prefix = f"{n}. "
                    elif fmt in ("lowerLetter", "upperLetter"):
                        c = chr(96 + n) if n <= 26 else str(n)
                        prefix = (c.upper() if fmt == "upperLetter" else c) + ". "
                    elif fmt in ("lowerRoman", "upperRoman"):
                        r = roman(n)
                        prefix = (r if fmt == "upperRoman" else r.lower()) + ". "
                    elif fmt != "none":
                        prefix = "• "
        style = styles.get(sid, {})
        fonts = [f for r in p.iter(W + "rFonts") for f in r.attrib.values()]
        mono = style.get("mono", False) or (bool(fonts) and all(MONO_FONT.search(f) for f in fonts))
        text = prefix + "".join(runs_text(p))
        for k, part in enumerate(text.split("\n")):
            lines.append({"text": part.rstrip(), "mono": mono, "heading": style.get("heading", False) and k == 0})

    def walk(el):
        for ch in el:
            if ch.tag == MC + "Fallback":
                continue
            if ch.tag == W + "p":
                para(ch)
                for box in ch.iter(W + "txbxContent"):      # text boxes inside the paragraph
                    walk(box)
            elif ch.tag == W + "tbl":
                walk(ch)
                lines.append({"text": "", "mono": False, "heading": False})
            else:
                walk(ch)
    body = root.find(W + "body")
    walk(body if body is not None else root)
    return [lines]


def roman(n):
    out = ""
    for v, s in ((1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"), (50, "L"), (40, "XL"),
                 (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= v:
            out += s
            n -= v
    return out


# ================================================================ the text of a manual
def read_manual(name, data):
    """{"kind", "pages", "lines": [{"text", "mono", "heading", "page"}], "scanned"} for an uploaded manual."""
    if not data:
        raise ManualProblem("The file is empty.")
    if len(data) > MANUAL_MAX:
        raise ManualProblem(f"The file is too large (more than {MANUAL_MAX >> 20} MB).")
    low = str(name or "").lower()
    if data[:5] == b"%PDF-" or (low.endswith(".pdf") and b"%PDF-" in data[:1024]):
        kind, pages = "pdf", read_pdf(data)
    elif data[:2] == b"PK" and (low.endswith(".docx") or b"word/document.xml" in data[:4000] or low.endswith(".docm")):
        kind, pages = "docx", read_docx(data)
    elif data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ManualProblem("This is an old Word file (.doc). Open it in Word and save it as .docx or PDF, then upload that.")
    else:
        raise ManualProblem("Upload the manual as a PDF or a Word (.docx) file.")
    pages = drop_repeats(pages)
    lines = []
    for p, page in enumerate(pages):
        for k, ln in enumerate(page):
            lines.append(dict(ln, page=p + 1, text=clean_line(ln["text"])))
    text_chars = sum(len(ln["text"].strip()) for ln in lines)
    return {"kind": kind, "pages": len(pages), "lines": lines,
            "scanned": kind == "pdf" and text_chars < 40 * max(1, len(pages)) * 0.2 and text_chars < 400}


LIGATURES = str.maketrans({"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st",
                           "ﬆ": "st", " ": " ", "​": None, "﻿": None, "\x0c": None, "­": None})


def clean_line(text):
    text = text.translate(LIGATURES)
    return "".join(ch for ch in text if ch == "\t" or ch >= " ")


def drop_repeats(pages):
    """Running headers and footers (the same line on most pages) and lone page numbers are not part of the text."""
    if len(pages) < 4:
        return pages
    seen = {}
    norm = lambda t: re.sub(r"\d+", "#", t.strip().lower())
    for page in pages:
        for t in {norm(ln["text"]) for ln in page[:3] + page[-3:] if ln["text"].strip()}:
            seen[t] = seen.get(t, 0) + 1
    common = {t for t, c in seen.items() if c >= max(3, 0.4 * len(pages))}
    out = []
    for page in pages:
        keep = []
        for k, ln in enumerate(page):
            t = ln["text"].strip()
            edge = k < 3 or k >= len(page) - 3
            structure = EXP_RE.match(t) or AIM_RE.match(t) or CODE_START.match(t) or CODE_END.match(t)
            if edge and not structure and (norm(t) in common or re.fullmatch(
                    r"(?i)(page\s*)?[-–]?\s*\d{1,4}\s*[-–]?(\s*(of|/)\s*\d{1,4})?", t)):
                continue                                    # an experiment heading at the top of each page stays
            keep.append(ln)
        out.append(keep)
    return out


# ================================================================ experiments
EXP_RE = re.compile(r"^\s*(?:experiment|expt|exp|program(?:me)?|prog|practical|lab(?:oratory)?(?:\s+(?:session|work|exercise|assignment))?"
                    r"|assignment|exercise|week|task|problem|activity)\s*(?:no\.?|number|#)?\s*[-:.]?\s*(\d{1,3}|[ivxlc]{1,6})(?![\w])"
                    r"\s*(?:[.:)\-–—]+\s*)?(.*)$", re.I)
AIM_RE = re.compile(r"^\s*(?:aim|objective|objectives|problem\s+statement|problem|title|question|statement)"
                    r"(?:\s+of\s+the\s+(?:experiment|program|practical|lab))?\s*[:.\-–—]\s*(.*)$", re.I)
NUM_ITEM_RE = re.compile(r"^\s*(?:q\.?\s*)?(\d{1,2})\s*[.)]\s+((?:write|implement|design|develop|create|simulate|construct|study|"
                         r"program|demonstrate|perform|find|draw|build|use|generate|compute|calculate|convert|display|print|"
                         r"read|sort|search|consider|given|define|make|plot|verify|analy[sz]e|apply|model|configure|set\s*up)\b.*)$", re.I)
TOC_RE = re.compile(r"(\.{3,}|…|_{3,}|\s{4,}|\t)\s*\d{1,3}\s*$")
CODE_START = re.compile(r"^\s*(?:program|source\s*code|code|coding|program\s*code|implementation|solution|query|queries|sql|"
                        r"netlist|commands?|script|lex\s*(?:program|file|code)?|yacc\s*(?:program|file|code)?|"
                        r"program\s*listing|listing)\s*(?:\(\w+\))?\s*[:\-–—]?\s*$", re.I)
CODE_END = re.compile(r"^\s*(?:output|outputs|sample\s+output|expected\s+output|program\s+output|result|results|conclusion|"
                      r"viva(?:\s*voce)?|viva\s+questions|questions|precautions?|observations?|sample\s+input|input|"
                      r"execution|screenshots?|discussion|exercises?|post[-\s]?lab|pre[-\s]?lab|inference|outcome|"
                      r"algorithm|theory|procedure|flow\s*chart|explanation)\s*(?:\([^)]*\))?\s*[:\-–—]?\s*(.*)$", re.I)
CODEY = [re.compile(p, f) for p, f in (
    (r"^\s*#\s*(include|define|ifndef|ifdef|endif|pragma)\b", 0),
    (r"\b(int|void|float|char|double|long|short|unsigned|bool|string|struct|auto)\s+\*?\s*\w+\s*(\(|=|;|\[|,)", 0),
    (r"^\s*(public|private|protected|static|class|interface|import|package|using\s+namespace|template)\b", 0),
    (r";\s*(//.*|/\*.*)?$", 0),
    (r"^\s*[{}]+\s*;?\s*$", 0),
    (r"^\s*(if|for|while|switch|else|return|do|case|break|continue|try|catch|throw|elif|except|finally|with|def|lambda|yield)\b.*[:({;]?", 0),
    (r"\b(printf|scanf|puts|gets|fgets|malloc|free|cout|cin|endl|System\.out|Scanner|print|input|range|len)\s*\(?", 0),
    (r"^\s*(select|insert|update|delete|create|alter|drop|truncate|grant|revoke|commit|rollback|declare|begin|end|"
     r"from|where|group\s+by|order\s+by|having|values|set|join|union)\b", re.I),
    (r"^\s*%[{}%]|^\s*%(token|left|right|type|union|start|option|x|s)\b", 0),
    (r"^\s*db\.\w+|^\s*use\s+\w+\s*$|^\s*show\s+(dbs|collections)\b", 0),
    (r"^\s*\.(tran|ac|dc|op|model|subckt|ends|end|include|param|lib|noise|print|plot|probe|control|endc)\b", re.I),
    (r"^\s*[rclvidqmxegfhbj]\w*\s+\w+\s+\w+(\s+\S+)?\s*$", re.I),
    (r"^\s*\w+(\[[^\]]*\])?\s*(=|\+=|-=|\*=|/=|\+\+|--)\s*[^=]", 0),
    (r"^\s*(//|/\*|\*/|\*\s|#\s)", 0),
    (r"^\s*[\w.]+(\[[^\]]*\]|\$[\w.]+)*\s*<<?-|^\s*(library|require|cat|summary|str|head|plot|hist|barplot|pie|boxplot|lines|ggplot|geom_\w+)\s*\(", 0),   # R
)]
QUOTES = str.maketrans({"‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'", "“": '"',
                        "”": '"', "„": '"', "″": '"', "–": "-", "—": "-", "−": "-",
                        " ": " ", "…": "...", "×": "*", "ﬁ": "fi", "ﬂ": "fl", "•": "*"})


def codey(line):
    t = line["text"]
    if not t.strip():
        return 0
    score = sum(1 for rx in CODEY if rx.search(t))
    if line.get("mono"):
        score += 2
    words = re.findall(r"[A-Za-z]{3,}", t)
    if len(words) > 10 and not line.get("mono") and not re.search(r"[;{}()=<>]", t):
        score -= 2                                          # a sentence
    return score


def code_blocks(lines):
    """The programs in an experiment's lines: [(start, end)] ranges of code lines."""
    blocks, i, n = [], 0, len(lines)
    marked = False
    while i < n:                                            # 1. a "Program:" heading starts code, "Output:" ends it
        if CODE_START.match(lines[i]["text"]):
            j = i + 1
            while j < n and not CODE_END.match(lines[j]["text"]) and not EXP_RE.match(lines[j]["text"]):
                if CODE_START.match(lines[j]["text"]) and j > i + 1:
                    break
                j += 1
            body = [k for k in range(i + 1, j) if lines[k]["text"].strip()]
            if body and sum(1 for k in body if codey(lines[k]) > 0) >= max(2, len(body) * 0.4):
                blocks.append((i + 1, j))
                marked = True
            i = j
            continue
        i += 1
    if marked:
        return blocks
    i = 0                                                   # 2. otherwise: runs of lines that look like code
    while i < n:
        if codey(lines[i]) >= 1:
            j, quiet, last_code = i, 0, i
            while j < n and quiet <= 2:
                s = codey(lines[j])
                if s >= 1:
                    quiet, last_code = 0, j
                elif CODE_END.match(lines[j]["text"]) or EXP_RE.match(lines[j]["text"]) or AIM_RE.match(lines[j]["text"]):
                    break
                else:
                    quiet += 1
                j += 1
            body = [k for k in range(i, last_code + 1) if lines[k]["text"].strip()]
            strong = sum(1 for k in body if codey(lines[k]) >= 2)
            if len(body) >= 3 and strong >= 2:
                blocks.append((i, last_code + 1))
            i = max(last_code + 1, i + 1)
            continue
        i += 1
    return blocks


def block_text(lines, start, end):
    rows = [ln["text"].translate(QUOTES).expandtabs(4).rstrip() for ln in lines[start:end]]
    while rows and not rows[0].strip():
        rows.pop(0)
    while rows and not rows[-1].strip():
        rows.pop()
    nums = [re.match(r"^\s*(\d{1,4})[.:)]?\s", r) for r in rows if r.strip()]
    if len(nums) >= 3 and all(nums) and [int(m.group(1)) for m in nums] == list(range(int(nums[0].group(1)), int(nums[0].group(1)) + len(nums))):
        rows = [re.sub(r"^\s*\d{1,4}[.:)]?\s", "", r, count=1) if r.strip() else r for r in rows]   # numbered code lines
    if rows:
        lead = min(len(r) - len(r.lstrip()) for r in rows if r.strip())
        rows = [r[lead:] for r in rows]
    text = "\n".join(rows).strip("\n") + "\n"
    return text[:CODE_KEEP]


def split_experiments(lines, fallback_title="Lab manual"):
    """The manual's experiments: [{"n", "title", "aim", "text", "code": [programs]}]."""
    lines = [ln for ln in lines if not TOC_RE.search(ln["text"]) or len(ln["text"]) > 140]
    marks = [i for i, ln in enumerate(lines) if EXP_RE.match(ln["text"]) and len(ln["text"]) < 200]
    if len(marks) < 2:
        heads = [i for i, ln in enumerate(lines) if ln.get("heading") and ln["text"].strip()
                 and any(AIM_RE.match(x["text"]) for x in lines[i + 1:i + 8])]
        marks = heads if len(heads) >= 2 else marks
    if len(marks) < 2:
        aims = [i for i, ln in enumerate(lines) if AIM_RE.match(ln["text"])]
        marks = aims if len(aims) >= 2 else marks
    if len(marks) < 2:
        items = [i for i, ln in enumerate(lines) if NUM_ITEM_RE.match(ln["text"])]
        marks = items if len(items) >= 2 else marks
    if not marks:
        marks = [0]
    elif marks[0] > 0 and not any(ln["text"].strip() for ln in lines[:marks[0]] if codey(ln) >= 2):
        pass
    exps = []
    for k, start in enumerate(marks):
        end = marks[k + 1] if k + 1 < len(marks) else len(lines)
        seg = lines[start:end]
        if not seg:
            continue
        head = seg[0]["text"].strip()
        num = None
        title = ""
        m = EXP_RE.match(head)
        if m:
            num = m.group(1)
            title = m.group(2).strip(" .:-–—")
        else:
            m = NUM_ITEM_RE.match(head)
            if m:
                num, title = m.group(1), m.group(2).strip()
        aim = ""
        for j, ln in enumerate(seg[:14]):
            am = AIM_RE.match(ln["text"])
            if am:
                parts = [am.group(1).strip()]
                for nxt in seg[j + 1:j + 6]:
                    t = nxt["text"].strip()
                    if not t or CODE_END.match(t) or CODE_START.match(t) or AIM_RE.match(t) or codey(nxt) >= 2:
                        break
                    parts.append(t)
                aim = " ".join(p for p in parts if p)
                break
        blocks = code_blocks(seg)
        in_code = {i for a, b in blocks for i in range(a, b)}
        prose = "\n".join(ln["text"].strip() for i, ln in enumerate(seg) if i not in in_code and ln["text"].strip())
        if not title:
            title = (aim or next((ln["text"].strip() for ln in seg[1:6] if ln["text"].strip() and codey(ln) < 2), "") or head)
        if not aim and m and len(title) > 25:
            aim = title
        title = re.sub(r"\s+", " ", title).strip()
        if len(title) > 110:
            cut = title[:110].rsplit(" ", 1)[0]
            title = cut + "…"
        exps.append({"n": str(num) if num else str(k + 1), "title": title or fallback_title,
                     "aim": re.sub(r"\s+", " ", aim).strip()[:600], "text": prose[:TEXT_KEEP],
                     "code": [block_text(seg, a, b) for a, b in blocks][:6], "page": seg[0].get("page", 1)})
    # an experiment number that comes twice (the list of contents, then the experiment): keep the longer one
    best = {}
    for e in exps:
        key = e["n"].lower()
        if key not in best or len(e["text"]) + 5 * sum(len(c) for c in e["code"]) > len(best[key]["text"]) + 5 * sum(len(c) for c in best[key]["code"]):
            best[key] = e
    out = [e for e in exps if best.get(e["n"].lower()) is e]
    return [e for e in out if e["text"].strip() or e["code"]][:150]


def summarize(manual, name):
    """What the page shows about an uploaded manual."""
    lines = manual["lines"]
    stem = re.sub(r"\.(pdf|docx|docm)$", "", str(name or "manual"), flags=re.I)
    exps = split_experiments(lines, stem) if not manual["scanned"] else []
    return {"name": str(name or "manual")[:200], "kind": manual["kind"], "pages": manual["pages"],
            "scanned": manual["scanned"], "chars": sum(len(ln["text"]) for ln in lines), "experiments": exps}


# ================================================================ experiments as examples of a lab
TURBO = [(re.compile(r"^\s*#\s*include\s*[<\"]conio\.h[>\"]\s*\n", re.M), "", "conio.h"),
         (re.compile(r"^\s*clrscr\s*\(\s*\)\s*;\s*\n", re.M), "", "clrscr()"),
         (re.compile(r"^(\s*)getch\s*\(\s*\)\s*;\s*\n", re.M), "", "getch()"),
         (re.compile(r"\bvoid\s+main\s*\(\s*(void)?\s*\)"), "int main(void)", "void main()")]


def modernise_c(code, cpp, warnings):
    """Turbo C/C++ habits that a modern compiler refuses: conio.h, clrscr(), getch(), void main(), iostream.h."""
    if re.search(r"#\s*include\s*[<\"]graphics\.h[>\"]", code):       # the lab runs these as Turbo C did, getch() included
        return code
    fixed = []
    for rx, new, what in TURBO:
        code2 = rx.sub(new, code)
        if code2 != code:
            fixed.append(what)
            code = code2
    if cpp and re.search(r"#\s*include\s*[<\"](iostream|fstream|iomanip)\.h[>\"]", code):
        code = re.sub(r"#\s*include\s*[<\"](iostream|fstream|iomanip|string)\.h[>\"]", r"#include <\1>", code)
        if "using namespace std" not in code:
            code = re.sub(r"(#include[^\n]*\n)(?![\s\S]*#include)", r"\1using namespace std;\n", code, count=1)
        fixed.append("iostream.h")
    if "int main(void)" in code and "void main" not in code and fixed and "return" not in code.split("int main(void)", 1)[1]:
        code = re.sub(r"\}\s*$", "    return 0;\n}\n", code.rstrip() + "\n", count=1)
    if fixed:
        warnings.append("Turbo C parts were changed for a modern compiler: " + ", ".join(fixed) + ".")
    return code


ORACLE = re.compile(r"\b(varchar2|number\s*\(|nvl\s*\(|sysdate|dual\b|create\s+or\s+replace|dbms_output|%type|%rowtype|"
                    r"exception\s+when|^\s*/\s*$)", re.I | re.M)


def as_examples(lab, experiments):
    """The manual's own programs as examples of a lab, in the form read_reply() gives (examples.py checks them)."""
    rows = []
    for e in experiments:
        title = f"{e['n']}. {e['title']}" if e.get("n") and not e["title"].lower().startswith(("exp", "prog", "practical")) else e["title"]
        title = title[:80]
        code = e.get("code") or []
        warnings = []
        if lab in ("netsim", "cdtools"):
            rows.append({"title": title, "problem": "This lab's examples are not programs: use the prompt for these experiments."})
            continue
        if not code:
            rows.append({"title": title, "problem": "The manual has no program for this experiment: use the prompt to have one written."})
            continue
        try:
            data = _data_for(lab, e, code, warnings)
        except ValueError as err:
            rows.append({"title": title, "problem": str(err)})
            continue
        rows.append({"title": title, "about": (e.get("aim") or "")[:300], "data": data, "warnings": warnings})
    return rows


def _data_for(lab, e, code, warnings):
    longest = max(code, key=len)
    if lab in ("c", "cpp", "java"):
        mains = [c for c in code if re.search(r"\bmain\s*\(", c)]
        prog = max(mains, key=len) if mains else longest
        if lab in ("c", "cpp"):
            prog = modernise_c(prog, lab == "cpp", warnings)
            if not re.search(r"\bmain\s*\(", prog):
                raise ValueError("The program in the manual has no main(): use the prompt to have it written.")
        if len(code) > 1:
            warnings.append(f"The manual has {len(code)} code parts for this experiment; the one with main() was taken.")
        return {"code": prog}
    if lab in ("python", "r", "octave", "prolog", "asm", "quantum"):
        return {"code": longest}
    if lab == "git":
        steps = [ln.strip() for c in code for ln in c.splitlines() if re.match(r"\s*(\$\s*)?git\s", ln)]
        if not steps:
            raise ValueError("No Git commands were found for this experiment.")
        text = re.sub(r"(?m)^[@!$?#]\s*", "", (e.get("aim") or e["title"]).strip())
        return {"code": f"@ exp-{re.sub(r'[^0-9A-Za-z]+', '', str(e['n'])) or '1'}\n{text}\n" + "\n".join("$ " + re.sub(r"^\$\s*", "", s) for s in steps) + "\n"}
    if lab == "web":
        files = {}
        for c in code:
            kind = ("php" if "<?php" in c else "html" if re.search(r"<(html|!doctype|body|form|table|h1|div)\b", c, re.I)
                    else "css" if re.search(r"[^{}]+\{\s*[\w-]+\s*:[^{}]*\}", c) and "function" not in c else "js")
            name = {"php": "index.php", "html": "index.html", "css": "style.css", "js": "script.js"}[kind]
            k = 2
            while name in files:
                name, k = {"php": f"page{k}.php", "html": f"page{k}.html", "css": f"style{k}.css", "js": f"script{k}.js"}[kind], k + 1
            files[name] = c
        if not any(f.endswith((".html", ".php")) for f in files):
            raise ValueError("No page (HTML or PHP) was found for this experiment.")
        return {"files": files}
    if lab == "verilog":
        bench = [c for c in code if re.search(r"(?m)^\s*module\s+\w+\s*(\(\s*\))?\s*;", c)]
        design = [c for c in code if c not in bench and re.search(r"\bmodule\b", c)]
        if not bench and not design:
            raise ValueError("No Verilog module was found for this experiment.")
        files = {}
        if design:
            files["design.v"] = "\n".join(design)
        if bench:
            files["testbench.v"] = "\n".join(bench)
        else:
            warnings.append("The manual has no test bench for it: use the prompt to have one written.")
        return {"files": files}
    if lab == "chain":
        sol = "\n".join(c for c in code if re.search(r"\b(contract|library|interface)\s+\w+", c))
        if not sol:
            raise ValueError("No Solidity contract was found for this experiment.")
        name = (re.findall(r"\bcontract\s+(\w+)", sol) or ["Contract"])[-1]
        fixed = re.sub(r"pragma\s+solidity\s+[^;]+;", "pragma solidity ^0.8.0;", sol)
        if fixed != sol:
            warnings.append("Its pragma was changed to ^0.8.0, the lab's version: older programs may need small changes.")
        return {"files": {f"{name}.sol": fixed}}
    if lab == "lex":
        files = {}
        for k, c in enumerate(code):
            is_yacc = bool(re.search(r"^\s*%(token|union|left|right|start|type)\b|\byyparse\s*\(|^\s*\w+\s*:\s*[^\n]*\n\s*[|;]", c, re.M))
            is_lex = "%%" in c and not is_yacc
            if not (is_yacc or is_lex):
                continue
            base = re.sub(r"[^a-z0-9]+", "", e["title"].lower())[:12] or f"prog{e['n']}"
            name = f"{base}.{'y' if is_yacc else 'l'}"
            if name in files:
                name = f"{base}{k + 1}.{'y' if is_yacc else 'l'}"
            files[name] = c
        if not any(f.endswith(".l") for f in files):
            raise ValueError("No lex (.l) program was found for this experiment.")
        return {"files": files}
    if lab == "oslab":
        return {"name": "", "text": modernise_c(longest, False, warnings) if "#include" in longest else longest}
    if lab == "linux":
        return {"text": "\n".join(c.rstrip() for c in code)}
    if lab == "syssoft":
        return {"name": "", "text": longest}
    if lab == "i8086":
        return {"name": "", "text": longest}
    if lab == "iot":
        sketches = [c for c in code if re.search(r"\bvoid\s+(setup|loop)\s*\(", c)]
        prog = max(sketches, key=len) if sketches else longest
        warnings.append("The manual's circuit is not read: the example opens on the board alone (add its parts in the lab), "
                        "or use the prompt to have the circuit written as well.")
        return {"name": "", "text": prog, "board": "", "parts": []}
    if lab == "sql":
        sql = "\n".join(code)
        if ORACLE.search(sql):
            warnings.append("It uses Oracle SQL (VARCHAR2, NUMBER, PL/SQL ...), which SQLite and PostgreSQL do not all run: "
                            "the prompt can have it rewritten.")
        return {"sql": sql, "needs": None, "engine": None}
    if lab == "mongo":
        return {"code": "\n".join(code), "needs": None}
    if lab == "spice":
        net = next((c for c in code if re.search(r"(?im)^\s*\.(tran|ac|dc|op)\b", c)), longest)
        if not re.match(r"(?i)\s*[rclvidqmx]\w*\s+\S+\s+\S+", net.splitlines()[0] if net.strip() else ""):
            return {"netlist": net}
        return {"netlist": f"{e['title']}\n{net}"}
    if lab == "jupyter":
        cells = [{"type": "markdown", "source": f"# {e['title']}\n\n{e.get('aim') or ''}".strip()}]
        cells += [{"type": "code", "source": c} for c in code]
        in_r = any(re.search(r"^\s*[\w.$]+\s*<-|^\s*library\s*\(", c, re.M) for c in code)
        return {"name": f"exp-{e['n']}", "cells": cells, "language": "r" if in_r else "python"}
    raise ValueError("Choose a lab.")


def tasks_text(experiments, use_code):
    """The experiments, as the part of a prompt that says what to write."""
    out = []
    for e in experiments:
        part = [f"Experiment {e['n']}: {e['title']}"]
        if e.get("aim") and e["aim"] not in e["title"]:
            part.append(f"Aim: {e['aim']}")
        detail = e.get("text", "").strip()
        if detail:
            lines = [ln for ln in detail.splitlines() if ln.strip() and ln.strip() not in (e["title"], e.get("aim"))]
            detail = re.sub(r"\s+\n", "\n", "\n".join(lines))[:900]
            if detail:
                part.append("From the manual:\n" + detail)
        if use_code and e.get("code"):
            part.append("The manual's program (rewrite it so that it works in this lab, and fix any mistakes):\n"
                        + max(e["code"], key=len)[:6000].rstrip())
        out.append("\n".join(part))
    return "\n\n".join(out)
