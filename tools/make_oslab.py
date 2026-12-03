"""The OS Lab's Linux: a small real Linux (Alpine 3.24, 32-bit x86) that runs inside the browser, in v86.

Writes web/runtimes/oslab/ (downloads are kept in .downloads/oslab/):
  v86/     the emulator, v86 0.5.473 (BSD-2-Clause), and its BIOS images (SeaBIOS, LGPL-3.0)
  xterm/   the terminal, xterm.js 6.0.0 and its fit add-on (MIT)
  linux/   vmlinuz-virt   Alpine's kernel (GPL-2.0)
           initramfs.gz   loads the 9p drivers and mounts the root file system (made here)
           fs.json        the root file system's tree; flat/ holds every file under its hash, and the browser
                          fetches a file only when Linux first reads it (v86's 9p format, tools/fs2json.py)
tools/setup.py runs it as its "oslab" step; on its own:  python -I tools/make_oslab.py
"""
import base64
import gzip
import hashlib
import io
import json
import re
import shutil
import sys
import tarfile
import time
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DL = ROOT / ".downloads" / "oslab"
OUT = ROOT / "web" / "runtimes" / "oslab"
HEADERS = {"User-Agent": "FoCT-Virtual-Labs-setup"}

ALPINE = "https://dl-cdn.alpinelinux.org/alpine/v3.24"
MINIROOTFS = ("releases/x86/alpine-minirootfs-3.24.4-x86.tar.gz", "df793865bf166c10acaad3a4d5d40498f9ee3f89fa405d39c7f540464fb3b0c1")
V86 = ("v86", "0.5.473")
V86_COMMIT = "315b2b0b758703ef0e6cc7b4088d6068f83f3c20"         # the commit npm's 0.5.473 was built from
XTERM = (("@xterm/xterm", "6.0.0"), ("@xterm/addon-fit", "0.11.0"))
# What the OS lab needs on top of the base system: compilers, Python, a real shell, process and IPC tools, manuals.
PACKAGES = ["bash", "procps-ng", "psmisc", "util-linux-misc", "htop", "nano", "less", "file", "strace", "gcc", "g++",
            "musl-dev", "make", "tcc", "tcc-libs", "tcc-libs-static", "tcc-dev", "python3", "python3-pycache-pyc0",
            "man-pages", "mandoc", "ncurses-terminfo-base",
            "nasm", "gdb", "flex", "bison", "ltrace", "xxd"]                  # (the System Software Lab's)
LEAVE_OUT = ("boot/", "lib/modules/", "var/cache/apk/", "usr/lib/python3.14/test/", "usr/lib/python3.14/idlelib/",
             "usr/lib/python3.14/tkinter/", "usr/lib/python3.14/turtledemo/", "usr/lib/python3.14/ensurepip/_bundled/",
             "usr/share/doc/", "usr/bin/lto-dump", "usr/libexec/gcc/i586-alpine-linux-musl/15.2.0/lto1")   # (link-time optimisation)
LINKS = (("usr/lib/i386-linux-gnu", "."),)                           # where tcc looks for crt1.o, crti.o and crtn.o
MODULES = ["9p", "9pnet_virtio"]                                   # with what they need, in the initramfs
S_IFDIR, S_IFREG, S_IFLNK = 0o040000, 0o100000, 0o120000


def log(*a):
    print(*a, flush=True)


def fetch(url, dest, sha256=None):
    dest = DL / dest
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=300).read()
        dest.write_bytes(data)
    data = dest.read_bytes()
    if sha256 and hashlib.sha256(data).hexdigest() != sha256:
        dest.unlink()
        sys.exit(f"{url}: checksum mismatch")
    return data


def npm(name, version):
    meta = json.loads(urllib.request.urlopen(urllib.request.Request(
        f"https://registry.npmjs.org/{name.replace('/', '%2f')}/{version}", headers=HEADERS), timeout=60).read())
    data = fetch(meta["dist"]["tarball"], f"npm/{name.split('/')[-1]}-{version}.tgz")
    algo, want = meta["dist"]["integrity"].split("-", 1)
    if base64.b64encode(hashlib.new(algo, data).digest()).decode() != want:
        sys.exit(f"{name} {version}: integrity mismatch")
    return tarfile.open(fileobj=io.BytesIO(data))


# ---------------------------------------------------------------- Alpine packages
def index(repo):
    raw = fetch(f"{ALPINE}/{repo}/x86/APKINDEX.tar.gz", f"alpine-3.24/APKINDEX-{repo}.tar.gz")
    with tarfile.open(fileobj=io.BytesIO(raw)) as t:
        text = t.extractfile("APKINDEX").read().decode()
    out = []
    for block in text.split("\n\n"):
        rec = {}
        for line in block.splitlines():
            if len(line) > 2 and line[1] == ":":
                rec.setdefault(line[0], line[2:])
        if "P" in rec:
            rec["repo"] = repo
            out.append(rec)
    return out


def resolve(pkgs, wanted):
    by_name = {p["P"]: p for p in pkgs}
    provides = {}
    for p in pkgs:
        for tok in p.get("p", "").split():
            provides.setdefault(re.split(r"[<>=~]", tok)[0], p)
    chosen, todo = {}, list(wanted)
    while todo:
        tok = todo.pop()
        if tok.startswith("!"):
            continue
        name = re.split(r"[<>=~]", tok)[0]
        p = by_name.get(name) or provides.get(name)
        if not p and tok in wanted:
            log(f"  (no package {tok} in this Alpine release; left out)")
            continue
        if not p:
            sys.exit(f"no package provides {tok}")
        if p["P"] in chosen:
            continue
        chosen[p["P"]] = p
        todo.extend(p.get("D", "").split())
    return chosen


def gzip_members(data):
    """The gzip streams an .apk is made of: [signature,] control, data."""
    out, pos = [], 0
    while pos < len(data):
        d = zlib.decompressobj(31)
        d.decompress(data[pos:])
        end = len(data) - len(d.unused_data)
        out.append(data[pos:end])
        pos = end
    return out


def apk(p):
    data = fetch(f"{ALPINE}/{p['repo']}/x86/{p['P']}-{p['V']}.apk", f"alpine-3.24/{p['repo']}/{p['P']}-{p['V']}.apk")
    parts = gzip_members(data)
    control = next(m for m in parts[:-1] if ".PKGINFO" in tarfile.open(fileobj=io.BytesIO(gzip.decompress(m))).getnames())
    if "Q1" + base64.b64encode(hashlib.sha1(control).digest()).decode() != p.get("C"):
        sys.exit(f"{p['P']}: does not match the package index")
    info = gzip.decompress(control).decode("utf-8", "replace")
    want = re.search(r"^datahash = ([0-9a-f]+)$", info, re.M)
    body = parts[-1]
    if want and hashlib.sha256(body).hexdigest() != want.group(1):
        sys.exit(f"{p['P']}: data does not match its control part")
    return tarfile.open(fileobj=io.BytesIO(gzip.decompress(body)))


# ---------------------------------------------------------------- the root file system, v86's 9p format
class Tree:
    def __init__(self, flat):
        self.root = {"t": "d", "mode": 0o755, "uid": 0, "gid": 0, "mtime": 0, "kids": {}}
        self.flat = flat
        self.blobs = {}
        self.size = 0

    def parent(self, parts):
        d = self.root
        for p in parts[:-1]:
            k = d["kids"].get(p)
            if not k or k["t"] != "d":
                k = d["kids"][p] = {"t": "d", "mode": 0o755, "uid": 0, "gid": 0, "mtime": 0, "kids": {}}
            d = k
        return d

    def put(self, path, node):
        parts = [p for p in path.strip("/").split("/") if p not in ("", ".")]
        if not parts:
            return
        d = self.parent(parts)
        old = d["kids"].get(parts[-1])
        if node["t"] == "d" and old and old["t"] == "d":
            old.update({k: v for k, v in node.items() if k != "kids"})
            return
        d["kids"][parts[-1]] = node

    def blob(self, data):
        h = hashlib.sha256(data).hexdigest()
        name = h[:10] + ".bin"
        if self.blobs.setdefault(name, h) != h:
            sys.exit("short hash collision " + name)
        target = self.flat / name
        if not target.exists():
            target.write_bytes(data)
        return name

    def file(self, path, data, mode=0o644, uid=0, gid=0, mtime=0):
        self.put(path, {"t": "f", "mode": mode, "uid": uid, "gid": gid, "mtime": mtime, "size": len(data), "name": self.blob(data)})

    def symlink(self, path, target):
        self.put(path, {"t": "l", "mode": 0o777, "uid": 0, "gid": 0, "mtime": 0, "target": target})

    def add_tar(self, t, skip=lambda n: False):
        for m in t.getmembers():
            name = m.name[2:] if m.name.startswith("./") else m.name
            if not name or name.startswith(".") and "/" not in name or skip(name):
                continue
            base = {"mode": m.mode & 0o7777, "uid": m.uid, "gid": m.gid, "mtime": int(m.mtime)}
            if m.isdir():
                self.put(name, dict(base, t="d", kids={}))
            elif m.issym():
                self.put(name, dict(base, t="l", target=m.linkname))
            elif m.isfile() or m.islnk():
                data = t.extractfile(m).read()
                self.put(name, dict(base, t="f", size=len(data), name=self.blob(data)))

    def json(self):
        def enc(name, n):
            if n["t"] == "d":
                kids = [enc(k, v) for k, v in sorted(n["kids"].items())]
                return [name, 0, n["mtime"], S_IFDIR | n["mode"], n["uid"], n["gid"], kids]
            if n["t"] == "l":
                return [name, len(n["target"]), n["mtime"], S_IFLNK | 0o777, n["uid"], n["gid"], n["target"]]
            self.size += n["size"]
            return [name, n["size"], n["mtime"], S_IFREG | n["mode"], n["uid"], n["gid"], n["name"]]
        root = [enc(k, v) for k, v in sorted(self.root["kids"].items())]
        return {"fsroot": root, "version": 3, "size": self.size}


# ---------------------------------------------------------------- the initramfs (cpio "newc")
def cpio(entries):
    out = io.BytesIO()
    for ino, (name, mode, data, rdev) in enumerate(entries + [("TRAILER!!!", 0, b"", (0, 0))], 1):
        name_b = name.encode() + b"\0"
        fields = (ino, mode, 0, 0, 1, 0, len(data), 0, 0, rdev[0], rdev[1], len(name_b), 0)
        out.write(b"070701" + "".join(f"{v:08X}" for v in fields).encode() + name_b)
        out.write(b"\0" * (-out.tell() % 4))
        out.write(data)
        out.write(b"\0" * (-out.tell() % 4))
    return out.getvalue()


INIT = r"""#!/bin/sh
# FoCT OS lab: load the 9p drivers, mount the root file system v86 provides, and start Linux's init.
bb=/bin/busybox
$bb mount -t devtmpfs devtmpfs /dev
$bb mount -t proc proc /proc
$bb mount -t sysfs sysfs /sys
for m in __MODULES__; do $bb insmod /lib/modules/$m.ko || echo "initramfs: could not load $m"; done
# cache=mmap: Linux reads files from the lab page every time, so files the editor writes there are never stale
# (cache=loose compiles about 15% faster, but would keep showing an older version of an edited file)
if ! $bb mount -t 9p -o trans=virtio,version=9p2000.L,cache=mmap host9p /newroot; then
    echo "initramfs: the root file system did not mount"; exec $bb sh
fi
$bb mount --move /dev /newroot/dev
$bb mount --move /proc /newroot/proc
$bb mount --move /sys /newroot/sys
exec $bb switch_root /newroot /sbin/init
"""

# The shell is on the virtio console (hvc0): the page tells it the terminal's size, for nano, htop and less.
# Kernel messages go to the first serial port, which the page does not show.
INITTAB = """# FoCT OS lab
::sysinit:/sbin/foct-setup
hvc0::respawn:-/bin/bash
hvc1::respawn:/sbin/foct-agent hvc1
::ctrlaltdel:/sbin/reboot
::shutdown:/bin/sync
"""

SETUP = r"""#!/bin/sh
# FoCT OS lab: what a full init system would do, kept to what the lab needs (and fast in an emulator).
mkdir -p /dev/pts /dev/shm /dev/mqueue
mount -t devpts -o gid=5,mode=620 devpts /dev/pts
mount -t tmpfs -o mode=1777 tmpfs /dev/shm
mount -t mqueue mqueue /dev/mqueue
mount -t tmpfs -o mode=1777 tmpfs /tmp
mount -t tmpfs -o mode=755 tmpfs /run
ln -sf /proc/self/fd /dev/fd
ln -sf /proc/self/fd/0 /dev/stdin
ln -sf /proc/self/fd/1 /dev/stdout
ln -sf /proc/self/fd/2 /dev/stderr
hostname -F /etc/hostname
for a in $(cat /proc/cmdline); do                  # a lab of its own on this Linux: foct.host=<name>
    case "$a" in foct.host=*) hostname "${a#foct.host=}" ;; esac
done
"""

# The lab page's own line into Linux (the second virtio console, hvc1), for the System Software Lab's "Check my work":
# each request is "<id> <base64 script>", the answer STX "<id> <exit status> <base64 output>" ETX. The OS Lab's page
# does not use it.
AGENT = r"""#!/bin/bash
tty=$1
exec </dev/$tty >/dev/$tty 2>/dev/null
stty raw -echo
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/root LANG=C.UTF-8
cd /
printf '\002ready 0 \003'
while IFS=' ' read -r id script; do
    out=$(printf %s "$script" | base64 -d 2>/dev/null | timeout 170 bash 2>&1)
    rc=$?
    printf '\002%s %d %s\003' "$id" "$rc" "$(printf %s "$out" | base64 -w 0)"
done
"""

PROFILE = r"""# FoCT OS lab
export HOME=/root
[ "$PWD" = / ] && cd "$HOME"
export TERM=xterm-256color
export PAGER=less
export MANPAGER=less
export LANG=C.UTF-8
PS1='\[\e[1;32m\]\u@\h\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]\$ '
alias ls='ls --color=auto' ll='ls -l' la='ls -la'
if [ -t 0 ]; then [ -f "/etc/motd.$(hostname)" ] && cat "/etc/motd.$(hostname)" || cat /etc/motd; fi
"""

MOTD = """FoCT OS Lab: a real Linux, running in your browser.
Your files are the editor's tabs, here in ~ (home).
  gcc q1.c -o q1 && ./q1      or the Run button
  also: g++ tcc python3 make ps top htop pstree
        kill ipcs strace man (try: man 2 fork)
"""
MOTD_SYSLAB = """FoCT System Software Lab: a real Linux, running in your browser.
Your files are the editor's tabs, here in ~ (home).
  gcc pass1.c -o pass1 && ./pass1 input.asm      or the Run button
  also: tcc g++ python3 make flex bison nasm ld as ar nm objdump readelf gdb strace ltrace xxd
"""


def version():
    """What the build is made from: setup rebuilds the OS lab when this changes."""
    recipe = repr((MINIROOTFS, V86, V86_COMMIT, XTERM, PACKAGES, LEAVE_OUT, MODULES, INIT, INITTAB, SETUP, PROFILE, MOTD,
                   MOTD_SYSLAB, AGENT, LINKS))
    return "alpine-3.24.4-" + hashlib.sha256(recipe.encode()).hexdigest()[:12]


def main(out=None, downloads=None, say=None):
    """Build web/runtimes/oslab (tools/setup.py's "oslab" step calls this with its own folders and log)."""
    global OUT, DL, log
    OUT, DL = Path(out or OUT), Path(downloads or DL)
    if say:
        log = say
    t0 = time.time()
    log("OS lab: downloading and checking ...")
    pkgs = index("main") + index("community")
    by_name = {p["P"]: p for p in pkgs}
    chosen = resolve(pkgs, PACKAGES)
    log(f"  {len(chosen)} Alpine packages")

    # flat/ is kept between builds (each file is named by its contents, and keeps its compressed copy)
    if OUT.exists():
        for p in OUT.iterdir():
            if p.name != "linux":
                shutil.rmtree(p) if p.is_dir() else p.unlink()
        for p in (OUT / "linux").iterdir():
            if p.name != "flat":
                p.unlink()
    flat = OUT / "linux" / "flat"
    flat.mkdir(parents=True, exist_ok=True)
    tree = Tree(flat)
    mini = fetch(f"{ALPINE}/{MINIROOTFS[0]}", "alpine-3.24/" + MINIROOTFS[0].split("/")[-1], MINIROOTFS[1])
    with tarfile.open(fileobj=io.BytesIO(mini)) as t:
        tree.add_tar(t)
    skip = lambda n: n.startswith(LEAVE_OUT)  # noqa: E731
    for name in sorted(chosen):
        with apk(chosen[name]) as t:
            tree.add_tar(t, skip)
    for path, text, mode in (("etc/inittab", INITTAB, 0o644), ("sbin/foct-setup", SETUP, 0o755),
                             ("etc/profile.d/foct.sh", PROFILE, 0o644), ("etc/motd", MOTD, 0o644),
                             ("etc/motd.syslab", MOTD_SYSLAB, 0o644), ("sbin/foct-agent", AGENT, 0o755),
                             ("etc/hostname", "oslab\n", 0o644)):
        tree.file(path, text.encode(), mode)
    for path, target in LINKS:
        tree.symlink(path, target)
    fs = tree.json()
    (OUT / "linux" / "fs.json").write_text(json.dumps(fs, separators=(",", ":")), encoding="utf-8")
    for p in flat.iterdir():                                  # files no build uses any more
        if p.name.split(".gz")[0] not in tree.blobs:
            p.unlink()
    log(f"  root file system: {fs['size'] >> 20} MB in {len(tree.blobs)} files")

    # kernel, and the initramfs with busybox and the 9p drivers
    with apk(by_name["linux-virt"]) as t:
        names = t.getnames()
        (OUT / "linux" / "vmlinuz-virt").write_bytes(t.extractfile("boot/vmlinuz-virt").read())
        moddir = next(n for n in names if n.endswith("/modules.dep")).rsplit("/", 1)[0]
        deps = {}
        for line in t.extractfile(moddir + "/modules.dep").read().decode().splitlines():
            mod, _, rest = line.partition(":")
            deps[mod] = rest.split()
        order = []

        def need(path):
            for d in deps.get(path, []):
                need(d)
            if path not in order:
                order.append(path)
        for m in MODULES:
            need(next(k for k in deps if re.search(rf"/{re.escape(m)}\.ko(\.gz)?$", k)))
        mods = [(Path(p).name.split(".ko")[0], gzip.decompress(t.extractfile(f"{moddir}/{p}").read())) for p in order]
    with apk(by_name["busybox-static"]) as t:
        busybox = t.extractfile("bin/busybox.static").read()
    init = INIT.replace("__MODULES__", " ".join(n for n, _ in mods)).encode()
    entries = [("bin", S_IFDIR | 0o755, b"", (0, 0)), ("bin/busybox", S_IFREG | 0o755, busybox, (0, 0)),
               ("bin/sh", S_IFLNK | 0o777, b"busybox", (0, 0)), ("dev", S_IFDIR | 0o755, b"", (0, 0)),
               ("dev/console", 0o020600, b"", (5, 1)), ("proc", S_IFDIR | 0o755, b"", (0, 0)),
               ("sys", S_IFDIR | 0o755, b"", (0, 0)), ("newroot", S_IFDIR | 0o755, b"", (0, 0)),
               ("lib", S_IFDIR | 0o755, b"", (0, 0)), ("lib/modules", S_IFDIR | 0o755, b"", (0, 0)),
               ("init", S_IFREG | 0o755, init, (0, 0))]
    entries += [(f"lib/modules/{n}.ko", S_IFREG | 0o644, data, (0, 0)) for n, data in mods]
    (OUT / "linux" / "initramfs.gz").write_bytes(gzip.compress(cpio(entries), 9, mtime=0))
    log(f"  kernel {chosen.get('linux-virt', by_name['linux-virt'])['V']}, drivers: {', '.join(n for n, _ in mods)}")

    # the emulator and the terminal
    (OUT / "v86").mkdir()
    with npm(*V86) as t:
        for n in ("libv86.mjs", "v86.wasm"):
            (OUT / "v86" / n).write_bytes(t.extractfile("package/build/" + n).read())
        (OUT / "v86" / "LICENSE").write_bytes(t.extractfile("package/LICENSE").read())
    for n in ("seabios.bin", "vgabios.bin"):
        (OUT / "v86" / n).write_bytes(fetch(f"https://raw.githubusercontent.com/copy/v86/{V86_COMMIT}/bios/{n}", f"v86-src/{n}"))
    (OUT / "xterm").mkdir()
    with npm(*XTERM[0]) as t:
        for src, dst in (("package/lib/xterm.mjs", "xterm.mjs"), ("package/css/xterm.css", "xterm.css"), ("package/LICENSE", "LICENSE")):
            (OUT / "xterm" / dst).write_bytes(t.extractfile(src).read())
    with npm(*XTERM[1]) as t:
        (OUT / "xterm" / "addon-fit.mjs").write_bytes(t.extractfile("package/lib/addon-fit.mjs").read())
    stamp = hashlib.sha256()
    for f in ("linux/fs.json", "linux/vmlinuz-virt", "linux/initramfs.gz", "v86/v86.wasm"):
        stamp.update((OUT / f).read_bytes())
    (OUT / "linux" / "version.txt").write_text(stamp.hexdigest()[:16], encoding="utf-8")   # browsers' saved Linux matches it
    (OUT / ".foct-version").write_text(version(), encoding="utf-8")
    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    log(f"OS lab built in {time.time() - t0:.0f} s: {total >> 20} MB in web/runtimes/oslab")


if __name__ == "__main__":
    main()
