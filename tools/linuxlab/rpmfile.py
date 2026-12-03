"""Writing RPM packages and an RPM database with the Python standard library, for the Linux Lab's image.

  package(...)   an .rpm file (format 4, gzip payload, SHA-256 digests) that rpm installs
  Database       /var/lib/rpm/rpmdb.sqlite: what "rpm -qa", "rpm -qf", "rpm -qc" ... answer from
Both describe a package as a dict: name, version, release, arch, summary, description, license, group, url, buildtime,
files = [{path, mode, size, mtime, user, group, data (bytes or None), link, config, doc}], post/preun/postun scripts.
"""
import gzip
import hashlib
import io
import os
import sqlite3
import struct
import time

NULL, CHAR, INT8, INT16, INT32, INT64, STRING, BIN, STRING_ARRAY, I18NSTRING = range(10)
IMMUTABLE, SIGNATURES = 63, 62
S_IFDIR, S_IFREG, S_IFLNK = 0o040000, 0o100000, 0o120000
CONFIG, DOC, NOREPLACE = 1, 2, 16


def header(tags, region, magic=True):
    """A header: {tag: (type, value)} with the immutable region rpm expects around it."""
    index, store = [], io.BytesIO()
    align = {INT16: 2, INT32: 4, INT64: 8}
    for tag in sorted(tags):
        kind, val = tags[tag]
        if kind in align:
            store.write(b"\0" * (-store.tell() % align[kind]))
        off = store.tell()
        if kind in (STRING, I18NSTRING):
            store.write(str(val).encode() + b"\0")
            n = 1
        elif kind == STRING_ARRAY:
            for s in val:
                store.write(str(s).encode() + b"\0")
            n = len(val)
        elif kind == BIN:
            store.write(val)
            n = len(val)
        else:
            vals = val if isinstance(val, (list, tuple)) else [val]
            store.write(struct.pack(">" + {CHAR: "B", INT8: "B", INT16: "H", INT32: "I", INT64: "Q"}[kind] * len(vals), *vals))
            n = len(vals)
        index.append((tag, kind, off, n))
    il = len(index) + 1
    store.seek(0, 2)
    trailer = store.tell()
    store.write(struct.pack(">IIiI", region, BIN, -(il * 16), 16))
    data = store.getvalue()
    entries = [struct.pack(">IIiI", region, BIN, trailer, 16)] + [struct.pack(">IIiI", *e) for e in index]
    return (b"\x8e\xad\xe8\x01\0\0\0\0" if magic else b"") + struct.pack(">II", il, len(data)) + b"".join(entries) + data


def split(path):
    d, b = path.rsplit("/", 1)
    return d + "/", b


def tags_of(p):
    """The main header's tags for a package."""
    files = sorted(p["files"], key=lambda f: f["path"])
    dirs, dirno = [], {}
    for f in files:
        d, _ = split(f["path"])
        if d not in dirno:
            dirno[d] = len(dirs)
            dirs.append(d)
    evr = f"{p['version']}-{p['release']}"
    t = {
        100: (STRING_ARRAY, ["C"]), 1000: (STRING, p["name"]), 1001: (STRING, p["version"]), 1002: (STRING, p["release"]),
        1004: (I18NSTRING, p.get("summary", p["name"])), 1005: (I18NSTRING, p.get("description") or p.get("summary", p["name"])),
        1006: (INT32, int(p.get("buildtime", 0))), 1007: (STRING, "foct-linux-lab"), 1009: (INT32, sum(f["size"] for f in files)),
        1014: (STRING, p.get("license", "see the package")), 1016: (I18NSTRING, p.get("group", "System Environment/Base")),
        1021: (STRING, "linux"), 1022: (STRING, p["arch"]), 1044: (STRING, f"{p['name']}-{evr}.src.rpm"), 1064: (STRING, "4.19.1"),
        1124: (STRING, "cpio"), 1125: (STRING, "gzip"), 1126: (STRING, "9"), 1132: (STRING, f"{p['arch']}-foct-linux"),
        1047: (STRING_ARRAY, [p["name"]] + p.get("provides", [])), 1112: (INT32, [8] + [0] * len(p.get("provides", []))),
        1113: (STRING_ARRAY, [evr] + [""] * len(p.get("provides", []))),
        1049: (STRING_ARRAY, ["rpmlib(CompressedFileNames)", "rpmlib(PayloadFilesHavePrefix)"]),
        1048: (INT32, [0x1000000 | 8 | 2] * 2), 1050: (STRING_ARRAY, ["3.0.4-1", "4.0-1"]),
    }
    if p.get("url"):
        t[1020] = (STRING, p["url"])
    if p.get("vendor"):
        t[1011] = (STRING, p["vendor"])
    for tag, ptag, key in ((1023, 1085, "pre"), (1024, 1086, "post"), (1025, 1087, "preun"), (1026, 1088, "postun")):
        if p.get(key):
            t[tag], t[ptag] = (STRING, p[key]), (STRING, "/bin/sh")
    if files:
        def digest(f):
            return hashlib.sha256(f["data"]).hexdigest() if f["mode"] & 0o170000 == S_IFREG and f.get("data") is not None else f.get("digest", "")
        t.update({
            1028: (INT32, [f["size"] for f in files]), 1030: (INT16, [f["mode"] & 0xFFFF for f in files]), 1033: (INT16, [0] * len(files)),
            1034: (INT32, [int(f.get("mtime", 0)) for f in files]), 1035: (STRING_ARRAY, [digest(f) for f in files]),
            1036: (STRING_ARRAY, [f.get("link", "") for f in files]),
            1037: (INT32, [(CONFIG | NOREPLACE if f.get("config") else 0) | (DOC if f.get("doc") else 0) for f in files]),
            1039: (STRING_ARRAY, [f.get("user", "root") for f in files]), 1040: (STRING_ARRAY, [f.get("group", "root") for f in files]),
            1045: (INT32, [0xFFFFFFFF] * len(files)), 1095: (INT32, [1] * len(files)), 1096: (INT32, list(range(1, len(files) + 1))),
            1097: (STRING_ARRAY, [""] * len(files)), 1116: (INT32, [dirno[split(f["path"])[0]] for f in files]),
            1117: (STRING_ARRAY, [split(f["path"])[1] for f in files]), 1118: (STRING_ARRAY, dirs), 5011: (INT32, 8),
        })
    return t, files


def cpio(files):
    out = io.BytesIO()
    for ino, f in enumerate(files + [{"path": "TRAILER!!!", "mode": 0, "size": 0}], 1):
        data = f["link"].encode() if f["mode"] & 0o170000 == S_IFLNK else (f.get("data") or b"" if f["mode"] & 0o170000 == S_IFREG else b"")
        name = (f["path"] if f["path"] == "TRAILER!!!" else "." + f["path"]).encode() + b"\0"
        vals = (ino, f["mode"], 0, 0, 1, int(f.get("mtime", 0)), len(data), 0, 0, 0, 0, len(name), 0)
        out.write(b"070701" + "".join(f"{v:08X}" for v in vals).encode() + name)
        out.write(b"\0" * (-out.tell() % 4))
        out.write(data)
        out.write(b"\0" * (-out.tell() % 4))
    return out.getvalue()


def package(p):
    """The bytes of an .rpm file."""
    t, files = tags_of(p)
    raw = cpio(files)
    payload = gzip.compress(raw, 9, mtime=0)
    t[5092] = (STRING_ARRAY, [hashlib.sha256(payload).hexdigest()])
    t[5093] = (INT32, 8)
    main = header(t, IMMUTABLE)
    sig = header({1000: (INT32, len(main) + len(payload)), 1004: (BIN, hashlib.md5(main + payload).digest()), 1007: (INT32, len(raw)),
                  269: (STRING, hashlib.sha1(main).hexdigest()), 273: (STRING, hashlib.sha256(main).hexdigest())}, SIGNATURES)
    sig += b"\0" * (-len(sig) % 8)
    nvr = f"{p['name']}-{p['version']}-{p['release']}".encode()[:65]
    lead = struct.pack(">4sBBHH66sHH16s", b"\xed\xab\xee\xdb", 3, 0, 0, 1, nvr, 1, 5, b"")
    return lead + sig + main + payload


class Database:
    """rpmdb.sqlite, with the tables rpm 4.19 keeps."""
    INDEXES = [("Name", "TEXT"), ("Basenames", "TEXT"), ("Group", "TEXT"), ("Requirename", "TEXT"), ("Providename", "TEXT"),
               ("Conflictname", "TEXT"), ("Obsoletename", "TEXT"), ("Triggername", "TEXT"), ("Dirnames", "TEXT"), ("Installtid", "BLOB"),
               ("Sigmd5", "BLOB"), ("Sha1header", "TEXT"), ("Filetriggername", "TEXT"), ("Transfiletriggername", "TEXT"),
               ("Recommendname", "TEXT"), ("Suggestname", "TEXT"), ("Supplementname", "TEXT"), ("Enhancename", "TEXT")]

    def __init__(self, path, installed=None):
        self.path, self.n = str(path), 0
        if os.path.exists(self.path):
            os.remove(self.path)
        self.when = int(installed or time.time())
        self.db = sqlite3.connect(self.path)
        self.db.execute("PRAGMA journal_mode=DELETE")
        self.db.execute("PRAGMA user_version=1")
        self.db.execute("CREATE TABLE IF NOT EXISTS Packages (hnum INTEGER PRIMARY KEY AUTOINCREMENT,blob BLOB NOT NULL)")
        for name, kind in self.INDEXES:
            self.db.execute(f"CREATE TABLE IF NOT EXISTS '{name}' (key '{kind}' NOT NULL, hnum INTEGER NOT NULL, idx INTEGER NOT NULL, "
                            "FOREIGN KEY (hnum) REFERENCES 'Packages'(hnum))")

    def add(self, p):
        self.n += 1
        t, files = tags_of(p)
        immutable = header(t, IMMUTABLE, magic=False)
        sha1 = hashlib.sha1(b"\x8e\xad\xe8\x01\0\0\0\0" + immutable).hexdigest()
        sha256 = hashlib.sha256(b"\x8e\xad\xe8\x01\0\0\0\0" + immutable).hexdigest()
        extra = {269: (STRING, sha1), 273: (STRING, sha256), 1008: (INT32, self.when), 1128: (INT32, self.when), 1127: (INT32, [0]),
                 1195: (INT32, self.when)}
        if files:
            extra[1029] = (CHAR, [0] * len(files))                # RPMFILE_STATE_NORMAL
        self.db.execute("INSERT INTO Packages(hnum, blob) VALUES(?, ?)", (self.n, sqlite3.Binary(with_dribbles(immutable, extra))))

        def put(table, key, idx=0):
            self.db.execute(f"INSERT INTO '{table}' VALUES(?, ?, ?)", (key, self.n, idx))
        put("Name", p["name"])
        put("Group", p.get("group", "System Environment/Base"))
        put("Sha1header", sha1)
        put("Installtid", sqlite3.Binary(struct.pack("<I", self.when)))
        for i, name in enumerate([p["name"]] + p.get("provides", [])):
            put("Providename", name, i)
        for i, f in enumerate(files):
            put("Basenames", split(f["path"])[1], i)
        for i, d in enumerate(t[1118][1] if files else []):
            put("Dirnames", d, i)

    def close(self):
        for name, _ in self.INDEXES:
            self.db.execute(f"CREATE INDEX IF NOT EXISTS '{name}_key_idx' ON '{name}'(key ASC)")
        self.db.commit()
        self.db.execute("VACUUM")
        self.db.close()


def with_dribbles(immutable, extra):
    """The immutable header with the tags rpm adds when it installs a package, as rpm stores it in its database."""
    il, dl = struct.unpack(">II", immutable[:8])
    entries, data = immutable[8:8 + il * 16], immutable[8 + il * 16:]
    index, store = [], io.BytesIO()
    store.write(data)
    for tag in sorted(extra):
        kind, val = extra[tag]
        vals = val if isinstance(val, (list, tuple)) else [val]
        if kind == INT32:
            store.write(b"\0" * (-store.tell() % 4))
        off = store.tell()
        if kind == STRING:
            store.write(val.encode() + b"\0")
            n = 1
        else:
            store.write(struct.pack(">" + {INT32: "I", CHAR: "B"}[kind] * len(vals), *vals))
            n = len(vals)
        index.append(struct.pack(">IIiI", tag, kind, off, n))
    out = store.getvalue()
    return struct.pack(">II", il + len(index), len(out)) + entries + b"".join(index) + out
