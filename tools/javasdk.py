"""Read, inspect and repair the TeaVM javac class library (compile-classlib-teavm.bin).

The archive is gzip( repeat [u16 name length][name][u32 data length][class file bytes] ).

The published library still contains TeaVM's internal method names (getMessage0, getClass0,
wait0 ...) carrying @org.teavm.interop.Rename("getMessage") etc., so javac cannot see
Throwable.getMessage(), Object.getClass(), Object.wait()/notify() and friends.
`fix_archive` applies @Rename and @Remove the same way TeaVM does when it builds its library.
Its lists of nested classes still say org/teavm/classlib/java/util/TMap$Entry for java/util/Map$Entry,
so javac cannot find Map.Entry, AbstractMap.SimpleEntry ...: they get their public names too.

    python tools/javasdk.py web/runtimes/teavm/compile-classlib-teavm.bin
"""
import gzip
import re
import struct
import sys

INTERNAL = re.compile(r"org/teavm/classlib/((?:\w+/)*)T([A-Z]\w*(?:\$\w+)*)")


def read_archive(path):
    raw = gzip.decompress(open(path, "rb").read())
    pos, entries = 0, []
    while pos < len(raw):
        (n,) = struct.unpack(">H", raw[pos:pos + 2]); pos += 2
        name = raw[pos:pos + n].decode(); pos += n
        (ln,) = struct.unpack(">I", raw[pos:pos + 4]); pos += 4
        entries.append([name, raw[pos:pos + ln]]); pos += ln
    return entries


def write_archive(path, entries):
    out = bytearray()
    for name, data in entries:
        nb = name.encode()
        out += struct.pack(">H", len(nb)) + nb + struct.pack(">I", len(data)) + data
    with open(path, "wb") as f:
        f.write(gzip.compress(bytes(out), compresslevel=9, mtime=0))


class ClassFile:
    def __init__(self, data):
        d = self.data = data
        (count,) = struct.unpack(">H", d[8:10])
        pos, i = 10, 1
        self.cp = [None]
        self.cp_raw = []          # raw bytes of each entry, in order
        while i < count:
            tag = d[pos]
            start = pos
            if tag == 1:
                (ln,) = struct.unpack(">H", d[pos + 1:pos + 3])
                self.cp.append((1, d[pos + 3:pos + 3 + ln].decode("utf-8", "replace")))
                pos += 3 + ln
            elif tag in (3, 4):
                self.cp.append((tag, d[pos + 1:pos + 5])); pos += 5
            elif tag in (5, 6):
                self.cp.append((tag, d[pos + 1:pos + 9])); pos += 9
            elif tag in (7, 8, 16, 19, 20):
                self.cp.append((tag, d[pos + 1:pos + 3])); pos += 3
            elif tag in (9, 10, 11, 12, 17, 18):
                self.cp.append((tag, d[pos + 1:pos + 5])); pos += 5
            elif tag == 15:
                self.cp.append((tag, d[pos + 1:pos + 4])); pos += 4
            else:
                raise ValueError(f"bad constant pool tag {tag}")
            self.cp_raw.append(d[start:pos])
            if tag in (5, 6):
                self.cp.append(None)
                i += 1
            i += 1
        self.cp_count = count
        self.cp_end = pos
        self.access, self.this_idx, self.super_idx = struct.unpack(">HHH", d[pos:pos + 6])
        pos += 6
        (ni,) = struct.unpack(">H", d[pos:pos + 2])
        pos += 2 + 2 * ni
        self.fields_start = pos
        (nf,) = struct.unpack(">H", d[pos:pos + 2]); pos += 2
        for _ in range(nf):
            pos = self._member_end(pos)
        self.methods_start = pos
        (nm,) = struct.unpack(">H", d[pos:pos + 2]); pos += 2
        self.methods = []        # [access, name_idx, desc_idx, [(attr_name, bytes)]]
        for _ in range(nm):
            acc, n_i, d_i, na = struct.unpack(">HHHH", d[pos:pos + 8])
            p = pos + 8
            attrs = []
            for _ in range(na):
                an, ln = struct.unpack(">HI", d[p:p + 6])
                attrs.append((an, d[p + 6:p + 6 + ln]))
                p += 6 + ln
            self.methods.append([acc, n_i, d_i, attrs])
            pos = p
        self.methods_end = pos

    def _member_end(self, pos):
        d = self.data
        (na,) = struct.unpack(">H", d[pos + 6:pos + 8])
        pos += 8
        for _ in range(na):
            (ln,) = struct.unpack(">I", d[pos + 2:pos + 6])
            pos += 6 + ln
        return pos

    def utf(self, idx):
        e = self.cp[idx]
        return e[1] if e and e[0] == 1 else None

    @property
    def name(self):
        (ni,) = struct.unpack(">H", self.cp[self.this_idx][1])
        return self.utf(ni)

    def method_list(self):
        return [(m[0], self.utf(m[1]), self.utf(m[2])) for m in self.methods]

    # -------------------------------------------------------- annotations
    def annotations(self, attrs):
        """{annotation type descriptor: {element name: value}} for visible+invisible annotations."""
        found = {}
        for an, body in attrs:
            if self.utf(an) not in ("RuntimeVisibleAnnotations", "RuntimeInvisibleAnnotations"):
                continue
            (num,) = struct.unpack(">H", body[:2])
            pos = 2
            for _ in range(num):
                t, pos, values = self._annotation(body, pos)
                found[t] = values
        return found

    def _annotation(self, b, pos):
        ti, npairs = struct.unpack(">HH", b[pos:pos + 4])
        pos += 4
        values = {}
        for _ in range(npairs):
            (ni,) = struct.unpack(">H", b[pos:pos + 2])
            v, pos = self._element(b, pos + 2)
            values[self.utf(ni)] = v
        return self.utf(ti), pos, values

    def _element(self, b, pos):
        tag = chr(b[pos]); pos += 1
        if tag in "BCDFIJSZs":
            (ci,) = struct.unpack(">H", b[pos:pos + 2])
            return (self.utf(ci) if tag == "s" else ci), pos + 2
        if tag == "e":
            return None, pos + 4
        if tag == "c":
            return None, pos + 2
        if tag == "@":
            _, pos, v = self._annotation(b, pos)
            return v, pos
        if tag == "[":
            (n,) = struct.unpack(">H", b[pos:pos + 2]); pos += 2
            out = []
            for _ in range(n):
                v, pos = self._element(b, pos)
                out.append(v)
            return out, pos
        raise ValueError("bad element tag " + tag)

    # -------------------------------------------------------- rewriting
    def fixed(self, library=()):
        """Apply TeaVM @Rename / @Remove to methods, and give the classes of the library (their names) that the
        constant pool still calls by TeaVM's internal names their own. Returns new bytes (or None if unchanged)."""
        new_utf = []
        index = {}
        count = self.cp_count

        def utf_index(s):
            nonlocal count
            for i, e in enumerate(self.cp):
                if e and e[0] == 1 and e[1] == s:
                    return i
            if s not in index:
                b = s.encode("utf-8")
                new_utf.append(struct.pack(">BH", 1, len(b)) + b)
                index[s] = count
                count += 1
            return index[s]

        changed = False
        pool = []
        for raw in self.cp_raw:
            if raw[0] == 1:
                m = INTERNAL.fullmatch(raw[3:].decode("utf-8", "replace"))
                if m and m.group(1) + m.group(2) in library:
                    name = (m.group(1) + m.group(2)).encode("utf-8")
                    raw = struct.pack(">BH", 1, len(name)) + name
                    changed = True
            pool.append(raw)
        keep = []
        removed = {id(m) for m in self.methods if "Lorg/teavm/interop/Remove;" in self.annotations(m[3])}
        existing = {(self.utf(m[1]), self.utf(m[2])) for m in self.methods if id(m) not in removed}
        for m in self.methods:
            ann = self.annotations(m[3])
            if id(m) in removed:
                changed = True
                continue
            ren = ann.get("Lorg/teavm/interop/Rename;")
            # Constructor juggling (<init> <-> fakeInit) is internal to TeaVM; javac needs the originals.
            if ren and ren.get("value") and "<init>" not in (self.utf(m[1]), ren["value"]):
                target = (ren["value"], self.utf(m[2]))
                if target in existing:
                    changed = True      # the real method is already declared
                    continue
                m = [m[0], utf_index(ren["value"]), m[2], m[3]]
                existing.add(target)
                changed = True
            keep.append(m)
        if not changed:
            return None
        d = self.data
        out = bytearray(d[:8]) + struct.pack(">H", count)
        out += b"".join(pool) + b"".join(new_utf)
        out += d[self.cp_end:self.methods_start]
        out += struct.pack(">H", len(keep))
        for acc, n_i, d_i, attrs in keep:
            out += struct.pack(">HHHH", acc, n_i, d_i, len(attrs))
            for an, body in attrs:
                out += struct.pack(">HI", an, len(body)) + body
        out += d[self.methods_end:]
        return bytes(out)


def fix_archive(src, dst=None):
    entries = read_archive(src)
    library = {name[:-6] for name, _ in entries if name.endswith(".class")}
    n = 0
    for e in entries:
        if not e[0].endswith(".class"):
            continue
        new = ClassFile(e[1]).fixed(library)
        if new is not None:
            e[1] = new
            n += 1
    write_archive(dst or src, entries)
    return n


OPS = {"aconst_null": 1, "iconst_1": 4, "iconst_5": 8, "lconst_1": 0x0a, "ladd": 0x61, "lreturn": 0xad, "iload_0": 0x1a, "iload_1": 0x1b, "iload_2": 0x1c, "iload_3": 0x1d, "aload_0": 0x2a,
       "aload_1": 0x2b, "istore_3": 0x3e, "pop": 0x57, "dup": 0x59, "iadd": 0x60, "isub": 0x64, "ireturn": 0xac, "areturn": 0xb0,
       "return": 0xb1, "athrow": 0xbf}
JUMPS = {"ifne": 0x9a, "iflt": 0x9b, "if_icmpne": 0xa0, "if_icmplt": 0xa1, "if_icmpgt": 0xa3}
MEMBERS = {"getstatic": (0xb2, 9), "putstatic": (0xb3, 9), "getfield": (0xb4, 9), "putfield": (0xb5, 9), "invokevirtual": (0xb6, 10),
           "invokespecial": (0xb7, 10), "invokestatic": (0xb8, 10)}


class Edit:
    """Changes methods of a class of the library. New code is a list of instructions: "aload_0", ("ldc", "text"), ("new", class),
    ("invokevirtual", class, name, descriptor), ("iflt", label), (":", label)."""

    def __init__(self, entry):
        self.entry, self.c = entry, ClassFile(entry[1])
        self.pool, self.at, self.count, self.fields = [], {}, self.c.cp_count, []
        i = 1
        for raw in self.c.cp_raw:
            self.at.setdefault(raw, i)
            i += 2 if raw[0] in (5, 6) else 1

    def const(self, raw):
        if raw not in self.at:
            self.at[raw] = self.count
            self.pool.append(raw)
            self.count += 1
        return self.at[raw]

    def utf(self, text):
        b = text.encode("utf-8")
        return self.const(struct.pack(">BH", 1, len(b)) + b)

    def of(self, tag, text):                             # 7: a class, 8: a string
        return self.const(struct.pack(">BH", tag, self.utf(text)))

    def member(self, tag, cls, name, desc):
        return self.const(struct.pack(">BHH", tag, self.of(7, cls), self.const(struct.pack(">BHH", 12, self.utf(name), self.utf(desc)))))

    def assemble(self, code):
        out, labels, jumps = bytearray(), {}, []
        for op in code:
            if isinstance(op, str):
                out.append(OPS[op])
            elif op[0] == ":":
                labels[op[1]] = len(out)
            elif op[0] in JUMPS:
                jumps.append((len(out), op[1]))
                out += bytes([JUMPS[op[0]], 0, 0])
            elif op[0] == "ldc":
                out += struct.pack(">BH", 0x13, self.of(8, op[1]))
            elif op[0] == "new":
                out += struct.pack(">BH", 0xbb, self.of(7, op[1]))
            else:
                code_, tag = MEMBERS[op[0]]
                out += struct.pack(">BH", code_, self.member(tag, *op[1:]))
        for at, label in jumps:
            out[at + 1:at + 3] = struct.pack(">h", labels[label] - at)
        return struct.pack(">HHI", 12, 8, len(out)) + bytes(out) + bytes(4)      # (no exception table, no attributes)

    def method(self, name, desc):
        return next(m for m in self.c.methods if self.c.utf(m[1]) == name and self.c.utf(m[2]) == desc)

    def replace(self, name, desc, code):
        m, body = self.method(name, desc), self.assemble(code)
        m[3] = [(a, body if self.c.utf(a) == "Code" else b) for a, b in m[3]]

    def add(self, name, desc, code, access=1):
        self.c.methods.append([access, self.utf(name), self.utf(desc), [(self.utf("Code"), self.assemble(code))]])

    def patch(self, name, desc, pattern, new, skip=0):
        """Puts new in place of as many bytes of the method's code, where the pattern is found (once)."""
        m = self.method(name, desc)
        k = next(k for k, (a, _) in enumerate(m[3]) if self.c.utf(a) == "Code")
        a, body = m[3][k]
        found = list(re.finditer(pattern, body, re.S))
        if len(found) != 1:
            raise RuntimeError(f"TeaVM's library has changed: {self.c.name}.{name} is not as expected")
        at = found[0].start() + skip
        m[3][k] = (a, body[:at] + new + body[at + len(new):])

    def save(self):
        c, d = self.c, self.c.data
        (nf,) = struct.unpack(">H", d[c.fields_start:c.fields_start + 2])
        methods = b"".join(struct.pack(">HHHH", m[0], m[1], m[2], len(m[3])) + b"".join(struct.pack(">HI", a, len(b)) + b for a, b in m[3]) for m in c.methods)
        fields = b"".join(struct.pack(">HHHH", acc, self.utf(n), self.utf(t), 0) for acc, n, t in self.fields)
        self.entry[1] = (d[:8] + struct.pack(">H", self.count) + d[10:c.cp_end] + b"".join(self.pool) + d[c.cp_end:c.fields_start]
                         + struct.pack(">H", nf + len(self.fields)) + d[c.fields_start + 2:c.methods_start] + fields
                         + struct.pack(">H", len(c.methods)) + methods + d[c.methods_end:])


STRING = "java/lang/String"


def text(*parts):
    """Instructions that put a string together: "text" and ("iload_1",) for an int or ("aload_0", ("getfield", ...), "J") for a long."""
    out = []
    for k, part in enumerate(parts):
        if isinstance(part, str):
            out.append(("ldc", part))
        else:
            kind = part[-1] if part[-1] in ("J", "S") else "I"
            out += [x for x in part if x not in ("J", "S")]
            if kind != "S":
                out.append(("invokestatic", STRING, "valueOf", f"({kind})L{STRING};"))
        if k:
            out.append(("invokevirtual", STRING, "concat", f"(L{STRING};)L{STRING};"))
    return out


def fix_runtime(path):
    """The library that programs run with (runtime-classlib-teavm.bin), where it differs from Java:
    - threads: a thread without a name is Thread-0, Thread-1 ... (it was null), isAlive() is false before start(), main
      has the number 1, the priority is 5 unless it is set, and Thread.toString() is Java's. When the last thread that is no daemon ends, the program is over: that is told to the
      page as kill(5), which is no number of a waiting thread (java-run-worker.js);
    - the errors that the JVM raises itself, and bad indexes of ArrayList and String, say what is wrong."""
    entries = read_archive(path)
    lang, wasm = "org/teavm/classlib/java/lang/", "org/teavm/backend/wasm/runtime/WasmGCSupport"

    def edit(name):
        return Edit(next(e for e in entries if e[0] == name + ".class"))

    def fail(error, *message):
        return [("new", error), "dup", *text(*message), ("invokespecial", error, "<init>", f"(L{STRING};)V"), "athrow"]

    me, runnable = lang + "TThread", f"L{lang}TRunnable;"
    e = edit(me)
    alive = struct.pack(">H", e.member(9, me, "alive", "Z"))
    e.patch("<init>", f"({runnable}L{STRING};)V", rb"\x04\xb5" + re.escape(alive), b"\x03")                      # alive = false
    e.replace("getPriority", "()I", ["aload_0", ("getfield", me, "priority", "I"), "dup", ("ifne", "set"), "pop", "iconst_5", (":", "set"), "ireturn"])
    # start(): alive = true, in place of the test for TeaVM's other targets
    e.patch("start", "()V", rb"\xb8..\x9a\x00\x09\xb8..\x99..\x2a\xb4", b"\x2a\x04\xb5" + alive + b"\x00" * 7)
    e.fields.append((0x000a, "foctUnnamed", "I"))
    e.add("foctName", f"()L{STRING};", text("Thread-", (("getstatic", me, "foctUnnamed", "I"),)) + [
        ("getstatic", me, "foctUnnamed", "I"), "iconst_1", "iadd", ("putstatic", me, "foctUnnamed", "I"), "areturn"], access=0x000a)
    for desc, target in (("()V", "aconst_null"), (f"({runnable})V", "aload_1")):
        e.replace("<init>", desc, ["aload_0", target, ("invokestatic", me, "foctName", f"()L{STRING};"),
                                   ("invokespecial", me, "<init>", f"({runnable}L{STRING};)V"), "return"])
    e.replace("getId", "()J", ["aload_0", ("getfield", me, "id", "J"), "lconst_1", "ladd", "lreturn"])         # main is number 1
    e.add("toString", f"()L{STRING};", text("Thread[#", ("aload_0", ("invokevirtual", me, "getId", "()J"), "J"), ",", ("aload_0", ("getfield", me, "name", f"L{STRING};"), "S"),
                                            ",", ("aload_0", ("invokevirtual", me, "getPriority", "()I")), ",main]") + ["areturn"])
    e.save()

    e = edit("org/teavm/runtime/EventQueue")
    e.replace("stop", "()V", ["iconst_5", ("invokestatic", "org/teavm/runtime/EventQueue", "killWasmGC", "(I)V"), "return"])
    e.save()
    e = edit("org/teavm/runtime/Fiber")
    # "if (--userThreadCount == 0) stop()" becomes "< 0": the count goes up for every new thread, but not for main
    e.patch("start", "()V", rb"\x04\x64\x59\xb3..\x9a\x00\x06\xb8", b"\x9c", skip=6)
    e.save()

    bad_index = "Index out of bounds for the array"          # (which one, the compiled program does not say)
    e = edit(lang + "TArrayIndexOutOfBoundsException")
    e.replace("<init>", "()V", ["aload_0", ("ldc", bad_index), ("invokespecial", lang + "TIndexOutOfBoundsException", "<init>", f"(L{STRING};)V"), "return"])
    e.save()
    e = edit(wasm)
    for name, error, message in (("ae", "ArithmeticException", "/ by zero"), ("aiiobe", "ArrayIndexOutOfBoundsException", bad_index),
                                 ("cce", "ClassCastException", "The object is not of the class that it is cast to")):
        e.replace(name, f"()Ljava/lang/{error};", fail("java/lang/" + error, message)[:-1] + ["areturn"])
    e.save()
    e = edit("org/teavm/classlib/java/util/TObjects")
    e.replace("checkIndex", "(II)I", ["iload_0", ("iflt", "bad"), "iload_0", "iload_1", ("if_icmplt", "good"), (":", "bad"),
                                      *fail("java/lang/IndexOutOfBoundsException", "Index ", ("iload_0",), " out of bounds for length ", ("iload_1",)),
                                      (":", "good"), "iload_0", "ireturn"])
    e.save()
    e = edit("org/teavm/classlib/java/util/TArrayList")
    e.replace("checkIndex", "(I)V", ["iload_1", "aload_0", ("getfield", "org/teavm/classlib/java/util/TArrayList", "size", "I"),
                                     ("invokestatic", "java/util/Objects", "checkIndex", "(II)I"), "pop", "return"])
    e.save()
    me, bad = lang + "TString", lang + "TStringIndexOutOfBoundsException"
    e = edit(me)
    length = ["aload_0", ("invokevirtual", me, "charactersLength", "()I")]
    e.replace("charAt", "(I)C", ["iload_1", ("iflt", "bad"), "iload_1", *length, ("if_icmplt", "good"), (":", "bad"),
                                 *fail(bad, "Index ", ("iload_1",), " out of bounds for length ", tuple(length)),
                                 (":", "good"), "aload_0", "iload_1", ("invokevirtual", me, "charactersGet", "(I)C"), "ireturn"])
    e.replace("substring", f"(II)L{me};", [*length, "istore_3", "iload_1", ("iflt", "bad"), "iload_1", "iload_2", ("if_icmpgt", "bad"),
                                           "iload_2", "iload_3", ("if_icmpgt", "bad"), "iload_1", "iload_2", ("if_icmpne", "part"),
                                           ("getstatic", me, "EMPTY", f"L{me};"), "areturn",
                                           (":", "part"), ("new", me), "dup", "aload_0", ("invokevirtual", me, "fastCharArray", "()[C"), "iload_1", "iload_2",
                                           "iload_1", "isub", ("invokespecial", me, "<init>", "([CII)V"), "areturn",
                                           (":", "bad"), *fail(bad, "begin ", ("iload_1",), ", end ", ("iload_2",), ", length ", ("iload_3",))])
    e.save()
    write_archive(path, entries)


if __name__ == "__main__":
    path = sys.argv[1]
    print("fixed", fix_archive(path), "classes in", path)
